import { describe, it, expect } from 'vitest';
import {
  WIN_PROBABILITY_MODEL,
  formatWinChance,
  hasWinProbability,
  winProbabilityApplies,
  radiantWinProbabilitySeries,
  winProbabilitySwings,
} from '../../src/utils/winProbability';
import { mapOpenDotaMatch } from '../../src/services/openDotaMatch';
import { referenceMatch, referenceRaw, unevenLaneMatch } from '../support/fixtureMatches';

const seriesOf = (m: { advantageTimeline: { radiantWinProbability?: number | null }[] }) =>
  m.advantageTimeline.map((p) => p.radiantWinProbability ?? null);
const FROM = WIN_PROBABILITY_MODEL.showFromMinute;

describe('chance de vitoria sobre as partidas reais', () => {
  it('nada antes do minuto 10; do 10 ao fim, uma chance entre 0 e 1 por minuto', () => {
    for (const m of [referenceMatch(), unevenLaneMatch()]) {
      const s = seriesOf(m);
      expect(s.length).toBe(m.advantageTimeline.length);
      expect(s.slice(0, FROM).every((v) => v === null)).toBe(true);
      expect(s.slice(FROM).every((v) => typeof v === 'number' && v > 0 && v < 1)).toBe(true);
      expect(m.availability.winProbability).toBe(true);
    }
  });

  it('a curva termina do lado de quem venceu, sem chegar a 0 nem a 100', () => {
    // Referencia: Dire venceu; rota desigual: Radiant venceu. O fim nao chega aos extremos porque
    // o empurrao ate o trono nao aparece em ouro nem xp — por isso a tela nao destaca o valor final.
    const ref = seriesOf(referenceMatch()) as number[];
    const une = seriesOf(unevenLaneMatch()) as number[];
    expect(ref[ref.length - 1]).toBeLessThan(0.05);
    expect(une[une.length - 1]).toBeGreaterThan(0.95);
    for (const v of [ref[ref.length - 1], une[une.length - 1]]) expect(v > 0 && v < 1).toBe(true);
  });

  it('a luta marcada na referencia: 13–15 min, a chance da Radiant subiu 21 pontos', () => {
    const m = referenceMatch();
    const swings = winProbabilitySwings(seriesOf(m), m.teamfights);
    expect(swings).toHaveLength(1);
    expect(swings[0]).toMatchObject({ start: 804, end: 843, fromMinute: 13, toMinute: 15 });
    expect(swings[0].delta).toBeCloseTo(0.213, 3);
  });

  it('rota desigual: a partida foi da Radiant desde cedo e nenhuma luta passa do piso', () => {
    const m = unevenLaneMatch();
    expect(winProbabilitySwings(seriesOf(m), m.teamfights)).toEqual([]);
  });

  it('sem serie de vantagem, sem chance (e a flag desliga)', () => {
    const raw = referenceRaw();
    delete raw.radiant_gold_adv;
    delete raw.radiant_xp_adv;
    const m = mapOpenDotaMatch(raw)!;
    expect(m.availability.winProbability).toBe(false);
    expect(m.advantageTimeline).toEqual([]);
  });

  it('buraco no xp NAO vira "xp empatado": a chance some dali em diante, o grafico de vantagem segue com 0', () => {
    const raw = referenceRaw();
    raw.radiant_xp_adv[15] = null;
    const m = mapOpenDotaMatch(raw)!;
    expect(m.advantageTimeline[15].experienceAdvantage).toBe(0);
    const s = seriesOf(m);
    expect(s.slice(FROM, 15).every((v) => typeof v === 'number')).toBe(true);
    expect(s.slice(15).every((v) => v === null)).toBe(true);
  });
});

describe('modo medido', () => {
  it('a curva so aparece em ranqueada All Pick, o unico modo do gabarito', () => {
    expect(winProbabilityApplies(22, 7)).toBe(true);
    expect(winProbabilityApplies(23, 7)).toBe(false); // Turbo: outro ritmo de ouro e xp por minuto
    expect(winProbabilityApplies(22, 0)).toBe(false); // casual: fora do que foi medido
    expect(winProbabilityApplies(undefined, 7)).toBe(false);
  });

  it('partida Turbo analisada abre sem a curva, e o grafico de vantagem segue igual', () => {
    const raw = referenceRaw();
    raw.game_mode = 23;
    const m = mapOpenDotaMatch(raw)!;
    expect(m.availability.winProbability).toBe(false);
    expect(m.availability.advantageTimeline).toBe(true);
    expect(m.advantageTimeline.every((p) => p.radiantWinProbability === null)).toBe(true);
  });
});

describe('formatWinChance', () => {
  it('nunca escreve 0% nem 100%, que o modelo nao afirma', () => {
    expect(formatWinChance(0.996)).toBe('>99%');
    expect(formatWinChance(0.004)).toBe('<1%');
    expect(formatWinChance(0.99)).toBe('99%');
    expect(formatWinChance(0.535)).toBe('54%');
  });
});

describe('radiantWinProbabilitySeries — bordas', () => {
  const flat = (n: number, g = 0, x = 0) => ({ g: Array(n).fill(g), x: Array(n).fill(x) });

  it('vantagem zero no minuto 10 dá a media geral do ajuste, perto de 50%', () => {
    const { g, x } = flat(12);
    const p = radiantWinProbabilitySeries(g, x)[FROM]!;
    expect(p).toBeCloseTo(1 / (1 + Math.exp(-WIN_PROBABILITY_MODEL.weights[0])), 12);
    expect(Math.abs(p - 0.5)).toBeLessThan(0.03);
  });

  it('mais ouro para a Radiant, mais chance para a Radiant; simetrico entre os lados', () => {
    const up = radiantWinProbabilitySeries(Array(21).fill(5000), Array(21).fill(0))[20]!;
    const down = radiantWinProbabilitySeries(Array(21).fill(-5000), Array(21).fill(0))[20]!;
    const even = radiantWinProbabilitySeries(Array(21).fill(0), Array(21).fill(0))[20]!;
    expect(up).toBeGreaterThan(even);
    expect(down).toBeLessThan(even);
    // Logit linear na vantagem: o desvio de cada lado em relacao ao intercepto é o mesmo.
    const logit = (p: number) => Math.log(p / (1 - p));
    expect(logit(up) - logit(even)).toBeCloseTo(logit(even) - logit(down), 9);
  });

  it('entrada que nao é array ou é curta demais nao desenha curva', () => {
    expect(radiantWinProbabilitySeries(undefined, null)).toEqual([]);
    expect(hasWinProbability(radiantWinProbabilitySeries(Array(11).fill(0), Array(11).fill(0)))).toBe(false);
    expect(hasWinProbability(radiantWinProbabilitySeries(Array(12).fill(0), Array(12).fill(0)))).toBe(true);
  });

  it('buraco antes do minuto 10 apaga a curva inteira (so o trecho continuo desde o 0 conta)', () => {
    const g = Array(20).fill(1000);
    g[4] = null;
    expect(radiantWinProbabilitySeries(g, Array(20).fill(0)).every((v) => v === null)).toBe(true);
  });
});

describe('winProbabilitySwings — bordas', () => {
  // Chance da Radiant: 50% ate o minuto 11, 80% do 12 em diante (salto de 30 pontos).
  const jump = (at: number, n = 20): (number | null)[] =>
    Array.from({ length: n }, (_, t) => (t < FROM ? null : t < at ? 0.5 : 0.8));

  it('luta que cruza o salto é marcada, com a janela de minutos inteiros', () => {
    const s = winProbabilitySwings(jump(12), [{ start: 660, end: 700 }]);
    expect(s).toEqual([{ start: 660, end: 700, fromMinute: 11, toMinute: 12, delta: expect.closeTo(0.3, 12) }]);
  });

  it('variacao abaixo do piso nao é marcada: lista vazia é resultado valido', () => {
    const small = Array.from({ length: 20 }, (_, t) => (t < FROM ? null : t < 12 ? 0.5 : 0.5 + WIN_PROBABILITY_MODEL.fightSwingFloor / 2));
    expect(winProbabilitySwings(small, [{ start: 660, end: 700 }])).toEqual([]);
  });

  it('luta que comeca antes do minuto 10 nao é marcada, mesmo com salto', () => {
    const s = Array.from({ length: 20 }, (_, t) => (t < FROM ? null : t < 11 ? 0.2 : 0.9));
    expect(winProbabilitySwings(s, [{ start: 560, end: 700 }])).toEqual([]);
  });

  it('a luta seguinte comeca onde a anterior parou: o mesmo minuto nao conta duas vezes', () => {
    // As duas no minuto 11–12; a segunda comecaria no 11, mas a primeira terminou no 12.
    const s = winProbabilitySwings(jump(12), [
      { start: 670, end: 690 },
      { start: 680, end: 715 },
    ]);
    expect(s.map((x) => [x.fromMinute, x.toMinute])).toEqual([[11, 12]]);
  });

  it('sem luta ou sem curva, nada', () => {
    expect(winProbabilitySwings(jump(12), null)).toEqual([]);
    expect(winProbabilitySwings(Array(20).fill(null), [{ start: 660, end: 700 }])).toEqual([]);
  });
});

describe('WIN_PROBABILITY_MODEL — o que a tela afirma', () => {
  it('a medida colada passou no aceite do script, no trecho mostrado', () => {
    const v = WIN_PROBABILITY_MODEL.validation;
    expect(v.logLoss).toBeLessThan(v.constantLogLoss);
    expect(v.worstCalibrationGap).toBeLessThanOrEqual(0.03);
    expect(v.worstMinuteBandGap).toBeLessThanOrEqual(0.05);
    // A falha que levou a decisao do dono continua registrada.
    expect(v.fullDomainWorstMinuteBandGap).toBeGreaterThan(0.05);
    expect(WIN_PROBABILITY_MODEL.showFromMinute).toBe(10);
  });

  it('o acerto que o tooltip cita cresce com o minuto e sai do bloco medido', () => {
    const a = WIN_PROBABILITY_MODEL.validation.accuracyAt;
    expect(a[10]).toBeLessThan(a[20]);
    expect(a[20]).toBeLessThan(a[30]);
    expect(a[20]).toBeGreaterThan(0.5);
    // A base citada no texto é a das partidas que chegaram ao min 20, nao a validacao inteira.
    const n = WIN_PROBABILITY_MODEL.validation.accuracyMatchesAt;
    expect(n[20]).toBeLessThanOrEqual(WIN_PROBABILITY_MODEL.validation.matches);
    expect(n[30]).toBeLessThan(n[20]);
  });

  it('o piso das lutas dispara entre 5% e 15% (alvo de rotulo do projeto)', () => {
    const r = WIN_PROBABILITY_MODEL.validation.fightSwingRate;
    expect(r).toBeGreaterThanOrEqual(0.05);
    expect(r).toBeLessThanOrEqual(0.15);
  });
});
