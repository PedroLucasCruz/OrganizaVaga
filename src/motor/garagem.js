// Geometria da garagem do Condomínio Máximo Butantã.
// Cada sub-array lista as vagas da FRENTE (junto ao corredor) para o FUNDO (presa atrás).
// Para corrigir qualquer vaga ou fila no futuro, basta ajustar as linhas abaixo ou importar um novo mapa.

// Espaços de carga e descarga quando liberados pelo condomínio (acessíveis independentemente)
export const VAGAS_CARGA_DESCARGA = [['CARGA-1'], ['CARGA-2']];

export const GRUPOS_PADRAO = (() => {
  const grupos = [];

  // ---------- TÉRREO ----------
  // Bloco esquerdo (fileiras horizontais: frente à direita, junto ao corredor)
  grupos.push(['102', '103']);
  grupos.push(['104', '105', '106']);
  grupos.push(['107', '108', '109']);
  grupos.push(['110', '111', '112']);
  grupos.push(['113', '114', '115']);
  grupos.push(['116', '117', '118']);

  // Colunas do meio (triplas verticais: frente embaixo -> ex.: 121 na frente da 120, que está na frente da 119)
  for (let top = 119; top <= 137; top += 3) {
    grupos.push([String(top + 2), String(top + 1), String(top)]);
  }

  // Soltas do térreo
  grupos.push(['140'], ['141'], ['142']);

  // Duplas 143-164 (sem corredor acima: frente embaixo, número par na frente)
  for (let v = 144; v <= 164; v += 2) {
    grupos.push([String(v), String(v - 1)]);
  }

  // Bloco de baixo do térreo (fileira de cima na frente: ex.: 178 na frente da 177)
  for (let v = 196; v >= 166; v -= 2) {
    grupos.push([String(v), String(v - 1)]);
  }

  grupos.push(['PCD-TE']);

  // ---------- SUBSOLO (1SS) ----------
  // Bloco esquerdo (frente à direita, junto ao acesso)
  grupos.push(['1', '2'], ['3', '4'], ['5', '6'], ['7', '8']);

  // Triplas do topo (frente embaixo)
  for (let top = 9; top <= 27; top += 3) {
    grupos.push([String(top + 2), String(top + 1), String(top)]);
  }

  // Soltas do subsolo
  grupos.push(['30'], ['31']);

  // Duplas 32-57 (frente embaixo)
  for (let v = 33; v <= 57; v += 2) {
    grupos.push([String(v), String(v - 1)]);
  }

  // Duplas de baixo 58-101 (frente em cima)
  for (let v = 100; v >= 58; v -= 2) {
    grupos.push([String(v), String(v + 1)]);
  }

  grupos.push(['PCD-SS']);

  // ---------- MOTOS (não bloqueiam carros) ----------
  for (let m = 1; m <= 12; m++) {
    grupos.push([`MT-${m}`]);
  }

  return grupos;
})();

export function indexarGaragem(grupos = GRUPOS_PADRAO, incluirCargaDescarga = false) {
  const todosGrupos = grupos.map((g) => g.map(String));
  if (incluirCargaDescarga) {
    for (const g of VAGAS_CARGA_DESCARGA) {
      todosGrupos.push(g.map(String));
    }
  }

  const frente = {};
  const atras = {};
  const grupoDe = {};
  const indiceNaFila = {};

  for (const g of todosGrupos) {
    g.forEach((vaga, idx) => {
      frente[vaga] = g.slice(0, idx);
      atras[vaga] = g.slice(idx + 1);
      grupoDe[vaga] = g;
      indiceNaFila[vaga] = idx;
    });
  }

  return { grupos: todosGrupos, frente, atras, grupoDe, indiceNaFila };
}

export function descreverVaga(vaga, grupos = GRUPOS_PADRAO) {
  const v = String(vaga);
  if (v === 'RUA') return { vaga: v, andar: 'Temporária', tipo: 'Rua', posicao: 'Externa' };
  if (v === 'CARGA' || v === 'DESC' || v.startsWith('CARGA-')) {
    return { vaga: v, andar: 'Subsolo', tipo: 'Carga/Descarga', posicao: 'Livre (temporária)' };
  }
  if (v.startsWith('MT-')) return { vaga: v, andar: Number(v.slice(3)) >= 6 ? 'Térreo' : 'Subsolo', tipo: 'Moto', posicao: 'Livre' };
  if (v === 'PCD-TE') return { vaga: v, andar: 'Térreo', tipo: 'PcD', posicao: 'Livre' };
  if (v === 'PCD-SS') return { vaga: v, andar: 'Subsolo', tipo: 'PcD', posicao: 'Livre' };

  const num = Number(v);
  const andar = num >= 102 ? 'Térreo' : 'Subsolo';
  const { grupoDe, indiceNaFila } = indexarGaragem(grupos);
  const grupo = grupoDe[v] || [v];
  const idx = indiceNaFila[v] ?? 0;

  let tipo = 'Solta';
  if (grupo.length === 2) tipo = 'Dupla';
  else if (grupo.length === 3) tipo = 'Tripla';
  else if (grupo.length > 3) tipo = `Fila de ${grupo.length}`;

  let posicao = 'Livre';
  if (grupo.length === 2) posicao = idx === 0 ? 'Frente (sai primeiro)' : 'Fundo (presa atrás)';
  else if (grupo.length === 3) {
    posicao = idx === 0 ? 'Frente (sai primeiro)' : idx === 1 ? 'Meio (presa)' : 'Fundo (presa atrás)';
  }

  return { vaga: v, andar, tipo, posicao, grupo };
}
