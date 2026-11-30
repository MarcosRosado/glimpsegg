#!/usr/bin/env node
/**
 * Aceite da build própria (Fase 5 de docs/PLANO-OPENDOTA.md, critério escrito antes da medida).
 *
 * Estabilidade por metades: as tabelas `.gabarito/items/<patch>-even.json` e `-odd.json`
 * (gere antes com `build-item-table.cjs --half even` e `--half odd`) alimentam o
 * `computeBuildAdvice` DO APP para cada jogador do patch na coleta. Para cada veredito
 * (tipo + item) que uma metade emite, conta se a outra emite o mesmo. Passa com 70% ou mais
 * nos dois sentidos, no total. `COUNTER_PICK` fica fora (precisa de relatório de dano).
 *
 * Também relata a taxa de disparo por tipo com a tabela inteira (`.gabarito/items/<patch>.json`).
 *
 * O advisor e o mapper NÃO são copiados: vêm de `src/` pelo `runnerImport` do Vite.
 * Offline, sem token. Sai com código 1 se o critério não passa.
 *
 * Uso: node scripts/accept-item-builds.cjs [--patch 7.42a]
 *
 * MEDIDA DE 2026-11-30 (10.941 partidas de 7.42a, 109.378 jogadores): NÃO PASSOU, por pouco.
 * Par→ímpar 78,2%, ímpar→par 67,4%. MISSING 86,2% / 81,7%, GOOD 100% / 100%, LATE 88,4% /
 * 52,8%, OFF_META 55,2% / 48,8%. Com algum veredito pela tabela inteira: 20,3% dos jogadores.
 * (A primeira medida do dia, 36% e 32%, mediu uma tabela sem vitória nenhuma — ver o
 * `playerWon` de build-item-table.cjs.)
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { patchOf } = require('./lib/patches.cjs');

const PASS = 0.7;
const KINDS = ['LATE', 'MISSING', 'OFF_META', 'GOOD'];

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function load(file, ...names) {
  const vite = await import(pathToFileURL(require.resolve('vite', { paths: [process.cwd()] })).href);
  const { module: mod } = await vite.runnerImport(path.resolve(file), { configFile: false, logLevel: 'error' });
  return names.map((n) => mod[n]);
}

async function main() {
  const patch = arg('--patch', '7.42a');
  const gab = path.resolve('.gabarito');
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const even = read(path.join(gab, 'items', `${patch}-even.json`));
  const odd = read(path.join(gab, 'items', `${patch}-odd.json`));
  const full = read(path.join(gab, 'items', `${patch}.json`));
  const [mapOpenDotaMatch] = await load('src/services/openDotaMatch.ts', 'mapOpenDotaMatch');
  const [itemRowsFor] = await load('src/utils/metaTables.ts', 'itemRowsFor');
  const [computeBuildAdvice] = await load('src/utils/buildAdvisor.ts', 'computeBuildAdvice');

  const advise = (table, match, p) => {
    const cell = itemRowsFor(table, p.heroId, p.position);
    if (!cell) return null;
    const a = computeBuildAdvice({
      purchases: p.itemTimings,
      fullPurchase: cell.rows,
      threat: null,
      durationMin: match.durationSeconds / 60,
      bracketIsPlayerSpecific: false,
      baseline: cell.baseline,
    });
    return a ? new Set(a.verdicts.filter((v) => KINDS.includes(v.kind)).map((v) => `${v.kind}:${v.itemId}`)) : null;
  };

  const agree = { ab: [0, 0], ba: [0, 0] };
  const byKind = Object.fromEntries(KINDS.map((k) => [k, { ab: [0, 0], ba: [0, 0], fullPlayers: 0 }]));
  let players = 0, both = 0, fullCovered = 0;
  const dir = path.join(gab, 'matches');
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json.gz')) continue;
    let raw;
    try { raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f)))).od; } catch { continue; }
    if (!raw || patchOf(raw.patch, raw.start_time) !== patch) continue;
    const match = mapOpenDotaMatch(raw);
    if (!match) continue;
    for (const p of match.players) {
      if (!p.position || !p.itemTimings) continue;
      players++;
      const F = advise(full, match, p);
      if (F) {
        fullCovered++;
        const kinds = new Set([...F].map((v) => v.split(':')[0]));
        for (const k of kinds) byKind[k].fullPlayers++;
      }
      const A = advise(even, match, p);
      const B = advise(odd, match, p);
      if (!A || !B) continue;
      both++;
      for (const [X, Y, key] of [[A, B, 'ab'], [B, A, 'ba']]) {
        for (const v of X) {
          const hit = Y.has(v) ? 1 : 0;
          agree[key][0] += hit; agree[key][1] += 1;
          const k = byKind[v.split(':')[0]][key];
          k[0] += hit; k[1] += 1;
        }
      }
    }
  }

  const pct = ([a, b]) => (b ? `${(100 * a / b).toFixed(1)}% (${a}/${b})` : 'n/d');
  // `computeBuildAdvice` devolve null quando não há veredito nenhum: "com conselho" é isso.
  console.log(`${players} jogadores com posição e compras em ${patch}; com algum veredito (tabela inteira): ${pct([fullCovered, players])}`);
  console.log(`com conselho nas duas metades: ${both}`);
  console.log('\ntaxa de disparo por tipo (tabela inteira, por jogador):');
  for (const k of KINDS) console.log(`  ${k.padEnd(9)} ${pct([byKind[k].fullPlayers, players])}`);
  console.log('\nconcordância por tipo (par→ímpar · ímpar→par):');
  for (const k of KINDS) console.log(`  ${k.padEnd(9)} ${pct(byKind[k].ab)} · ${pct(byKind[k].ba)}`);
  const ab = agree.ab[1] ? agree.ab[0] / agree.ab[1] : 0;
  const ba = agree.ba[1] ? agree.ba[0] / agree.ba[1] : 0;
  const ok = ab >= PASS && ba >= PASS;
  console.log(`\nTOTAL: par→ímpar ${pct(agree.ab)} · ímpar→par ${pct(agree.ba)} — critério ${PASS * 100}% nos dois: ${ok ? 'PASSOU' : 'NÃO PASSOU'}`);
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e.message || e); process.exit(2); });
