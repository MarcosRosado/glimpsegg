/**
 * GLINT — a nota de impacto do app desde que a STRATZ saiu (2026-11-19). Experimental ate
 * 2026-11-28, quando a v5.1 passou a regua tambem na 7.42a e o dono tirou o rotulo.
 *
 * O QUE ELA É (v5.3 no ar desde 2026-11-29, mantida pela medida oficial de 2026-11-30; sobre a v5.1
 * de 2026-11-24 e a v5 de 2026-11-22 — ver `GLINT_MODEL`). Uma regressao linear sobre oito
 * PERCENTIS da OpenDota — onde o jogador ficou, em cada estatistica, entre partidas do MESMO
 * HEROI (partida inteira, todos os ranques) — mais um termo de duracao e um deslocamento por
 * posicao. Desde a v5 o alvo NAO é mais o IMP da STRATZ (decisao D8): os pesos reproduzem a
 * referencia de CONTRIBUICAO PARA A VITORIA (probabilidade de vitoria atribuida por evento,
 * scripts/lib/impact.cjs), com a regua propria de docs/PROPOSTA-REGUA-GLINT.md. Escala de tela:
 * a mediana vai a 50 e o intervalo p10-p90 ocupa 48 pontos.
 *
 *  - Pesos NAO NEGATIVOS (R9): cada metrica so soma. Ainda assim nao ha composicao no tooltip:
 *    as oito andam juntas, e "puxado por farm" seria causa inventada.
 *  - Termo de DURACAO (pontos por minuto, teto de 60 min): o percentil é por heroi em qualquer
 *    duracao e partida longa infla taxa por minuto. Sem duracao valida, a nota é `null`.
 *  - DESLOCAMENTO POR POSICAO (v5.1): o alvo ja desconta a media da posicao, entao a nota tem a
 *    mesma media em toda posicao. Sem ele a v5 dava ~+2,5 ao meio e ~-3 a offlane.
 *  - SEM POSICAO (lista de partidas, partida nao parseada), a nota é o detalhe ESPERADO para o
 *    heroi pelas cinco posicoes (`heroPositionShare`, so herois com pelo menos 100 jogadores com
 *    posicao). Heroi fora da tabela usa os pesos sem papel mais `anyOffset`.
 *
 * COMO FOI APROVADA. A v5 foi medida (2026-11-23, 2.555 partidas novas): passou R1-R5 e R9 no
 * detalhe e falhou R8 porque a lista falhou R1 (posicao 2 com mediana 56, faixa 45-55); o dono
 * a manteve. A v5.1 corrige isso so com o deslocamento por posicao (pesos da v5 intocados) e
 * entrou por decisao do dono ANTES da medida dela. A medida saiu no mesmo dia (2026-11-24, 2.416
 * partidas de 7.42 de 19/11, fora dos tres congelamentos) e PASSOU R1-R5, R8 e R9 no detalhe e na
 * lista. Depois do balanceamento, a mesma regua em 9.724 partidas de 7.42a (log de 2026-11-28)
 * passou de novo, e o rotulo "experimental"/"beta" saiu. Defeito conhecido e de fora: na lista,
 * o suporte de heroi misto fica ~3 pontos abaixo do detalhe (na 7.42a a mediana da lista na
 * posicao 4 é 45, faixa 44-54: 1 ponto de folga). Ressalva da medida: as 9.724 partidas sao de
 * uma tarde (14h-19h UTC de 25/11); a rotina diaria mede a janela nova desde o quarto
 * congelamento.
 *
 * MEDIDA OFICIAL DA v5.3 (a que esta em `check`, e que segura a frase do tooltip sobre o KDA):
 * 7.42a fora dos cinco congelamentos, log de 2026-11-30, 2.393 partidas, quase todas jogadas entre ~16h e
 * ~19h UTC de 30/11. PASSOU os quatro itens da "regra para ficar" (docs/PROPOSTA-REGUA-GLINT.md):
 *   ordem dentro do time contra a referencia (Spearman): detalhe 0,523 | lista 0,497 | KDA 0,398
 *   (v5.1 nas mesmas partidas: 0,537 | 0,491) | lista x detalhe r 0,990 | duracao r -0,03
 *   mediana por posicao 51 50 51 49 49 (lista 51 50 51 46 48) | caudas do detalhe (<= 16 / >= 80)
 *   entre 2,5% e 3,7% em toda posicao | pos 4 da lista 3,9% / 2,5% (v5.1: 3,0% / 1,0%)
 * A da v5.1 (log de 2026-11-28, 9.724 partidas): detalhe 0,533 | lista 0,478 | KDA 0,389.
 *
 * HEROI NOVO (2026-12-13). Bex & Bogg (150) saiu depois do ajuste e ficava fora da
 * `heroPositionShare`: na lista, pesos sem papel, sem a rota, sempre "estimativa". A fatia dele
 * entrou sozinha (`--hero-share 150`, sexto congelamento, resto travado); a nota de todo outro
 * heroi nao mudou. Regra para ficar em docs/PROPOSTA-REGUA-GLINT.md; passou na medida de
 * 2026-12-14 (381 linhas do 150: |historico - detalhe| 1,79 com a fatia contra 4,32 sem, r 0,986).
 *
 * REFAZER. `node scripts/fit-glint-experimental.cjs --target contrib --json <arquivo>` gera um
 * reajuste completo; `--refine` so o ajuste fino sobre um candidato travado. Novo candidato so
 * entra aqui depois de passar na regua em partidas novas (novo congelamento antes de olhar).
 * Nunca ajustar peso ou limiar no olho. O modelo ajustado ao IMP esta em
 * `.gabarito/glint-imp-fit-2026-11-19.json`; a v5, em `.gabarito/glint-candidate-2026-11-22-v5.json`.
 */

import type { GlintBasis } from '../types/dota';

/** As oito estatisticas do modelo, com o nome que a OpenDota usa em `benchmarks`. */
export const GLINT_METRICS = [
  'gold_per_min',
  'xp_per_min',
  'kills_per_min',
  'deaths_per_min',
  'assists_per_min',
  'last_hits_per_min',
  'denies_per_min',
  'hero_damage_per_min',
] as const;
export type GlintMetric = (typeof GLINT_METRICS)[number];
export type GlintRole = 'core' | 'support';

/**
 * Colado de `.gabarito/glint-candidate-2026-11-29-v5.3.json` (2026-11-29). A v5.3 é a v5.1 —
 * `weights`, `duration`, `positionOffset`, `anyOffset` e `heroPositionShare` sao os dela, sem
 * reajuste — mais a escala por posicao (`positionScale`) e a rota na lista
 * (`laneGivenPosition`). NAO travou na regra dela (pos 4 da lista 2,03 vezes, teto 2,0) e entrou
 * por DECISAO DO DONO ("Pode subir a 5.3 para o app"; `ownerDecision` no bloco). A regra para
 * FICAR era a da medida oficial em partidas novas (docs/PROPOSTA-REGUA-GLINT.md, "v5.3: regra para
 * ficar"), e ela PASSOU no log de 2026-11-30 (ver `check`): a v5.3 fica, e a v5.1
 * (`.gabarito/glint-candidate-2026-11-24-v5.1.json`) deixou de ser a volta.
 * `weights`: [intercepto, ...um peso por metrica, na ordem de GLINT_METRICS]; percentil em 0..1.
 */
export const GLINT_MODEL = {
  version: 5.3,
  fittedAt: '2026-11-29',
  target: 'contrib',
  trainMatches: 17333,
  /**
   * A medida do modelo no ar. `kind: 'official'` desde 2026-12-01: a medida em partidas novas
   * (log de 2026-11-30, 7.42a fora dos cinco congelamentos) passou a "regra para ficar" da v5.3.
   * Ate ali guardava a conferencia interna (3.386 partidas, id % 5 === 0, dentro do bloco final:
   * 0,51 | 0,483 | 0,376). Desde 2026-11-29 o tooltip nao cita numero nem tipo de medida (pedido
   * do dono): so diz que a nota aponta quem decidiu o jogo melhor do que o KDA, o que exige
   * `teamRhoList > teamRhoKda` (teste). `teamRho*`: Spearman dentro do time contra a referencia;
   * `teamRhoList` é a lista COM rota (`glint-any` no log), a mesma perna da conferencia interna.
   */
  check: {
    kind: 'official' as 'internal' | 'official',
    matches: 2393,
    patch: '7.42a',
    measuredAt: '2026-11-30',
    teamRhoDetail: 0.523,
    teamRhoList: 0.497,
    teamRhoKda: 0.398,
    listVsDetailR: 0.99,
    durationR: -0.03,
  },
  /**
   * Escala por posicao (v5.3): a mediana da posicao vai a 50; abaixo dela a distancia é
   * multiplicada por `below`, acima por `above`. Iguala estrela e caveira entre posicoes.
   */
  positionScale: {
    1: { center: 51.58, below: 0.8932, above: 1.0171 },
    2: { center: 51.65, below: 0.8656, above: 1.0342 },
    3: { center: 50.94, below: 0.9525, above: 0.9456 },
    4: { center: 48.58, below: 1.6053, above: 1.0844 },
    5: { center: 48.39, below: 1.6258, above: 1.0689 },
  },
  /** P(rota | posicao), `lane_role` 1 safe, 2 mid, 3 off, 4 selva. So pesa na lista, com rota. */
  laneGivenPosition: {
    1: { 1: 0.996, 2: 0.0003, 3: 0.0031, 4: 0.0005 },
    2: { 1: 0.0041, 2: 0.99, 3: 0.0055, 4: 0.0004 },
    3: { 1: 0.0061, 2: 0.0007, 3: 0.9921, 4: 0.001 },
    4: { 1: 0.0093, 2: 0.035, 3: 0.9549, 4: 0.0007 },
    5: { 1: 0.9752, 2: 0.0057, 3: 0.0183, 4: 0.0008 },
  },
  weights: {
    core: [17.79, 27.71, 22.03, 9.69, 22.97, 4.16, 0, 0, 3.49],
    support: [34.62, 9.62, 0, 22.75, 14.33, 17.34, 1.94, 1.63, 0],
    /** Sem papel e sem fatia do heroi. */
    any: [26.45, 15.24, 13.47, 17.5, 20.61, 10.29, 0, 0, 3.11],
  },
  /** Pontos por minuto de partida, minuto com teto. */
  duration: { core: -0.438, support: -0.438, any: -0.438, capMinutes: 60 },
  /** Pontos somados a nota do detalhe, por posicao (1 a 5). */
  positionOffset: { 1: -0.98, 2: -3.29, 3: 1.65, 4: 0.32, 5: -0.05 },
  /** Somado aos pesos sem papel (heroi sem fatia). */
  anyOffset: -0.03,
  /**
   * `hero_id` -> fatia das linhas de treino em cada posicao, 1 a 5. O 150 (Bex & Bogg, lancado em
   * 2026-12-09) entrou em 2026-12-13 por `fit-glint-experimental.cjs --hero-share 150`, sobre o
   * sexto congelamento e com o resto da v5.3 travado (bloco
   * `.gabarito/glint-candidate-2026-12-13-v5.3-bex.json`); a regra para ela ficar, escrita antes, esta
   * em docs/PROPOSTA-REGUA-GLINT.md ("Bex & Bogg na fatia por posicao"), e ela passou em 2026-12-14.
   */
  heroPositionShare: {
    1: [0.938, 0.024, 0.021, 0.006, 0.011], 2: [0.009, 0.025, 0.933, 0.02, 0.013], 3: [0.008, 0.074, 0.008, 0.306, 0.603], 4: [0.683, 0.143, 0.124, 0.019, 0.031],
    5: [0.005, 0.022, 0.009, 0.206, 0.759], 6: [0.898, 0.06, 0.011, 0.019, 0.011], 7: [0.007, 0.432, 0.278, 0.231, 0.051], 8: [0.967, 0.016, 0.012, 0.002, 0.003],
    9: [0.009, 0.035, 0.022, 0.612, 0.322], 10: [0.822, 0.139, 0.003, 0.018, 0.018], 11: [0.131, 0.819, 0.017, 0.01, 0.022], 12: [0.956, 0.011, 0.023, 0.004, 0.006],
    13: [0, 0.944, 0.014, 0.028, 0.014], 14: [0.015, 0.094, 0.222, 0.404, 0.265], 15: [0.12, 0.227, 0.571, 0.056, 0.026], 16: [0, 0.331, 0.621, 0.039, 0.01],
    17: [0.022, 0.949, 0.009, 0.013, 0.006], 18: [0.94, 0.011, 0.045, 0.003, 0], 19: [0.266, 0.301, 0.183, 0.205, 0.044], 20: [0.165, 0.066, 0.12, 0.305, 0.345],
    21: [0.126, 0.216, 0.14, 0.384, 0.135], 22: [0.006, 0.291, 0.019, 0.486, 0.197], 23: [0.022, 0.335, 0.586, 0.057, 0], 25: [0.026, 0.741, 0.013, 0.15, 0.069],
    26: [0.003, 0.097, 0.003, 0.342, 0.556], 27: [0.002, 0.008, 0.013, 0.278, 0.699], 28: [0.013, 0.125, 0.813, 0.046, 0.004], 29: [0.01, 0.023, 0.918, 0.044, 0.005],
    30: [0.001, 0.01, 0.006, 0.267, 0.715], 31: [0.003, 0.005, 0.006, 0.253, 0.733], 32: [0.395, 0.341, 0.138, 0.087, 0.039], 33: [0.005, 0.066, 0.566, 0.247, 0.116],
    34: [0.012, 0.936, 0.02, 0.024, 0.008], 35: [0.119, 0.621, 0.049, 0.155, 0.055], 36: [0.103, 0.494, 0.372, 0.022, 0.01], 37: [0.007, 0.007, 0.015, 0.276, 0.694],
    38: [0.009, 0.086, 0.893, 0.006, 0.006], 39: [0.01, 0.829, 0.027, 0.097, 0.037], 40: [0.017, 0.021, 0.073, 0.409, 0.48], 41: [0.889, 0.017, 0.06, 0.017, 0.017],
    42: [0.332, 0.019, 0.627, 0.017, 0.005], 43: [0.074, 0.424, 0.346, 0.083, 0.072], 44: [0.934, 0.027, 0.024, 0.008, 0.007], 45: [0.002, 0.198, 0.025, 0.398, 0.378],
    46: [0.681, 0.303, 0, 0.011, 0.005], 47: [0.047, 0.514, 0.29, 0.106, 0.043], 48: [0.963, 0.025, 0.003, 0.004, 0.006], 49: [0.117, 0.3, 0.57, 0.01, 0.002],
    50: [0, 0.029, 0.01, 0.186, 0.775], 51: [0.013, 0.039, 0.116, 0.484, 0.348], 52: [0.114, 0.742, 0.066, 0.057, 0.022], 53: [0.282, 0.267, 0.067, 0.272, 0.111],
    54: [0.936, 0.003, 0.051, 0.006, 0.004], 55: [0.004, 0.04, 0.888, 0.04, 0.028], 56: [0.604, 0.297, 0.042, 0.047, 0.01], 57: [0.024, 0.048, 0.387, 0.194, 0.347],
    58: [0, 0.089, 0.12, 0.272, 0.519], 59: [0.049, 0.642, 0.24, 0.049, 0.02], 60: [0.009, 0.022, 0.948, 0.019, 0.002], 61: [0.115, 0.683, 0.181, 0.022, 0],
    62: [0.006, 0.011, 0.017, 0.818, 0.148], 63: [0.308, 0.095, 0.075, 0.379, 0.142], 64: [0.006, 0.039, 0.018, 0.389, 0.548], 65: [0.004, 0.448, 0.222, 0.194, 0.133],
    66: [0.006, 0.056, 0.006, 0.173, 0.759], 67: [0.938, 0.016, 0.019, 0.003, 0.025], 68: [0, 0.059, 0.007, 0.298, 0.636], 69: [0.007, 0.022, 0.905, 0.036, 0.029],
    70: [0.86, 0.055, 0.063, 0, 0.022], 71: [0.003, 0.03, 0.112, 0.701, 0.154], 72: [0.482, 0.04, 0.031, 0.237, 0.21], 73: [0.461, 0.261, 0.096, 0.139, 0.043],
    74: [0.002, 0.752, 0.005, 0.173, 0.068], 75: [0.012, 0.092, 0.017, 0.431, 0.448], 76: [0.066, 0.886, 0.032, 0.012, 0.004], 77: [0.061, 0.158, 0.772, 0.009, 0],
    78: [0.012, 0.078, 0.808, 0.084, 0.018], 79: [0, 0.023, 0.028, 0.373, 0.576], 80: [0.443, 0.41, 0.082, 0.033, 0.033], 81: [0.276, 0.105, 0.56, 0.039, 0.02],
    82: [0.162, 0.748, 0.062, 0.01, 0.019], 83: [0, 0.01, 0.02, 0.382, 0.588], 84: [0.004, 0.066, 0.199, 0.328, 0.403], 85: [0.017, 0.029, 0.272, 0.294, 0.387],
    86: [0.001, 0.136, 0.021, 0.581, 0.262], 87: [0, 0.013, 0.004, 0.242, 0.74], 88: [0.002, 0.12, 0.036, 0.668, 0.173], 89: [0.92, 0.057, 0.011, 0, 0.011],
    90: [0.015, 0.619, 0.03, 0.239, 0.096], 91: [0.032, 0.199, 0.053, 0.199, 0.518], 92: [0.006, 0.313, 0.559, 0.073, 0.05], 93: [0.688, 0.178, 0.071, 0.031, 0.032],
    94: [0.832, 0.09, 0.052, 0.019, 0.006], 95: [0.823, 0.069, 0.092, 0, 0.015], 96: [0.007, 0.027, 0.947, 0.02, 0], 97: [0.012, 0.245, 0.472, 0.154, 0.117],
    98: [0.004, 0.127, 0.833, 0.018, 0.018], 99: [0.032, 0.049, 0.88, 0.025, 0.014], 100: [0, 0.071, 0.098, 0.361, 0.47], 101: [0.004, 0.12, 0, 0.575, 0.301],
    102: [0.148, 0.025, 0.252, 0.164, 0.412], 103: [0.117, 0.041, 0.556, 0.146, 0.14], 104: [0.018, 0.031, 0.93, 0.021, 0], 105: [0.001, 0.048, 0.019, 0.534, 0.397],
    106: [0.014, 0.956, 0.007, 0.01, 0.014], 107: [0.004, 0.407, 0.131, 0.364, 0.093], 108: [0.016, 0.032, 0.872, 0.056, 0.024], 109: [0.972, 0.003, 0.003, 0.01, 0.01],
    110: [0.007, 0.203, 0.238, 0.324, 0.228], 111: [0, 0.04, 0.007, 0.193, 0.76], 112: [0.003, 0.021, 0.047, 0.244, 0.686], 113: [0.051, 0.801, 0.01, 0.096, 0.042],
    114: [0.495, 0.387, 0.031, 0.063, 0.024], 119: [0.015, 0.018, 0.01, 0.497, 0.46], 120: [0.008, 0.687, 0.293, 0.008, 0.004], 121: [0, 0.028, 0.002, 0.439, 0.531],
    123: [0, 0.011, 0.014, 0.58, 0.395], 126: [0.022, 0.863, 0.089, 0.022, 0.005], 128: [0.01, 0.264, 0.073, 0.397, 0.256], 129: [0.009, 0.038, 0.916, 0.029, 0.009],
    131: [0, 0.008, 0.008, 0.404, 0.581], 135: [0.007, 0.072, 0.867, 0.035, 0.02], 136: [0.044, 0.456, 0.195, 0.188, 0.118], 137: [0.003, 0.284, 0.677, 0.03, 0.006],
    138: [0.593, 0.119, 0.034, 0.186, 0.068], 145: [0.569, 0.391, 0.036, 0.005, 0], 150: [0.017, 0.21, 0.115, 0.356, 0.302],
    155: [0, 0.068, 0.49, 0.265, 0.177],
  },
} as const;

/**
 * Mediana do Glint, o "centro" que o tooltip cita. Desde a v5 (e na v5.1) a escala de tela é ancorada nela
 * (mediana -> 50); no modelo ajustado ao IMP era 45.
 */
export const GLINT_MEDIAN = 50;

/**
 * Limiares na escala do Glint, por TAXA DE DISPARO (o reajuste escolhe o valor que dispara na
 * taxa-alvo nas linhas de treino; ao lado, a taxa medida). Nunca somar ou converter de outra
 * escala.
 */
export const GLINT_THRESHOLDS = {
  /**
   * 3,5% (alvo do script 2,5%, que da 81) — a estrela. 80 por DECISAO DO DONO (2026-11-29, junto
   * com a v5.3); 81 dispararia em 2,8%. Na 7.42a: 3,6% no detalhe, 3,5% na lista.
   */
  extremeHigh: 80,
  /** 5,2% (alvo 5%). */
  elite: 78,
  /** 8,4% (alvo 8%) — o criterio de atropelo da lista. */
  stomp: 75,
  /**
   * 12,3% (alvo 12%) — o badge "muito alto"; mesmo corte do `strong`. Com o `veryLow`, deixa o
   * raio do meio com ~75% das notas. Na 7.42a: 12,6% no detalhe, 12,3% na lista.
   */
  veryHigh: 72,
  /** 12,3% (alvo 12%). */
  strong: 72,
  /** 23,3% (alvo 22%). */
  good: 65,
  /** 35,8% (alvo 35%) — o piso de "impacto alto" da lista. */
  impact: 58,
  /** 50,9% ficam acima ou igual (alvo 50%): a mediana. */
  neutral: 50,
  /** 40,9% ficam abaixo ou igual (alvo 40%). Era 45 na v5.1. */
  poor: 44,
  /** 20,7% (alvo 20%). Era 34 na v5.1. */
  weak: 31,
  /**
   * 12,5% (alvo 12%) — o badge "muito baixo", espelho do `veryHigh`. Na 7.42a: 12,5% no
   * detalhe, 12,9% na lista. Era 28 na v5.1.
   */
  veryLow: 25,
  /** 3,1% (alvo 2,5%) — a caveira. Na 7.42a: 3,0% no detalhe, 3,2% na lista. Era 15 na v5.1. */
  extremeLow: 16,
} as const;

/**
 * O que `computeGlint` le de um modelo. Tudo alem de `weights` é opcional: a v5 tinha `duration`
 * e `heroCoreShare`, a v5.1 (no ar) tem `duration`, `positionOffset`, `heroPositionShare` e
 * `anyOffset`, e o antigo ajustado ao IMP so os pesos — o percentil é por heroi
 * em qualquer duracao, partida longa infla taxa por minuto, e o termo de duracao (pontos por
 * minuto, minuto com teto opcional) tira esse vies (criterio R3). Fica fora de `weights` de
 * proposito: nao é composicao da nota, é normalizacao.
 */
export interface GlintModelShape {
  weights: Record<GlintRole | 'any', readonly number[]>;
  duration?: { core: number; support: number; any: number; capMinutes?: number | null };
  /**
   * Fatia de core de cada heroi (`hero_id` -> 0..1), medida nas partidas de treino. Sem posicao
   * (lista de partidas, partida nao parseada), a nota vira o detalhe ESPERADO para o heroi:
   * p x nota de core + (1 - p) x nota de suporte. Heroi fora da tabela usa os pesos sem papel.
   */
  heroCoreShare?: Readonly<Record<number, number>>;
  /**
   * Pontos somados a nota do detalhe por posicao (1 a 5). O alvo ja desconta a media da posicao,
   * entao a nota deve ter a mesma media em toda posicao; sem isto a v5 dava +2 ao meio e -3 a
   * offlane. So pesa quando quem chama informa a posicao.
   */
  positionOffset?: Readonly<Record<number, number>>;
  /**
   * Fatia de cada posicao (1 a 5, nessa ordem) por heroi. Sem posicao, a nota vira o detalhe
   * ESPERADO pelas cinco posicoes. Tem precedencia sobre `heroCoreShare`.
   */
  heroPositionShare?: Readonly<Record<number, readonly number[]>>;
  /** Pontos somados aos pesos sem papel (heroi sem fatia), para essa perna centrar em 50. */
  anyOffset?: number;
  /**
   * v5.2 (candidato, 2026-11-29): transformacao monotona por posicao sobre a nota antes do corte
   * (soma do papel + deslocamento). Duas retas que se encontram em `center` (a mediana da
   * posicao, levada a 50): `below` multiplica a distancia abaixo dela, `above` a de cima. Iguala
   * as caudas entre posicoes. Ausente, a nota é a mesma de antes. Sai de
   * `scripts/fit-glint-experimental.cjs --scale`.
   */
  positionScale?: Readonly<Record<number, { center: number; below: number; above: number }>>;
  /**
   * v5.3 (candidato, 2026-11-29): P(rota | posicao), com a rota no codigo da OpenDota
   * (`lane_role`: 1 safe, 2 mid, 3 off, 4 selva). Sem posicao mas com a rota (lista de partidas,
   * partida parseada), a fatia de posicoes do heroi é atualizada por ela antes da media: acerta a
   * posicao exata em ~92% das linhas, contra ~67% da fatia sozinha. Nunca pelas estatisticas da
   * propria partida: um core que foi mal parece suporte e seria medido com os pesos de suporte.
   */
  laneGivenPosition?: Readonly<Record<number, Readonly<Record<number, number>>>>;
}

/**
 * De onde a nota tirou a posicao do jogador. `POSITION`: a posicao da partida analisada — a
 * nota fina. `LANE`: sem posicao, mas com a lane da partida parseada afinando a fatia do heroi
 * (lista de partidas; passou na regua, lista x detalhe r 0,990 em 2026-11-30). `HERO`: sem
 * posicao nem lane, so a fatia do heroi (ou os pesos sem papel) — partida nao analisada. É o
 * caminho que a regua mostrou desigual por posicao (pos 2 e pos 4, `glint-norota`), e a tela o
 * marca como estimativa (`isGlintEstimate`), a pedido do dono (2026-12-01).
 */
export type { GlintBasis };

/** So a base `HERO` sai marcada como estimativa: a `LANE` passou na regua. */
export function isGlintEstimate(basis: GlintBasis | null | undefined): boolean {
  return basis === 'HERO';
}

/**
 * A nota, de 0 a 100, ou `null` se faltar QUALQUER um dos oito percentis — nota com metrica
 * faltando seria outro modelo com o mesmo nome. `role` nulo usa os pesos sem papel (ou, se o
 * modelo tiver `heroCoreShare` e o heroi estiver nela, a mistura core/suporte pela fatia).
 * `durationSeconds` so pesa se o modelo tiver termo de duracao; ai, sem duracao valida, `null`
 * pelo mesmo motivo. `model` existe para o script de medida e os testes medirem um candidato
 * com ESTA funcao, em vez de uma copia da formula.
 */
export function computeGlint(
  pct: Partial<Record<GlintMetric, number | null | undefined>> | null | undefined,
  role: GlintRole | null,
  durationSeconds?: number | null,
  model: GlintModelShape = GLINT_MODEL,
  heroId?: number | null,
  position?: number | null,
  /** `lane_role` da OpenDota (1 a 4), so no caminho sem posicao; ver `laneGivenPosition`. */
  laneRole?: number | null,
): number | null {
  return computeGlintDetailed(pct, role, durationSeconds, model, heroId, position, laneRole).value;
}

/**
 * `computeGlint` com a base da nota ao lado (`GlintBasis`). A base sai do MESMO caminho que
 * calculou o numero, para a marca de estimativa nunca divergir da conta.
 */
export function computeGlintDetailed(
  pct: Partial<Record<GlintMetric, number | null | undefined>> | null | undefined,
  role: GlintRole | null,
  durationSeconds?: number | null,
  model: GlintModelShape = GLINT_MODEL,
  heroId?: number | null,
  position?: number | null,
  laneRole?: number | null,
): { value: number | null; basis: GlintBasis } {
  const knownPos = typeof position === 'number' && position >= 1 && position <= 5;
  let basis: GlintBasis = role && knownPos ? 'POSITION' : 'HERO';
  const none = () => ({ value: null, basis });
  if (!pct) return none();
  for (const m of GLINT_METRICS) {
    const v = pct[m];
    if (typeof v !== 'number' || !Number.isFinite(v)) return none();
  }
  let minutes = 0;
  if (model.duration) {
    if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return none();
    const cap = model.duration.capMinutes;
    minutes = cap ? Math.min(cap, durationSeconds / 60) : durationSeconds / 60;
  }
  /** Soma antes do corte em 0..100, para um conjunto de pesos. */
  const raw = (set: GlintRole | 'any'): number => {
    const w = model.weights[set];
    let sum = w[0];
    for (let i = 0; i < GLINT_METRICS.length; i++) sum += (pct[GLINT_METRICS[i]] as number) * w[i + 1];
    return model.duration ? sum + minutes * model.duration[set] : sum;
  };
  const offset = (pos: number): number => model.positionOffset?.[pos] ?? 0;
  /** A escala por posicao da v5.2; sem ela (ou sem posicao), a nota passa intacta. */
  const scaled = (pos: number | null, v: number): number => {
    const s = pos ? model.positionScale?.[pos] : undefined;
    if (!s) return v;
    return 50 + (v - s.center) * (v < s.center ? s.below : s.above);
  };
  let sum: number;
  if (role) {
    const pos = typeof position === 'number' && position >= 1 && position <= 5 ? position : null;
    sum = scaled(pos, raw(role) + (pos ? offset(pos) : 0));
  } else {
    let dist: readonly number[] | undefined = heroId != null ? model.heroPositionShare?.[heroId] : undefined;
    const lanes = model.laneGivenPosition;
    if (dist && lanes && typeof laneRole === 'number' && laneRole >= 1 && laneRole <= 4) {
      const w = dist.map((d, i) => (d ?? 0) * (lanes[i + 1]?.[laneRole] ?? 0));
      const total = w.reduce((a, b) => a + b, 0);
      if (total > 0) {
        dist = w.map((v) => v / total);
        basis = 'LANE';
      }
    }
    const share = heroId != null ? model.heroCoreShare?.[heroId] : undefined;
    if (dist) {
      // O detalhe esperado pelas cinco posicoes: o papel e o deslocamento de cada uma.
      sum = 0;
      for (let i = 0; i < 5; i++) sum += (dist[i] ?? 0) * scaled(i + 1, raw(i < 3 ? 'core' : 'support') + offset(i + 1));
    } else if (share !== undefined) {
      sum = share * raw('core') + (1 - share) * raw('support');
    } else {
      sum = raw('any') + (model.anyOffset ?? 0);
    }
  }
  return { value: Math.round(Math.max(0, Math.min(100, sum))), basis };
}

/** Posicao 1 a 3 = core, 4 e 5 = suporte. Sem posicao conhecida, `null` (fatia do heroi ou pesos sem papel). */
export function glintRoleOf(position: string | null | undefined): GlintRole | null {
  if (position === 'POSITION_1' || position === 'POSITION_2' || position === 'POSITION_3') return 'core';
  if (position === 'POSITION_4' || position === 'POSITION_5') return 'support';
  return null;
}

/** `POSITION_1`..`POSITION_5` -> 1..5, para o deslocamento por posicao; o resto, `null`. */
export function glintPositionOf(position: string | null | undefined): number | null {
  const m = /^POSITION_([1-5])$/.exec(position ?? '');
  return m ? Number(m[1]) : null;
}

/** `players[].benchmarks` da partida -> os oito percentis. Chave ausente fica `undefined`. */
export function glintPercentilesFromMatch(benchmarks: any): Partial<Record<GlintMetric, number>> {
  const out: Partial<Record<GlintMetric, number>> = {};
  for (const m of GLINT_METRICS) {
    const v = benchmarks?.[m]?.pct;
    if (typeof v === 'number') out[m] = v;
  }
  return out;
}

/** Uma linha da tabela publica `GET /benchmarks?hero_id=`: percentil (0..1) -> valor. */
export interface BenchmarkPoint {
  percentile: number;
  value: number;
}
export type HeroBenchmarkTable = Partial<Record<GlintMetric, BenchmarkPoint[]>>;

/** Pontos de tabela que servem para interpolar: dois ou mais, todos com percentil e valor numericos. */
function usablePoints(points: unknown): points is BenchmarkPoint[] {
  return (
    Array.isArray(points) &&
    points.length >= 2 &&
    points.every((p) => p && Number.isFinite(p.percentile) && Number.isFinite(p.value))
  );
}

/**
 * A tabela do heroi serve para o Glint: as oito metricas do modelo com pontos numericos.
 *
 * HEROI SEM DADO NAO VEM COMO ERRO. Para um heroi que a OpenDota ainda nao agregou (id
 * inexistente, ou recem-lancado, como Bex & Bogg em 2026-12-09), `/benchmarks` responde 200 com
 * a forma inteira e todo `value` null (fixture `opendota-benchmarks-no-data.json`). Antes desta
 * guarda, `null` passava pelas comparacoes como 0, todo percentil saia 0,995 e a lista mostrava
 * Glint 71 sem dado nenhum por tras — e a tabela ficava 7 dias no cache.
 */
export function isUsableBenchmarkTable(table: unknown): table is HeroBenchmarkTable {
  if (!table || typeof table !== 'object') return false;
  return GLINT_METRICS.every((m) => usablePoints((table as Record<string, unknown>)[m]));
}

/**
 * Percentil de um valor cru, por interpolacao linear na tabela publica do heroi. É como a
 * lista de partidas chega aos mesmos percentis que o detalhe recebe prontos: medido em 585
 * linhas de cinco herois, a diferenca mediana para o `pct` da partida é de 0,002 a 0,003
 * nas oito metricas do modelo.
 *
 * Abaixo do primeiro ponto (percentil 0,1) interpola ate zero; acima do ultimo (0,99) fica
 * em 0,995. `null` se a tabela nao serve (menos de dois pontos, ou algum ponto sem numero).
 */
export function percentileFromTable(table: BenchmarkPoint[] | undefined, value: number): number | null {
  // Ponto sem numero (heroi que a OpenDota ainda nao agregou) nao interpola: sem percentil, sem nota.
  if (!usablePoints(table) || typeof value !== 'number' || !Number.isFinite(value)) return null;
  const first = table[0];
  if (value <= first.value) return first.value > 0 ? first.percentile * Math.max(0, value / first.value) : first.percentile;
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1];
    const b = table[i];
    if (value <= b.value) {
      const span = b.value - a.value;
      return a.percentile + (b.percentile - a.percentile) * (span > 0 ? (value - a.value) / span : 1);
    }
  }
  return 0.995;
}

/** Totais da partida de um jogador, como vem em `/players/{id}/matches`. */
export interface GlintRawStats {
  durationSeconds: number;
  goldPerMinute: number;
  experiencePerMinute: number;
  kills: number;
  deaths: number;
  assists: number;
  lastHits: number;
  denies: number;
  heroDamage: number;
}

/**
 * Os oito percentis a partir dos totais crus e da tabela do heroi.
 *
 * MORTES SAO INVERTIDAS. Na tabela o percentil cresce com mortes por minuto; o `pct` que
 * vem na partida ja é "menos morte = melhor" (medido: correlacao de -0,92 entre mortes por
 * minuto cruas e o `pct`, e erro mediano de 0,002 so depois de inverter). Os pesos foram
 * ajustados sobre o `pct` da partida, entao aqui a tabela entra como 1 - percentil.
 */
export function glintPercentilesFromRaw(
  raw: GlintRawStats,
  table: HeroBenchmarkTable | null | undefined,
): Partial<Record<GlintMetric, number>> {
  const out: Partial<Record<GlintMetric, number>> = {};
  const minutes = raw.durationSeconds / 60;
  if (!table || !(minutes > 0)) return out;
  const values: Record<GlintMetric, number> = {
    gold_per_min: raw.goldPerMinute,
    xp_per_min: raw.experiencePerMinute,
    kills_per_min: raw.kills / minutes,
    deaths_per_min: raw.deaths / minutes,
    assists_per_min: raw.assists / minutes,
    last_hits_per_min: raw.lastHits / minutes,
    denies_per_min: raw.denies / minutes,
    hero_damage_per_min: raw.heroDamage / minutes,
  };
  for (const m of GLINT_METRICS) {
    const p = percentileFromTable(table[m], values[m]);
    if (p === null) continue;
    out[m] = m === 'deaths_per_min' ? 1 - p : p;
  }
  return out;
}

// --- apresentacao ---------------------------------------------------------------------

/**
 * Cinco faixas no badge, simetricas por taxa de disparo (pedido do dono, 2026-11-29): ZAP no
 * meio com 75% das notas; STAR/SKULL nos extremos, 2% a 3% de cada lado; VERY_HIGH/VERY_LOW no
 * que sobra, ~10% de cada lado.
 */
export type GlintIconKind = 'STAR' | 'VERY_HIGH' | 'ZAP' | 'VERY_LOW' | 'SKULL';

export function getGlintIconKind(glint: number): GlintIconKind {
  if (glint >= GLINT_THRESHOLDS.extremeHigh) return 'STAR';
  if (glint <= GLINT_THRESHOLDS.extremeLow) return 'SKULL';
  if (glint >= GLINT_THRESHOLDS.veryHigh) return 'VERY_HIGH';
  if (glint <= GLINT_THRESHOLDS.veryLow) return 'VERY_LOW';
  return 'ZAP';
}

/** "72". Sem sinal: a escala é 0 a 100, nao um delta. */
/**
 * O numero da nota. Com a base `HERO` (partida nao analisada) sai com "~" na frente: a marca de
 * estimativa vai junto do numero em todo lugar que mostra a nota de UMA partida. Medias nao
 * passam base e saem sem marca.
 */
export function formatGlint(glint: number, basis?: GlintBasis | null): string {
  return `${isGlintEstimate(basis) ? '~' : ''}${Math.round(glint)}`;
}

export function getGlintColor(glint: number): string {
  // Mesma paleta do badge: platinado no topo, magenta so no fundo, verde forte acima de verde claro.
  if (glint >= GLINT_THRESHOLDS.extremeHigh) return 'text-slate-100 font-black';
  if (glint <= GLINT_THRESHOLDS.extremeLow) return 'text-fuchsia-400 font-black';
  if (glint >= GLINT_THRESHOLDS.strong) return 'text-emerald-500 font-bold';
  if (glint >= GLINT_THRESHOLDS.neutral) return 'text-emerald-300';
  if (glint > GLINT_THRESHOLDS.weak) return 'text-amber-400';
  return 'text-rose-400 font-bold';
}

export function getGlintBadgeStyle(glint: number): { bg: string; text: string; border: string } {
  // Topo PLATINADO (prata clara com brilho frio) e fundo magenta, pedido do dono em 2026-11-29:
  // com magenta nas duas pontas, a estrela e a caveira ficavam quase da mesma cor. O platinado
  // tinha entrado antes no "muito alto" (2.0.9) e subiu para o topo; dourado segue descartado
  // porque a faixa logo abaixo do meio ja é ambar.
  if (glint >= GLINT_THRESHOLDS.extremeHigh) {
    return { bg: 'bg-gradient-to-br from-slate-100/30 via-slate-300/15 to-sky-200/20', text: 'text-white', border: 'border-slate-200/70' };
  }
  if (glint <= GLINT_THRESHOLDS.extremeLow) {
    return { bg: 'bg-fuchsia-900/40', text: 'text-fuchsia-300', border: 'border-fuchsia-500/50' };
  }
  // "Muito alto" é o verde ESCURO e forte; "alto" (do centro ate o muito alto), um verde mais
  // claro e mais apagado. O texto do muito alto fica em emerald-200, nao quase branco: foi o texto
  // quase branco que o deixava parecido com o "muito baixo" na primeira versao.
  if (glint >= GLINT_THRESHOLDS.veryHigh) return { bg: 'bg-emerald-700/45', text: 'text-emerald-200', border: 'border-emerald-500/60' };
  if (glint <= GLINT_THRESHOLDS.veryLow) return { bg: 'bg-rose-500/25', text: 'text-rose-100', border: 'border-rose-400/60' };
  // O degrau do `strong` (72) saiu do badge: é o mesmo corte do "muito alto". Continua no
  // `getGlintColor`.
  if (glint >= GLINT_THRESHOLDS.neutral) return { bg: 'bg-emerald-400/10', text: 'text-emerald-300', border: 'border-emerald-400/30' };
  if (glint > GLINT_THRESHOLDS.weak) return { bg: 'bg-amber-500/10', text: 'text-amber-400', border: 'border-amber-500/20' };
  return { bg: 'bg-rose-500/15', text: 'text-rose-300', border: 'border-rose-500/30' };
}
