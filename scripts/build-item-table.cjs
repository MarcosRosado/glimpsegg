#!/usr/bin/env node
/**
 * Compras de item por herói × posição, a tabela que o `buildAdvisor` lê (Fase 5 do plano).
 *
 * DE ONDE VEM. Da base só-OpenDota que a coleta diária grava em `.gabarito/matches/`
 * (partidas parseadas, todas as faixas, maioria Divine e Immortal), cortada no patch pela hora
 * de início (`lib/patches.cjs`). Substitui o `itemFullPurchase` da STRATZ, que saiu em
 * 2026-11-19. Não há faixa de ranque aqui: a amostra não sustenta o corte, então o app rotula
 * a build como média geral (`bracketIsPlayerSpecific: false`).
 *
 * O MAPPER NÃO É COPIADO. Cada partida passa pelo `mapOpenDotaMatch` do app (`runnerImport`,
 * como em `accept-phase1.cjs`): as compras saem com o mesmo id e o mesmo tempo que o app vê na
 * partida do jogador. Uma segunda leitura do `purchase_log` aqui poderia divergir em silêncio.
 *
 * O QUE É ITEM DE BUILD. O `buildAdvisor` trata como build todo item que estiver na tabela,
 * então a tabela não pode ter componente nem consumível (senão "faltou Ramo de Ferro" vira
 * conselho). Regra: item com receita (`components` na constante da OpenDota), mais a lista
 * curta de itens comprados prontos que não têm receita (`BUY_ONLY_BUILD_ITEMS`). Componente
 * caro como Ultimate Orb ou Reaver fica de fora mesmo sendo comprado sozinho às vezes.
 *
 * LINHA. `[itemId, minuto, partidas, vitórias]`, com o minuto da PRIMEIRA compra do item
 * naquela partida (o advisor também olha a primeira compra do jogador). Célula com menos de
 * `MIN_CELL_ROWS` jogadores não sai, e item com menos de `MIN_ITEM_ROWS` compras na célula
 * também não: abaixo disso nenhuma janela chega ao piso de 150 do advisor. O corte não mexe
 * na linha de base, que vai pronta em `base` (ver `computeBuildAdvice`).
 *
 * `--half even|odd` grava só as partidas de id par ou ímpar, para o aceite por metades
 * (`accept-item-builds.cjs`, critério na Fase 5 de docs/PLANO-OPENDOTA.md).
 *
 * SAÍDA: `.gabarito/items/<patch>[-<metade>].json`; com `--app`, também `src/data/itemBuilds.json`,
 * a tabela que o app embarca. A medida de 2026-11-30 NÃO passou no aceite (78% e 67% de
 * concordância entre metades, critério 70% nos dois); a build entrou no app assim mesmo, POR DECISÃO DO
 * DONO, rotulada "em teste" e atualizada a cada release (`npm run meta:refresh`). O critério
 * não mudou: o aceite roda a cada atualização e o resultado fica no log.
 *
 * Uso: node scripts/build-item-table.cjs [--patch 7.42a] [--half even|odd] [--app]
 * Offline, sem token. Precisa de `.gabarito/opendota-constants-items-*.json` (constantes de
 * item da OpenDota; o mais recente vale).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { patchOf, PATCH_742_START, PATCH_742A_START } = require('./lib/patches.cjs');

const PATCH_STARTS = { '7.42': PATCH_742_START, '7.42a': PATCH_742A_START };
const MIN_CELL_ROWS = 150;
/** Comprados prontos, sem receita, e que são build de verdade. */
const BUY_ONLY_BUILD_ITEMS = ['blink', 'aghanims_shard'];
/**
 * Têm receita mas não são build: consumível (famango, dispenser de ward) ou componente
 * intermediário que quase sempre vira outro item (Perseverance, Oblivion Staff, Buckler,
 * Headdress, Ring of Basilius). Conferido pela lista que `--list-items` imprime.
 */
const NOT_BUILD = ['ward_dispenser', 'great_famango', 'greater_famango', 'pers', 'oblivion_staff', 'buckler', 'headdress', 'ring_of_basilius'];
/** Item com menos compras que isto na célula não gera veredito nenhum no advisor (piso 150). */
const MIN_ITEM_ROWS = 150;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/** Ids de item de build a partir das constantes da OpenDota. Pura, testada. */
function buildItemIds(constants) {
  const ids = new Set();
  for (const [key, it] of Object.entries(constants)) {
    if (!it || typeof it.id !== 'number' || key.startsWith('recipe_') || NOT_BUILD.includes(key)) continue;
    const hasRecipe = Array.isArray(it.components) && it.components.length > 0;
    if (hasRecipe || BUY_ONLY_BUILD_ITEMS.includes(key)) ids.add(it.id);
  }
  return ids;
}

/**
 * O jogador venceu? O `MatchPlayer` do mapper NÃO tem `isVictory` (esse campo é do resumo da
 * lista de partidas, `PlayerMatchSummary`): ler `p.isVictory` dava `undefined` e zerou as
 * vitórias de toda a tabela na primeira versão (2026-11-30), sem erro nenhum — `.cjs` não passa
 * pelo `tsc`. A vitória sai do lado do jogador contra `didRadiantWin`. Pura, testada.
 */
function playerWon(p, match) {
  if (typeof match?.didRadiantWin !== 'boolean' || typeof p?.isRadiant !== 'boolean') {
    throw new Error('partida sem didRadiantWin/isRadiant: o mapper mudou?');
  }
  return p.isRadiant === match.didRadiantWin;
}

/** Primeira compra de cada item de build, em minutos (piso 0). Pura, testada. */
function firstBuildPurchases(itemTimings, buildIds) {
  const first = new Map();
  for (const t of itemTimings || []) {
    if (!buildIds.has(t.itemId)) continue;
    const min = Math.max(0, Math.floor(t.time / 60));
    const prev = first.get(t.itemId);
    if (prev === undefined || min < prev) first.set(t.itemId, min);
  }
  return first;
}

async function loadMapper() {
  const vite = await import(pathToFileURL(require.resolve('vite', { paths: [process.cwd()] })).href);
  const { module: mod } = await vite.runnerImport(path.resolve('src/services/openDotaMatch.ts'), {
    configFile: false,
    logLevel: 'error',
  });
  return mod.mapOpenDotaMatch;
}

async function main() {
  const root = process.cwd();
  const patch = arg('--patch', '7.42a');
  const half = arg('--half', null);
  const gab = path.join(root, '.gabarito');
  const constFile = fs.readdirSync(gab).filter((f) => /^opendota-constants-items-.*\.json$/.test(f)).sort().pop();
  if (!constFile) throw new Error('faltam as constantes de item em .gabarito/opendota-constants-items-<data>.json');
  const constants = JSON.parse(fs.readFileSync(path.join(gab, constFile), 'utf8'));
  const buildIds = buildItemIds(constants);
  const mapOpenDotaMatch = await loadMapper();

  const cells = new Map();
  let matches = 0, minStart = Infinity, maxStart = 0;
  const dir = path.join(gab, 'matches');
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json.gz')) continue;
    let raw;
    try { raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f)))).od; } catch { continue; }
    if (!raw || patchOf(raw.patch, raw.start_time) !== patch) continue;
    if (half && (Number(raw.match_id) % 2 === 0) !== (half === 'even')) continue;
    const match = mapOpenDotaMatch(raw);
    if (!match) continue;
    matches++;
    minStart = Math.min(minStart, raw.start_time); maxStart = Math.max(maxStart, raw.start_time);
    for (const p of match.players) {
      if (!p.position || !p.itemTimings) continue;
      const won = playerWon(p, match);
      const key = `${p.heroId}:${p.position.replace('POSITION_', '')}`;
      const cell = cells.get(key) || { n: 0, w: 0, items: new Map() };
      cells.set(key, cell);
      cell.n += 1;
      if (won) cell.w += 1;
      for (const [itemId, min] of firstBuildPurchases(p.itemTimings, buildIds)) {
        const byMin = cell.items.get(itemId) || new Map();
        cell.items.set(itemId, byMin);
        const slot = byMin.get(min) || [0, 0];
        slot[0] += 1;
        if (won) slot[1] += 1;
        byMin.set(min, slot);
      }
    }
  }

  const out = {};
  let kept = 0, rowsKept = 0;
  for (const [key, cell] of [...cells].sort()) {
    if (cell.n < MIN_CELL_ROWS) continue;
    // A linha de base do advisor é a soma de TODAS as linhas da célula (vitória ponderada por
    // compra). Ela vai pronta em `base`, antes do corte, para o corte não mudar o número.
    const rows = [];
    let baseN = 0, baseW = 0;
    for (const [itemId, byMin] of [...cell.items].sort((a, b) => a[0] - b[0])) {
      let total = 0;
      for (const [n, w] of byMin.values()) { total += n; baseN += n; baseW += w; }
      if (total < MIN_ITEM_ROWS) continue;
      for (const [min, [n, w]] of [...byMin].sort((a, b) => a[0] - b[0])) rows.push([itemId, min, n, w]);
    }
    out[key] = { n: cell.n, w: cell.w, base: [baseN, baseW], rows };
    kept++; rowsKept += cell.n;
  }
  const allRows = [...cells.values()].reduce((s, c) => s + c.n, 0);
  const allWins = [...cells.values()].reduce((s, c) => s + c.w, 0);
  // Conferência que teria pegado o bug do `isVictory`: a vitória dos jogadores tem de ficar
  // perto de 50% (metade dos dez vence). Fora de 40–60%, a leitura de vitória está errada.
  if (allRows > 0 && (allWins / allRows < 0.4 || allWins / allRows > 0.6)) {
    throw new Error(`vitória dos jogadores em ${(100 * allWins / allRows).toFixed(1)}%: leitura de vitória errada`);
  }
  console.log(`vitória dos jogadores: ${(100 * allWins / allRows).toFixed(1)}% (esperado perto de 50%)`);
  const table = {
    version: 1,
    patch,
    patchStart: PATCH_STARTS[patch],
    source: 'OpenDota, partidas parseadas da coleta (todas as faixas)',
    window: { fromStart: minStart, toStart: maxStart },
    generatedAt: new Date().toISOString(),
    matches,
    cells: out,
  };
  const target = path.join(gab, 'items', half ? `${patch}-${half}.json` : `${patch}.json`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(table) + '\n');
  if (process.argv.includes('--app') && !half) {
    const appPath = path.join(root, 'src', 'data', 'itemBuilds.json');
    fs.writeFileSync(appPath, JSON.stringify(table) + '\n');
    console.log(`tabela do app: ${path.relative(root, appPath)}`);
  }

  console.log(`${matches} partidas de ${patch}${half ? ` (metade ${half})` : ''}; ${buildIds.size} itens de build`);
  console.log(`células herói × posição: ${cells.size}, com ${MIN_CELL_ROWS}+ jogadores: ${kept} (${(100 * rowsKept / allRows).toFixed(1)}% dos jogadores)`);
  console.log(`${path.relative(root, target)} (${(fs.statSync(target).size / 1024).toFixed(0)} KB)`);
  if (process.argv.includes('--list-items')) {
    const names = Object.entries(constants).filter(([, it]) => it && buildIds.has(it.id)).map(([k]) => k).sort();
    console.log(names.join(' '));
  }
}

module.exports = { buildItemIds, firstBuildPurchases, playerWon, MIN_CELL_ROWS, MIN_ITEM_ROWS, BUY_ONLY_BUILD_ITEMS, NOT_BUILD };

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
