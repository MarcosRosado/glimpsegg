/**
 * CHANCE DE VITORIA minuto a minuto, para a curva da aba de partida.
 *
 * O QUE É: P(Radiant vence | vantagem de ouro, vantagem de xp, minuto), uma logistica com o peso
 * de cada vantagem variando com o minuto (polinomio de grau 2 em tau = minuto/30, teto em 60
 * min). Mesma forma do modelo de `scripts/lib/impact.cjs`, que é a regua do Glint; os PESOS daqui
 * sao outro ajuste (`scripts/fit-win-probability.cjs`, ajuste em 7.41+7.42, validacao na 7.42a) e
 * mexer neles nao mexe no Glint.
 *
 * SO DO MINUTO 10 EM DIANTE (decisao do dono, 2026-12-16): nos minutos 0–9 a curva ficou perto
 * demais de 50% na validacao e o aceite caiu; a serie é `null` antes do 10 e luta que comeca antes
 * disso nao é marcada.
 *
 * O QUE NAO VE (e a tela diz): draft, itens, torres, barracks, Roshan, buyback. Consequencias:
 *  - objetivo so move a curva pelo ouro e xp que rendeu;
 *  - o fim nao chega a 0 nem a 100: o empurrao ate o trono nao aparece em ouro nem xp. A tela
 *    nao destaca o valor final.
 *
 * ENTRADAS: os arrays crus `radiant_gold_adv`/`radiant_xp_adv`. Minuto sem numero nos DOIS
 * fica `null` — e todo minuto depois do primeiro buraco tambem. O grafico de vantagem preenche
 * buraco com 0; a chance nao pode, porque "xp empatado" seria dado inventado.
 *
 * LUTAS MARCADAS: a variacao da chance na janela de cada luta, de `floor(start/60)` a
 * `ceil(end/60)`, com a luta seguinte comecando onde a anterior parou (a mesma conta da
 * atribuicao do Glint). Entra so a que passa do piso, fixado por taxa de disparo (10% das lutas
 * do ajuste com janela a partir do minuto 10). A janela é de minutos inteiros e inclui o farm do minuto: "a chance mudou durante a
 * luta", nunca "a luta valeu X pontos".
 *
 * Peso e piso saem do script, nunca do olho; o script confere, partida a partida, que estas
 * funcoes reproduzem o ajuste medido.
 */

export type WinProbabilityForm = 'poly2' | 'poly3' | 'early';

export const WIN_PROBABILITY_MODEL = {
  fittedAt: '2026-12-16',
  trainPatches: ['7.41', '7.42'],
  trainMatches: 7617,
  trainSpan: { from: '2026-11-18', to: '2026-11-19' },
  /** Base de tempo do peso de cada vantagem (regra 6 do script). poly2 = [1, tau, tau^2]. */
  form: 'poly2' as WinProbabilityForm,
  /** [1, g*base..., x*base...]; g, x = vantagem da Radiant em milhares. */
  weights: [0.0614165, 0.318247, -0.250272, 0.0612412, 0.154868, -0.161226, 0.045225],
  /**
   * Primeiro minuto com chance na tela. DECISAO DO DONO (2026-12-16, "Curva a partir do min
   * 10"): nos minutos 0–9 da 7.42a a curva ficou perto demais de 50% (pior faixa 6,9 pontos, teto
   * 5) e o aceite caiu; do 10 em diante passou. Antes do 10 a serie é `null`.
   */
  showFromMinute: 10,
  /**
   * Os modos em que o modelo foi medido: todo o gabarito é ranqueada em All Pick. Turbo tem outro
   * ritmo de ouro e xp por minuto, e os pesos dependem do minuto; fora daqui a curva nao aparece
   * (`winProbabilityApplies`). Modo novo so entra medido.
   */
  measuredGameModes: [22],
  measuredLobbyTypes: [7],
  /** Variacao minima da chance (0..1) na janela de uma luta para ela ser marcada. */
  fightSwingFloor: 0.17,
  validation: {
    patch: '7.42a',
    matches: 18932,
    span: { from: '2026-11-25', to: '2026-12-14' },
    /** Medidas no dominio mostrado (minuto >= showFromMinute). */
    logLoss: 0.4865,
    constantLogLoss: 0.6931,
    worstCalibrationGap: 0.0165,
    worstMinuteBandGap: 0.0286,
    /** Com os minutos 0–9: a falha que levou a decisao do dono. */
    fullDomainWorstMinuteBandGap: 0.0693,
    /** Fracao das partidas da validacao em que o lado a frente na curva venceu, por minuto. */
    accuracyAt: { 10: 0.667, 20: 0.759, 30: 0.805 } as Record<10 | 20 | 30, number>,
    /** Partidas da validacao que chegaram a cada minuto: a base de `accuracyAt`. */
    accuracyMatchesAt: { 10: 18928, 20: 18780, 30: 15955 } as Record<10 | 20 | 30, number>,
    /** Fracao das lutas (janela a partir do minuto 10) que passa do piso. */
    fightSwingRate: 0.096,
  },
};

const TAU_CAP_MIN = 60;

function timeBasis(form: WinProbabilityForm, minute: number): number[] {
  const t = Math.min(minute, TAU_CAP_MIN) / 30;
  if (form === 'poly3') return [1, t, t * t, t * t * t];
  if (form === 'early') return [1, t, t * t, Math.exp(-minute / 5)];
  return [1, t, t * t];
}

function features(goldAdv: number, xpAdv: number, minute: number): number[] {
  const b = timeBasis(WIN_PROBABILITY_MODEL.form, minute);
  const g = goldAdv / 1000;
  const x = xpAdv / 1000;
  return [1, ...b.map((v) => g * v), ...b.map((v) => x * v)];
}

/** A partida é de um modo em que o modelo foi medido (modo e fila vindos da OpenDota). */
export function winProbabilityApplies(gameMode: unknown, lobbyType: unknown): boolean {
  return (
    typeof gameMode === 'number' &&
    typeof lobbyType === 'number' &&
    WIN_PROBABILITY_MODEL.measuredGameModes.includes(gameMode) &&
    WIN_PROBABILITY_MODEL.measuredLobbyTypes.includes(lobbyType)
  );
}

/**
 * A chance em porcentagem para a tela. O modelo nunca diz 0 nem 100 (o fim nao chega aos
 * extremos), e arredondar 99,6 para "100%" afirmaria o que ele nao afirma.
 */
export function formatWinChance(p: number): string {
  const pct = 100 * p;
  if (pct > 99) return '>99%';
  if (pct < 1) return '<1%';
  return `${Math.round(pct)}%`;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Chance da Radiant (0..1) em cada minuto, alinhada ao maior dos dois arrays (o comprimento do
 * `advantageTimeline`). `null` antes de `showFromMinute` e do primeiro minuto sem ouro ou sem xp
 * em diante (o buraco conta mesmo antes do minuto mostrado).
 */
export function radiantWinProbabilitySeries(goldAdv: unknown, xpAdv: unknown): (number | null)[] {
  const g: unknown[] = Array.isArray(goldAdv) ? goldAdv : [];
  const x: unknown[] = Array.isArray(xpAdv) ? xpAdv : [];
  const w = WIN_PROBABILITY_MODEL.weights;
  const out: (number | null)[] = [];
  let broken = false;
  for (let t = 0; t < Math.max(g.length, x.length); t++) {
    const gv = g[t];
    const xv = x[t];
    if (broken || !isNum(gv) || !isNum(xv)) {
      broken = true;
      out.push(null);
      continue;
    }
    if (t < WIN_PROBABILITY_MODEL.showFromMinute) {
      out.push(null);
      continue;
    }
    const f = features(gv, xv, t);
    let z = 0;
    for (let i = 0; i < f.length; i++) z += w[i] * f[i];
    out.push(1 / (1 + Math.exp(-z)));
  }
  return out;
}

/** Ha curva para desenhar: pelo menos dois minutos com chance (a partir do minuto 10). */
export function hasWinProbability(series: readonly (number | null)[]): boolean {
  return series.filter(isNum).length >= 2;
}

export interface WinProbabilitySwing {
  /** Inicio e fim da luta, em segundos de relogio de partida. */
  start: number;
  end: number;
  /** Janela de minutos em que a variacao foi medida. */
  fromMinute: number;
  toMinute: number;
  /** Variacao da chance da RADIANT na janela (-1..1). Positivo = a favor da Radiant. */
  delta: number;
}

/**
 * Lutas em que a chance mudou pelo menos `WIN_PROBABILITY_MODEL.fightSwingFloor`, em ordem de
 * tempo. Lista vazia é resultado valido: partida sem luta que mexeu na chance.
 */
export function winProbabilitySwings(
  series: readonly (number | null)[],
  fights: readonly { start: number; end: number }[] | null | undefined,
): WinProbabilitySwing[] {
  // So o trecho continuo a partir do minuto mostrado, igual ao ajuste: depois do primeiro buraco
  // nao ha chance. As janelas de TODAS as lutas sao calculadas (a seguinte comeca onde a anterior
  // parou), e so entra a que comeca no minuto mostrado ou depois.
  const from = WIN_PROBABILITY_MODEL.showFromMinute;
  let T = from;
  while (T < series.length && isNum(series[T])) T++;
  if (T - from < 2 || !fights?.length) return [];
  const P = series as number[];
  const floor = WIN_PROBABILITY_MODEL.fightSwingFloor;
  const ordered = [...fights].sort((a, b) => a.start - b.start);
  const out: WinProbabilitySwing[] = [];
  let lastEnd = -1;
  for (const f of ordered) {
    // Luta do pre-jogo (start negativo, caso real) comeca no minuto 0.
    const a = Math.max(Math.floor(f.start / 60), lastEnd, 0);
    const b = Math.min(Math.ceil(f.end / 60), T - 1);
    if (b <= a) continue;
    lastEnd = b;
    if (a < from) continue;
    const delta = P[b] - P[a];
    if (Math.abs(delta) >= floor) out.push({ start: f.start, end: f.end, fromMinute: a, toMinute: b, delta });
  }
  return out;
}
