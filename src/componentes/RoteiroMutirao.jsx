import React, { useMemo, useState } from 'react';
import { ArrowRight, Bike, Car, Search, ShieldAlert, Sparkles, Users } from 'lucide-react';
import { agruparPassosDidaticos } from '../motor/formatar.js';

function PassoCard({ p }) {
  const corBorda =
    p.tipo === 'chegada'
      ? '#86EFAC'
      : p.tipo === 'manobra' || p.tipo === 'volta'
        ? '#FCD34D'
        : '#BFDBFE';
  const corFundoEtiqueta =
    p.tipo === 'chegada'
      ? 'success'
      : p.tipo === 'manobra' || p.tipo === 'volta'
        ? 'warning'
        : 'info';

  return (
    <div className="passo-card" style={{ borderLeftColor: corBorda }}>
      <div className="passo-topo">
        <div className="passo-id">
          <span className="passo-num">#{p.ordem}</span>
          <strong className="passo-apto">Apto {p.unidade}</strong>
          {p.categoria === 'moto' && (
            <span className="badge neutral" style={{ fontSize: 12 }}>
              <Bike size={13} /> Moto
            </span>
          )}
          {p.categoria === 'pcd' && (
            <span className="badge info" style={{ fontSize: 12 }}>
              PcD
            </span>
          )}
          {(p.amigosNoTrecho || []).length > 0 && (
            <span className="badge info" style={{ fontSize: 12 }}>
              <Users size={13} /> Vaga amiga: Apto {p.amigosNoTrecho.join(', ')}
            </span>
          )}
        </div>
        <span className={`badge ${corFundoEtiqueta}`} style={{ fontSize: 12 }}>
          {p.etiqueta}
        </span>
      </div>

      <div className="passo-rota">
        <div className="passo-vaga">
          <span className="passo-vaga-lbl">De</span>
          <strong>{p.origem.titulo}</strong>
          <small>{p.origem.subtitulo}</small>
        </div>
        <ArrowRight size={20} color="#1D4ED8" style={{ flexShrink: 0 }} />
        <div className="passo-vaga dest">
          <span className="passo-vaga-lbl">Para</span>
          <strong>{p.destino.titulo}</strong>
          <small>{p.destino.subtitulo}</small>
        </div>
      </div>

      <div className="passo-instrucao">{p.instrucao}</div>
    </div>
  );
}

export default function RoteiroMutirao({ passos, grupos }) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [modoVisao, setModoVisao] = useState('etapas'); // 'etapas' | 'sequencia'

  const { enriquecidos, blocos, resumo } = useMemo(
    () => agruparPassosDidaticos(passos, grupos),
    [passos, grupos]
  );

  const filtrarPasso = (p) => {
    if (filtro === 'carros' && p.categoria !== 'carro') return false;
    if (filtro === 'motos' && p.categoria !== 'moto') return false;
    if (filtro === 'pcd' && p.categoria !== 'pcd') return false;
    if (filtro === 'manobras' && p.tipo !== 'manobra' && p.tipo !== 'volta') return false;
    if (filtro === 'amigas' && !(p.amigosNoTrecho || []).length) return false;

    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return (
      String(p.unidade).toLowerCase().includes(q) ||
      String(p.de).toLowerCase().includes(q) ||
      String(p.para).toLowerCase().includes(q) ||
      p.origem.completo.toLowerCase().includes(q) ||
      p.destino.completo.toLowerCase().includes(q) ||
      (p.amigosNoTrecho || []).some((a) => String(a).toLowerCase().includes(q))
    );
  };

  const listaFiltrada = useMemo(() => enriquecidos.filter(filtrarPasso), [enriquecidos, filtro, busca]);
  const blocosFiltrados = useMemo(
    () =>
      blocos
        .map((b) => ({ ...b, passos: b.passos.filter(filtrarPasso) }))
        .filter((b) => b.passos.length > 0),
    [blocos, filtro, busca]
  );

  return (
    <div className="roteiro-box">
      {/* Legenda / Resumo rápido */}
      <div className="roteiro-resumo">
        <div className="roteiro-pill success">
          <strong>{resumo.chegadas}</strong>
          <span>Chegadas diretas (já estavam fora)</span>
        </div>
        <div className="roteiro-pill info">
          <strong>{resumo.trocas}</strong>
          <span>Trocas diretas (vaga → vaga)</span>
        </div>
        <div className="roteiro-pill warning">
          <strong>{resumo.manobras}</strong>
          <span>Manobras temporárias</span>
        </div>
        <div className="roteiro-pill neutral">
          <strong>{resumo.motos + resumo.pcds}</strong>
          <span>Motos ({resumo.motos}) e PcD ({resumo.pcds})</span>
        </div>
      </div>

      {/* Busca e Filtros */}
      <div className="roteiro-controles">
        <div style={{ position: 'relative', flex: 1, minWidth: 210 }}>
          <Search
            size={18}
            color="#64748B"
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="search"
            className="input"
            style={{ minHeight: 44, paddingLeft: 38, fontSize: 15 }}
            placeholder="Encontrar Apto ou Vaga (ex.: 302, 178, Moto)..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`tab-btn ${modoVisao === 'etapas' ? 'active' : ''}`}
            style={{ minHeight: 40, padding: '6px 12px', fontSize: 13 }}
            onClick={() => setModoVisao('etapas')}
          >
            <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Por Etapas
          </button>
          <button
            type="button"
            className={`tab-btn ${modoVisao === 'sequencia' ? 'active' : ''}`}
            style={{ minHeight: 40, padding: '6px 12px', fontSize: 13 }}
            onClick={() => setModoVisao('sequencia')}
          >
            Ordem #1 a #{resumo.total}
          </button>
        </div>
      </div>

      <div className="roteiro-filtros">
        {[
          ['todos', `Todos (${resumo.total})`],
          ['carros', `Carros (${resumo.total - resumo.motos - resumo.pcds})`],
          ['manobras', `Manobras temporárias (${resumo.manobras})`],
          ['motos', `Motos (${resumo.motos})`],
          ['pcd', `PcD (${resumo.pcds})`],
          ['amigas', `Com vaga amiga (${resumo.comAmigos})`],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`filtro-chip ${filtro === id ? 'active' : ''}`}
            onClick={() => setFiltro(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Lista de passos */}
      {listaFiltrada.length === 0 ? (
        <div className="status-box warning" style={{ marginTop: 12, marginBottom: 0 }}>
          Nenhum movimento encontrado para esse filtro/busca.
        </div>
      ) : modoVisao === 'etapas' ? (
        <div className="roteiro-blocos">
          {blocosFiltrados.map((bloco) => (
            <div key={bloco.id} className="roteiro-bloco">
              <div className="roteiro-bloco-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {bloco.categoria === 'moto' ? (
                    <Bike size={20} color="#1D4ED8" />
                  ) : bloco.categoria === 'pcd' ? (
                    <ShieldAlert size={20} color="#1D4ED8" />
                  ) : (
                    <Car size={20} color="#1D4ED8" />
                  )}
                  <strong>{bloco.titulo}</strong>
                </div>
                <span className="badge neutral">{bloco.passos.length} passos</span>
              </div>
              <p className="roteiro-bloco-desc">{bloco.descricao}</p>
              <div className="passos-grid">
                {bloco.passos.map((p) => (
                  <PassoCard key={p.ordem} p={p} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="passos-grid" style={{ marginTop: 12 }}>
          {listaFiltrada.map((p) => (
            <PassoCard key={p.ordem} p={p} />
          ))}
        </div>
      )}
    </div>
  );
}

