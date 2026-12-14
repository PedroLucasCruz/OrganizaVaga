import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Car, ClipboardList, History, LogOut, ShieldCheck, User } from 'lucide-react';
import { firebaseConfigurado } from './servicos/firebase.js';
import {
  NOME_CONDOMINIO_PADRAO,
  atualizarVagasAmigasAdmin,
  carregarConfigGeral,
  carregarEstadoCiclo,
  carregarStatusSincronizacao,
  confirmarMutirao,
  criarOuImportarCiclo,
  desfazerVinculo,
  encerrarCiclo,
  gerarCicloTesteLocal,
  listarCiclos,
  marcarConcluido,
  observarSessao,
  publicarMutiroes,
  recusarSolicitacaoTroca,
  resetarBancoLocal,
  sair,
  salvarDisponibilidade,
  salvarMapaCiclo,
  salvarNomeCondominio,
  simularCenarioLocal,
  solicitarTrocaVizinho,
  trocarDestinoEntreAptos,
  verificarAdmin,
  vincularApartamento,
} from './servicos/repositorio.js';
import { planoDoMorador } from './motor/motor.js';
import TelaLogin from './componentes/TelaLogin.jsx';
import TelaVinculo from './componentes/TelaVinculo.jsx';
import TelaMeuPlano from './componentes/TelaMeuPlano.jsx';
import TelaDisponibilidade from './componentes/TelaDisponibilidade.jsx';
import TelaHistorico from './componentes/TelaHistorico.jsx';
import PainelSindico from './componentes/PainelSindico.jsx';

export default function App() {
  const [sessao, setSessao] = useState(undefined);
  const [nomeCondominio, setNomeCondominio] = useState(NOME_CONDOMINIO_PADRAO);
  const [ehAdmin, setEhAdmin] = useState(false);
  const [modoAdmin, setModoAdmin] = useState(false);
  const [cicloAtual, setCicloAtual] = useState('2026');
  const [ciclosDisponiveis, setCiclosDisponiveis] = useState([]);
  const [estadoCiclo, setEstadoCiclo] = useState(null);
  const [statusSync, setStatusSync] = useState(null);
  const [abaMorador, setAbaMorador] = useState('plano');
  const [ocupado, setOcupado] = useState(false);
  const [toast, setToast] = useState('');

  const mostrarToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((atual) => (atual === msg ? '' : atual)), 4200);
  }, []);

  useEffect(() => {
    carregarConfigGeral().then((cfg) => {
      if (cfg?.nomeCondominio) setNomeCondominio(cfg.nomeCondominio);
    });
    const unsub = observarSessao((s) => setSessao(s));
    return unsub;
  }, []);

  useEffect(() => {
    document.title = `OrganizaVaga — ${nomeCondominio}`;
  }, [nomeCondominio]);

  const recarregarDados = useCallback(
    async (anoAlvo = cicloAtual) => {
      const [lista, cfg] = await Promise.all([listarCiclos(), carregarConfigGeral()]);
      setCiclosDisponiveis(lista);
      if (cfg?.nomeCondominio) setNomeCondominio(cfg.nomeCondominio);

      // Se o ciclo selecionado ainda não existe no banco mas já existe um ciclo ativo, escolhe automaticamente o ativo
      let anoUsar = anoAlvo;
      const existeNaLista = lista.some((c) => String(c.ano) === String(anoAlvo));
      if (!existeNaLista && lista.length > 0) {
        const ativo = lista.find((c) => c.status !== 'encerrado') || lista[0];
        anoUsar = String(ativo.ano);
        setCicloAtual(anoUsar);
      }

      const [estado, sync] = await Promise.all([carregarEstadoCiclo(anoUsar), carregarStatusSincronizacao()]);
      setEstadoCiclo(estado);
      setStatusSync(sync);
    },
    [cicloAtual]
  );

  useEffect(() => {
    if (!sessao) {
      setEhAdmin(false);
      setModoAdmin(false);
      return;
    }
    let ativo = true;
    (async () => {
      const naListaAdmin = await verificarAdmin(sessao.email);
      if (!ativo) return;
      // No modo local, exige que o administrador tenha feito login com senha
      if (sessao.modoLocal && naListaAdmin && !sessao.adminAutenticado) {
        await sair();
        return;
      }
      const admin = sessao.modoLocal ? Boolean(naListaAdmin && sessao.adminAutenticado) : naListaAdmin;
      setEhAdmin(admin);
      if (admin) setModoAdmin(true);
      await recarregarDados(cicloAtual);
    })();
    return () => {
      ativo = false;
    };
  }, [sessao, cicloAtual, recarregarDados]);

  const meuApto = useMemo(() => {
    if (!sessao || !estadoCiclo) return null;
    // Busca síncrona no mapa carregado
    const email = sessao.email.toLowerCase();
    for (const [apto, info] of Object.entries(estadoCiclo.unidades || {})) {
      if ((info.email || '').toLowerCase() === email) return apto;
    }
    return null;
  }, [sessao, estadoCiclo]);

  // Monta plano do morador em tempo real a partir do estado atual
  const meuPlano = useMemo(() => {
    if (!meuApto || !estadoCiclo?.situacoes) return null;
    const antes = {};
    const depois = {};
    const disponibilidades = {};
    for (const [apto, s] of Object.entries(estadoCiclo.situacoes)) {
      antes[apto] = s.vagaAtual;
      depois[apto] = s.vagaDestino;
      disponibilidades[apto] = {
        estado: s.estado,
        janelas: s.janelas || [],
        carroForaJanelas: s.carroForaJanelas || [],
        dataVolta: s.dataVolta || '',
        podeContatar: Boolean(s.podeContatar),
        telefone: estadoCiclo.unidades?.[apto]?.telefone || '',
        vagasAmigas: s.vagasAmigas || [],
      };
    }
    return planoDoMorador({
      apto: meuApto,
      antes,
      depois,
      grupos: estadoCiclo.ciclo?.grupos,
      disponibilidades,
      mutiroes: estadoCiclo.mutiroes || [],
    });
  }, [meuApto, estadoCiclo]);

  async function handleVincular({ apto, vagasAmigas, porteCarro, placa }) {
    setOcupado(true);
    try {
      const res = await vincularApartamento({
        ano: cicloAtual,
        apto,
        email: sessao.email,
        nome: sessao.nome,
        vagasAmigas,
        porteCarro,
        placa,
      });
      if (res.ok) {
        await recarregarDados(cicloAtual);
        setAbaMorador('disponibilidade');
        mostrarToast(`Apartamento ${apto} vinculado! Agora informe sua disponibilidade.`);
      }
      return res;
    } finally {
      setOcupado(false);
    }
  }

  async function handleSalvarDisponibilidade(dados) {
    setOcupado(true);
    try {
      await salvarDisponibilidade({
        ano: cicloAtual,
        apto: meuApto,
        email: sessao.email,
        dados,
      });
      await recarregarDados(cicloAtual);
      setAbaMorador('plano');
      mostrarToast('Disponibilidade salva com sucesso!');
    } catch (err) {
      mostrarToast(err.message || 'Erro ao salvar.');
    } finally {
      setOcupado(false);
    }
  }

  async function handleMarcarConcluido(concluido) {
    setOcupado(true);
    try {
      await marcarConcluido({
        ano: cicloAtual,
        apto: meuApto,
        email: sessao.email,
        concluido,
      });
      await recarregarDados(cicloAtual);
      mostrarToast(concluido ? 'Troca marcada como concluída!' : 'Marcação desfeita.');
    } catch (err) {
      mostrarToast(err.message || 'Erro ao atualizar.');
    } finally {
      setOcupado(false);
    }
  }

  async function handleConfirmarMutirao(mutiraoId, resposta) {
    setOcupado(true);
    try {
      await confirmarMutirao({
        ano: cicloAtual,
        mutiraoId,
        apto: meuApto,
        email: sessao.email,
        resposta,
      });
      await recarregarDados(cicloAtual);
      mostrarToast(resposta === 'confirmado' ? 'Presença confirmada no mutirão!' : 'Resposta registrada.');
    } catch (err) {
      mostrarToast(err.message || 'Erro ao registrar confirmação.');
    } finally {
      setOcupado(false);
    }
  }

  if (sessao === undefined) {
    return (
      <div className="main-container" style={{ textAlign: 'center', paddingTop: 64 }}>
        Carregando...
      </div>
    );
  }

  return (
    <div className="app-shell">
      {!firebaseConfigurado && (
        <div className="banner-demo">
          Modo de teste local (dados reais do sorteio 2026). Para produção com Google Login e Firestore, preencha{' '}
          <code>.env.local</code>.
        </div>
      )}

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <Car size={28} />
            <div>
              OrganizaVaga
              <span className="brand-sub">
                {nomeCondominio} • Ciclo {cicloAtual}
              </span>
            </div>
          </div>

          {sessao && (
            <div className="topbar-actions">
              {ehAdmin && (
                <button
                  type="button"
                  className={`btn btn-sm ${modoAdmin ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setModoAdmin((v) => !v)}
                >
                  {modoAdmin ? <User size={18} /> : <ShieldCheck size={18} />}
                  {modoAdmin ? 'Ver como Morador' : 'Painel do Síndico'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  sair();
                  mostrarToast('Você saiu da conta.');
                }}
              >
                <LogOut size={18} />
                Sair
              </button>
            </div>
          )}
        </div>
      </header>

      {toast && <div className="toast">{toast}</div>}

      {!sessao ? (
        <TelaLogin nomeCondominio={nomeCondominio} onErro={mostrarToast} />
      ) : !estadoCiclo ? (
        <div className="main-container" style={{ textAlign: 'center', paddingTop: 48 }}>
          Carregando dados do condomínio...
        </div>
      ) : modoAdmin && ehAdmin ? (
        <PainelSindico
          sessao={sessao}
          nomeCondominio={nomeCondominio}
          cicloAtual={cicloAtual}
          ciclosDisponiveis={ciclosDisponiveis}
          estadoCiclo={estadoCiclo}
          statusSync={statusSync}
          onRecarregarTudo={() => recarregarDados(cicloAtual)}
          onTrocarCiclo={async (novo) => {
            setCicloAtual(novo);
            await recarregarDados(novo);
          }}
          onSalvarNomeCondominio={async (novoNome) => {
            const r = await salvarNomeCondominio({
              nomeCondominio: novoNome,
              adminEmail: sessao.email,
              ano: cicloAtual,
            });
            if (r.ok) {
              setNomeCondominio(r.nomeCondominio);
              await recarregarDados(cicloAtual);
              mostrarToast(`Nome atualizado para "${r.nomeCondominio}".`);
            }
          }}
          onPublicarMutiroes={async ({ mutiroes, enviarEmails }) => {
            const r = await publicarMutiroes({
              ano: cicloAtual,
              mutiroes,
              enviarEmails,
              unidades: estadoCiclo.unidades,
              nomeCondominio,
              adminEmail: sessao.email,
            });
            await recarregarDados(cicloAtual);
            return r;
          }}
          onDesfazerVinculo={async (apto) => {
            await desfazerVinculo({ ano: cicloAtual, apto, adminEmail: sessao.email });
            await recarregarDados(cicloAtual);
            mostrarToast(`Vínculo do Apto ${apto} liberado.`);
          }}
          onAdminMarcarConcluido={async (apto, concluido) => {
            await marcarConcluido({ ano: cicloAtual, apto, email: sessao.email, concluido });
            await recarregarDados(cicloAtual);
            mostrarToast(`Apto ${apto} atualizado.`);
          }}
          onAdminEditarVagaAmiga={async (apto, vagasAmigas) => {
            await atualizarVagasAmigasAdmin({
              ano: cicloAtual,
              apto,
              vagasAmigas,
              adminEmail: sessao.email,
            });
            await recarregarDados(cicloAtual);
            mostrarToast(`Vaga amiga do Apto ${apto} salva com sucesso.`);
          }}
          onSalvarMapa={async (mapa) => {
            const res = await salvarMapaCiclo({ ano: cicloAtual, mapa, adminEmail: sessao.email });
            if (res.ok) await recarregarDados(cicloAtual);
            return res;
          }}
          onTrocarDestino={async ({ aptoA, aptoB, motivo, solicitacaoId }) => {
            await trocarDestinoEntreAptos({
              ano: cicloAtual,
              aptoA,
              aptoB,
              motivo,
              solicitacaoId,
              adminEmail: sessao.email,
            });
            await recarregarDados(cicloAtual);
            mostrarToast(`Troca concluída: Apto ${aptoA} ↔ Apto ${aptoB}. Mapa e motor atualizados!`);
          }}
          onRecusarSolicitacao={async ({ solicitacaoId, respostaAdmin }) => {
            await recusarSolicitacaoTroca({
              ano: cicloAtual,
              solicitacaoId,
              respostaAdmin,
              adminEmail: sessao.email,
            });
            await recarregarDados(cicloAtual);
            mostrarToast('Solicitação recusada.');
          }}
          onImportarCiclo={async (dados) => {
            await criarOuImportarCiclo({ ...dados, adminEmail: sessao.email });
            setCicloAtual(String(dados.ano));
            await recarregarDados(String(dados.ano));
          }}
          onEncerrarCiclo={async (ano) => {
            await encerrarCiclo({ ano, adminEmail: sessao.email });
            await recarregarDados(ano);
            mostrarToast(`Ciclo ${ano} encerrado.`);
          }}
          onSimularLocal={async (tipo) => {
            const r = await simularCenarioLocal({ ano: cicloAtual, tipo, adminEmail: sessao.email });
            await recarregarDados(cicloAtual);
            mostrarToast(
              `Cenário carregado no ciclo ${cicloAtual}: ${r.qtdFora} carros fora por rotina e ${r.qtdAusentes} ausentes.`
            );
          }}
          onGerarCicloTesteLocal={async () => {
            const proximoAno = String(
              Math.max(...ciclosDisponiveis.map((c) => Number(c.ano) || 2026), Number(cicloAtual) || 2026) + 1
            );
            await gerarCicloTesteLocal({ anoBase: cicloAtual, novoAno: proximoAno, adminEmail: sessao.email });
            setCicloAtual(proximoAno);
            await recarregarDados(proximoAno);
            mostrarToast(`Ciclo de teste ${proximoAno} criado com novo sorteio válido!`);
          }}
          onResetarLocal={async () => {
            await resetarBancoLocal({ adminEmail: sessao.email });
            setCicloAtual('2026');
            await recarregarDados('2026');
            mostrarToast('Dados de teste local restaurados para o estado inicial de 2026.');
          }}
          onToast={mostrarToast}
        />
      ) : !meuApto ? (
        <TelaVinculo
          sessao={sessao}
          cicloAtual={cicloAtual}
          planilhaConfigurada={Boolean(estadoCiclo.ciclo?.planilhaConfigurada)}
          situacoes={estadoCiclo.situacoes}
          grupos={estadoCiclo.ciclo?.grupos}
          onVincular={handleVincular}
          onRecarregar={() => recarregarDados(cicloAtual)}
          salvando={ocupado}
        />
      ) : (
        <>
          {abaMorador === 'plano' && (
            <TelaMeuPlano
              apto={meuApto}
              situacao={estadoCiclo.situacoes[meuApto]}
              plano={meuPlano}
              grupos={estadoCiclo.ciclo?.grupos}
              vagasMeta={estadoCiclo.ciclo?.vagasMeta || {}}
              solicitacoesTroca={estadoCiclo.solicitacoesTroca || []}
              onMarcarConcluido={handleMarcarConcluido}
              onConfirmarMutirao={handleConfirmarMutirao}
              onSolicitarTroca={async ({ aptoAlvo, motivo }) => {
                await solicitarTrocaVizinho({
                  ano: cicloAtual,
                  apto: meuApto,
                  email: sessao.email,
                  aptoAlvo,
                  motivo,
                });
                await recarregarDados(cicloAtual);
                mostrarToast('Solicitação de troca enviada para o síndico!');
              }}
              onIrDisponibilidade={() => setAbaMorador('disponibilidade')}
              ocupado={ocupado}
            />
          )}
          {abaMorador === 'disponibilidade' && (
            <TelaDisponibilidade
              apto={meuApto}
              situacao={estadoCiclo.situacoes[meuApto]}
              onSalvar={handleSalvarDisponibilidade}
              salvando={ocupado}
            />
          )}
          {abaMorador === 'historico' && <TelaHistorico apto={meuApto} historico={estadoCiclo.historico} />}

          <nav className="bottom-nav" aria-label="Menu principal">
            <button
              type="button"
              className={abaMorador === 'plano' ? 'active' : ''}
              onClick={() => setAbaMorador('plano')}
            >
              <ClipboardList size={24} />
              Meu Plano
            </button>
            <button
              type="button"
              className={abaMorador === 'disponibilidade' ? 'active' : ''}
              onClick={() => setAbaMorador('disponibilidade')}
            >
              <Calendar size={24} />
              Horários
            </button>
            <button
              type="button"
              className={abaMorador === 'historico' ? 'active' : ''}
              onClick={() => setAbaMorador('historico')}
            >
              <History size={24} />
              Histórico
            </button>
          </nav>
        </>
      )}
    </div>
  );
}

