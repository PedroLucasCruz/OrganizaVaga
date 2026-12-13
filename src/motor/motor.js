import { GRUPOS_PADRAO, VAGAS_CARGA_DESCARGA, indexarGaragem } from './garagem.js';

export const JANELAS_PADRAO = [
  { id: 'seg_noite', label: 'Segunda à noite (19h–21h)', tipo: 'semana' },
  { id: 'ter_noite', label: 'Terça à noite (19h–21h)', tipo: 'semana' },
  { id: 'qua_noite', label: 'Quarta à noite (19h–21h)', tipo: 'semana' },
  { id: 'qui_noite', label: 'Quinta à noite (19h–21h)', tipo: 'semana' },
  { id: 'sex_noite', label: 'Sexta à noite (19h–21h)', tipo: 'semana' },
  { id: 'sab_manha', label: 'Sábado de manhã (9h–12h)', tipo: 'fim_de_semana' },
  { id: 'sab_tarde', label: 'Sábado à tarde (14h–17h)', tipo: 'fim_de_semana' },
  { id: 'dom_manha', label: 'Domingo de manhã (9h–12h)', tipo: 'fim_de_semana' },
];

/**
 * Resolve o mapa bidirecional de apartamentos amigos a partir das declarações
 * (aceita número de apartamento ou número de vaga).
 */
export function resolverMapaAmigos({ antes, depois, disponibilidades = {} }) {
  const donoAtualPorVaga = {};
  const donoDestinoPorVaga = {};
  for (const [u, v] of Object.entries(antes)) donoAtualPorVaga[String(v)] = u;
  for (const [u, v] of Object.entries(depois)) donoDestinoPorVaga[String(v)] = u;

  const amigosDe = {};
  for (const u of Object.keys(antes)) amigosDe[u] = new Set();

  for (const [u, disp] of Object.entries(disponibilidades)) {
    if (!amigosDe[u] || !disp || !Array.isArray(disp.vagasAmigas)) continue;
    for (const refBruta of disp.vagasAmigas) {
      const ref = String(refBruta || '').trim().toUpperCase();
      if (!ref) continue;
      // Pode ser um apartamento direto ou uma vaga (atual ou destino)
      let outro = null;
      if (antes[ref]) outro = ref;
      else if (donoAtualPorVaga[ref]) outro = donoAtualPorVaga[ref];
      else if (donoDestinoPorVaga[ref]) outro = donoDestinoPorVaga[ref];

      if (outro && outro !== u) {
        amigosDe[u].add(outro);
        amigosDe[outro].add(u);
      }
    }
  }

  return amigosDe;
}

/**
 * Classifica o papel de cada unidade em uma janela específica.
 */
function classificarUnidadesNaJanela({ unidades, antes, depois, disponibilidades = {}, janelaId = null }) {
  const imoveis = new Set();
  const foraInicial = new Set();
  const disponiveis = new Set();

  for (const u of unidades) {
    const disp = disponibilidades[u];
    const jaNoDestino = antes[u] === depois[u];

    if (jaNoDestino || disp?.estado === 'concluido') {
      // Já está na vaga final; só se move se precisar abrir passagem e estiver disponível
      if (!disp || disp.estado === 'concluido' || disp.estado === 'em_casa') {
        disponiveis.add(u);
      } else if (disp.estado === 'ausente' || disp.estado === 'sem_resposta') {
        imoveis.add(u);
      } else if (janelaId && Array.isArray(disp.janelas) && !disp.janelas.includes(janelaId)) {
        imoveis.add(u);
      } else {
        disponiveis.add(u);
      }
      continue;
    }

    if (!disp) {
      // Sem informação de disponibilidade: quando janelaId é null (simulação ideal), assume disponível;
      // quando planejando janela real com disponibilidades preenchidas, trata como sem_resposta (imóvel).
      if (janelaId) imoveis.add(u);
      else disponiveis.add(u);
      continue;
    }

    if (disp.estado === 'ausente' || disp.estado === 'sem_resposta') {
      imoveis.add(u);
      continue;
    }

    const janelasFora = Array.isArray(disp.carroForaJanelas)
      ? disp.carroForaJanelas.map((x) => (typeof x === 'string' ? x : x.janelaId))
      : [];

    if (disp.estado === 'carro_fora' || (janelaId && janelasFora.includes(janelaId))) {
      if (!janelaId || janelasFora.length === 0 || janelasFora.includes(janelaId)) {
        foraInicial.add(u);
        disponiveis.add(u);
        continue;
      }
    }

    if (disp.estado === 'em_casa') {
      disponiveis.add(u);
      continue;
    }

    if (disp.estado === 'horarios') {
      const js = Array.isArray(disp.janelas) ? disp.janelas : [];
      if (!janelaId || js.includes(janelaId)) {
        disponiveis.add(u);
      } else {
        imoveis.add(u);
      }
      continue;
    }

    disponiveis.add(u);
  }

  return { imoveis: [...imoveis], foraInicial: [...foraInicial], disponiveis: [...disponiveis] };
}

/**
 * Decompõe as trocas em cadeias/componentes e identifica progresso, modo sugerido e gargalos.
 */
export function analisarCadeias({ grupos = GRUPOS_PADRAO, antes, depois, disponibilidades = {} }) {
  const unidades = Object.keys(antes);
  const donoAtual = {};
  for (const u of unidades) donoAtual[antes[u]] = u;

  const amigosDe = resolverMapaAmigos({ antes, depois, disponibilidades });
  const { frente } = indexarGaragem(grupos);

  // 1. Acha ciclos puros de permutação
  const visitado = new Set();
  const ciclos = [];
  for (const u of unidades) {
    if (visitado.has(u)) continue;
    const cadeia = [];
    let cur = u;
    while (cur && !visitado.has(cur)) {
      visitado.add(cur);
      cadeia.push(cur);
      const proxVaga = depois[cur];
      cur = donoAtual[proxVaga];
    }
    ciclos.push(cadeia);
  }

  // 2. Agrupa cadeias que compartilham vagas amigas
  const pai = {};
  for (const u of unidades) pai[u] = u;
  const find = (x) => (pai[x] === x ? x : (pai[x] = find(pai[x])));
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) pai[ra] = rb;
  };

  for (const ciclo of ciclos) {
    for (let i = 1; i < ciclo.length; i++) union(ciclo[0], ciclo[i]);
  }
  for (const [u, setAmigos] of Object.entries(amigosDe)) {
    for (const amigo of setAmigos) union(u, amigo);
  }

  const mapaGrupos = new Map();
  for (const u of unidades) {
    const r = find(u);
    if (!mapaGrupos.has(r)) mapaGrupos.set(r, []);
    mapaGrupos.get(r).push(u);
  }

  // 3. Analisa cada cadeia
  const cadeias = [];
  const impactoGargalo = {};
  let idx = 1;

  for (const membros of mapaGrupos.values()) {
    const concluidos = membros.filter((u) => antes[u] === depois[u] || disponibilidades[u]?.estado === 'concluido');
    const pendentes = membros.filter((u) => !concluidos.includes(u));
    const ausentes = pendentes.filter((u) => disponibilidades[u]?.estado === 'ausente');
    const semResposta = pendentes.filter((u) => !disponibilidades[u] || disponibilidades[u]?.estado === 'sem_resposta');

    // Verifica janelas em comum entre os pendentes que responderam
    const janelasComuns = [];
    if (pendentes.length > 0 && ausentes.length === 0 && semResposta.length === 0) {
      for (const j of JANELAS_PADRAO) {
        const todosNaJanela = pendentes.every((u) => {
          const d = disponibilidades[u];
          if (!d) return false;
          if (d.estado === 'em_casa') return true;
          const jDisp = Array.isArray(d.janelas) ? d.janelas : [];
          const jFora = Array.isArray(d.carroForaJanelas)
            ? d.carroForaJanelas.map((x) => (typeof x === 'string' ? x : x.janelaId))
            : [];
          return jDisp.includes(j.id) || jFora.includes(j.id);
        });
        if (todosNaJanela) janelasComuns.push(j.id);
      }
    }

    // Identifica bloqueios externos (alguém fora da cadeia que bloqueia fisicamente)
    const bloqueadoresExternos = new Set();
    for (const u of pendentes) {
      for (const vFrente of frente[antes[u]] || []) {
        const dono = donoAtual[vFrente];
        if (dono && !membros.includes(dono) && disponibilidades[dono]?.estado === 'ausente') {
          bloqueadoresExternos.add(dono);
        }
      }
    }

    const gargalos = [...new Set([...ausentes, ...semResposta, ...bloqueadoresExternos])];
    for (const g of gargalos) {
      impactoGargalo[g] = (impactoGargalo[g] || 0) + pendentes.length;
    }

    // Classifica o modo de execução
    let modo = 'concluida';
    if (pendentes.length > 0) {
      if (janelasComuns.length > 0) {
        modo = 'mutirao';
      } else if (pendentes.length > gargalos.length) {
        modo = 'continuo';
      } else {
        modo = 'pendente';
      }
    }

    // Pares de vagas amigas presentes nesta cadeia
    const paresAmigos = [];
    const vistosPar = new Set();
    for (const u of membros) {
      for (const a of amigosDe[u] || []) {
        const chave = [u, a].sort().join('-');
        if (!vistosPar.has(chave)) {
          vistosPar.add(chave);
          paresAmigos.push([u, a]);
        }
      }
    }

    cadeias.push({
      id: `C${idx++}`,
      membros,
      total: membros.length,
      concluidos: concluidos.length,
      pendentes: pendentes.length,
      modo,
      janelasComuns,
      gargalos,
      paresAmigos,
    });
  }

  // Ordena cadeias: maiores pendentes primeiro
  cadeias.sort((a, b) => b.pendentes - a.pendentes || b.total - a.total);

  // Lista de pendências/gargalos ordenada por impacto
  const gargalosOrdenados = Object.entries(impactoGargalo)
    .map(([apto, impacto]) => {
      const d = disponibilidades[apto] || {};
      return {
        apto,
        vagaAtual: antes[apto],
        vagaDestino: depois[apto],
        estado: d.estado || 'sem_resposta',
        dataVolta: d.dataVolta || null,
        podeContatar: Boolean(d.podeContatar),
        telefone: d.podeContatar ? d.telefone || null : null,
        impacto,
      };
    })
    .sort((a, b) => b.impacto - a.impacto);

  return { cadeias, gargalos: gargalosOrdenados, amigosDe };
}

/**
 * Núcleo de busca em feixe para uma rodada (sem garantir ponto fixo ainda).
 */
function planejarUmaRodada({
  grupos,
  antes,
  depois,
  imoveis,
  congelados,
  foraInicial,
  amigosDe,
  opcoes,
}) {
  const { cargaDescarga = false, ruaMax = 0, largura = 20, tempoMaxMs = 15000 } = opcoes;
  const tInicio = Date.now();
  const { frente, atras } = indexarGaragem(grupos, cargaDescarga);
  const unidades = Object.keys(antes);
  const fixos = new Set([...imoveis, ...congelados].map(String));
  const imovel = new Set(imoveis.map(String));
  const foraSet = new Set(foraInicial.map(String));
  const donoFinal = {};
  for (const u of unidades) donoFinal[depois[u]] = u;

  const bufferGaragem = cargaDescarga ? VAGAS_CARGA_DESCARGA.flat().map(String) : [];
  const todasVagasGaragem = Object.keys(frente);
  const ehTemp = (p) => p === 'RUA' || bufferGaragem.includes(p);
  const limiteRuaTotal = ruaMax + foraSet.size;

  const novoEstado = () => {
    const st = {
      occ: {},
      pos: {},
      naRua: 0,
      passos: [],
      maxRuaTotal: 0,
      maxRuaExtra: 0,
      idasRuaExtra: 0,
      idasGaragem: 0,
    };
    for (const u of unidades) {
      if (foraSet.has(u) && !fixos.has(u)) {
        st.occ[antes[u]] = null;
        st.pos[u] = 'RUA';
        st.naRua++;
      } else {
        st.occ[antes[u]] = u;
        st.pos[u] = antes[u];
      }
    }
    st.maxRuaTotal = st.naRua;
    return st;
  };

  const clonar = (st) => ({
    occ: { ...st.occ },
    pos: { ...st.pos },
    naRua: st.naRua,
    passos: st.passos.slice(),
    maxRuaTotal: st.maxRuaTotal,
    maxRuaExtra: st.maxRuaExtra,
    idasRuaExtra: st.idasRuaExtra,
    idasGaragem: st.idasGaragem,
  });

  const vazia = (st, s) => !st.occ[s];
  const saidaLivre = (st, u) => st.pos[u] === 'RUA' || (frente[st.pos[u]] || []).every((s) => vazia(st, s));
  const finalOcupado = (st, b) => st.occ[b] && st.occ[b] === donoFinal[b];
  const podeEntrar = (st, t) =>
    vazia(st, t) &&
    (frente[t] || []).every((s) => vazia(st, s)) &&
    (atras[t] || []).every((b) => finalOcupado(st, b) || (donoFinal[b] && fixos.has(donoFinal[b])) || !donoFinal[b]);
  const concluida = (st, u) => st.pos[u] === depois[u];
  const livreParaTemp = (st, t, u = null) =>
    vazia(st, t) &&
    (frente[t] || []).every((s) => vazia(st, s)) &&
    (atras[t] || []).every((b) => vazia(st, b) || (u && st.occ[b] === u));

  function mover(st, u, para, motivo, tipoMovimento) {
    const de = st.pos[u];
    if (de !== 'RUA') st.occ[de] = null;
    else st.naRua--;

    if (para === 'RUA') {
      st.naRua++;
      st.idasRuaExtra++;
      st.maxRuaTotal = Math.max(st.maxRuaTotal, st.naRua);
      st.maxRuaExtra = Math.max(st.maxRuaExtra, Math.max(0, st.naRua - foraSet.size));
    } else {
      st.occ[para] = u;
      if (bufferGaragem.includes(para) || (donoFinal[para] && imovel.has(donoFinal[para]))) {
        st.idasGaragem++;
      }
    }
    st.pos[u] = para;
    st.passos.push({ unidade: u, de, para, motivo, tipoMovimento });
  }

  const movimentavel = (st, u) => !concluida(st, u) && !fixos.has(u) && saidaLivre(st, u) && podeEntrar(st, depois[u]);

  function andarTudo(st) {
    let andou = true;
    while (andou) {
      andou = false;
      // Passe 1: prioriza trazer carros da RUA/estacionamento temporário para a vaga definitiva (O(N), sem sort)
      for (let i = 0; i < unidades.length; i++) {
        const u = unidades[i];
        const de = st.pos[u];
        if ((de === 'RUA' || bufferGaragem.includes(de)) && movimentavel(st, u)) {
          const eraForaRotina = de === 'RUA' && foraSet.has(u);
          mover(
            st,
            u,
            depois[u],
            eraForaRotina ? 'chegada na vaga nova (carro estava fora)' : 'volta do estacionamento temporário',
            eraForaRotina ? 'chegada_direta' : 'volta_temporaria'
          );
          andou = true;
        }
      }
      // Passe 2: trocas diretas dentro da garagem
      for (let i = 0; i < unidades.length; i++) {
        const u = unidades[i];
        if (movimentavel(st, u)) {
          mover(st, u, depois[u], 'troca direta', 'troca_direta');
          andou = true;
        }
      }
    }
  }

  // Prioridade de estacionamento temporário (evitando ao máximo ir para a rua):
  // 1) Vaga de carga/descarga liberada
  // 2) Vaga vazia de destino de ausente (não será usada hoje)
  // 3) Qualquer vaga atualmente vazia e livre na garagem (ex.: vaga de quem está fora por rotina ou vaga sobrando)
  // 4) Rua (último recurso, respeitando ruaMax)
  function destinoTemporario(st, u) {
    for (const t of bufferGaragem) {
      if (livreParaTemp(st, t, u) && t !== st.pos[u]) return t;
    }
    for (const t of Object.keys(donoFinal)) {
      const d = donoFinal[t];
      if (imovel.has(d) && st.pos[d] !== t && livreParaTemp(st, t, u) && t !== st.pos[u]) {
        return t;
      }
    }
    // Qualquer vaga livre e sem bloqueio (ex.: vaga esvaziada por carro fora de rotina ou vaga sobrando)
    for (const t of todasVagasGaragem) {
      if (t === st.pos[u] || t === depois[u] || bufferGaragem.includes(t)) continue;
      if (livreParaTemp(st, t, u)) return t;
    }
    if (st.naRua < limiteRuaTotal) return 'RUA';
    return null;
  }

  const contarConcluidas = (st) => unidades.reduce((n, u) => n + (concluida(st, u) ? 1 : 0), 0);
  const contarForaExtra = (st) =>
    unidades.reduce((n, u) => n + (ehTemp(st.pos[u]) && !(st.pos[u] === 'RUA' && foraSet.has(u)) ? 1 : 0), 0);
  const contarParesAmigosConcluidos = (st) => {
    let n = 0;
    for (const u of unidades) {
      if (!concluida(st, u)) continue;
      for (const a of amigosDe[u] || []) {
        if (a > u && concluida(st, a)) n++;
      }
    }
    return n;
  };

  // Objetivo em ordem de prioridade:
  // (1) Menos carros extras fora da garagem, (2) Mais trocas concluídas + bônus de vagas amigas juntas, (3) Menos movimentos
  const pontuar = (st) =>
    contarConcluidas(st) * 100 +
    contarParesAmigosConcluidos(st) * 18 -
    st.maxRuaExtra * 45 -
    contarForaExtra(st) * 35 -
    st.passos.length * 0.05;

  const chave = (st) => unidades.map((u) => st.pos[u]).join('|');

  function vagasRelevantes(st) {
    const need = new Set();
    for (const v of unidades) {
      if (concluida(st, v) || fixos.has(v)) continue;
      const t = depois[v];
      need.add(t);
      (frente[t] || []).forEach((x) => need.add(x));
      const p = st.pos[v];
      if (p !== 'RUA') (frente[p] || []).forEach((x) => need.add(x));
    }
    return need;
  }

  const st0 = novoEstado();
  andarTudo(st0);
  let feixe = [st0];
  let melhorFinal = st0;
  let semProgresso = 0;

  for (let iter = 0; iter < 260 && feixe.length; iter++) {
    if (Date.now() - tInicio > tempoMaxMs) break;
    const completos = feixe.filter((st) => unidades.every((u) => concluida(st, u) || fixos.has(u)));
    if (completos.length) {
      melhorFinal = completos.sort((x, y) => x.maxRuaExtra - y.maxRuaExtra || x.passos.length - y.passos.length)[0];
      break;
    }

    const vistos = new Set();
    const filhos = [];

    for (const st of feixe) {
      const need = vagasRelevantes(st);
      // Pré-calcula 1 destino temporário genérico por estado para evitar varredura O(N^2)
      const destGenerico = destinoTemporario(st, null);
      for (const u of unidades) {
        const p = st.pos[u];
        if (fixos.has(u) || p === 'RUA' || bufferGaragem.includes(p) || !need.has(p) || !saidaLivre(st, u)) continue;
        const t = destGenerico && destGenerico !== p && destGenerico !== depois[u] ? destGenerico : destinoTemporario(st, u);
        if (!t) continue;
        const c = clonar(st);
        const motivo = t === 'RUA' ? 'abre caminho (rua)' : 'abre caminho (garagem)';
        const tipo = t === 'RUA' ? 'abre_caminho_rua' : 'abre_caminho_garagem';
        mover(c, u, t, motivo, tipo);
        andarTudo(c);
        const k = chave(c);
        if (vistos.has(k)) continue;
        vistos.add(k);
        filhos.push(c);
      }
    }

    if (!filhos.length) break;
    filhos.sort((x, y) => pontuar(y) - pontuar(x));
    feixe = filhos.slice(0, largura);
    if (pontuar(feixe[0]) > pontuar(melhorFinal)) {
      melhorFinal = feixe[0];
      semProgresso = 0;
    } else {
      semProgresso++;
    }
    if (semProgresso > 25) break;
  }

  const naoConcluidas = unidades.filter((u) => !concluida(melhorFinal, u));
  return {
    passos: melhorFinal.passos,
    naoConcluidas,
    pos: melhorFinal.pos,
    maxRuaExtra: melhorFinal.maxRuaExtra,
    maxRuaTotal: melhorFinal.maxRuaTotal,
    idasRuaExtra: melhorFinal.idasRuaExtra,
    idasGaragem: melhorFinal.idasGaragem,
  };
}

/**
 * Verificador físico independente.
 * Reproduz cada passo usando apenas as regras da garagem. Se falhar, o plano é rejeitado.
 */
export function verificarPlano({
  grupos = GRUPOS_PADRAO,
  antes,
  depois,
  imoveis = [],
  foraInicial = [],
  opcoes = {},
  plano,
}) {
  const erros = [];
  const { cargaDescarga = false, ruaMax } = opcoes;
  const { frente } = indexarGaragem(grupos, cargaDescarga);
  const imovelSet = new Set(imoveis.map(String));
  const foraSet = new Set(foraInicial.map(String));

  const occ = {};
  const pos = {};
  let naRua = 0;
  let maxRuaExtra = 0;

  for (const u of Object.keys(antes)) {
    if (foraSet.has(u) && !imovelSet.has(u)) {
      occ[antes[u]] = null;
      pos[u] = 'RUA';
      naRua++;
    } else {
      occ[antes[u]] = u;
      pos[u] = antes[u];
    }
  }

  (plano.passos || []).forEach((p, i) => {
    const { unidade: u, de, para } = p;
    if (pos[u] !== de) {
      erros.push(`Passo ${i + 1}: Apto ${u} estava em ${pos[u]}, mas o passo indicou saída de ${de}.`);
    }
    if (imovelSet.has(String(u))) {
      erros.push(`Passo ${i + 1}: carro do Apto ${u} (ausente/indisponível) foi movido indevidamente.`);
    }
    if (de !== 'RUA' && !(frente[de] || []).every((s) => !occ[s])) {
      erros.push(`Passo ${i + 1}: Apto ${u} saiu da vaga ${de} com carro bloqueando à frente.`);
    }
    if (para !== 'RUA') {
      if (occ[para]) {
        erros.push(`Passo ${i + 1}: vaga destino ${para} já estava ocupada pelo Apto ${occ[para]}.`);
      }
      if (!(frente[para] || []).every((s) => !occ[s])) {
        erros.push(`Passo ${i + 1}: Apto ${u} entrou em ${para} com carro bloqueando à frente.`);
      }
    }

    if (de !== 'RUA') occ[de] = null;
    else naRua--;

    if (para === 'RUA') {
      naRua++;
      maxRuaExtra = Math.max(maxRuaExtra, Math.max(0, naRua - foraSet.size));
    } else {
      occ[para] = u;
    }
    pos[u] = para;
  });

  if (ruaMax !== undefined && maxRuaExtra > ruaMax) {
    erros.push(`Limite de carros extras na rua excedido: ${maxRuaExtra} > ${ruaMax}.`);
  }

  // Regra de ouro: ninguém termina na rua, nem numa vaga estranha (prejudicado)
  for (const u of Object.keys(antes)) {
    if (pos[u] === 'RUA') {
      erros.push(`Apto ${u} terminou na rua sem vaga.`);
    } else if (pos[u] !== depois[u] && pos[u] !== antes[u]) {
      erros.push(`Apto ${u} terminou na vaga ${pos[u]} (nem origem ${antes[u]}, nem destino ${depois[u]}).`);
    }
  }

  // Nenhuma colisão final
  const ocupadas = new Set();
  for (const [u, v] of Object.entries(pos)) {
    if (v === 'RUA') continue;
    if (ocupadas.has(v)) erros.push(`Vaga ${v} ocupada por dois carros no final (inclui Apto ${u}).`);
    ocupadas.add(v);
  }

  return { ok: erros.length === 0, erros, maxRuaExtra, posFinal: pos };
}

/**
 * Planeja uma janela específica garantindo o ponto fixo "ninguém sai prejudicado"
 * e executando o verificador físico independente antes de retornar.
 */
export function planejarJanela({
  grupos = GRUPOS_PADRAO,
  antes,
  depois,
  disponibilidades = {},
  janelaId = null,
  opcoes = {},
}) {
  const unidades = Object.keys(antes);
  const amigosDe = resolverMapaAmigos({ antes, depois, disponibilidades });
  const { imoveis, foraInicial } = classificarUnidadesNaJanela({
    unidades,
    antes,
    depois,
    disponibilidades,
    janelaId,
  });

  const foraSet = new Set(foraInicial);
  const imovelSet = new Set(imoveis.map(String));
  const donoAtual = {};
  for (const u of unidades) donoAtual[antes[u]] = u;

  // Pré-congelamento inteligente: quem quer uma vaga ocupada por um ausente imóvel
  // não pode concluir hoje; já nasce congelado na vaga original para convergir em 1-2 rodadas.
  const congelados = [];
  for (const u of unidades) {
    if (imovelSet.has(u) || antes[u] === depois[u]) continue;
    const donoDest = donoAtual[depois[u]];
    if (donoDest && imovelSet.has(donoDest)) {
      congelados.push(u);
    }
  }

  const tInicioGeral = Date.now();
  const limiteGeralMs = opcoes.tempoMaxGeralMs || 8000;

  let resultado = null;
  for (let rodada = 0; rodada < 8; rodada++) {
    const restanteMs = Math.max(500, limiteGeralMs - (Date.now() - tInicioGeral));
    const r = planejarUmaRodada({
      grupos,
      antes,
      depois,
      imoveis,
      congelados,
      foraInicial: foraInicial.filter((u) => !congelados.includes(u)),
      amigosDe,
      opcoes: { ...opcoes, tempoMaxMs: Math.min(opcoes.tempoMaxMs || 15000, restanteMs) },
    });

    // Qualquer unidade que não chegou ao destino e terminou fora da vaga original é congelada
    const prejudicadas = r.naoConcluidas.filter((u) => r.pos[u] !== antes[u] && !congelados.includes(u));
    if (prejudicadas.length === 0) {
      resultado = r;
      break;
    }
    congelados.push(...prejudicadas);
    if (Date.now() - tInicioGeral > limiteGeralMs) break;
  }

  // Fallback seguro: congela SOMENTE quem ainda ficou fora da vaga original
  if (!resultado) {
    const ultimo = planejarUmaRodada({
      grupos,
      antes,
      depois,
      imoveis,
      congelados,
      foraInicial: foraInicial.filter((u) => !congelados.includes(u)),
      amigosDe,
      opcoes: { ...opcoes, tempoMaxMs: 1500 },
    });
    const extras = ultimo.naoConcluidas.filter((u) => ultimo.pos[u] !== antes[u] && !congelados.includes(u));
    if (extras.length) {
      congelados.push(...extras);
      resultado = planejarUmaRodada({
        grupos,
        antes,
        depois,
        imoveis,
        congelados,
        foraInicial: foraInicial.filter((u) => !congelados.includes(u)),
        amigosDe,
        opcoes: { ...opcoes, tempoMaxMs: 1500 },
      });
    } else {
      resultado = ultimo;
    }
  }

  // Enriquecer passos com ordem numérica e metadados amigáveis
  const participantes = [...new Set(resultado.passos.map((p) => p.unidade))];
  const passosEnriquecidos = resultado.passos.map((p, idx) => {
    const amigosNoTrecho = [...(amigosDe[p.unidade] || [])].filter((a) => participantes.includes(a));
    return {
      ordem: idx + 1,
      ...p,
      amigosNoTrecho,
    };
  });

  const foraUsados = foraInicial.filter((u) => !congelados.includes(u));
  const planoFinal = {
    janelaId,
    passos: passosEnriquecidos,
    participantes,
    concluidasAntes: unidades.filter((u) => antes[u] === depois[u]).length,
    concluidasDepois: unidades.length - resultado.naoConcluidas.length,
    novasConcluidas: unidades.filter((u) => antes[u] !== depois[u] && resultado.pos[u] === depois[u]),
    naoConcluidas: resultado.naoConcluidas,
    pos: resultado.pos,
    maxRuaExtra: resultado.maxRuaExtra,
    idasRuaExtra: resultado.idasRuaExtra,
    idasGaragem: resultado.idasGaragem,
    carrosForaPorRotina: foraUsados,
    imoveis,
    congelados,
  };

  const verificacao = verificarPlano({
    grupos,
    antes,
    depois,
    imoveis,
    foraInicial: foraUsados,
    opcoes,
    plano: planoFinal,
  });

  if (!verificacao.ok) {
    return {
      ...planoFinal,
      passos: [],
      participantes: [],
      novasConcluidas: [],
      pos: { ...antes },
      verificacao,
      rejeitadoPeloVerificador: true,
    };
  }

  return {
    ...planoFinal,
    verificacao,
    rejeitadoPeloVerificador: false,
  };
}

/**
 * Sugere uma sequência de mutirões ao longo das janelas disponíveis,
 * sempre escolhendo a janela que fecha mais trocas com menos carros extras na rua.
 */
export function sugerirMutiroes({
  grupos = GRUPOS_PADRAO,
  antes,
  depois,
  disponibilidades = {},
  janelasCandidatas = JANELAS_PADRAO,
  opcoes = {},
}) {
  let estadoAtual = { ...antes };
  const mutiroes = [];
  const janelasRestantes = janelasCandidatas.slice();

  while (janelasRestantes.length > 0) {
    const pendentes = Object.keys(estadoAtual).filter((u) => estadoAtual[u] !== depois[u]);
    if (pendentes.length === 0) break;

    let melhorIdx = -1;
    let melhorPlano = null;
    let melhorNota = -Infinity;

    for (let i = 0; i < janelasRestantes.length; i++) {
      const janela = janelasRestantes[i];
      // Pula janelas sem nenhum morador pendente disponível
      const { disponiveis } = classificarUnidadesNaJanela({
        unidades: pendentes,
        antes: estadoAtual,
        depois,
        disponibilidades,
        janelaId: janela.id,
      });
      if (disponiveis.length === 0) continue;

      const plano = planejarJanela({
        grupos,
        antes: estadoAtual,
        depois,
        disponibilidades,
        janelaId: janela.id,
        opcoes: { largura: 12, tempoMaxMs: 700, tempoMaxGeralMs: 1800, ...opcoes },
      });

      if (plano.rejeitadoPeloVerificador || plano.novasConcluidas.length === 0) continue;

      // Prioriza fechar mais trocas usando o mínimo de carros extras na rua
      const nota = plano.novasConcluidas.length * 100 - plano.maxRuaExtra * 60 - plano.passos.length * 0.1;
      if (nota > melhorNota) {
        melhorNota = nota;
        melhorPlano = { ...plano, janelaLabel: janela.label };
        melhorIdx = i;
      }
      // Se esta janela já fechou 100% das trocas pendentes com 0 carros extras na rua, não precisa testar as demais
      if (plano.naoConcluidas.length === 0 && plano.maxRuaExtra === 0) break;
    }

    if (melhorIdx === -1 || !melhorPlano) break;

    mutiroes.push({
      id: `M${mutiroes.length + 1}-${melhorPlano.janelaId}`,
      janelaId: melhorPlano.janelaId,
      janelaLabel: melhorPlano.janelaLabel,
      ...melhorPlano,
    });

    // Atualiza a posição real da garagem para a próxima janela
    estadoAtual = { ...melhorPlano.pos };
    janelasRestantes.splice(melhorIdx, 1);
  }

  const analiseFinal = analisarCadeias({
    grupos,
    antes: estadoAtual,
    depois,
    disponibilidades,
  });

  const totalUnidades = Object.keys(antes).length;
  const concluidasTotal = Object.keys(estadoAtual).filter((u) => estadoAtual[u] === depois[u]).length;

  return {
    mutiroes,
    estadoFinal: estadoAtual,
    totalUnidades,
    concluidasTotal,
    pendentesFinal: totalUnidades - concluidasTotal,
    gargalosRestantes: analiseFinal.gargalos,
    cadeiasRestantes: analiseFinal.cadeias.filter((c) => c.pendentes > 0),
  };
}

/**
 * Monta a visão simples e direta para a tela "Meu Plano" de um morador específico.
 */
export function planoDoMorador({
  apto,
  antes,
  depois,
  grupos = GRUPOS_PADRAO,
  disponibilidades = {},
  mutiroes = [],
}) {
  const u = String(apto);
  const vagaAtual = antes[u];
  const vagaDestino = depois[u];
  if (!vagaAtual || !vagaDestino) return null;

  const { frente } = indexarGaragem(grupos);
  const donoAtual = {};
  for (const [k, v] of Object.entries(antes)) donoAtual[v] = k;

  const disp = disponibilidades[u] || {};
  const amigosDe = resolverMapaAmigos({ antes, depois, disponibilidades });
  const amigos = [...(amigosDe[u] || [])].map((a) => ({
    apto: a,
    vagaAtual: antes[a],
    vagaDestino: depois[a],
    estado: antes[a] === depois[a] ? 'concluido' : disponibilidades[a]?.estado || 'sem_resposta',
    dataVolta: disponibilidades[a]?.dataVolta || null,
  }));

  if (vagaAtual === vagaDestino || disp.estado === 'concluido') {
    return {
      apto: u,
      status: 'concluido',
      vagaAtual,
      vagaDestino,
      bloqueadores: [],
      mutirao: null,
      amigos,
      mensagemPrincipal: `Tudo certo! Você já está na sua vaga nova (${vagaDestino}).`,
    };
  }

  // Quem precisa sair antes de você?
  // 1) Quem bloqueia sua saída (na frente da vagaAtual)
  // 2) Quem está ocupando a vagaDestino
  // 3) Quem bloqueia a entrada da vagaDestino (na frente da vagaDestino)
  const bloqueadoresMap = new Map();
  const addBloq = (outroApto, motivo) => {
    if (!outroApto || outroApto === u) return;
    if (bloqueadoresMap.has(outroApto)) return;
    const dOutro = disponibilidades[outroApto] || {};
    const mostrarContato = dOutro.estado === 'ausente' && Boolean(dOutro.podeContatar);
    bloqueadoresMap.set(outroApto, {
      apto: outroApto,
      vagaAtual: antes[outroApto],
      motivo,
      estado: dOutro.estado || 'sem_resposta',
      dataVolta: dOutro.estado === 'ausente' ? dOutro.dataVolta || null : null,
      telefone: mostrarContato ? dOutro.telefone || null : null,
    });
  };

  for (const v of frente[vagaAtual] || []) addBloq(donoAtual[v], `Está na sua frente (vaga ${v})`);
  if (donoAtual[vagaDestino]) addBloq(donoAtual[vagaDestino], `Está na sua nova vaga (${vagaDestino})`);
  for (const v of frente[vagaDestino] || []) addBloq(donoAtual[v], `Está na frente da sua nova vaga (${v})`);

  const bloqueadores = [...bloqueadoresMap.values()];

  // Verifica se o morador está em algum mutirão agendado/sugerido
  const mutiraoEncontrado = mutiroes.find((m) => (m.participantes || []).includes(u)) || null;
  const meusPassos = mutiraoEncontrado
    ? (mutiraoEncontrado.passos || []).filter((p) => p.unidade === u)
    : [];

  let status = 'aguardando';
  let mensagemPrincipal = '';

  if (disp.estado === 'ausente') {
    status = 'ausente';
    mensagemPrincipal = disp.dataVolta
      ? `Você informou ausência até ${disp.dataVolta}. Seu carro não será movido por ninguém.`
      : 'Você informou ausência. Seu carro não será movido por ninguém.';
  } else if (bloqueadores.length === 0) {
    status = 'pode_mover';
    mensagemPrincipal = `Caminho livre! Você já pode levar seu carro da vaga ${vagaAtual} para a vaga ${vagaDestino}.`;
  } else if (mutiraoEncontrado) {
    status = 'mutirao_agendado';
    mensagemPrincipal = `Sua troca está prevista para ${mutiraoEncontrado.janelaLabel || mutiraoEncontrado.janelaId}.`;
  } else {
    status = 'aguardando';
    mensagemPrincipal = `Aguarde ${bloqueadores.length === 1 ? `o Apto ${bloqueadores[0].apto}` : `${bloqueadores.length} vizinhos`} liberar o caminho.`;
  }

  return {
    apto: u,
    status,
    vagaAtual,
    vagaDestino,
    bloqueadores,
    mutirao: mutiraoEncontrado
      ? {
          id: mutiraoEncontrado.id,
          janelaId: mutiraoEncontrado.janelaId,
          janelaLabel: mutiraoEncontrado.janelaLabel,
          meusPassos,
          confirmacoes: mutiraoEncontrado.confirmacoes || {},
        }
      : null,
    amigos,
    mensagemPrincipal,
  };
}
