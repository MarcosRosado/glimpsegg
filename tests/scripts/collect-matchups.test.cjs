// `.cjs` com `globals: true`: describe/it/expect vem do ambiente (ver tests/CLAUDE.md).
const { bracketIndex, usableRow, addMatch, emptyAgg, toAppTable, aggFromAppTable } = require('../../scripts/collect-matchups.cjs');

const row = (over = {}) => ({
  match_id: 10,
  start_time: 2_000_000_000,
  duration: 2400,
  radiant_win: true,
  avg_rank_tier: 55,
  radiant_team: [1, 2, 3, 4, 5],
  dire_team: [6, 7, 8, 9, 10],
  lobby_type: 7,
  game_mode: 22,
  ...over,
});

describe('usableRow — que linha de public_matches entra', () => {
  it('ranqueada All Draft completa entra', () => {
    expect(usableRow(row())).toBe(true);
  });
  it('linha recém-inserida (heróis em 0, duração 0, radiant_win false) fica de fora', () => {
    expect(usableRow(row({ duration: 0, radiant_win: false, radiant_team: [0, 0, 0, 0, 0], dire_team: [0, 0, 0, 0, 0] }))).toBe(false);
    expect(usableRow(row({ dire_team: [6, 7, 0, 9, 10] }))).toBe(false);
  });
  it('partida de menos de 10 min, outra fila ou outro modo fica de fora', () => {
    expect(usableRow(row({ duration: 599 }))).toBe(false);
    expect(usableRow(row({ lobby_type: 0 }))).toBe(false);
    expect(usableRow(row({ game_mode: 23 }))).toBe(false);
  });
});

describe('bracketIndex — espelha tierToBracket do app', () => {
  it('medalha para faixa', () => {
    expect(bracketIndex(15)).toBe(0);
    expect(bracketIndex(25)).toBe(0);
    expect(bracketIndex(31)).toBe(1);
    expect(bracketIndex(45)).toBe(1);
    expect(bracketIndex(52)).toBe(2);
    expect(bracketIndex(65)).toBe(2);
    expect(bracketIndex(75)).toBe(3);
    expect(bracketIndex(80)).toBe(3);
  });
  it('sem ranque', () => {
    expect(bracketIndex(null)).toBe(-1);
    expect(bracketIndex(0)).toBe(-1);
    expect(bracketIndex(5)).toBe(-1);
  });
});

describe('addMatch — o agregado', () => {
  it('par guardado pelo menor id, com as vitórias DELE, na faixa e no total', () => {
    const agg = emptyAgg();
    addMatch(agg, row({ radiant_win: false })); // Dire (6..10) venceu
    const cell = agg.pairs[1][6]; // 1 (Radiant) contra 6 (Dire)
    expect(cell[2 * 2]).toBe(1); // faixa 2 (Legend/Ancient)
    expect(cell[2 * 2 + 1]).toBe(0); // o 1 perdeu
    expect(cell[4 * 2]).toBe(1); // total
    expect(agg.heroes[6][2]).toEqual([1, 1]);
    expect(agg.heroes[1][2]).toEqual([1, 0]);
  });
  it('25 pares por partida, nenhum entre aliados', () => {
    const agg = emptyAgg();
    addMatch(agg, row());
    let pairs = 0;
    for (const [lo, byHi] of Object.entries(agg.pairs)) {
      for (const hi of Object.keys(byHi)) {
        pairs++;
        expect(Number(lo) <= 5).not.toBe(Number(hi) <= 5);
      }
    }
    expect(pairs).toBe(25);
  });
  it('sem ranque, conta só no total', () => {
    const agg = emptyAgg();
    addMatch(agg, row({ avg_rank_tier: null }));
    expect(agg.matches).toEqual([0, 0, 0, 0, 1]);
    const t = toAppTable(agg, { patch: '7.42a', patchStart: 1, fromStart: 1, toStart: 2, fromMatchId: 10, toMatchId: 10, generatedAt: 'x' });
    expect(t.matchesAll).toBe(1);
    expect(t.pairs[1][6]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('aggFromAppTable — semear a coleta com a tabela do app', () => {
  it('a tabela do app sai igual depois da ida e volta', () => {
    const agg = emptyAgg();
    addMatch(agg, row());
    addMatch(agg, row({ match_id: 11, avg_rank_tier: 75, radiant_win: false }));
    addMatch(agg, row({ match_id: 12, avg_rank_tier: null }));
    const meta = { patch: '7.42a', patchStart: 1, fromStart: 1, toStart: 2, fromMatchId: 10, toMatchId: 12, generatedAt: 'x' };
    const t = toAppTable(agg, meta);
    expect(toAppTable(aggFromAppTable(t), meta)).toEqual(t);
  });
  it('somar partida nova à semeadura dá o mesmo que colher tudo de uma vez', () => {
    const all = emptyAgg();
    const old = emptyAgg();
    const a = row({ match_id: 10 });
    const b = row({ match_id: 20, avg_rank_tier: 33, radiant_win: false, radiant_team: [1, 2, 3, 4, 11] });
    addMatch(all, a); addMatch(all, b);
    addMatch(old, a);
    const meta = { patch: '7.42a', patchStart: 1, fromStart: 1, toStart: 2, fromMatchId: 10, toMatchId: 20, generatedAt: 'x' };
    const seeded = aggFromAppTable(toAppTable(old, meta));
    addMatch(seeded, b);
    expect(toAppTable(seeded, meta)).toEqual(toAppTable(all, meta));
  });
});
