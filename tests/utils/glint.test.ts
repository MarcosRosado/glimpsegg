import { describe, it, expect } from 'vitest';
import {
  GLINT_MEDIAN,
  GLINT_METRICS,
  GLINT_MODEL,
  GLINT_THRESHOLDS,
  computeGlint,
  computeGlintDetailed,
  formatGlint,
  isGlintEstimate,
  getGlintIconKind,
  getGlintBadgeStyle,
  glintPercentilesFromMatch,
  glintPercentilesFromRaw,
  glintPositionOf,
  glintRoleOf,
  percentileFromTable,
  isUsableBenchmarkTable,
} from '../../src/utils/glint';
import { mapOpenDotaMatch } from '../../src/services/openDotaMatch';
import matchFixture from '../../src/services/__fixtures__/match-parsed-opendota.json';
import playerFixture from '../../src/services/__fixtures__/opendota-player.json';
import noDataFixture from '../../src/services/__fixtures__/opendota-benchmarks-no-data.json';

const raw = matchFixture as any;
const tables = (playerFixture as any).benchmarks as Record<string, any>;

describe('computeGlint', () => {
  const allAt = (v: number) => Object.fromEntries(GLINT_METRICS.map((m) => [m, v]));

  const D = GLINT_MODEL.duration;
  /** A conta do modelo no ar, feita a mao: intercepto + percentil x peso + minuto x termo de duracao. */
  const byHand = (set: 'core' | 'support' | 'any', v: number, minutes: number) => {
    const w = GLINT_MODEL.weights[set];
    return w[0] + w.slice(1).reduce((s, x) => s + x * v, 0) + Math.min(D.capMinutes, minutes) * D[set];
  };

  it('é a soma do intercepto com percentil x peso e o termo de duracao, arredondada e presa em 0..100', () => {
    for (const role of ['core', 'support'] as const) {
      expect(computeGlint(allAt(0.5), role, 35 * 60)).toBe(Math.round(Math.max(0, Math.min(100, byHand(role, 0.5, 35)))));
    }
    expect(computeGlint(allAt(0), 'core', 35 * 60)).toBeGreaterThanOrEqual(0);
    expect(computeGlint(allAt(1), 'support', 20 * 60)).toBeLessThanOrEqual(100);
  });

  it('sem papel e sem heroi usa os pesos sem papel', () => {
    expect(computeGlint(allAt(0.5), null, 35 * 60)).toBe(Math.round(byHand('any', 0.5, 35) + GLINT_MODEL.anyOffset));
  });

  it('o modelo no ar exige duracao: sem ela a nota é null, nunca uma nota sem o termo', () => {
    expect(computeGlint(allAt(0.5), 'core')).toBeNull();
    expect(computeGlint(allAt(0.5), null, 0, undefined, 1)).toBeNull();
  });

  it('o modelo no ar so tem pesos nao negativos (R9)', () => {
    for (const w of Object.values(GLINT_MODEL.weights)) for (const x of w.slice(1)) expect(x).toBeGreaterThanOrEqual(0);
  });

  /** A escala por posicao da v5.3, feita a mao. */
  const scaledByHand = (pos: 1 | 2 | 3 | 4 | 5, v: number) => {
    const s = GLINT_MODEL.positionScale[pos];
    return 50 + (v - s.center) * (v < s.center ? s.below : s.above);
  };

  it('sem posicao, heroi da tabela é o detalhe esperado pelas cinco posicoes medidas', () => {
    const [id, dist] = Object.entries(GLINT_MODEL.heroPositionShare)[0];
    const off = GLINT_MODEL.positionOffset;
    const expected = dist.reduce((s, f, i) => {
      const pos = (i + 1) as 1 | 2 | 3 | 4 | 5;
      return s + f * scaledByHand(pos, byHand(i < 3 ? 'core' : 'support', 0.5, 35) + off[pos]);
    }, 0);
    expect(computeGlint(allAt(0.5), null, 35 * 60, undefined, Number(id))).toBe(Math.round(expected));
  });

  it('com posicao, o modelo no ar soma o deslocamento dela e aplica a escala da posicao (v5.3)', () => {
    for (const pos of [1, 2, 3, 4, 5] as const) {
      const role = pos <= 3 ? 'core' : 'support';
      expect(computeGlint(allAt(0.5), role, 35 * 60, undefined, null, pos)).toBe(
        Math.round(scaledByHand(pos, byHand(role, 0.5, 35) + GLINT_MODEL.positionOffset[pos])),
      );
    }
  });

  it('percentil faltando devolve null: nota com metrica a menos seria outro modelo', () => {
    const pct: any = allAt(0.5);
    delete pct.deaths_per_min;
    expect(computeGlint(pct, 'core', 1800)).toBeNull();
    expect(computeGlint(null, 'core', 1800)).toBeNull();
    expect(computeGlint({ ...allAt(0.5), xp_per_min: NaN }, null, 1800)).toBeNull();
  });

  it('modelo sem termo de duracao (o formato do antigo, ajustado ao IMP): a duracao nao pesa', () => {
    const noDuration = { weights: GLINT_MODEL.weights };
    for (const role of ['core', 'support', null] as const) {
      for (const v of [0, 0.3, 0.5, 0.9]) {
        const base = computeGlint(allAt(v), role, undefined, noDuration);
        expect(base).not.toBeNull();
        expect(computeGlint(allAt(v), role, 2400, noDuration)).toBe(base);
        expect(computeGlint(allAt(v), role, null, noDuration)).toBe(base);
        expect(computeGlint(allAt(v), role, 0, noDuration, 1)).toBe(base);
      }
    }
  });

  describe('modelo com termo de duracao (o formato do reajuste contra o alvo proprio)', () => {
    // Pesos de forma, nao do reajuste: o que se testa é a conta, nao o candidato.
    const model = {
      weights: { core: [10, 10, 10, 10, 10, 10, 10, 10, 10], support: [20, 5, 5, 5, 5, 5, 5, 5, 5], any: [15, 8, 8, 8, 8, 8, 8, 8, 8] },
      duration: { core: -0.5, support: -1, any: -0.25, capMinutes: null },
    };

    it('soma pontos por minuto ao resultado dos oito pesos, pelo papel', () => {
      expect(computeGlint(allAt(0.5), 'core', 40 * 60, model)).toBe(Math.round(10 + 8 * 10 * 0.5 - 0.5 * 40));
      expect(computeGlint(allAt(0.5), 'support', 30 * 60, model)).toBe(Math.round(20 + 8 * 5 * 0.5 - 30));
      expect(computeGlint(allAt(0.5), null, 30 * 60, model)).toBe(Math.round(15 + 8 * 8 * 0.5 - 0.25 * 30));
    });

    it('sem duracao valida devolve null, como percentil faltando', () => {
      for (const d of [undefined, null, 0, -60, NaN]) expect(computeGlint(allAt(0.5), 'core', d, model)).toBeNull();
    });

    it('teto do minuto, quando o modelo tem', () => {
      const capped = { ...model, duration: { ...model.duration, capMinutes: 60 } };
      expect(computeGlint(allAt(0.9), 'core', 90 * 60, capped)).toBe(computeGlint(allAt(0.9), 'core', 60 * 60, capped));
    });

    it('a nota continua presa em 0..100', () => {
      expect(computeGlint(allAt(0), 'support', 120 * 60, model)).toBe(0);
    });

    describe('fatia de core do heroi (a nota sem posicao)', () => {
      const withShare = { ...model, heroCoreShare: { 1: 1, 5: 0, 8: 0.25 } };
      const raw = (b: number, w: number, beta: number, min: number) => b + 8 * w * 0.5 + beta * min;

      it('sem posicao, mistura core e suporte pela fatia, antes do corte', () => {
        const core = raw(10, 10, -0.5, 30);
        const sup = raw(20, 5, -1, 30);
        expect(computeGlint(allAt(0.5), null, 30 * 60, withShare, 8)).toBe(Math.round(0.25 * core + 0.75 * sup));
        expect(computeGlint(allAt(0.5), null, 30 * 60, withShare, 1)).toBe(computeGlint(allAt(0.5), 'core', 30 * 60, withShare));
        expect(computeGlint(allAt(0.5), null, 30 * 60, withShare, 5)).toBe(computeGlint(allAt(0.5), 'support', 30 * 60, withShare));
      });

      it('heroi fora da tabela, ou sem heroi, usa os pesos sem papel', () => {
        const any = computeGlint(allAt(0.5), null, 30 * 60, model);
        expect(computeGlint(allAt(0.5), null, 30 * 60, withShare, 999)).toBe(any);
        expect(computeGlint(allAt(0.5), null, 30 * 60, withShare)).toBe(any);
        expect(computeGlint(allAt(0.5), null, 30 * 60, withShare, null)).toBe(any);
      });

      it('com posicao conhecida a fatia nao pesa', () => {
        expect(computeGlint(allAt(0.5), 'support', 30 * 60, withShare, 1)).toBe(computeGlint(allAt(0.5), 'support', 30 * 60, model));
      });
    });

    describe('deslocamento por posicao e fatia das cinco posicoes (v5.1)', () => {
      const positionOffset = { 1: -1, 2: -3, 3: 2, 4: 0.5, 5: 0 };
      const v51 = { ...model, positionOffset, heroPositionShare: { 8: [0.1, 0.5, 0.1, 0.2, 0.1] }, anyOffset: 1.5 };
      const raw = (b: number, w: number, beta: number, min: number) => b + 8 * w * 0.5 + beta * min;
      const core = raw(10, 10, -0.5, 30);
      const sup = raw(20, 5, -1, 30);

      it('com posicao, soma o deslocamento dela a nota do papel', () => {
        expect(computeGlint(allAt(0.5), 'core', 30 * 60, v51, 8, 2)).toBe(Math.round(core - 3));
        expect(computeGlint(allAt(0.5), 'core', 30 * 60, v51, 8, 3)).toBe(Math.round(core + 2));
        expect(computeGlint(allAt(0.5), 'support', 30 * 60, v51, 8, 4)).toBe(Math.round(sup + 0.5));
      });

      it('papel sem posicao (ou posicao fora de 1..5) nao desloca', () => {
        expect(computeGlint(allAt(0.5), 'core', 30 * 60, v51, 8)).toBe(Math.round(core));
        expect(computeGlint(allAt(0.5), 'core', 30 * 60, v51, 8, 0)).toBe(Math.round(core));
      });

      it('sem posicao, é o detalhe esperado pelas cinco posicoes do heroi', () => {
        const expected = 0.1 * (core - 1) + 0.5 * (core - 3) + 0.1 * (core + 2) + 0.2 * (sup + 0.5) + 0.1 * sup;
        expect(computeGlint(allAt(0.5), null, 30 * 60, v51, 8)).toBe(Math.round(expected));
      });

      it('a fatia das cinco posicoes vence a fatia de core', () => {
        const both = { ...v51, heroCoreShare: { 8: 1 } };
        expect(computeGlint(allAt(0.5), null, 30 * 60, both, 8)).toBe(computeGlint(allAt(0.5), null, 30 * 60, v51, 8));
      });

      it('heroi sem fatia usa os pesos sem papel mais o anyOffset', () => {
        expect(computeGlint(allAt(0.5), null, 30 * 60, v51, 999)).toBe(Math.round(raw(15, 8, -0.25, 30) + 1.5));
      });

      it('o modelo sem os campos novos ignora a posicao', () => {
        for (const pos of [1, 2, 3, 4, 5]) {
          expect(computeGlint(allAt(0.5), pos <= 3 ? 'core' : 'support', 30 * 60, model, 8, pos)).toBe(
            computeGlint(allAt(0.5), pos <= 3 ? 'core' : 'support', 30 * 60, model, 8),
          );
        }
      });
    });
  });

  it('com posicao conhecida o heroi nao muda a nota do modelo no ar', () => {
    for (const role of ['core', 'support'] as const) {
      expect(computeGlint(allAt(0.6), role, 2400, undefined, 1)).toBe(computeGlint(allAt(0.6), role, 2400));
    }
  });

  it('cada conjunto de pesos tem intercepto + um peso por metrica', () => {
    for (const w of Object.values(GLINT_MODEL.weights)) expect(w.length).toBe(GLINT_METRICS.length + 1);
  });

  it('limiares em ordem, com o neutro na mediana (a escala da v5 é ancorada nela)', () => {
    const t = GLINT_THRESHOLDS;
    const ordered = [t.extremeLow, t.veryLow, t.weak, t.poor, t.neutral, t.impact, t.good, t.strong, t.veryHigh, t.stomp, t.elite, t.extremeHigh];
    expect([...ordered].sort((a, b) => a - b)).toEqual(ordered);
    expect(t.neutral).toBe(GLINT_MEDIAN);
    expect(getGlintIconKind(t.extremeHigh)).toBe('STAR');
    expect(getGlintIconKind(t.extremeLow)).toBe('SKULL');
    expect(getGlintIconKind(50)).toBe('ZAP');
  });

  it('o tooltip diz que a nota aponta quem decidiu o jogo melhor do que o KDA: a medida tem de bater', () => {
    // A frase nao cita numero (pedido do dono, 2026-11-29); quem a segura é este teste. Reajuste
    // que perca do KDA na lista (o caminho mais fraco) troca o texto, nao o teste.
    expect(GLINT_MODEL.check.teamRhoList).toBeGreaterThan(GLINT_MODEL.check.teamRhoKda);
    expect(GLINT_MODEL.check.teamRhoDetail).toBeGreaterThan(GLINT_MODEL.check.teamRhoKda);
  });

  it('faixas do badge: meio com 75%, muito alto e muito baixo, extremos por cima', () => {
    const t = GLINT_THRESHOLDS;
    expect(getGlintIconKind(t.veryHigh)).toBe('VERY_HIGH');
    expect(getGlintIconKind(t.extremeHigh - 1)).toBe('VERY_HIGH');
    expect(getGlintIconKind(t.veryHigh - 1)).toBe('ZAP');
    expect(getGlintIconKind(t.veryLow)).toBe('VERY_LOW');
    expect(getGlintIconKind(t.extremeLow + 1)).toBe('VERY_LOW');
    expect(getGlintIconKind(t.veryLow + 1)).toBe('ZAP');
    expect(getGlintIconKind(100)).toBe('STAR');
    expect(getGlintIconKind(0)).toBe('SKULL');
    // Topo platinado e fundo magenta: as duas pontas nunca da mesma familia de cor. Muito alto é
    // verde forte, distinto do verde claro do "alto"; muito baixo, vermelho.
    expect(getGlintBadgeStyle(t.extremeHigh).bg).toMatch(/slate/);
    expect(getGlintBadgeStyle(t.extremeHigh).bg).not.toMatch(/fuchsia|emerald|amber|yellow/);
    expect(getGlintBadgeStyle(t.extremeLow).bg).toMatch(/fuchsia/);
    expect(getGlintBadgeStyle(t.veryHigh).bg).toMatch(/emerald/);
    expect(getGlintBadgeStyle(t.neutral).bg).toMatch(/emerald/);
    expect(getGlintBadgeStyle(t.veryHigh)).not.toEqual(getGlintBadgeStyle(t.neutral));
    expect(getGlintBadgeStyle(t.veryLow).bg).toMatch(/rose/);
  });

  it('escala por posicao (v5.2): opcional, monotona, mediana da posicao em 50', () => {
    // A v5.1 é a v5.3 sem os dois campos novos: é a volta, se a medida oficial falhar.
    const { positionScale: _s, laneGivenPosition: _l, ...v51 } = GLINT_MODEL;
    const pct = allAt(0.6);
    // Identidade (centro 50, inclinacao 1) nao muda nada, no detalhe nem na lista.
    const identity = { ...v51, positionScale: Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, { center: 50, below: 1, above: 1 }])) };
    for (const pos of [1, 2, 3, 4, 5]) {
      const role = pos <= 3 ? 'core' : 'support';
      expect(computeGlint(pct, role, 2400, identity, 1, pos)).toBe(computeGlint(pct, role, 2400, v51, 1, pos));
    }
    expect(computeGlint(pct, null, 2400, identity, 1)).toBe(computeGlint(pct, null, 2400, v51, 1));
    // A mediana da posicao vai a 50; acima e abaixo, cada lado com a sua inclinacao.
    const before = computeGlint(pct, 'core', 2400, v51, 1, 2) as number;
    const at = (center: number, below: number, above: number) =>
      computeGlint(pct, 'core', 2400, { ...v51, positionScale: { 2: { center, below, above } } }, 1, 2);
    // `before` ja vem arredondado (a soma crua esta a ate 0,5 dele), dai a folga de 2 pontos.
    const near = (got: number | null, want: number) => expect(Math.abs((got as number) - want)).toBeLessThanOrEqual(2);
    near(at(before, 2, 3), 50);
    near(at(before - 10, 1, 1.5), 65);
    near(at(before + 10, 0.5, 1), 45);
    // Monotona: mais percentil, nota maior ou igual, com a escala ligada.
    const scaled = GLINT_MODEL;
    let prev = -1;
    for (let v = 0; v <= 1.0001; v += 0.05) {
      const g = computeGlint(allAt(v), 'support', 2400, scaled, 1, 4) as number;
      expect(g).toBeGreaterThanOrEqual(prev);
      prev = g;
    }
  });

  it('rota na lista (v5.3): so pesa com tabela, e puxa a nota para a posicao da rota', () => {
    const pct = allAt(0.6);
    const hero = Number(Object.keys(GLINT_MODEL.heroPositionShare)[0]);
    // Sem `laneGivenPosition` (a v5.1, a volta), a rota nao muda nada.
    const { laneGivenPosition: _l, ...v51 } = GLINT_MODEL;
    expect(computeGlint(pct, null, 2400, v51, hero, undefined, 2)).toBe(computeGlint(pct, null, 2400, v51, hero));
    // Com uma tabela que so admite a rota 2 na posicao 2, a lista vira a nota do detalhe na pos 2.
    const lanes = Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, { 1: p === 2 ? 0 : 0.5, 2: p === 2 ? 1 : 0, 3: p === 2 ? 0 : 0.5, 4: 0 }]));
    const withLanes = { ...GLINT_MODEL, laneGivenPosition: lanes, heroPositionShare: { [hero]: [0.2, 0.2, 0.2, 0.2, 0.2] } };
    expect(computeGlint(pct, null, 2400, withLanes, hero, undefined, 2)).toBe(computeGlint(pct, 'core', 2400, withLanes, hero, 2));
    // Rota fora de 1..4, ou ausente: a fatia sozinha.
    expect(computeGlint(pct, null, 2400, withLanes, hero, undefined, 0)).toBe(computeGlint(pct, null, 2400, withLanes, hero));
    expect(computeGlint(pct, null, 2400, withLanes, hero, undefined, null)).toBe(computeGlint(pct, null, 2400, withLanes, hero));
  });

  it('papel sai da posicao; sem posicao, null', () => {
    expect(glintRoleOf('POSITION_2')).toBe('core');
    expect(glintRoleOf('POSITION_5')).toBe('support');
    expect(glintRoleOf('UNKNOWN')).toBeNull();
    expect(glintRoleOf(undefined)).toBeNull();
    expect(glintPositionOf('POSITION_2')).toBe(2);
    expect(glintPositionOf('POSITION_5')).toBe(5);
    expect(glintPositionOf('UNKNOWN')).toBeNull();
    expect(glintPositionOf(undefined)).toBeNull();
  });
});

describe('Glint no mapper da partida (fixture real)', () => {
  const match = mapOpenDotaMatch(raw);

  it('os dez jogadores tem nota de 0 a 100, igual a conta feita a mao', () => {
    expect(match.availability.glint).toBe(true);
    for (const p of match.players) {
      const rp = raw.players.find((x: any) => x.player_slot === p.playerSlot);
      expect(p.glint).not.toBeNull();
      expect(p.glint).toBe(computeGlint(glintPercentilesFromMatch(rp.benchmarks), glintRoleOf(p.position), raw.duration, undefined, rp.hero_id, glintPositionOf(p.position)));
      expect(p.glint).toBeGreaterThanOrEqual(0);
      expect(p.glint).toBeLessThanOrEqual(100);
    }
    // A nota nao é constante: separa os jogadores.
    expect(new Set(match.players.map((p) => p.glint)).size).toBeGreaterThan(5);
  });

  it('sem `benchmarks` nao ha nota, e a flag desliga', () => {
    const stripped = { ...raw, players: raw.players.map((p: any) => ({ ...p, benchmarks: undefined })) };
    const m = mapOpenDotaMatch(stripped);
    expect(m.players.every((p) => p.glint === null)).toBe(true);
    expect(m.availability.glint).toBe(false);
  });
});

describe('percentil pela tabela publica (o caminho da lista de partidas)', () => {
  it('interpola entre os pontos e trata as pontas', () => {
    const table = [
      { percentile: 0.1, value: 100 },
      { percentile: 0.5, value: 200 },
      { percentile: 0.99, value: 400 },
    ];
    expect(percentileFromTable(table, 150)).toBeCloseTo(0.3, 5);
    expect(percentileFromTable(table, 200)).toBeCloseTo(0.5, 5);
    expect(percentileFromTable(table, 50)).toBeCloseTo(0.05, 5);
    expect(percentileFromTable(table, 9999)).toBe(0.995);
    expect(percentileFromTable(undefined, 10)).toBeNull();
    expect(percentileFromTable(table, NaN)).toBeNull();
  });

  it('reproduz o `pct` que vem pronto na partida (Meepo da fixture), mortes invertidas', () => {
    const meepo = raw.players.find((p: any) => p.hero_id === 82);
    const fromTable = glintPercentilesFromRaw(
      {
        durationSeconds: raw.duration,
        goldPerMinute: meepo.gold_per_min,
        experiencePerMinute: meepo.xp_per_min,
        kills: meepo.kills,
        deaths: meepo.deaths,
        assists: meepo.assists,
        lastHits: meepo.last_hits,
        denies: meepo.denies,
        heroDamage: meepo.hero_damage,
      },
      tables['82'],
    );
    const fromMatch = glintPercentilesFromMatch(meepo.benchmarks);
    for (const m of GLINT_METRICS) {
      // A tabela é de outro dia que a partida: tolerancia larga, mas que pega inversao
      // (erro de ~0,5) e metrica trocada.
      expect(Math.abs(fromTable[m]! - fromMatch[m]!)).toBeLessThan(0.1);
    }
    const a = computeGlint(fromTable, 'core', raw.duration);
    const b = computeGlint(fromMatch, 'core', raw.duration);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(Math.abs(a! - b!)).toBeLessThanOrEqual(5);
  });

  it('heroi sem dado na OpenDota (resposta real, todo `value` null) nao vira nota', () => {
    // Antes da guarda, `null` entrava nas comparacoes como 0: todo percentil saia 0,995 (mortes
    // 0,005) e esta linha dava Glint 71 sem dado nenhum por tras.
    const empty = (noDataFixture as any).result;
    expect(isUsableBenchmarkTable(empty)).toBe(false);
    expect(percentileFromTable(empty.gold_per_min, 450)).toBeNull();
    const stats = { durationSeconds: 2100, goldPerMinute: 450, experiencePerMinute: 600, kills: 5, deaths: 6, assists: 12, lastHits: 90, denies: 4, heroDamage: 18000 };
    expect(glintPercentilesFromRaw(stats, empty)).toEqual({});
    expect(computeGlint(glintPercentilesFromRaw(stats, empty), null, 2100)).toBeNull();
  });

  it('as tabelas reais da fixture servem; um ponto sem numero ja nao serve', () => {
    for (const t of Object.values(tables)) expect(isUsableBenchmarkTable(t)).toBe(true);
    const broken = { ...tables['82'], xp_per_min: tables['82'].xp_per_min.map((p: any, i: number) => (i === 3 ? { ...p, value: null } : p)) };
    expect(isUsableBenchmarkTable(broken)).toBe(false);
    expect(percentileFromTable(broken.xp_per_min, 500)).toBeNull();
    expect(isUsableBenchmarkTable(null)).toBe(false);
    const { gold_per_min: _drop, ...missing } = tables['82'];
    expect(isUsableBenchmarkTable(missing)).toBe(false);
  });

  it('sem tabela ou sem duracao nao ha percentil, logo nao ha nota', () => {
    const stats = { durationSeconds: 1800, goldPerMinute: 500, experiencePerMinute: 500, kills: 5, deaths: 5, assists: 5, lastHits: 100, denies: 5, heroDamage: 10000 };
    expect(computeGlint(glintPercentilesFromRaw(stats, null), null, 1800)).toBeNull();
    expect(computeGlint(glintPercentilesFromRaw({ ...stats, durationSeconds: 0 }, tables['82']), null, 0)).toBeNull();
  });
});

describe('base da nota e marca de estimativa (pedido do dono, 2026-12-01)', () => {
  const rp = raw.players[0];
  const pct = glintPercentilesFromMatch(rp.benchmarks);
  const heroWithShare = Number(Object.keys(GLINT_MODEL.heroPositionShare)[0]);

  it('a base sai do mesmo caminho que o numero: o valor é o de computeGlint', () => {
    for (const [role, pos, lane] of [['core', 1, undefined], [null, null, 1], [null, null, undefined]] as const) {
      const d = computeGlintDetailed(pct, role, raw.duration, undefined, heroWithShare, pos, lane);
      expect(d.value).toBe(computeGlint(pct, role, raw.duration, undefined, heroWithShare, pos, lane));
    }
  });

  it('posicao conhecida = POSITION; sem posicao com lane = LANE; sem as duas = HERO', () => {
    expect(computeGlintDetailed(pct, 'core', raw.duration, undefined, heroWithShare, 2).basis).toBe('POSITION');
    expect(computeGlintDetailed(pct, null, raw.duration, undefined, heroWithShare, null, 2).basis).toBe('LANE');
    expect(computeGlintDetailed(pct, null, raw.duration, undefined, heroWithShare, null, null).basis).toBe('HERO');
  });

  it('lane sem fatia do heroi nao afina nada, e a base continua HERO', () => {
    expect(computeGlintDetailed(pct, null, raw.duration, undefined, 999999, null, 1).basis).toBe('HERO');
  });

  it('so HERO é estimativa, e o numero ganha "~"; medias (sem base) saem sem marca', () => {
    expect(isGlintEstimate('HERO')).toBe(true);
    expect(isGlintEstimate('LANE')).toBe(false);
    expect(isGlintEstimate('POSITION')).toBe(false);
    expect(isGlintEstimate(undefined)).toBe(false);
    expect(formatGlint(62.4, 'HERO')).toBe('~62');
    expect(formatGlint(62.4, 'LANE')).toBe('62');
    expect(formatGlint(62.4)).toBe('62');
  });
});
