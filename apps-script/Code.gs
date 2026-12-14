/**
 * OrganizaVaga — Google Apps Script (Opção B, 100% gratuito, sem cartão de crédito)
 *
 * Funções incluídas:
 *  1. Espelhar a coleção `historico` do Firestore na aba "Historico" desta planilha (sem apagar nada).
 *  2. Enviar e-mails gratuitos de confirmação a partir da fila `outbox` do Firestore (respeitando a cota diária do Gmail).
 *  3. Gatilho automático a cada 5 minutos.
 *
 * COMO CONFIGURAR (1 única vez):
 *  1. Na sua Planilha Google, vá em Extensões > Apps Script.
 *  2. Cole este código no arquivo Code.gs e salve.
 *  3. Vá em Configurações do Projeto (engrenagem) > Propriedades de script e adicione:
 *       - FIREBASE_PROJECT_ID: ID do seu projeto Firebase (ex.: organizavaga-maximo)
 *       - SERVICE_ACCOUNT_EMAIL: e-mail da conta de serviço do Firebase (IAM > Contas de serviço)
 *       - SERVICE_ACCOUNT_PRIVATE_KEY: chave privada JSON (com \n preservados)
 *  4. Recarregue a planilha e clique no menu "OrganizaVaga > Ativar sincronização automática".
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('OrganizaVaga')
    .addItem('Enviar aba atual para o App (Importar Ciclo)', 'importarAbaAtualParaFirestore')
    .addSeparator()
    .addItem('Sincronizar Situação dos Moradores (aba Situacao)', 'sincronizarSituacao')
    .addItem('Sincronizar Nome do Condomínio (aba Config)', 'sincronizarConfigCondominio')
    .addItem('Sincronizar Mapa da Garagem (aba Mapa)', 'sincronizarMapa')
    .addItem('Sincronizar Histórico agora', 'sincronizarHistorico')
    .addItem('Enviar fila de e-mails agora', 'processarFilaDeEmails')
    .addSeparator()
    .addItem('Ativar sincronização automática (a cada 5 min)', 'configurarGatilhoAutomatico')
    .addToUi();
}

/**
 * Lê a aba aberta na Planilha Google (com colunas unidade, vaga_atual, vaga_destino, etc.)
 * e envia direto para o Firestore (funciona com a planilha 100% privada, sem CORS!).
 */
function importarAbaAtualParaFirestore() {
  const ui = SpreadsheetApp.getUi();
  const respAno = ui.prompt(
    'Enviar planilha para o OrganizaVaga',
    'Digite o ano do ciclo (ex.: 2026):',
    ui.ButtonSet.OK_CANCEL
  );
  if (respAno.getSelectedButton() !== ui.Button.OK) return;
  const ano = String(respAno.getResponseText() || '2026').trim();
  if (!ano) return;

  const { projectId } = obterConfig_();
  const token = obterTokenOAuth_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const aba = ss.getActiveSheet();
  const dados = aba.getDataRange().getDisplayValues();
  if (dados.length < 2) {
    ui.alert('A aba atual não tem dados suficientes para importar.');
    return;
  }

  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  let nomeCondominio = '';
  let linhaCab = 0;
  if (
    dados[0].length >= 2 &&
    ['condominio', 'nomecondominio', 'predio'].indexOf(norm(dados[0][0])) !== -1 &&
    ['unidade', 'apto', 'vagaatual', 'vagadestino'].indexOf(norm(dados[0][1])) === -1
  ) {
    nomeCondominio = String(dados[0][1] || '').trim();
    linhaCab = 1;
  }

  const cab = dados[linhaCab].map(norm);
  const achar = (lista) => {
    for (let i = 0; i < cab.length; i++) if (lista.indexOf(cab[i]) !== -1) return i;
    return -1;
  };
  const iApto = achar(['unidade', 'apto', 'apartamento']);
  const iAtual = achar(['vagaatual', 'atual', 'partida', 'antes', 'origem']);
  const iDest = achar(['vagadestino', 'destino', 'depois', 'nova', 'vaga']);
  const iTel = achar(['telefone', 'celular', 'whatsapp', 'contato']);
  const iStatus = achar(['concluido', 'status', 'jatrocou']);
  const iAmiga = achar(['vagaamiga', 'amiga', 'vagasamigas']);
  const iPlaca = achar(['placa', 'placaveiculo']);

  if (iApto === -1 || iAtual === -1 || iDest === -1) {
    ui.alert('Cabeçalho não encontrado. A aba precisa ter as colunas: unidade, vaga_atual e vaga_destino.');
    return;
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  const commitUrl = `${baseUrl}:commit`;
  const writes = [];

  if (nomeCondominio) {
    writes.push({
      update: {
        name: `projects/${projectId}/databases/(default)/documents/config/geral`,
        fields: {
          nomeCondominio: { stringValue: nomeCondominio },
          atualizadoEm: { stringValue: new Date().toISOString() },
        },
      },
      updateMask: { fieldPaths: ['nomeCondominio', 'atualizadoEm'] },
    });
  }

  writes.push({
    update: {
      name: `projects/${projectId}/databases/(default)/documents/ciclos/${ano}`,
      fields: {
        ano: { stringValue: ano },
        status: { stringValue: 'em_execucao' },
        planilhaConfigurada: { booleanValue: true },
        linkPlanilha: { stringValue: ss.getUrl() },
        criadoEm: { stringValue: new Date().toISOString() },
      },
    },
    updateMask: { fieldPaths: ['ano', 'status', 'planilhaConfigurada', 'linkPlanilha', 'criadoEm'] },
  });

  let total = 0;
  for (let r = linhaCab + 1; r < dados.length; r++) {
    const row = dados[r];
    const apto = String(row[iApto] || '').trim();
    const vAtual = String(row[iAtual] || '').trim().toUpperCase();
    const vDest = String(row[iDest] || '').trim().toUpperCase();
    if (!apto || !vAtual || !vDest) continue;

    const stTxt = iStatus !== -1 ? norm(row[iStatus]) : '';
    const ja = vAtual === vDest || ['sim', 'ok', 'concluido', 'true', '1'].indexOf(stTxt) !== -1;
    const amigas =
      iAmiga !== -1 && row[iAmiga]
        ? String(row[iAmiga])
            .split(/[|/,]/)
            .map((x) => x.trim().toUpperCase())
            .filter(Boolean)
        : [];
    const placa = iPlaca !== -1 ? String(row[iPlaca] || '').trim().toUpperCase().slice(0, 10) : '';

    writes.push({
      update: {
        name: `projects/${projectId}/databases/(default)/documents/ciclos/${ano}/situacao/${apto}`,
        fields: {
          apto: { stringValue: apto },
          vagaPartida: { stringValue: vAtual },
          vagaAtual: { stringValue: ja ? vDest : vAtual },
          vagaDestino: { stringValue: vDest },
          estado: { stringValue: ja ? 'concluido' : 'sem_resposta' },
          vagasAmigas: { arrayValue: { values: amigas.map((a) => ({ stringValue: a })) } },
          placa: { stringValue: placa },
          porteCarro: { stringValue: 'medio' },
          podeContatar: { booleanValue: false },
          atualizadoEm: { stringValue: new Date().toISOString() },
        },
      },
    });

    if (iTel !== -1 && row[iTel]) {
      writes.push({
        update: {
          name: `projects/${projectId}/databases/(default)/documents/unidades/${apto}`,
          fields: { telefone: { stringValue: String(row[iTel]).trim() } },
        },
        updateMask: { fieldPaths: ['telefone'] },
      });
    }
    total++;
  }

  // Envia em lotes de até 200 operações para o Firestore REST API
  for (let i = 0; i < writes.length; i += 200) {
    UrlFetchApp.fetch(commitUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ writes: writes.slice(i, i + 200) }),
    });
  }

  registrarHeartbeatSync_({ qtdSituacao: total, qtdHist: 0, qtdEmails: 0 });
  ui.alert(`Sucesso! ${total} apartamentos foram enviados para o Ciclo ${ano} no OrganizaVaga.`);
}

function configurarGatilhoAutomatico() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach((t) => {
    if (t.getHandlerFunction() === 'executarRotinaPeriodica') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('executarRotinaPeriodica').timeBased().everyMinutes(5).create();
  SpreadsheetApp.getUi().alert('Sincronização automática ativada (a cada 5 minutos)!');
}

function executarRotinaPeriodica() {
  sincronizarConfigCondominio();
  const qtdSituacao = sincronizarSituacao() || 0;
  sincronizarMapa();
  const qtdHist = sincronizarHistorico() || 0;
  const qtdEmails = processarFilaDeEmails() || 0;
  registrarHeartbeatSync_({ qtdSituacao, qtdHist, qtdEmails });
}

/**
 * Grava em config/sincronizacao no Firestore o "sinal de vida" (heartbeat) da Planilha Google,
 * para que o Painel do Síndico mostre em tempo real o semáforo verde de conexão, nome/link da planilha
 * e data/hora exata da última sincronização.
 */
function registrarHeartbeatSync_(resumo) {
  try {
    const { projectId } = obterConfig_();
    const token = obterTokenOAuth_();
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/config/sincronizacao`;
    UrlFetchApp.fetch(docUrl, {
      method: 'patch',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({
        fields: {
          status: { stringValue: 'conectado' },
          ultimaSyncEm: { stringValue: new Date().toISOString() },
          planilhaNome: { stringValue: ss.getName() },
          planilhaUrl: { stringValue: ss.getUrl() },
          unidadesSincronizadas: { integerValue: String(resumo.qtdSituacao || 0) },
          historicoSincronizado: { integerValue: String(resumo.qtdHist || 0) },
          emailsEnviados: { integerValue: String(resumo.qtdEmails || 0) },
        },
      }),
    });
  } catch (e) {
    Logger.log('Erro ao registrar heartbeat: ' + e.message);
  }
}

function lerArrayStrings_(fields, nome) {
  const vals = fields && fields[nome] && fields[nome].arrayValue && fields[nome].arrayValue.values;
  if (!vals) return '';
  return vals.map((v) => v.stringValue || '').filter(Boolean).join(', ');
}

/**
 * Alimenta automaticamente a aba "Situacao" da Planilha Google com o estado ao vivo
 * de todos os apartamentos do ciclo ativo no Firestore (vagas, status, placa, porte, vaga amiga e e-mail).
 */
function sincronizarSituacao() {
  const { projectId } = obterConfig_();
  const token = obterTokenOAuth_();

  const ciclosResp = UrlFetchApp.fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/ciclos?pageSize=20`,
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
  );
  if (ciclosResp.getResponseCode() !== 200) return;
  const ciclosDocs = JSON.parse(ciclosResp.getContentText()).documents || [];
  if (!ciclosDocs.length) return;
  ciclosDocs.sort((a, b) => b.name.localeCompare(a.name));
  const cicloAtivo = ciclosDocs.find((c) => lerCampo_(c.fields, 'status') !== 'encerrado') || ciclosDocs[0];
  const ano = cicloAtivo.name.split('/').pop();

  // Carrega unidades (e-mail e telefone)
  const unResp = UrlFetchApp.fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/unidades?pageSize=500`,
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
  );
  const unidadesMap = {};
  if (unResp.getResponseCode() === 200) {
    (JSON.parse(unResp.getContentText()).documents || []).forEach((d) => {
      const id = d.name.split('/').pop();
      unidadesMap[id] = d.fields || {};
    });
  }

  // Carrega situações do ciclo ativo
  const sitResp = UrlFetchApp.fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/ciclos/${ano}/situacao?pageSize=500`,
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
  );
  if (sitResp.getResponseCode() !== 200) return;
  const sitDocs = JSON.parse(sitResp.getContentText()).documents || [];
  if (!sitDocs.length) return;

  const linhas = [
    [
      'Ciclo',
      'Apartamento',
      'Vaga Atual',
      'Vaga Destino',
      'Status',
      'Vagas Amigas',
      'Porte Veículo',
      'Placa',
      'Data Volta',
      'E-mail Vinculado',
      'Telefone',
      'Última Atualização',
    ],
  ];

  sitDocs
    .sort((a, b) => Number(a.name.split('/').pop()) - Number(b.name.split('/').pop()))
    .forEach((d) => {
      const apto = d.name.split('/').pop();
      const f = d.fields || {};
      const u = unidadesMap[apto] || {};
      linhas.push([
        ano,
        apto,
        lerCampo_(f, 'vagaAtual'),
        lerCampo_(f, 'vagaDestino'),
        lerCampo_(f, 'estado'),
        lerArrayStrings_(f, 'vagasAmigas'),
        lerCampo_(f, 'porteCarro') || 'medio',
        lerCampo_(f, 'placa'),
        lerCampo_(f, 'dataVolta'),
        lerCampo_(u, 'email'),
        lerCampo_(u, 'telefone'),
        lerCampo_(f, 'atualizadoEm'),
      ]);
    });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba = ss.getSheetByName('Situacao');
  if (!aba) aba = ss.insertSheet('Situacao');
  aba.clearContents();
  aba.getRange(1, 1, linhas.length, linhas[0].length).setValues(linhas);
  registrarHeartbeatSync_({ qtdSituacao: linhas.length - 1, qtdHist: 0, qtdEmails: 0 });
  return linhas.length - 1;
}

/**
 * Espelha o Mapa Drag-and-Drop salvo no ciclo ativo do Firestore para a aba "Mapa" da planilha.
 */
function sincronizarMapa() {
  const { projectId } = obterConfig_();
  const token = obterTokenOAuth_();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/ciclos?pageSize=20`;
  const resp = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() !== 200) return;

  const docs = JSON.parse(resp.getContentText()).documents || [];
  if (!docs.length) return;
  // Pega o ciclo mais recente que contenha o campo mapa
  const comMapa = docs.filter((d) => d.fields && d.fields.mapa && d.fields.mapa.mapValue);
  if (!comMapa.length) return;
  comMapa.sort((a, b) => b.name.localeCompare(a.name));

  const andaresVal = comMapa[0].fields.mapa.mapValue.fields?.andares?.arrayValue?.values || [];
  const linhas = [['Andar', 'Bloco ID', 'Tipo', 'X', 'Y', 'Orientacao', 'Vagas (Frente->Fundo)', 'Portes']];

  andaresVal.forEach((aObj) => {
    const af = aObj.mapValue?.fields || {};
    const nomeAndar = lerCampo_(af, 'nome');
    const blocos = af.blocos?.arrayValue?.values || [];
    blocos.forEach((bObj) => {
      const bf = bObj.mapValue?.fields || {};
      const vagasArr = bf.vagas?.arrayValue?.values || [];
      const cods = [];
      const portes = [];
      vagasArr.forEach((vObj) => {
        const vf = vObj.mapValue?.fields || {};
        cods.push(lerCampo_(vf, 'codigo'));
        portes.push(lerCampo_(vf, 'porte') || 'padrao');
      });
      linhas.push([
        nomeAndar,
        lerCampo_(bf, 'id'),
        lerCampo_(bf, 'tipo'),
        lerCampo_(bf, 'x'),
        lerCampo_(bf, 'y'),
        lerCampo_(bf, 'orientacao') || 'vertical',
        cods.join('|'),
        portes.join('|'),
      ]);
    });
  });

  if (linhas.length <= 1) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba = ss.getSheetByName('Mapa');
  if (!aba) aba = ss.insertSheet('Mapa');
  aba.clearContents();
  aba.getRange(1, 1, linhas.length, 8).setValues(linhas);
}

/**
 * Lê o Nome do Condomínio da aba "Config" (célula B2) da planilha e grava no Firestore (config/geral).
 * Se a célula B2 estiver vazia, puxa do Firestore para preencher a planilha.
 */
function sincronizarConfigCondominio() {
  const { projectId } = obterConfig_();
  const token = obterTokenOAuth_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba = ss.getSheetByName('Config');
  if (!aba) {
    aba = ss.insertSheet('Config');
    aba.getRange('A1:B2').setValues([
      ['Configuração', 'Valor'],
      ['Nome do Condomínio', ''],
    ]);
  }
  const nomeNaPlanilha = String(aba.getRange('B2').getValue() || '').trim();
  const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/config/geral`;

  if (nomeNaPlanilha) {
    UrlFetchApp.fetch(docUrl + '?updateMask.fieldPaths=nomeCondominio&updateMask.fieldPaths=atualizadoEm', {
      method: 'patch',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({
        fields: {
          nomeCondominio: { stringValue: nomeNaPlanilha },
          atualizadoEm: { stringValue: new Date().toISOString() },
        },
      }),
    });
  } else {
    const resp = UrlFetchApp.fetch(docUrl, {
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true,
    });
    if (resp.getResponseCode() === 200) {
      const f = JSON.parse(resp.getContentText()).fields || {};
      const nomeNoApp = lerCampo_(f, 'nomeCondominio');
      if (nomeNoApp) aba.getRange('B2').setValue(nomeNoApp);
    }
  }
}

function obterConfig_() {
  const props = PropertiesService.getScriptProperties();
  const projectId = props.getProperty('FIREBASE_PROJECT_ID');
  const clientEmail = props.getProperty('SERVICE_ACCOUNT_EMAIL');
  const privateKey = (props.getProperty('SERVICE_ACCOUNT_PRIVATE_KEY') || '').replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Configure FIREBASE_PROJECT_ID, SERVICE_ACCOUNT_EMAIL e SERVICE_ACCOUNT_PRIVATE_KEY nas Propriedades de script.');
  }
  return { projectId, clientEmail, privateKey };
}

function obterTokenOAuth_() {
  const { clientEmail, privateKey } = obterConfig_();
  const header = Utilities.base64EncodeWebSafe(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const claim = Utilities.base64EncodeWebSafe(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );
  const assinaturaBytes = Utilities.computeRsaSha256Signature(header + '.' + claim, privateKey);
  const jwt = header + '.' + claim + '.' + Utilities.base64EncodeWebSafe(assinaturaBytes);

  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    },
  });
  return JSON.parse(resp.getContentText()).access_token;
}

function lerCampo_(fields, nome) {
  const f = fields && fields[nome];
  if (!f) return '';
  if (f.stringValue !== undefined) return f.stringValue;
  if (f.integerValue !== undefined) return f.integerValue;
  if (f.booleanValue !== undefined) return String(f.booleanValue);
  if (f.timestampValue !== undefined) return f.timestampValue;
  return '';
}

/**
 * Busca novos registros da coleção `historico` no Firestore e adiciona na aba "Historico".
 */
function sincronizarHistorico() {
  const { projectId } = obterConfig_();
  const token = obterTokenOAuth_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let aba = ss.getSheetByName('Historico');
  if (!aba) {
    aba = ss.insertSheet('Historico');
    aba.appendRow(['ID', 'Data/Hora', 'Ciclo', 'Apto', 'E-mail', 'Ação', 'Antes', 'Depois']);
  }

  // Coleta IDs já existentes para nunca duplicar linhas
  const ultimaLinha = aba.getLastRow();
  const idsExistentes = new Set();
  if (ultimaLinha > 1) {
    const colIds = aba.getRange(2, 1, ultimaLinha - 1, 1).getValues();
    colIds.forEach((r) => {
      if (r[0]) idsExistentes.add(String(r[0]));
    });
  }

  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/historico?pageSize=200`;
  const resp = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() !== 200) return;

  const data = JSON.parse(resp.getContentText());
  const docs = data.documents || [];
  const novasLinhas = [];

  docs.forEach((doc) => {
    const id = doc.name.split('/').pop();
    if (idsExistentes.has(id)) return;
    const f = doc.fields || {};
    novasLinhas.push([
      id,
      lerCampo_(f, 'criadoEm'),
      lerCampo_(f, 'ciclo'),
      lerCampo_(f, 'apto'),
      lerCampo_(f, 'email'),
      lerCampo_(f, 'acao'),
      lerCampo_(f, 'antes'),
      lerCampo_(f, 'depois'),
    ]);
  });

  if (novasLinhas.length > 0) {
    novasLinhas.sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    aba.getRange(aba.getLastRow() + 1, 1, novasLinhas.length, 8).setValues(novasLinhas);
  }
  registrarHeartbeatSync_({ qtdSituacao: 0, qtdHist: novasLinhas.length, qtdEmails: 0 });
  return novasLinhas.length;
}

/**
 * Envia e-mails gratuitos de confirmação que estão pendentes na coleção `outbox` do Firestore.
 * Respeita automaticamente a cota diária do Gmail (~100/dia em conta pessoal).
 */
function processarFilaDeEmails() {
  const cotaRestante = MailApp.getRemainingDailyQuota();
  if (cotaRestante <= 5) return; // guarda margem de segurança

  const { projectId } = obterConfig_();
  const token = obterTokenOAuth_();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/outbox?pageSize=50`;
  const resp = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() !== 200) return;

  const docs = JSON.parse(resp.getContentText()).documents || [];
  let enviadosAgora = 0;

  for (let i = 0; i < docs.length; i++) {
    if (enviadosAgora >= cotaRestante - 5) break;
    const doc = docs[i];
    const f = doc.fields || {};
    if (lerCampo_(f, 'status') !== 'pendente') continue;

    const para = lerCampo_(f, 'para');
    const assunto = lerCampo_(f, 'assunto');
    const corpo = lerCampo_(f, 'corpo');
    if (!para || !assunto) continue;

    try {
      MailApp.sendEmail({ to: para, subject: assunto, body: corpo });
      enviadosAgora++;

      // Marca como enviado no Firestore
      const patchUrl =
        'https://firestore.googleapis.com/v1/' +
        doc.name +
        '?updateMask.fieldPaths=status&updateMask.fieldPaths=enviadoEm';
      UrlFetchApp.fetch(patchUrl, {
        method: 'patch',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify({
          fields: {
            status: { stringValue: 'enviado' },
            enviadoEm: { stringValue: new Date().toISOString() },
          },
        }),
      });
    } catch (e) {
      Logger.log('Falha ao enviar para ' + para + ': ' + e.message);
    }
  }
  return enviadosAgora;
}

