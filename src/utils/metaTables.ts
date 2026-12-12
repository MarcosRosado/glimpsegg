import { buildThreatProfile, MATCHUP_MIN_SAMPLE, type MatchupRow, type ThreatProfile } from './insights/threatProfile';
import { wilsonLowerBound, wilsonUpperBound } from './insights/wilson';
import { computeBuildAdvice, type BuildAdvice, type ItemFullPurchaseRow } from './buildAdvisor';
import { effectivePosition, resolveBracket, type RankBracketBasic } from './rankBracket';
import type { RuleId } from './insights/types';
import type { MatchDetails, MatchPlayer } from '../types/dota';

/**
 * As tabelas de meta da Fase 5 de docs/PLANO-OPENDOTA.md: confrontos herói × herói e compras de
 * item por herói × posição. Substituem o `heroVsHeroMatchup` e o `itemFullPurchase` da STRATZ,
 * que saíram em 2026-11-19.
 *
 * As tabelas são GERADAS e não se editam à mão:
 *  - `src/data/matchups.json` por `scripts/collect-matchups.cjs`, de `public_matches` da
 *    OpenDota (ranqueada, All Draft, 10 min ou mais), POR FAIXA DE RANQUE. No app.
 *  - `src/data/itemBuilds.json` por `scripts/build-item-table.cjs --app`, das partidas
 *    parseadas da coleta, TODAS AS FAIXAS juntas. Não passou no aceite por metades
 *    (`scripts/accept-item-builds.cjs`) e está no app "em teste", por decisão do dono
 *    (2026-11-30); o aceite roda de novo a cada `npm run meta:refresh`.
 *
 * Tudo aqui é puro: recebe a tabela já carregada e devolve as linhas no formato que o motor
 * já lia. Quem carrega é `hooks/useMetaTables.ts`, sob demanda.
 */

/** Ordem das faixas nas tabelas; espelha `BRACKETS` de `scripts/collect-matchups.cjs`. */
export const META_BRACKETS = ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL'] as const;

export interface MetaTableHeader {
  version: number;
  /** Patch de letra, no formato de `CURRENT_GAME_PATCH` ("7.42a"). */
  patch: string;
  /** Unix (s) da virada do patch, a mesma de `scripts/lib/patches.cjs`. */
  patchStart: number;
  source: string;
  window: { fromStart: number; toStart: number };
  generatedAt: string;
}

export interface MatchupTable extends MetaTableHeader {
  brackets: string[];
  /** Partidas por faixa, na ordem de `brackets`. */
  matches: number[];
  /** Todas as partidas, inclusive sem ranque. */
  matchesAll: number;
  /** heroId -> [n, vitórias] por faixa, achatado (8 números). */
  heroes: Record<string, number[]>;
  /** menor heroId -> maior heroId -> [n, vitórias do MENOR] por faixa, achatado (8 números). */
  pairs: Record<string, Record<string, number[]>>;
}

export interface ItemBuildCell {
  /** Jogadores da célula e vitórias deles. */
  n: number;
  w: number;
  /**
   * Soma de TODAS as compras de item de build da célula, [compras, vitórias], antes do corte
   * de item raro. É a linha de base do `computeBuildAdvice` (vitória ponderada por compra).
   */
  base: [number, number];
  /** [itemId, minuto da primeira compra, partidas, vitórias] */
  rows: number[][];
}

export interface ItemBuildTable extends MetaTableHeader {
  matches: number;
  /** "heroId:posição" (posição 1..5) -> célula. Só célula com 150+ jogadores. */
  cells: Record<string, ItemBuildCell>;
}

/**
 * A tabela vale para esta partida? Só se a partida começou depois da virada do patch da
 * tabela E o patch atual do jogo ainda é o dela. A segunda condição existe porque a tabela
 * não sabe quando o patch dela ACABA: num patch novo, partida nova cairia na tabela velha.
 * Com o patch atual diferente, a tabela some inteira — inclusive para partida antiga do
 * patch dela, o que é perda aceitável perto de mostrar meta de outro patch.
 */
export function metaTableApplies(
  table: Pick<MetaTableHeader, 'patch' | 'patchStart'> | null | undefined,
  matchStartSec: number | null | undefined,
  currentPatch: string,
): boolean {
  if (!table || typeof matchStartSec !== 'number' || !Number.isFinite(matchStartSec)) return false;
  return matchStartSec >= table.patchStart && currentPatch === table.patch;
}

function bracketSlots(bracket: RankBracketBasic): number[] {
  const i = (META_BRACKETS as readonly string[]).indexOf(bracket);
  // 'ALL' e 'UNCALIBRATED' somam as quatro faixas: é a "média geral" que a UI rotula.
  return i >= 0 ? [i] : [0, 1, 2, 3];
}

/**
 * Confrontos do herói contra cada um dos `enemyIds`, na faixa pedida, no formato
 * `MatchupRow` que `buildThreatProfile` lê. Inimigo sem par na tabela fica de fora; o piso de
 * amostra é do consumidor (`MATCHUP_MIN_SAMPLE`).
 */
export function matchupRowsFor(
  table: MatchupTable,
  heroId: number,
  enemyIds: number[],
  bracket: RankBracketBasic,
): MatchupRow[] | null {
  const slots = bracketSlots(bracket);
  const heroRow = table.heroes[String(heroId)];
  if (!heroRow) return null;
  let heroN = 0, heroW = 0;
  for (const s of slots) { heroN += heroRow[s * 2]; heroW += heroRow[s * 2 + 1]; }
  if (heroN === 0) return null;
  const heroWinRate = heroW / heroN;

  const rows: MatchupRow[] = [];
  for (const enemy of enemyIds) {
    if (enemy === heroId) continue;
    const lo = Math.min(heroId, enemy), hi = Math.max(heroId, enemy);
    const cell = table.pairs[String(lo)]?.[String(hi)];
    if (!cell) continue;
    let n = 0, loWins = 0;
    for (const s of slots) { n += cell[s * 2]; loWins += cell[s * 2 + 1]; }
    if (n === 0) continue;
    const wins = lo === heroId ? loWins : n - loWins;
    rows.push({ heroId2: enemy, winsAverage: wins / n, winCount: wins, matchCount: n, heroWinRate });
  }
  return rows;
}

/**
 * Linhas de compra da célula herói × posição, no formato que `computeBuildAdvice` lê, e a
 * linha de base que vai pronta. `null` quando a célula não existe (menos de 150 jogadores):
 * o advisor então não roda, e a seção some — nunca cai em célula vizinha.
 */
export function itemRowsFor(
  table: ItemBuildTable,
  heroId: number,
  position: string | undefined,
): { rows: ItemFullPurchaseRow[]; baseline: { purchases: number; wins: number } } | null {
  const pos = /^POSITION_([1-5])$/.exec(position ?? '')?.[1];
  if (!pos) return null;
  const cell = table.cells[`${heroId}:${pos}`];
  if (!cell || cell.rows.length === 0) return null;
  return {
    rows: cell.rows.map(([itemId, timeMin, matchCount, winCount]) => ({ itemId, timeMin, matchCount, winCount })),
    baseline: { purchases: cell.base[0], wins: cell.base[1] },
  };
}

/**
 * Regras cujo texto leva `{bracket}` e cujo número sai da tabela de ITENS — todas as faixas
 * juntas. Para elas a UI tem de dizer "média geral" mesmo quando o jogador tem ranque; só o
 * confronto (`matchupHardCounter`) é por faixa. Um teste confere que esta lista mais o
 * confronto cobrem toda chave com `{bracket}` dos dicionários.
 */
export const ALL_BRACKETS_RULES: ReadonlySet<RuleId> = new Set<RuleId>([
  'buildItemLate',
  'buildItemMissing',
  'buildItemOffMeta',
  'buildItemGood',
  'matchupCounterItem',
  'compositeBurstNoDispel',
]);

/**
 * O que o motor de coaching recebe das tabelas para um jogador: o perfil de ameaça com os
 * confrontos da faixa dele e o conselho de build da célula herói × posição. Cada metade some
 * sozinha quando a tabela dela não vale para a partida (`metaTableApplies`) ou não tem a
 * célula — o perfil de ameaça continua, porque o resto dele sai da própria partida.
 */
export function metaCoachingInputs(
  tables: { matchups: MatchupTable | null; items: ItemBuildTable | null } | null,
  match: MatchDetails,
  player: MatchPlayer,
  currentPatch: string,
): { threat: ThreatProfile; build: BuildAdvice | null } {
  const start = match.startDateTime;
  const enemies = match.players.filter((p) => p.isRadiant !== player.isRadiant).map((p) => p.heroId);

  const matchupRows = tables && metaTableApplies(tables.matchups, start, currentPatch)
    ? matchupRowsFor(tables.matchups, player.heroId, enemies, resolveBracket(match, player).bracket)
    : null;
  const threat = buildThreatProfile(player, match, matchupRows);

  const cell = tables && metaTableApplies(tables.items, start, currentPatch)
    ? itemRowsFor(tables.items, player.heroId, effectivePosition(player))
    : null;
  const build = cell
    ? computeBuildAdvice({
        purchases: player.itemTimings,
        fullPurchase: cell.rows,
        threat,
        durationMin: match.durationSeconds / 60,
        // A tabela de itens junta todas as faixas: a UI tem de dizer "média geral".
        bracketIsPlayerSpecific: false,
        baseline: cell.baseline,
      })
    : null;
  return { threat, build };
}

/** Como o quadro de confrontos marca cada inimigo. */
export type MatchupStanding =
  /** Mesmo critério do cartão `matchupHardCounter`: déficit acima de `MATCHUP_DEFICIT_MIN`. */
  | 'HARD'
  /** O intervalo de Wilson do confronto fica todo abaixo do herói, mas sem chegar ao corte. */
  | 'BELOW'
  /** O intervalo fica todo acima do winrate do herói. */
  | 'ABOVE'
  /** O intervalo contém o winrate do herói: a diferença pode ser ruído. */
  | 'EVEN'
  /** Menos de `MATCHUP_MIN_SAMPLE` partidas: o número aparece, a conclusão não. */
  | 'LOW_SAMPLE';

export interface MatchupViewRow {
  heroId: number;
  winRate: number;
  matchCount: number;
  /** winRate - heroWinRate, em fração. */
  delta: number;
  standing: MatchupStanding;
}

export interface MatchupView {
  bracket: RankBracketBasic;
  isPlayerSpecific: boolean;
  heroWinRate: number;
  /** Do confronto mais desfavorável ao mais favorável; inimigo sem par na tabela fica de fora. */
  rows: MatchupViewRow[];
}

/**
 * O quadro "matchups desta partida": o jogador contra cada um dos cinco inimigos, na faixa
 * dele. A cor da tela só sai de `standing`, e `standing` só afirma diferença quando o
 * intervalo de Wilson do confronto não contém o winrate do herói — nenhum limiar novo aqui
 * além do corte do cartão, que já tem taxa de disparo medida (`MATCHUP_DEFICIT_MIN`).
 * `null` quando a tabela não vale para a partida ou não tem o herói.
 */
export function matchupView(
  table: MatchupTable | null | undefined,
  match: MatchDetails,
  player: MatchPlayer,
  currentPatch: string,
  deficitMin: number,
): MatchupView | null {
  if (!table || !metaTableApplies(table, match.startDateTime, currentPatch)) return null;
  const { bracket, isPlayerSpecific } = resolveBracket(match, player);
  const enemies = match.players.filter((p) => p.isRadiant !== player.isRadiant).map((p) => p.heroId);
  const rows = matchupRowsFor(table, player.heroId, enemies, bracket);
  if (!rows || rows.length === 0) return null;
  const heroWinRate = rows[0].heroWinRate;
  const out: MatchupViewRow[] = rows.map((r) => {
    const lower = wilsonLowerBound(r.winCount, r.matchCount);
    const upper = wilsonUpperBound(r.winCount, r.matchCount);
    let standing: MatchupStanding;
    if (r.matchCount < MATCHUP_MIN_SAMPLE) standing = 'LOW_SAMPLE';
    else if (heroWinRate - upper > deficitMin) standing = 'HARD';
    else if (upper < heroWinRate) standing = 'BELOW';
    else if (lower > heroWinRate) standing = 'ABOVE';
    else standing = 'EVEN';
    return { heroId: r.heroId2, winRate: r.winsAverage, matchCount: r.matchCount, delta: r.winsAverage - heroWinRate, standing };
  });
  out.sort((a, b) => a.delta - b.delta);
  return { bracket, isPlayerSpecific, heroWinRate, rows: out };
}

export interface BuildViewItem {
  itemId: number;
  /** Fração dos jogadores da célula que compraram o item. */
  share: number;
  /** Minuto mediano da primeira compra, entre quem comprou. */
  medianMin: number;
  /** Minuto da primeira compra do jogador desta partida; `null` = não comprou. */
  playerMin: number | null;
}

export interface BuildView {
  /** Jogadores da célula herói × posição. */
  players: number;
  items: BuildViewItem[];
}

/** Itens mostrados no quadro "Build típica". */
export const BUILD_VIEW_MAX_ITEMS = 8;

/**
 * O quadro "Build típica": os itens que mais jogadores daquele herói e posição compram, em
 * ordem de compra (minuto mediano), e quando o jogador desta partida comprou cada um.
 *
 * É DESCRITIVO de propósito: frequência e minuto, nada de winrate por item. Winrate de item
 * tem viés de duração (quem fecha o 6º item é quem chegou ao fim do jogo), e o julgamento —
 * atrasado, faltou, fora do meta — já é do `computeBuildAdvice`, com intervalo e piso de
 * amostra. Sem limiar novo: entra o que tem mais compradores, até `BUILD_VIEW_MAX_ITEMS`.
 * `null` quando a tabela não vale para a partida ou não tem a célula.
 */
export function buildView(
  table: ItemBuildTable | null | undefined,
  match: MatchDetails,
  player: MatchPlayer,
  currentPatch: string,
): BuildView | null {
  if (!table || !metaTableApplies(table, match.startDateTime, currentPatch)) return null;
  const pos = /^POSITION_([1-5])$/.exec(effectivePosition(player) ?? '')?.[1];
  const cell = pos ? table.cells[`${player.heroId}:${pos}`] : undefined;
  if (!cell || cell.rows.length === 0) return null;

  const byItem = new Map<number, Array<[number, number]>>();
  for (const [itemId, min, n] of cell.rows) {
    const list = byItem.get(itemId) ?? [];
    list.push([min, n]);
    byItem.set(itemId, list);
  }
  const firstBuy = new Map<number, number>();
  for (const t of player.itemTimings ?? []) {
    const min = Math.max(0, Math.floor(t.time / 60));
    const prev = firstBuy.get(t.itemId);
    if (prev === undefined || min < prev) firstBuy.set(t.itemId, min);
  }

  const items: BuildViewItem[] = [...byItem].map(([itemId, mins]) => {
    mins.sort((a, b) => a[0] - b[0]);
    const buyers = mins.reduce((s, [, n]) => s + n, 0);
    let acc = 0;
    let medianMin = mins[mins.length - 1][0];
    for (const [min, n] of mins) {
      acc += n;
      if (acc >= buyers / 2) { medianMin = min; break; }
    }
    return { itemId, share: buyers / cell.n, medianMin, playerMin: firstBuy.get(itemId) ?? null };
  });
  items.sort((a, b) => b.share - a.share || a.itemId - b.itemId);
  const top = items.slice(0, BUILD_VIEW_MAX_ITEMS).sort((a, b) => a.medianMin - b.medianMin || b.share - a.share);
  return { players: cell.n, items: top };
}
