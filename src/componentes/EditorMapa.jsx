import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Download,
  GripVertical,
  Layers,
  Plus,
  RotateCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  PORTES_VAGA,
  TIPOS_BLOCO,
  criarBloco,
  criarMapaVazio,
  exportarMapaParaCsv,
  extrairGeometriaDoMapa,
  importarMapaDeCsv,
  verificarConflitosPorte,
} from '../motor/mapa.js';

function proximoNumeroSugerido(mapa) {
  let max = 0;
  for (const a of mapa?.andares || []) {
    for (const b of a.blocos || []) {
      for (const v of b.vagas || []) {
        const n = Number(String(v.codigo || '').replace(/\D+/g, ''));
        if (Number.isFinite(n) && n > max) max = n;
      }
    }
  }
  return max + 1;
}

export default function EditorMapa({
  mapaInicial,
  situacoes = {},
  unidades = {},
  onSalvarMapa,
  onTrocarDestino,
  onToast,
}) {
  const [mapa, setMapa] = useState(() => (mapaInicial?.andares?.length ? mapaInicial : criarMapaVazio()));
  const [andarId, setAndarId] = useState(() => (mapaInicial?.andares?.[0]?.id || 'terreo'));

  useEffect(() => {
    if (mapaInicial?.andares?.length) {
      setMapa(mapaInicial);
      setAndarId((cur) => (mapaInicial.andares.some((a) => a.id === cur) ? cur : mapaInicial.andares[0].id));
    }
  }, [mapaInicial]);
  const [modo, setModo] = useState('editar'); // 'editar' | 'ver_atual' | 'ver_destino'
  const [ferramentaAtiva, setFerramentaAtiva] = useState(null); // para toque/clique no celular
  const [blocoSelId, setBlocoSelId] = useState(null);
  const [dragInfo, setDragInfo] = useState(null);
  const [selecionadosTroca, setSelecionadosTroca] = useState([]); // até 2 aptos selecionados no mapa
  const [salvando, setSalvando] = useState(false);
  const [novoAndarNome, setNovoAndarNome] = useState('');
  const [mostrarImportCsv, setMostrarImportCsv] = useState(false);
  const [csvMapaTexto, setCsvMapaTexto] = useState('');

  const andarAtual = mapa.andares.find((a) => a.id === andarId) || mapa.andares[0];

  // Mapeia vaga -> situação do apartamento (para mostrar no mapa em tempo real!)
  const { donoAtualPorVaga, donoDestinoPorVaga } = useMemo(() => {
    const atual = {};
    const dest = {};
    for (const [apto, s] of Object.entries(situacoes)) {
      if (s.vagaAtual) atual[String(s.vagaAtual).toUpperCase()] = s;
      if (s.vagaDestino) dest[String(s.vagaDestino).toUpperCase()] = s;
    }
    return { donoAtualPorVaga: atual, donoDestinoPorVaga: dest };
  }, [situacoes]);

  const geoAtual = useMemo(() => extrairGeometriaDoMapa(mapa), [mapa]);
  const conflitosPorte = useMemo(
    () =>
      verificarConflitosPorte({
        situacoes,
        vagasMeta: geoAtual.vagasMeta,
        campoVaga: modo === 'ver_atual' ? 'vagaAtual' : 'vagaDestino',
      }),
    [situacoes, geoAtual.vagasMeta, modo]
  );

  const blocoSelecionado = (andarAtual?.blocos || []).find((b) => b.id === blocoSelId) || null;

  function atualizarAndar(fn) {
    setMapa((prev) => ({
      ...prev,
      andares: prev.andares.map((a) => (a.id === andarAtual.id ? fn(a) : a)),
    }));
  }

  function adicionarBlocoEm(tipo, x, y) {
    const num = proximoNumeroSugerido(mapa);
    const novo = criarBloco({ tipo, x, y, numeroInicial: num });
    atualizarAndar((a) => ({
      ...a,
      blocos: [...a.blocos.filter((b) => !(b.x === x && b.y === y)), novo],
    }));
    setBlocoSelId(novo.id);
    setFerramentaAtiva(null);
  }

  function moverBlocoPara(blocoId, x, y) {
    atualizarAndar((a) => {
      const alvo = a.blocos.find((b) => b.id === blocoId);
      if (!alvo) return a;
      const ocupado = a.blocos.find((b) => b.id !== blocoId && b.x === x && b.y === y);
      if (ocupado) {
        // Troca de posição os dois blocos no grid
        return {
          ...a,
          blocos: a.blocos.map((b) => {
            if (b.id === blocoId) return { ...b, x, y };
            if (b.id === ocupado.id) return { ...b, x: alvo.x, y: alvo.y };
            return b;
          }),
        };
      }
      return {
        ...a,
        blocos: a.blocos.map((b) => (b.id === blocoId ? { ...b, x, y } : b)),
      };
    });
  }

  function handleDropCelula(e, x, y) {
    e.preventDefault();
    if (!dragInfo) return;
    if (dragInfo.origem === 'paleta') {
      adicionarBlocoEm(dragInfo.tipo, x, y);
    } else if (dragInfo.origem === 'bloco') {
      moverBlocoPara(dragInfo.blocoId, x, y);
    }
    setDragInfo(null);
  }

  function handleClickCelulaVazia(x, y) {
    if (modo === 'editar' && ferramentaAtiva) {
      adicionarBlocoEm(ferramentaAtiva, x, y);
    }
  }

  function atualizarBlocoSelecionado(fn) {
    if (!blocoSelId) return;
    atualizarAndar((a) => ({
      ...a,
      blocos: a.blocos.map((b) => (b.id === blocoSelId ? fn(b) : b)),
    }));
  }

  function removerBlocoSelecionado() {
    if (!blocoSelId) return;
    atualizarAndar((a) => ({ ...a, blocos: a.blocos.filter((b) => b.id !== blocoSelId) }));
    setBlocoSelId(null);
  }

  function handleAdicionarAndar() {
    const nome = novoAndarNome.trim();
    if (!nome) return;
    const id = `${nome.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    setMapa((prev) => ({
      ...prev,
      andares: [...prev.andares, { id, nome, colunas: 10, linhas: 8, blocos: [] }],
    }));
    setAndarId(id);
    setNovoAndarNome('');
  }

  async function handleSalvar() {
    setSalvando(true);
    try {
      const res = await onSalvarMapa(mapa);
      if (res && !res.ok) {
        onToast(`Erro no mapa: ${(res.erros || []).join('; ')}`);
      } else {
        onToast(
          `Mapa salvo! ${res?.totalVagas || geoAtual.totalVagas} vaga(s) configurada(s)${
            res?.aplicouNoMotor ? ' e aplicada(s) ao Motor v3.' : '.'
          }`
        );
      }
    } finally {
      setSalvando(false);
    }
  }

  function handleExportarCsv() {
    const csv = exportarMapaParaCsv(mapa);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mapa_garagem.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportarCsv() {
    const res = importarMapaDeCsv(csvMapaTexto);
    if (!res.ok) {
      onToast(res.erro);
      return;
    }
    setMapa(res.mapa);
    setAndarId(res.mapa.andares[0].id);
    setMostrarImportCsv(false);
    setCsvMapaTexto('');
    onToast('Mapa importado do CSV! Clique em "Salvar Mapa" para gravar.');
  }

  function toggleSelecionarAptoTroca(apto) {
    if (!apto) return;
    setSelecionadosTroca((prev) => {
      if (prev.includes(apto)) return prev.filter((x) => x !== apto);
      if (prev.length >= 2) return [prev[1], apto];
      return [...prev, apto];
    });
  }

  async function executarTrocaNoMapa() {
    if (selecionadosTroca.length !== 2) return;
    const [a, b] = selecionadosTroca;
    await onTrocarDestino({
      aptoA: a,
      aptoB: b,
      motivo: 'Troca direta pelo Mapa da Garagem',
    });
    setSelecionadosTroca([]);
  }

  const mapaDono = modo === 'ver_atual' ? donoAtualPorVaga : donoDestinoPorVaga;

  // Mapa rápido (x,y) -> bloco
  const blocosPorPos = new Map();
  for (const b of andarAtual?.blocos || []) {
    blocosPorPos.set(`${b.x},${b.y}`, b);
  }

  return (
    <div className="card">
      <div className="row-between" style={{ marginBottom: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={22} color="#1D4ED8" />
            <h2 className="card-title" style={{ margin: 0 }}>
              Mapa Interativo da Garagem (Arrastar e Soltar)
            </h2>
          </div>
          <p className="card-subtitle" style={{ marginBottom: 0, marginTop: 4 }}>
            Arraste os blocos de vagas para montar o desenho do prédio. Conforme os moradores vinculam seus
            apartamentos, o mapa mostra cada unidade em tempo real.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleExportarCsv}>
            <Download size={16} />
            Exportar Mapa CSV
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setMostrarImportCsv((v) => !v)}>
            <Upload size={16} />
            Importar Mapa CSV
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleSalvar} disabled={salvando}>
            <Save size={16} />
            {salvando ? 'Salvando...' : 'Salvar Mapa'}
          </button>
        </div>
      </div>

      {mostrarImportCsv && (
        <div className="card" style={{ background: '#F8FAFC', marginBottom: 14 }}>
          <label style={{ fontWeight: 700, display: 'block', marginBottom: 6 }}>
            Cole o CSV da aba <code>Mapa</code>:
          </label>
          <textarea
            className="textarea"
            placeholder="andar;bloco_id;tipo;x;y;orientacao;vagas_frente_fundo;portes"
            value={csvMapaTexto}
            onChange={(e) => setCsvMapaTexto(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleImportarCsv}>
              Carregar no Editor
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setMostrarImportCsv(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Alertas de validação do mapa ou conflito de tamanho de carro */}
      {!geoAtual.ok && (
        <div className="status-box danger" style={{ padding: 12, marginBottom: 12, fontSize: 14 }}>
          <strong>Atenção no mapa:</strong> {geoAtual.erros.join(' | ')}
        </div>
      )}
      {conflitosPorte.length > 0 && (
        <div className="status-box warning" style={{ padding: 12, marginBottom: 12, fontSize: 14 }}>
          <AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          <strong>{conflitosPorte.length} alerta(s) de carro grande em vaga restrita/parede:</strong>{' '}
          {conflitosPorte.map((c) => `Apto ${c.apto} (Vaga ${c.vaga})`).join(', ')}
        </div>
      )}

      {/* Barra de modos e andares */}
      <div className="row-between" style={{ marginBottom: 12, gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`tab-btn ${modo === 'editar' ? 'active' : ''}`}
            style={{ minHeight: 38, fontSize: 14 }}
            onClick={() => {
              setModo('editar');
              setSelecionadosTroca([]);
            }}
          >
            Editar Mapa (Drag & Drop)
          </button>
          <button
            type="button"
            className={`tab-btn ${modo === 'ver_atual' ? 'active' : ''}`}
            style={{ minHeight: 38, fontSize: 14 }}
            onClick={() => {
              setModo('ver_atual');
              setBlocoSelId(null);
            }}
          >
            Ver Posição Atual (Hoje)
          </button>
          <button
            type="button"
            className={`tab-btn ${modo === 'ver_destino' ? 'active' : ''}`}
            style={{ minHeight: 38, fontSize: 14 }}
            onClick={() => {
              setModo('ver_destino');
              setBlocoSelId(null);
            }}
          >
            Ver Destino (Pós-Sorteio) + Trocar
          </button>
        </div>

        {/* Andares */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {mapa.andares.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`filtro-chip ${andarAtual.id === a.id ? 'active' : ''}`}
              onClick={() => {
                setAndarId(a.id);
                setBlocoSelId(null);
              }}
            >
              {a.nome} ({a.blocos.length})
            </button>
          ))}
          <input
            type="text"
            className="input"
            style={{ minHeight: 36, width: 120, padding: '4px 8px', fontSize: 13 }}
            placeholder="+ Andar (ex: 1SS)"
            value={novoAndarNome}
            onChange={(e) => setNovoAndarNome(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ minHeight: 36, padding: '4px 10px', fontSize: 13 }}
            onClick={handleAdicionarAndar}
            disabled={!novoAndarNome.trim()}
          >
            <Plus size={14} /> Andar
          </button>
        </div>
      </div>

      {/* Paleta Drag-and-Drop (somente no modo editar) */}
      {modo === 'editar' && (
        <div className="mapa-paleta">
          <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 6 }}>
            Arraste um bloco para o grid (ou clique no bloco e depois na célula vazia):
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {TIPOS_BLOCO.map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={() => setDragInfo({ origem: 'paleta', tipo: t.id })}
                onDragEnd={() => setDragInfo(null)}
                onClick={() => setFerramentaAtiva((cur) => (cur === t.id ? null : t.id))}
                className={`paleta-item ${ferramentaAtiva === t.id ? 'ativo' : ''}`}
                style={{ background: t.cor, borderColor: t.borda }}
                title={t.descricao}
              >
                <GripVertical size={14} />
                <span>{t.label}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ minHeight: 32, fontSize: 12, padding: '2px 10px' }}
              onClick={() => atualizarAndar((a) => ({ ...a, colunas: Math.min(20, a.colunas + 2) }))}
            >
              + Colunas ({andarAtual.colunas})
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ minHeight: 32, fontSize: 12, padding: '2px 10px' }}
              onClick={() => atualizarAndar((a) => ({ ...a, linhas: Math.min(16, a.linhas + 2) }))}
            >
              + Linhas ({andarAtual.linhas})
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ minHeight: 32, fontSize: 12, padding: '2px 10px', color: '#B91C1C' }}
              onClick={() => {
                atualizarAndar((a) => ({ ...a, blocos: [] }));
                setBlocoSelId(null);
              }}
            >
              Limpar andar
            </button>
          </div>
        </div>
      )}

      {/* Barra de troca direta no modo Ver Destino */}
      {modo === 'ver_destino' && (
        <div className="status-box info" style={{ padding: 12, marginBottom: 12, fontSize: 15 }}>
          <div className="row-between">
            <span>
              <strong>Troca rápida no mapa:</strong> clique em 2 vagas ocupadas para trocar o destino entre os vizinhos
              (ex.: quando um carro grande não coube).{' '}
              {selecionadosTroca.length > 0 && <strong>Selecionados: Apto {selecionadosTroca.join(' ↔ Apto ')}</strong>}
            </span>
            {selecionadosTroca.length === 2 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={executarTrocaNoMapa}>
                <ArrowLeftRight size={16} />
                Trocar Apto {selecionadosTroca[0]} ↔ Apto {selecionadosTroca[1]}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Grid do Mapa + Painel de Propriedades */}
      <div className="mapa-layout">
        <div className="mapa-grid-scroll">
          <div
            className="mapa-grid"
            style={{
              gridTemplateColumns: `repeat(${andarAtual.colunas}, minmax(92px, 1fr))`,
            }}
          >
            {Array.from({ length: andarAtual.linhas }).map((_, y) =>
              Array.from({ length: andarAtual.colunas }).map((__, x) => {
                const bloco = blocosPorPos.get(`${x},${y}`);
                const def = bloco ? TIPOS_BLOCO.find((t) => t.id === bloco.tipo) : null;

                if (!bloco) {
                  return (
                    <div
                      key={`${x}-${y}`}
                      className={`mapa-celula vazia ${ferramentaAtiva ? 'pronta' : ''}`}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropCelula(e, x, y)}
                      onClick={() => handleClickCelulaVazia(x, y)}
                    />
                  );
                }

                return (
                  <div
                    key={bloco.id}
                    draggable={modo === 'editar'}
                    onDragStart={() => setDragInfo({ origem: 'bloco', blocoId: bloco.id })}
                    onDragEnd={() => setDragInfo(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDropCelula(e, x, y)}
                    onClick={() => {
                      if (modo === 'editar') setBlocoSelId(bloco.id);
                    }}
                    className={`mapa-bloco ${blocoSelId === bloco.id ? 'selecionado' : ''} ${
                      bloco.orientacao === 'horizontal' ? 'horiz' : 'vert'
                    }`}
                    style={{ background: def?.cor || '#FFF', borderColor: def?.borda || '#94A3B8' }}
                  >
                    {bloco.tipo === 'corredor' ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>Corredor</span>
                    ) : (
                      (bloco.vagas || []).map((v, idx) => {
                        const cod = String(v.codigo || '').toUpperCase();
                        const sit = modo !== 'editar' ? mapaDono[cod] : null;
                        const vinculado = sit ? Boolean(unidades[sit.apto]?.email) : false;
                        const alertaSuv = sit && sit.porteCarro === 'grande' && v.porte === 'estreita';
                        const marcadoTroca = sit && selecionadosTroca.includes(sit.apto);

                        return (
                          <div
                            key={`${bloco.id}-${idx}`}
                            className={`mapa-slot ${marcadoTroca ? 'troca-sel' : ''} ${alertaSuv ? 'alerta-suv' : ''}`}
                            onClick={(e) => {
                              if (modo === 'ver_destino' && sit) {
                                e.stopPropagation();
                                toggleSelecionarAptoTroca(sit.apto);
                              }
                            }}
                          >
                            <div className="mapa-slot-top">
                              <strong>{cod || '?'}</strong>
                              {idx === 0 && bloco.vagas.length > 1 && <span className="tag-frente">Frente</span>}
                              {v.porte === 'estreita' && (
                                <span title="Vaga restrita / parede (evitar carro grande)">🧱</span>
                              )}
                              {v.porte === 'ampla' && <span title="Vaga ampla (boa para SUV)">⭐</span>}
                            </div>
                            {modo !== 'editar' && (
                              <>
                                <div className={`mapa-slot-apto ${vinculado ? 'vinc' : ''}`}>
                                  {sit ? `Apto ${sit.apto}` : 'Livre'}
                                  {alertaSuv && ' ⚠️'}
                                </div>
                                {sit?.placa && (
                                  <div
                                    style={{
                                      fontSize: 10,
                                      fontFamily: 'ui-monospace, Consolas, monospace',
                                      fontWeight: 700,
                                      color: '#1E293B',
                                      background: '#E2E8F0',
                                      borderRadius: 4,
                                      padding: '1px 4px',
                                      marginTop: 2,
                                      display: 'inline-block',
                                    }}
                                  >
                                    {sit.placa}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Painel lateral de propriedades do bloco selecionado */}
        {modo === 'editar' && blocoSelecionado && (
          <div className="mapa-inspector">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: 16 }}>Configurar Bloco</strong>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ minHeight: 34, padding: '2px 8px', color: '#B91C1C' }}
                onClick={removerBlocoSelecionado}
              >
                <Trash2 size={15} /> Excluir
              </button>
            </div>

            <div style={{ marginBottom: 10 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm btn-full"
                style={{ minHeight: 38, fontSize: 14 }}
                onClick={() =>
                  atualizarBlocoSelecionado((b) => ({
                    ...b,
                    orientacao: b.orientacao === 'horizontal' ? 'vertical' : 'horizontal',
                  }))
                }
              >
                <RotateCw size={15} />
                Orientação: {blocoSelecionado.orientacao === 'horizontal' ? 'Horizontal' : 'Vertical'}
              </button>
            </div>

            {blocoSelecionado.vagas.length > 0 && (
              <div className="stack-sm">
                <div style={{ fontSize: 13, color: '#475569' }}>
                  Ordem das vagas (a 1ª fica na <strong>Frente</strong>, junto ao corredor):
                </div>
                {blocoSelecionado.vagas.map((v, i) => (
                  <div
                    key={i}
                    style={{
                      background: '#F8FAFC',
                      border: '1px solid #CBD5E1',
                      borderRadius: 8,
                      padding: 8,
                    }}
                  >
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      {i === 0 ? '1ª vaga (Frente — sai primeiro)' : `${i + 1}ª vaga (presa atrás)`}
                    </label>
                    <input
                      type="text"
                      className="input"
                      style={{ minHeight: 38, fontSize: 15, padding: '4px 8px', marginBottom: 6 }}
                      value={v.codigo}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        atualizarBlocoSelecionado((b) => ({
                          ...b,
                          vagas: b.vagas.map((item, idx) => (idx === i ? { ...item, codigo: val } : item)),
                        }));
                      }}
                    />
                    <select
                      className="select"
                      style={{ minHeight: 36, fontSize: 13, padding: '4px 8px' }}
                      value={v.porte || 'padrao'}
                      onChange={(e) => {
                        const val = e.target.value;
                        atualizarBlocoSelecionado((b) => ({
                          ...b,
                          vagas: b.vagas.map((item, idx) => (idx === i ? { ...item, porte: val } : item)),
                        }));
                      }}
                    >
                      {PORTES_VAGA.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ fontSize: 13, color: '#475569', marginTop: 10 }}>
        Legenda: 🧱 Vaga restrita/parede (evitar carro grande) • ⭐ Vaga ampla (boa para SUV) • Borda verde no modo
        visualização = morador já vinculou conta Google • ⚠️ Carro grande em vaga restrita.
      </div>
    </div>
  );
}

