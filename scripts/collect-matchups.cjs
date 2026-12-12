#!/usr/bin/env node
/**
 * Confrontos herói × herói do patch, por faixa de ranque, a partir de `public_matches`.
 *
 * POR QUE ESTA FONTE. A rota `/heroes/{id}/matchups` da OpenDota só olha partida parseada:
 * medido em 2026-11-30, o maior confronto do Anti-Mage tinha 74 jogos e a mediana 23, abaixo do
 * `MATCHUP_MIN_SAMPLE` (150) do app. A tabela `public_matches` do `/explorer` tem toda partida
 * pública — ~1 milhão por dia, 46% ranqueadas em All Draft — com os dez heróis, o vencedor e o
 * ranque médio. É a única métrica de meta em que a OpenDota passa o que a STRATZ entregava
 * (Fase 5 de docs/PLANO-OPENDOTA.md).
 *
 * O QUE ENTRA. `lobby_type = 7` (ranqueada) e `game_mode = 22` (All Draft), os dez heróis
 * preenchidos e `duration` de 10 min ou mais. A linha recém-inserida chega com os heróis em 0,
 * `duration` 0 e `radiant_win: false` — contar essa linha puxaria o Dire para cima. A partida de
 * menos de 10 min é abandono ou desconexão na maior parte, e o resultado dela não diz nada sobre
 * o confronto. `avg_rank_tier` (medalha × 10 + estrelas) decide a faixa; sem ranque, a partida
 * só entra no total.
 *
 * PAGINAÇÃO. Por `match_id` decrescente a partir do topo, até a primeira partida que começou
 * antes da virada do patch (`lib/patches.cjs`). Filtrar por `start_time` no SQL dá timeout no
 * explorer; o índice é o `match_id`.
 *
 * SAÍDA.
 *  - `.gabarito/matchups/<patch>.json`: o agregado cru (régua interna, fora do git).
 *  - `src/data/matchups.json`: a tabela que o app embarca, regravada inteira a cada execução
 *    (derivada — não editar à mão). Formato no cabeçalho de `src/utils/matchupTable.ts`.
 *
 * CUSTO. Uma chamada ao explorer por página (`--page`, padrão 20.000 linhas ranqueadas), e
 * cada chamada ao explorer desconta **10** do saldo do dia, não 1 (medido em 2026-12-11: 2.475
 * → 2.465 numa consulta só, falhada inclusive). Os ~6 dias de 7.42a de 2026-11-30 couberam em
 * 56 páginas de 50.000; em 2026-12-11, com ~17 dias, páginas de 40.000 davam timeout no
 * explorer (em timeout a página encolhe 30%, até 10.000), as de 20.000 cobriam ~1,5 h de
 * partidas, e o patch inteiro pediria ~300 páginas (~3.000 de saldo, mais que um dia). O
 * limite sem chave é 3.000 por dia, dividido com a coleta diária; as chamadas saem com 10,5 s
 * de intervalo (o explorer gasta 10 do saldo do minuto também).
 *
 * RETOMADA. O estado vai para `.gabarito/matchups/<patch>.partial.json` a cada página, com o
 * cursor. Parou (cota, queda da OpenDota, `--max-calls`)? Rodar de novo continua dali, com o
 * mesmo topo de janela. A tabela do app só é regravada quando a janela fecha: meia janela seria
 * meta dos dias mais recentes sem aviso na tela. `--restart` descarta o ponto de retomada.
 *
 * SEMEADURA (`--seed-app`). Em vez de repaginar o patch inteiro, parte da tabela commitada e
 * colhe só as partidas de `match_id` acima do `window.toMatchId` dela. Fica de fora a partida de
 * id abaixo desse que ainda não estava em `public_matches` (ou estava sem heróis) quando a
 * tabela foi gerada — as que terminaram nos minutos depois dela, uma fração mínima. A faixa
 * "todas" de herói e de par e a vitória do Radiant da parte semeada não voltam da tabela do app
 * (ver `aggFromAppTable`); nenhuma das duas sai na tabela nova.
 *
 * Uso: node scripts/collect-matchups.cjs [--patch 7.42a] [--page 20000] [--max-calls 200] [--reserve 500] [--gap 10]
 *      node scripts/collect-matchups.cjs --seed-app      (só acima da tabela commitada; retoma)
 *      node scripts/collect-matchups.cjs --restart       (descarta o ponto de retomada)
 *      node scripts/collect-matchups.cjs --emit-only     (regrava a tabela do app do agregado)
 */
const fs = require('fs');
const path = require('path');
const { PATCH_742_START, PATCH_742A_START } = require('./lib/patches.cjs');

const PATCH_STARTS = { '7.42': PATCH_742_START, '7.42a': PATCH_742A_START };
const BRACKETS = ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL'];
const MIN_DURATION_S = 600;
const EXPLORER = 'https://api.opendota.com/api/explorer?sql=';

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const PATCH = arg('--patch', '7.42a');
const PAGE = Number(arg('--page', 20000));
const MAX_CALLS = Number(arg('--max-calls', 200));
const EMIT_ONLY = process.argv.includes('--emit-only');
const SEED_APP = process.argv.includes('--seed-app');
const RESTART = process.argv.includes('--restart');

/** Medalha (1..8) -> índice da faixa; espelha `tierToBracket` de src/utils/rankBracket.ts. */
function bracketIndex(avgRankTier) {
  if (typeof avgRankTier !== 'number' || avgRankTier <= 0) return -1;
  const tier = Math.floor(avgRankTier / 10);
  if (tier <= 0) return -1;
  if (tier <= 2) return 0;
  if (tier <= 4) return 1;
  if (tier <= 6) return 2;
  return 3;
}

/** A linha serve? Pura, testada em tests/scripts/collect-matchups.test.cjs. */
function usableRow(r) {
  if (!r || r.lobby_type !== 7 || r.game_mode !== 22) return false;
  if (!(r.duration >= MIN_DURATION_S)) return false;
  const teams = [r.radiant_team, r.dire_team];
  return teams.every((t) => Array.isArray(t) && t.length === 5 && t.every((h) => Number.isInteger(h) && h > 0));
}

/**
 * Soma uma partida no agregado. Par guardado uma vez, pelo menor id: `[n, vitórias do menor]`
 * por faixa, com a faixa 4 = todas (inclusive sem ranque).
 */
function addMatch(agg, r) {
  const b = bracketIndex(r.avg_rank_tier);
  const slots = b >= 0 ? [b, 4] : [4];
  const sides = [
    { heroes: r.radiant_team, won: r.radiant_win === true },
    { heroes: r.dire_team, won: r.radiant_win === false },
  ];
  for (const s of slots) {
    agg.radiantWins[s] += r.radiant_win ? 1 : 0;
    agg.matches[s] += 1;
  }
  for (const side of sides) {
    for (const h of side.heroes) {
      const row = agg.heroes[h] || (agg.heroes[h] = BRACKETS.map(() => [0, 0]).concat([[0, 0]]));
      for (const s of slots) { row[s][0] += 1; if (side.won) row[s][1] += 1; }
    }
  }
  for (const a of r.radiant_team) {
    for (const d of r.dire_team) {
      const lo = Math.min(a, d), hi = Math.max(a, d);
      const loWon = lo === a ? r.radiant_win === true : r.radiant_win === false;
      const byLo = agg.pairs[lo] || (agg.pairs[lo] = {});
      const cell = byLo[hi] || (byLo[hi] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      for (const s of slots) { cell[s * 2] += 1; if (loWon) cell[s * 2 + 1] += 1; }
    }
  }
}

function emptyAgg() {
  return { matches: [0, 0, 0, 0, 0], radiantWins: [0, 0, 0, 0, 0], heroes: {}, pairs: {} };
}

/** Saldo do dia abaixo disto para a coleta: a rotina diária e o app dividem a mesma cota. */
const DAY_RESERVE = Number(arg('--reserve', 500));
/** Menor página aceita quando o explorer dá timeout (a página encolhe 30% a cada timeout). */
const MIN_PAGE = 10000;
/**
 * Intervalo mínimo entre chamadas. O explorer desconta 10 do saldo do MINUTO também (o 429 da
 * rotina de 2026-12-11 mostrava "saldo minuto -9"), e o minuto tem 60: seis chamadas por minuto.
 * `--gap <s>` alarga. Em 2026-12-11 o banco do explorer caiu três vezes depois de ~20 páginas
 * seguidas (521/522, "the database system is not yet accepting connections"); não dá para saber
 * se a carga era nossa, mas o intervalo maior não custa cota.
 */
const CALL_GAP_MS = Math.max(10500, Number(arg('--gap', 10)) * 1000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCallAt = 0;

/**
 * Uma página. Devolve `{ rows, page }`: em timeout do explorer a página encolhe e a mesma
 * consulta é repetida menor, até `MIN_PAGE`.
 */
async function queryPage(buildSql, page) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = lastCallAt + CALL_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCallAt = Date.now();
    const res = await fetch(EXPLORER + encodeURIComponent(buildSql(page)));
    // Resposta de erro da Cloudflare (521, 503) vem sem o cabeçalho, e `Number(null)` é 0: sem
    // esta guarda, a primeira queda da OpenDota parava a coleta como "saldo do dia em 0".
    const leftHeader = res.headers.get('x-rate-limit-remaining-day');
    const left = leftHeader == null ? NaN : Number(leftHeader);
    if (Number.isFinite(left) && left < DAY_RESERVE) {
      throw new Error(`saldo do dia da OpenDota em ${left} (reserva ${DAY_RESERVE}); retomar depois da virada da cota`);
    }
    if (res.status === 429) { await sleep(60000); continue; }
    const body = await res.json().catch(() => null);
    // O timeout do explorer volta como HTTP 400 com `{ err, rows: [] }`: `rows` vazio aí não é
    // "acabaram as partidas". Em 2026-12-11 esse corpo encerrou a paginação na 1ª página e
    // regravou a tabela do app vazia.
    if (body && !body.err && Array.isArray(body.rows)) return { rows: body.rows, page };
    const err = body && body.err ? String(body.err) : `HTTP ${res.status}`;
    if (/timeout/i.test(err) && page > MIN_PAGE) page = Math.max(MIN_PAGE, Math.floor(page * 0.7));
    console.error(`  explorer falhou (${err}), tentativa ${attempt + 1}${/timeout/i.test(err) ? `, página agora ${page}` : ''}`);
    await sleep(15000 * (attempt + 1));
  }
  throw new Error('explorer não respondeu');
}

/** Tabela do app: sem a faixa "todas" (o app soma), só o que ele lê. */
function toAppTable(agg, meta) {
  return {
    version: 1,
    patch: meta.patch,
    patchStart: meta.patchStart,
    source: 'OpenDota public_matches: ranqueada, All Draft, 10 min ou mais',
    window: { fromStart: meta.fromStart, toStart: meta.toStart, fromMatchId: meta.fromMatchId, toMatchId: meta.toMatchId },
    generatedAt: meta.generatedAt,
    brackets: BRACKETS,
    matches: agg.matches.slice(0, 4),
    matchesAll: agg.matches[4],
    heroes: Object.fromEntries(Object.entries(agg.heroes).map(([h, rows]) => [h, rows.slice(0, 4).flat()])),
    pairs: Object.fromEntries(Object.entries(agg.pairs).map(([lo, byHi]) => [
      lo,
      Object.fromEntries(Object.entries(byHi).map(([hi, c]) => [hi, c.slice(0, 8)])),
    ])),
  };
}

/**
 * O inverso de `toAppTable`, para semear a coleta com a tabela commitada (`--seed-app`). O que
 * a tabela do app não guarda volta como aproximação que NÃO sai na tabela nova: a faixa "todas"
 * de herói e de par vira a soma das quatro faixas (sem as partidas sem ranque), e a vitória do
 * Radiant fica zerada — a conferência de ~50% passa a valer só para a parte colhida agora.
 * `matches[4]` é o `matchesAll` exato.
 */
function aggFromAppTable(t) {
  const agg = emptyAgg();
  agg.matches = [...t.matches.slice(0, 4), t.matchesAll];
  for (const [h, flat] of Object.entries(t.heroes)) {
    const rows = [0, 1, 2, 3].map((i) => [flat[i * 2], flat[i * 2 + 1]]);
    rows.push([rows.reduce((s, r) => s + r[0], 0), rows.reduce((s, r) => s + r[1], 0)]);
    agg.heroes[h] = rows;
  }
  for (const [lo, byHi] of Object.entries(t.pairs)) {
    agg.pairs[lo] = {};
    for (const [hi, c] of Object.entries(byHi)) {
      let n = 0, w = 0;
      for (let i = 0; i < 4; i++) { n += c[i * 2]; w += c[i * 2 + 1]; }
      agg.pairs[lo][hi] = [...c.slice(0, 8), n, w];
    }
  }
  return agg;
}

/** Escrita atômica: o ponto de retomada nunca fica pela metade se o processo cair no meio. */
function writeAtomic(file, text) {
  fs.writeFileSync(file + '.tmp', text);
  fs.renameSync(file + '.tmp', file);
}

async function main() {
  const root = process.cwd();
  const rawDir = path.join(root, '.gabarito', 'matchups');
  const rawPath = path.join(rawDir, `${PATCH}.json`);
  const partialPath = path.join(rawDir, `${PATCH}.partial.json`);
  const appPath = path.join(root, 'src', 'data', 'matchups.json');
  const patchStart = PATCH_STARTS[PATCH];
  if (!patchStart) throw new Error(`patch sem virada conhecida: ${PATCH}`);
  fs.mkdirSync(rawDir, { recursive: true });

  let raw;
  if (EMIT_ONLY) {
    raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
  } else {
    // Estado da coleta, regravado a cada página: a execução que para (cota, queda da OpenDota,
    // `--max-calls`) continua do mesmo cursor na próxima, com o mesmo topo de janela.
    let st;
    if (RESTART && fs.existsSync(partialPath)) fs.unlinkSync(partialPath);
    if (fs.existsSync(partialPath)) {
      st = JSON.parse(fs.readFileSync(partialPath, 'utf8'));
      if (st.patch !== PATCH) throw new Error(`ponto de retomada é de ${st.patch}, não de ${PATCH}`);
      console.log(`  retomando: ${st.pages} páginas já colhidas, cursor ${st.cursor}, ${st.used} partidas novas${st.seed ? `, semeada da tabela de ${st.seed.generatedAt}` : ''}`);
    } else {
      st = {
        patch: PATCH, patchStart, cursor: null, lowerId: null, pages: 0, seen: 0, used: 0,
        minStart: null, maxStart: 0, minId: null, maxId: 0, seed: null,
        agg: emptyAgg(), check: { matches: [0, 0, 0, 0, 0], radiantWins: [0, 0, 0, 0, 0] },
      };
      if (SEED_APP) {
        const t = JSON.parse(fs.readFileSync(appPath, 'utf8'));
        if (t.patch !== PATCH || t.patchStart !== patchStart) throw new Error(`a tabela do app é de ${t.patch}; --seed-app só serve no mesmo patch`);
        if (!t.window || !(t.window.toMatchId > 0)) throw new Error('a tabela do app não traz window.toMatchId; sem ele a semeadura contaria partida duas vezes');
        st.agg = aggFromAppTable(t);
        st.lowerId = t.window.toMatchId;
        st.minStart = t.window.fromStart; st.minId = t.window.fromMatchId;
        st.maxStart = t.window.toStart; st.maxId = t.window.toMatchId;
        st.seed = { generatedAt: t.generatedAt, toMatchId: t.window.toMatchId, matchesAll: t.matchesAll };
        console.log(`  semeada com a tabela do app (${t.matchesAll} partidas, até a ${t.window.toMatchId}); colhendo só acima dela`);
      }
    }

    const cols = 'match_id, start_time, duration, radiant_win, avg_rank_tier, radiant_team, dire_team, lobby_type, game_mode';
    let page = PAGE, calls = 0, done = false;
    while (calls < MAX_CALLS) {
      const where = ['lobby_type = 7', 'game_mode = 22'];
      if (st.cursor) where.push(`match_id < ${st.cursor}`);
      if (st.lowerId) where.push(`match_id > ${st.lowerId}`);
      let rows;
      try {
        ({ rows, page } = await queryPage((n) => `select ${cols} from public_matches where ${where.join(' and ')} order by match_id desc limit ${n}`, page));
      } catch (e) {
        console.error(`  ${e.message}`);
        break;
      }
      calls++;
      if (!rows.length) { done = true; break; }
      let reachedStart = false;
      for (const r of rows) {
        st.seen++;
        if (typeof r.start_time === 'number' && r.start_time < patchStart) { reachedStart = true; continue; }
        if (!usableRow(r)) continue;
        addMatch(st.agg, r);
        const b = bracketIndex(r.avg_rank_tier);
        for (const s of b >= 0 ? [b, 4] : [4]) { st.check.matches[s]++; if (r.radiant_win) st.check.radiantWins[s]++; }
        st.used++;
        st.minStart = st.minStart == null ? r.start_time : Math.min(st.minStart, r.start_time);
        st.maxStart = Math.max(st.maxStart, r.start_time);
        st.minId = st.minId == null ? r.match_id : Math.min(st.minId, r.match_id);
        st.maxId = Math.max(st.maxId, r.match_id);
      }
      st.cursor = rows[rows.length - 1].match_id;
      st.pages++;
      writeAtomic(partialPath, JSON.stringify(st));
      const last = new Date(rows[rows.length - 1].start_time * 1000).toISOString();
      console.log(`  página ${st.pages}: ${rows.length} linhas, até ${last}, ${st.used} partidas novas`);
      if (reachedStart) { done = true; break; }
    }
    if (!done) {
      // Sem a janela inteira, nada vai para a tabela do app: meia janela seria meta só dos dias
      // mais recentes, sem aviso na tela.
      console.warn(`  PARCIAL: ${st.pages} páginas, cursor ${st.cursor}. Ponto de retomada em ${path.relative(root, partialPath)}; rodar de novo para continuar (a tabela do app não mudou)`);
      process.exitCode = 2;
      return;
    }
    // Nada usado: não regrava nem o agregado nem a tabela do app (seriam trocados por vazio).
    if (st.agg.matches[4] === 0) throw new Error('nenhuma partida usada; tabelas anteriores mantidas');
    raw = {
      meta: {
        patch: PATCH, patchStart, generatedAt: new Date().toISOString(), calls: st.pages, seen: st.seen, used: st.used,
        complete: true, seed: st.seed, check: st.check,
        fromStart: st.minStart, toStart: st.maxStart, fromMatchId: st.minId, toMatchId: st.maxId,
      },
      agg: st.agg,
    };
    writeAtomic(rawPath, JSON.stringify(raw));
    fs.unlinkSync(partialPath);
  }

  const { agg, meta } = raw;
  // Vale também para `--emit-only`: um agregado vazio em disco (o da falha de 2026-12-11) não
  // pode virar a tabela do app.
  if (!(agg.matches[4] > 0)) throw new Error('agregado sem partida; tabela do app mantida');
  fs.mkdirSync(path.dirname(appPath), { recursive: true });
  fs.writeFileSync(appPath, JSON.stringify(toAppTable(agg, meta)) + '\n');

  // Conferências que transformam linha suja em número visível.
  const pct = (a, b) => (b ? (100 * a / b).toFixed(2) + '%' : 'n/d');
  const check = meta.check || agg;
  console.log(`\n${agg.matches[4]} partidas de ${meta.patch}, ${new Date(meta.fromStart * 1000).toISOString()} a ${new Date(meta.toStart * 1000).toISOString()}${meta.seed ? ` (${meta.seed.matchesAll} da tabela de ${meta.seed.generatedAt} + ${meta.used} novas)` : ''}`);
  console.log('por faixa:', BRACKETS.map((b, i) => `${b} ${agg.matches[i]}`).join(' · '), `· todas ${agg.matches[4]}`);
  console.log(`vitória do Radiant${meta.seed ? ' nas partidas novas' : ''} (esperado perto de 50%):`, BRACKETS.map((b, i) => pct(check.radiantWins[i], check.matches[i])).join(' · '));
  const cells = [];
  for (const byHi of Object.values(agg.pairs)) for (const c of Object.values(byHi)) cells.push(c);
  for (let i = 0; i < 4; i++) {
    const ns = cells.map((c) => c[i * 2]).sort((a, b) => a - b);
    const q = (p) => ns[Math.floor(p * (ns.length - 1))];
    console.log(`  ${BRACKETS[i]}: ${ns.length} pares, mediana ${q(0.5)}, p10 ${q(0.1)}, com 150+ ${pct(ns.filter((n) => n >= 150).length, ns.length)}`);
  }
  console.log(`tabela do app: ${path.relative(root, appPath)} (${(fs.statSync(appPath).size / 1024).toFixed(0)} KB)`);
}

module.exports = { bracketIndex, usableRow, addMatch, emptyAgg, toAppTable, aggFromAppTable, MIN_DURATION_S };

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
