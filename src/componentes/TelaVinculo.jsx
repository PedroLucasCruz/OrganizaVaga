import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Users } from 'lucide-react';
import { descreverVaga, indexarGaragem } from '../motor/garagem.js';
import { formatarVagaHumana } from '../motor/formatar.js';

export default function TelaVinculo({
  sessao,
  cicloAtual,
  situacoes,
  grupos,
  onVincular,
  salvando,
}) {
  const [apto, setApto] = useState('');
  const [amigasSelecionadas, setAmigasSelecionadas] = useState([]);
  const [vagaAmigaManual, setVagaAmigaManual] = useState('');
  const [erro, setErro] = useState('');

  const aptosOrdenados = useMemo(
    () => Object.keys(situacoes || {}).sort((a, b) => Number(a) - Number(b)),
    [situacoes]
  );

  // Normaliza o que o morador digita ("Apto 302", "0302", " 302 " -> "302")
  const aptoLimpo = useMemo(() => {
    const bruto = apto.trim().replace(/^apto\.?\s*/i, '');
    if (!bruto) return '';
    if (situacoes?.[bruto]) return bruto;
    const semZeroEsq = bruto.replace(/^0+/, '');
    if (semZeroEsq && situacoes?.[semZeroEsq]) return semZeroEsq;
    return bruto;
  }, [apto, situacoes]);

  const sitSelecionada = situacoes?.[aptoLimpo] || null;
  const semListaImportada = aptosOrdenados.length === 0;

  // Sugere automaticamente vizinhos que dividem a mesma dupla/tripla na vaga atual ou na vaga nova
  const vizinhosSugeridos = useMemo(() => {
    if (!sitSelecionada) return [];
    const { grupoDe } = indexarGaragem(grupos);
    const donoAtual = {};
    const donoDestino = {};
    for (const [k, s] of Object.entries(situacoes || {})) {
      donoAtual[s.vagaAtual] = k;
      donoDestino[s.vagaDestino] = k;
    }

    const candidatos = new Map();
    for (const v of grupoDe[sitSelecionada.vagaAtual] || []) {
      const outro = donoAtual[v];
      if (outro && outro !== aptoLimpo) {
        candidatos.set(outro, {
          apto: outro,
          vaga: v,
          motivo: `Divide a mesma fila hoje (vaga ${v})`,
        });
      }
    }
    for (const v of grupoDe[sitSelecionada.vagaDestino] || []) {
      const outro = donoDestino[v];
      if (outro && outro !== aptoLimpo && !candidatos.has(outro)) {
        candidatos.set(outro, {
          apto: outro,
          vaga: v,
          motivo: `Vai dividir a mesma fila nova (vaga ${v})`,
        });
      }
    }
    return [...candidatos.values()];
  }, [sitSelecionada, situacoes, grupos, aptoLimpo]);

  function toggleAmiga(valor) {
    setAmigasSelecionadas((prev) =>
      prev.includes(valor) ? prev.filter((x) => x !== valor) : [...prev, valor]
    );
  }

  function adicionarAmigaManual() {
    const v = vagaAmigaManual.trim().toUpperCase();
    if (!v) return;
    if (!amigasSelecionadas.includes(v)) {
      setAmigasSelecionadas((prev) => [...prev, v]);
    }
    setVagaAmigaManual('');
  }

  async function handleConfirmar(e) {
    e.preventDefault();
    setErro('');
    if (semListaImportada) {
      setErro(
        `A lista de apartamentos do Ciclo ${cicloAtual || ''} ainda não foi importada pelo síndico. Peça ao administrador para importar a planilha no Painel do Síndico.`
      );
      return;
    }
    if (!aptoLimpo) {
      setErro('Digite o número do seu apartamento.');
      return;
    }
    if (!sitSelecionada) {
      setErro(`Apartamento "${aptoLimpo}" não foi encontrado na lista deste ciclo. Confira o número e tente novamente.`);
      return;
    }
    const res = await onVincular({
      apto: aptoLimpo,
      vagasAmigas: amigasSelecionadas,
    });
    if (!res.ok) {
      setErro(res.erro || 'Não foi possível vincular este apartamento.');
    }
  }

  const infoAtual = sitSelecionada ? descreverVaga(sitSelecionada.vagaAtual, grupos) : null;
  const infoDestino = sitSelecionada ? descreverVaga(sitSelecionada.vagaDestino, grupos) : null;

  return (
    <div className="main-container">
      <form className="card" onSubmit={handleConfirmar}>
        <h1 className="card-title">Passo 1: Qual é o seu apartamento?</h1>
        <p className="card-subtitle">
          Você entrou como <strong>{sessao.email}</strong>. Informe seu apartamento para ver sua vaga.
        </p>

        {semListaImportada && (
          <div className="status-box warning" style={{ padding: 14, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <AlertTriangle size={20} />
              <strong>Aguardando importação da planilha</strong>
            </div>
            <div style={{ fontSize: 15 }}>
              A lista de apartamentos ainda não foi carregada no sistema pelo síndico. Assim que a planilha for
              importada no Painel do Síndico, seu apartamento aparecerá aqui automaticamente.
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor="campo-apto">Número do apartamento</label>
          <input
            id="campo-apto"
            list="lista-aptos"
            className="input"
            inputMode="numeric"
            placeholder="Ex.: 302, 1203, 1620..."
            value={apto}
            onChange={(e) => {
              setApto(e.target.value);
              setAmigasSelecionadas([]);
              setErro('');
            }}
          />
          <datalist id="lista-aptos">
            {aptosOrdenados.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <div className="help-text">
            {aptoLimpo && !sitSelecionada && !semListaImportada ? (
              <span style={{ color: '#B91C1C', fontWeight: 700 }}>
                Apartamento {aptoLimpo} não encontrado na lista. Confira o número digitado.
              </span>
            ) : (
              'Apenas o primeiro morador a vincular fica dono deste apartamento no app.'
            )}
          </div>
        </div>

        {sitSelecionada && (
          <>
            <div className="card" style={{ background: '#F8FAFC', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, marginBottom: 10, fontSize: 17 }}>
                Confirme se estas são suas vagas (Apto {aptoLimpo}):
              </div>
              <div className="vaga-compare">
                <div className="vaga-box">
                  <div className="vaga-label">Vaga Hoje</div>
                  <div className="vaga-numero" style={{ fontSize: String(sitSelecionada.vagaAtual).length > 4 ? 24 : 38 }}>
                    {formatarVagaHumana(sitSelecionada.vagaAtual, grupos).titulo}
                  </div>
                  <div className="vaga-meta">
                    {infoAtual.andar} • {infoAtual.tipo}
                  </div>
                </div>
                <ArrowRight size={28} color="#1D4ED8" />
                <div className="vaga-box dest">
                  <div className="vaga-label">Nova Vaga</div>
                  <div className="vaga-numero" style={{ fontSize: String(sitSelecionada.vagaDestino).length > 4 ? 24 : 38 }}>
                    {formatarVagaHumana(sitSelecionada.vagaDestino, grupos).titulo}
                  </div>
                  <div className="vaga-meta">
                    {infoDestino.andar} • {infoDestino.tipo}
                  </div>
                </div>
              </div>
            </div>

            <div className="card" style={{ background: '#EFF6FF', borderColor: '#93C5FD', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Users size={22} color="#1D4ED8" />
                <strong style={{ fontSize: 18 }}>Você tem alguma vaga amiga? (opcional)</strong>
              </div>
              <p style={{ margin: '0 0 12px', fontSize: 15, color: '#1E3A8A' }}>
                Se você fez parceria no sorteio (por exemplo, vaga 178 com 177) ou combinou de trocar junto com um
                vizinho, selecione abaixo. O aplicativo coloca vocês no mesmo mutirão para facilitar.
              </p>

              {vizinhosSugeridos.length > 0 && (
                <div className="stack-sm" style={{ marginBottom: 12 }}>
                  {vizinhosSugeridos.map((v) => {
                    const marcado = amigasSelecionadas.includes(v.vaga) || amigasSelecionadas.includes(v.apto);
                    return (
                      <button
                        type="button"
                        key={v.apto}
                        className={`janela-btn ${marcado ? 'selected' : ''}`}
                        onClick={() => toggleAmiga(v.vaga)}
                      >
                        <span>
                          <strong>Vaga {v.vaga}</strong> (Apto {v.apto}) — {v.motivo}
                        </span>
                        {marcado && <CheckCircle2 size={22} />}
                      </button>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="input"
                  style={{ minHeight: 48 }}
                  placeholder="Outra vaga ou apto amigo (ex.: 177)"
                  value={vagaAmigaManual}
                  onChange={(e) => setVagaAmigaManual(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ minHeight: 48 }}
                  onClick={adicionarAmigaManual}
                >
                  Adicionar
                </button>
              </div>

              {amigasSelecionadas.length > 0 && (
                <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {amigasSelecionadas.map((a) => (
                    <span key={a} className="badge info" style={{ padding: '6px 12px', fontSize: 15 }}>
                      Vaga/Apto amigo: {a}
                      <button
                        type="button"
                        onClick={() => toggleAmiga(a)}
                        aria-label={`Remover ${a}`}
                        style={{ border: 'none', background: 'transparent', fontWeight: 800, color: '#1D4ED8' }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {erro && (
          <div className="status-box danger" style={{ padding: 14, marginBottom: 14 }}>
            <strong>Atenção:</strong> {erro}
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={!aptoLimpo || salvando}
        >
          <CheckCircle2 size={22} />
          {salvando ? 'Salvando...' : 'Confirmar meu apartamento'}
        </button>
      </form>
    </div>
  );
}

