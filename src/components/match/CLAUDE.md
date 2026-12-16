# src/components/match/

A partida aberta: cabeçalho, as duas formas (modo placar e analisada) e a aba Resumo. Todos
montados pelo `App.tsx` quando há `selectedMatch`.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `MatchHeader.tsx` | Cabeçalho: placar, duração, modo e fila por `matchModeKey` (some sem modo; nunca o chute "All Pick Ranqueado") e o veredito de forma da partida (`analysisOutcome`, que a OpenDota não tem — some quando nulo) |
| `ParseRequestCard.tsx` | O cartão do **modo placar**: o que a análise libera (só o que de fato aparece depois), o botão "Analisar replay" e o estado da espera numa linha ao lado dele, com há quanto tempo. Não fala de cota nem recuo. **Não promete rapidez** (pedido do dono, 2026-12-16: "dá a entender que pode demorar pouco, quando na verdade pode demorar muito"): "Analisando o replay… em até alguns minutos" prometia o que a OpenDota não garante (job real parado mais de 15 min). O texto diz que pode demorar e que o pedido segue se o jogador sair; a palavra "fila" foi aprovada pelo dono no mesmo dia (exceção registrada na regra 1 do `docs/VOZ.md`). No fim da espera o job é consultado uma vez: na fila ⇒ `queued` ("Conferir de novo" confere na hora e volta a esperar sem pedir outra vez); fora dela ⇒ `timeout`. Guarda `ParseState` e `PARSE_POLL_DELAYS_MS` (recuo e teto). Substituiu o `ParsePendingBanner`, que ficava por cima da tela analisada |
| `MatchTabs.tsx` | A fileira de abas da partida analisada. Recebe só as abas que existem: aba sem dado não aparece desabilitada |
| `MatchPlayerPicker.tsx` | O seletor de jogador único, fixo ao lado das abas (`<select>` nativo, agrupado por lado, "(você)" na conta configurada) |
| `TeamOverviewCard.tsx` | Pódio de destaques (MVP, melhor core, melhor suporte, superlativos), melhor por posição e comparativo entre times. `variant="scoreboard"` mostra só os destaques de papel |
| `AdvantageTimeline.tsx` | Curva de vantagem de ouro e XP (`recharts`) e, com `availability.winProbability`, a terceira visão "Chance de vitória": a chance da Radiant de `utils/winProbability.ts` (0–100%, linha em 50%, eixo **a partir do minuto 10**, decisão do dono), as lutas que passaram do piso marcadas com ponto e o texto no tooltip do minuto, e a procedência num `Tooltip` no ícone ao lado do título (regra e acerto medido, do `WIN_PROBABILITY_MODEL`). Só em ranqueada All Pick (o modo medido; a flag já vem desligada do mapper fora dele) e nunca "0%"/"100%" (`formatWinChance`). O degradê corta na altura da linha de referência (0 no ouro e no XP, 50% na chance), calculada dos dados da visão mostrada: o SVG mede o degradê pela caixa da área, não pelo eixo, e o corte fixo em 50% pintava de verde uma partida toda do Dire. O `id` do degradê é por instância (`useId`), porque `url(#...)` resolve no documento inteiro. A escala vertical também sai da visão mostrada, simétrica em torno do zero, com marcas fixas em 0, ±metade e ±máximo: saía só do ouro, e o XP, que passa do ouro no fim, fazia o recharts esticar o eixo com marcas como "144" |
| `TurningPointNote.tsx` | Nota acima da curva: o maior déficit do vencedor (`utils/matchMetrics/turningPoint.ts`). Só diz "Virada" com `isComeback` (piso medido por taxa de disparo, no `title`); vencedor que nunca esteve atrás some |
| `FightsTab.tsx` | Aba "Lutas" (`summarizeFights` + `buildFightTimeline`), redesenhada em 2026-11-30 como infográfico: **linha do tempo** da partida com cada luta no minuto (mortes de cada lado empilhadas, Radiant acima do eixo e Dire abaixo; a morte do jogador escolhido com anel; o trecho real da luta no eixo; objetivos numa faixa própria, coloridos por quem levou) e **um cartão por luta** com mortes, buybacks, ouro e XP de cada lado (barra de ouro na escala da partida), o jogador e os objetivos até a luta seguinte. O cartão abre os dez heróis com o dano de cada um. Clicar na luta da linha do tempo abre o cartão dela. Só existe com `availability.teamfights` |
| `objectiveLabels.ts` | `OBJECTIVE_LABEL`: rótulo i18n de cada tipo de objetivo, usado por Lutas e pelo cartão de tempo morto |
| `ScoreboardTable.tsx` | Tabela dos 10 jogadores com itens e tempo de compra |
| `NeutralItemSlot.tsx` | O neutro do fim da partida com o **encantamento** no canto, como no HUD, e um `Tooltip` com os dois nomes e as trocas da partida (`neutralHistory`). Linha do histórico só com encantamento não herda o item da anterior. Usado também no inventário de "Meu jogo" |
| `MatchSkeleton.tsx` | A partida enquanto o detalhe chega, no formato do modo placar. Antes, abrir partida só girava o ícone de atualizar e a tela anterior ficava parada |

## Regras locais

- **O texto dos prêmios mora aqui, o cálculo não.** `AWARD_LABEL`, `AWARD_STYLE`, `AWARD_VALUE` e
  `AWARD_HINT` estão no `TeamOverviewCard.tsx`; as margens, os pisos e a escolha do MVP estão em
  [`utils/awardEngine.ts`](../../utils/CLAUDE.md). O engine já teve os títulos cravados em pt-BR
  dentro dele, e a versão en-US exibia português.
- **Número sem métrica não informa.** Todo valor de prêmio sai por template de i18n (`AWARD_VALUE`),
  e todo selo tem tooltip com o critério (`AWARD_HINT`).
- **A nota dos prêmios de papel é o Glint**, formatado por `SCORE_VALUE` conforme a
  unidade do prêmio (`GLINT`, ou `NONE` sem número; a escala `IMP` saiu em 2026-11-19). A explicação do Glint fica só
  no `GlintBadge` (2026-11-29); a coluna do placar só existe quando a partida tem nota.
- **Lista de destaques vazia é resultado válido.** Superlativo exige margem sobre o segundo
  colocado; "o primeiro de uma lista empatada" não é destaque.
- **Lutas é descritiva.** Não existe "luta vencida" nem "convertida": nenhum limiar foi medido.
  A tela põe os números dos dois lados juntos. O infográfico também não tem **cor de vencedor**:
  mortes e ouro são marcas separadas, cada lado com a sua, e a luta em que as duas discordam
  aparece como discorda. No detalhe, os heróis saem ordenados por dano, sem selo de "mais dano"
  (ordenar não é premiar). A OpenDota lista os 10 jogadores em toda luta, então
  a coluna do jogador diz "Morreu"/"Não morreu", nunca "participou".
- **Modo placar é recorte, não aviso.** Sem análise, `TeamOverviewCard` sai em `scoreboard` e o
  placar perde o botão "Ver análise completa" (`onNavigateToPerformance` ausente): a aba que ele
  abriria não existe. No placar, posição `UNKNOWN` e log de compras vazio somem — nem a moldura
  da célula fica.
- `ScoreboardTable.tsx` filtra consumível por `GENERIC_CONSUMABLES` (conjunto de nomes `item_*`)
  mais qualquer `item_recipe_*`, e trata `cost >= 1800` como "item core".

## Ao sair um patch

- `GENERIC_CONSUMABLES` é lista de nomes literais: consumível novo (ou renomeado) passa a aparecer
  como item de build no scoreboard.
- `cost >= 1800` é preço, não conceito — rebalanço de custo de item muda o que conta como core.
- As margens dos superlativos foram calibradas sobre 60 partidas reais; mudança grande de economia
  ou de duração média de jogo pede remedição em `utils/awardEngine.ts`.

Ver também: [../CLAUDE.md](../CLAUDE.md) · [docs/PATCH-CHECKLIST.md](../../../docs/PATCH-CHECKLIST.md)
