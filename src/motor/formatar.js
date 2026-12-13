import { GRUPOS_PADRAO, descreverVaga } from './garagem.js';

/**
 * Converte códigos internos (MT-9, PCD-SS, CARGA-1, RUA, 178) em nomes claros e didáticos.
 */
export function formatarVagaHumana(codigo, grupos = GRUPOS_PADRAO, contexto = {}) {
  const v = String(codigo || '').trim();

  if (v === 'RUA') {
    if (contexto.eraForaRotina || contexto.tipoMovimento === 'chegada_direta') {
      return {
        codigo: v,
        titulo: 'Chegando de fora',
        subtitulo: 'Carro já estava fora da garagem',
        completo: 'Chegando de fora',
        categoria: 'fora',
      };
    }
    return {
      codigo: v,
      titulo: 'Área externa (temporária)',
      subtitulo: 'Aguarda liberação rápida',
      completo: 'Área externa (temporária)',
      categoria: 'temporaria',
    };
  }

  if (v === 'CARGA-1' || v === 'CARGA-2' || v === 'CARGA' || v === 'DESC') {
    const num = v.includes('-') ? ` ${v.split('-')[1]}` : '';
    return {
      codigo: v,
      titulo: `Carga e Descarga${num}`,
      subtitulo: 'Subsolo • Parada temporária',
      completo: `Carga e Descarga${num} (Subsolo)`,
      categoria: 'temporaria',
    };
  }

  if (v.startsWith('MT-')) {
    const num = v.slice(3);
    const andar = Number(num) >= 6 ? 'Térreo' : 'Subsolo';
    return {
      codigo: v,
      titulo: `Vaga de Moto ${num}`,
      subtitulo: andar,
      completo: `Vaga de Moto ${num} (${andar})`,
      categoria: 'moto',
    };
  }

  if (v === 'PCD-TE') {
    return {
      codigo: v,
      titulo: 'Vaga PcD',
      subtitulo: 'Térreo',
      completo: 'Vaga PcD (Térreo)',
      categoria: 'pcd',
    };
  }

  if (v === 'PCD-SS') {
    return {
      codigo: v,
      titulo: 'Vaga PcD',
      subtitulo: 'Subsolo',
      completo: 'Vaga PcD (Subsolo)',
      categoria: 'pcd',
    };
  }

  const info = descreverVaga(v, grupos);
  return {
    codigo: v,
    titulo: `Vaga ${v}`,
    subtitulo: `${info.andar} • ${info.tipo}`,
    completo: `Vaga ${v} (${info.andar})`,
    categoria: 'carro',
  };
}

/**
 * Classifica e gera uma instrução didática em português simples para cada passo do motor.
 */
export function descreverPassoHumano(passo, grupos = GRUPOS_PADRAO) {
  const de = String(passo.de);
  const para = String(passo.para);

  const eraChegadaDeFora =
    de === 'RUA' &&
    (passo.tipoMovimento === 'chegada_direta' ||
      String(passo.motivo || '').includes('estava fora') ||
      String(passo.motivo || '').includes('troca direta'));

  const origem = formatarVagaHumana(de, grupos, { eraForaRotina: eraChegadaDeFora });
  const destino = formatarVagaHumana(para, grupos);

  // Categoria do veículo (moto, pcd ou carro)
  let categoria = 'carro';
  if (de.startsWith('MT-') || para.startsWith('MT-')) categoria = 'moto';
  else if (de.startsWith('PCD') || para.startsWith('PCD')) categoria = 'pcd';

  // Tipo semântico visual
  let tipo = 'troca';
  let etiqueta = 'Troca direta';
  let instrucao = `Leve o veículo da ${origem.completo} direto para a ${destino.completo}.`;

  if (destino.categoria === 'temporaria') {
    tipo = 'manobra';
    etiqueta = 'Manobra temporária';
    instrucao = `Encoste temporariamente em ${destino.completo} para abrir caminho para o vizinho.`;
  } else if (origem.categoria === 'temporaria') {
    tipo = 'volta';
    etiqueta = 'Retorno à vaga definitiva';
    instrucao = `Saia da parada temporária (${origem.completo}) e estacione na sua vaga definitiva: ${destino.completo}.`;
  } else if (de === 'RUA') {
    tipo = 'chegada';
    etiqueta = 'Chegada direta';
    instrucao = `Ao retornar para o prédio, estacione direto na nova vaga: ${destino.completo}.`;
  } else if (passo.tipoMovimento === 'abre_caminho_garagem') {
    tipo = 'manobra';
    etiqueta = 'Manobra temporária';
    instrucao = `Estacione temporariamente na ${destino.completo} para liberar a passagem do vizinho.`;
  }

  return {
    ...passo,
    origem,
    destino,
    categoria,
    tipo,
    etiqueta,
    instrucao,
  };
}

/**
 * Organiza uma lista longa de passos em blocos/etapas didáticas:
 * - Separa Motos e PcD (não bloqueiam carros comuns)
 * - Agrupa os carros em etapas legíveis (blocos de chegadas/trocas intercalados pelas manobras de desbloqueio)
 */
export function agruparPassosDidaticos(passos, grupos = GRUPOS_PADRAO) {
  const enriquecidos = (passos || []).map((p) => descreverPassoHumano(p, grupos));
  const motos = enriquecidos.filter((p) => p.categoria === 'moto');
  const pcds = enriquecidos.filter((p) => p.categoria === 'pcd');
  const carros = enriquecidos.filter((p) => p.categoria === 'carro');

  const blocos = [];

  // Divide carros em ondas toda vez que ocorre uma manobra temporária de desbloqueio
  if (carros.length > 0) {
    let ondaAtual = [];
    let numOnda = 1;
    const fecharOnda = (temManobra) => {
      if (!ondaAtual.length) return;
      const temTemp = ondaAtual.some((p) => p.tipo === 'manobra' || p.tipo === 'volta');
      const soChegadas = ondaAtual.every((p) => p.tipo === 'chegada');
      const titulo =
        numOnda === 1 && !temTemp
          ? 'Etapa 1 — Primeiras vagas liberadas (sem manobra temporária)'
          : temManobra || temTemp
            ? `Etapa ${numOnda} — Desbloqueio com parada temporária + sequência liberada`
            : soChegadas
              ? `Etapa ${numOnda} — Chegadas diretas`
              : `Etapa ${numOnda} — Continuação das trocas`;
      blocos.push({
        id: `carros-${numOnda}`,
        categoria: 'carro',
        titulo,
        descricao:
          numOnda === 1 && !temTemp
            ? 'Moradores que já estavam fora ou têm caminho livre entram primeiro e abrem vagas para os demais.'
            : 'Siga a numeração dentro desta etapa. Os passos em amarelo são paradas rápidas dentro da garagem para liberar o vizinho.',
        passos: ondaAtual,
      });
      numOnda++;
      ondaAtual = [];
    };

    for (const p of carros) {
      if (p.tipo === 'manobra' && ondaAtual.length >= 6) {
        fecharOnda(false);
      }
      ondaAtual.push(p);
    }
    fecharOnda(false);
  }

  if (motos.length > 0) {
    blocos.push({
      id: 'motos',
      categoria: 'moto',
      titulo: `Vagas de Moto (${motos.length} movimentos — independente dos carros)`,
      descricao: 'As motos não bloqueiam nenhum carro e podem trocar em paralelo com os demais moradores.',
      passos: motos,
    });
  }

  if (pcds.length > 0) {
    blocos.push({
      id: 'pcd',
      categoria: 'pcd',
      titulo: `Vagas PcD (${pcds.length} movimentos — independente dos demais carros)`,
      descricao: 'Troca exclusiva entre as vagas PcD do Térreo e do Subsolo.',
      passos: pcds,
    });
  }

  const resumo = {
    total: enriquecidos.length,
    chegadas: enriquecidos.filter((p) => p.tipo === 'chegada').length,
    trocas: enriquecidos.filter((p) => p.tipo === 'troca').length,
    manobras: enriquecidos.filter((p) => p.tipo === 'manobra' || p.tipo === 'volta').length,
    motos: motos.length,
    pcds: pcds.length,
    comAmigos: enriquecidos.filter((p) => (p.amigosNoTrecho || []).length > 0).length,
  };

  return { enriquecidos, blocos, resumo };
}

