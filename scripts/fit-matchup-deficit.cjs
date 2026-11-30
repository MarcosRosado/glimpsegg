#!/usr/bin/env node
/**
 * Taxa de disparo do `matchupHardCounter` (`MATCHUP_DEFICIT_MIN`, src/utils/insights/rules/
 * matchup.ts), POR FAIXA DE RANQUE.
 *
 * Para cada jogador com ranque das partidas do patch na coleta (`.gabarito/matches/`), pega o
 * pior dos cinco confrontos pela mesma conta do app — `matchupRowsFor` + `buildThreatProfile`,
 * carregados de `src/` pelo `runnerImport`, sem cópia — e conta em que fatia dos jogadores o
 * déficit passa de cada limiar candidato. Alvo do projeto: 5% a 15% em toda faixa.
 *
 * POR QUE POR FAIXA. A amostra parseada é quase toda Divine/Immortal, a faixa com MENOS
 * partidas por par na tabela (mediana 662, contra 1.800+ em Crusader–Ancient). Limite superior
 * de Wilson mais largo dispara menos; uma taxa só, no total, esconderia isso.
 *
 * Uso: node scripts/fit-matchup-deficit.cjs [--patch 7.42a]. Offline, sem token.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { patchOf } = require('./lib/patches.cjs');

const CANDIDATES = [0.03, 0.035, 0.04, 0.045, 0.05];

async function load(file) {
  const vite = await import(pathToFileURL(require.resolve('vite', { paths: [process.cwd()] })).href);
  return (await vite.runnerImport(path.resolve(file), { configFile: false, logLevel: 'error' })).module;
}

async function main() {
  const i = process.argv.indexOf('--patch');
  const patch = i >= 0 ? process.argv[i + 1] : '7.42a';
  const { mapOpenDotaMatch } = await load('src/services/openDotaMatch.ts');
  const { matchupRowsFor } = await load('src/utils/metaTables.ts');
  const { buildThreatProfile } = await load('src/utils/insights/threatProfile.ts');
  const { resolveBracket } = await load('src/utils/rankBracket.ts');
  const { MATCHUP_DEFICIT_MIN } = await load('src/utils/insights/rules/matchup.ts');
  const table = JSON.parse(fs.readFileSync('src/data/matchups.json', 'utf8'));
  if (table.patch !== patch) console.warn(`ATENÇÃO: a tabela é de ${table.patch}, a amostra de ${patch}`);

  const by = {};
  const dir = path.resolve('.gabarito/matches');
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json.gz')) continue;
    let raw;
    try { raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f)))).od; } catch { continue; }
    if (!raw || patchOf(raw.patch, raw.start_time) !== patch) continue;
    const match = mapOpenDotaMatch(raw);
    if (!match) continue;
    for (const p of match.players) {
      const { bracket, isPlayerSpecific } = resolveBracket(match, p);
      if (!isPlayerSpecific) continue;
      const enemies = match.players.filter((q) => q.isRadiant !== p.isRadiant).map((q) => q.heroId);
      const rows = matchupRowsFor(table, p.heroId, enemies, bracket);
      const t = buildThreatProfile(p, match, rows);
      const worst = t && t.hardestMatchups.length ? t.hardestMatchups[0].deficit : -1;
      for (const key of [bracket, 'TODAS']) {
        const b = (by[key] = by[key] || { n: 0, hits: CANDIDATES.map(() => 0) });
        b.n++;
        CANDIDATES.forEach((c, k) => { if (worst > c) b.hits[k]++; });
      }
    }
  }
  const order = ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL', 'TODAS'];
  console.log(`limiar no app: ${MATCHUP_DEFICIT_MIN * 100} pp\n`);
  console.log('faixa'.padEnd(17) + 'jogadores  ' + CANDIDATES.map((c) => `>${(c * 100).toFixed(1)}pp`.padStart(9)).join(''));
  for (const k of order) {
    const b = by[k];
    if (!b) continue;
    console.log(k.padEnd(17) + String(b.n).padStart(9) + '  ' + b.hits.map((h) => `${(100 * h / b.n).toFixed(1)}%`.padStart(9)).join(''));
  }
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
