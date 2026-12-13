import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GRUPOS_PADRAO } from './garagem.js';
import { analisarCadeias, sugerirMutiroes } from './motor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const antes = JSON.parse(fs.readFileSync(path.join(__dirname, '../dados/antes2026.json'), 'utf8'));
const depois = JSON.parse(fs.readFileSync(path.join(__dirname, '../dados/depois2026.json'), 'utf8'));
const unidades = Object.keys(antes);

console.log('=== SIMULAÇÃO MOTOR v3 — MÁXIMO BUTANTÃ 2026 ===');
const analise = analisarCadeias({ grupos: GRUPOS_PADRAO, antes, depois });
console.log(`Unidades: ${unidades.length} | Cadeias: ${analise.cadeias.length} | Maior cadeia: ${analise.cadeias[0].total}`);

// Cenário realista: 30% carro fora na semana à noite, 5% ausentes viajando, 10 pares de vagas amigas
let seed = 101;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const disp = {};

for (const u of unidades) {
  const r = rnd();
  if (r < 0.05) {
    disp[u] = { estado: 'ausente', dataVolta: '2026-12-20', podeContatar: true, telefone: '(11) 99999-0000' };
  } else if (r < 0.35) {
    disp[u] = { estado: 'carro_fora', carroForaJanelas: ['seg_noite', 'sab_manha'], janelas: ['seg_noite', 'sab_manha'] };
  } else if (r < 0.7) {
    disp[u] = { estado: 'horarios', janelas: ['seg_noite', 'sab_manha'] };
  } else {
    disp[u] = { estado: 'em_casa' };
  }
}

// Exemplo de vaga amiga 178 <-> 177 (aptos 302 e 1203)
disp['302'] = { ...disp['302'], estado: 'horarios', janelas: ['seg_noite', 'sab_manha'], vagasAmigas: ['177'] };
disp['1203'] = { ...disp['1203'], estado: 'horarios', janelas: ['seg_noite', 'sab_manha'], vagasAmigas: ['178'] };

const res = sugerirMutiroes({
  grupos: GRUPOS_PADRAO,
  antes,
  depois,
  disponibilidades: disp,
  opcoes: { ruaMax: 2, cargaDescarga: true, largura: 14, tempoMaxMs: 1200, tempoMaxGeralMs: 3000 },
});

console.log(`Concluídas: ${res.concluidasTotal}/${res.totalUnidades} | Pendentes: ${res.pendentesFinal}`);
for (const m of res.mutiroes) {
  console.log(
    `- Mutirão ${m.janelaLabel}: +${m.novasConcluidas.length} trocas | ${m.passos.length} movimentos | máx extras na rua: ${m.maxRuaExtra} | verificador: ${m.verificacao.ok ? 'OK' : 'ERRO'}`
  );
}
console.log(`Gargalos restantes (ausentes): ${res.gargalosRestantes.length}`);
