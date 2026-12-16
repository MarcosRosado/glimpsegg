# src/components/dashboard/

Os cards de perfil que as seções da 2.0 reaproveitam: Início, Partidas e Conta (ver a navegação em
[../../CLAUDE.md](../../CLAUDE.md)). Quem monta cada um está na última coluna.

## Arquivos

| Arquivo | Papel | Consumido por |
| --- | --- | --- |
| `ProfileHeader.tsx` | Avatar, medalha, MMR (com chip de estimativa), KPIs de carreira e o botão do espelho de heróis. Usa `getRankTierInfo`. Na seção Conta | `App.tsx` |
| `MatchList.tsx` | Lista de partidas com filtros e as tags de destaque de `matchTags.tsx`, cortadas em `MATCH_LIST_MAX_TAGS` (4) | `matches/MatchesSection.tsx` |
| `matchTags.tsx` | As tags de destaque de uma partida da lista: `getMatchTags` devolve **todas**, por prioridade, e cada tela corta. **Concentra os limiares calibrados da dashboard.** `HOME_TAG` (`Record<MatchTagKey, boolean>`) diz quais o Início mostra: as mesmas da lista, menos as que repetem literalmente a linha de lá (`dyn-loss`, `acc-high-glint`, `acc-heavy-farm`, `ctx-marathon`); `getHomeMatchTags` filtra **antes** de cortar no mesmo teto da lista. A v2.0.10 filtrava também dinâmicas e impacto e deixava a maioria das linhas sem tag; o dono pediu a informação da lista. Saiu do `MatchList.tsx` em 2026-11-29 | `MatchList.tsx`, `home/RecentMatchesCard` |
| `MatchContextCell.tsx` | Célula compacta com bracket médio, tamanho do grupo e tipo de fila. Exporta `MatchTypeChip`, o selo da fila (ranqueada, casual, turbo...), que some quando a lista não diz a fila | `MatchList.tsx`; o selo também em `home/LastMatchCard` e `home/RecentMatchesCard` |
| `MatchSummaryCard.tsx` | O resumo de uma partida no hover (variante "B" dos wireframes, escolhida pelo dono em 2026-11-29): herói, resultado, duração e quando; K/D/A, GPM e Glint; itens com o neutro; "Replay não analisado" só com `isParsed === false`. Sem a explicação do Glint (ela fica só no `GlintBadge`). **Só com o que a lista traz** — monta no hover, e buscar a partida gastaria cota | `RecentFormCard`, `PerformanceTrendChart` |
| `ItemStrip.tsx` | Seis slots (vazio tracejado, largura fixa) e o neutro redondo. O neutro é o de **fim de partida**; o encantamento não vem na lista (só no detalhe), então não aparece aqui | `MatchSummaryCard`, `home/RecentMatchesCard` |
| `RecentFormCard.tsx` | O cartão "Forma" da coluna lateral do Início: sequência dos últimos jogos (botões; hover ou foco abre o `MatchSummaryCard`), Glint médio das partidas com nota, KDA e GPM (estes vieram da antiga `StatRail`), cada um com a amostra no tooltip, e a **linha de Glint** das últimas 25 partidas com nota (o que sobrou no Início do gráfico de evolução, que foi para a Conta). A linha é **uma** parada de Tab: setas trocam de ponto, Enter abre, e um cartão só segue o ponto ativo. Blocos com rótulo em cima e valor embaixo: lado a lado, na coluna lateral, o KDA atropelava o vizinho | `home/HomeSection.tsx` |
| `PerformanceTrendChart.tsx` | Evolução de Glint/winrate/GPM com média móvel (`recharts`), com `compact` (altura menor). O tooltip é o `MatchSummaryCard` com a linha da métrica em tela, e o clique no gráfico abre a partida (o `onSelectMatch` chegava e não era usado). A métrica de Glint (botão e gráfico) some quando nenhuma partida da janela tem nota | `account/AccountSection.tsx` |
| `ActivityHeatmap.tsx` | Heatmap de 30 dias, partidas/dia com winrate. O cartão do dia (`HoverCard`) lista os heróis do dia (até 8, depois "+N") e o Glint médio das que têm nota; agrupa as partidas com `activityDayKey`, a **mesma chave UTC** que montou os dias. Mora na coluna principal do Início desde 2026-11-20 (na lateral, a principal terminava ~800 px antes); o cabeçalho empilhado ficou da época da lateral | `home/HomeSection.tsx` |
| `QueueRankCard.tsx` | "Fila e rank": winrate da janela com delta, histórico de lanes (some sem veredito), rank médio, fila solo/grupo, não ranqueadas e distribuição de medalhas. Era a metade `part="account"` do `TrendsCard` (antes `StratzTrendsCard`); a outra metade — sunburst de posições, que a lista nunca alimentou, e as barras de Glint por partida — foi apagada em 2026-11-19, quando saiu do Início | `account/AccountSection.tsx` |
| `TeammatesCard.tsx` | Top companheiros com winrate junto (o cartão do hover soma as partidas **contra** e a última partida em comum — `last_played` da OpenDota conta com ou contra, por isso não diz "juntos"); o clique abre a conta do companheiro (`onOpenPeer`) — na 1.0 a linha parecia clicável e não fazia nada. Duas linhas por companheiro (nome e partidas; barra de winrate), porque mora na coluna lateral e as três colunas fixas cortavam o nome. Era `StratzTeammatesCard` até a 2.0 | `home/HomeSection.tsx` |

## Glint e o que a lista não traz (desde 2026-11-19)

A dashboard recebe o perfil de `services/openDotaProfile.ts`; a STRATZ saiu. O IMP (`imp`) vem
sempre `null` e **nenhum arquivo daqui o lê** — a nota exibida é o **Glint** (`utils/glint.ts`),
de 0 a 100 (experimental até 2026-11-28).

- **Glint nulo esconde, nunca vira 0.** Chip da lista, ponto do gráfico, barra do equalizer e
  tags de nota somem na partida sem nota. Comparar o campo cru é armadilha: `null <= 41` é
  verdadeiro em JS e marcaria "Baixo Impacto" em toda partida sem tabela de percentil — cada
  arquivo estreita para `number | null` uma vez e guarda toda comparação. `|| 0` também não: Glint
  0 é nota.
- **Média só das partidas com nota**, e a tela diz de quantas (`avgGlint` + `glintCount` de
  `computeRecentFormStats`). Sem nenhuma, a métrica some de `ProfileHeader`, `RecentFormCard` e
  `PerformanceTrendChart`.
- **A procedência fica no `GlintBadge`, e só nele** (decisão do dono, 2026-11-29): onde a nota é
  texto (média, coluna, cartão de hover) não vai a explicação — repetida em todo lugar, enchia o
  cartão à toa. Nunca escrever "IMP" na tela.
- **O centro da escala é `GLINT_THRESHOLDS.neutral` (50 desde a v5; era 48), não 0** — linha de referência
  do gráfico de evolução e da linha de Glint do cartão de forma.
- **Limiar de nota vem de `GLINT_THRESHOLDS`, convertido por quantil** (mesma taxa de disparo do
  limiar de IMP que substituiu). Somar 50 ao número antigo está errado: a escala foi comprimida.
  As constantes `GLINT_*` do `matchTags.tsx` trazem a taxa medida em `utils/glint.ts`.
- **O que hoje não aparece, por falta de dado e não por bug:**
  - divisão por posição (o sunburst da 1.0, apagado com o `TrendsCard`; o anel do Início é por
    herói), filtro de posição e o "Pos N" da linha — `role` vem `'UNKNOWN'`. A
    versão anterior jogava posição desconhecida em `POSITION_1`; agrupar por `lane` sob rótulo de
    posição seria o mesmo erro com outro nome;
  - badge e histórico de lanes — `laneResult` vem `'UNKNOWN'` **mesmo em partida parseada**, então
    o texto "nenhuma partida parseada" seria falso e o KPI some;
  - tags `MVP`/`Melhor suporte`/`Melhor core`/`Sem torres perdidas`/participação em abates/fatia de
    dano/ouro em mãos — `award`, `keptAllTowers`, `killParticipationPct`, `damageSharePct` e
    `unspentGold` não vêm. Os atalhos que davam `MVP` e `Top Sup` por nota foram **removidos**, não
    convertidos: prêmio é afirmação sobre os dez jogadores. Não recriar por heurística.

## Regras locais

- **O limiar de tag envelhece em silêncio.** As constantes do topo do `matchTags.tsx`
  (`FARM_GPM`, `KILL_PARTICIPATION_PCT`, `DAMAGE_SHARE_PCT`, `CS_PER_MIN`, `TOWER_DAMAGE`,
  `HERO_HEALING`, `DENIES`, `MAX_LEVEL`, `MARATHON_MIN`, `UNSPENT_GOLD`) carregam **a taxa de disparo medida ao
  lado**, alvo de 5% a 15%. A calibração é de 2026-08-30, 100 partidas reais de bracket 6 (as
  `GLINT_*` têm calibração própria, de 2026-11-19 — seção acima). O valor
  anterior de `FARM_GPM` era `goldPerMinute >= 750` e disparava em 59% das partidas — a mediana da
  amostra é 835. **Refazer a medição antes de mexer; nunca ajustar no olho.**
- Limiar **relativo** (participação em abates, fatia de dano) é preferido ao absoluto: é razão
  sobre o time, então não envelhece quando um patch infla a economia.
- O veredito de rota vem de `utils/laneResult.ts` e só dele. A dashboard já teve um segundo sistema
  que decidia rota por `deaths >= 7 && !isVictory`; não recriar. Hoje a lista **não tem** badge de
  rota: a regra própria (`utils/laneVerdict.ts`) precisa de `networth_t[10]` e `xp_t[10]`, que só vêm no detalhe
  da partida, e `laneResult` dos resumos fica `UNKNOWN` (Fase 6 do plano: badge só para partida já
  aberta, do cache).
- `getHero`/`getItem` sempre devolvem fallback — herói de patch novo aparece como `Hero #<id>`,
  nunca quebra a lista.

## Ao sair um patch

- O badge `NEW` da lista de `heroes/HeroesSection.tsx` sai de `NEW_HERO_IDS` (`constants/heroes.ts`). Herói
  novo: trocar o id lá; esvaziar o conjunto quando ele deixar de ser novidade.
- Reavaliar a taxa de disparo das tags do `matchTags.tsx` se a economia do jogo mudar — a
  inflação de GPM/patrimônio é exatamente o que matou o `750`.

Ver também: [../CLAUDE.md](../CLAUDE.md) · [../../utils/CLAUDE.md](../../utils/CLAUDE.md) ·
[docs/PATCH-CHECKLIST.md](../../../docs/PATCH-CHECKLIST.md)
