/**
 * Ajuste da CHANCE DE VITORIA da aba de partida (`src/utils/winProbability.ts`).
 *
 *   node scripts/fit-win-probability.cjs          ajusta, valida, mede o piso das lutas e confere o app
 *   node scripts/fit-win-probability.cjs --json   so o bloco para colar em WIN_PROBABILITY_MODEL
 *
 * O MODELO é o mesmo da referencia de contribuicao do Glint (`lib/impact.cjs`, peca 1):
 * P(Radiant vence | vantagem de ouro, vantagem de xp, minuto), logistica com o peso de cada
 * vantagem variando com o minuto. As entradas e o ajuste sao importados de la. O que este script
 * NAO faz é mexer na regua do Glint: o `.gabarito/impact/wp-model.json` e o
 * `build-impact-reference.cjs` ficam como estao (mudar os pesos de la mudaria o alvo do Glint, e
 * isso pede um setimo congelamento). Aqui o ajuste é outro, para outra coisa: a curva da tela.
 *
 * TUDO ABAIXO FOI FIXADO ANTES DA PRIMEIRA EXECUCAO (2026-12-16):
 *
 *  1. DIVISAO POR PARTIDA, NO TEMPO. Ajuste: 7.41 e 7.42 (partidas que comecaram antes da virada
 *     da 7.42a, `lib/patches.cjs`). Validacao: 7.42a inteira. É o teste mais duro disponivel e o
 *     que o app enfrenta de verdade: os pesos ficam parados enquanto o patch muda. Partida inteira
 *     de um lado so; nenhum minuto da mesma partida cai nos dois.
 *  2. ENTRADAS. So os minutos em que `radiant_gold_adv` e `radiant_xp_adv` tem numero finito, do
 *     minuto 0 ate o primeiro buraco. Minuto sem xp NAO vira "xp empatado" (o mapper do app
 *     preenche 0 no grafico de vantagem; a chance nao usa esse 0).
 *  3. ACEITE, medido com os pesos ARREDONDADOS que vao para o app (6 algarismos):
 *       A1. log loss da validacao abaixo da constante e abaixo do modelo so de ouro com peso fixo;
 *       A2. calibracao: em toda faixa de 10 pontos de chance prevista com 500 minutos ou mais, a
 *           diferenca entre prevista e observada fica em ate 3 pontos;
 *       A3. a mesma conta DENTRO de cada faixa de minuto (0–9, 10–19, 20–29, 30–39, 40+), com
 *           200 minutos ou mais por faixa de chance, fica em ate 5 pontos. A tela mostra a curva
 *           minuto a minuto: calibrar so no total esconderia um fim de jogo descalibrado.
 *     Escolha: vai para o app o reajuste se passar em A1–A3 e o log loss dele na validacao nao for
 *     pior que o dos pesos ajustados so em 7.41 (os da regua do Glint, refeitos aqui na mesma
 *     conta). Se o reajuste nao passar, nada vai para o app.
 *  4. PISO DAS LUTAS MARCADAS. Uma luta entra no grafico se a chance da Radiant mudou pelo menos
 *     o piso na janela dela. Janela = a mesma da atribuicao do Glint: do minuto `floor(start/60)`
 *     ao `ceil(end/60)`, luta do pre-jogo comecando no 0, e a luta seguinte comecando onde a
 *     anterior parou. Piso = o quantil de |variacao| que dispara em 10% das lutas DO AJUSTE (meio
 *     do alvo de 5% a 15% que o projeto usa para rotulo), arredondado para cima em 0,005. A taxa
 *     na validacao sai impressa ao lado. A janela é de minutos inteiros: a variacao inclui o farm
 *     daquele minuto, entao a tela diz "a chance mudou durante a luta", nunca "a luta valeu X".
 *  5. PARIDADE COM O APP: carrega `src/utils/winProbability.ts` pelo `runnerImport` do Vite e
 *     confere, partida a partida da validacao, a serie de chance e as lutas marcadas.
 *
 * DECIDIDO DEPOIS DA PRIMEIRA EXECUCAO (2026-12-16, log `.gabarito/logs/fit-win-probability-
 * 2026-12-16.log`). A forma herdada da regua do Glint (peso de cada vantagem = polinomio de grau 2
 * em tau) passou em A1 e A2 e FALHOU em A3: nos minutos 0–9 da 7.42a a curva fica perto demais de
 * 50% (prevista 0,74 -> observada 0,80; 0,26 -> 0,19), pior faixa 6,9 pontos. O diagnostico SO no
 * ajuste (log `...-run2.log`, metade par x impar do match_id, sem olhar a 7.42a) mostrou o mesmo nos
 * minutos 0–9 (5,1 e 7,5 pontos): é a FORMA, nao a mudanca de patch. Por isso, e so por isso:
 *
 *  6. FORMAS CANDIDATAS, fixadas antes de ajustar qualquer uma, todas continuas no minuto (degrau
 *     por faixa criaria salto falso de chance na fronteira). O peso da vantagem de ouro e o da de
 *     xp sao, cada um, combinacao de uma base de tempo:
 *       poly2  [1, tau, tau^2]                 a forma herdada (linha de base)
 *       poly3  [1, tau, tau^2, tau^3]
 *       early  [1, tau, tau^2, exp(-minuto/5)]  termo que pesa so nos primeiros minutos
 *     tau = min(minuto, 60)/30; intercepto constante nas tres.
 *  7. ESCOLHA SO NO AJUSTE: para cada forma, a pior faixa de minuto de A3 nas duas metades (ajuste
 *     numa, medida na outra). Vence a menor; a ate 0,5 ponto da menor, a de menos termos. A
 *     validacao na 7.42a roda UMA vez sobre a escolhida — é a SEGUNDA olhada nesse conjunto (a
 *     primeira foi a da forma herdada), e o resultado diz isso. Mesmo aceite (A1–A3, mesmos
 *     tetos). Se falhar, nao ha terceira forma: volta ao dono.
 *
 * RESULTADO DA REGRA 7 (log `...-run3.log`): a pior faixa no ajuste foi decidida pela de 40+
 * minutos, de pouca amostra (7.617 partidas de dois dias), e nao pelos minutos 0–9 — poly3 e early
 * corrigiram o comeco no ajuste (1,9 a 4,4 pontos, contra 5,1 a 7,5 da poly2), mas ficaram a 0,2
 * ponto acima na pior faixa. A regra escolheu a poly2, que ja tinha falhado; nao houve segunda
 * olhada na 7.42a. Voltou ao dono.
 *
 *  8. DECISAO DO DONO (2026-12-16): "Curva a partir do min 10". A tela mostra a chance so do
 *     minuto 10 em diante, o trecho que passou na 7.42a. A forma e os pesos sao os da poly2, sem
 *     mudar nada; o que muda é o dominio mostrado. O aceite passa a ser medido nesse dominio
 *     (A1–A3 so com minutos >= 10), e o resultado do dominio inteiro continua impresso ao lado,
 *     com a falha dos minutos 0–9. O piso das lutas sai pela mesma regra 4, so sobre as lutas
 *     cuja janela comeca no minuto 10 ou depois (luta antes disso nao é marcada). Nao é excecao ao
 *     criterio: é a saida que o projeto preve quando o aceite cai, mudar o que a tela mostra.
 *
 * O QUE O MODELO NAO VE, declarado na tela: draft, itens, torres, barracks, Roshan, buyback.
 * Por isso a curva nao chega a 0 nem a 100 no fim (o empurrao ate o trono nao aparece em ouro
 * nem xp), e com vantagem zero ela fica na media geral (~51,5% para a Radiant), em qualquer draft.
 *
 *  9. MODO MEDIDO (2026-12-16, depois do aceite): toda partida do gabarito é ranqueada em All
 *     Pick (`game_mode` 22, `lobby_type` 7) — o coletor so guarda essas. Turbo tem outro ritmo de
 *     ouro e xp por minuto, e os pesos dependem do minuto. O bloco leva os modos encontrados
 *     (`measuredGameModes`, `measuredLobbyTypes`) e o app so mostra a curva neles
 *     (`winProbabilityApplies`). Modo novo so entra medido.
 *
 * Totalmente offline: le `.gabarito/pairs/` e `.gabarito/matches/`, uma partida por vez, e guarda
 * so as series de vantagem e as janelas de luta. Rodar da raiz.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { fitLogistic, sigmoid, dot } = require('./lib/impact.cjs');

/** Bases de tempo das formas candidatas (regra 6). Mesma conta em src/utils/winProbability.ts. */
const TAU_CAP_MIN = 60;
const FORMS = {
  poly2: (m) => { const t = Math.min(m, TAU_CAP_MIN) / 30; return [1, t, t * t]; },
  poly3: (m) => { const t = Math.min(m, TAU_CAP_MIN) / 30; return [1, t, t * t, t * t * t]; },
  early: (m) => { const t = Math.min(m, TAU_CAP_MIN) / 30; return [1, t, t * t, Math.exp(-m / 5)]; },
};
const FORM_TIE = 0.005;
/** Regra 8: primeiro minuto que a tela mostra. */
const SHOW_FROM_MINUTE = 10;
/** [1, g*base..., x*base...], vantagens em milhares. Para poly2 é exatamente o `wpFeatures`. */
function featuresOf(form, goldAdv, xpAdv, minute) {
  const b = FORMS[form](minute);
  const g = goldAdv / 1000;
  const x = xpAdv / 1000;
  return [1, ...b.map((v) => g * v), ...b.map((v) => x * v)];
}
const { patchOf } = require('./lib/patches.cjs');

const ROOT = path.join(process.cwd(), '.gabarito');
const JSON_ONLY = process.argv.includes('--json');
const log = (...a) => { if (!JSON_ONLY) console.log(...a); };

const TRAIN_PATCHES = new Set(['7.41', '7.42']);
const TEST_PATCH = '7.42a';
const CAL_MAX_GAP = 0.03;
const CAL_MIN_ROWS = 500;
const BAND_MAX_GAP = 0.05;
const BAND_MIN_ROWS = 200;
const MINUTE_BANDS = [[0, 10], [10, 20], [20, 30], [30, 40], [40, Infinity]];
const FIGHT_TARGET_RATE = 0.1;
const FIGHT_FLOOR_STEP = 0.005;
const CHECK_MINUTES = [10, 20, 30];

/** Minutos com ouro e xp numericos, do 0 ate o primeiro buraco (regra 2). */
function finitePrefix(g, x) {
  if (!Array.isArray(g) || !Array.isArray(x)) return 0;
  const n = Math.min(g.length, x.length);
  let t = 0;
  while (t < n && Number.isFinite(g[t]) && Number.isFinite(x[t])) t++;
  return t;
}

const modes = new Set();
const lobbies = new Set();
function loadMatches() {
  const out = [];
  const seen = new Set();
  for (const dir of ['pairs', 'matches']) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith('.json.gz'));
    } catch {
      continue;
    }
    for (const n of names) {
      let od;
      try {
        od = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, dir, n))).toString('utf-8')).od;
      } catch {
        continue;
      }
      if (!od || seen.has(od.match_id) || typeof od.radiant_win !== 'boolean') continue;
      const patch = patchOf(od.patch, od.start_time);
      if (!patch) continue;
      const T = finitePrefix(od.radiant_gold_adv, od.radiant_xp_adv);
      if (T < 2) continue;
      seen.add(od.match_id);
      modes.add(od.game_mode);
      lobbies.add(od.lobby_type);
      const nPlayers = Array.isArray(od.players) ? od.players.length : 0;
      out.push({
        id: od.match_id,
        patch,
        start: od.start_time,
        y: od.radiant_win ? 1 : 0,
        // Crus, como o mapper do app recebe (a paridade passa exatamente isto).
        gold: od.radiant_gold_adv,
        xp: od.radiant_xp_adv,
        T,
        // O mesmo filtro do `mapTeamfights` do app: jogadores alinhados e inicio/fim numericos.
        fights: (Array.isArray(od.teamfights) ? od.teamfights : [])
          .filter((f) => Array.isArray(f?.players) && f.players.length === nPlayers && typeof f.start === 'number' && typeof f.end === 'number')
          .map((f) => ({ start: f.start, end: f.end }))
          .sort((a, b) => a.start - b.start),
      });
    }
  }
  return out;
}

const rowsOf = (matches, form = 'poly2') => {
  const rows = [];
  for (const m of matches) for (let t = 0; t < m.T; t++) rows.push({ f: featuresOf(form, m.gold[t], m.xp[t], t), y: m.y, minute: t });
  return rows;
};
const clampP = (p) => Math.min(1 - 1e-9, Math.max(1e-9, p));
const logLoss = (rows, w) => -rows.reduce((s, r) => { const p = clampP(sigmoid(dot(w, r.f))); return s + (r.y ? Math.log(p) : Math.log(1 - p)); }, 0) / rows.length;
const round6 = (w) => w.map((v) => Number(v.toPrecision(6)));

/** Maior diferenca prevista x observada entre faixas de 10 pontos com `minRows` ou mais. */
function calibration(rows, w, minRows) {
  const bins = Array.from({ length: 10 }, () => ({ p: 0, y: 0, n: 0 }));
  for (const r of rows) {
    const p = sigmoid(dot(w, r.f));
    const b = bins[Math.min(9, Math.floor(p * 10))];
    b.p += p; b.y += r.y; b.n++;
  }
  let worst = 0;
  const shown = [];
  for (const b of bins) {
    if (b.n < minRows) continue;
    const gap = Math.abs(b.p / b.n - b.y / b.n);
    worst = Math.max(worst, gap);
    shown.push(`${(b.p / b.n).toFixed(2)}->${(b.y / b.n).toFixed(2)} (${b.n})`);
  }
  return { worst, shown };
}

/** A serie de chance da Radiant de uma partida, com os pesos dados (so o prefixo finito). */
const seriesOf = (w, m, form) => Array.from({ length: m.T }, (_, t) => sigmoid(dot(w, featuresOf(form, m.gold[t], m.xp[t], t))));

/** Janelas de luta, regra 4 — a mesma conta de `attribute` em `lib/impact.cjs`. */
function fightSwings(P, fights) {
  const T = P.length;
  const out = [];
  let lastEnd = -1;
  for (const f of fights) {
    const a = Math.max(Math.floor(f.start / 60), lastEnd, 0);
    const b = Math.min(Math.ceil(f.end / 60), T - 1);
    if (b <= a) continue;
    lastEnd = b;
    out.push({ start: f.start, end: f.end, fromMinute: a, toMinute: b, delta: P[b] - P[a] });
  }
  return out;
}

function quantile(sorted, q) {
  if (!sorted.length) return NaN;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}

async function checkAppParity(test, block) {
  let mod;
  try {
    const root = process.env.GLIMPSE_ROOT || path.resolve(__dirname, '..');
    const vite = await import(pathToFileURL(require.resolve('vite', { paths: [root] })).href);
    ({ module: mod } = await vite.runnerImport(path.join(root, 'src/utils/winProbability.ts'), { configFile: false, root }));
  } catch (e) {
    log(`  nao consegui carregar src/utils/winProbability.ts: ${e.message}`);
    return false;
  }
  const app = mod.WIN_PROBABILITY_MODEL;
  const same = app.form === block.form && app.showFromMinute === block.showFromMinute &&
    JSON.stringify(app.measuredGameModes) === JSON.stringify(block.measuredGameModes) &&
    JSON.stringify(app.measuredLobbyTypes) === JSON.stringify(block.measuredLobbyTypes) && JSON.stringify(app.weights) === JSON.stringify(block.weights) && app.fightSwingFloor === block.fightSwingFloor;
  log(`  pesos e piso no app: ${same ? 'iguais aos deste ajuste' : 'DIFERENTES — cole o bloco do --json em WIN_PROBABILITY_MODEL'}`);
  if (!same) return false;
  let maxDiff = 0;
  let seriesBad = 0;
  let swingBad = 0;
  for (const m of test) {
    const want = seriesOf(block.weights, m, block.form);
    const got = mod.radiantWinProbabilitySeries(m.gold, m.xp);
    let bad = false;
    for (let t = 0; t < Math.max(got.length, m.gold.length, m.xp.length); t++) {
      if (t < block.showFromMinute) {
        if (t < got.length && got[t] !== null) bad = true;
      } else if (t < m.T) {
        if (typeof got[t] !== 'number') { bad = true; continue; }
        maxDiff = Math.max(maxDiff, Math.abs(got[t] - want[t]));
      } else if (t < got.length && got[t] !== null) bad = true;
    }
    if (bad) seriesBad++;
    const wantSw = fightSwings(want, m.fights).filter((s) => s.fromMinute >= block.showFromMinute && Math.abs(s.delta) >= block.fightSwingFloor).map((s) => `${s.fromMinute}-${s.toMinute}`);
    const gotSw = mod.winProbabilitySwings(got, m.fights).map((s) => `${s.fromMinute}-${s.toMinute}`);
    if (wantSw.join() !== gotSw.join()) swingBad++;
  }
  log(`  funcao do app x este ajuste (${test.length} partidas da validacao): serie diferente em ${seriesBad}, maior diferenca ${maxDiff.toExponential(1)}; lutas marcadas diferentes em ${swingBad}`);
  return seriesBad === 0 && swingBad === 0 && maxDiff < 1e-12;
}

(async () => {
  const all = loadMatches();
  const train = all.filter((m) => TRAIN_PATCHES.has(m.patch));
  const test = all.filter((m) => m.patch === TEST_PATCH);
  if (train.length < 1000 || test.length < 1000) {
    console.log(`partidas insuficientes: ajuste ${train.length}, validacao ${test.length}.`);
    process.exit(1);
  }
  const span = (ms) => {
    const s = ms.map((m) => m.start).filter((v) => typeof v === 'number').sort((a, b) => a - b);
    return { from: new Date(s[0] * 1000).toISOString().slice(0, 10), to: new Date(s[s.length - 1] * 1000).toISOString().slice(0, 10) };
  };
  const bandLabel = (lo, hi) => `${lo}–${hi === Infinity ? '' : hi - 1}`;
  log(`CHANCE DE VITORIA — ajuste ${train.length} partidas de 7.41+7.42 (${span(train).from} a ${span(train).to}) | validacao ${test.length} de ${TEST_PATCH} (${span(test).from} a ${span(test).to})`);

  // --- 0. escolha da forma, SO no ajuste (regras 6 e 7) ---------------------------------------
  // Metade par x metade impar do match_id: ajuste numa, a tabela de A3 na outra, nos dois sentidos.
  log('\n0. ESCOLHA DA FORMA (so 7.41+7.42, metade par x impar do match_id; a 7.42a nao entra)');
  const trials = Object.keys(FORMS).map((form) => {
    let worst = 0;
    const lines = [];
    for (const [fitOn, evalOn] of [[0, 1], [1, 0]]) {
      const wf = fitLogistic(rowsOf(train.filter((m) => m.id % 2 === fitOn), form));
      const ev = rowsOf(train.filter((m) => m.id % 2 === evalOn), form);
      const parts = MINUTE_BANDS.map(([lo, hi]) => {
        const c = calibration(ev.filter((r) => r.minute >= lo && r.minute < hi), wf, BAND_MIN_ROWS);
        worst = Math.max(worst, c.worst);
        return `${bandLabel(lo, hi)}: ${(100 * c.worst).toFixed(1)}`;
      });
      lines.push(`${fitOn ? 'impar->par' : 'par->impar'} ${parts.join(' | ')} | log loss ${logLoss(ev, wf).toFixed(4)}`);
    }
    log(`  ${form.padEnd(6)} pior faixa ${(100 * worst).toFixed(1)} pontos`);
    for (const l of lines) log(`         ${l}`);
    return { form, worst, terms: FORMS[form](0).length };
  });
  const bestWorst = Math.min(...trials.map((t) => t.worst));
  const form = trials
    .filter((t) => t.worst <= bestWorst + FORM_TIE)
    .sort((a, b) => a.terms - b.terms || a.worst - b.worst)[0].form;
  log(`  escolhida: ${form}`);

  // --- 1. ajuste da escolhida e validacao (segunda olhada na 7.42a, regra 7) -------------------
  const trRows = rowsOf(train, form);
  const teRows = rowsOf(test, form);
  const w = round6(fitLogistic(trRows));
  // Linha de base da regra 3: os pesos so de 7.41, NA FORMA DA REGUA DO GLINT (poly2).
  const w741 = round6(fitLogistic(rowsOf(train.filter((m) => m.patch === '7.41'), 'poly2')));
  const ll741 = logLoss(rowsOf(test, 'poly2'), w741);
  const goldOnly = fitLogistic(trRows.map((r) => ({ f: [1, r.f[1]], y: r.y })));
  const teGold = teRows.map((r) => ({ f: [1, r.f[1]], y: r.y }));
  const base = teRows.reduce((s, r) => s + r.y, 0) / teRows.length;
  const constLoss = -(base * Math.log(base) + (1 - base) * Math.log(1 - base));
  const ll = logLoss(teRows, w);
  const llGold = logLoss(teGold, goldOnly);

  log(`\n1. VALIDACAO (7.42a, fora do ajuste; pesos arredondados) — forma ${form}${form === 'poly2' ? '' : '; SEGUNDA olhada neste conjunto (a primeira foi a da poly2, que falhou em A3)'}`);
  log(`  pesos (arredondados): [${w.join(', ')}] | Radiant venceu ${(100 * test.reduce((a, m) => a + m.y, 0) / test.length).toFixed(1)}% das partidas da validacao`);
  log(`  log loss: reajuste ${ll.toFixed(4)} | pesos so de 7.41 (poly2) ${ll741.toFixed(4)} | so ouro, peso fixo ${llGold.toFixed(4)} | constante ${constLoss.toFixed(4)}`);
  const accuracy = {};
  const accuracyN = {};
  for (const t of CHECK_MINUTES) {
    const rs = teRows.filter((r) => r.minute === t);
    accuracyN[t] = rs.length;
    accuracy[t] = rs.filter((r) => (sigmoid(dot(w, r.f)) >= 0.5) === (r.y === 1)).length / rs.length;
  }
  log(`  acerto do lado vencedor: ${CHECK_MINUTES.map((t) => `min ${t} ${(100 * accuracy[t]).toFixed(1)}% (n ${accuracyN[t]})`).join(' | ')}`);
  log(`  modos no gabarito: game_mode ${[...modes].join(', ')} | lobby_type ${[...lobbies].join(', ')}`);
  const cal = calibration(teRows, w, CAL_MIN_ROWS);
  log(`  calibracao (faixas com ${CAL_MIN_ROWS}+ minutos): ${cal.shown.join('  ')}`);
  log(`  maior diferenca: ${(100 * cal.worst).toFixed(1)} pontos (teto ${100 * CAL_MAX_GAP})`);
  let bandWorst = 0;
  for (const [lo, hi] of MINUTE_BANDS) {
    const rs = teRows.filter((r) => r.minute >= lo && r.minute < hi);
    const c = calibration(rs, w, BAND_MIN_ROWS);
    bandWorst = Math.max(bandWorst, c.worst);
    log(`  minutos ${bandLabel(lo, hi)} (${rs.length}): maior diferenca ${(100 * c.worst).toFixed(1)} pontos | ${c.shown.join('  ')}`);
  }
  const A1 = ll < constLoss && ll < llGold;
  const A2 = cal.worst <= CAL_MAX_GAP;
  const A3 = bandWorst <= BAND_MAX_GAP;
  const beats741 = ll <= ll741;
  log(`  A1 ${A1 ? 'passa' : 'FALHA'} | A2 ${A2 ? 'passa' : 'FALHA'} | A3 ${A3 ? 'passa' : 'FALHA'} (pior faixa de minuto ${(100 * bandWorst).toFixed(1)}, teto ${100 * BAND_MAX_GAP}) | reajuste nao pior que 7.41: ${beats741 ? 'sim' : 'NAO'}`);
  log(`  (dominio inteiro, para o registro: ${A1 && A2 && A3 && beats741 ? 'passa' : 'nao passa'})`);

  // --- 1c. aceite no dominio mostrado (regra 8) ----------------------------------------------
  const shown = (rows) => rows.filter((r) => r.minute >= SHOW_FROM_MINUTE);
  const teShown = shown(teRows);
  const teShown741 = shown(rowsOf(test, 'poly2'));
  const llS = logLoss(teShown, w);
  const llS741 = logLoss(teShown741, w741);
  const llSGold = logLoss(shown(teGold.map((r, i) => ({ ...r, minute: teRows[i].minute }))), goldOnly);
  const baseS = teShown.reduce((s, r) => s + r.y, 0) / teShown.length;
  const constS = -(baseS * Math.log(baseS) + (1 - baseS) * Math.log(1 - baseS));
  const calS = calibration(teShown, w, CAL_MIN_ROWS);
  const bandWorstS = Math.max(...MINUTE_BANDS.filter(([lo]) => lo >= SHOW_FROM_MINUTE).map(([lo, hi]) => calibration(teRows.filter((r) => r.minute >= lo && r.minute < hi), w, BAND_MIN_ROWS).worst));
  const S1 = llS < constS && llS < llSGold;
  const S2 = calS.worst <= CAL_MAX_GAP;
  const S3 = bandWorstS <= BAND_MAX_GAP;
  const beats741S = llS <= llS741;
  log(`\n1c. ACEITE NO DOMINIO MOSTRADO (minuto ${SHOW_FROM_MINUTE} em diante, regra 8 — decisao do dono)`);
  log(`  log loss: reajuste ${llS.toFixed(4)} | pesos so de 7.41 ${llS741.toFixed(4)} | so ouro ${llSGold.toFixed(4)} | constante ${constS.toFixed(4)}`);
  log(`  calibracao: ${calS.shown.join('  ')}`);
  log(`  A1 ${S1 ? 'passa' : 'FALHA'} | A2 ${S2 ? 'passa' : 'FALHA'} (${(100 * calS.worst).toFixed(1)} pontos) | A3 ${S3 ? 'passa' : 'FALHA'} (pior faixa ${(100 * bandWorstS).toFixed(1)}) | reajuste nao pior que 7.41: ${beats741S ? 'sim' : 'NAO'}`);
  const accepted = S1 && S2 && S3 && beats741S;

  // --- 2. piso das lutas ---------------------------------------------------------------------
  const markable = (m) => fightSwings(seriesOf(w, m, form), m.fights).filter((s) => s.fromMinute >= SHOW_FROM_MINUTE);
  const swingsOf = (ms) => ms.flatMap((m) => markable(m).map((s) => Math.abs(s.delta)));
  const trSw = swingsOf(train).sort((a, b) => a - b);
  const teSw = swingsOf(test);
  const floor = Math.ceil(quantile(trSw, 1 - FIGHT_TARGET_RATE) / FIGHT_FLOOR_STEP) * FIGHT_FLOOR_STEP;
  const fightFloor = Number(floor.toFixed(3));
  const rateTrain = trSw.filter((v) => v >= fightFloor).length / trSw.length;
  const rateTest = teSw.filter((v) => v >= fightFloor).length / teSw.length;
  const perMatch = test.map((m) => markable(m).filter((s) => Math.abs(s.delta) >= fightFloor).length);
  const noneShare = perMatch.filter((n) => n === 0).length / perMatch.length;
  const medPerMatch = [...perMatch].sort((a, b) => a - b)[perMatch.length >> 1];
  log(`\n2. LUTAS MARCADAS (janela a partir do minuto ${SHOW_FROM_MINUTE}) — piso ${(100 * fightFloor).toFixed(1)} pontos de chance`);
  log(`  dispara em ${(100 * rateTrain).toFixed(1)}% das ${trSw.length} lutas do ajuste e em ${(100 * rateTest).toFixed(1)}% das ${teSw.length} da validacao`);
  log(`  por partida da validacao: mediana ${medPerMatch}, maximo ${Math.max(...perMatch)}, sem nenhuma ${(100 * noneShare).toFixed(0)}%`);

  const block = {
    fittedAt: new Date().toISOString().slice(0, 10),
    trainPatches: [...TRAIN_PATCHES],
    trainMatches: train.length,
    trainSpan: span(train),
    form,
    weights: w,
    showFromMinute: SHOW_FROM_MINUTE,
    measuredGameModes: [...modes].sort((a, b) => a - b),
    measuredLobbyTypes: [...lobbies].sort((a, b) => a - b),
    fightSwingFloor: fightFloor,
    ownerDecision: '2026-12-16: "Curva a partir do min 10". O dominio inteiro falhou em A3 (minutos 0–9, pior faixa ' + (100 * bandWorst).toFixed(1) + ' pontos); a tela mostra so o trecho que passou.',
    validation: {
      patch: TEST_PATCH,
      matches: test.length,
      span: span(test),
      /** Medidas no dominio mostrado (minuto >= showFromMinute). */
      logLoss: Number(llS.toFixed(4)),
      constantLogLoss: Number(constS.toFixed(4)),
      worstCalibrationGap: Number(calS.worst.toFixed(4)),
      worstMinuteBandGap: Number(bandWorstS.toFixed(4)),
      /** Pior faixa de minuto no dominio inteiro, com os minutos 0–9 (a falha que levou a regra 8). */
      fullDomainWorstMinuteBandGap: Number(bandWorst.toFixed(4)),
      accuracyAt: Object.fromEntries(CHECK_MINUTES.map((t) => [t, Number(accuracy[t].toFixed(3))])),
      /** Partidas da validacao que chegaram a cada minuto: a base de `accuracyAt`. */
      accuracyMatchesAt: Object.fromEntries(CHECK_MINUTES.map((t) => [t, accuracyN[t]])),
      fightSwingRate: Number(rateTest.toFixed(3)),
    },
  };

  if (JSON_ONLY) {
    if (!accepted) {
      console.error('REPROVADO no aceite: sem bloco para o app. Rode sem --json para ver o porque.');
      process.exit(1);
    }
    console.log(JSON.stringify(block, null, 2));
    return;
  }
  log(`\n3. RESULTADO: ${accepted ? 'ACEITO — o bloco do --json vai para WIN_PROBABILITY_MODEL' : 'REPROVADO — nada vai para o app'}`);
  log('\n4. PARIDADE COM O APP');
  const parity = await checkAppParity(test, block);
  log(`  ${parity ? 'o app reproduz este ajuste' : 'o app NAO reproduz este ajuste'}`);
  if (!accepted || !parity) process.exitCode = 1;
})();
