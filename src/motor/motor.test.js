import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { GRUPOS_PADRAO, descreverVaga } from './garagem.js';
import {
  extrairUrlCsvGoogleSheets,
  parsearPlanilhaCSV,
  validarDadosCiclo,
} from './validar.js';
import {
  analisarCadeias,
  planejarJanela,
  planoDoMorador,
  resolverMapaAmigos,
  sugerirMutiroes,
  verificarPlano,
} from './motor.js';
import {
  criarBloco,
  criarMapaVazio,
  exportarMapaParaCsv,
  extrairGeometriaDoMapa,
  importarMapaDeCsv,
  verificarConflitosPorte,
} from './mapa.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const antes2026 = JSON.parse(fs.readFileSync(path.join(__dirname, '../dados/antes2026.json'), 'utf8'));
const depois2026 = JSON.parse(fs.readFileSync(path.join(__dirname, '../dados/depois2026.json'), 'utf8'));

test('1. Validação dos dados reais de 2026 fecha 210 unidades e 210 vagas sem erros', () => {
  const res = validarDadosCiclo({ antes: antes2026, depois: depois2026, grupos: GRUPOS_PADRAO });
  assert.equal(res.ok, true, `Erros inesperados: ${res.erros.join('; ')}`);
  assert.equal(res.resumo.totalUnidades, 210);
  assert.equal(res.resumo.jaNoLugar, 4);
  assert.equal(res.resumo.precisamTrocar, 206);
});

test('2. Geometria confirma exemplos validados pelo morador (178->177, 104->105->106, 121->120->119)', () => {
  assert.equal(descreverVaga('178').posicao, 'Frente (sai primeiro)');
  assert.equal(descreverVaga('177').posicao, 'Fundo (presa atrás)');
  assert.equal(descreverVaga('121').posicao, 'Frente (sai primeiro)');
  assert.equal(descreverVaga('120').posicao, 'Meio (presa)');
  assert.equal(descreverVaga('119').posicao, 'Fundo (presa atrás)');
});

test('3. Validador rejeita vaga duplicada, unidade faltando e vaga inexistente no mapa', () => {
  const grupos = [['1', '2'], ['3']];
  const res = validarDadosCiclo({
    antes: { '101': '1', '102': '1', '103': '99' },
    depois: { '101': '2', '102': '3' },
    grupos,
  });
  assert.equal(res.ok, false);
  assert.ok(res.erros.some((e) => e.includes('duplicada')));
  assert.ok(res.erros.some((e) => e.includes('não tem vaga de destino')));
  assert.ok(res.erros.some((e) => e.includes('não existe no mapa')));
});

test('4. Parse de CSV e segurança do link Google Sheets (anti-SSRF)', () => {
  assert.equal(extrairUrlCsvGoogleSheets('http://localhost:8080/x').ok, false);
  assert.equal(extrairUrlCsvGoogleSheets('https://evil.com/spreadsheets/d/123').ok, false);

  const bom = extrairUrlCsvGoogleSheets('https://docs.google.com/spreadsheets/d/abc123XYZ/edit#gid=456');
  assert.equal(bom.ok, true);
  assert.equal(bom.csvUrl, 'https://docs.google.com/spreadsheets/d/abc123XYZ/gviz/tq?tqx=out:csv&gid=456');

  const csv = [
    'unidade;vaga_atual;vaga_destino;telefone;concluido;vaga_amiga',
    '101;1;2;(11) 99999-0001;nao;102',
    '102;2;1;(11) 99999-0002;sim;101',
  ].join('\n');
  const parsed = parsearPlanilhaCSV(csv);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.antes['101'], '1');
  assert.equal(parsed.depois['101'], '2');
  assert.deepEqual(parsed.concluidas, ['102']);
  assert.deepEqual(parsed.vagasAmigas['101'], ['102']);

  // Modo 2 colunas (só o resultado do novo sorteio) + metadado de nome do condomínio no topo
  const csvSoSorteio = ['condominio;Residencial Jardim Europa', 'unidade;vaga', '101;2', '102;1'].join('\n');
  const parsed2 = parsearPlanilhaCSV(csvSoSorteio, { '101': '1', '102': '2' });
  assert.equal(parsed2.ok, true);
  assert.equal(parsed2.nomeCondominio, 'Residencial Jardim Europa');
  assert.equal(parsed2.antes['101'], '1');
  assert.equal(parsed2.depois['101'], '2');

  // Nome do condomínio também aceito como coluna
  const csvComColunaCond = ['condominio;unidade;vaga_atual;vaga_destino', 'Edifício Solar;101;1;2'].join('\n');
  const parsed3 = parsearPlanilhaCSV(csvComColunaCond);
  assert.equal(parsed3.ok, true);
  assert.equal(parsed3.nomeCondominio, 'Edifício Solar');
});

test('5. Cadeia simples com 1 vaga livre funciona com zero carros na rua', () => {
  const grupos = [['1'], ['2'], ['3']];
  const antes = { A: '1', B: '2' };
  const depois = { A: '2', B: '3' };
  const plano = planejarJanela({ grupos, antes, depois, opcoes: { ruaMax: 0 } });
  assert.equal(plano.rejeitadoPeloVerificador, false);
  assert.equal(plano.verificacao.ok, true);
  assert.equal(plano.novasConcluidas.length, 2);
  assert.equal(plano.maxRuaExtra, 0);
});

test('6. Ciclo de 2 em vaga dupla: capacidade 0 trava sem prejudicar ninguém; com carga/descarga fecha sem rua', () => {
  const grupos = [['178', '177']];
  const antes = { A: '178', B: '177' };
  const depois = { A: '177', B: '178' };

  const semBuffer = planejarJanela({ grupos, antes, depois, opcoes: { ruaMax: 0, cargaDescarga: false } });
  assert.equal(semBuffer.verificacao.ok, true);
  assert.equal(semBuffer.novasConcluidas.length, 0);
  assert.equal(semBuffer.pos.A, '178');
  assert.equal(semBuffer.pos.B, '177');

  const comCarga = planejarJanela({ grupos, antes, depois, opcoes: { ruaMax: 0, cargaDescarga: true } });
  assert.equal(comCarga.verificacao.ok, true);
  assert.equal(comCarga.novasConcluidas.length, 2);
  assert.equal(comCarga.maxRuaExtra, 0);
  assert.equal(comCarga.pos.A, '177');
  assert.equal(comCarga.pos.B, '178');
});

test('7. Vaga tripla (121->120->119): quem está no fundo só sai depois dos dois da frente', () => {
  const grupos = [['121', '120', '119'], ['140']];
  const antes = { A: '121', B: '120', C: '119' };
  const depois = { A: '119', B: '120', C: '121' };
  const plano = planejarJanela({ grupos, antes, depois, opcoes: { ruaMax: 2 } });
  assert.equal(plano.verificacao.ok, true);
  assert.equal(plano.novasConcluidas.length, 2);
  assert.equal(plano.pos.A, '119');
  assert.equal(plano.pos.C, '121');
});

test('8. Ausente no meio do ciclo: carro do ausente nunca é movido e ninguém termina prejudicado', () => {
  // Caso A: ciclo fechado sem vaga livre -> ninguém é prejudicado
  const grupos = [['1'], ['2'], ['3'], ['4']];
  const antes = { A: '1', B: '2', C: '3', D: '4' };
  const depois = { A: '2', B: '3', C: '4', D: '1' };
  const disponibilidades = {
    A: { estado: 'em_casa' },
    B: { estado: 'ausente', dataVolta: '2026-12-20', podeContatar: true, telefone: '11988887777' },
    C: { estado: 'em_casa' },
    D: { estado: 'em_casa' },
  };
  const plano = planejarJanela({ grupos, antes, depois, disponibilidades, opcoes: { ruaMax: 1 } });
  assert.equal(plano.verificacao.ok, true);
  assert.equal(plano.pos.B, '2', 'Carro do ausente B não pode ser movido');
  for (const u of ['A', 'B', 'C', 'D']) {
    assert.ok(plano.pos[u] === antes[u] || plano.pos[u] === depois[u], `${u} não pode terminar prejudicado`);
  }

  // Caso B: cadeia com vaga livre (5) -> quem não depende do ausente B conclui normalmente
  const gruposB = [['1'], ['2'], ['3'], ['4'], ['5']];
  const antesB = { A: '1', B: '2', C: '3', D: '4' };
  const depoisB = { A: '2', B: '3', C: '4', D: '5' };
  const planoB = planejarJanela({ grupos: gruposB, antes: antesB, depois: depoisB, disponibilidades, opcoes: { ruaMax: 0 } });
  assert.equal(planoB.verificacao.ok, true);
  assert.equal(planoB.pos.B, '2', 'Carro do ausente B permanece imóvel');
  assert.equal(planoB.pos.C, '4', 'C conclui sua troca');
  assert.equal(planoB.pos.D, '5', 'D conclui sua troca');
  assert.equal(planoB.pos.A, '1', 'A espera na vaga original sem ser prejudicado');
});

test('9. Privacidade do telefone: só aparece para vizinho diretamente bloqueado se podeContatar = true', () => {
  const grupos = [['178', '177'], ['140']];
  const antes = { A: '178', B: '177', C: '140' };
  const depois = { A: '140', B: '178', C: '177' };
  const disponibilidades = {
    A: { estado: 'ausente', dataVolta: '2026-12-22', podeContatar: true, telefone: '11911112222' },
    B: { estado: 'em_casa' },
    C: { estado: 'em_casa' },
  };

  const planoB = planoDoMorador({ apto: 'B', antes, depois, grupos, disponibilidades });
  assert.equal(planoB.bloqueadores[0].apto, 'A');
  assert.equal(planoB.bloqueadores[0].telefone, '11911112222');

  // Se A desmarcar podeContatar, telefone não vaza
  disponibilidades.A.podeContatar = false;
  const planoBSemContato = planoDoMorador({ apto: 'B', antes, depois, grupos, disponibilidades });
  assert.equal(planoBSemContato.bloqueadores[0].telefone, null);
});

test('10. Vagas amigas são vinculadas bidirecionalmente e aparecem no plano e nas cadeias', () => {
  const grupos = [['178', '177'], ['176', '175']];
  const antes = { '302': '178', '1203': '177', '1305': '176', '213': '175' };
  const depois = { '302': '176', '1203': '175', '1305': '178', '213': '177' };
  const disponibilidades = {
    '302': { estado: 'horarios', janelas: ['sab_manha'], vagasAmigas: ['177'] },
    '1203': { estado: 'horarios', janelas: ['sab_manha'], vagasAmigas: ['178'] },
    '1305': { estado: 'horarios', janelas: ['sab_manha'] },
    '213': { estado: 'horarios', janelas: ['sab_manha'] },
  };

  const amigos = resolverMapaAmigos({ antes, depois, disponibilidades });
  assert.equal(amigos['302'].has('1203'), true);
  assert.equal(amigos['1203'].has('302'), true);

  const analise = analisarCadeias({ grupos, antes, depois, disponibilidades });
  assert.equal(analise.cadeias.length, 1, 'Cadeia única ligando os dois pares amigos');
  assert.equal(analise.cadeias[0].modo, 'mutirao');
  assert.ok(analise.cadeias[0].janelasComuns.includes('sab_manha'));

  const plano302 = planoDoMorador({ apto: '302', antes, depois, grupos, disponibilidades });
  assert.equal(plano302.amigos[0].apto, '1203');
});

test('11. Carro fora por rotina destrava ciclo sem nenhum carro esperando na rua', () => {
  // 3 grupos: A, C e E estão fora por rotina (trabalho), deixando vagas livres dentro da garagem
  const grupos = [['1', '2'], ['3', '4'], ['5']];
  const antes = { A: '1', B: '2', C: '3', D: '4', E: '5' };
  const depois = { A: '3', B: '4', C: '5', D: '2', E: '1' };
  const disponibilidades = {
    A: { estado: 'carro_fora', carroForaJanelas: ['seg_noite'] },
    B: { estado: 'horarios', janelas: ['seg_noite'] },
    C: { estado: 'carro_fora', carroForaJanelas: ['seg_noite'] },
    D: { estado: 'horarios', janelas: ['seg_noite'] },
    E: { estado: 'carro_fora', carroForaJanelas: ['seg_noite'] },
  };

  const res = sugerirMutiroes({ grupos, antes, depois, disponibilidades, opcoes: { ruaMax: 0 } });
  assert.equal(res.concluidasTotal, 5);
  assert.equal(res.mutiroes[0].maxRuaExtra, 0);
  assert.equal(res.mutiroes[0].verificacao.ok, true);
});

test('12. Verificador físico independente rejeita plano ilegal (sair com carro na frente)', () => {
  const grupos = [['178', '177']];
  const antes = { A: '178', B: '177' };
  const depois = { A: '177', B: '178' };
  const planoIlegal = {
    passos: [{ unidade: 'B', de: '177', para: 'RUA', motivo: 'ilegal' }],
  };
  const v = verificarPlano({ grupos, antes, depois, plano: planoIlegal });
  assert.equal(v.ok, false);
  assert.ok(v.erros.some((e) => e.includes('bloqueando à frente')));
});

test('13. Simulação com dados reais de 2026 (30% dos carros fora por rotina) fecha 210/210 com 0 extras na rua', () => {
  const unidades = Object.keys(antes2026);
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

  const disponibilidades = {};
  for (const u of unidades) {
    if (rnd() < 0.3) {
      disponibilidades[u] = { estado: 'carro_fora', carroForaJanelas: ['seg_noite'] };
    } else {
      disponibilidades[u] = { estado: 'horarios', janelas: ['seg_noite'] };
    }
  }

  const plano = planejarJanela({
    grupos: GRUPOS_PADRAO,
    antes: antes2026,
    depois: depois2026,
    disponibilidades,
    janelaId: 'seg_noite',
    opcoes: { ruaMax: 0, largura: 25 },
  });

  assert.equal(plano.verificacao.ok, true);
  assert.equal(plano.rejeitadoPeloVerificador, false);
  assert.equal(plano.concluidasDepois, 210);
  assert.equal(plano.maxRuaExtra, 0);
});

test('14. Ciclo anual sintético (2027) roda com o mesmo motor sem alteração de código', () => {
  // Usa o resultado de 2026 como partida de 2027 e desloca as vagas em 1 posição
  const unidades = Object.keys(depois2026);
  const antes2027 = { ...depois2026 };
  const depois2027 = {};
  unidades.forEach((u, i) => {
    depois2027[u] = depois2026[unidades[(i + 1) % unidades.length]];
  });

  const val = validarDadosCiclo({ antes: antes2027, depois: depois2027, grupos: GRUPOS_PADRAO });
  assert.equal(val.ok, true);

  const disp = {};
  unidades.forEach((u, i) => {
    disp[u] = i % 3 === 0
      ? { estado: 'carro_fora', carroForaJanelas: ['sab_manha'] }
      : { estado: 'em_casa' };
  });

  const plano = planejarJanela({
    grupos: GRUPOS_PADRAO,
    antes: antes2027,
    depois: depois2027,
    disponibilidades: disp,
    janelaId: 'sab_manha',
    opcoes: { ruaMax: 0, largura: 20 },
  });

  assert.equal(plano.verificacao.ok, true);
  assert.equal(plano.concluidasDepois, 210);
  assert.equal(plano.maxRuaExtra, 0);
});

test('15. Mapa Drag-and-Drop: começa em branco, extrai geometria, detecta conflito SUV e exporta/importa CSV', () => {
  const mapa = criarMapaVazio();
  assert.equal(mapa.andares.length, 1);
  assert.equal(mapa.andares[0].blocos.length, 0);

  const dupla = criarBloco({ tipo: 'dupla', x: 0, y: 0, numeroInicial: 178 });
  dupla.vagas = [
    { codigo: '178', porte: 'padrao' },
    { codigo: '177', porte: 'estreita' },
  ];
  mapa.andares[0].blocos.push(dupla);

  const geo = extrairGeometriaDoMapa(mapa);
  assert.equal(geo.ok, true);
  assert.deepEqual(geo.grupos, [['178', '177']]);
  assert.equal(geo.vagasMeta['177'].porte, 'estreita');

  const conflitos = verificarConflitosPorte({
    situacoes: { '302': { vagaDestino: '177', porteCarro: 'grande' } },
    vagasMeta: geo.vagasMeta,
  });
  assert.equal(conflitos.length, 1);
  assert.equal(conflitos[0].apto, '302');

  const csv = exportarMapaParaCsv(mapa);
  const reimp = importarMapaDeCsv(csv);
  assert.equal(reimp.ok, true);
  assert.equal(reimp.mapa.andares[0].blocos[0].vagas[1].porte, 'estreita');
});

test('16. extrairUrlCsvGoogleSheets suporta link Publicar na Web (CSV) e bloqueia domínios externos', () => {
  const pub = extrairUrlCsvGoogleSheets(
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestExample123/pub?gid=0&single=true&output=csv'
  );
  assert.equal(pub.ok, true);
  assert.equal(pub.tipo, 'pub_csv');
  assert.match(pub.csvUrl, /\/pub\?.*output=csv/);

  const pubHtml = extrairUrlCsvGoogleSheets(
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestExample123/pubhtml?gid=123'
  );
  assert.equal(pubHtml.ok, true);
  assert.equal(pubHtml.tipo, 'pub_csv');
  assert.match(pubHtml.csvUrl, /\/pub\?.*output=csv/);

  const edit = extrairUrlCsvGoogleSheets(
    'https://docs.google.com/spreadsheets/d/1IjE4ycHFrQ8k9lV0XIx2CYSAHMxxS2gMDOFEhR5J-2s/edit?gid=1543614059#gid=1543614059'
  );
  assert.equal(edit.ok, true);
  assert.equal(edit.tipo, 'gviz');
  assert.equal(edit.gid, '1543614059');

  const externo = extrairUrlCsvGoogleSheets('https://evil.example.com/spreadsheets/d/123');
  assert.equal(externo.ok, false);
});
