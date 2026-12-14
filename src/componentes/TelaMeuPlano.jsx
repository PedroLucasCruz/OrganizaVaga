import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Phone,
  RotateCcw,
  Users,
} from 'lucide-react';
import { descreverVaga } from '../motor/garagem.js';
import { descreverPassoHumano, formatarVagaHumana } from '../motor/formatar.js';

const LABEL_ESTADO = {
  em_casa: 'Em casa',
  horarios: 'Com horários',
  carro_fora: 'Carro fora (rotina)',
  ausente: 'Ausente / viajando',
  concluido: 'Já trocou',
  sem_resposta: 'Ainda não respondeu',
};

export default function TelaMeuPlano({
  apto,
  situacao,
  plano,
  grupos,
  vagasMeta = {},
  solicitacoesTroca = [],
  onMarcarConcluido,
  onConfirmarMutirao,
  onSolicitarTroca,
  onIrDisponibilidade,
  ocupado,
}) {
  const [abrirSolicitacao, setAbrirSolicitacao] = useState(false);
  const [aptoSugerido, setAptoSugerido] = useState('');
  const [motivoTroca, setMotivoTroca] = useState('');
  const [enviandoSol, setEnviandoSol] = useState(false);
  if (!situacao || !plano) {
    return (
      <div className="main-container">
        <div className="card">
          <h1 className="card-title">Apartamento não encontrado</h1>
          <p className="card-subtitle">Verifique o vínculo do seu apartamento com o síndico.</p>
        </div>
      </div>
    );
  }

  const infoAtual = descreverVaga(plano.vagaAtual, grupos);
  const infoDestino = descreverVaga(plano.vagaDestino, grupos);

  const corStatus =
    plano.status === 'concluido' || plano.status === 'pode_mover'
      ? 'success'
      : plano.status === 'mutirao_agendado'
        ? 'info'
        : plano.status === 'ausente'
          ? 'danger'
          : 'warning';

  const tituloStatus = {
    concluido: 'Troca concluída!',
    pode_mover: 'Pode trocar agora!',
    mutirao_agendado: 'Troca agendada',
    aguardando: 'Aguarde o caminho liberar',
    ausente: 'Você marcou ausência',
  }[plano.status];

  const minhaConfirmacao = plano.mutirao?.confirmacoes?.[apto] || null;
  const metaDestino = vagasMeta[String(plano.vagaDestino).toUpperCase()];
  const alertaCarroGrande = situacao.porteCarro === 'grande' && metaDestino?.porte === 'estreita';
  const minhasSolicitacoes = (solicitacoesTroca || []).filter(
    (s) => String(s.aptoSolicitante) === String(apto) || String(s.aptoAlvo) === String(apto)
  );

  async function handleEnviarSolicitacao(e) {
    e.preventDefault();
    if (!motivoTroca.trim() || !onSolicitarTroca) return;
    setEnviandoSol(true);
    try {
      await onSolicitarTroca({ aptoAlvo: aptoSugerido.trim(), motivo: motivoTroca.trim() });
      setAptoSugerido('');
      setMotivoTroca('');
      setAbrirSolicitacao(false);
    } finally {
      setEnviandoSol(false);
    }
  }

  return (
    <div className="main-container">
      {/* Banner principal de status */}
      <div className={`status-box ${corStatus}`}>
        <div className="status-heading">
          {corStatus === 'success' && <CheckCircle2 size={28} />}
          {corStatus === 'warning' && <Clock size={28} />}
          {corStatus === 'danger' && <AlertTriangle size={28} />}
          {corStatus === 'info' && <Calendar size={28} />}
          <span>{tituloStatus}</span>
        </div>
        <p style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{plano.mensagemPrincipal}</p>
      </div>

      {/* Aviso de compatibilidade de tamanho (SUV em vaga estreita) */}
      {alertaCarroGrande && (
        <div className="status-box warning">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <AlertTriangle size={22} />
            <strong>Atenção ao tamanho da nova vaga</strong>
          </div>
          <p style={{ margin: 0, fontSize: 16 }}>
            Sua nova vaga está marcada no mapa como <strong>restrita / próxima à parede</strong> e seu carro está
            cadastrado como <strong>Grande / SUV</strong>. Você pode solicitar uma troca com outro vizinho abaixo.
          </p>
        </div>
      )}

      {/* Aviso se ainda não preencheu disponibilidade */}
      {situacao.estado === 'sem_resposta' && (
        <div className="card" style={{ borderColor: '#1D4ED8', background: '#EFF6FF' }}>
          <strong style={{ fontSize: 19, display: 'block', marginBottom: 6 }}>
            Falta informar quando você está disponível
          </strong>
          <p style={{ margin: '0 0 14px', fontSize: 16 }}>
            Informe seus horários para o aplicativo encaixar sua troca no melhor dia, sem espera na rua.
          </p>
          <button type="button" className="btn btn-primary btn-full" onClick={onIrDisponibilidade}>
            Informar minha disponibilidade agora
          </button>
        </div>
      )}

      {/* Comparação visual Vaga Atual -> Nova Vaga */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="card-title" style={{ margin: 0, fontSize: 20 }}>
            Sua troca — Apto {apto}
          </h2>
          <span className="badge neutral">{LABEL_ESTADO[situacao.estado] || situacao.estado}</span>
        </div>

        <div className="vaga-compare">
          <div className="vaga-box">
            <div className="vaga-label">Sua vaga hoje</div>
            <div className="vaga-numero" style={{ fontSize: String(plano.vagaAtual).length > 4 ? 26 : 38 }}>
              {formatarVagaHumana(plano.vagaAtual, grupos).titulo}
            </div>
            <div className="vaga-meta">{infoAtual.andar}</div>
            <div className="vaga-meta" style={{ fontSize: 13 }}>
              {infoAtual.tipo} • {infoAtual.posicao}
            </div>
          </div>

          <ArrowRight size={30} color="#1D4ED8" />

          <div className="vaga-box dest">
            <div className="vaga-label">Sua nova vaga</div>
            <div className="vaga-numero" style={{ fontSize: String(plano.vagaDestino).length > 4 ? 26 : 38 }}>
              {formatarVagaHumana(plano.vagaDestino, grupos).titulo}
            </div>
            <div className="vaga-meta">{infoDestino.andar}</div>
            <div className="vaga-meta" style={{ fontSize: 13 }}>
              {infoDestino.tipo} • {infoDestino.posicao}
            </div>
          </div>
        </div>
      </div>

      {/* Mutirão agendado com confirmação */}
      {plano.mutirao && plano.status !== 'concluido' && (
        <div className="card" style={{ borderColor: '#93C5FD' }}>
          <h2 className="card-title" style={{ fontSize: 20 }}>
            Horário da sua troca: {plano.mutirao.janelaLabel}
          </h2>
          <div className="stack-sm" style={{ marginBottom: 16 }}>
            {plano.mutirao.meusPassos.map((raw) => {
              const p = descreverPassoHumano(raw, grupos);
              return (
                <div
                  key={p.ordem}
                  style={{
                    background: '#F8FAFC',
                    border: '1.5px solid #CBD5E1',
                    borderLeft: `5px solid ${p.tipo === 'chegada' ? '#86EFAC' : p.tipo === 'manobra' ? '#FCD34D' : '#93C5FD'}`,
                    borderRadius: 10,
                    padding: 14,
                  }}
                >
                  <div className="row-between" style={{ marginBottom: 4 }}>
                    <strong>Passo #{p.ordem}</strong>
                    <span className={`badge ${p.tipo === 'chegada' ? 'success' : p.tipo === 'manobra' ? 'warning' : 'info'}`}>
                      {p.etiqueta}
                    </span>
                  </div>
                  <div style={{ fontSize: 16, color: '#0F172A' }}>{p.instrucao}</div>
                </div>
              );
            })}
          </div>

          <div style={{ fontWeight: 700, marginBottom: 10 }}>
            Você confirma que consegue nesse horário?
          </div>
          {minhaConfirmacao && (
            <div style={{ marginBottom: 12 }}>
              <span className={`badge ${minhaConfirmacao === 'confirmado' ? 'success' : 'danger'}`}>
                Sua resposta atual: {minhaConfirmacao === 'confirmado' ? 'Confirmado' : 'Não posso nesse horário'}
              </span>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              className="btn btn-success"
              disabled={ocupado}
              onClick={() => onConfirmarMutirao(plano.mutirao.id, 'confirmado')}
            >
              Sim, confirmo
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={ocupado}
              onClick={() => onConfirmarMutirao(plano.mutirao.id, 'recusado')}
            >
              Não posso
            </button>
          </div>
        </div>
      )}

      {/* Quem precisa sair antes */}
      {plano.bloqueadores.length > 0 && plano.status !== 'concluido' && (
        <div className="card">
          <h2 className="card-title" style={{ fontSize: 20 }}>
            Quem precisa sair antes de você
          </h2>
          <div className="stack-sm">
            {plano.bloqueadores.map((b) => (
              <div
                key={b.apto}
                style={{
                  border: '1.5px solid #CBD5E1',
                  borderRadius: 10,
                  padding: 14,
                  background: '#F8FAFC',
                }}
              >
                <div className="row-between">
                  <strong style={{ fontSize: 18 }}>Apto {b.apto}</strong>
                  <span
                    className={`badge ${
                      b.estado === 'ausente' ? 'danger' : b.estado === 'sem_resposta' ? 'neutral' : 'info'
                    }`}
                  >
                    {LABEL_ESTADO[b.estado] || b.estado}
                  </span>
                </div>
                <div style={{ fontSize: 15, color: '#334155', marginTop: 4 }}>{b.motivo}</div>
                {b.dataVolta && (
                  <div style={{ fontSize: 15, color: '#B91C1C', fontWeight: 700, marginTop: 4 }}>
                    Previsão de volta: {b.dataVolta}
                  </div>
                )}
                {b.telefone && (
                  <a
                    href={`tel:${b.telefone.replace(/[^\d+]/g, '')}`}
                    className="btn btn-outline btn-sm"
                    style={{ marginTop: 10 }}
                  >
                    <Phone size={18} />
                    Contatar vizinho ({b.telefone})
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Vagas amigas */}
      {plano.amigos.length > 0 && (
        <div className="card" style={{ background: '#EFF6FF', borderColor: '#93C5FD' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Users size={22} color="#1D4ED8" />
            <h2 className="card-title" style={{ margin: 0, fontSize: 20 }}>
              Sua(s) vaga(s) amiga(s)
            </h2>
          </div>
          <div className="stack-sm">
            {plano.amigos.map((a) => (
              <div
                key={a.apto}
                style={{
                  background: '#FFFFFF',
                  border: '1.5px solid #BFDBFE',
                  borderRadius: 10,
                  padding: 12,
                }}
              >
                <div className="row-between">
                  <strong>
                    Apto {a.apto} (Vaga {a.vagaAtual} → {a.vagaDestino})
                  </strong>
                  <span className={`badge ${a.estado === 'concluido' ? 'success' : 'info'}`}>
                    {LABEL_ESTADO[a.estado] || a.estado}
                  </span>
                </div>
                {a.dataVolta && (
                  <div style={{ fontSize: 14, color: '#B91C1C', marginTop: 4 }}>Volta em: {a.dataVolta}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ação principal: Já mudei / Desfazer */}
      <div className="card">
        {plano.status !== 'concluido' ? (
          <>
            <p style={{ margin: '0 0 12px', fontSize: 16, color: '#334155' }}>
              Assim que seu carro já estiver estacionado na sua nova vaga (<strong>{plano.vagaDestino}</strong>), toque
              no botão abaixo para avisar os vizinhos:
            </p>
            <button
              type="button"
              className="btn btn-success btn-full"
              disabled={ocupado}
              onClick={() => onMarcarConcluido(true)}
            >
              <CheckCircle2 size={24} />
              Já mudei para a vaga {plano.vagaDestino}
            </button>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 12px', fontSize: 16, color: '#334155' }}>
              Marcou por engano? Você pode desfazer a qualquer momento:
            </p>
            <button
              type="button"
              className="btn btn-outline btn-full"
              disabled={ocupado}
              onClick={() => onMarcarConcluido(false)}
            >
              <RotateCcw size={20} />
              Desfazer (ainda não mudei)
            </button>
          </>
        )}
      </div>

      {/* Solicitar troca pontual com outro vizinho (ex.: carro grande não coube) */}
      <div className="card">
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ArrowLeftRight size={22} color="#1D4ED8" />
            <h2 className="card-title" style={{ margin: 0, fontSize: 19 }}>
              Precisa trocar de vaga com outro vizinho?
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setAbrirSolicitacao((v) => !v)}
          >
            {abrirSolicitacao ? 'Fechar' : 'Solicitar troca'}
          </button>
        </div>
        <p className="card-subtitle" style={{ marginTop: 6, marginBottom: abrirSolicitacao ? 14 : 0 }}>
          Ex.: seu carro é grande demais para a vaga sorteada ou combinou troca com outro apartamento. O síndico aprova e
          o mapa atualiza sozinho.
        </p>

        {abrirSolicitacao && (
          <form onSubmit={handleEnviarSolicitacao} style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="motivo-troca">Qual o motivo?</label>
              <input
                id="motivo-troca"
                type="text"
                className="input"
                placeholder="Ex.: Meu carro é SUV e a vaga fica colada na parede"
                value={motivoTroca}
                onChange={(e) => setMotivoTroca(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="apto-alvo">Já combinou com algum apartamento? (opcional)</label>
              <input
                id="apto-alvo"
                type="text"
                className="input"
                placeholder="Ex.: 1203 (deixe em branco se ainda não combinou)"
                value={aptoSugerido}
                onChange={(e) => setAptoSugerido(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={enviandoSol || !motivoTroca.trim()}>
              {enviandoSol ? 'Enviando...' : 'Enviar solicitação para o síndico'}
            </button>
          </form>
        )}

        {minhasSolicitacoes.length > 0 && (
          <div className="stack-sm" style={{ marginTop: 14 }}>
            <strong style={{ fontSize: 15 }}>Suas solicitações:</strong>
            {minhasSolicitacoes.map((s) => (
              <div
                key={s.id}
                style={{
                  border: '1px solid #CBD5E1',
                  borderRadius: 8,
                  padding: 10,
                  background: '#F8FAFC',
                  fontSize: 15,
                }}
              >
                <div className="row-between">
                  <strong>
                    Apto {s.aptoSolicitante}
                    {s.aptoAlvo ? ` ↔ Apto ${s.aptoAlvo}` : ''}
                  </strong>
                  <span
                    className={`badge ${
                      s.status === 'aprovada' ? 'success' : s.status === 'recusada' ? 'danger' : 'warning'
                    }`}
                  >
                    {s.status === 'aprovada' ? 'Aprovada' : s.status === 'recusada' ? 'Recusada' : 'Aguardando síndico'}
                  </span>
                </div>
                <div style={{ color: '#334155', marginTop: 4 }}>{s.motivo}</div>
                {s.respostaAdmin && (
                  <div style={{ color: '#475569', fontSize: 14, marginTop: 4 }}>
                    <strong>Síndico:</strong> {s.respostaAdmin}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

