// Geometria da garagem: cada grupo lista as vagas da FRENTE para o FUNDO.
// Quem está na frente precisa sair antes para o de trás poder entrar/sair.
// Para corrigir o mapa, basta editar as linhas abaixo.
const range = (a, b, step = 1) => {
  const r = [];
  for (let i = a; (step > 0 ? i <= b : i >= b); i += step) r.push(i);
  return r;
};

const grupos = [];

// ---------- TÉRREO ----------
grupos.push([102, 103]);
[[104, 105, 106], [107, 108, 109], [110, 111, 112], [113, 114, 115], [116, 117, 118]].forEach(g => grupos.push(g));
// colunas do meio: frente embaixo (121 na frente da 120, que está na frente da 119)
for (let top = 119; top <= 137; top += 3) grupos.push([top + 2, top + 1, top]);
[140, 141, 142].forEach(v => grupos.push([v]));
// duplas 143-164: a de baixo (par) fica na frente
for (let v = 144; v <= 164; v += 2) grupos.push([v, v - 1]);
// bloco de baixo: fileira de cima (par) na frente: 178 na frente da 177
for (let v = 196; v >= 166; v -= 2) grupos.push([v, v - 1]);
grupos.push(['PCD-TE']);

// ---------- SUBSOLO ----------
[[1, 2], [3, 4], [5, 6], [7, 8]].forEach(g => grupos.push(g));
for (let top = 9; top <= 27; top += 3) grupos.push([top + 2, top + 1, top]);
[30, 31].forEach(v => grupos.push([v]));
for (let v = 33; v <= 57; v += 2) grupos.push([v, v - 1]);
// duplas de baixo: fileira de cima (par) na frente
for (let v = 100; v >= 58; v -= 2) grupos.push([v, v + 1]);
grupos.push(['PCD-SS']);

// ---------- MOTOS (não bloqueiam carros) ----------
for (let m = 1; m <= 12; m++) grupos.push(['MT-' + m]);

module.exports = { grupos };

