#!/usr/bin/env node
/**
 * Gera `tools/minimap-calibration/wards.js`: a nuvem de wards reais de um patch, que a
 * ferramenta de calibragem desenha por cima da arte para afinar a escala.
 *
 * De onde: as partidas parseadas da coleta diária (`.gabarito/matches/`, fora do git),
 * cortadas no patch pela hora de início (`scripts/lib/patches.cjs`). Cada observer e sentry
 * de `obs_log`/`sen_log` entra na célula inteira mais próxima (o espaço 64..192 da API); o
 * arquivo guarda só `[x, y, quantas]` por célula — posição agregada, sem partida nem jogador.
 *
 * Por que script (.js) e não JSON: a ferramenta abre do disco (file://), e o navegador
 * bloqueia fetch() de arquivo local; um <script src> carrega.
 *
 * Uso (da raiz): node tools/minimap-calibration/build-wards.cjs [--patch 7.42a] [--max 4000]
 * `--max` limita às N partidas mais recentes do patch (padrão 4000: ~350 mil wards, ~150 KB).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { patchOf } = require('../../scripts/lib/patches.cjs');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function main() {
  const patch = arg('--patch', '7.42a');
  const max = Number(arg('--max', 4000));
  const dir = path.resolve('.gabarito/matches');
  if (!fs.existsSync(dir)) throw new Error('sem .gabarito/matches/: rodar da raiz do repositório, com a coleta');

  // Nome do arquivo é o id da partida: ordem decrescente = mais recentes primeiro.
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json.gz')).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
  const bins = new Map();
  let matches = 0;
  for (const f of files) {
    if (matches >= max) break;
    let m;
    try { m = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f)))).od; } catch { continue; }
    if (!m || patchOf(m.patch, m.start_time) !== patch) continue;
    matches++;
    for (const p of m.players || []) {
      for (const w of [...(p.obs_log || []), ...(p.sen_log || [])]) {
        if (typeof w.x !== 'number' || typeof w.y !== 'number') continue;
        const key = `${Math.round(w.x)},${Math.round(w.y)}`;
        bins.set(key, (bins.get(key) || 0) + 1);
      }
    }
  }
  if (matches === 0) throw new Error(`nenhuma partida de ${patch} na coleta`);
  const wards = [...bins].map(([k, n]) => k.split(',').map(Number).concat(n));
  const payload = { patch, matches, generatedAt: new Date().toISOString(), wards };
  const out = path.join(__dirname, 'wards.js');
  fs.writeFileSync(
    out,
    `// Gerado por build-wards.cjs — não editar à mão. Wards de ${matches} partidas de ${patch}.\n` +
      `window.CALIB_WARDS = ${JSON.stringify(payload)};\n`,
  );
  const total = wards.reduce((s, w) => s + w[2], 0);
  console.log(`${total} wards de ${matches} partidas de ${patch}, ${wards.length} células → ${path.relative(process.cwd(), out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
}

try { main(); } catch (e) { console.error(e.message || e); process.exit(1); }
