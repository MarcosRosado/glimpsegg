import { describe, it, expect } from 'vitest';
import {
  ALL_BRACKETS_RULES,
  META_BRACKETS,
  itemRowsFor,
  matchupRowsFor,
  metaCoachingInputs,
  metaTableApplies,
  matchupView,
  buildView,
  BUILD_VIEW_MAX_ITEMS,
  type ItemBuildTable,
  type MatchupTable,
} from '../../src/utils/metaTables';
import matchupsJson from '../../src/data/matchups.json';
import itemBuildsJson from '../../src/data/itemBuilds.json';
import { ITEMS_MAP } from '../../src/constants/items';
import { translations } from '../../src/i18n/translations';
import { RULE_TEXT } from '../../src/utils/insights/ruleText';
import { HEROES_MAP } from '../../src/constants/heroes';
import { referenceMatch } from '../support/fixtureMatches';
import type { RuleId } from '../../src/utils/insights/types';

const matchups = matchupsJson as unknown as MatchupTable;
const itemBuilds = itemBuildsJson as unknown as ItemBuildTable;

/** Tabela de itens mínima à mão, para os casos de borda que a real não exercita. */
function tinyItems(heroId: number): ItemBuildTable {
  return {
    version: 1,
    patch: '7.42a',
    patchStart: 1000,
    source: 'teste',
    window: { fromStart: 1000, toStart: 2000 },
    generatedAt: '2026-11-30T00:00:00Z',
    matches: 500,
    cells: {
      [`${heroId}:1`]: {
        n: 400,
        w: 210,
        base: [3000, 1500],
        rows: [
          [116, 17, 300, 200],
          [116, 18, 200, 120],
          [1, 12, 160, 90],
        ],
      },
      [`${heroId}:2`]: { n: 160, w: 80, base: [100, 50], rows: [] },
    },
  };
}

/** Tabela mínima à mão: herói 1 contra 2, com o 1 sendo o MENOR id do par. */
function tinyMatchups(): MatchupTable {
  return {
    version: 1,
    patch: '7.42a',
    patchStart: 1000,
    source: 'teste',
    window: { fromStart: 1000, toStart: 2000 },
    generatedAt: '2026-11-30T00:00:00Z',
    brackets: [...META_BRACKETS],
    matches: [10, 10, 10, 10],
    matchesAll: 40,
    heroes: {
      '1': [100, 50, 200, 120, 0, 0, 0, 0],
      '2': [100, 50, 200, 80, 0, 0, 0, 0],
    },
    // [n, vitórias do herói 1] por faixa
    pairs: { '1': { '2': [40, 10, 60, 45, 0, 0, 0, 0] } },
  };
}

describe('metaTableApplies — a tabela vale para esta partida?', () => {
  const t = { patch: '7.42a', patchStart: 1000 };
  it('partida depois da virada, no patch da tabela: vale', () => {
    expect(metaTableApplies(t, 1000, '7.42a')).toBe(true);
  });
  it('partida antes da virada: não vale', () => {
    expect(metaTableApplies(t, 999, '7.42a')).toBe(false);
  });
  it('patch atual do jogo já é outro: some inteira, até para partida do patch dela', () => {
    expect(metaTableApplies(t, 5000, '7.42b')).toBe(false);
  });
  it('sem tabela ou sem hora: não vale', () => {
    expect(metaTableApplies(null, 5000, '7.42a')).toBe(false);
    expect(metaTableApplies(t, null, '7.42a')).toBe(false);
    expect(metaTableApplies(t, Number.NaN, '7.42a')).toBe(false);
  });
});

describe('matchupRowsFor', () => {
  it('lê as vitórias do lado certo do par', () => {
    const t = tinyMatchups();
    const as1 = matchupRowsFor(t, 1, [2], 'HERALD_GUARDIAN')!;
    const as2 = matchupRowsFor(t, 2, [1], 'HERALD_GUARDIAN')!;
    expect(as1[0]).toMatchObject({ heroId2: 2, matchCount: 40, winCount: 10, heroWinRate: 0.5 });
    expect(as2[0]).toMatchObject({ heroId2: 1, matchCount: 40, winCount: 30 });
    expect(as1[0].winsAverage + as2[0].winsAverage).toBeCloseTo(1, 10);
  });

  it('faixa ALL soma as quatro faixas, no confronto e no herói', () => {
    const r = matchupRowsFor(tinyMatchups(), 1, [2], 'ALL')![0];
    expect(r.matchCount).toBe(100);
    expect(r.winCount).toBe(55);
    expect(r.heroWinRate).toBeCloseTo(170 / 300, 10);
  });

  it('inimigo sem par e o próprio herói ficam de fora; herói fora da tabela dá null', () => {
    expect(matchupRowsFor(tinyMatchups(), 1, [1, 3], 'ALL')).toEqual([]);
    expect(matchupRowsFor(tinyMatchups(), 77, [2], 'ALL')).toBeNull();
  });
});

describe('tabela de confrontos gerada (src/data/matchups.json)', () => {
  it('cabeçalho do patch atual, com as quatro faixas na ordem do app', () => {
    expect(matchups.patch).toBe('7.42a');
    expect(matchups.brackets).toEqual([...META_BRACKETS]);
    expect(matchups.matchesAll).toBeGreaterThan(100_000);
  });

  it('todo par tem 8 números, vitórias nunca acima das partidas, e id de herói conhecido', () => {
    for (const [lo, byHi] of Object.entries(matchups.pairs)) {
      expect(HEROES_MAP[Number(lo)]).toBeDefined();
      for (const [hi, c] of Object.entries(byHi)) {
        expect(Number(lo)).toBeLessThan(Number(hi));
        expect(c).toHaveLength(8);
        for (let s = 0; s < 4; s++) expect(c[s * 2 + 1]).toBeLessThanOrEqual(c[s * 2]);
      }
    }
  });

  it('cada herói soma 5 confrontos por partida contra o time adversário', () => {
    // Cada partida em que o herói aparece gera exatamente 5 pares contra ele.
    const hero = Object.keys(matchups.heroes)[0];
    let pairGames = 0;
    for (const [lo, byHi] of Object.entries(matchups.pairs)) {
      for (const [hi, c] of Object.entries(byHi)) {
        if (lo === hero || hi === hero) pairGames += c[0] + c[2] + c[4] + c[6];
      }
    }
    const h = matchups.heroes[hero];
    expect(pairGames).toBe(5 * (h[0] + h[2] + h[4] + h[6]));
  });
});

describe('itemRowsFor', () => {
  const items = tinyItems(8);

  it('posição fora de POSITION_1..5, célula ausente ou célula sem linha dá null, nunca célula vizinha', () => {
    expect(itemRowsFor(items, 8, 'UNKNOWN')).toBeNull();
    expect(itemRowsFor(items, 8, undefined)).toBeNull();
    expect(itemRowsFor(items, 8, 'POSITION_3')).toBeNull();
    expect(itemRowsFor(items, 8, 'POSITION_2')).toBeNull();
    expect(itemRowsFor(items, 999, 'POSITION_1')).toBeNull();
  });

  it('a célula volta no formato do advisor, com a linha de base pronta', () => {
    const got = itemRowsFor(items, 8, 'POSITION_1')!;
    expect(got.rows).toHaveLength(3);
    expect(got.rows[0]).toEqual({ itemId: 116, timeMin: 17, matchCount: 300, winCount: 200 });
    expect(got.baseline).toEqual({ purchases: 3000, wins: 1500 });
  });
});

describe('ALL_BRACKETS_RULES — o rótulo de faixa de cada regra', () => {
  it('toda regra com {bracket} no texto é da tabela de itens (média geral) ou é o confronto do draft', () => {
    const dict = translations['pt-BR'] as Record<string, string>;
    const withBracket = (Object.keys(RULE_TEXT) as RuleId[]).filter((id) =>
      Object.values(RULE_TEXT[id]).some((key) => typeof key === 'string' && dict[key]?.includes('{bracket}')),
    );
    expect(withBracket.length).toBeGreaterThan(0);
    for (const id of withBracket) {
      expect(ALL_BRACKETS_RULES.has(id) || id === 'matchupHardCounter', id).toBe(true);
    }
    expect(ALL_BRACKETS_RULES.has('matchupHardCounter')).toBe(false);
  });
});

describe('metaCoachingInputs sobre a partida real', () => {
  const match = referenceMatch();
  const player = match.players[0];
  const live = (t: { patchStart: number }) => ({ ...t, patchStart: 0 });

  const items = tinyItems(player.heroId);

  it('tabela de outro patch: sem confrontos e sem build', () => {
    const got = metaCoachingInputs({ matchups, items }, match, player, '6.00');
    expect(got.build).toBeNull();
    expect(got.threat?.hardestMatchups ?? []).toEqual([]);
  });

  it('tabela valendo: os confrontos dos inimigos chegam ao perfil de ameaça', () => {
    const got = metaCoachingInputs(
      { matchups: live(matchups) as MatchupTable, items: live(items) as ItemBuildTable },
      match,
      player,
      matchups.patch,
    );
    const enemies = new Set(match.players.filter((p) => p.isRadiant !== player.isRadiant).map((p) => p.heroId));
    expect(got.threat.hardestMatchups.length).toBeGreaterThan(0);
    for (const m of got.threat.hardestMatchups) expect(enemies.has(m.heroId)).toBe(true);
    // A build, quando sai, sai como média geral.
    if (got.build) expect(got.build.bracketIsPlayerSpecific).toBe(false);
  });

  it('sem tabela de itens (o app hoje): confrontos chegam, build não', () => {
    const got = metaCoachingInputs({ matchups: live(matchups) as MatchupTable, items: null }, match, player, matchups.patch);
    expect(got.build).toBeNull();
    expect(got.threat!.hardestMatchups.length).toBeGreaterThan(0);
  });

  it('tabelas ainda carregando (null): nada de build nem confronto', () => {
    const got = metaCoachingInputs(null, match, player, matchups.patch);
    expect(got.build).toBeNull();
    expect(got.threat?.hardestMatchups ?? []).toEqual([]);
  });
});

describe('matchupView — o quadro dos cinco inimigos', () => {
  const match = referenceMatch();
  const player = match.players[0];
  const live = { ...matchups, patchStart: 0 } as MatchupTable;

  it('tabela que não vale para a partida: null', () => {
    expect(matchupView(matchups, match, player, '6.00', 0.04)).toBeNull();
    expect(matchupView(null, match, player, matchups.patch, 0.04)).toBeNull();
  });

  it('só inimigos, do mais desfavorável ao mais favorável, delta contra o próprio herói', () => {
    const v = matchupView(live, match, player, matchups.patch, 0.04)!;
    const enemies = new Set(match.players.filter((p) => p.isRadiant !== player.isRadiant).map((p) => p.heroId));
    expect(v.rows.length).toBeGreaterThan(0);
    expect(v.rows.length).toBeLessThanOrEqual(5);
    for (const r of v.rows) {
      expect(enemies.has(r.heroId)).toBe(true);
      expect(r.delta).toBeCloseTo(r.winRate - v.heroWinRate, 10);
    }
    for (let i = 1; i < v.rows.length; i++) expect(v.rows[i].delta).toBeGreaterThanOrEqual(v.rows[i - 1].delta);
  });

  it('a marcação só afirma diferença quando o intervalo de Wilson exclui o herói', () => {
    const t = tinyMatchups();
    // Herói 1 contra 2 na faixa Crusader–Archon: 45 de 60 (75%), herói a 60% (120/200).
    const m = {
      ...match,
      startDateTime: 5000,
      players: [
        { ...player, heroId: 1, isRadiant: true, seasonRank: 35 },
        { ...player, heroId: 2, isRadiant: false },
      ],
    } as typeof match;
    const v = matchupView(t, m, m.players[0], '7.42a', 0.04)!;
    // 60 partidas < 150: o número aparece, a conclusão não.
    expect(v.rows[0].standing).toBe('LOW_SAMPLE');
  });
});

describe('matchupView — marcação por intervalo, com amostra grande', () => {
  it('HARD só no corte do cartão; BELOW e ABOVE só com o intervalo fora do herói; EVEN no resto', () => {
    const match = referenceMatch();
    const base = match.players[0];
    // Herói 1 a 50% na faixa Legend–Ancient; 2000 partidas contra cada inimigo.
    const pair = (wins1: number) => [0, 0, 0, 0, 2000, wins1, 0, 0];
    const t: MatchupTable = {
      ...tinyMatchups(),
      heroes: { '1': [0, 0, 0, 0, 10000, 5000, 0, 0] },
      pairs: { '1': { '2': pair(800), '3': pair(900), '4': pair(1000), '5': pair(1100) } },
    };
    const m = {
      ...match,
      startDateTime: 5000,
      players: [
        { ...base, heroId: 1, isRadiant: true, seasonRank: 55 },
        ...[2, 3, 4, 5].map((h) => ({ ...base, heroId: h, isRadiant: false })),
      ],
    } as typeof match;
    const v = matchupView(t, m, m.players[0], '7.42a', 0.04)!;
    expect(v.isPlayerSpecific).toBe(true);
    expect(v.rows.map((r) => [r.heroId, r.standing])).toEqual([
      [2, 'HARD'], // 40%: o melhor caso fica ~8 pontos abaixo
      [3, 'BELOW'], // 45%: abaixo com certeza, mas a menos de 4 pontos no melhor caso
      [4, 'EVEN'],
      [5, 'ABOVE'],
    ]);
  });
});

describe('tabela de itens gerada (src/data/itemBuilds.json, no app "em teste")', () => {
  it('mesmo patch da tabela de confrontos', () => {
    expect(itemBuilds.patch).toBe(matchups.patch);
    expect(itemBuilds.matches).toBeGreaterThan(1000);
  });

  it('todo item existe no catálogo do app (mesmos ids do mapper)', () => {
    const ids = new Set<number>();
    for (const c of Object.values(itemBuilds.cells)) for (const r of c.rows) ids.add(r[0]);
    for (const id of ids) expect(ITEMS_MAP[id], `item ${id}`).toBeDefined();
  });

  it('nenhum consumível ou componente de base entra como item de build', () => {
    const banned = ['item_branches', 'item_tango', 'item_tpscroll', 'item_ward_observer', 'item_flask', 'item_ultimate_orb'];
    const bannedIds = Object.values(ITEMS_MAP).filter((i) => banned.includes(i.name)).map((i) => i.id);
    expect(bannedIds.length).toBe(banned.length);
    for (const c of Object.values(itemBuilds.cells)) for (const r of c.rows) expect(bannedIds).not.toContain(r[0]);
  });

  it('só célula com 150+ jogadores e item com 150+ compras; a base cobre o que sobrou', () => {
    for (const c of Object.values(itemBuilds.cells)) {
      expect(c.n).toBeGreaterThanOrEqual(150);
      const perItem = new Map<number, number>();
      for (const r of c.rows) perItem.set(r[0], (perItem.get(r[0]) ?? 0) + r[2]);
      for (const n of perItem.values()) expect(n).toBeGreaterThanOrEqual(150);
      expect(c.base[0]).toBeGreaterThanOrEqual([...perItem.values()].reduce((a, b) => a + b, 0));
    }
  });
});

describe('buildView — o quadro "Build típica"', () => {
  const match = referenceMatch();
  const base = match.players[0];

  it('itens por compradores, em ordem de compra, com o minuto do jogador ou null', () => {
    const t = tinyItems(base.heroId);
    const m = { ...match, startDateTime: 5000 } as typeof match;
    const p = { ...base, position: 'POSITION_1', itemTimings: [{ itemId: 116, time: 19 * 60 + 30, isCoreItem: true }, { itemId: 116, time: 25 * 60, isCoreItem: true }] } as typeof base;
    const v = buildView(t, m, p, '7.42a')!;
    expect(v.players).toBe(400);
    // BKB (500 compradores, mediana 17) e Blink (160, minuto 12): em ordem de compra.
    expect(v.items.map((i) => i.itemId)).toEqual([1, 116]);
    expect(v.items[1]).toMatchObject({ itemId: 116, medianMin: 17, playerMin: 19 });
    expect(v.items[1].share).toBeCloseTo(500 / 400, 10);
    expect(v.items[0].playerMin).toBeNull();
  });

  it('tabela de outro patch, posição desconhecida ou célula ausente: null', () => {
    const t = tinyItems(base.heroId);
    const m = { ...match, startDateTime: 5000 } as typeof match;
    expect(buildView(t, m, { ...base, position: 'POSITION_1' } as typeof base, '6.00')).toBeNull();
    expect(buildView(t, m, { ...base, position: undefined, role: 'UNKNOWN' } as typeof base, '7.42a')).toBeNull();
    expect(buildView(t, m, { ...base, position: 'POSITION_4' } as typeof base, '7.42a')).toBeNull();
  });

  it('na tabela real: no máximo BUILD_VIEW_MAX_ITEMS, ordem de compra crescente', () => {
    const [key] = Object.keys(itemBuilds.cells);
    const [heroId, pos] = key.split(':');
    const p = { ...base, heroId: Number(heroId), position: `POSITION_${pos}`, itemTimings: [] } as typeof base;
    const v = buildView({ ...itemBuilds, patchStart: 0 }, match, p, itemBuilds.patch)!;
    expect(v.items.length).toBeGreaterThan(0);
    expect(v.items.length).toBeLessThanOrEqual(BUILD_VIEW_MAX_ITEMS);
    for (let i = 1; i < v.items.length; i++) expect(v.items[i].medianMin).toBeGreaterThanOrEqual(v.items[i - 1].medianMin);
  });
});
