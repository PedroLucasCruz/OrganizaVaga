// Modelo de dados e utilitários puros para o Editor de Mapa Drag-and-Drop.
// Começa sempre em branco para qualquer condomínio montar sua própria garagem.

export const TIPOS_BLOCO = [
  { id: 'solta', label: 'Vaga Solta', qtdVagas: 1, cor: '#EFF6FF', borda: '#93C5FD', descricao: '1 vaga livre (sem bloqueio)' },
  { id: 'dupla', label: 'Fila Dupla (2)', qtdVagas: 2, cor: '#EEF2FF', borda: '#818CF8', descricao: '2 vagas presas: Frente → Fundo' },
  { id: 'tripla', label: 'Fila Tripla (3)', qtdVagas: 3, cor: '#F5F3FF', borda: '#A78BFA', descricao: '3 vagas presas: Frente → Meio → Fundo' },
  { id: 'pcd', label: 'Vaga PcD', qtdVagas: 1, cor: '#DBEAFE', borda: '#2563EB', descricao: 'Vaga reservada PcD' },
  { id: 'moto', label: 'Vaga de Moto', qtdVagas: 1, cor: '#F1F5F9', borda: '#64748B', descricao: 'Vaga exclusiva para moto' },
  { id: 'carga', label: 'Carga e Descarga', qtdVagas: 1, cor: '#FEF3C7', borda: '#F59E0B', descricao: 'Área temporária para manobras' },
  { id: 'corredor', label: 'Corredor / Acesso', qtdVagas: 0, cor: '#E2E8F0', borda: '#94A3B8', descricao: 'Referência visual de passagem' },
];

export const PORTES_VAGA = [
  { id: 'padrao', label: 'Normal (qualquer carro)' },
  { id: 'estreita', label: 'Restrita / parede (evitar SUV/grande)' },
  { id: 'ampla', label: 'Ampla (boa para carro grande/SUV)' },
];

export const PORTES_CARRO = [
  { id: 'pequeno', label: 'Pequeno (Hatch / Compacto)' },
  { id: 'medio', label: 'Médio (Sedan / Compacto SUV)' },
  { id: 'grande', label: 'Grande (SUV grande / Picape)' },
];

export function criarMapaVazio() {
  return {
    versao: 1,
    andares: [
      {
        id: 'terreo',
        nome: 'Térreo',
        colunas: 10,
        linhas: 8,
        blocos: [],
      },
    ],
  };
}

/**
 * Gera um novo bloco pronto para ser solto em (x, y) no grid.
 */
export function criarBloco({ tipo, x, y, numeroInicial = 1 }) {
  const def = TIPOS_BLOCO.find((t) => t.id === tipo) || TIPOS_BLOCO[0];
  const vagas = [];
  for (let i = 0; i < def.qtdVagas; i++) {
    let codigo = '';
    if (tipo === 'moto') codigo = `MT-${numeroInicial + i}`;
    else if (tipo === 'pcd') codigo = `PCD-${numeroInicial + i}`;
    else if (tipo === 'carga') codigo = `CARGA-${numeroInicial + i}`;
    else codigo = String(numeroInicial + i);
    vagas.push({ codigo, porte: 'padrao' });
  }
  return {
    id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo: def.id,
    x,
    y,
    orientacao: 'vertical', // 'vertical' | 'horizontal'
    vagas, // ordem SEMPRE da FRENTE para o FUNDO
  };
}

/**
 * Converte o mapa visual em `grupos` (frente -> fundo) para o Motor v3
 * e em `vagasMeta` (andar, tipo, porte) para o Sorteio e alertas de tamanho de carro.
 */
export function extrairGeometriaDoMapa(mapa) {
  const grupos = [];
  const vagasMeta = {};
  const erros = [];
  const vistas = new Set();

  for (const andar of mapa?.andares || []) {
    for (const bloco of andar.blocos || []) {
      if (bloco.tipo === 'corredor' || bloco.tipo === 'carga') continue;
      const codigos = (bloco.vagas || [])
        .map((v) => String(v.codigo || '').trim().toUpperCase())
        .filter(Boolean);
      if (!codigos.length) continue;

      for (const v of bloco.vagas || []) {
        const cod = String(v.codigo || '').trim().toUpperCase();
        if (!cod) continue;
        if (vistas.has(cod)) {
          erros.push(`Vaga "${cod}" duplicada no mapa (andar ${andar.nome}).`);
        }
        vistas.add(cod);
        vagasMeta[cod] = {
          vaga: cod,
          andar: andar.nome,
          tipo: bloco.tipo,
          porte: v.porte || 'padrao',
          blocoId: bloco.id,
        };
      }
      grupos.push(codigos);
    }
  }

  return {
    ok: erros.length === 0,
    erros,
    grupos,
    vagasMeta,
    totalVagas: vistas.size,
  };
}

/**
 * Detecta conflitos entre porte do carro e porte da vaga (ex.: carro grande em vaga estreita/parede).
 */
export function verificarConflitosPorte({ situacoes = {}, vagasMeta = {}, campoVaga = 'vagaDestino' }) {
  const conflitos = [];
  for (const [apto, s] of Object.entries(situacoes)) {
    const vaga = String(s[campoVaga] || '').trim().toUpperCase();
    const meta = vagasMeta[vaga];
    if (!meta) continue;
    if (s.porteCarro === 'grande' && meta.porte === 'estreita') {
      conflitos.push({
        apto,
        vaga,
        andar: meta.andar,
        motivo: `Carro grande/SUV na vaga ${vaga} (marcada como restrita/parede)`,
      });
    }
  }
  return conflitos;
}

/**
 * Serializa o mapa completo em CSV (aba "Mapa" da Planilha Google).
 */
export function exportarMapaParaCsv(mapa) {
  const linhas = ['andar;bloco_id;tipo;x;y;orientacao;vagas_frente_fundo;portes'];
  for (const andar of mapa?.andares || []) {
    for (const b of andar.blocos || []) {
      const vagas = (b.vagas || []).map((v) => v.codigo).join('|');
      const portes = (b.vagas || []).map((v) => v.porte || 'padrao').join('|');
      linhas.push([andar.nome, b.id, b.tipo, b.x, b.y, b.orientacao || 'vertical', vagas, portes].join(';'));
    }
  }
  return linhas.join('\n');
}

/**
 * Reconstrói o objeto `mapa` a partir de um CSV da aba "Mapa".
 */
export function importarMapaDeCsv(texto) {
  const linhas = String(texto || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (linhas.length < 2) return { ok: false, erro: 'CSV de mapa vazio ou sem blocos.' };

  const andaresMap = new Map();
  for (let i = 1; i < linhas.length; i++) {
    const cols = linhas[i].split(';');
    if (cols.length < 6) continue;
    const [nomeAndar, blocoId, tipo, xStr, yStr, orientacao, vagasStr = '', portesStr = ''] = cols;
    const idAndar = nomeAndar
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    if (!andaresMap.has(idAndar)) {
      andaresMap.set(idAndar, { id: idAndar, nome: nomeAndar, colunas: 10, linhas: 8, blocos: [] });
    }
    const cods = vagasStr ? vagasStr.split('|').filter(Boolean) : [];
    const portes = portesStr ? portesStr.split('|') : [];
    const vagas = cods.map((c, idx) => ({ codigo: c.trim().toUpperCase(), porte: portes[idx] || 'padrao' }));
    const x = Number(xStr) || 0;
    const y = Number(yStr) || 0;
    const andar = andaresMap.get(idAndar);
    andar.colunas = Math.max(andar.colunas, x + 2);
    andar.linhas = Math.max(andar.linhas, y + 2);
    andar.blocos.push({
      id: blocoId || `blk-${i}`,
      tipo: tipo || 'solta',
      x,
      y,
      orientacao: orientacao === 'horizontal' ? 'horizontal' : 'vertical',
      vagas,
    });
  }

  const andares = [...andaresMap.values()];
  if (!andares.length) return { ok: false, erro: 'Nenhum bloco válido encontrado no CSV de mapa.' };
  return { ok: true, mapa: { versao: 1, andares } };
}

