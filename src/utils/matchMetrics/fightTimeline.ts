import type { MatchDetails, MatchObjective } from '../../types/dota';
import type { FightPlayerLine, FightSummary } from './fights';

/**
 * GEOMETRIA DO INFOGRAFICO DA ABA LUTAS — onde cada luta e cada objetivo cai na linha do tempo
 * da partida, e as escalas das barras. So posicao e escala: nenhum rotulo de "venceu".
 *
 * EIXO. Vai de 0:00 ao maior entre a duracao da partida, o fim da ultima luta e o ultimo
 * objetivo — na fixture de referencia o ancient cai em 2383 s numa partida de 2382 s, e sem
 * isso a bandeira dele sairia para fora do eixo. Tempo negativo (luta antes do 0:00) encosta
 * no zero.
 *
 * MARCADOR x TRECHO. Uma luta dura ~40 s numa partida de 40 min: o trecho real dela tem 2% do
 * eixo, e duas lutas se sobrepoem de verdade (1110–1154 e 1149–1191 na referencia). O trecho
 * (`spanStart`/`spanEnd`) sai exato; o MARCADOR, que é o botao clicavel com as mortes em cima,
 * tem largura minima `gap` e é empurrado para a direita quando encostaria no anterior. O
 * deslocamento é so de desenho — o horario escrito no marcador e no cartao é o da luta.
 *
 * ESCALAS. Zero no maximo (partida sem ouro trocado, luta sem dano) devolve barra vazia, nunca
 * divisao por zero.
 */

export interface FightTimelineMark {
  index: number;
  /** Inicio e fim reais da luta, em fracao do eixo (0..1). */
  spanStart: number;
  spanEnd: number;
  /** Centro do marcador, em fracao do eixo. Pode estar deslocado do centro real da luta. */
  marker: number;
}

export interface FightTimelineObjective {
  /** Posicao no eixo (0..1). */
  at: number;
  objective: MatchObjective;
}

export interface FightTimelineTick {
  seconds: number;
  at: number;
}

export interface FightTimeline {
  domainSeconds: number;
  /** Largura de cada marcador, em fracao do eixo. */
  gap: number;
  marks: FightTimelineMark[];
  objectives: FightTimelineObjective[];
  ticks: FightTimelineTick[];
  /** Maior numero de mortes de UM lado numa luta: a altura da pilha mais alta. */
  maxSideDeaths: number;
  /** Maior |ouro| de UM lado numa luta: a escala das barras de ouro dos cartoes. */
  maxSideGold: number;
}

/** Largura padrao do marcador: 1,8% do eixo (~14 px num eixo de 800 px). */
export const FIGHT_MARKER_GAP = 0.018;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Passo das marcas de minuto: 5 min ate 30 min de partida, 10 ate 60, 15 depois. */
export function tickStepSeconds(domainSeconds: number): number {
  if (domainSeconds <= 30 * 60) return 5 * 60;
  if (domainSeconds <= 60 * 60) return 10 * 60;
  return 15 * 60;
}

export function buildFightTimeline(
  match: Pick<MatchDetails, 'durationSeconds' | 'objectives' | 'availability'>,
  fights: FightSummary[],
  minGap: number = FIGHT_MARKER_GAP,
): FightTimeline {
  const objectives = match.availability.objectives && match.objectives ? match.objectives : [];
  const domainSeconds = Math.max(
    1,
    match.durationSeconds || 0,
    ...fights.map((f) => f.end),
    ...objectives.map((o) => o.time),
  );
  const at = (s: number) => clamp(s / domainSeconds, 0, 1);

  // Com muitas lutas a largura cede, para todas caberem no eixo sem se cobrir.
  const gap = fights.length > 0 ? Math.min(minGap, 1 / fights.length) : minGap;
  const lo = gap / 2;
  const hi = 1 - gap / 2;
  const ordered = [...fights].sort((a, b) => a.start - b.start);
  const markers: number[] = [];
  ordered.forEach((f, i) => {
    const center = clamp(at((f.start + f.end) / 2), lo, hi);
    markers.push(i === 0 ? center : Math.max(center, markers[i - 1] + gap));
  });
  // Volta da direita: o empurrao pode ter passado do fim do eixo.
  for (let i = markers.length - 1; i >= 0; i--) {
    const ceiling = i === markers.length - 1 ? hi : markers[i + 1] - gap;
    markers[i] = Math.min(markers[i], ceiling);
  }

  const step = tickStepSeconds(domainSeconds);
  const ticks: FightTimelineTick[] = [];
  for (let s = 0; s <= domainSeconds; s += step) ticks.push({ seconds: s, at: at(s) });

  let maxSideDeaths = 0;
  let maxSideGold = 0;
  for (const f of fights) {
    maxSideDeaths = Math.max(maxSideDeaths, f.radiant.deaths, f.dire.deaths);
    maxSideGold = Math.max(maxSideGold, Math.abs(f.radiant.goldDelta), Math.abs(f.dire.goldDelta));
  }

  return {
    domainSeconds,
    gap,
    marks: ordered.map((f, i) => ({
      index: f.index,
      spanStart: at(Math.max(0, f.start)),
      spanEnd: at(Math.max(0, f.end)),
      marker: markers[i],
    })),
    objectives: objectives.map((objective) => ({ at: at(Math.max(0, objective.time)), objective })),
    ticks,
    maxSideDeaths,
    maxSideGold,
  };
}

/** Comprimento de barra em % (0..100) de `value` sobre `max`; sinal ignorado, max 0 => 0. */
export function barPercent(value: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(value)) return 0;
  return clamp((Math.abs(value) / max) * 100, 0, 100);
}

/**
 * Os jogadores de cada lado, do maior dano para o menor (empate pelo slot, para a ordem nao
 * pular entre renders). Ordenar nao é premiar: nenhum deles ganha selo de "mais dano".
 */
export function fightPlayersBySide(fight: Pick<FightSummary, 'players'>): {
  radiant: FightPlayerLine[];
  dire: FightPlayerLine[];
  maxDamage: number;
} {
  const byDamage = (a: FightPlayerLine, b: FightPlayerLine) => b.damage - a.damage || a.playerSlot - b.playerSlot;
  return {
    radiant: fight.players.filter((p) => p.isRadiant).sort(byDamage),
    dire: fight.players.filter((p) => !p.isRadiant).sort(byDamage),
    maxDamage: fight.players.reduce((m, p) => Math.max(m, p.damage), 0),
  };
}
