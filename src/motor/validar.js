import { GRUPOS_PADRAO } from './garagem.js';

export function normalizarVaga(valor) {
  if (valor === null || valor === undefined) return '';
  let s = String(valor).trim().toUpperCase();
  s = s.replace(/\s*\((TÉRREO|TERREO|SUBSOLO|1SS)\)\s*$/i, '').trim();
  if (/^MT[-\s]?0*(\d+)$/i.test(s)) {
    return s.replace(/^MT[-\s]?0*(\d+)$/i, 'MT-$1');
  }
  if (/^PCD[-\s]?TE/i.test(s) || /^PCD\s*\(?TÉRREO/i.test(String(valor).trim())) return 'PCD-TE';
  if (/^PCD[-\s]?SS/i.test(s) || /^PCD\s*\(?SUBSOLO/i.test(String(valor).trim())) return 'PCD-SS';
  return s;
}

export function normalizarApto(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor).trim().replace(/^APTO\.?\s*/i, '');
}

/**
 * Converte um link padrão do Google Sheets em URL de exportação CSV.
 * Valida estritamente o domínio para evitar SSRF ou URLs maliciosas.
 */
export function extrairUrlCsvGoogleSheets(urlBruta) {
  if (!urlBruta || typeof urlBruta !== 'string') {
    return { ok: false, erro: 'Informe o link da planilha do Google.' };
  }
  let parsed;
  try {
    parsed = new URL(urlBruta.trim());
  } catch {
    return { ok: false, erro: 'Link inválido. Copie o endereço completo da planilha do Google.' };
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
    return { ok: false, erro: 'Por segurança, apenas links oficiais de docs.google.com são aceitos.' };
  }

  // Caso 1: Link "Publicar na Web" (Arquivo -> Compartilhar -> Publicar na Web -> CSV)
  // Preserva 100% dos textos mistos (ex.: MT-9, PCD-TE) e cabeçalhos sem distorção.
  if (/\/spreadsheets\/d\/e\/[a-zA-Z0-9_-]+\/pub(html)?/.test(parsed.pathname)) {
    const pubUrl = new URL(parsed.toString());
    pubUrl.pathname = pubUrl.pathname.replace(/\/pubhtml$/, '/pub');
    pubUrl.searchParams.set('output', 'csv');
    return {
      ok: true,
      tipo: 'pub_csv',
      sheetId: 'published',
      gid: pubUrl.searchParams.get('gid'),
      csvUrl: pubUrl.toString(),
    };
  }

  // Caso 2: Link normal de edição/visualização (/spreadsheets/d/<ID>/edit...)
  const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!match || match[1] === 'e') {
    return { ok: false, erro: 'Não foi possível identificar o ID da planilha nesse link.' };
  }
  const sheetId = match[1];
  const gidMatch = (parsed.search + parsed.hash).match(/gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : null;
  // Endpoint gviz/tq funciona com CORS no navegador, mas o Google apaga textos (MT-1, PCD-TE) em colunas majoritariamente numéricas.
  const csvUrl = gid
    ? `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&gid=${gid}`
    : `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;
  return { ok: true, tipo: 'gviz', sheetId, gid, csvUrl };
}

/**
 * Divide uma linha CSV/TSV respeitando aspas.
 */
function splitLinha(linha, separador) {
  const res = [];
  let atual = '';
  let dentroAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (dentroAspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else {
        dentroAspas = !dentroAspas;
      }
    } else if (ch === separador && !dentroAspas) {
      res.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  res.push(atual.trim());
  return res;
}

function detectarSeparador(primeiraLinha) {
  const contagens = [
    ['\t', (primeiraLinha.match(/\t/g) || []).length],
    [';', (primeiraLinha.match(/;/g) || []).length],
    [',', (primeiraLinha.match(/,/g) || []).length],
  ];
  contagens.sort((a, b) => b[1] - a[1]);
  return contagens[0][1] > 0 ? contagens[0][0] : ',';
}

function normalizarCabecalho(h) {
  return String(h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Faz o parse de um texto CSV/TSV contendo as colunas de um ciclo.
 * Aceita cabeçalhos como: unidade/apto, vaga_atual/partida/antes, vaga_destino/destino/depois, telefone, concluido, vaga_amiga.
 * Se a coluna vaga_atual não existir na planilha (ex.: colou só o resultado do sorteio),
 * usa `partidaPadrao` (posições atuais do ciclo anterior) automaticamente!
 */
export function parsearPlanilhaCSV(texto, partidaPadrao = null) {
  const erros = [];
  const avisos = [];
  if (!texto || !texto.trim()) {
    return { ok: false, erros: ['O conteúdo da planilha está vazio.'], avisos, antes: {}, depois: {}, telefones: {}, concluidas: [], vagasAmigas: {} };
  }

  const linhas = texto
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (linhas.length < 2) {
    return { ok: false, erros: ['A planilha precisa ter cabeçalho e pelo menos uma linha de dados.'], avisos, antes: {}, depois: {}, telefones: {}, concluidas: [], vagasAmigas: {}, nomeCondominio: '' };
  }

  // Suporta linha opcional de metadado no topo, ex.: "condominio;Residencial Jardim Europa"
  let nomeCondominio = '';
  let idxCabecalho = 0;
  const sepPrimeira = detectarSeparador(linhas[0]);
  const colsPrimeira = splitLinha(linhas[0], sepPrimeira);
  if (
    colsPrimeira.length >= 2 &&
    ['condominio', 'nomecondominio', 'predio', 'empreendimento'].includes(normalizarCabecalho(colsPrimeira[0])) &&
    !['vagaatual', 'vaga', 'vagadestino', 'unidade', 'apto'].includes(normalizarCabecalho(colsPrimeira[1]))
  ) {
    nomeCondominio = colsPrimeira[1].trim().slice(0, 80);
    idxCabecalho = 1;
  }

  if (linhas.length <= idxCabecalho + 1) {
    return { ok: false, erros: ['A planilha precisa ter cabeçalho e pelo menos uma linha de dados.'], avisos, antes: {}, depois: {}, telefones: {}, concluidas: [], vagasAmigas: {}, nomeCondominio };
  }

  const sep = detectarSeparador(linhas[idxCabecalho]);
  const cabecalho = splitLinha(linhas[idxCabecalho], sep).map(normalizarCabecalho);

  const acharColuna = (candidatos) => cabecalho.findIndex((c) => candidatos.includes(c));
  const idxApto = acharColuna(['apto', 'apartamento', 'unidade', 'unit']);
  const idxAntes = acharColuna(['vagaatual', 'atual', 'partida', 'antes', 'origem', 'vagaorigem']);
  const idxDepois = acharColuna(['vagadestino', 'destino', 'depois', 'nova', 'vaganova', 'sorteada', 'vagasorteada', 'vaga']);
  const idxTel = acharColuna(['telefone', 'celular', 'whatsapp', 'contato', 'fone']);
  const idxStatus = acharColuna(['status', 'concluido', 'concluida', 'jatrocou', 'trocou']);
  const idxAmiga = acharColuna(['vagaamiga', 'amiga', 'aptoamigo', 'amigo', 'vagasamigas']);
  const idxPlaca = acharColuna(['placa', 'placaveiculo', 'placacarro', 'veiculo']);
  const idxCond = acharColuna(['condominio', 'nomecondominio', 'predio', 'empreendimento']);

  const usaPartidaPadrao = idxAntes === -1 && partidaPadrao && Object.keys(partidaPadrao).length > 0;
  if (idxApto === -1 || idxDepois === -1 || (idxAntes === -1 && !usaPartidaPadrao)) {
    erros.push(
      'Cabeçalho obrigatório não encontrado. Use colunas: unidade, vaga_atual e vaga_destino (ou apenas unidade e vaga_destino para aproveitar a partida do ciclo atual).'
    );
    return { ok: false, erros, avisos, antes: {}, depois: {}, telefones: {}, concluidas: [], vagasAmigas: {}, placas: {}, nomeCondominio };
  }

  if (usaPartidaPadrao) {
    avisos.push('Coluna de partida ausente: usando automaticamente a posição atual do ciclo anterior como vaga_atual.');
  }

  const antes = {};
  const depois = {};
  const telefones = {};
  const concluidas = [];
  const vagasAmigas = {};
  const placas = {};

  for (let i = idxCabecalho + 1; i < linhas.length; i++) {
    const cols = splitLinha(linhas[i], sep);
    if (!nomeCondominio && idxCond !== -1 && cols[idxCond]) {
      nomeCondominio = cols[idxCond].trim().slice(0, 80);
    }
    const apto = normalizarApto(cols[idxApto]);
    const vAntes = usaPartidaPadrao ? normalizarVaga(partidaPadrao[apto]) : normalizarVaga(cols[idxAntes]);
    const vDepois = normalizarVaga(cols[idxDepois]);

    if (!apto && !vAntes && !vDepois) continue;
    if (!apto) {
      erros.push(`Linha ${i + 1}: número do apartamento/unidade ausente.`);
      continue;
    }
    if (antes[apto]) {
      erros.push(`Linha ${i + 1}: apartamento ${apto} repetido na planilha.`);
      continue;
    }
    if (!vAntes) {
      erros.push(`Linha ${i + 1} (Apto ${apto}): vaga de partida ausente.`);
      continue;
    }
    if (!vDepois) {
      erros.push(`Linha ${i + 1} (Apto ${apto}): vaga de destino ausente. Preencha a vaga sorteada na coluna vaga_destino.`);
      continue;
    }

    antes[apto] = vAntes;
    depois[apto] = vDepois;

    if (idxTel !== -1 && cols[idxTel]) {
      telefones[apto] = cols[idxTel].replace(/[^\d+()\s-]/g, '').slice(0, 24);
    }

    if (idxStatus !== -1 && cols[idxStatus]) {
      const st = normalizarCabecalho(cols[idxStatus]);
      if (['sim', 'ok', 'concluido', 'concluida', 'trocou', '1', 'true'].includes(st)) {
        concluidas.push(apto);
      }
    }

    if (idxAmiga !== -1 && cols[idxAmiga]) {
      const lista = cols[idxAmiga]
        .split(/[|/,]/)
        .map((x) => normalizarVaga(x))
        .filter(Boolean);
      if (lista.length) vagasAmigas[apto] = lista;
    }

    if (idxPlaca !== -1 && cols[idxPlaca]) {
      const p = cols[idxPlaca].trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
      if (p) placas[apto] = p;
    }
  }

  return {
    ok: erros.length === 0,
    erros,
    avisos,
    antes,
    depois,
    telefones,
    concluidas,
    vagasAmigas,
    placas,
    nomeCondominio,
  };
}

/**
 * Valida a consistência completa de um ciclo (antes de publicar ou calcular).
 */
export function validarDadosCiclo({ antes, depois, grupos = GRUPOS_PADRAO }) {
  const erros = [];
  const avisos = [];

  if (!antes || !depois || typeof antes !== 'object' || typeof depois !== 'object') {
    return { ok: false, erros: ['Dados de partida ou destino inválidos.'], avisos, resumo: null };
  }

  const unidadesAntes = Object.keys(antes);
  const unidadesDepois = Object.keys(depois);

  if (unidadesAntes.length === 0) {
    erros.push('Nenhuma unidade encontrada na partida.');
  }

  // Unidades faltando de um lado ou de outro
  const setAntes = new Set(unidadesAntes);
  const setDepois = new Set(unidadesDepois);
  for (const u of unidadesAntes) {
    if (!setDepois.has(u)) erros.push(`Apto ${u} está na partida, mas não tem vaga de destino.`);
  }
  for (const u of unidadesDepois) {
    if (!setAntes.has(u)) erros.push(`Apto ${u} está no destino, mas não tem vaga de partida.`);
  }

  // Vagas duplicadas na partida
  const mapaPartida = new Map();
  for (const [u, vaga] of Object.entries(antes)) {
    const v = String(vaga);
    if (mapaPartida.has(v)) {
      erros.push(`Vaga de partida ${v} duplicada nos apartamentos ${mapaPartida.get(v)} e ${u}.`);
    } else {
      mapaPartida.set(v, u);
    }
  }

  // Vagas duplicadas no destino
  const mapaDestino = new Map();
  for (const [u, vaga] of Object.entries(depois)) {
    const v = String(vaga);
    if (mapaDestino.has(v)) {
      erros.push(`Vaga de destino ${v} duplicada nos apartamentos ${mapaDestino.get(v)} e ${u}.`);
    } else {
      mapaDestino.set(v, u);
    }
  }

  // Vagas existentes no mapa da garagem
  const vagasMapa = new Set(grupos.flat().map(String));
  for (const [u, vaga] of Object.entries(antes)) {
    if (!vagasMapa.has(String(vaga))) {
      erros.push(`Vaga de partida ${vaga} (Apto ${u}) não existe no mapa da garagem.`);
    }
  }
  for (const [u, vaga] of Object.entries(depois)) {
    if (!vagasMapa.has(String(vaga))) {
      erros.push(`Vaga de destino ${vaga} (Apto ${u}) não existe no mapa da garagem.`);
    }
  }

  // Contagens úteis
  const jaNoLugar = unidadesAntes.filter((u) => antes[u] === depois[u]).length;
  const vagasLivresIniciais = [...vagasMapa].filter((v) => !mapaPartida.has(v));
  if (vagasLivresIniciais.length > 0) {
    avisos.push(`${vagasLivresIniciais.length} vaga(s) do mapa estão livres na partida e podem ajudar como estacionamento temporário.`);
  }

  return {
    ok: erros.length === 0,
    erros,
    avisos,
    resumo: {
      totalUnidades: unidadesAntes.length,
      jaNoLugar,
      precisamTrocar: unidadesAntes.length - jaNoLugar,
      vagasNoMapa: vagasMapa.size,
      vagasLivresIniciais: vagasLivresIniciais.length,
    },
  };
}

