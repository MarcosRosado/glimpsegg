/**
 * Ajuste do GLINT EXPERIMENTAL — a nota de impacto propria enquanto os benchmarks da Fase 2
 * nao existem (docs/PLANO-OPENDOTA.md, Fase 4). Gera os pesos que vivem em
 * `src/utils/glint.ts` e as metricas de teste que aparecem no tooltip da nota.
 *
 *   node scripts/fit-glint-experimental.cjs          metricas, pesos e tabela de limiares
 *   node scripts/fit-glint-experimental.cjs --json   so o bloco de pesos, para colar em glint.ts
 *
 * O MODELO. Regressao linear sobre os PERCENTIS que a OpenDota calcula por jogador
 * (`players[].benchmarks[].pct`: percentil daquela estatistica entre partidas do MESMO HEROI,
 * partida inteira, todos os ranques). O alvo é o IMP da STRATZ + 50, na mesma partida. Ou
 * seja: é uma imitacao do IMP feita com oito percentis, NAO a nota do plano (que compara por
 * minuto, por posicao, contra benchmark proprio). Por isso o rotulo "experimental".
 *
 * PROTOCOLO (§5 do plano). Ajuste nas partidas de 7.41, teste nas de 7.42, divisao por
 * partida. Dois conjuntos de pesos por papel (core = posicao 1 a 3, suporte = 4 e 5) e um
 * sem papel, para partida nao parseada, que nao tem `position_est`.
 *
 * O QUE FICOU DE FORA, medido em 2026-11-19 sobre ~500 partidas:
 *  - `hero_healing_per_min` e `tower_damage`: o percentil que vem na partida nao bate com o
 *    interpolado da tabela publica (`/benchmarks`) quando o valor é 0 — e a lista de partidas
 *    so tem a tabela. Tirar os dois nao muda o teste (r 0,82 com ou sem).
 *  - Vitoria como variavel: nao melhora o teste e amarraria a nota ao resultado.
 * Declarado: a escolha entre as variantes foi feita OLHANDO o conjunto de teste. As metricas
 * abaixo sao, por isso, um pouco otimistas; a proxima medida limpa é em partidas novas.
 *
 * `deaths_per_min.pct` ja vem invertido da OpenDota (menos morte = percentil maior).
 *
 * Totalmente offline: le `.gabarito/pairs/`. Rodar da raiz.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DIR = path.join(process.cwd(), '.gabarito', 'pairs');
const METRICS = ['gold_per_min', 'xp_per_min', 'kills_per_min', 'deaths_per_min', 'assists_per_min', 'last_hits_per_min', 'denies_per_min', 'hero_damage_per_min'];
const TRAIN_PATCH = 60;
const TEST_PATCH = 61;
/** Limiares de IMP espalhados pelo app; a tabela diz que Glint dispara na MESMA taxa. */
const IMP_THRESHOLDS = [-50, -25, -10, 0, 5, 15, 25, 30, 35, 50];

function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = i + 1; j < n; j++) {
      const f = M[j][i] / M[i][i];
      for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

/** Minimos quadrados: [intercepto, ...um peso por metrica]. */
function fit(rows) {
  const n = METRICS.length + 1;
  const A = Array.from({ length: n }, () => Array(n).fill(0));
  const b = Array(n).fill(0);
  for (const r of rows) {
    const f = [1, ...r.x];
    for (let i = 0; i < n; i++) {
      b[i] += f[i] * r.y;
      for (let j = 0; j < n; j++) A[i][j] += f[i] * f[j];
    }
  }
  for (let i = 0; i < n; i++) A[i][i] += 1e-6;
  return solve(A, b);
}

const clamp = (v) => Math.max(0, Math.min(100, v));
const predict = (w, r) => Math.round(clamp(w[0] + r.x.reduce((s, v, i) => s + v * w[i + 1], 0)));

function corr(x, y) {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sx += (x[i] - mx) ** 2;
    sy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sx * sy);
}

function evaluate(matches, pred) {
  const flat = matches.flat();
  const x = flat.map(pred);
  const y = flat.map((r) => r.y);
  let best = 0;
  for (const m of matches) {
    const g = m.map(pred);
    const t = m.map((r) => r.y);
    if (g.indexOf(Math.max(...g)) === t.indexOf(Math.max(...t))) best++;
  }
  return {
    players: x.length,
    matches: matches.length,
    r: Number(corr(x, y).toFixed(2)),
    meanAbsError: Number((x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) / x.length).toFixed(1)),
    sameSidePct: Math.round((100 * x.filter((v, i) => (v >= 50) === (y[i] >= 50)).length) / x.length),
    sameBestPct: Math.round((100 * best) / matches.length),
  };
}

/**
 * MODO `--target contrib` — o REAJUSTE CONTRA O ALVO PROPRIO (passo 3 do roteiro do Glint em
 * docs/PLANO-OPENDOTA.md; regua em docs/PROPOSTA-REGUA-GLINT.md, D8, leitura A).
 *
 *   node scripts/fit-glint-experimental.cjs --target contrib          metricas, pesos, limiares
 *   node scripts/fit-glint-experimental.cjs --target contrib --json   o bloco candidato
 *   ... --seen <arquivo>   lista congelada de ids (padrao .gabarito/glint-seen-2026-11-21.json)
 *
 * Tudo abaixo foi escrito ANTES do primeiro ajuste neste modo (2026-11-22). Uma mudanca veio
 * depois de ver numero, a v2 do fim deste bloco, e esta declarada la:
 *
 *  - ALVO: a contribuicao de `lib/impact.cjs` (probabilidade de vitoria atribuida por evento),
 *    descontada a media da posicao (`positionMean` de .gabarito/impact/wp-model.json, ajustado
 *    so em 7.41). As oito entradas continuam sendo os percentis da OpenDota: é o que a lista de
 *    partidas tem. Linha sem `position_est` fica fora (o alvo precisa da posicao).
 *  - DADOS: so partidas da lista congelada (`--seen`), 7.41 e 7.42, de pares e de volume. O alvo
 *    nao depende da STRATZ, entao o 7.42 ja visto entra no treino. Partida fora da lista nunca é
 *    lida: é o conjunto da medida oficial. Sem a lista, o script se recusa a rodar.
 *  - VALIDACAO INTERNA: partidas com id % 5 === 0 ficam de fora do primeiro ajuste e medem as
 *    variantes; o bloco final é reajustado em todas as partidas da lista.
 *  - O MODELO É O DE PESOS NAO NEGATIVOS (minimos quadrados com restricao w >= 0 nos oito pesos,
 *    intercepto livre), por R9: so assim o tooltip podera dizer o que puxou a nota. O ajuste sem
 *    restricao sai impresso como CONTROLE, para mostrar quanto a restricao custa; ele nao é
 *    candidato, seja qual for o numero.
 *  - ESCALA: a regressao fala em probabilidade de vitoria; a tela, de 0 a 100. A conversao é
 *    afim e entra nos pesos: a mediana das previsoes no treino vira 50, e a distancia p10-p90
 *    vira 48 pontos, a mesma largura do Glint atual na tela (p10/p50/p90 de 21/45/69). Uma
 *    conversao para os pesos por papel (core e suporte juntos, mesma unidade) e outra para os
 *    pesos sem papel.
 *  - LIMIARES por TAXA-ALVO de disparo nas linhas do treino, coluna por papel (nao mais "mesma
 *    taxa de um limiar de IMP", que nao existe neste alvo). As taxas arredondam as que a tela ja
 *    usa, com os dois extremos simetricos em 1% (eram 0,4% e 0,9%):
 *    acima de extremeHigh 1%, elite 5%, stomp 8%, strong 12%, good 22%, impact 35%, neutral 50%
 *    (a mediana); abaixo de poor 40%, weak 20%, extremeLow 1%.
 *
 * O veredito nao sai daqui: sai do `measure-glint.cjs --model <bloco>` em partidas que este
 * ajuste nao viu (as de depois do SEGUNDO congelamento). Este modo so imprime a validacao
 * interna para mostrar que o ajuste nao quebrou.
 *
 * V2 (2026-11-22, DEPOIS de ver numero — declarado). A v1 (o bloco acima, sem duracao; guardada
 * em .gabarito/glint-candidate-2026-11-22.json) passou R1, R2, R4, R5, R8 e R9 na previa
 * exploratoria (`measure-glint.cjs --explore --model`, so partidas da lista de 2026-11-21) e
 * FALHOU R3: r 0,14 com a duracao (0,12 sem papel). Diagnostico nas mesmas partidas: o alvo nao
 * tem relacao com a duracao (r 0,000); o vies vem das entradas — o percentil é por heroi em
 * qualquer duracao, e partida longa infla taxa por minuto (xp/min 0,52, ouro/min e dano 0,29).
 * Por isso a v2 poe a DURACAO (minutos) como termo LIVRE, de qualquer sinal, no mesmo ajuste:
 * com ele livre, a previsao sai sem correlacao com a duracao no treino, por construcao. A
 * duracao é constante dentro da partida, entao nao reordena ninguem no time (R5, R4 e o melhor
 * do time so mudam pelos oito pesos reajustados). O coeficiente fica num campo proprio
 * (`duration`), fora de `weights`: R9 se le sobre os oito pesos, e a duracao é normalizacao, nao
 * composicao — leitura feita depois de ver o R3, e dita assim na proposta.
 * O TETO do minuto (`DURATION_CAP_MIN`) se decide pela tabela de LINEARIDADE, que sai so da
 * parte do ajuste (id % 5 !== 0), antes de olhar o holdout: se a nota media de uma faixa da
 * ponta (menos de 25 ou mais de 60 min) se afastar mais de 3 pontos da media das faixas de 30
 * a 50, o minuto ganha teto na borda dessa faixa; senao, sem teto. Tudo o mais da v1 vale igual.
 *
 * V3 e V4 (mesmo dia, tambem depois de ver numero). A v2 (duracao por papel; bloco em
 * .gabarito/glint-candidate-2026-11-22-v2.json) resolveu R3 (holdout r 0,009) mas derrubou R8
 * para 0,934: core e suporte ficaram com coeficientes muito diferentes (-0,04 e -0,92 pontos
 * por minuto) e a lista nao sabe o papel. A v3 (pesos sem papel aprendendo a nota do detalhe)
 * nao mudou nada (0,933) e ficou so como controle. A V4, que é o codigo de hoje, usa UM
 * coeficiente de duracao para os tres conjuntos (`fitShared`), com os pesos sem papel imitando o
 * detalhe. Pela regra do teto acima, a faixa de 60+ min se afastou 3,3 pontos (> 3) e o minuto
 * ganhou teto de 60. Bloco em .gabarito/glint-candidate-2026-11-22-v4.json.
 * O HOLDOUT FOI LIDO EM TODA ITERACAO (v1 a v4): ele deixou de ser limpo e so serve de
 * conferencia. Limpo, so o conjunto de depois do segundo congelamento.
 * Holdout da v4: R3 passa (0,010); R5 por papel 0,548, acima dos 0,403 do kda3; mas R8 0,948
 * (piso 0,95) e R1 da lista FALHA (posicao 2 com mediana 56 para faixa 45-55). Por isso a v4
 * NAO foi travada como candidato: a decisao foi para o dono (plano, roteiro do Glint).
 *
 * V5 (2026-11-22, opcao (b) escolhida pelo dono: "dar a lista um sinal de papel"). Escrita ANTES
 * do primeiro ajuste da v5:
 *  - O SINAL: a FATIA DE CORE do heroi, p = linhas em posicao 1-3 / linhas com posicao, contada
 *    nas partidas de treino (lista congelada). Heroi com menos de HERO_SHARE_MIN_ROWS (100)
 *    linhas fica sem fatia. Nao sao os `roles` da Valve em constants/heroes.ts: quase todo heroi
 *    la lista "Carry" e "Support" juntos.
 *  - A NOTA SEM POSICAO (lista de partidas e partida nao parseada) passa a ser o detalhe
 *    ESPERADO para aquele heroi: p x nota de core + (1 - p) x nota de suporte, antes do corte em
 *    0..100. Heroi sem fatia cai nos pesos sem papel da v4, como antes.
 *  - Pesos, duracao, teto e limiares: os da v4, sem mudanca. So a perna sem posicao muda.
 *  - Na validacao interna a fatia sai SO da parte do ajuste (id % 5 !== 0); no bloco final, de
 *    todas as partidas da lista.
 *  - REGRA DE TRAVA, escrita antes de ver numero: a v5 vira candidato se, no holdout interno,
 *    passar R1 nas duas pernas, R3 nas duas e R8 (r >= 0,95). Senao, volta ao dono. Lembrete: o
 *    holdout ja foi lido nas v1-v4, entao isto é conferencia, nao medida.
 * RESULTADO (holdout, perna sem posicao): R1 passa (53 55 50 46 47, faixa 45-55; so 7.42 tambem),
 * R3 r 0,003, R8 0,975 (a v4 dava 0,948), R5 0,509 (a v4 dava 0,441). Pela regra, a v5 FOI
 * TRAVADA em 2026-11-22 01:28 como .gabarito/glint-candidate-2026-11-22-v5.json (103 herois com
 * fatia). A medida dela é a linha "reajuste do Glint" da rotina diaria. Mexer no candidato
 * depois disso exige terceiro congelamento.
 *
 * V5.1 — AJUSTE FINO (`--refine`, 2026-11-24). Escrito ANTES da primeira execucao deste modo.
 * A medida oficial da v5 (2.555 partidas de 7.42 depois do segundo congelamento) passou R1-R5 e
 * R9 e falhou R8 so porque a lista falhou R1: posicao 2 com mediana 56 para a faixa 45-55. O dono
 * manteve a v5 ("é uma metrica muito melhor que a antiga") e pediu ajuste fino. Terceiro
 * congelamento ANTES de qualquer leitura: .gabarito/glint-seen-2026-11-24.json (5.201 partidas).
 * Diagnostico exploratorio sobre ela (nao decide nada): contra o alvo, que ja desconta a media da
 * posicao, o detalhe da +2,4 pontos a posicao 2 e -2,8 a posicao 3 — desvio CONSTANTE por posicao,
 * nos dois patches, que o alvo nao explica. A lista, alem disso, da ~3 pontos a menos ao suporte
 * de heroi misto (os pesos de core aplicados a um jogo de suporte); corrigir isso pediria inferir
 * a posicao pelas estatisticas, que é modelo novo, nao ajuste fino — fica declarado e de fora.
 *  - O QUE MUDA: so um DESLOCAMENTO POR POSICAO, somado a nota do detalhe. Pesos, duracao e teto
 *    sao os da v5 (lidos de `--base`, o candidato travado), sem reajuste.
 *    off[pos] = c - media(nota crua da v5 nas linhas da posicao), com c tal que a mediana da nota
 *    deslocada em todas as linhas seja 50. Nota crua = a soma antes do corte em 0..100. Como o alvo
 *    ja desconta a media da posicao, a nota passa a ter a mesma media em toda posicao, que é o que
 *    o alvo diz; nao é "levar a mediana para dentro da faixa" (R1 mede mediana, o ajuste usa media).
 *  - A LISTA continua sendo o detalhe ESPERADO para o heroi, agora pelas cinco posicoes:
 *    soma de s[pos] x (nota crua do papel da posicao + off[pos]), com s = fatia de cada posicao do
 *    heroi nas partidas da lista congelada (`heroPositionShare`, so herois com 100+ linhas; a
 *    `heroCoreShare` sai do bloco). Heroi sem fatia: pesos sem papel + `anyOffset`, com anyOffset
 *    tal que a mediana dessa perna, em todas as linhas, seja 50.
 *  - LIMIARES por taxa-alvo, recalculados sobre a nota deslocada (mesmas taxas da v5).
 *  - DADOS: tudo da lista congelada (`--seen`, 7.41 e 7.42). Validacao interna em id % 5 === 0,
 *    com off, c e fatias tirados SO do resto; o bloco final usa todas. Esse holdout contem as
 *    partidas da medida oficial da v5, ja lidas: é conferencia, nao medida.
 *  - REGRA DE TRAVA (escrita antes de ver numero). No holdout interno: (1) R1 passa nas duas
 *    pernas COM MARGEM: toda mediana de posicao pelo menos 1 ponto dentro da faixa p40-p60;
 *    (2) R3 |r| <= 0,10 nas duas pernas; (3) R8 r >= 0,95; (4) R5 (Spearman dentro do time) nao
 *    cai mais de 0,005 em relacao a v5 nas mesmas partidas, em nenhuma perna. Passou: o bloco é
 *    travado como .gabarito/glint-candidate-2026-11-24-v5.1.json (somente leitura) e so entra no
 *    app depois de passar na regua (measure-glint.cjs --model, com as tres listas no --seen) em
 *    500+ partidas de 7.42 colhidas depois do terceiro congelamento. Nao passou: volta ao dono.
 */
/**
 * As faixas do badge (2026-11-29, pedido do dono): o raio do meio com 75% das notas, os extremos
 * (estrela e caveira) entre 2% e 3% de cada lado, e o resto, ~10% de cada lado, nas setas de
 * "muito alto" e "muito baixo". Daí `extremeHigh`/`extremeLow` em 2,5% (eram 1%) e
 * `veryHigh`/`veryLow` em 12%: a nota é inteira, e o empate no corte sobe a taxa medida —
 * com 12,5% o corte caía em 71 e 29 (13,4% e 13,5%) e o meio ficava com 73%; com 12%, em 72 e
 * 28 (12,1% e 12,3%), meio com 75,6% no treino e 75,0% na 7.42a (detalhe).
 * Os outros oito alvos seguem os da v5.1 e o `--refine` sobre a lista de 2026-11-24 os
 * reproduz. Os blocos travados em `.gabarito/` guardam os extremos antigos (84 e 11), de 1%.
 */
const TARGET_RATES = {
  high: { extremeHigh: 0.025, elite: 0.05, veryHigh: 0.12, stomp: 0.08, strong: 0.12, good: 0.22, impact: 0.35, neutral: 0.5 },
  low: { poor: 0.4, weak: 0.2, veryLow: 0.12, extremeLow: 0.025 },
};
const SCALE_CENTER = 50;
/** Teto do minuto no termo de duracao; `null` = sem teto. Ver a v2 no cabecalho. */
const DURATION_CAP_MIN = 60;
/** v5: heroi com menos linhas que isto (com posicao, no treino) fica sem fatia de core. */
const HERO_SHARE_MIN_ROWS = 100;
const SCALE_P10_P90 = 48;

/**
 * Minimos quadrados com w >= 0 nos oito pesos, intercepto livre e, com `withDuration`, um
 * coeficiente LIVRE (de qualquer sinal) para a duracao: descida por coordenada projetada.
 * Devolve [intercepto, ...oito pesos, (duracao)].
 */
function fitLinear(rows, { withDuration = false, nonNegative = true } = {}) {
  const feats = (r) => (withDuration ? [...r.x, r.dur] : r.x);
  const k = METRICS.length + (withDuration ? 1 : 0);
  const free = (j) => j >= METRICS.length;
  const n = rows.length;
  const mx = Array(k).fill(0);
  let my = 0;
  for (const r of rows) { feats(r).forEach((v, i) => (mx[i] += v / n)); my += r.y / n; }
  const A = Array.from({ length: k }, () => Array(k).fill(0));
  const b = Array(k).fill(0);
  for (const r of rows) {
    const xc = feats(r).map((v, i) => v - mx[i]);
    const yc = r.y - my;
    for (let i = 0; i < k; i++) {
      b[i] += xc[i] * yc;
      for (let j = 0; j < k; j++) A[i][j] += xc[i] * xc[j];
    }
  }
  const w = Array(k).fill(0);
  for (let sweep = 0; sweep < 5000; sweep++) {
    let moved = 0;
    for (let j = 0; j < k; j++) {
      let g = b[j];
      for (let i = 0; i < k; i++) g -= A[j][i] * w[i];
      const step = w[j] + g / A[j][j];
      const next = free(j) || !nonNegative ? step : Math.max(0, step);
      moved = Math.max(moved, Math.abs(next - w[j]));
      w[j] = next;
    }
    if (moved < 1e-12) break;
  }
  return [my - w.reduce((s, v, i) => s + v * mx[i], 0), ...w];
}

/** w = [intercepto, ...oito pesos, (coeficiente da duracao)]; `r.dur` em minutos, ja com teto. */
const rawPredict = (w, r) => w[0] + r.x.reduce((s, v, i) => s + v * w[i + 1], 0) + (w.length > METRICS.length + 1 ? w[METRICS.length + 1] * r.dur : 0);
const quant = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** Converte pesos em probabilidade para a escala da tela: mediana -> 50, p10-p90 -> 48 pontos. */
function toScreenScale(sets, rowsBySet) {
  const preds = rowsBySet.flatMap(([key, rows]) => rows.map((r) => rawPredict(sets[key], r)));
  const m = quant(preds, 0.5);
  const k = SCALE_P10_P90 / (quant(preds, 0.9) - quant(preds, 0.1));
  const out = {};
  for (const [key] of rowsBySet) out[key] = [SCALE_CENTER + k * (sets[key][0] - m), ...sets[key].slice(1).map((v) => k * v)];
  return out;
}

function rankOf(a) {
  const s = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
  const out = Array(a.length);
  for (let i = 0; i < s.length;) {
    let j = i;
    while (j + 1 < s.length && s[j + 1][0] === s[i][0]) j++;
    for (let t = i; t <= j; t++) out[s[t][1]] = (i + j) / 2;
    i = j + 1;
  }
  return out;
}
function argmaxStrict(a) {
  const m = Math.max(...a);
  const idx = a.flatMap((v, i) => (v === m ? [i] : []));
  return idx.length === 1 ? idx[0] : -1;
}

/** Dentro do time, como o R5: Spearman medio com o alvo e "mesmo melhor do time". */
function withinTeam(matches, score) {
  let rho = 0, best = 0, n = 0;
  for (const m of matches) for (const side of [true, false]) {
    const t = m.filter((r) => r.radiant === side);
    const sv = t.map(score), tv = t.map((r) => r.y);
    const c = corr(rankOf(sv), rankOf(tv));
    if (!Number.isFinite(c)) continue;
    const bt = argmaxStrict(tv);
    rho += c; best += bt >= 0 && argmaxStrict(sv) === bt ? 1 : 0; n++;
  }
  return { teams: n, rho: Number((rho / n).toFixed(3)), bestPct: Number(((100 * best) / n).toFixed(1)) };
}

/**
 * As partidas da lista congelada (`--seen`, ou `defaultSeen`), 7.41 e 7.42, com o alvo de
 * contribuicao por linha. Partida fora da lista nunca é lida. Comum a `--target contrib` e
 * `--refine`.
 */
function loadContribMatches(defaultSeen) {
  const { attributable, attribute } = require('./lib/impact.cjs');
  const ROOT = path.join(process.cwd(), '.gabarito');
  const seenArg = process.argv.indexOf('--seen');
  const seenFile = seenArg > 0 ? path.resolve(process.argv[seenArg + 1]) : path.join(ROOT, defaultSeen);
  let seen, model;
  try {
    seen = new Set(JSON.parse(fs.readFileSync(seenFile, 'utf-8')).ids);
  } catch {
    console.log(`falta a lista congelada ${path.relative(process.cwd(), seenFile)}: sem ela o ajuste leria o conjunto oficial.`);
    process.exit(1);
  }
  try {
    model = JSON.parse(fs.readFileSync(path.join(ROOT, 'impact', 'wp-model.json'), 'utf-8'));
  } catch {
    console.log('falta .gabarito/impact/wp-model.json: rode scripts/build-impact-reference.cjs.');
    process.exit(1);
  }
  if (model.trainPatch !== '7.41') {
    console.log(`a referencia foi ajustada em ${model.trainPatch}, nao em 7.41: o alvo poderia ter visto o conjunto oficial.`);
    process.exit(1);
  }

  const matches = [];
  let skippedUnseen = 0;
  for (const dir of ['pairs', 'matches']) {
    let names = [];
    try { names = fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith('.json.gz')); } catch { continue; }
    for (const name of names) {
      const id = Number(name.replace('.json.gz', ''));
      if (!seen.has(id)) { skippedUnseen++; continue; }
      let p;
      try { p = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, dir, name))).toString('utf-8')); } catch { continue; }
      const od = p.od;
      if (!od || (od.patch !== TRAIN_PATCH && od.patch !== TEST_PATCH) || !attributable(od)) continue;
      const contrib = attribute(model.weights, od).contrib;
      const rows = [];
      for (let i = 0; i < 10; i++) {
        const o = od.players[i];
        const x = METRICS.map((k) => o.benchmarks?.[k]?.pct);
        const pos = o.position_est >= 1 && o.position_est <= 5 ? o.position_est : null;
        if (!pos || x.some((v) => typeof v !== 'number') || !Number.isFinite(contrib[i])) break;
        const minutes = od.duration / 60;
        const dur = DURATION_CAP_MIN ? Math.min(DURATION_CAP_MIN, minutes) : minutes;
        rows.push({ id, hero: o.hero_id, x, y: contrib[i] - model.positionMean[pos], core: pos <= 3, pos, radiant: !!o.isRadiant, patch: od.patch, minutes, dur, lr: o.lane_role >= 1 && o.lane_role <= 4 ? o.lane_role : null });
      }
      if (rows.length === 10) matches.push(rows);
    }
  }
  if (matches.length < 500) {
    console.log(`partidas utilizaveis da lista congelada: ${matches.length} (precisa de 500).`);
    process.exit(1);
  }
  return { matches, skippedUnseen, seenFile };
}

function fitContrib() {
  const { matches, skippedUnseen, seenFile } = loadContribMatches('glint-seen-2026-11-21.json');

  /**
   * v4: UM coeficiente de duracao para core, suporte e sem papel. Descida em blocos (convexa):
   * com beta fixo, cada papel ajusta os oito pesos sobre y - beta x minutos; com os papeis
   * fixos, beta sai do residuo centrado dentro de cada papel (cada papel tem intercepto proprio).
   * Na escala da tela o mesmo k multiplica tudo, entao o beta continua comum; os pesos sem papel
   * imitam a nota do detalhe com esse mesmo beta.
   */
  const fitShared = (ms) => {
    const tr = ms.flat();
    const groups = { core: tr.filter((r) => r.core), support: tr.filter((r) => !r.core) };
    let beta = 0;
    let sets;
    for (let it = 0; it < 200; it++) {
      sets = {};
      for (const [k, rows] of Object.entries(groups)) sets[k] = fitLinear(rows.map((r) => ({ ...r, y: r.y - beta * r.dur })), { nonNegative: true });
      let num = 0, den = 0;
      for (const [k, rows] of Object.entries(groups)) {
        const res = rows.map((r) => r.y - rawPredict(sets[k], r));
        const mr = res.reduce((a, v) => a + v, 0) / rows.length;
        const md = rows.reduce((a, r) => a + r.dur, 0) / rows.length;
        rows.forEach((r, i) => { num += (res[i] - mr) * (r.dur - md); den += (r.dur - md) ** 2; });
      }
      const next = num / den;
      if (Math.abs(next - beta) < 1e-10) { beta = next; break; }
      beta = next;
    }
    for (const k of Object.keys(sets)) sets[k] = [...sets[k], beta];
    const scaled = toScreenScale(sets, [['core', groups.core], ['support', groups.support]]);
    const bs = scaled.core[METRICS.length + 1];
    const asDetail = tr.map((r) => ({ ...r, y: rawPredict(r.core ? scaled.core : scaled.support, r) - bs * r.dur }));
    return { ...scaled, any: [...fitLinear(asDetail, { nonNegative: true }), bs] };
  };
  const fitSets = (ms, opts) => {
    if (opts.sharedDuration) return fitShared(ms);
    const tr = ms.flat();
    const fitter = (rows) => fitLinear(rows, opts);
    const sets = { core: fitter(tr.filter((r) => r.core)), support: fitter(tr.filter((r) => !r.core)) };
    const scaled = toScreenScale(sets, [['core', tr.filter((r) => r.core)], ['support', tr.filter((r) => !r.core)]]);
    if (opts.distillAny) {
      // v3: os pesos sem papel aprendem a NOTA DO DETALHE (por papel, sem o corte em 0..100),
      // nao a contribuicao — a lista imita o detalhe (R8). Ja sai na escala da tela.
      const asDetail = tr.map((r) => ({ ...r, y: rawPredict(r.core ? scaled.core : scaled.support, r) }));
      return { ...scaled, any: fitter(asDetail) };
    }
    return { ...scaled, any: toScreenScale({ any: fitter(tr) }, [['any', tr]]).any };
  };
  const screen = (w, r) => Math.round(Math.max(0, Math.min(100, rawPredict(w, r))));
  const byRoleOf = (W) => (r) => screen(r.core ? W.core : W.support, r);
  const noRoleOf = (W) => (r) => screen(W.any, r);

  /** v5: fatia de core por heroi (linhas em posicao 1-3 / linhas), so com HERO_SHARE_MIN_ROWS+. */
  const heroShare = (ms) => {
    const c = {};
    for (const r of ms.flat()) { const h = (c[r.hero] = c[r.hero] || { n: 0, core: 0 }); h.n++; if (r.core) h.core++; }
    return Object.fromEntries(Object.entries(c).filter(([, h]) => h.n >= HERO_SHARE_MIN_ROWS).map(([k, h]) => [k, h.core / h.n]));
  };
  /** v5: a nota sem posicao — o detalhe esperado para o heroi; sem fatia, os pesos sem papel. */
  const listOf = (W, share) => (r) => {
    const p = share[r.hero];
    if (p === undefined) return screen(W.any, r);
    return Math.round(Math.max(0, Math.min(100, p * rawPredict(W.core, r) + (1 - p) * rawPredict(W.support, r))));
  };

  const hold = matches.filter((m) => m[0].id % 5 === 0);
  const fitPart = matches.filter((m) => m[0].id % 5 !== 0);
  const V4 = { sharedDuration: true };
  const V3 = { withDuration: true, nonNegative: true, distillAny: true };
  const V2 = { withDuration: true, nonNegative: true };
  const V1 = { withDuration: false, nonNegative: true };
  const CONTROL = { withDuration: true, nonNegative: false };
  const part = { v4: fitSets(fitPart, V4), v3: fitSets(fitPart, V3), v2: fitSets(fitPart, V2), v1: fitSets(fitPart, V1), control: fitSets(fitPart, CONTROL) };
  // R8 no holdout: a nota da lista (sem papel) contra a do detalhe (por papel), por linha.
  const r8 = (W) => { const f = hold.flat(); return Number(corr(f.map(byRoleOf(W)), f.map(noRoleOf(W))).toFixed(3)); };
  const kda3 = (r) => (100 * (r.x[2] + r.x[3] + r.x[4])) / 3;
  const validation = {
    holdoutMatches: hold.length,
    candidate: { byRole: withinTeam(hold, byRoleOf(part.v4)), noRole: withinTeam(hold, noRoleOf(part.v4)) },
    v3: { byRole: withinTeam(hold, byRoleOf(part.v3)), noRole: withinTeam(hold, noRoleOf(part.v3)) },
    v2AnyOnTarget: { byRole: withinTeam(hold, byRoleOf(part.v2)), noRole: withinTeam(hold, noRoleOf(part.v2)) },
    v1NoDuration: { byRole: withinTeam(hold, byRoleOf(part.v1)), noRole: withinTeam(hold, noRoleOf(part.v1)) },
    unconstrained: { byRole: withinTeam(hold, byRoleOf(part.control)), noRole: withinTeam(hold, noRoleOf(part.control)) },
    kda3: withinTeam(hold, kda3),
  };
  // R3 no holdout: correlacao da nota com a duracao, e IC95 reamostrando PARTIDAS (a duracao
  // é da partida; reamostrar linhas estreitaria o intervalo dez vezes).
  const r3 = (ms, score) => {
    const r = (sample) => { const f = sample.flat(); return corr(f.map(score), f.map((x) => x.dur)); };
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const boots = Array.from({ length: 500 }, () => r(ms.map(() => ms[Math.floor(rnd() * ms.length)]))).sort((a, b) => a - b);
    return { r: Number(r(ms).toFixed(3)), ci95: [Number(boots[12].toFixed(3)), Number(boots[487].toFixed(3))] };
  };
  const hold742 = hold.filter((m) => m[0].patch === TEST_PATCH);
  validation.R3 = {
    candidateByRole: r3(hold, byRoleOf(part.v4)), candidateNoRole: r3(hold, noRoleOf(part.v4)),
    candidateByRole742: r3(hold742, byRoleOf(part.v4)), holdout742Matches: hold742.length,
    v1ByRole: r3(hold, byRoleOf(part.v1)),
  };
  // R1 no holdout, como o measure-glint: mediana de cada posicao contra o p40-p60 da escala.
  const r1 = (ms, score) => {
    const f = ms.flat();
    const v = f.map(score);
    const lo = quant(v, 0.4), hi = quant(v, 0.6);
    const meds = [1, 2, 3, 4, 5].map((p) => quant(f.filter((r) => r.pos === p).map(score), 0.5));
    return { pass: meds.every((m) => m >= lo && m <= hi), medians: meds, band: [lo, hi] };
  };
  validation.R1 = {
    byRole: r1(hold, byRoleOf(part.v4)), noRole: r1(hold, noRoleOf(part.v4)),
    byRole742: r1(hold742, byRoleOf(part.v4)), noRole742: r1(hold742, noRoleOf(part.v4)),
  };
  const sharePart = heroShare(fitPart);
  const listV5 = listOf(part.v4, sharePart);
  const holdFlat = hold.flat();
  validation.v5 = {
    heroesWithShare: Object.keys(sharePart).length,
    holdoutRowsWithShare: Number(((100 * holdFlat.filter((r) => sharePart[r.hero] !== undefined).length) / holdFlat.length).toFixed(1)),
    R1: r1(hold, listV5), R1_742: r1(hold742, listV5),
    R3: r3(hold, listV5),
    R5: withinTeam(hold, listV5),
    R8: Number(corr(holdFlat.map(byRoleOf(part.v4)), holdFlat.map(listV5)).toFixed(3)),
  };
  validation.R8 = { candidate: r8(part.v4), v3: r8(part.v3), v2AnyOnTarget: r8(part.v2), v1: r8(part.v1) };
  // Linearidade, na parte do AJUSTE (nunca no holdout): nota media por faixa de duracao.
  const bands = [[0, 25], [25, 30], [30, 35], [35, 40], [40, 45], [45, 50], [50, 60], [60, 999]];
  const fitFlat = fitPart.flat();
  const linearity = bands.map(([lo, hi]) => {
    const rs = fitFlat.filter((r) => r.minutes >= lo && r.minutes < hi);
    const avg = (f) => Number((rs.reduce((a, r) => a + f(r), 0) / rs.length).toFixed(1));
    return { band: `${lo}-${hi === 999 ? '' : hi}`, rows: rs.length, candidate: avg(byRoleOf(part.v4)), candidateNoRole: avg(noRoleOf(part.v4)), v1: avg(byRoleOf(part.v1)) };
  });

  const W = fitSets(matches, V4);
  const flat = matches.flat();
  const g = flat.map(byRoleOf(W)).sort((a, b) => a - b);
  const thresholds = {};
  for (const [name, rate] of Object.entries(TARGET_RATES.high)) thresholds[name] = g[g.length - Math.round(rate * g.length)];
  for (const [name, rate] of Object.entries(TARGET_RATES.low)) thresholds[name] = g[Math.round(rate * g.length) - 1];
  const fired = (t, high) => Number(((100 * g.filter((v) => (high ? v >= t : v <= t)).length) / g.length).toFixed(1));
  const nine = METRICS.length + 1;

  const block = {
    fittedAt: new Date().toISOString().slice(0, 10),
    target: 'contrib',
    version: 5,
    seenFile: path.basename(seenFile),
    trainMatches: matches.length,
    trainByPatch: { '7.41': matches.filter((m) => m[0].patch === TRAIN_PATCH).length, '7.42': matches.filter((m) => m[0].patch === TEST_PATCH).length },
    metrics: METRICS,
    weights: Object.fromEntries(Object.entries(W).map(([k, w]) => [k, w.slice(0, nine).map((v) => Number(v.toFixed(2)))])),
    /** Pontos de Glint por minuto de partida (normalizacao, fora de R9), minuto com teto. */
    duration: {
      capMinutes: DURATION_CAP_MIN,
      ...Object.fromEntries(Object.entries(W).map(([k, w]) => [k, Number(w[nine].toFixed(3))])),
    },
    /** v5: fatia de core do heroi (por hero_id), para a nota sem posicao. */
    heroCoreShare: Object.fromEntries(Object.entries(heroShare(matches)).map(([k, v]) => [k, Number(v.toFixed(3))])),
    heroCoreShareMinRows: HERO_SHARE_MIN_ROWS,
    thresholds,
    thresholdRates: Object.fromEntries([
      ...Object.keys(TARGET_RATES.high).map((k) => [k, fired(thresholds[k], true)]),
      ...Object.keys(TARGET_RATES.low).map((k) => [k, fired(thresholds[k], false)]),
    ]),
    median: g[g.length >> 1],
    validation,
    linearity,
  };
  if (process.argv.includes('--json')) return console.log(JSON.stringify(block, null, 2));

  console.log(`GLINT — REAJUSTE CONTRA O ALVO PROPRIO (contribuicao descontada da posicao)`);
  console.log(`lista congelada ${block.seenFile} | partidas ${matches.length} (7.41 ${block.trainByPatch['7.41']}, 7.42 ${block.trainByPatch['7.42']}) | fora da lista e nao lidas: ${skippedUnseen} arquivos`);
  console.log(`\nVALIDACAO INTERNA (${hold.length} partidas com id % 5 === 0, fora do primeiro ajuste) — dentro do time, contra o alvo:`);
  const vl = (name, v) => console.log(`  ${name.padEnd(40)} Spearman ${v.rho.toFixed(3)} | mesmo melhor do time ${v.bestPct}% (${v.teams} times)`);
  vl('v4 (duracao comum), por papel — CANDIDATO', validation.candidate.byRole);
  vl('v4 (duracao comum), sem papel — CANDIDATO', validation.candidate.noRole);
  vl('v3 (duracao por papel), por papel', validation.v3.byRole);
  vl('v3 (duracao por papel), sem papel', validation.v3.noRole);
  vl('v2 (sem papel contra o alvo), sem papel', validation.v2AnyOnTarget.noRole);
  vl('v1 (sem duracao), por papel', validation.v1NoDuration.byRole);
  vl('v1 (sem duracao), sem papel', validation.v1NoDuration.noRole);
  vl('sem restricao de sinal, por papel (controle)', validation.unconstrained.byRole);
  vl('sem restricao de sinal, sem papel (controle)', validation.unconstrained.noRole);
  vl('kda3 (linha de base)', validation.kda3);
  const R3v = validation.R3;
  const r3l = (name, v) => console.log(`  ${name.padEnd(40)} r ${v.r.toFixed(3)} | IC95 [${v.ci95.join(', ')}]`);
  console.log('\nR3 NO HOLDOUT (correlacao com a duracao; teto da regua: |r| <= 0,10):');
  r3l('v4 por papel', R3v.candidateByRole);
  r3l('v4 sem papel', R3v.candidateNoRole);
  r3l(`v4 por papel, so 7.42 (${R3v.holdout742Matches} partidas)`, R3v.candidateByRole742);
  r3l('v1 por papel', R3v.v1ByRole);
  console.log('\nR1 NO HOLDOUT (mediana por posicao 1..5 dentro do p40-p60 da escala), v4:');
  for (const [name, v] of [['por papel', validation.R1.byRole], ['sem papel', validation.R1.noRole], ['por papel, so 7.42', validation.R1.byRole742], ['sem papel, so 7.42', validation.R1.noRole742]]) {
    console.log(`  ${name.padEnd(20)} ${v.pass ? 'PASSA' : 'FALHA'} ${v.medians.join(' ')} | faixa ${v.band.join('-')}`);
  }
  const V5 = validation.v5;
  console.log(`\nV5 — PERNA SEM POSICAO PELA FATIA DE CORE DO HEROI (fatia da parte do ajuste: ${V5.heroesWithShare} herois; ${V5.holdoutRowsWithShare}% das linhas do holdout com fatia):`);
  console.log(`  R1 ${V5.R1.pass ? 'PASSA' : 'FALHA'} ${V5.R1.medians.join(' ')} | faixa ${V5.R1.band.join('-')}   (so 7.42: ${V5.R1_742.pass ? 'PASSA' : 'FALHA'} ${V5.R1_742.medians.join(' ')} | faixa ${V5.R1_742.band.join('-')})`);
  console.log(`  R3 r ${V5.R3.r.toFixed(3)} | IC95 [${V5.R3.ci95.join(', ')}]`);
  console.log(`  R5 Spearman ${V5.R5.rho.toFixed(3)} | mesmo melhor do time ${V5.R5.bestPct}%`);
  console.log(`  R8 (detalhe por papel x lista v5) r ${V5.R8.toFixed(3)} (piso 0,95)`);
  console.log(`\nR8 NO HOLDOUT (lista sem papel x detalhe por papel; piso da regua: r >= 0,95): v4 ${validation.R8.candidate} | v3 ${validation.R8.v3} | v2 ${validation.R8.v2AnyOnTarget} | v1 ${validation.R8.v1}`);
  console.log('\nLINEARIDADE (parte do ajuste, nunca o holdout): nota media por faixa de duracao');
  for (const b of linearity) console.log(`  ${b.band.padEnd(7)} ${String(b.rows).padStart(6)} linhas | v4 por papel ${String(b.candidate).padStart(5)} | v4 sem papel ${String(b.candidateNoRole).padStart(5)} | v1 ${String(b.v1).padStart(5)}`);
  console.log('  Nao é a medida: o veredito sai do measure-glint.cjs --model em partidas depois do segundo congelamento.');
  console.log(`\nLIMIARES por taxa-alvo (linhas do treino, por papel; mediana ${block.median}):`);
  for (const k of [...Object.keys(TARGET_RATES.high), ...Object.keys(TARGET_RATES.low)]) {
    const high = k in TARGET_RATES.high;
    console.log(`  ${k.padEnd(12)} ${high ? '>=' : '<='} ${String(thresholds[k]).padStart(3)}  alvo ${(100 * (high ? TARGET_RATES.high[k] : TARGET_RATES.low[k])).toFixed(0)}% | dispara em ${block.thresholdRates[k]}%`);
  }
  console.log('\npesos (intercepto, depois ' + METRICS.join(', ') + '):');
  for (const [k, w] of Object.entries(block.weights)) console.log(`  ${k.padEnd(8)} ${w.join('  ')}`);
  console.log(`duracao (pontos por minuto, ${DURATION_CAP_MIN ? 'teto ' + DURATION_CAP_MIN + ' min' : 'sem teto'}): core ${block.duration.core} | support ${block.duration.support} | any ${block.duration.any}`);
  console.log('\nbloco candidato: node scripts/fit-glint-experimental.cjs --target contrib --json > <arquivo>; medir com measure-glint.cjs --model <arquivo>');
}

/**
 * MODO `--refine` — o AJUSTE FINO v5.1 (regra no cabecalho, escrita antes da primeira execucao).
 *
 *   node scripts/fit-glint-experimental.cjs --refine --seen .gabarito/glint-seen-2026-11-24.json
 *   ... --base <bloco>   o candidato travado de base (padrao .gabarito/glint-candidate-2026-11-22-v5.json)
 *   ... --json           o bloco candidato
 *
 * Pesos e duracao vem da base, sem reajuste; so saem o deslocamento por posicao, a fatia das
 * cinco posicoes por heroi, o `anyOffset` e os limiares por taxa-alvo.
 */
function fitRefine() {
  const ROOT = path.join(process.cwd(), '.gabarito');
  if (process.argv.indexOf('--seen') < 0) {
    console.log('--refine exige --seen <lista congelada>: o ajuste fino nao tem lista padrao.');
    process.exit(1);
  }
  const baseArg = process.argv.indexOf('--base');
  const baseFile = baseArg > 0 ? path.resolve(process.argv[baseArg + 1]) : path.join(ROOT, 'glint-candidate-2026-11-22-v5.json');
  const base = JSON.parse(fs.readFileSync(baseFile, 'utf-8'));
  if (JSON.stringify(base.metrics) !== JSON.stringify(METRICS) || !base.duration) {
    console.log(`base ${path.basename(baseFile)} invalida: precisa das oito metricas na ordem e do termo de duracao.`);
    process.exit(1);
  }
  const { matches, skippedUnseen, seenFile } = loadContribMatches('glint-seen-2026-11-24.json');

  // Pesos da base na forma de `rawPredict`: [intercepto, ...oito, duracao]. O minuto ja vem com
  // o teto de DURATION_CAP_MIN na linha; a base tem de usar o mesmo teto.
  if (base.duration.capMinutes !== DURATION_CAP_MIN) {
    console.log(`teto de duracao da base (${base.duration.capMinutes}) diferente do script (${DURATION_CAP_MIN}).`);
    process.exit(1);
  }
  const W = Object.fromEntries(['core', 'support', 'any'].map((k) => [k, [...base.weights[k], base.duration[k]]]));
  const roleOfPos = (p) => (p <= 3 ? 'core' : 'support');
  const detRaw = (r) => rawPredict(W[roleOfPos(r.pos)], r);
  const clampRound = (v) => Math.round(Math.max(0, Math.min(100, v)));
  const r2 = (v) => Number(v.toFixed(2));
  const r3n = (v) => Number(v.toFixed(3));

  /** Deslocamentos, fatias e anyOffset tirados das partidas `ms` (arredondados como no bloco). */
  const fitParams = (ms) => {
    const flat = ms.flat();
    const off0 = {};
    for (let p = 1; p <= 5; p++) {
      const rs = flat.filter((r) => r.pos === p);
      off0[p] = -rs.reduce((a, r) => a + detRaw(r), 0) / rs.length;
    }
    const c = SCALE_CENTER - quant(flat.map((r) => detRaw(r) + off0[r.pos]), 0.5);
    const positionOffset = Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, r2(off0[p] + c)]));
    const cnt = {};
    for (const r of flat) { const h = (cnt[r.hero] = cnt[r.hero] || [0, 0, 0, 0, 0]); h[r.pos - 1]++; }
    const heroPositionShare = {};
    for (const [h, a] of Object.entries(cnt)) {
      const n = a.reduce((s, v) => s + v, 0);
      if (n >= HERO_SHARE_MIN_ROWS) heroPositionShare[h] = a.map((v) => r3n(v / n));
    }
    const anyOffset = r2(SCALE_CENTER - quant(flat.map((r) => rawPredict(W.any, r)), 0.5));
    return { positionOffset, heroPositionShare, anyOffset };
  };
  const detailOf = (P) => (r) => clampRound(detRaw(r) + P.positionOffset[r.pos]);
  const listOfP = (P) => (r) => {
    const d = P.heroPositionShare[r.hero];
    if (!d) return clampRound(rawPredict(W.any, r) + P.anyOffset);
    let s = 0;
    for (let i = 0; i < 5; i++) s += d[i] * (rawPredict(W[roleOfPos(i + 1)], r) + P.positionOffset[i + 1]);
    return clampRound(s);
  };
  // A v5 como esta no app: pesos por papel no detalhe; na lista, a fatia de core travada.
  const v5Detail = (r) => clampRound(detRaw(r));
  const v5List = (r) => {
    const p = base.heroCoreShare?.[r.hero];
    if (p === undefined) return clampRound(rawPredict(W.any, r));
    return clampRound(p * rawPredict(W.core, r) + (1 - p) * rawPredict(W.support, r));
  };

  const r1 = (ms, score) => {
    const f = ms.flat();
    const v = f.map(score);
    const lo = quant(v, 0.4), hi = quant(v, 0.6);
    const meds = [1, 2, 3, 4, 5].map((p) => quant(f.filter((r) => r.pos === p).map(score), 0.5));
    return { pass: meds.every((m) => m >= lo && m <= hi), margin: meds.every((m) => m >= lo + 1 && m <= hi - 1), medians: meds, band: [lo, hi] };
  };
  const r3 = (ms, score) => { const f = ms.flat(); return r3n(corr(f.map(score), f.map((x) => x.dur))); };
  const r8 = (ms, a, b) => { const f = ms.flat(); return r3n(corr(f.map(a), f.map(b))); };

  const hold = matches.filter((m) => m[0].id % 5 === 0);
  const fitPart = matches.filter((m) => m[0].id % 5 !== 0);
  const P = fitParams(fitPart);
  const legs = {
    'v5.1 detalhe': detailOf(P), 'v5.1 lista': listOfP(P),
    'v5 detalhe': v5Detail, 'v5 lista': v5List,
  };
  const val = {};
  for (const [k, f] of Object.entries(legs)) val[k] = { R1: r1(hold, f), R3: r3(hold, f), R5: withinTeam(hold, f) };
  const R8new = r8(hold, legs['v5.1 detalhe'], legs['v5.1 lista']);
  const R8old = r8(hold, v5Detail, v5List);
  const lock = {
    R1margin: val['v5.1 detalhe'].R1.margin && val['v5.1 lista'].R1.margin,
    R3: Math.abs(val['v5.1 detalhe'].R3) <= 0.1 && Math.abs(val['v5.1 lista'].R3) <= 0.1,
    R8: R8new >= 0.95,
    R5: val['v5.1 detalhe'].R5.rho >= val['v5 detalhe'].R5.rho - 0.005 && val['v5.1 lista'].R5.rho >= val['v5 lista'].R5.rho - 0.005,
  };
  lock.pass = lock.R1margin && lock.R3 && lock.R8 && lock.R5;

  // O bloco final: parametros de todas as partidas da lista; limiares por taxa-alvo no detalhe.
  const F = fitParams(matches);
  const flat = matches.flat();
  const g = flat.map(detailOf(F)).sort((a, b) => a - b);
  const thresholds = {};
  for (const [name, rate] of Object.entries(TARGET_RATES.high)) thresholds[name] = g[g.length - Math.round(rate * g.length)];
  for (const [name, rate] of Object.entries(TARGET_RATES.low)) thresholds[name] = g[Math.round(rate * g.length) - 1];
  const fired = (t, high) => Number(((100 * g.filter((v) => (high ? v >= t : v <= t)).length) / g.length).toFixed(1));
  const block = {
    fittedAt: new Date().toISOString().slice(0, 10),
    target: 'contrib',
    version: '5.1',
    base: path.basename(baseFile),
    seenFile: path.basename(seenFile),
    trainMatches: matches.length,
    trainByPatch: { '7.41': matches.filter((m) => m[0].patch === TRAIN_PATCH).length, '7.42': matches.filter((m) => m[0].patch === TEST_PATCH).length },
    metrics: METRICS,
    weights: base.weights,
    duration: base.duration,
    positionOffset: F.positionOffset,
    heroPositionShare: F.heroPositionShare,
    heroPositionShareMinRows: HERO_SHARE_MIN_ROWS,
    anyOffset: F.anyOffset,
    thresholds,
    thresholdRates: Object.fromEntries([
      ...Object.keys(TARGET_RATES.high).map((k) => [k, fired(thresholds[k], true)]),
      ...Object.keys(TARGET_RATES.low).map((k) => [k, fired(thresholds[k], false)]),
    ]),
    median: g[g.length >> 1],
    validation: { holdoutMatches: hold.length, fitPartOffsets: P.positionOffset, legs: val, R8: { 'v5.1': R8new, v5: R8old }, lock },
  };
  if (process.argv.includes('--json')) return console.log(JSON.stringify(block, null, 2));

  console.log('GLINT v5.1 — AJUSTE FINO (deslocamento por posicao sobre os pesos da base)');
  console.log(`base ${block.base} | lista ${block.seenFile} | partidas ${matches.length} (7.41 ${block.trainByPatch['7.41']}, 7.42 ${block.trainByPatch['7.42']}) | fora da lista e nao lidas: ${skippedUnseen} arquivos`);
  console.log(`\nVALIDACAO INTERNA (${hold.length} partidas com id % 5 === 0; contem a medida oficial da v5, ja lida: conferencia, nao medida)`);
  console.log(`deslocamentos da parte do ajuste: ${[1, 2, 3, 4, 5].map((p) => `pos ${p} ${P.positionOffset[p]}`).join(' | ')} | anyOffset ${P.anyOffset}`);
  for (const [k, v] of Object.entries(val)) {
    console.log(`  ${k.padEnd(13)} R1 ${v.R1.pass ? 'PASSA' : 'FALHA'}${v.R1.margin ? ' com margem' : ''} ${v.R1.medians.join(' ')} | faixa ${v.R1.band.join('-')} | R3 r ${v.R3.toFixed(3)} | R5 ${v.R5.rho.toFixed(3)} (melhor ${v.R5.bestPct}%)`);
  }
  console.log(`  R8 lista x detalhe: v5.1 ${R8new} | v5 ${R8old}`);
  console.log(`\nREGRA DE TRAVA: R1 com margem ${lock.R1margin ? 'PASSA' : 'FALHA'} | R3 ${lock.R3 ? 'PASSA' : 'FALHA'} | R8 ${lock.R8 ? 'PASSA' : 'FALHA'} | R5 >= v5 - 0,005 ${lock.R5 ? 'PASSA' : 'FALHA'} => ${lock.pass ? 'TRAVA' : 'VOLTA AO DONO'}`);
  console.log(`\nBLOCO FINAL (todas as partidas): ${[1, 2, 3, 4, 5].map((p) => `pos ${p} ${F.positionOffset[p]}`).join(' | ')} | anyOffset ${F.anyOffset} | ${Object.keys(F.heroPositionShare).length} herois com fatia`);
  console.log(`LIMIARES por taxa-alvo (detalhe, todas as linhas; mediana ${block.median}):`);
  for (const k of [...Object.keys(TARGET_RATES.high), ...Object.keys(TARGET_RATES.low)]) {
    const high = k in TARGET_RATES.high;
    console.log(`  ${k.padEnd(12)} ${high ? '>=' : '<='} ${String(thresholds[k]).padStart(3)}  alvo ${(100 * (high ? TARGET_RATES.high[k] : TARGET_RATES.low[k])).toFixed(0)}% | dispara em ${block.thresholdRates[k]}%`);
  }
  console.log('\nbloco: --refine --seen <lista> --json > <arquivo>; medir com measure-glint.cjs --model <arquivo> --seen <as tres listas>');
}

/**
 * MODO `--scale` — a V5.2, ESCALA POR POSICAO (2026-11-29). Escrito ANTES da primeira execucao.
 *
 *   node scripts/fit-glint-experimental.cjs --scale --seen .gabarito/glint-seen-2026-11-29.json
 *   ... --base <bloco>   a v5.1 travada (padrao .gabarito/glint-candidate-2026-11-24-v5.1.json)
 *   ... --json           o bloco candidato (so sai se a regra de trava passar)
 *
 * MOTIVO. Leitura exploratoria da v5.1 na 7.42a (97.200 linhas, todas ja no quarto congelamento):
 * as caudas mudam com a posicao. No detalhe, a posicao 2 cai em <= 15 em 4,9% das linhas e sobe a
 * >= 81 em 3,3%; nas posicoes 1 e 2 a mediana fica ~39 pontos acima do p2,5 e ~30 abaixo do
 * p97,5; suporte quase nao tem cauda (<= 15 em 0,0%, >= 81 em 1,0%). Na lista, a posicao 4 cai em
 * <= 15 em 2,3% e sobe em 0,8%. O dono pediu as mesmas caudas em toda posicao.
 *
 *  - O QUE MUDA: so uma transformacao MONOTONA POR POSICAO sobre a nota da v5.1 antes do corte
 *    (soma crua do papel + deslocamento da posicao): duas retas que se encontram na mediana da
 *    posicao, levada a 50; a de baixo leva o p2,5 da posicao a L, a de cima leva o p97,5 a H
 *    (fora disso, a mesma reta continua). L e H sao o p2,5 e o p97,5 da nota da v5.1, antes do
 *    corte, em todas as linhas: os mesmos para toda posicao, e a escala da tela quase nao muda.
 *    Dentro da posicao a ordem é a mesma da v5.1; entre posicoes, muda. Pesos, duracao,
 *    deslocamento, fatias e `anyOffset` sao os da v5.1 travada (`--base`), sem reajuste.
 *  - A LISTA continua sendo o detalhe ESPERADO para o heroi: soma de s[pos] x T_pos(nota crua do
 *    papel + off[pos]). Heroi sem fatia: pesos sem papel + `anyOffset`, como na v5.1, sem T.
 *  - LIMIARES por taxa-alvo (`TARGET_RATES`), recalculados sobre a nota nova do detalhe.
 *  - DADOS: o quinto congelamento (`--seen .gabarito/glint-seen-2026-11-29.json`; 7.41, 7.42 e
 *    7.42a). Validacao interna em id % 5 === 0, com nos, L, H e limiares tirados SO do resto.
 *    O holdout ja foi lido (é a mesma lista que mostrou o problema): é conferencia, nao medida.
 *  - REGRA DE TRAVA (escrita antes de ver numero). No holdout interno, com os limiares da parte
 *    do ajuste:
 *    (1) caudas no detalhe: em TODA posicao, <= extremeLow e >= extremeHigh entre 1,5% e 3,5%;
 *    (2) caudas na lista: em toda posicao, a maior das duas taxas no maximo o DOBRO da menor (a
 *        posicao 4 da v5.1 dava 2,9 vezes), e as duas pelo menos 0,5%;
 *    (3) R1 passa nas duas pernas COM MARGEM (toda mediana de posicao 1 ponto dentro de p40-p60);
 *    (4) R3 |r| <= 0,10 nas duas pernas;
 *    (5) R8 r >= 0,95;
 *    (6) R5 (Spearman dentro do time) nao cai mais de 0,005 em relacao a v5.1 nas mesmas
 *        partidas, em nenhuma perna.
 *    Mais a PARIDADE: o `computeGlint` do app, com o bloco, reproduz linha a linha as notas do
 *    script (detalhe e lista). UMA execucao: falhou, volta ao dono com os numeros, sem retocar e
 *    rodar de novo sobre o mesmo holdout. Passou: o bloco é travado como
 *    .gabarito/glint-candidate-2026-11-29-v5.2.json (somente leitura) e so entra no app depois de
 *    passar na regua (measure-glint.cjs --model, `--patch 7.42a`, as cinco listas no --seen) em
 *    500+ partidas de 7.42a colhidas depois do quinto congelamento, com as caudas por posicao
 *    impressas ao lado.
 *
 * RESULTADO (2026-11-29, a unica execucao; 17.333 partidas, holdout de 3.386): NAO TRAVOU.
 * Passaram caudas no detalhe (todas as posicoes entre 2,45% e 3,41%; a v5.1 dava 0% de caveira
 * ao suporte e 5,8% ao mid), R1 com margem, R3, R8 (0,981; v5.1 0,974) e a paridade (346.660
 * notas, nenhuma diferente). Falharam:
 *  - caudas na LISTA: posicao 4 com 5,29% de caveira e 1,82% de estrela (2,9 vezes; a v5.1
 *    dava 3,07/0,78). Esticar o fundo do suporte (x1,61) pesa no heroi misto, que a lista ja
 *    media com os pesos de core;
 *  - R5: 0,510 contra 0,524 da v5.1 no detalhe e 0,459 contra 0,471 na lista (-0,014 e -0,012;
 *    teto -0,005). A referencia concorda MENOS quando o suporte ganha cauda de baixo: parte da
 *    assimetria por posicao é o alvo, nao defeito da escala.
 * Pela regra, voltou ao dono sem bloco; nada foi retocado. O `positionScale` de `glint.ts`
 * ficou (opcional, ausente na v5.1) para medir uma variante sem copiar a formula.
 *
 * V5.3 — ESCALA POR POSICAO + ROTA NA LISTA (`--scale --lane`, 2026-11-29). Escrito ANTES da
 * primeira execucao deste modo.
 * O dono preferiu a distribuicao da v5.2 ("é muito desmotivante para um jogador abrir o glint e so
 * ver numeros muito baixos") e mandou seguir com ela como v5.3, ACEITANDO a queda do R5 que a
 * travou (~0,013 nas duas pernas): por decisao dele, o R5 da v5.3 nao é comparado com o da v5.1.
 * O que faltava era a posicao 4 da lista. Leitura exploratoria sobre o mesmo quinto congelamento
 * (nada entrou depois dele): a fatia do heroi acerta a posicao exata em 67% das linhas e a pos 4
 * em 49%; com o `lane_role` da partida (1 safe, 2 mid, 3 off, 4 selva — so em partida parseada,
 * e a lista ja o pede), 92% e 86%. Inferir pelas estatisticas da partida foi DESCARTADO: um core
 * que foi mal parece suporte, e a caveira do core caia de 3,4% para 0,4% — a nota se
 * corrigindo sozinha.
 *  - O QUE MUDA sobre a v5.2: so a LISTA. Com rota, a fatia de posicoes do heroi é multiplicada
 *    por P(rota | posicao) e normalizada antes da media; sem rota (partida nao parseada), a fatia
 *    sozinha, como na v5.2. P(rota | posicao) sai das linhas com rota, uma tabela 5 x 4 com +1
 *    em cada celula (`laneGivenPosition`). Escala, nos, limiares e o detalhe sao os da v5.2,
 *    recalculados do mesmo jeito.
 *  - DADOS: o quinto congelamento, como a v5.2. Validacao interna em id % 5 === 0, com a tabela,
 *    os nos e os limiares tirados SO do resto.
 *  - REGRA DE TRAVA (escrita antes de ver numero). No holdout, com os limiares da parte do ajuste:
 *    (1) caudas no detalhe como na v5.2 (toda posicao entre 1,5% e 3,5%, as duas);
 *    (2) caudas na lista COM ROTA: em toda posicao, a maior no maximo o dobro da menor, as duas
 *        pelo menos 0,5%;
 *    (3) R1 com margem no detalhe e na lista com rota; (4) R3 |r| <= 0,10 nas duas;
 *    (5) R8 r >= 0,95 entre detalhe e lista com rota;
 *    (6) a rota nao piora a lista: R5 da lista com rota >= R5 da lista sem rota - 0,005;
 *    (7) paridade com o `computeGlint` do app (detalhe, lista com rota e lista sem rota).
 *    A lista SEM rota (partida nao parseada) é relatada, nao decide: ela é a v5.2, ja conhecida.
 *    UMA execucao; falhou, volta ao dono. Passou: travado como
 *    .gabarito/glint-candidate-2026-11-29-v5.3.json e medido pela rotina em 7.42a depois do
 *    quinto congelamento (a partir de 500 partidas), com as caudas por posicao.
 *
 * RESULTADO (2026-11-29, a unica execucao): NAO TRAVOU, por um criterio e por pouco. Caudas da
 * lista com rota: posicao 4 com 4,44% de caveira e 2,19% de estrela, 2,03 vezes (teto 2,0; a
 * v5.2 sem rota dava 2,9 e a v5.1, 3,9). Passou o resto: caudas do detalhe, R1 com margem, R3,
 * R8 0,989 (v5.1 0,974), paridade (519.990 notas, nenhuma diferente) e o R5 da lista, que a rota
 * SUBIU de 0,459 para 0,483 (acima dos 0,471 da v5.1). A rota separa bem mid, safe e off, mas nao
 * separa pos 3 de pos 4 (as duas na off: 99% e 95%) nem pos 1 de pos 5 (safe: 99,6% e 97,5%):
 * dentro da rota quem decide é a fatia do heroi, e é ai que sobra o resto do defeito da pos 4.
 * Voltou ao dono, sem bloco.
 *
 * DECISAO DO DONO (2026-11-29, depois do resultado acima): "Pode subir a 5.3 para o app". A
 * exceção fica registrada no bloco (`ownerDecision`), gerado com `--aceito-pelo-dono`, que so
 * vale para este modo e nao mexe em numero nenhum: a regra de trava continua FALHA no bloco. O
 * mesmo pedido fixou a estrela em 80 (o script da 81 pela taxa-alvo de 2,5%); a taxa medida de 80
 * vai ao lado de `extremeHigh` em `glint.ts`. Para a v5.3 FICAR, a regra da medida oficial foi
 * escrita no mesmo dia, antes da coleta de 30/11 (docs/PROPOSTA-REGUA-GLINT.md, "v5.3: regra
 * para ficar").
 */
async function fitScale() {
  const LANE = process.argv.includes('--lane');
  const VER = LANE ? '5.3' : '5.2';
  const ROOT = path.join(process.cwd(), '.gabarito');
  if (process.argv.indexOf('--seen') < 0) {
    console.log('--scale exige --seen <lista congelada>.');
    process.exit(1);
  }
  const baseArg = process.argv.indexOf('--base');
  const baseFile = baseArg > 0 ? path.resolve(process.argv[baseArg + 1]) : path.join(ROOT, 'glint-candidate-2026-11-24-v5.1.json');
  const base = JSON.parse(fs.readFileSync(baseFile, 'utf-8'));
  if (JSON.stringify(base.metrics) !== JSON.stringify(METRICS) || !base.duration || !base.positionOffset || !base.heroPositionShare) {
    console.log(`base ${path.basename(baseFile)} invalida: precisa da v5.1 (metricas, duracao, deslocamento e fatias).`);
    process.exit(1);
  }
  if (base.duration.capMinutes !== DURATION_CAP_MIN) {
    console.log(`teto de duracao da base (${base.duration.capMinutes}) diferente do script (${DURATION_CAP_MIN}).`);
    process.exit(1);
  }
  const { matches, skippedUnseen, seenFile } = loadContribMatches('glint-seen-2026-11-29.json');

  const W = Object.fromEntries(['core', 'support', 'any'].map((k) => [k, [...base.weights[k], base.duration[k]]]));
  const roleOfPos = (p) => (p <= 3 ? 'core' : 'support');
  const OFF = base.positionOffset;
  const SHARE = base.heroPositionShare;
  /** A nota da v5.1 antes do corte, na posicao `p` (o papel sai da posicao). */
  const preAt = (r, p) => rawPredict(W[roleOfPos(p)], r) + OFF[p];
  const clampRound = (v) => Math.round(Math.max(0, Math.min(100, v)));
  const r2 = (v) => Number(v.toFixed(2));
  const r3n = (v) => Number(v.toFixed(3));
  const r4 = (v) => Number(v.toFixed(4));

  /** Nos por posicao e alvos L/H tirados das partidas `ms` (arredondados como no bloco). */
  const fitScaleParams = (ms) => {
    const flat = ms.flat();
    const all = flat.map((r) => preAt(r, r.pos));
    const L = r2(quant(all, 0.025)), H = r2(quant(all, 0.975));
    const positionScale = {};
    for (let p = 1; p <= 5; p++) {
      const v = flat.filter((r) => r.pos === p).map((r) => preAt(r, p));
      const lo = quant(v, 0.025), mid = quant(v, 0.5), hi = quant(v, 0.975);
      positionScale[p] = { center: r2(mid), below: r4((SCALE_CENTER - L) / (mid - lo)), above: r4((H - SCALE_CENTER) / (hi - mid)) };
    }
    return { L, H, positionScale };
  };
  const T = (S, p, v) => {
    const s = S.positionScale[p];
    return SCALE_CENTER + (v - s.center) * (v < s.center ? s.below : s.above);
  };
  const detailOf = (S) => (r) => clampRound(T(S, r.pos, preAt(r, r.pos)));
  /** P(rota | posicao) das linhas com rota, +1 em cada celula (rota 1 a 4). */
  const laneFit = (ms) => {
    const out = {};
    const flat = ms.flat().filter((r) => r.lr);
    for (let p = 1; p <= 5; p++) {
      const c = [1, 1, 1, 1];
      for (const r of flat) if (r.pos === p) c[r.lr - 1]++;
      const n = c.reduce((a, b) => a + b, 0);
      out[p] = Object.fromEntries(c.map((v, i) => [i + 1, r4(v / n)]));
    }
    return out;
  };
  /** A fatia do heroi, atualizada pela rota quando ha rota e tabela (igual ao `computeGlint`). */
  const shareOf = (r, LG) => {
    const d = SHARE[r.hero];
    if (!d || !LG || !r.lr) return d;
    const w = d.map((v, i) => v * (LG[i + 1]?.[r.lr] ?? 0));
    const t = w.reduce((a, b) => a + b, 0);
    return t > 0 ? w.map((v) => v / t) : d;
  };
  const listOf = (S, LG = null) => (r) => {
    const d = shareOf(r, LG);
    if (!d) return clampRound(rawPredict(W.any, r) + base.anyOffset);
    let s = 0;
    for (let i = 0; i < 5; i++) s += d[i] * (S ? T(S, i + 1, preAt(r, i + 1)) : preAt(r, i + 1));
    return clampRound(s);
  };
  const v51Detail = (r) => clampRound(preAt(r, r.pos));
  /** Linha de base do tooltip: media dos percentis de abate, morte e assistencia, como no measure-glint. */
  const kda3 = (r) => (100 * (r.x[2] + r.x[3] + r.x[4])) / 3;
  const v51List = listOf(null);

  const thresholdsOf = (vals) => {
    const g = [...vals].sort((a, b) => a - b);
    const t = {};
    for (const [name, rate] of Object.entries(TARGET_RATES.high)) t[name] = g[g.length - Math.round(rate * g.length)];
    for (const [name, rate] of Object.entries(TARGET_RATES.low)) t[name] = g[Math.round(rate * g.length) - 1];
    return t;
  };
  const pctOf = (a, f) => Number(((100 * a.filter(f).length) / a.length).toFixed(2));
  /** Por posicao: [% <= extremeLow, % >= extremeHigh]. */
  const tails = (ms, score, t) => {
    const f = ms.flat();
    return Object.fromEntries([1, 2, 3, 4, 5].map((p) => {
      const v = f.filter((r) => r.pos === p).map(score);
      return [p, [pctOf(v, (x) => x <= t.extremeLow), pctOf(v, (x) => x >= t.extremeHigh)]];
    }));
  };
  const r1 = (ms, score) => {
    const f = ms.flat();
    const v = f.map(score);
    const lo = quant(v, 0.4), hi = quant(v, 0.6);
    const meds = [1, 2, 3, 4, 5].map((p) => quant(f.filter((r) => r.pos === p).map(score), 0.5));
    return { pass: meds.every((m) => m >= lo && m <= hi), margin: meds.every((m) => m >= lo + 1 && m <= hi - 1), medians: meds, band: [lo, hi] };
  };
  const r3 = (ms, score) => { const f = ms.flat(); return r3n(corr(f.map(score), f.map((x) => x.dur))); };
  const r8 = (ms, a, b) => { const f = ms.flat(); return r3n(corr(f.map(a), f.map(b))); };

  const hold = matches.filter((m) => m[0].id % 5 === 0);
  const fitPart = matches.filter((m) => m[0].id % 5 !== 0);
  const P = fitScaleParams(fitPart);
  const tP = thresholdsOf(fitPart.flat().map(detailOf(P)));
  const t51 = thresholdsOf(fitPart.flat().map(v51Detail));
  const LGp = LANE ? laneFit(fitPart) : null;
  const legs = LANE
    ? { 'v5.3 detalhe': detailOf(P), 'v5.3 lista': listOf(P, LGp), 'v5.3 sem rota': listOf(P), 'v5.1 detalhe': v51Detail, 'v5.1 lista': v51List }
    : { 'v5.2 detalhe': detailOf(P), 'v5.2 lista': listOf(P), 'v5.1 detalhe': v51Detail, 'v5.1 lista': v51List };
  const val = {};
  for (const [k, f] of Object.entries(legs)) {
    val[k] = { R1: r1(hold, f), R3: r3(hold, f), R5: withinTeam(hold, f), tails: tails(hold, f, k.startsWith('v5.1') ? t51 : tP) };
  }
  const R8new = r8(hold, legs[`v${VER} detalhe`], legs[`v${VER} lista`]);
  const R8old = r8(hold, v51Detail, v51List);
  const R5kda = withinTeam(hold, kda3);
  const vd = val[`v${VER} detalhe`], vl = val[`v${VER} lista`];
  const detTails = Object.values(vd.tails);
  const listTails = Object.values(vl.tails);
  const lock = {
    tailsDetail: detTails.every(([lo, hi]) => lo >= 1.5 && lo <= 3.5 && hi >= 1.5 && hi <= 3.5),
    tailsList: listTails.every(([lo, hi]) => Math.min(lo, hi) >= 0.5 && Math.max(lo, hi) <= 2 * Math.min(lo, hi)),
    R1margin: vd.R1.margin && vl.R1.margin,
    R3: Math.abs(vd.R3) <= 0.1 && Math.abs(vl.R3) <= 0.1,
    R8: R8new >= 0.95,
    // v5.2: contra a v5.1. v5.3: o dono aceitou a queda da v5.2; so a rota nao pode piorar a lista.
    R5: LANE
      ? vl.R5.rho >= val['v5.3 sem rota'].R5.rho - 0.005
      : vd.R5.rho >= val['v5.1 detalhe'].R5.rho - 0.005 && vl.R5.rho >= val['v5.1 lista'].R5.rho - 0.005,
  };

  // O bloco final: nos e alvos de todas as partidas; limiares por taxa-alvo no detalhe.
  const F = fitScaleParams(matches);
  const LG = LANE ? laneFit(matches) : null;
  const flat = matches.flat();
  const g = flat.map(detailOf(F)).sort((a, b) => a - b);
  const thresholds = thresholdsOf(g);
  const fired = (t, high) => Number(((100 * g.filter((v) => (high ? v >= t : v <= t)).length) / g.length).toFixed(1));
  const block = {
    fittedAt: new Date().toISOString().slice(0, 10),
    target: 'contrib',
    version: VER,
    base: path.basename(baseFile),
    seenFile: path.basename(seenFile),
    trainMatches: matches.length,
    trainByPatch: { '7.41': matches.filter((m) => m[0].patch === TRAIN_PATCH).length, '7.42': matches.filter((m) => m[0].patch === TEST_PATCH).length },
    metrics: METRICS,
    weights: base.weights,
    duration: base.duration,
    positionOffset: OFF,
    heroPositionShare: SHARE,
    heroPositionShareMinRows: base.heroPositionShareMinRows,
    anyOffset: base.anyOffset,
    scaleTargets: { low: F.L, center: SCALE_CENTER, high: F.H },
    positionScale: F.positionScale,
    ...(LANE ? { laneGivenPosition: LG } : {}),
    thresholds,
    thresholdRates: Object.fromEntries([
      ...Object.keys(TARGET_RATES.high).map((k) => [k, fired(thresholds[k], true)]),
      ...Object.keys(TARGET_RATES.low).map((k) => [k, fired(thresholds[k], false)]),
    ]),
    median: g[g.length >> 1],
    p10p90: [quant(g, 0.1), quant(g, 0.9)],
    validation: { holdoutMatches: hold.length, fitPartScale: P, fitPartLanes: LGp, fitPartThresholds: tP, legs: val, R5kda3: R5kda, R8: { [`v${VER}`]: R8new, 'v5.1': R8old }, lock },
  };

  // PARIDADE: o `computeGlint` do app com o bloco tem de dar as mesmas notas que o script.
  const vite = await import(require('url').pathToFileURL(require.resolve('vite', { paths: [process.cwd()] })).href);
  const { module: G } = await vite.runnerImport(path.resolve('src/utils/glint.ts'), { configFile: false, logLevel: 'error' });
  let parityRows = 0, parityDiff = 0, parityMax = 0;
  const detF = detailOf(F), listF = listOf(F, LG), listNoLane = listOf(F);
  for (const r of flat) {
    const pct = Object.fromEntries(METRICS.map((m, i) => [m, r.x[i]]));
    const a = G.computeGlint(pct, roleOfPos(r.pos), r.minutes * 60, block, r.hero, r.pos);
    const b = G.computeGlint(pct, null, r.minutes * 60, block, r.hero, undefined, LANE ? r.lr : undefined);
    const pairs = [[a, detF(r)], [b, listF(r)]];
    if (LANE) pairs.push([G.computeGlint(pct, null, r.minutes * 60, block, r.hero), listNoLane(r)]);
    for (const [app, mine] of pairs) {
      parityRows++;
      const d = typeof app === 'number' ? Math.abs(app - mine) : Infinity;
      if (d > 0) parityDiff++;
      parityMax = Math.max(parityMax, d);
    }
  }
  lock.parity = parityMax <= 1 && parityDiff / parityRows <= 0.001;
  lock.pass = Object.values(lock).every(Boolean);
  block.validation.parity = { rows: parityRows, differ: parityDiff, maxDiff: parityMax };

  if (process.argv.includes('--json')) {
    if (!lock.pass && LANE && process.argv.includes('--aceito-pelo-dono')) {
      block.ownerDecision = {
        at: '2026-11-29',
        said: 'Pode subir a 5.3 para o app',
        failed: Object.entries(lock).filter(([k, v]) => k !== 'pass' && !v).map(([k]) => k),
        why: 'pos 4 da lista com rota 2,03 vezes (teto 2,0); o resto da regra passou. A regra para ficar é a da medida oficial em partidas novas.',
      };
      return console.log(JSON.stringify(block, null, 2));
    }
    if (!lock.pass) { console.error('regra de trava FALHOU: sem bloco. Rode sem --json para ver os numeros.'); process.exit(1); }
    return console.log(JSON.stringify(block, null, 2));
  }
  const fmtT = (t) => [1, 2, 3, 4, 5].map((p) => `pos ${p} ${t[p][0]}/${t[p][1]}`).join(' | ');
  console.log(LANE ? 'GLINT v5.3 — ESCALA POR POSICAO + ROTA NA LISTA' : 'GLINT v5.2 — ESCALA POR POSICAO (transformacao monotona por posicao sobre a v5.1)');
  if (LANE) console.log(`linhas com rota: ${(100 * flat.filter((r) => r.lr).length / flat.length).toFixed(1)}% | P(rota|posicao) do bloco: ${[1, 2, 3, 4, 5].map((p) => `pos ${p} ${Object.values(LG[p]).join('/')}`).join(' | ')}`);
  console.log(`base ${block.base} | lista ${block.seenFile} | partidas ${matches.length} (7.41 ${block.trainByPatch['7.41']}, 7.42+7.42a ${block.trainByPatch['7.42']}) | fora da lista: ${skippedUnseen} arquivos`);
  console.log(`\nVALIDACAO INTERNA (${hold.length} partidas com id % 5 === 0; ja lidas: conferencia, nao medida)`);
  console.log(`parte do ajuste: L ${P.L} H ${P.H} | limiares v${VER} <=${tP.extremeLow} >=${tP.extremeHigh} | v5.1 <=${t51.extremeLow} >=${t51.extremeHigh}`);
  for (const [k, v] of Object.entries(val)) {
    console.log(`  ${k.padEnd(13)} R1 ${v.R1.pass ? 'PASSA' : 'FALHA'}${v.R1.margin ? ' com margem' : ''} ${v.R1.medians.join(' ')} | faixa ${v.R1.band.join('-')} | R3 r ${v.R3.toFixed(3)} | R5 ${v.R5.rho.toFixed(3)} (melhor ${v.R5.bestPct}%)`);
    console.log(`  ${''.padEnd(13)} caudas (% baixo/% alto) ${fmtT(v.tails)}`);
  }
  console.log(`  R8 lista x detalhe: v${VER} ${R8new} | v5.1 ${R8old} | R5 do kda3 (linha de base): ${R5kda.rho.toFixed(3)}`);
  console.log(`  paridade com o app: ${parityRows} notas, ${parityDiff} diferentes, maior diferenca ${parityMax}`);
  const S = (b) => (b ? 'PASSA' : 'FALHA');
  console.log(`\nREGRA DE TRAVA: caudas detalhe ${S(lock.tailsDetail)} | caudas lista ${S(lock.tailsList)} | R1 com margem ${S(lock.R1margin)} | R3 ${S(lock.R3)} | R8 ${S(lock.R8)} | ${LANE ? 'R5 lista com rota >= sem rota - 0,005' : 'R5 >= v5.1 - 0,005'} ${S(lock.R5)} | paridade ${S(lock.parity)} => ${lock.pass ? 'TRAVA' : 'VOLTA AO DONO'}`);
  console.log(`\nBLOCO FINAL (todas as partidas): L ${F.L} H ${F.H} | ${[1, 2, 3, 4, 5].map((p) => `pos ${p} ${F.positionScale[p].center} x${F.positionScale[p].below}/x${F.positionScale[p].above}`).join(' | ')}`);
  console.log(`mediana ${block.median} | p10-p90 ${block.p10p90.join('-')} | LIMIARES: ${Object.entries(thresholds).map(([k, v]) => `${k} ${v} (${block.thresholdRates[k]}%)`).join(', ')}`);
}

/**
 * MODO `--hero-share <id>` — a FATIA POR POSICAO DE UM HEROI SO (2026-12-13, Bex & Bogg). Regra
 * escrita ANTES do sexto congelamento e desta execucao, em docs/PROPOSTA-REGUA-GLINT.md ("Bex &
 * Bogg na fatia por posicao: regra para ficar").
 *
 *   node scripts/fit-glint-experimental.cjs --hero-share 150 --seen .gabarito/glint-seen-2026-12-13.json
 *   ... --json   o bloco: o candidato v5.3 travado com a fatia do heroi acrescentada
 *
 * Heroi lancado depois do ultimo ajuste nao tem `heroPositionShare`: a nota do historico usa os
 * pesos sem papel, ignora a rota e sai marcada como estimativa. Aqui so a fatia DELE é contada,
 * com a mesma regra do `--refine` (linhas com `position_est`, 100+); pesos, deslocamentos,
 * escala, `laneGivenPosition` e limiares ficam os do GLINT_MODEL do app (a v5.3), lido pelo
 * `runnerImport` — nunca uma copia. Heroi que ja tem fatia é recusado: recontar a de um so seria
 * reajuste pela metade.
 *
 * TRAVA (partidas da lista com id % 5 === 0, linhas do heroi com posicao; conferencia, nao
 * medida): media de |historico com rota - detalhe| menor com a fatia do que sem, e |mediana do
 * historico com rota - mediana do detalhe| <= 2. O script tambem confere que a nota de todo
 * outro heroi sai identica nos dois modelos.
 */
async function fitHeroShare() {
  const ROOT = path.join(process.cwd(), '.gabarito');
  const hero = Number(process.argv[process.argv.indexOf('--hero-share') + 1]);
  if (!Number.isInteger(hero) || hero <= 0) { console.log('uso: --hero-share <hero_id> --seen <lista congelada>'); process.exit(1); }
  if (process.argv.indexOf('--seen') < 0) { console.log('--hero-share exige --seen <lista congelada>.'); process.exit(1); }
  const vite = await import(require('url').pathToFileURL(require.resolve('vite', { paths: [process.cwd()] })).href);
  const { module: G } = await vite.runnerImport(path.resolve('src/utils/glint.ts'), { configFile: false, logLevel: 'error' });
  const BASE = G.GLINT_MODEL;
  if (BASE.heroPositionShare?.[hero]) { console.log(`heroi ${hero} ja tem fatia no GLINT_MODEL: recontar a de um so seria reajuste pela metade.`); process.exit(1); }
  if (JSON.stringify(G.GLINT_METRICS) !== JSON.stringify(METRICS)) { console.log('metricas do app diferentes das do script.'); process.exit(1); }
  const { matches, skippedUnseen, seenFile } = loadContribMatches('glint-seen-2026-12-13.json');

  const r3n = (v) => Number(v.toFixed(3));
  const flat = matches.flat();
  const mine = flat.filter((r) => r.hero === hero);
  const cnt = [0, 0, 0, 0, 0];
  for (const r of mine) cnt[r.pos - 1]++;
  const n = mine.length;
  if (n < HERO_SHARE_MIN_ROWS) { console.log(`heroi ${hero}: ${n} linhas com posicao na lista (precisa de ${HERO_SHARE_MIN_ROWS}).`); process.exit(1); }
  const share = cnt.map((v) => r3n(v / n));
  const WITH = { ...BASE, heroPositionShare: { ...BASE.heroPositionShare, [hero]: share } };

  const pctOf = (r) => Object.fromEntries(METRICS.map((k, i) => [k, r.x[i]]));
  const secs = (r) => r.minutes * 60;
  const detail = (r) => G.computeGlint(pctOf(r), G.glintRoleOf(`POSITION_${r.pos}`), secs(r), BASE, r.hero, r.pos);
  const list = (M, r, lane = r.lr) => G.computeGlint(pctOf(r), null, secs(r), M, r.hero, undefined, lane ?? undefined);

  // Todo outro heroi: a mesma nota nos dois modelos (com e sem rota).
  let otherRows = 0, otherDiff = 0;
  for (const r of flat) {
    if (r.hero === hero) continue;
    otherRows++;
    if (list(BASE, r) !== list(WITH, r) || list(BASE, r, null) !== list(WITH, r, null)) otherDiff++;
  }

  const legs = (rows) => {
    const out = {};
    for (const [k, M] of [['sem fatia', BASE], ['com fatia', WITH]]) {
      const d = rows.map((r) => list(M, r) - detail(r));
      const dn = rows.map((r) => list(M, r, null) - detail(r));
      const det = rows.map(detail), li = rows.map((r) => list(M, r));
      out[k] = {
        meanAbs: r3n(d.reduce((a, v) => a + Math.abs(v), 0) / d.length),
        medianGap: quant(li, 0.5) - quant(det, 0.5),
        p10: quant(d, 0.1), p90: quant(d, 0.9),
        r: r3n(corr(li, det)),
        noLaneMeanAbs: r3n(dn.reduce((a, v) => a + Math.abs(v), 0) / dn.length),
        noLaneMedianGap: quant(rows.map((r) => list(M, r, null)), 0.5) - quant(det, 0.5),
      };
    }
    return out;
  };
  const hold = mine.filter((r) => r.id % 5 === 0);
  const val = legs(hold);
  const lock = {
    closer: val['com fatia'].meanAbs < val['sem fatia'].meanAbs,
    center: Math.abs(val['com fatia'].medianGap) <= 2,
    others: otherDiff === 0,
  };
  lock.pass = lock.closer && lock.center && lock.others;

  const v53 = JSON.parse(fs.readFileSync(path.join(ROOT, 'glint-candidate-2026-11-29-v5.3.json'), 'utf-8'));
  const block = {
    ...v53,
    heroPositionShare: { ...v53.heroPositionShare, [hero]: share },
    heroShareAdded: {
      hero, share, rows: n, byPosition: cnt, fittedAt: new Date().toISOString().slice(0, 10),
      seenFile: path.basename(seenFile), base: 'GLINT_MODEL v5.3 do app (src/utils/glint.ts)',
      validation: { holdoutRows: hold.length, legs: val, all: legs(mine), otherRows, otherDiff },
      lock,
    },
  };
  if (process.argv.includes('--json')) return console.log(JSON.stringify(block, null, 2));

  console.log(`GLINT v5.3 — FATIA POR POSICAO DO HEROI ${hero} (o resto travado)`);
  console.log(`lista ${path.basename(seenFile)} | partidas ${matches.length} | linhas do heroi com posicao ${n} | fora da lista e nao lidas: ${skippedUnseen} arquivos`);
  console.log(`por posicao: ${cnt.join(' / ')} -> fatia ${share.join(', ')}`);
  const show = (label, L) => {
    console.log(`  ${label}`);
    for (const [k, v] of Object.entries(L)) console.log(`    ${k.padEnd(10)} |lista - detalhe| media ${v.meanAbs} | p10 ${v.p10} p90 ${v.p90} | mediana lista - detalhe ${v.medianGap} | r ${v.r} | sem rota: media ${v.noLaneMeanAbs}, mediana ${v.noLaneMedianGap}`);
  };
  show(`CONFERENCIA (${hold.length} linhas, id % 5 === 0; ja lidas no diagnostico: nao é medida)`, val);
  show(`TODAS AS LINHAS DA LISTA (${n})`, block.heroShareAdded.validation.all);
  console.log(`  outros herois: ${otherRows} linhas, ${otherDiff} com nota diferente`);
  const S = (b) => (b ? 'PASSA' : 'FALHA');
  console.log(`\nREGRA DE TRAVA: mais perto do detalhe ${S(lock.closer)} | centro (<= 2) ${S(lock.center)} | outros herois intactos ${S(lock.others)} => ${lock.pass ? 'TRAVA' : 'VOLTA AO DONO'}`);
  console.log(`\nbloco: --hero-share ${hero} --seen <lista> --json > <arquivo>; medir com measure-glint.cjs --patch 7.42a --hero ${hero} (seis listas)`);
}

(() => {
  if (process.argv.includes('--hero-share')) return fitHeroShare();
  if (process.argv.includes('--scale')) return fitScale();
  if (process.argv.includes('--refine')) return fitRefine();
  if (process.argv.includes('--target')) {
    const t = process.argv[process.argv.indexOf('--target') + 1];
    if (t !== 'contrib') { console.log('uso: --target contrib'); process.exit(1); }
    return fitContrib();
  }
  let files = [];
  try {
    files = fs.readdirSync(DIR).filter((n) => n.endsWith('.json.gz'));
  } catch {
    // tratado abaixo
  }
  const matches = [];
  for (const name of files) {
    let p;
    try {
      p = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, name))).toString('utf-8'));
    } catch {
      continue;
    }
    const st = new Map((p.st?.players || []).map((x) => [x.playerSlot, x]));
    const rows = [];
    for (const o of p.od?.players || []) {
      const s = st.get(o.player_slot);
      const x = METRICS.map((k) => o.benchmarks?.[k]?.pct);
      if (!s || typeof s.imp !== 'number' || x.some((v) => typeof v !== 'number')) continue;
      rows.push({ x, y: s.imp + 50, core: o.position_est >= 1 && o.position_est <= 3, hasRole: o.position_est >= 1 && o.position_est <= 5, patch: p.od.patch });
    }
    // So partida com os dez jogadores rotulados: "melhor da partida" precisa dos dez.
    if (rows.length === 10) matches.push(rows);
  }
  const train = matches.filter((m) => m[0].patch === TRAIN_PATCH);
  const test = matches.filter((m) => m[0].patch === TEST_PATCH);
  if (train.length < 50 || test.length < 50) {
    console.log(`pares insuficientes: treino (7.41) ${train.length}, teste (7.42) ${test.length}. Rode scripts/collect-pairs.cjs.`);
    process.exit(1);
  }

  const tr = train.flat();
  const weights = {
    core: fit(tr.filter((r) => r.hasRole && r.core)),
    support: fit(tr.filter((r) => r.hasRole && !r.core)),
    any: fit(tr),
  };
  const byRole = (r) => predict(r.hasRole ? (r.core ? weights.core : weights.support) : weights.any, r);
  const noRole = (r) => predict(weights.any, r);
  const metrics = { byRole: evaluate(test, byRole), noRole: evaluate(test, noRole) };
  const block = {
    fittedAt: new Date().toISOString().slice(0, 10),
    trainPatch: '7.41',
    trainMatches: train.length,
    testPatch: '7.42',
    testMatches: test.length,
    metrics: METRICS,
    weights: Object.fromEntries(Object.entries(weights).map(([k, w]) => [k, w.map((v) => Number(v.toFixed(2)))])),
    test: metrics,
  };
  if (process.argv.includes('--json')) return console.log(JSON.stringify(block, null, 2));

  console.log(`GLINT EXPERIMENTAL — treino ${train.length} partidas de 7.41 | teste ${test.length} partidas de 7.42`);
  const line = (name, m) => console.log(`  ${name.padEnd(28)} r ${m.r} | erro medio ${m.meanAbsError} | mesmo lado do 50: ${m.sameSidePct}% | mesmo melhor da partida: ${m.sameBestPct}%`);
  line('por papel (partida parseada)', metrics.byRole);
  line('sem papel (nao parseada)', metrics.noRole);
  console.log('  aceite da Fase 4 (nota definitiva): r >= 0,85 | erro <= 9 | lado >= 88% | melhor >= 60%  => NAO atingido: fica "experimental".');
  console.log('  linha de base do plano (calculateCustomImp): r 0,68 | erro 16 | lado 76% | melhor 5/13');

  console.log('\nLIMIARES — a regressao comprime a escala, entao NAO se converte limiar somando 50.');
  console.log('  Para cada limiar de IMP: taxa de disparo no teste e o Glint que dispara na mesma taxa.');
  const flat = test.flat();
  for (const [label, pred] of [['por papel', byRole], ['sem papel', noRole]]) {
    const g = flat.map(pred).sort((a, b) => a - b);
    const imp = flat.map((r) => r.y - 50);
    console.log(`  ${label}: Glint p10/p50/p90 = ${g[Math.floor(g.length * 0.1)]} / ${g[g.length >> 1]} / ${g[Math.floor(g.length * 0.9)]}`);
    for (const t of IMP_THRESHOLDS) {
      const high = t >= 0;
      const rate = imp.filter((v) => (high ? v >= t : v <= t)).length / imp.length;
      // Mesmo quantil do outro lado: os `rate` maiores (ou menores) valores de Glint.
      const k = Math.round(rate * g.length);
      const eq = k === 0 ? null : high ? g[g.length - k] : g[k - 1];
      console.log(`    IMP ${high ? '>=' : '<='} ${String(t).padStart(3)}: ${(100 * rate).toFixed(1).padStart(5)}% das linhas  =>  Glint ${eq === null ? 'nunca dispara' : (high ? '>= ' : '<= ') + eq}`);
    }
  }
  console.log('\npesos (intercepto, depois ' + METRICS.join(', ') + '):');
  for (const [k, w] of Object.entries(block.weights)) console.log(`  ${k.padEnd(8)} ${w.join('  ')}`);
  console.log('\npara colar em src/utils/glint.ts: node scripts/fit-glint-experimental.cjs --json');
})();
