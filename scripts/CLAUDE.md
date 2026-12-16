# scripts/

Ferramentas de manutenção que rodam **fora** do app: nada aqui é importado pelo bundle. Três
geram artefato commitado (ícones, catálogo de itens, tabela de confrontos), uma calcula a versão da release, duas são operacionais e catorze são a
**medição e a coleta do plano de saída da STRATZ** de [docs/PLANO-OPENDOTA.md](../docs/PLANO-OPENDOTA.md).
Depois vieram outros ajustes do mesmo tipo (virada, confrontos, build, chance de vitória): a tabela
abaixo é a lista completa.

## Arquivos

| Arquivo | Como rodar | O que faz |
| --- | --- | --- |
| `generate-glimpse-icons.cjs` | `npm run icons:generate` / `npm run icons:check` | Rasteriza `build/icon.svg` nos 8 tamanhos, monta `build/icon.ico`, copia `public/favicon.svg` e `public/favicon-32.png`, e grava `build/icons.manifest.json`. O `--check` só compara sha256 |
| `sync-items-full.cjs` | `node scripts/sync-items-full.cjs` (sem script npm) | Funde três camadas — o `items.ts` atual, a OpenDota (`constants/item_ids` + `constants/items`) e o datafeed da Valve (`itemlist` + `itemdata` por id), que vence — e **regrava `src/constants/items.ts`** inteiro, incluindo `getItem` e `isNeutralItem`. Imprime o diff (novos, custo, tier) |
| `check-patch-readiness.cjs` | `node scripts/check-patch-readiness.cjs` | Só leitura: diz se Valve, OpenDota e STRATZ já viraram para o patch (constantes `PATCH`, `NEW_ITEM_IDS`, `REMOVED_ITEM_IDS` no topo, editar a cada patch). Lê o token do `stratz_app_config.json` do app e **nunca o imprime** — a saída pode ser colada em qualquer lugar |
| `compare-sources.cjs` | `node scripts/compare-sources.cjs [collect [conta ...]]` | OpenDota × STRATZ nas mesmas partidas: posição, direção de rota, IMP, fatia de dano físico, contagem de mortes e wards — a tabela do §1 do plano — mais a concordância campo a campo que alimenta o aceite da Fase 1. Sem `collect` só relata, offline, sobre o arquivo passado ou o `.gabarito/pairs-*.json` mais recente |
| `sample-control.cjs` | `node scripts/sample-control.cjs [collect]` | Controle e slow **sofridos** por jogador (só a STRATZ mede): distribuição e taxa de disparo por limiar. Sem `collect` só relata, sobre o arquivo passado ou o `.gabarito/control-sample-*.json` mais recente |
| `snapshot-hero-stats.cjs` | `node scripts/snapshot-hero-stats.cjs [--status] [--retry-empty]` | Fotografia de `heroStats.stats`: herói × posição × faixa × minuto, com `matchCount`, em `.gabarito/hero-stats/<data>/`. Retoma do manifesto |
| `collect-pairs.cjs` | `node scripts/collect-pairs.cjs [--lane 7.42a\|7.42\|7.41] [--before id] [--limit N] [--no-volume] [--hero id] [--status]` | O coletor diário (roteiro em [docs/COLETA-GABARITO.md](../docs/COLETA-GABARITO.md)). Numa passada sobre `/parsedMatches` grava **pares** rotulados estratificados em `.gabarito/pairs/` (`{ od, st, gen }`; 5 faixas de ranque × 3 de duração, por patch, uma trilha por patch; sem `--lane`, a mais nova, hoje a 7.42a) e **volume** só-OpenDota em `.gabarito/matches/` (a base da Fase 2). Para sozinho no limite diário da OpenDota e retoma; uma instância por vez. `--hero` (desde 2026-12-10, para Bex & Bogg) filtra a página pelo `public_matches` do explorer antes de pagar a partida e aceita como volume a que a STRATZ ainda não parseou |
| `probe-imp-generator.cjs` | `node scripts/probe-imp-generator.cjs <matchId>` | Acha `matchGenerator` no schema por busca a partir da raiz (hoje `stratz.page.imp.matchGenerator`), monta a seleção por introspecção e guarda a resposta em `.gabarito/` |
| `accept-phase1.cjs` | `node scripts/accept-phase1.cjs [--all] [dir]` | **Aceite da Fase 1.** Roda o `mapOpenDotaMatch` de verdade sobre a metade OpenDota de cada par e compara a **saída do mapper** com a STRATZ: KDA, itens, patrimônio, wards, mortes e posição, por faixa de ranque e por duração. Offline, sem token. Sai com código 1 se o critério não passa |
| `build-benchmarks.cjs` | `node scripts/build-benchmarks.cjs [--show heroi:pos]` | **Agregador da Fase 2.** Da base em disco (pares + volume) para curvas cumulativas por minuto (0 a 60) com n, média, p25, p50 e p75, em dois níveis: herói × posição e herói × core/suporte. Grava `.gabarito/benchmarks/<patch>.json`, **regravado** a cada execução (é derivado). Só célula com 200+ linhas sai `sufficient`. Offline, sem token |
| `fit-glint-experimental.cjs` | `node scripts/fit-glint-experimental.cjs [--json]` · `... --target contrib [--json] [--seen lista]` · `... --refine --seen lista [--base bloco] [--json]` · `... --scale --seen lista [--base bloco] [--json]` · `... --hero-share <id> --seen lista [--json]` | **Ajuste do Glint** (a nota de impacto do app; o nome do script ficou do tempo do experimental). Sem `--target`: regressão dos percentis da OpenDota contra o IMP nos pares, treino em 7.41, teste em 7.42 — a fonte do modelo antigo (até 2026-11-22). Com `--target contrib`: a fonte dos pesos do `GLINT_MODEL` (v5), o **reajuste contra o alvo próprio** (contribuição de `lib/impact.cjs`), só em partidas de uma lista congelada, pesos não negativos, termo de duração comum, fatia de core por herói para a nota sem posição, limiares por taxa-alvo; imprime a validação interna e o bloco candidato. Com `--refine`: o **ajuste fino** v5.1, o `GLINT_MODEL` no ar — pesos e duração da base travada intocados, só deslocamento por posição, fatia das cinco posições por herói e limiares, com a regra de trava no cabeçalho. Com `--scale`: a **tentativa de v5.2** (2026-11-29), escala por posição sobre a v5.1 para igualar estrela e caveira entre posições, com paridade linha a linha contra o `computeGlint` do app; **não travou** (R5 e caudas da lista), resultado no cabeçalho. Com `--scale --lane`: a **tentativa de v5.3**, a mesma escala mais a rota (`lane_role`) na lista; **não travou** por pouco (pos 4 da lista 2,03 vezes, teto 2,0). Com `--hero-share <id>` (2026-12-13, Bex & Bogg): a **fatia por posição de um herói só**, lançado depois do ajuste, com o resto do `GLINT_MODEL` do app travado (lido pelo `runnerImport`); recusa herói que já tem fatia, confere que a nota de todo outro herói sai idêntica e aplica a trava escrita em docs/PROPOSTA-REGUA-GLINT.md. Histórico das versões no cabeçalho. Offline, sem token |
| `fit-lane-verdict.cjs` | `node scripts/fit-lane-verdict.cjs [--json]` | **Ajuste do veredito de rota próprio (Fase 3).** Patrimônio e xp aos 10 min de quem estava na rota, com o mesmo peso (o xp é **decisão do dono**, D1 — as variantes só de patrimônio saíram da lista); a agregação (soma ou média por herói) e a diferença (relativa ou absoluta) são escolhidas **só em 7.41**; a linha de base só-patrimônio segue impressa; limiares por taxa de disparo (empate 25%, atropelo 10%); aceite em 7.41 e 7.42 pelo limite inferior do IC95 de Wilson, com cobertura ao lado; estratos e a conferência do campo `lane`. Termina carregando `src/utils/laneVerdict.ts` pelo `runnerImport` e conferindo, rota a rota, que a função do app reproduz a regra medida. Imprime o bloco de `LANE_VERDICT_MODEL`. Offline, sem token |
| `collect-matchups.cjs` | `node scripts/collect-matchups.cjs [--patch 7.42a] [--page 20000] [--reserve 500] [--max-calls 200]` · `--seed-app` · `--restart` · `--emit-only` | **Confrontos da Fase 5.** Pagina `public_matches` do `/explorer` por `match_id` até a virada do patch: ranqueada, All Draft, 10 min ou mais, dez heróis preenchidos (a linha recém-inserida vem com heróis em 0 e `radiant_win: false`). Soma herói × herói por faixa de ranque e **regrava `src/data/matchups.json`** (gerado, vai no app; agregado cru em `.gabarito/matchups/`). Para com saldo do dia abaixo de `--reserve`; cada chamada ao explorer custa **10** do saldo, e com o patch longo (17 dias em 2026-12-11) a paginação inteira passa de um dia de cota. Desde então **retoma**: o estado vai para `.gabarito/matchups/<patch>.partial.json` a cada página, e a tabela do app só é regravada quando a janela fecha; `--seed-app` parte da tabela commitada e colhe só acima do `window.toMatchId` dela. Timeout do explorer (`{ err, rows: [] }`) é falha, não fim da paginação, e agregado vazio nunca regrava a tabela. Imprime a vitória do Radiant por faixa (perto de 50%) e a fatia de pares com 150+. Funções puras testadas em `tests/scripts/collect-matchups.test.cjs` |
| `refresh-meta-tables.sh` | `npm run meta:refresh` · `PATCH=7.42b npm run meta:refresh` | **Atualiza as duas tabelas do app** (`src/data/`): confrontos, build (`--app`), as metades e o aceite da build (só relata), mais o limiar do confronto ruim por faixa. Log em `.gabarito/logs/meta-refresh-<data>.log`. Rodar antes de cada release; conferir o diff e commitar junto |
| `build-item-table.cjs` | `node scripts/build-item-table.cjs [--patch 7.42a] [--half even\|odd] [--app] [--list-items]` | **Tabela de compras da Fase 5**, das partidas parseadas da coleta passando pelo `mapOpenDotaMatch` do app (`runnerImport`). Item de build = com receita, mais Blink e Shard, menos consumível e intermediário (`NOT_BUILD`); célula e item com 150+; a linha de base do advisor vai pronta (`base`). A vitória sai de `didRadiantWin` (o `MatchPlayer` não tem `isVictory`) e o script aborta com vitória fora de 40–60%. Grava `.gabarito/items/` e, com `--app`, **`src/data/itemBuilds.json`** — no app "em teste" por decisão do dono, porque não passou no aceite. Offline, sem token |
| `fit-matchup-deficit.cjs` | `node scripts/fit-matchup-deficit.cjs [--patch 7.42a]` | **Taxa de disparo do confronto ruim no draft**, por faixa de ranque, com a conta do app (`matchupRowsFor` + `buildThreatProfile` pelo `runnerImport`) sobre os jogadores da coleta, para limiares candidatos. Fonte do `MATCHUP_DEFICIT_MIN`. Offline, sem token |
| `accept-item-builds.cjs` | `node scripts/accept-item-builds.cjs [--patch 7.42a]` | **Aceite da build da Fase 5** (critério escrito antes, no plano): concordância dos vereditos do `computeBuildAdvice` do app entre as metades par e ímpar, 70% nos dois sentidos. Medida de 2026-11-30: 78% e 67%, **não passou** por pouco. Sai com 1 se não passa. Offline, sem token |
| `next-version.cjs` | chamado pelo `release.yml`; à mão: `node scripts/next-version.cjs <ultima-tag>` | **A versão da release.** Função pura `nextVersion(ultimaTag, versaoDoPackage)`: sem tag, a do `package.json`; `major.minor` do `package.json` maior que o da tag, a do `package.json`; qualquer outro caso, tag + 1 no patch, nunca regredindo. Testada em `tests/scripts/next-version.test.cjs`. Formato fora de `X.Y.Z` sai com código 1 — o passo do workflow falha em vez de chutar |
| `fit-win-probability.cjs` | `node scripts/fit-win-probability.cjs [--json]` | **Chance de vitória da aba de partida** (`WIN_PROBABILITY_MODEL` de `src/utils/winProbability.ts`). Mesma forma do modelo da régua do Glint (`lib/impact.cjs`, importado), **outro ajuste**: 7.41+7.42 no ajuste, a 7.42a inteira na validação, sem tocar no `wp-model.json` do Glint. Regras de aceite no cabeçalho, escritas antes da primeira execução: log loss, calibração geral (teto 3 pontos) e **por faixa de minuto** (teto 5). A forma herdada falhou nos minutos 0–9 (6,9 pontos), a escolha entre formas candidatas (só no ajuste) não a trocou, e o dono decidiu **mostrar a curva só do minuto 10 em diante** (regra 8, `ownerDecision` no bloco); o aceite passou nesse trecho. Também fixa o piso das lutas marcadas por taxa de disparo (10%) e confere, partida a partida, que o app reproduz série e lutas (`runnerImport`). `--json` se recusa e sai com 1 quando reprova. Offline, sem token |
| `fit-turning-point.cjs` | `node scripts/fit-turning-point.cjs [--json]` | **Piso de "virada"** (`TURNING_POINT_MODEL` de `src/utils/matchMetrics/turningPoint.ts`): o deficit máximo do vencedor em ouro que faz o rótulo disparar em 10% das partidas (alvo de tag do projeto), com a taxa por patch. Mede pela função do app (`runnerImport`) e confere o deficit contra o cru e contra o `comeback`/`throw` da OpenDota (negativo lá = vencedor nunca atrás = 0). Offline, sem token |
| `build-impact-reference.cjs` | `node scripts/build-impact-reference.cjs` | **Referência de contribuição da régua do Glint** ([docs/PROPOSTA-REGUA-GLINT.md](../docs/PROPOSTA-REGUA-GLINT.md), §4). Ajusta o modelo de probabilidade de vitória (vantagem de ouro e xp por minuto) em 7.41, **valida** em 7.42 (log loss, Brier, calibração por decil) e mede a atribuição por jogador (`lib/impact.cjs`). Grava `.gabarito/impact/wp-model.json`, **derivado**. Lê as partidas em **duas passadas**, uma a uma, sem guardar nenhuma: carregar o `od` de todas estourava o heap de 4 GB do node na rotina de 25/11 a 01/12 e deixou o `wp-model.json` parado em 24/11 (os pesos não mudaram, porque o ajuste é só em 7.41, que parou em 21/11; pico de 1,1 GB depois da correção). Offline, sem token |
| `measure-glint.cjs` | `node scripts/measure-glint.cjs [--explore] [--model bloco.json] [--seen a.json,b.json] [--patch 7.42a] [--hero id]` | **A régua própria do Glint** (R1–R9 da proposta) para o Glint do app (carregado pelo `runnerImport`), com e sem papel, e as linhas de base `kda3` e `media8`; IMP só relatado. Oficial: só 7.42 fora das listas congeladas (padrão, desde a fatia do Bex & Bogg em 2026-12-13: as seis, de `glint-seen-2026-11-21.json` a `-12-13.json`), a partir de 500 partidas. `--hero <id>` imprime também a regra da fatia por posição daquele herói (histórico com e sem a fatia contra o detalhe, a partir de 300 linhas). A lista do app é medida com a rota (`glint-any`) e sem ela (`glint-norota`, relatada). `--model` mede um candidato pela mesma função do app; `--patch 7.42a` restringe ao patch de letra (sem ele a 7.42a entra em "7.42"); `--explore` lê só a primeira lista (o que já foi olhado) e não decide nada. No fim, só relatadas, as **caudas por posição** (% de caveira / % de estrela, nos limiares do modelo medido e, se forem outros, também nos do app). Offline, sem token |
| `collect-daily.sh` | agendado (systemd de usuário, 17h00, `UNTIL_TIME=20:57`, `APP_RESERVE=500`, `HERO_FILTER=150` desde 2026-12-10) ou `GABARITO_UNTIL=AAAA-MM-DD ./scripts/collect-daily.sh` | A rotina diária inteira sem ninguém: trilha 7.42a (desde 2026-11-25; a 7.42 parou em partidas de 19/11 e a 7.41 em 2026-11-21, os pares delas seguem como treino), aceite e critério de corte, a régua do modelo antigo, ajustado ao IMP (aposentado, para o registro), a da v5 pelo candidato travado (no ar até 2026-11-24, para o registro) e a da v5.1 no ar (depois do terceiro congelamento, de novo só em 7.42a e, desde 2026-11-28, só na janela nova da 7.42a, depois do quarto), com log em `.gabarito/logs/`. Exige data de fim e tem teto de duração; com `UNTIL_TIME` para numa hora fixa (antes da virada da cota, às 21h) e não colhe fora da janela — ver [docs/COLETA-GABARITO.md](../docs/COLETA-GABARITO.md) |
| `benchmark-coverage.cjs` | `node scripts/benchmark-coverage.cjs [--history] [--no-log] [--min-cell N]` | **Critério de corte contínuo da Fase 2.** Sobre pares + volume: fatia das linhas de jogador em célula herói × posição (e herói × core/suporte) com 200+ linhas, por patch, e a curva própria de patrimônio e cs contra a fotografia da STRATZ. Cada execução grava uma linha em `.gabarito/coverage-log.jsonl`. Offline, sem token |
| `lib/sources.cjs` | (importado pelos cinco que falam com a STRATZ) | Token da STRATZ, as duas APIs, introspecção e o diretório `.gabarito/` |
| `lib/patches.cjs` | (importado pelo coletor e pela régua do Glint) | O patch de uma partida: `PATCH_BY_OD_ID`, as viradas e `patchOf`/`patchOfStart`. A OpenDota não separa patch de letra (7.42a sai com `patch` 61), então ele sai do horário de início, com folga de 2 h depois da notícia da Steam — o `patch_timestamp` do datafeed é marcador de data |
| `lib/impact.cjs` | (importado pelos dois da régua do Glint e, só a forma e o ajuste, pelo `fit-win-probability.cjs`) | Modelo de probabilidade de vitória e atribuição da contribuição por jogador. Hipóteses e limites no cabeçalho. Não usa os percentis do Glint, mas usa os números crus por trás de cinco deles: a sobreposição é **medida** (0,66 com a média de KDA, 0,60 com ouro/min) e declarada, não negada |
| `build-and-deploy-local.sh` | `./scripts/build-and-deploy-local.sh` | Pipeline local de AppImage: `icons:generate` → `npm run build` → `electron-builder --linux AppImage` → instala em `~/AppImages/` no formato do Gear Lever e reescreve os atalhos `.desktop` |
| `sanitize-git-repo.sh` | `./scripts/sanitize-git-repo.sh` | Cria um branch órfão `main` com um único commit inicial, para publicar sem histórico contendo token ou ID pessoal. Pede confirmação e reconfigura o `origin` |

## Regras locais

- **O CI não gera ícones.** O que está commitado é o que a release publica; `icons:check` existe
  para transformar "esqueci de regenerar" em erro vermelho. Editou `build/icon.svg`? Rode o
  gerador e **commite os binários junto**.
- Duas restrições de preflight no gerador, ambas por bug silencioso: nada de `<text>` no master
  (a fonte que o fontconfig resolve varia por máquina — texto vira `<path>`), e ImageMagick
  precisa do delegate **RSVG**, senão o renderizador MSVG interno ignora gradientes e filtros e
  destrói o ícone sem erro. Cada PNG ainda é conferido com `identify` contra
  `<size> <size> 8`, e o `.ico` contra a contagem de camadas.
- O sha256 dos masters `.svg` é calculado com `\r\n` normalizado — checkout no Windows mudaria
  o hash do mesmo conteúdo e o gate acusaria diferença que não existe.
- `sync-items-full.cjs` **escreve por cima**: edição manual de nome, custo ou tier em
  `src/constants/items.ts` se perde na próxima execução, porque a Valve vence. O catálogo atual
  só serve de base para o id que nenhuma fonte lista mais (item removido do jogo). Ele resolve o
  caminho relativo ao diretório de trabalho — rodar da raiz do repo. São ~570 requisições ao
  datafeed (uma por item, para o custo); leva cerca de um minuto. Se a Valve falhar o script
  aborta sem tocar no arquivo; se a OpenDota falhar, segue sem ela. Id que a OpenDota lista em
  `item_ids` mas não descreve em `constants/items` é **ignorado e impresso**: são ~100, quase
  todos já cobertos pela Valve ou pelo catálogo, e os que sobram são talento e invocação, não
  item — o merge fabricava para eles nome, `isNeutral: true` e uma imagem 404.
- **`.gabarito/` é régua interna e está no `.gitignore`** (decisão D5 do plano): pares, fotografia
  e amostras nunca entram no repositório nem no app. Os scripts de medição resolvem esse
  diretório a partir do diretório de trabalho — rodar da raiz.
- **Coleta nunca sobrescreve coleta.** `compare-sources.cjs collect` e `sample-control.cjs collect`
  gravam arquivo novo e datado e não gravam resultado vazio. `pairs-2026-11-19.json` e
  `control-sample-2026-11-19.json` são as amostras que produziram os números do plano, e a
  STRATZ pode não responder de novo — não apagar.
- **Os scripts de medição nunca imprimem o token**, pela mesma regra do
  `check-patch-readiness.cjs`: de uma resposta que falhou só sai o status HTTP ou a mensagem do
  GraphQL, nunca o corpo. A leitura do token mora só em `lib/sources.cjs`.
- **Os coletores gastam cota.** Sem chave a OpenDota dá 3.000 chamadas por dia e 60 por minuto;
  `collect-pairs.cjs` lê o saldo nos cabeçalhos e para com 150 de reserva. Os relatórios
  (`compare-sources.cjs` e `sample-control.cjs` sem `collect`, os `--status`, o
  `accept-phase1.cjs`, o `benchmark-coverage.cjs` e o `build-benchmarks.cjs`) não tocam a rede.
- **De uma resposta que falhou sai o status e o texto de `errors[].message` do GraphQL**, cortado,
  e nada mais do corpo. Sem a mensagem, nome de campo errado vira "HTTP 400" mudo — foi o que
  deixou a primeira tentativa de `matchGenerator` sem diagnóstico.
- **Nada de nome de campo, argumento ou caminho de cabeça.** Na primeira execução real
  (2026-11-19) a sonda assumia `Query.imp` e o gerador estava em `stratz.page.imp`; a fotografia
  assumia dois argumentos `groupBy*` que por acaso existiam. Os dois agora leem o schema, e a
  fotografia valida `position`/`time`/`matchCount` na primeira linha — sem isso toda célula
  sairia "vazia", e vazio ali é afirmação.
- **Resposta vazia da STRATZ não é prova de célula vazia.** Na fotografia de 2026-11-19, 11
  células vieram sem linha e voltaram completas ao repetir: rodar `--retry-empty` antes de ler
  qualquer vazio como "sem amostra".
- **`collect-pairs.cjs` faz a triagem da página inteira numa requisição à STRATZ** (cem
  `match(id)` com alias) antes de gastar chamada da OpenDota. A raiz `matches(ids)` seria o
  natural, mas responde `null` com "User is not an admin." — e a primeira versão tratou esse
  `null` como "sem triagem" **em silêncio** e rodou horas no caminho caro (317 de 544 candidatas
  pagas para cair em `modo`). Resposta nula de triagem agora é impressa. Ele valida
  `STRATZ_FIELDS` antes de qualquer chamada, para em 5 erros seguidos ou em 429, e segura
  4,5 s entre pares pelo limite horário do token. **Num 429 da OpenDota ele espera e repete a
  mesma chamada** (`openDotaWithRetry`: `Retry-After`, ou 60/120/240 s, até 4 tentativas) e só
  então para, devolvendo o cursor para a partida não se perder — e imprime o saldo do minuto e
  do dia que veio no 429. Parar no primeiro 429 jogou fora a cota de dois dias seguidos
  (2026-11-20 com 1.276 chamadas de saldo, 2026-11-21 com 2.917).
- **O patch vem da OpenDota, nunca do `gameVersionId` da STRATZ**, que é 190 para 7.41f e para
  7.42. Registro usa o `patch` da partida (60, 61); a triagem usa o horário de início contra a
  data de `/constants/patch`. A cada patch novo: acrescentar o id em `PATCH_BY_OD_ID`
  (`lib/patches.cjs` e `benchmark-coverage.cjs`) e a data da virada. **Patch de letra** a
  OpenDota não separa: a virada vai em `lib/patches.cjs` (notícia da Steam + folga) e a trilha
  nova em `LANES`; os relatórios que leem só o `patch` contam a letra dentro do patch maior.
- **Um coletor por vez.** `.gabarito/pairs/.lock` guarda o pid; duas instâncias regravariam o
  mesmo `index.json`. Parar com Ctrl+C (SIGINT), que grava o índice — e cuidado com
  `pkill -f collect-pairs`, que casa com o próprio shell que o chamou.
- **Não cravar id real de partida em script.** A partida da fixture `match-parsed-opendota.json`
  foi anonimizada; um id real num arquivo commitado desfaz isso.
- **O token não vem mais de uma tela do app.** O app deixou de usar a STRATZ em 2026-11-19 e não
  pede nem grava token. `lib/sources.cjs` procura, nesta ordem: `STRATZ_API_KEY`, o arquivo
  `.gabarito/.stratz-token` (uma linha, criado à mão pelo dono do token) e, por último, a chave
  `stratzApiKey` que tenha sobrado no `stratz_app_config.json` de uma versão anterior — o app
  não a apaga, mas instalação nova não a tem.
- **`.gabarito/glint-seen-2026-11-21.json`, `-22.json`, `-24.json`, `-28.json`, `-29.json` e `-12-13.json` não se apagam nem se regravam** (o segundo é o congelamento do reajuste, o terceiro o do ajuste fino v5.1, o quarto o da saída do experimental, que separa a janela nova da 7.42a, o quinto o da tentativa de v5.2, com as mesmas partidas do quarto e somente leitura, o sexto o da fatia do Bex & Bogg; os blocos `glint-candidate-*.json` e o `glint-imp-fit-2026-11-19.json`, o modelo antigo que a rotina ainda mede, também ficam). É o que separa o
  conjunto oficial da régua do Glint do que já foi olhado; sem ele, toda medida vira exploratória.
- **Peso e limiar do Glint saem do script, nunca do olho.** `fit-glint-experimental.cjs` é a
  única fonte de `GLINT_MODEL` e `GLINT_THRESHOLDS`; a conversão de limiar é por quantil (mesma
  taxa de disparo do limiar de IMP), porque a regressão comprime a escala.
- **A chance de vitória também sai do script.** `fit-win-probability.cjs` é a única fonte de
  `WIN_PROBABILITY_MODEL`, e os pesos dele são **outros** que os da régua do Glint: reajustar a
  curva da tela não muda o alvo do Glint, e reajustar o alvo do Glint (`build-impact-reference.cjs`)
  não muda a curva. Os logs de cada execução ficam em `.gabarito/logs/fit-win-probability-*.log`
  (a primeira, de 2026-12-16, é o registro de que a regra veio antes do resultado).
- **Limiar do veredito de rota também sai do script.** `fit-lane-verdict.cjs` é a única fonte de
  `LANE_VERDICT_MODEL`. As taxas-alvo, a escolha da variante e a régua do aceite estão escritas no
  cabeçalho **antes** de qualquer concordância: alargar o empate sobe a concordância
  mecanicamente (o aceite só conta rotas que as duas fontes decidem), então a faixa é fixada por
  taxa e a cobertura sai sempre ao lado. Se o aceite cair num reajuste, muda o rótulo da tela
  (§5 do plano), nunca o limiar para fazer passar.
- **O coletor muda os pares por baixo.** Com `collect-pairs.cjs` rodando, duas execuções
  seguidas de um ajuste leem conjuntos diferentes (561 → 564 pares em minutos, em 2026-11-19).
  Para colar um bloco, congele um retrato: diretório com `.gabarito/pairs/` de links simbólicos
  para os arquivos do momento (mais o `index.json`) e rode os dois modos do script de dentro dele.
- **`accept-phase1.cjs` não copia o mapper**: carrega `src/services/openDotaMatch.ts` pelo
  `runnerImport` do Vite (o Node não resolve os imports sem extensão). Uma segunda implementação
  em `.cjs` passaria no aceite medindo a si mesma. Campo que a STRATZ não devolveu sai do
  denominador e é contado à parte; o script nunca ajusta nada para passar.
- **Mexer em `STRATZ_FIELDS` depois de começar a coleta** deixa par antigo sem o campo novo. O
  aceite tira esses pares do denominador ("sem gabarito"); o certo é completar pela STRATZ por id.
- `build-and-deploy-local.sh` tem `/home/Reider/AppImages` e o diretório da Área de trabalho
  **cravados**: é script da máquina do autor, não pipeline portátil. Ele sempre regenera os
  ícones — a guarda anterior só testava se os arquivos existiam, então editar o SVG nunca
  disparava a regeneração e o deploy saía com a arte antiga.
- `sanitize-git-repo.sh` **reescreve histórico** e roda `git branch -D main`. Não é utilitário
  do dia a dia.

## Ao sair um patch

`sync-items-full.cjs` é o caminho oficial para item novo: rodar, conferir o diff de
`src/constants/items.ts` e commitar. Herói novo **não** passa por aqui —
`src/constants/heroes.ts` não tem gerador e é editado à mão. Os outros três scripts não
conhecem conteúdo de Dota. Roteiro completo em
[docs/PATCH-CHECKLIST.md](../docs/PATCH-CHECKLIST.md).

Ver também: [../CLAUDE.md](../CLAUDE.md) · [../build/CLAUDE.md](../build/CLAUDE.md) ·
[../public/CLAUDE.md](../public/CLAUDE.md)
