import { describe, it, expect } from 'vitest';
import { summarizeFights } from '../../../src/utils/matchMetrics/fights';
import {
  buildFightTimeline,
  barPercent,
  fightPlayersBySide,
  tickStepSeconds,
  FIGHT_MARKER_GAP,
} from '../../../src/utils/matchMetrics/fightTimeline';
import { referenceMatch, referenceRaw, unevenLaneMatch, unevenLaneRaw } from '../../support/fixtureMatches';

/** Os esperados saem da resposta crua (`duration`, `teamfights`, `objectives`). */
describe.each([
  ['referencia', referenceMatch, referenceRaw],
  ['rota desigual', unevenLaneMatch, unevenLaneRaw],
] as const)('buildFightTimeline sobre a partida real (%s)', (_n, build, buildRaw) => {
  const match = build();
  const raw = buildRaw();
  const fights = summarizeFights(match)!;
  const tl = buildFightTimeline(match, fights);

  it('o eixo cobre a partida, a ultima luta e o ultimo objetivo', () => {
    const lastFight = Math.max(...raw.teamfights.map((f: any) => f.end));
    const lastObjective = Math.max(...match.objectives!.map((o) => o.time));
    expect(tl.domainSeconds).toBe(Math.max(raw.duration, lastFight, lastObjective));
  });

  it('o trecho de cada luta é exato; todo ponto fica dentro do eixo', () => {
    tl.marks.forEach((m, i) => {
      expect(m.spanStart).toBeCloseTo(Math.max(0, fights[i].start) / tl.domainSeconds, 10);
      expect(m.spanEnd).toBeCloseTo(fights[i].end / tl.domainSeconds, 10);
    });
    for (const v of [...tl.marks.flatMap((m) => [m.spanStart, m.spanEnd, m.marker]), ...tl.objectives.map((o) => o.at)]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('marcadores em ordem, sem se cobrir, e nunca antes do centro real da luta (salvo no fim do eixo)', () => {
    for (let i = 1; i < tl.marks.length; i++) {
      expect(tl.marks[i].marker - tl.marks[i - 1].marker).toBeGreaterThanOrEqual(tl.gap - 1e-12);
    }
    const ceiling = 1 - tl.gap / 2;
    tl.marks.forEach((m, i) => {
      const center = Math.min(ceiling, Math.max(tl.gap / 2, (fights[i].start + fights[i].end) / 2 / tl.domainSeconds));
      // So o empurrao da volta pela direita pode trazer o marcador para antes do centro.
      if (m.marker < center - 1e-12) expect(tl.marks[tl.marks.length - 1].marker).toBeCloseTo(ceiling, 10);
    });
    expect(tl.marks[0].marker).toBeGreaterThanOrEqual(tl.gap / 2);
    expect(tl.marks[tl.marks.length - 1].marker).toBeLessThanOrEqual(1 - tl.gap / 2 + 1e-12);
  });

  it('as escalas sao o maximo de um lado numa luta', () => {
    const sides = fights.flatMap((f) => [f.radiant, f.dire]);
    expect(tl.maxSideDeaths).toBe(Math.max(...sides.map((s) => s.deaths)));
    expect(tl.maxSideGold).toBe(Math.max(...sides.map((s) => Math.abs(s.goldDelta))));
  });

  it('uma marca de minuto a cada passo, a partir de 0:00', () => {
    const step = tickStepSeconds(tl.domainSeconds);
    expect(tl.ticks[0]).toEqual({ seconds: 0, at: 0 });
    expect(tl.ticks).toHaveLength(Math.floor(tl.domainSeconds / step) + 1);
  });
});

describe('buildFightTimeline — casos da partida de referencia', () => {
  const match = referenceMatch();
  const fights = summarizeFights(match)!;
  const tl = buildFightTimeline(match, fights);

  it('o ancient cai em 2383 s numa partida de 2382 s, e o eixo estica ate ele', () => {
    expect(match.durationSeconds).toBe(2382);
    expect(tl.domainSeconds).toBe(2383);
    expect(tl.objectives[tl.objectives.length - 1].at).toBe(1);
  });

  it('lutas sobrepostas de verdade (1110–1154 e 1149–1191): o trecho se cobre, o marcador nao', () => {
    const a = tl.marks[5];
    const b = tl.marks[6];
    expect([fights[5].start, fights[5].end, fights[6].start, fights[6].end]).toEqual([1110, 1154, 1149, 1191]);
    expect(a.spanEnd).toBeGreaterThan(b.spanStart);
    expect(b.marker - a.marker).toBeGreaterThanOrEqual(FIGHT_MARKER_GAP - 1e-12);
  });

  it('marcador sem vizinho encostado fica no centro real da luta', () => {
    const first = tl.marks[0];
    expect(first.marker).toBeCloseTo((173 + 213) / 2 / 2383, 10);
  });
});

describe('buildFightTimeline — bordas do dominio', () => {
  const base = referenceMatch();
  const one = summarizeFights(base)![0];

  it('luta antes do 0:00 encosta no zero', () => {
    const tl = buildFightTimeline(base, [{ ...one, start: -30, end: 10 }]);
    expect(tl.marks[0].spanStart).toBe(0);
    expect(tl.marks[0].marker).toBeGreaterThanOrEqual(tl.gap / 2);
  });

  it('lutas demais para a largura: o marcador encolhe e todas cabem', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ ...one, index: i + 1, start: 2000 + i, end: 2001 + i }));
    const tl = buildFightTimeline(base, many);
    expect(tl.gap).toBeCloseTo(1 / 80, 12);
    expect(tl.marks[0].marker).toBeGreaterThanOrEqual(tl.gap / 2 - 1e-12);
    expect(tl.marks[79].marker).toBeLessThanOrEqual(1 - tl.gap / 2 + 1e-12);
  });

  it('sem lutas e sem objetivos: eixo da duracao, escalas zeradas', () => {
    const tl = buildFightTimeline({ ...base, objectives: null, availability: { ...base.availability, objectives: false } }, []);
    expect(tl.domainSeconds).toBe(base.durationSeconds);
    expect([tl.marks, tl.objectives, tl.maxSideDeaths, tl.maxSideGold]).toEqual([[], [], 0, 0]);
  });
});

describe('barPercent', () => {
  it('fração do maximo, sem sinal, com teto em 100', () => {
    expect(barPercent(500, 1000)).toBe(50);
    expect(barPercent(-500, 1000)).toBe(50);
    expect(barPercent(2000, 1000)).toBe(100);
  });
  it('maximo zero ou valor invalido dao barra vazia, nunca NaN', () => {
    expect(barPercent(0, 0)).toBe(0);
    expect(barPercent(10, 0)).toBe(0);
    expect(barPercent(Number.NaN, 10)).toBe(0);
  });
});

describe('fightPlayersBySide sobre a partida real', () => {
  const fights = summarizeFights(referenceMatch())!;

  it('cinco de cada lado, do maior dano ao menor, e o maximo é o dos dez', () => {
    for (const f of fights) {
      const { radiant, dire, maxDamage } = fightPlayersBySide(f);
      expect(radiant).toHaveLength(5);
      expect(dire).toHaveLength(5);
      expect(radiant.every((p) => p.isRadiant) && dire.every((p) => !p.isRadiant)).toBe(true);
      for (const side of [radiant, dire]) {
        for (let i = 1; i < side.length; i++) expect(side[i - 1].damage).toBeGreaterThanOrEqual(side[i].damage);
      }
      expect(maxDamage).toBe(Math.max(...f.players.map((p) => p.damage)));
    }
  });
});
