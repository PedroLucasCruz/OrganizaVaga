import React from 'react';
import { History } from 'lucide-react';

const NOME_ACAO = {
  vinculo_apartamento: 'Vinculou apartamento',
  atualizou_disponibilidade: 'Atualizou disponibilidade',
  marcou_troca_concluida: 'Marcou troca concluída',
  desfez_troca_concluida: 'Desfez troca concluída',
  confirmacao_mutirao: 'Respondeu mutirão',
  admin_desfez_vinculo: 'Síndico liberou vínculo',
  admin_editou_vaga_amiga: 'Síndico atualizou vaga amiga',
  salvou_mapa_garagem: 'Mapa da garagem atualizado',
  solicitou_troca_vizinho: 'Solicitou troca com vizinho',
  troca_pontual_vizinhos: 'Troca direta entre vizinhos aprovada',
  recusou_solicitacao_troca: 'Solicitação de troca recusada',
  importou_ciclo: 'Planilha do ciclo importada',
  publicou_mutiroes: 'Mutirões publicados',
  encerrou_ciclo: 'Ciclo encerrado',
  ciclo_inicializado: 'Ciclo inicializado',
};

function formatarData(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

export default function TelaHistorico({ apto, historico }) {
  const itens = (historico || []).filter((h) => String(h.apto) === String(apto));

  return (
    <div className="main-container">
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <History size={24} color="#1D4ED8" />
          <h1 className="card-title" style={{ margin: 0 }}>
            Meu histórico (Apto {apto})
          </h1>
        </div>
        <p className="card-subtitle">
          Todas as alterações ficam registradas aqui e também na planilha do condomínio.
        </p>

        {itens.length === 0 ? (
          <p style={{ color: '#475569' }}>Nenhuma alteração registrada ainda para o seu apartamento.</p>
        ) : (
          <div className="stack-sm">
            {itens.map((h) => (
              <div
                key={h.id}
                style={{
                  border: '1.5px solid #CBD5E1',
                  borderRadius: 10,
                  padding: 12,
                  background: '#F8FAFC',
                }}
              >
                <div className="row-between">
                  <strong>{NOME_ACAO[h.acao] || h.acao}</strong>
                  <span style={{ fontSize: 13, color: '#475569' }}>{formatarData(h.criadoEm)}</span>
                </div>
                <div style={{ fontSize: 14, color: '#334155', marginTop: 4 }}>Por: {h.email}</div>
                {h.depois && (
                  <div style={{ fontSize: 14, color: '#0F172A', marginTop: 4 }}>
                    <strong>Novo:</strong> {String(h.depois)}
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

