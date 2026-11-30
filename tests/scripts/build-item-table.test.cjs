// `.cjs` com `globals: true`: describe/it/expect vem do ambiente (ver tests/CLAUDE.md).
const { buildItemIds, firstBuildPurchases, playerWon } = require('../../scripts/build-item-table.cjs');

// Recorte da forma de `/constants/items` da OpenDota.
const constants = {
  blink: { id: 1, components: null },
  aghanims_shard: { id: 609, components: null },
  black_king_bar: { id: 116, components: ['ogre_axe', 'mithril_hammer'] },
  recipe_black_king_bar: { id: 115, components: null },
  branches: { id: 16, components: null },
  ultimate_orb: { id: 24, components: null },
  pers: { id: 69, components: ['ring_of_health', 'void_stone'] },
  ward_dispenser: { id: 218, components: ['ward_observer', 'ward_sentry'] },
  great_famango: { id: 1234, components: ['famango'] },
};

describe('buildItemIds — o que conta como item de build', () => {
  const ids = buildItemIds(constants);
  it('item com receita e os comprados prontos da lista curta entram', () => {
    expect(ids.has(116)).toBe(true);
    expect(ids.has(1)).toBe(true); // Blink
    expect(ids.has(609)).toBe(true);
  });
  it('receita, componente, consumível e intermediário ficam de fora', () => {
    expect(ids.has(115)).toBe(false);
    expect(ids.has(16)).toBe(false);
    expect(ids.has(24)).toBe(false);
    expect(ids.has(69)).toBe(false);
    expect(ids.has(218)).toBe(false);
    expect(ids.has(1234)).toBe(false);
  });
});

describe('firstBuildPurchases — minuto da primeira compra', () => {
  const ids = new Set([116, 1]);
  it('fica a compra mais cedo, em minuto inteiro, e só item de build', () => {
    const got = firstBuildPurchases(
      [
        { itemId: 116, time: 1250 },
        { itemId: 116, time: 900 },
        { itemId: 16, time: 30 },
        { itemId: 1, time: -40 },
      ],
      ids,
    );
    expect([...got]).toEqual([
      [116, 15],
      [1, 0],
    ]);
  });
  it('sem compras, vazio', () => {
    expect(firstBuildPurchases(undefined, ids).size).toBe(0);
  });
});

describe('playerWon — a vitória sai do lado contra didRadiantWin', () => {
  it('Radiant vence quando didRadiantWin; Dire quando não', () => {
    expect(playerWon({ isRadiant: true }, { didRadiantWin: true })).toBe(true);
    expect(playerWon({ isRadiant: false }, { didRadiantWin: true })).toBe(false);
    expect(playerWon({ isRadiant: false }, { didRadiantWin: false })).toBe(true);
  });
  it('sem os campos, lança: foi o `isVictory` ausente que zerou a tabela inteira', () => {
    expect(() => playerWon({ isRadiant: true, isVictory: true }, {})).toThrow();
    expect(() => playerWon({}, { didRadiantWin: true })).toThrow();
  });
});
