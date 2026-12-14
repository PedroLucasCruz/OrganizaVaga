import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FlaskConical,
  History,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlink,
  Users,
} from 'lucide-react';
import { firebaseConfigurado } from '../servicos/firebase.js';
import { analisarCadeias, sugerirMutiroes } from '../motor/motor.js';
import {
  extrairUrlCsvGoogleSheets,
  parsearPlanilhaCSV,
  validarDadosCiclo,
} from '../motor/validar.js';
import { gerarCsvHistorico, gerarCsvSituacao } from '../servicos/repositorio.js';
import { formatarVagaHumana } from '../motor/formatar.js';
import RoteiroMutirao from './RoteiroMutirao.jsx';
import EditorMapa from './EditorMapa.jsx';

function baixarTexto(nomeArquivo, conteudo) {
  const blob = new Blob(['\uFEFF' + conteudo], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  URL.revokeObjectURL(url);
}

const LABEL_ESTADO = {
  em_casa: 'Em casa',
  horarios: 'Com horários',
  carro_fora: 'Carro fora',
  ausente: 'Ausente',
  concluido: 'Concluído',
  sem_resposta: 'Sem resposta',
};

export default function PainelSindico({
  sessao,
  nomeCondominio,
  cicloAtual,
  ciclosDisponiveis,
  estadoCiclo,
  statusSync,
  onRecarregarTudo,
  onTrocarCiclo,
  onSalvarNomeCondominio,
  onPublicarMutiroes,
  onDesfazerVinculo,
  onAdminMarcarConcluido,
  onAdminEditarVagaAmiga,
  onSalvarMapa,
  onTrocarDestino,
  onRecusarSolicitacao,
  onImportarCiclo,
  onEncerrarCiclo,
  onSimularLocal,
  onGerarCicloTesteLocal,
  onResetarLocal,
  onToast,
}) {
  const [aba, setAba] = useState('motor');
  const [nomeCondInput, setNomeCondInput] = useState(nomeCondominio || '');
  const [ruaMax, setRuaMax] = useState(0);
  const [cargaDescarga, setCargaDescarga] = useState(false);
  const [enviarEmails, setEnviarEmails] = useState(true);
  const [previa, setPrevia] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const [mutiraoAberto, setMutiraoAberto] = useState(null);

  // Importação e ciclo anual: se o ciclo atual ainda está vazio, sugere o próprio ano; senão sugere o próximo
  const temUnidadesNoCiclo = Object.keys(estadoCiclo?.situacoes || {}).length > 0;
  const [novoAno, setNovoAno] = useState(temUnidadesNoCiclo ? String(Number(cicloAtual) + 1) : String(cicloAtual));

  useEffect(() => {
    setNomeCondInput(nomeCondominio || '');
  }, [nomeCondominio]);

  useEffect(() => {
    setNovoAno(temUnidadesNoCiclo ? String(Number(cicloAtual) + 1) : String(cicloAtual));
  }, [cicloAtual, temUnidadesNoCiclo]);
  const [linkPlanilha, setLinkPlanilha] = useState(estadoCiclo?.ciclo?.linkPlanilha || '');
  const [textoCsv, setTextoCsv] = useState('');
  const [validacaoImport, setValidacaoImport] = useState(null);
  const [carregandoLink, setCarregandoLink] = useState(false);

  // Filtro de moradores e edição rápida de vaga amiga
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('todos');
  const [editandoAmigaApto, setEditandoAmigaApto] = useState(null);
  const [valorAmigaEdit, setValorAmigaEdit] = useState('');

  // Troca pontual entre 2 vizinhos
  const [trocaAptoA, setTrocaAptoA] = useState('');
  const [trocaAptoB, setTrocaAptoB] = useState('');
  const [trocaMotivo, setTrocaMotivo] = useState('');
  const [alvosSolicitacao, setAlvosSolicitacao] = useState({});

  const solicitacoesTroca = estadoCiclo?.solicitacoesTroca || [];
  const solicitacoesPendentes = solicitacoesTroca.filter((s) => s.status === 'pendente');

  // Avalia status da conexão em tempo real com a Planilha Google (Apps Script)
  const infoConexaoPlanilha = useMemo(() => {
    if (!firebaseConfigurado) {
      return {
        cor: 'info',
        titulo: 'Modo de teste local',
        detalhe: 'Em produção (Firebase), este painel mostra o semáforo ao vivo da sincronização com sua Planilha Google.',
      };
    }
    if (!statusSync?.ultimaSyncEm) {
      return {
        cor: 'warning',
        titulo: 'Planilha Google (Apps Script) ainda não sincronizou',
        detalhe:
          'Ative "OrganizaVaga → Ativar sincronização automática (a cada 5 min)" na sua Planilha Google e clique em "Sincronizar Situação" para acender o sinal verde aqui.',
      };
    }
    const diffMin = Math.max(0, Math.round((Date.now() - new Date(statusSync.ultimaSyncEm).getTime()) / 60000));
    const dataFmt = new Date(statusSync.ultimaSyncEm).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    if (diffMin <= 15) {
      return {
        cor: 'success',
        titulo: `Planilha Google conectada e sincronizada`,
        detalhe: `Planilha "${statusSync.planilhaNome || 'Google Sheets'}" • Última sincronização: há ${diffMin} min (${dataFmt})`,
        url: statusSync.planilhaUrl,
      };
    }
    return {
      cor: 'warning',
      titulo: `Sincronização da Planilha atrasada (há ${diffMin} min)`,
      detalhe: `Último sinal recebido em ${dataFmt} da planilha "${statusSync.planilhaNome || 'Google Sheets'}". Verifique o gatilho no Apps Script.`,
      url: statusSync.planilhaUrl,
    };
  }, [statusSync]);

  const situacoes = estadoCiclo?.situacoes || {};
  const unidades = estadoCiclo?.unidades || {};
  const grupos = estadoCiclo?.ciclo?.grupos;
  const mutiroesPublicados = estadoCiclo?.mutiroes || [];
  const historico = estadoCiclo?.historico || [];

  // Monta mapas para o motor
  const { antes, depois, disponibilidades } = useMemo(() => {
    const a = {};
    const d = {};
    const disp = {};
    for (const [apto, s] of Object.entries(situacoes)) {
      a[apto] = s.vagaAtual;
      d[apto] = s.vagaDestino;
      disp[apto] = {
        estado: s.estado,
        janelas: s.janelas || [],
        carroForaJanelas: s.carroForaJanelas || [],
        dataVolta: s.dataVolta || '',
        podeContatar: Boolean(s.podeContatar),
        telefone: unidades[apto]?.telefone || '',
        vagasAmigas: s.vagasAmigas || [],
      };
    }
    return { antes: a, depois: d, disponibilidades: disp };
  }, [situacoes, unidades]);

  const analise = useMemo(
    () => analisarCadeias({ grupos, antes, depois, disponibilidades }),
    [grupos, antes, depois, disponibilidades]
  );

  // Métricas reais do ciclo
  const metricas = useMemo(() => {
    const lista = Object.values(situacoes);
    const total = lista.length;
    const concluidas = lista.filter((s) => s.vagaAtual === s.vagaDestino || s.estado === 'concluido').length;
    const responderam = lista.filter((s) => s.estado !== 'sem_resposta').length;
    const ausentes = lista.filter((s) => s.estado === 'ausente').length;
    const vinculados = Object.values(unidades).filter((u) => Boolean(u.email)).length;
    const comAmigas = lista.filter((s) => (s.vagasAmigas || []).length > 0).length;
    const pct = total ? Math.round((concluidas / total) * 100) : 0;
    return { total, concluidas, responderam, ausentes, vinculados, comAmigas, pct };
  }, [situacoes, unidades]);

  function handleCalcularPrevia() {
    setCalculando(true);
    setTimeout(() => {
      try {
        const res = sugerirMutiroes({
          grupos,
          antes,
          depois,
          disponibilidades,
          opcoes: {
            ruaMax: Number(ruaMax) || 0,
            cargaDescarga,
            largura: 20,
            tempoMaxMs: 6500,
            tempoMaxGeralMs: 8000,
          },
        });
        setPrevia(res);
        onToast(
          res.mutiroes.length
            ? `Prévia pronta: ${res.mutiroes.length} mutirão(ões) sugerido(s).`
            : 'Nenhum mutirão fechado com as disponibilidades atuais. Tente liberar mais janelas ou aguardar respostas.'
        );
      } catch (err) {
        onToast(`Erro no cálculo: ${err.message}`);
      } finally {
        setCalculando(false);
      }
    }, 30);
  }

  async function handlePublicar() {
    if (!previa?.mutiroes?.length) return;
    const r = await onPublicarMutiroes({
      mutiroes: previa.mutiroes,
      enviarEmails,
    });
    if (r?.ok) {
      onToast(`${r.mutiroesPublicados} mutirão(ões) publicado(s) e ${r.emailsNaFila} e-mail(s) enfileirado(s).`);
      setPrevia(null);
    }
  }

  async function handleBuscarLinkGoogle() {
    const ext = extrairUrlCsvGoogleSheets(linkPlanilha);
    if (!ext.ok) {
      setValidacaoImport({ ok: false, erros: [ext.erro], avisos: [] });
      return;
    }
    setCarregandoLink(true);
    try {
      const resp = await fetch(ext.csvUrl);
      if (!resp.ok) {
        throw new Error(
          'Não foi possível ler o link diretamente. Verifique se a planilha está como "Qualquer pessoa com o link pode ver" ou cole os dados CSV abaixo.'
        );
      }
      const txt = await resp.text();
      if (txt.trim().startsWith('<!DOCTYPE html') || txt.includes('accounts.google.com')) {
        throw new Error(
          'A planilha ainda está privada. Mude Compartilhar para "Qualquer pessoa com o link (Leitor)" OU use o menu "OrganizaVaga → Enviar aba atual para o App" dentro da própria Planilha Google.'
        );
      }
      setTextoCsv(txt);
      const parsed = parsearPlanilhaCSV(txt, antes);
      if (ext.tipo === 'gviz' && !parsed.ok) {
        setValidacaoImport({
          ok: false,
          erros: [
            'O link de edição (/edit) do Google Sheets altera cabeçalhos e apaga vagas com letras (como MT-1 e PCD-TE) quando lido pelo navegador.',
            'Como resolver em 10 segundos (escolha uma opção):',
            '1) RECOMENDADO (funciona com a planilha privada): Na própria Planilha Google, clique no menu "OrganizaVaga → Enviar aba atual para o App (Importar Ciclo)".',
            '2) Via link CSV: Na Planilha Google, clique em Arquivo → Compartilhar → Publicar na Web → escolha a aba e o formato "Valores separados por vírgula (.csv)" → Publicar, e cole esse link aqui.',
          ],
          avisos: [],
          parsed: null,
        });
        onToast('Use o menu OrganizaVaga na planilha ou o link "Publicar na Web (CSV)".');
      } else {
        validarTextoCsv(txt);
        onToast('Planilha carregada pelo link! Confira a validação abaixo.');
      }
    } catch (err) {
      const msg =
        String(err?.message || '').includes('Failed to fetch')
          ? 'O navegador bloqueou a leitura direta do link (planilha privada ou bloqueio CORS do Google). Opções: (1) Em Compartilhar na planilha, mude para "Qualquer pessoa com o link (Leitor)" e tente de novo; (2) Use o menu "OrganizaVaga → Enviar aba atual para o App" direto na Planilha Google (funciona com ela privada!); ou (3) Copie e cole o CSV abaixo.'
          : err.message;
      setValidacaoImport({ ok: false, erros: [msg], avisos: [] });
    } finally {
      setCarregandoLink(false);
    }
  }

  function validarTextoCsv(txt) {
    const parsed = parsearPlanilhaCSV(txt, antes);
    if (parsed.nomeCondominio) {
      setNomeCondInput(parsed.nomeCondominio);
    }
    if (!parsed.ok) {
      setValidacaoImport({ ok: false, erros: parsed.erros, avisos: parsed.avisos, parsed: null });
      return;
    }
    const val = validarDadosCiclo({ antes: parsed.antes, depois: parsed.depois, grupos });
    setValidacaoImport({
      ok: val.ok,
      erros: val.erros,
      avisos: [...(parsed.avisos || []), ...(val.avisos || [])],
      resumo: val.resumo,
      parsed,
    });
  }

  function handleBaixarModeloProximoAno() {
    const linhas = [
      `condominio;${nomeCondInput || nomeCondominio}`,
      'unidade;vaga_atual;vaga_destino;telefone;concluido;vaga_amiga;placa',
    ];
    const aptos = Object.keys(situacoes).sort((a, b) => Number(a) - Number(b));
    for (const a of aptos) {
      const s = situacoes[a];
      linhas.push(
        [a, s.vagaAtual, '', unidades[a]?.telefone || '', 'nao', (s.vagasAmigas || []).join('|'), s.placa || ''].join(';')
      );
    }
    baixarTexto(`modelo_ciclo_${novoAno}.csv`, linhas.join('\n'));
    onToast(`Modelo CSV baixado com o nome do condomínio e vagas atuais de ${cicloAtual}. Preencha vaga_destino no Google Sheets e importe!`);
  }

  function handlePreencherExemploCompleto() {
    const linhas = [
      `condominio;${nomeCondInput || nomeCondominio}`,
      'unidade;vaga_atual;vaga_destino;telefone;concluido;vaga_amiga;placa',
    ];
    const aptos = Object.keys(situacoes).sort((a, b) => Number(a) - Number(b));
    for (const a of aptos) {
      const s = situacoes[a];
      linhas.push(
        [
          a,
          s.vagaAtual,
          s.vagaDestino,
          unidades[a]?.telefone || '',
          s.estado === 'concluido' ? 'sim' : 'nao',
          (s.vagasAmigas || []).join('|'),
          s.placa || '',
        ].join(';')
      );
    }
    const csv = linhas.join('\n');
    setTextoCsv(csv);
    validarTextoCsv(csv);
    onToast(`Dados completos do ciclo ${cicloAtual} carregados (condomínio + partida + destino) para teste.`);
  }

  async function handleConfirmarImportacao() {
    if (!validacaoImport?.ok || !validacaoImport?.parsed) return;
    await onImportarCiclo({
      ano: novoAno,
      ...validacaoImport.parsed,
      nomeCondominio: validacaoImport.parsed.nomeCondominio || nomeCondInput,
      linkPlanilha,
    });
    setValidacaoImport(null);
    setTextoCsv('');
    onToast(`Ciclo ${novoAno} importado e ativado com sucesso!`);
  }

  const moradoresFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return Object.values(situacoes)
      .filter((s) => {
        const temAmiga = (s.vagasAmigas || []).length > 0;
        if (filtroStatus === 'amigas' && !temAmiga) return false;
        if (filtroStatus === 'sem_amigas' && temAmiga) return false;
        if (
          filtroStatus !== 'todos' &&
          filtroStatus !== 'amigas' &&
          filtroStatus !== 'sem_amigas' &&
          s.estado !== filtroStatus
        ) {
          return false;
        }
        if (!q) return true;
        const email = (unidades[s.apto]?.email || '').toLowerCase();
        return (
          s.apto.toLowerCase().includes(q) ||
          String(s.vagaAtual).toLowerCase().includes(q) ||
          String(s.vagaDestino).toLowerCase().includes(q) ||
          String(s.placa || '').toLowerCase().includes(q) ||
          email.includes(q)
        );
      })
      .sort((a, b) => Number(a.apto) - Number(b.apto));
  }, [situacoes, unidades, busca, filtroStatus]);

  return (
    <div className="main-container admin-wide">
      {/* Cabeçalho do ciclo */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div className="row-between">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={24} color="#1D4ED8" />
              <h1 className="card-title" style={{ margin: 0 }}>
                Painel do Síndico — Ciclo {cicloAtual}
              </h1>
              <span className={`badge ${estadoCiclo?.ciclo?.status === 'encerrado' ? 'neutral' : 'success'}`}>
                {estadoCiclo?.ciclo?.status === 'encerrado' ? 'Encerrado' : 'Em execução'}
              </span>
            </div>
            <div style={{ fontSize: 14, color: '#475569', marginTop: 4 }}>
              Administrador: <strong>{sessao.email}</strong> (configurável em <code>config/admins</code> no Firebase)
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label htmlFor="sel-ciclo" style={{ fontSize: 14, fontWeight: 700 }}>
              Ciclo:
            </label>
            <select
              id="sel-ciclo"
              className="select"
              style={{ minHeight: 44, width: 'auto', fontSize: 15, padding: '6px 12px' }}
              value={cicloAtual}
              onChange={(e) => {
                setPrevia(null);
                onTrocarCiclo(e.target.value);
              }}
            >
              {(ciclosDisponiveis || [{ ano: cicloAtual }]).map((c) => (
                <option key={c.ano} value={c.ano}>
                  Ciclo {c.ano} ({c.status || 'ativo'})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="progress-bar" style={{ marginTop: 14 }}>
          <div className="progress-fill" style={{ width: `${metricas.pct}%` }} />
        </div>
      </div>

      {/* Cards de métricas reais */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-label">Trocas Concluídas</div>
          <div className="metric-value" style={{ color: '#15803D' }}>
            {metricas.concluidas}/{metricas.total}
          </div>
          <div className="metric-sub">{metricas.pct}% finalizado</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Responderam Disponibilidade</div>
          <div className="metric-value" style={{ color: '#1D4ED8' }}>
            {metricas.responderam}/{metricas.total}
          </div>
          <div className="metric-sub">{metricas.total - metricas.responderam} faltam responder</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Aptos Vinculados</div>
          <div className="metric-value">{metricas.vinculados}</div>
          <div className="metric-sub">Contas Google vinculadas</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Ausentes / Vagas Amigas</div>
          <div className="metric-value">
            <span style={{ color: '#B91C1C' }}>{metricas.ausentes}</span>
            <span style={{ fontSize: 18, color: '#94A3B8' }}> / </span>
            <span style={{ color: '#1D4ED8' }}>{metricas.comAmigas}</span>
          </div>
          <div className="metric-sub">Ausentes (imóveis) / Com vaga amiga</div>
        </div>
      </div>

      {/* Abas */}
      <div className="tabs-bar">
        <button type="button" className={`tab-btn ${aba === 'motor' ? 'active' : ''}`} onClick={() => setAba('motor')}>
          Motor & Mutirões
        </button>
        <button
          type="button"
          className={`tab-btn ${aba === 'mapa' ? 'active' : ''}`}
          onClick={() => setAba('mapa')}
        >
          Mapa & Trocas{solicitacoesPendentes.length > 0 ? ` (${solicitacoesPendentes.length})` : ''}
        </button>
        <button
          type="button"
          className={`tab-btn ${aba === 'cadeias' ? 'active' : ''}`}
          onClick={() => setAba('cadeias')}
        >
          Cadeias & Pendências ({analise.gargalos.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${aba === 'planilha' ? 'active' : ''}`}
          onClick={() => setAba('planilha')}
        >
          Planilha & Ciclo Anual
        </button>
        <button
          type="button"
          className={`tab-btn ${aba === 'moradores' ? 'active' : ''}`}
          onClick={() => setAba('moradores')}
        >
          Moradores & Vínculos
        </button>
        <button
          type="button"
          className={`tab-btn ${aba === 'historico' ? 'active' : ''}`}
          onClick={() => setAba('historico')}
        >
          Histórico ({historico.length})
        </button>
      </div>

      {/* ABA 1: MOTOR E MUTIRÕES */}
      {aba === 'motor' && (
        <>
          {!firebaseConfigurado && (
            <div className="card" style={{ background: '#FEFCE8', borderColor: '#EAB308' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <FlaskConical size={22} color="#A16207" />
                <h2 className="card-title" style={{ margin: 0, fontSize: 19, color: '#713F12' }}>
                  Laboratório de Teste Local (aparece só no modo teste)
                </h2>
              </div>
              <p className="card-subtitle" style={{ fontSize: 15, color: '#713F12', marginBottom: 12 }}>
                Carregue respostas simuladas dos 210 moradores ou crie um novo ciclo anual para testar o Motor v3,
                mutirões, vagas amigas e ausentes em 1 clique:
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    setPrevia(null);
                    await onSimularLocal('completo');
                  }}
                >
                  1. Simular 100% respondido (35% carro fora + vagas amigas)
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={async () => {
                    setPrevia(null);
                    await onSimularLocal('com_ausentes');
                  }}
                >
                  2. Simular com 5% ausentes viajando
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={async () => {
                    setPrevia(null);
                    await onGerarCicloTesteLocal();
                  }}
                >
                  3. Gerar próximo ciclo anual de teste
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ color: '#B91C1C' }}
                  onClick={async () => {
                    setPrevia(null);
                    await onResetarLocal();
                  }}
                >
                  <RotateCcw size={16} />
                  Resetar teste
                </button>
              </div>
            </div>
          )}

          <div className="card">
            <h2 className="card-title">Calcular Plano de Trocas (Motor v3)</h2>
            <p className="card-subtitle">
              Considera frente/fundo, vagas amigas, carros fora por rotina, ausentes (imóveis) e a regra de{' '}
              <strong>nenhum vizinho prejudicado</strong>. Todo plano passa pelo verificador físico independente antes
              de aparecer.
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 14,
                marginBottom: 16,
              }}
            >
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="rua-max">Máximo de carros extras esperando na rua</label>
                <input
                  id="rua-max"
                  type="number"
                  min="0"
                  max="30"
                  className="input"
                  style={{ minHeight: 46 }}
                  value={ruaMax}
                  onChange={(e) => setRuaMax(e.target.value)}
                />
                <div className="help-text">Recomendado: 0 a 2 (prioridade é evitar carros fora).</div>
              </div>

              <div className="stack-sm" style={{ justifyContent: 'center' }}>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={cargaDescarga}
                    onChange={(e) => setCargaDescarga(e.target.checked)}
                  />
                  <span style={{ fontSize: 15 }}>Liberar vaga de Carga/Descarga neste dia</span>
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={enviarEmails}
                    onChange={(e) => setEnviarEmails(e.target.checked)}
                  />
                  <span style={{ fontSize: 15 }}>Enfileirar e-mails de confirmação gratuitos</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleCalcularPrevia}
              disabled={calculando}
            >
              {calculando ? <RefreshCw size={20} /> : <Play size={20} />}
              {calculando ? 'Calculando plano...' : 'Calcular prévia com dados reais'}
            </button>
          </div>

          {previa && (
            <div className="card" style={{ borderColor: '#1D4ED8' }}>
              <div className="row-between" style={{ marginBottom: 12 }}>
                <div>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    Prévia Calculada
                  </h2>
                  <div style={{ fontSize: 15, color: '#334155' }}>
                    Fecha <strong>{previa.concluidasTotal}</strong> de {previa.totalUnidades} unidades •{' '}
                    {previa.mutiroes.length} mutirão(ões) • {previa.pendentesFinal} pendentes
                  </div>
                </div>
                {previa.mutiroes.length > 0 && (
                  <button type="button" className="btn btn-success btn-sm" onClick={handlePublicar}>
                    <CalendarCheck size={18} />
                    Publicar mutirões agora
                  </button>
                )}
              </div>

              {previa.mutiroes.length === 0 ? (
                <div className="status-box warning" style={{ marginBottom: 0 }}>
                  Nenhum trecho fechou ainda com as disponibilidades informadas. Isso acontece quando poucos moradores
                  responderam ou quando faltam carros fora por rotina na mesma janela.
                </div>
              ) : (
                <div className="stack-sm">
                  {previa.mutiroes.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        border: '1.5px solid #CBD5E1',
                        borderRadius: 10,
                        padding: 14,
                        background: '#F8FAFC',
                      }}
                    >
                      <div className="row-between">
                        <strong>{m.janelaLabel}</strong>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span className="badge success">+{m.novasConcluidas.length} trocas</span>
                          <span className="badge info">Máx. extras na rua: {m.maxRuaExtra}</span>
                          <span className="badge success">Verificador físico: OK</span>
                        </div>
                      </div>
                      <div style={{ fontSize: 14, color: '#334155', marginTop: 6 }}>
                        Participantes ({m.participantes.length}): Aptos {m.participantes.slice(0, 20).join(', ')}
                        {m.participantes.length > 20 ? '...' : ''}
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ marginTop: 10, minHeight: 38, fontSize: 14 }}
                        onClick={() => setMutiraoAberto((cur) => (cur === m.id ? null : m.id))}
                      >
                        {mutiraoAberto === m.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        {mutiraoAberto === m.id
                          ? 'Ocultar roteiro'
                          : `Ver roteiro passo a passo (${m.passos.length} movimentos)`}
                      </button>
                      {mutiraoAberto === m.id && <RoteiroMutirao passos={m.passos} grupos={grupos} />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Mutirões já publicados */}
          <div className="card">
            <h2 className="card-title">Mutirões Publicados ({mutiroesPublicados.length})</h2>
            {mutiroesPublicados.length === 0 ? (
              <p className="card-subtitle" style={{ marginBottom: 0 }}>
                Nenhum mutirão publicado ainda. Calcule uma prévia acima para publicar.
              </p>
            ) : (
              <div className="stack-sm">
                {mutiroesPublicados.map((m) => {
                  const confs = Object.values(m.confirmacoes || {});
                  const sim = confs.filter((x) => x === 'confirmado').length;
                  const nao = confs.filter((x) => x === 'recusado').length;
                  const pubKey = `pub-${m.id}`;
                  return (
                    <div
                      key={m.id}
                      style={{
                        border: '1.5px solid #CBD5E1',
                        borderRadius: 10,
                        padding: 14,
                        background: '#F8FAFC',
                      }}
                    >
                      <div className="row-between">
                        <strong>{m.janelaLabel}</strong>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span className="badge success">{sim} confirmados</span>
                          {nao > 0 && <span className="badge danger">{nao} recusaram</span>}
                          <span className="badge neutral">{m.participantes.length} participantes</span>
                          <span className="badge info">Máx. extras rua: {m.maxRuaExtra ?? 0}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ marginTop: 10, minHeight: 38, fontSize: 14 }}
                        onClick={() => setMutiraoAberto((cur) => (cur === pubKey ? null : pubKey))}
                      >
                        {mutiraoAberto === pubKey ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        {mutiraoAberto === pubKey
                          ? 'Ocultar roteiro'
                          : `Ver roteiro passo a passo (${(m.passos || []).length} movimentos)`}
                      </button>
                      {mutiraoAberto === pubKey && <RoteiroMutirao passos={m.passos || []} grupos={grupos} />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ABA MAPA & TROCAS ENTRE VIZINHOS */}
      {aba === 'mapa' && (
        <>
          <EditorMapa
            key={`mapa-${cicloAtual}`}
            mapaInicial={estadoCiclo?.ciclo?.mapa}
            situacoes={situacoes}
            unidades={unidades}
            onSalvarMapa={onSalvarMapa}
            onTrocarDestino={onTrocarDestino}
            onToast={onToast}
          />

          {/* Troca pontual direta entre 2 apartamentos */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <ArrowLeftRight size={22} color="#1D4ED8" />
              <h2 className="card-title" style={{ margin: 0 }}>
                Troca Direta de Vaga entre 2 Vizinhos
              </h2>
            </div>
            <p className="card-subtitle">
              Se dois vizinhos combinaram trocar de vaga (por exemplo, por causa de carro grande / SUV), faça aqui. O
              Mapa, o Meu Plano dos dois moradores, o Motor v3 e o Histórico atualizam automaticamente.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 12 }}>
              <input
                type="text"
                className="input"
                style={{ minHeight: 46 }}
                placeholder="1º Apartamento (ex.: 302)"
                value={trocaAptoA}
                onChange={(e) => setTrocaAptoA(e.target.value)}
              />
              <input
                type="text"
                className="input"
                style={{ minHeight: 46 }}
                placeholder="2º Apartamento (ex.: 1603)"
                value={trocaAptoB}
                onChange={(e) => setTrocaAptoB(e.target.value)}
              />
              <input
                type="text"
                className="input"
                style={{ minHeight: 46 }}
                placeholder="Motivo (ex.: carro grande na parede)"
                value={trocaMotivo}
                onChange={(e) => setTrocaMotivo(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!trocaAptoA.trim() || !trocaAptoB.trim()}
              onClick={async () => {
                try {
                  await onTrocarDestino({
                    aptoA: trocaAptoA.trim(),
                    aptoB: trocaAptoB.trim(),
                    motivo: trocaMotivo.trim() || 'Ajuste direto pelo síndico',
                  });
                  setTrocaAptoA('');
                  setTrocaAptoB('');
                  setTrocaMotivo('');
                } catch (err) {
                  onToast(err.message || 'Não foi possível concluir a troca.');
                }
              }}
            >
              <ArrowLeftRight size={18} />
              Executar troca entre Apto {trocaAptoA || '...'} ↔ Apto {trocaAptoB || '...'}
            </button>
          </div>

          {/* Solicitações de troca enviadas pelos moradores */}
          <div className="card">
            <h2 className="card-title">
              Solicitações de Troca dos Moradores ({solicitacoesPendentes.length} pendente(s))
            </h2>
            {solicitacoesTroca.length === 0 ? (
              <p className="card-subtitle" style={{ marginBottom: 0 }}>
                Nenhuma solicitação de troca enviada pelos moradores neste ciclo.
              </p>
            ) : (
              <div className="stack-sm">
                {solicitacoesTroca.map((s) => {
                  const alvoAtual = alvosSolicitacao[s.id] ?? s.aptoAlvo ?? '';
                  return (
                    <div
                      key={s.id}
                      style={{
                        border: '1.5px solid #CBD5E1',
                        borderRadius: 10,
                        padding: 14,
                        background: '#F8FAFC',
                      }}
                    >
                      <div className="row-between">
                        <strong>
                          Apto {s.aptoSolicitante}
                          {s.aptoAlvo ? ` pediu troca com Apto ${s.aptoAlvo}` : ' solicitou troca de vaga'}
                        </strong>
                        <span
                          className={`badge ${
                            s.status === 'aprovada' ? 'success' : s.status === 'recusada' ? 'danger' : 'warning'
                          }`}
                        >
                          {s.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 15, color: '#334155', marginTop: 4 }}>{s.motivo}</div>
                      {s.status === 'pendente' && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
                          <input
                            type="text"
                            className="input"
                            style={{ minHeight: 40, width: 170, fontSize: 14, padding: '4px 10px' }}
                            placeholder="Apto parceiro (ex: 1203)"
                            value={alvoAtual}
                            onChange={(e) =>
                              setAlvosSolicitacao((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            style={{ minHeight: 40, fontSize: 14 }}
                            disabled={!alvoAtual.trim()}
                            onClick={async () => {
                              try {
                                await onTrocarDestino({
                                  aptoA: s.aptoSolicitante,
                                  aptoB: alvoAtual.trim(),
                                  motivo: s.motivo,
                                  solicitacaoId: s.id,
                                });
                              } catch (err) {
                                onToast(err.message);
                              }
                            }}
                          >
                            Aprovar e Trocar
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ minHeight: 40, fontSize: 14, color: '#B91C1C' }}
                            onClick={() =>
                              onRecusarSolicitacao({
                                solicitacaoId: s.id,
                                respostaAdmin: 'Não foi possível atender no momento.',
                              })
                            }
                          >
                            Recusar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ABA 2: CADEIAS E PENDÊNCIAS */}
      {aba === 'cadeias' && (
        <>
          <div className="card">
            <h2 className="card-title">Progresso por Cadeia ({analise.cadeias.length})</h2>
            <p className="card-subtitle">
              Cadeias que compartilham vagas amigas são agrupadas automaticamente para sincronizar os horários.
            </p>
            <div className="stack-sm">
              {analise.cadeias.map((c) => (
                <div
                  key={c.id}
                  style={{
                    border: '1.5px solid #CBD5E1',
                    borderRadius: 10,
                    padding: 14,
                    background: '#F8FAFC',
                  }}
                >
                  <div className="row-between">
                    <strong>
                      Cadeia {c.id}: {c.concluidos} de {c.total} concluídos
                    </strong>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          c.modo === 'concluida'
                            ? 'success'
                            : c.modo === 'mutirao'
                              ? 'info'
                              : c.modo === 'continuo'
                                ? 'warning'
                                : 'danger'
                        }`}
                      >
                        {c.modo === 'concluida'
                          ? 'Concluída'
                          : c.modo === 'mutirao'
                            ? 'Mutirão possível'
                            : c.modo === 'continuo'
                              ? 'Troca contínua'
                              : 'Pendente'}
                      </span>
                      {c.paresAmigos.length > 0 && (
                        <span className="badge info">
                          <Users size={14} /> {c.paresAmigos.length} par(es) amigo(s)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="progress-bar" style={{ height: 8 }}>
                    <div
                      className="progress-fill"
                      style={{ width: `${c.total ? Math.round((c.concluidos / c.total) * 100) : 0}%` }}
                    />
                  </div>
                  {c.gargalos.length > 0 && (
                    <div style={{ fontSize: 14, color: '#B91C1C', marginTop: 6 }}>
                      Faltam responder / ausentes: {c.gargalos.slice(0, 12).join(', ')}
                      {c.gargalos.length > 12 ? ` (+${c.gargalos.length - 12})` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h2 className="card-title">Pendências Ordenadas por Impacto</h2>
            <p className="card-subtitle">Moradores que travam mais vizinhos aparecem primeiro para você cobrar.</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Apto</th>
                    <th>Vaga Hoje → Nova</th>
                    <th>Estado</th>
                    <th>Impacto</th>
                    <th>Volta / Contato</th>
                  </tr>
                </thead>
                <tbody>
                  {analise.gargalos.slice(0, 50).map((g) => (
                    <tr key={g.apto}>
                      <td>
                        <strong>{g.apto}</strong>
                      </td>
                      <td>
                        {formatarVagaHumana(g.vagaAtual, grupos).titulo} → {formatarVagaHumana(g.vagaDestino, grupos).titulo}
                      </td>
                      <td>
                        <span className={`badge ${g.estado === 'ausente' ? 'danger' : 'neutral'}`}>
                          {LABEL_ESTADO[g.estado] || g.estado}
                        </span>
                      </td>
                      <td>
                        <strong>{g.impacto}</strong> vizinhos
                      </td>
                      <td>
                        {g.dataVolta ? `Volta: ${g.dataVolta}` : '—'}
                        {g.telefone ? ` • ${g.telefone}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ABA 3: PLANILHA E CICLO ANUAL */}
      {aba === 'planilha' && (
        <>
          {/* Semáforo de conexão com a Planilha Google */}
          <div
            className="card"
            style={{
              padding: '14px 16px',
              borderColor:
                infoConexaoPlanilha.cor === 'success'
                  ? '#86EFAC'
                  : infoConexaoPlanilha.cor === 'warning'
                    ? '#FCD34D'
                    : '#93C5FD',
              background:
                infoConexaoPlanilha.cor === 'success'
                  ? '#F0FDF4'
                  : infoConexaoPlanilha.cor === 'warning'
                    ? '#FFFBEB'
                    : '#EFF6FF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: 14, flex: '1 1 260px' }}>
              <strong style={{ display: 'block', color: '#0F172A', fontSize: 15 }}>
                {infoConexaoPlanilha.cor === 'success' ? '🟢 ' : infoConexaoPlanilha.cor === 'warning' ? '🟡 ' : '🔵 '}
                {infoConexaoPlanilha.titulo}
              </strong>
              <span style={{ color: '#334155' }}>{infoConexaoPlanilha.detalhe}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {infoConexaoPlanilha.url && (
                <a
                  href={infoConexaoPlanilha.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                  style={{ minHeight: 38, fontSize: 13, padding: '4px 12px', background: '#FFFFFF' }}
                >
                  <ExternalLink size={14} />
                  Abrir Planilha
                </a>
              )}
              {onRecarregarTudo && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ minHeight: 38, fontSize: 13, padding: '4px 12px', background: '#FFFFFF' }}
                  onClick={onRecarregarTudo}
                >
                  <RefreshCw size={14} />
                  Atualizar status
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <FileSpreadsheet size={24} color="#1D4ED8" />
              <h2 className="card-title" style={{ margin: 0 }}>
                Alimentar Novo Ciclo Anual (12 meses) por Planilha
              </h2>
            </div>
            <p className="card-subtitle">
              Cole o link da Planilha Google ou cole os dados CSV abaixo. Você pode informar todas as colunas (
              <code>unidade;vaga_atual;vaga_destino</code>) <strong>ou colar apenas o resultado do novo sorteio</strong>{' '}
              (<code>unidade;vaga</code>), que o app aproveita automaticamente a posição atual de {cicloAtual} como
              partida.
            </p>

            <div className="field">
              <label htmlFor="nome-condominio">Nome do Condomínio (personalizável / carregado da planilha)</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  id="nome-condominio"
                  type="text"
                  className="input"
                  style={{ flex: 1, minWidth: 240, minHeight: 46 }}
                  placeholder="Ex.: Condomínio Residencial Jardim Europa"
                  value={nomeCondInput}
                  onChange={(e) => setNomeCondInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!nomeCondInput.trim()}
                  onClick={() => onSalvarNomeCondominio(nomeCondInput)}
                >
                  Salvar nome
                </button>
              </div>
              <div className="help-text">
                Se a planilha tiver a linha <code>condominio;Nome do Prédio</code> no topo ou a coluna{' '}
                <code>condominio</code>, este campo é atualizado automaticamente ao importar.
              </div>
            </div>

            <div className="field">
              <label htmlFor="novo-ano">Ano do ciclo</label>
              <input
                id="novo-ano"
                type="text"
                className="input"
                style={{ maxWidth: 200, minHeight: 46 }}
                value={novoAno}
                onChange={(e) => setNovoAno(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="link-sheets">Link da Planilha Google (opcional)</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  id="link-sheets"
                  type="url"
                  className="input"
                  style={{ flex: 1, minWidth: 240, minHeight: 46 }}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  value={linkPlanilha}
                  onChange={(e) => setLinkPlanilha(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={carregandoLink || !linkPlanilha.trim()}
                  onClick={handleBuscarLinkGoogle}
                >
                  <Link2 size={18} />
                  {carregandoLink ? 'Carregando...' : 'Carregar pelo link'}
                </button>
              </div>
            </div>

            <div className="field">
              <div className="row-between" style={{ marginBottom: 8 }}>
                <label htmlFor="csv-area" style={{ margin: 0 }}>
                  Ou cole os dados CSV/TSV da planilha:
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={!temUnidadesNoCiclo}
                    onClick={handleBaixarModeloProximoAno}
                  >
                    <Download size={16} />
                    Baixar modelo CSV ({novoAno})
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={!temUnidadesNoCiclo}
                    onClick={handlePreencherExemploCompleto}
                  >
                    Carregar exemplo completo ({cicloAtual})
                  </button>
                </div>
              </div>
              <textarea
                id="csv-area"
                className="textarea"
                placeholder="unidade;vaga_atual;vaga_destino;telefone;concluido;vaga_amiga"
                value={textoCsv}
                onChange={(e) => setTextoCsv(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={!textoCsv.trim()}
                onClick={() => validarTextoCsv(textoCsv)}
              >
                Validar planilha
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!validacaoImport?.ok}
                onClick={handleConfirmarImportacao}
              >
                Importar e ativar ciclo {novoAno}
              </button>
            </div>

            {validacaoImport && (
              <div
                className={`status-box ${validacaoImport.ok ? 'success' : 'danger'}`}
                style={{ marginTop: 16, marginBottom: 0 }}
              >
                {validacaoImport.ok ? (
                  <>
                    <strong>Planilha validada sem erros!</strong>
                    <div style={{ fontSize: 15, marginTop: 4 }}>
                      {validacaoImport.resumo.totalUnidades} unidades • {validacaoImport.resumo.precisamTrocar} precisam
                      trocar • {validacaoImport.resumo.jaNoLugar} já no lugar.
                    </div>
                  </>
                ) : (
                  <>
                    <strong>Erros encontrados (corrija antes de publicar):</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 20, fontSize: 15 }}>
                      {validacaoImport.erros.slice(0, 15).map((e, idx) => (
                        <li key={idx}>{e}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="card-title">Exportar e Encerrar Ciclo {cicloAtual}</h2>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  baixarTexto(
                    `situacao_ciclo_${cicloAtual}.csv`,
                    gerarCsvSituacao(situacoes, unidades, nomeCondInput || nomeCondominio)
                  )
                }
              >
                <Download size={18} />
                Exportar Situação Atual (CSV)
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => baixarTexto(`historico_ciclo_${cicloAtual}.csv`, gerarCsvHistorico(historico))}
              >
                <Download size={18} />
                Exportar Histórico (CSV)
              </button>
              {estadoCiclo?.ciclo?.status !== 'encerrado' && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onEncerrarCiclo(cicloAtual)}
                >
                  Encerrar Ciclo {cicloAtual}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* ABA 4: MORADORES E VÍNCULOS */}
      {aba === 'moradores' && (
        <div className="card">
          <h2 className="card-title">Moradores, Vínculos e Correções</h2>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <input
              type="search"
              className="input"
              style={{ flex: 1, minWidth: 200, minHeight: 46 }}
              placeholder="Buscar por apto, vaga, placa ou e-mail..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 'auto', minHeight: 46, fontSize: 15 }}
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
            >
              <option value="todos">Todos os status</option>
              <option value="sem_resposta">Sem resposta</option>
              <option value="em_casa">Em casa</option>
              <option value="horarios">Com horários</option>
              <option value="carro_fora">Carro fora</option>
              <option value="ausente">Ausente</option>
              <option value="concluido">Concluído</option>
              <option value="amigas">Com vaga amiga</option>
              <option value="sem_amigas">Sem vaga amiga</option>
            </select>
          </div>
          <div style={{ fontSize: 14, color: '#475569', marginBottom: 10 }}>
            Mostrando <strong>{moradoresFiltrados.length}</strong> de {Object.keys(situacoes).length} moradores
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Apto</th>
                  <th>Vaga</th>
                  <th>Placa</th>
                  <th>Status</th>
                  <th>Vaga Amiga</th>
                  <th>E-mail vinculado</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {moradoresFiltrados.map((s) => {
                  const email = unidades[s.apto]?.email || '';
                  const concl = s.estado === 'concluido';
                  return (
                    <tr key={s.apto}>
                      <td>
                        <strong>{s.apto}</strong>
                      </td>
                      <td>
                        {formatarVagaHumana(s.vagaAtual, grupos).titulo} → {formatarVagaHumana(s.vagaDestino, grupos).titulo}
                      </td>
                      <td style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13 }}>
                        {s.placa || '—'}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            concl ? 'success' : s.estado === 'ausente' ? 'danger' : 'neutral'
                          }`}
                        >
                          {LABEL_ESTADO[s.estado] || s.estado}
                        </span>
                      </td>
                      <td>
                        {editandoAmigaApto === s.apto ? (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              className="input"
                              style={{ minHeight: 36, width: 130, padding: '4px 8px', fontSize: 14 }}
                              placeholder="Ex.: 177 ou 1203"
                              value={valorAmigaEdit}
                              onChange={(e) => setValorAmigaEdit(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ minHeight: 36, fontSize: 13, padding: '4px 10px' }}
                              onClick={async () => {
                                await onAdminEditarVagaAmiga(s.apto, valorAmigaEdit);
                                setEditandoAmigaApto(null);
                                setValorAmigaEdit('');
                              }}
                            >
                              Salvar
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ minHeight: 36, fontSize: 13, padding: '4px 8px' }}
                              onClick={() => {
                                setEditandoAmigaApto(null);
                                setValorAmigaEdit('');
                              }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span>{(s.vagasAmigas || []).join(', ') || '—'}</span>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ minHeight: 32, fontSize: 12, padding: '2px 8px' }}
                              onClick={() => {
                                setEditandoAmigaApto(s.apto);
                                setValorAmigaEdit((s.vagasAmigas || []).join(', '));
                              }}
                            >
                              {(s.vagasAmigas || []).length ? 'Editar' : '+ Definir'}
                            </button>
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 13 }}>{email || 'Não vinculado'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ minHeight: 36, fontSize: 13, padding: '4px 10px' }}
                            onClick={() => onAdminMarcarConcluido(s.apto, !concl)}
                          >
                            <CheckCircle2 size={14} />
                            {concl ? 'Desfazer' : 'Concluir'}
                          </button>
                          {email && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ minHeight: 36, fontSize: 13, padding: '4px 10px', color: '#B91C1C' }}
                              onClick={() => onDesfazerVinculo(s.apto)}
                            >
                              <Unlink size={14} />
                              Liberar vínculo
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 5: HISTÓRICO GERAL */}
      {aba === 'historico' && (
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={22} color="#1D4ED8" />
              <h2 className="card-title" style={{ margin: 0 }}>
                Histórico Completo (Ciclo {cicloAtual})
              </h2>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => baixarTexto(`historico_ciclo_${cicloAtual}.csv`, gerarCsvHistorico(historico))}
            >
              <Download size={16} />
              Baixar CSV
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data/Hora</th>
                  <th>Apto</th>
                  <th>Quem</th>
                  <th>Ação</th>
                  <th>Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((h) => (
                  <tr key={h.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>
                      {h.criadoEm ? new Date(h.criadoEm).toLocaleString('pt-BR') : '—'}
                    </td>
                    <td>
                      <strong>{h.apto}</strong>
                    </td>
                    <td style={{ fontSize: 13 }}>{h.email}</td>
                    <td>{h.acao}</td>
                    <td style={{ fontSize: 13 }}>{String(h.depois || h.antes || '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

