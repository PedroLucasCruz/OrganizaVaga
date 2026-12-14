import React, { useEffect, useState } from 'react';
import { Calendar, Car, CheckCircle2, Clock, Home, Plane, Users } from 'lucide-react';
import { JANELAS_PADRAO } from '../motor/motor.js';
import { PORTES_CARRO } from '../motor/mapa.js';

export default function TelaDisponibilidade({
  apto,
  situacao,
  onSalvar,
  salvando,
}) {
  const [estado, setEstado] = useState(
    situacao?.estado === 'sem_resposta' || situacao?.estado === 'concluido'
      ? 'em_casa'
      : situacao?.estado || 'em_casa'
  );
  const [janelas, setJanelas] = useState(situacao?.janelas || []);
  const [carroForaJanelas, setCarroForaJanelas] = useState(
    (situacao?.carroForaJanelas || []).map((x) => (typeof x === 'string' ? x : x.janelaId))
  );
  const [horaChegada, setHoraChegada] = useState(situacao?.horaChegada || '');
  const [dataVolta, setDataVolta] = useState(situacao?.dataVolta || '');
  const [podeContatar, setPodeContatar] = useState(Boolean(situacao?.podeContatar));
  const [vagasAmigas, setVagasAmigas] = useState(situacao?.vagasAmigas || []);
  const [porteCarro, setPorteCarro] = useState(situacao?.porteCarro || 'medio');
  const [placa, setPlaca] = useState(situacao?.placa || '');
  const [novaAmiga, setNovaAmiga] = useState('');

  useEffect(() => {
    setVagasAmigas(situacao?.vagasAmigas || []);
    setPorteCarro(situacao?.porteCarro || 'medio');
    setPlaca(situacao?.placa || '');
  }, [situacao?.vagasAmigas, situacao?.porteCarro, situacao?.placa]);

  function toggleLista(setter, id) {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function adicionarAmiga() {
    const v = novaAmiga.trim().toUpperCase();
    if (!v) return;
    if (!vagasAmigas.includes(v)) setVagasAmigas((prev) => [...prev, v]);
    setNovaAmiga('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    await onSalvar({
      estado,
      janelas: estado === 'horarios' ? janelas : estado === 'carro_fora' ? carroForaJanelas : [],
      carroForaJanelas: estado === 'carro_fora' ? carroForaJanelas : [],
      horaChegada: estado === 'carro_fora' ? horaChegada : '',
      dataVolta: estado === 'ausente' ? dataVolta : '',
      podeContatar: estado === 'ausente' ? podeContatar : false,
      vagasAmigas,
      porteCarro,
      placa,
    });
  }

  return (
    <form className="main-container" onSubmit={handleSubmit}>
      <div className="card">
        <h1 className="card-title">Como está sua disponibilidade?</h1>
        <p className="card-subtitle">
          Apto <strong>{apto}</strong> — escolha a opção que melhor descreve sua rotina para os próximos dias.
          Lembre-se: <strong>somente você move o seu carro</strong>.
        </p>

        <div className="choice-list">
          <button
            type="button"
            className={`choice-card ${estado === 'em_casa' ? 'selected' : ''}`}
            onClick={() => setEstado('em_casa')}
          >
            <Home size={28} color="#15803D" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Estou em casa e posso mover</strong>
              <span>Consigo descer na garagem para trocar quando combinado.</span>
            </div>
          </button>

          <button
            type="button"
            className={`choice-card ${estado === 'horarios' ? 'selected' : ''}`}
            onClick={() => setEstado('horarios')}
          >
            <Clock size={28} color="#B45309" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Só posso em certos dias e horários</strong>
              <span>Escolha abaixo as janelas em que você está disponível.</span>
            </div>
          </button>

          <button
            type="button"
            className={`choice-card ${estado === 'carro_fora' ? 'selected' : ''}`}
            onClick={() => setEstado('carro_fora')}
          >
            <Car size={28} color="#1D4ED8" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Meu carro fica fora (trabalho / fim de semana)</strong>
              <span>
                Sua vaga vazia ajuda os vizinhos sem ninguém esperar na rua. Quando você voltar, já estaciona na vaga
                nova.
              </span>
            </div>
          </button>

          <button
            type="button"
            className={`choice-card ${estado === 'ausente' ? 'selected' : ''}`}
            onClick={() => setEstado('ausente')}
          >
            <Plane size={28} color="#B91C1C" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Estou viajando / carro indisponível</strong>
              <span>Seu carro não será movido por ninguém até você voltar.</span>
            </div>
          </button>
        </div>
      </div>

      {estado === 'horarios' && (
        <div className="card">
          <h2 className="card-title" style={{ fontSize: 20 }}>
            <Calendar size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
            Em quais horários você pode mover seu carro?
          </h2>
          <p className="card-subtitle">Toque nos horários em que você consegue participar:</p>
          <div className="janelas-grid">
            {JANELAS_PADRAO.map((j) => {
              const sel = janelas.includes(j.id);
              return (
                <button
                  key={j.id}
                  type="button"
                  className={`janela-btn ${sel ? 'selected' : ''}`}
                  onClick={() => toggleLista(setJanelas, j.id)}
                >
                  <span>{j.label}</span>
                  {sel && <CheckCircle2 size={20} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {estado === 'carro_fora' && (
        <div className="card">
          <h2 className="card-title" style={{ fontSize: 20 }}>
            Em quais dias o seu carro está fora e volta nesse horário?
          </h2>
          <p className="card-subtitle">
            Marque as janelas em que sua vaga fica livre e você volta para estacionar na vaga nova:
          </p>
          <div className="janelas-grid" style={{ marginBottom: 16 }}>
            {JANELAS_PADRAO.map((j) => {
              const sel = carroForaJanelas.includes(j.id);
              return (
                <button
                  key={j.id}
                  type="button"
                  className={`janela-btn ${sel ? 'selected' : ''}`}
                  onClick={() => toggleLista(setCarroForaJanelas, j.id)}
                >
                  <span>{j.label}</span>
                  {sel && <CheckCircle2 size={20} />}
                </button>
              );
            })}
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="hora-chegada">Que horas você costuma chegar? (opcional)</label>
            <input
              id="hora-chegada"
              type="text"
              className="input"
              placeholder="Ex.: por volta das 19h30"
              value={horaChegada}
              onChange={(e) => setHoraChegada(e.target.value)}
            />
          </div>
        </div>
      )}

      {estado === 'ausente' && (
        <div className="card">
          <h2 className="card-title" style={{ fontSize: 20 }}>
            Informações da sua ausência
          </h2>
          <div className="field">
            <label htmlFor="data-volta">Quando você prevê voltar?</label>
            <input
              id="data-volta"
              type="date"
              className="input"
              value={dataVolta}
              onChange={(e) => setDataVolta(e.target.value)}
            />
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={podeContatar}
              onChange={(e) => setPodeContatar(e.target.checked)}
            />
            <span>
              <strong>Posso ser contatado</strong> (seu telefone da planilha aparece apenas para os vizinhos diretamente
              bloqueados pelo seu carro).
            </span>
          </label>
        </div>
      )}

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <Users size={22} color="#1D4ED8" />
          <h2 className="card-title" style={{ margin: 0, fontSize: 20 }}>
            Vagas amigas (opcional)
          </h2>
        </div>
        <p className="card-subtitle" style={{ marginBottom: 12 }}>
          Se você combinou a troca com algum vizinho ou foram sorteados juntos (ex.: 178 e 177), informe o número da
          vaga ou apartamento amigo:
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="input"
            style={{ minHeight: 48 }}
            placeholder="Ex.: 177 ou Apto 1203"
            value={novaAmiga}
            onChange={(e) => setNovaAmiga(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ minHeight: 48 }}
            onClick={adicionarAmiga}
          >
            Adicionar
          </button>
        </div>
        {vagasAmigas.length > 0 && (
          <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {vagasAmigas.map((a) => (
              <span key={a} className="badge info" style={{ padding: '6px 12px', fontSize: 15 }}>
                Amigo: {a}
                <button
                  type="button"
                  onClick={() => setVagasAmigas((prev) => prev.filter((x) => x !== a))}
                  style={{ border: 'none', background: 'transparent', fontWeight: 800, color: '#1D4ED8' }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="field">
          <label htmlFor="porte-carro-disp">Tamanho do seu veículo</label>
          <select
            id="porte-carro-disp"
            className="select"
            value={porteCarro}
            onChange={(e) => setPorteCarro(e.target.value)}
          >
            {PORTES_CARRO.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <div className="help-text">
            Ajuda nos sorteios e trocas para carros grandes/SUV não caírem em vagas estreitas/parede.
          </div>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="placa-disp">Placa do veículo (opcional)</label>
          <input
            id="placa-disp"
            type="text"
            className="input"
            maxLength={10}
            placeholder="Ex.: ABC1D23 ou ABC-1234"
            value={placa}
            onChange={(e) => setPlaca(e.target.value.toUpperCase())}
          />
          <div className="help-text">
            Aparece no mapa geral das vagas para facilitar identificar o veículo na garagem.
          </div>
        </div>
      </div>

      <button type="submit" className="btn btn-primary btn-full" disabled={salvando}>
        <CheckCircle2 size={22} />
        {salvando ? 'Salvando...' : 'Salvar minha disponibilidade'}
      </button>
    </form>
  );
}

