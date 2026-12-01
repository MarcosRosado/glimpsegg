# src/components/

Toda a UI, agrupada por tela. Nenhum componente tem teste (o vitest não tem ambiente de DOM) —
o que precisa ser verificado vira função pura em `utils/`.

## Subpastas

| Pasta | O que é | CLAUDE.md |
| --- | --- | --- |
| `account/` | A seção Conta: evolução, totais, recordes, contagens e fila/rank | [ver](account/CLAUDE.md) |
| `auth/` | `OnboardingModal.tsx` — primeira execução: escolhe idioma e informa a conta Steam (ID ou link do perfil, via `resolveSteamId`), com confirmação da conta resolvida antes de salvar (nome e foto do perfil público via `withAccountProfile`, Steam e depois OpenDota; sem perfil ou com a consulta falhando, o cartão avisa e mostra só o ID). Sem token. No modo `guide`, é a ajuda "como encontrar sua conta" | — |
| `brand/` | Marca in-app: monograma e wordmark | [ver](brand/CLAUDE.md) |
| `coaching/` | `CoachingInsightsTab.tsx` — aba `COACHING`. Renderiza `CoachingInsight[]` com chip de procedência e o rótulo de faixa **por regra** (`ALL_BRACKETS_RULES`). Os confrontos voltaram em 2026-11-30 da tabela própria (`useMetaTables`): o quadro "Matchups desta partida" mostra sempre os cinco inimigos do jogador (`matchupView`, cor só onde a diferença passa do ruído), com a procedência no rodapé, e o cartão "Matchup ruim no draft" entra nas melhorias para ~1 em 10 jogadores. A build voltou **"em teste"** por decisão do dono (não passou no aceite da Fase 5 de `docs/PLANO-OPENDOTA.md`): o quadro "Build típica" (`buildView`) fica **no topo da aba**, ao lado do de matchups (lado a lado a partir de `xl`, matchups primeiro; pedido do dono: mais relevante que as sugestões) e mostra sempre o que o herói costuma comprar e quando você comprou; o rodapé âmbar dele dá amostra, patch e data, e o selo "Em teste" marca o quadro e cada cartão de build (`ALL_BRACKETS_RULES`) | — |
| `dashboard/` | Os cards de perfil que Início, Partidas e Conta reaproveitam: lista de partidas, forma, evolução, fila e rank, atividade, companheiros | [ver](dashboard/CLAUDE.md) |
| `filters/` | `PeriodPatchFilter.tsx` — período (30 dias, 3 meses, 1 ano, tudo) e patch, compartilhado por Partidas e Heróis, mais `usePatchWindows` e `toMatchFilters`. Só monta o filtro: quem contorna o `?patch=` que não conhece o patch novo é o serviço | — |
| `heroes/` | A seção Heróis: lista por período e patch e o painel do herói escolhido | [ver](heroes/CLAUDE.md) |
| `heroGrid/` | Painel e réplica do layout espelho de heróis | [ver](heroGrid/CLAUDE.md) |
| `home/` | O Início em duas colunas: última partida, as recentes e a atividade na principal; forma, anel de heróis e companheiros na lateral | [ver](home/CLAUDE.md) |
| `layout/` | A moldura: `Sidebar` (seções), `Navbar` (topo) e `SectionSkeleton` (a seção enquanto o perfil chega, inclusive na troca de conta) | [ver](layout/CLAUDE.md) |
| `matches/` | `MatchesSection.tsx` — seção Partidas: o `MatchList` com período, patch e herói no servidor (o clique em Heróis traz período e patch junto) e "carregar mais" além das 40. O offset conta páginas da lista crua (o corte local por patch encurta páginas); falha de rede mostra erro com "tentar de novo", nunca "fim da lista"; sem nada na tela, o erro ocupa o lugar do cartão da lista, e a lista do perfil que falhou (`initialMatchesFailed`) faz a seção buscar a página sozinha em vez de mostrar "nenhuma partida". Troca de filtro com a lista anterior na tela a esmaece (`opacity-60`) até a nova chegar | — |
| `match/` | Cabeçalho, abas, seletor de jogador, modo placar e a aba Resumo da partida | [ver](match/CLAUDE.md) |
| `performance/` | A aba "Meu jogo": desempenho de um jogador, uso de item ativo e tempo morto | [ver](performance/CLAUDE.md) |
| `search/` | `SearchPlayerModal.tsx` — busca (Ctrl+K) de conta **ou partida** (`classifySearchInput`; o número ambíguo ganha a opção "abrir como partida"), histórico e favoritos | — |
| `settings/` | `SettingsModal.tsx` — o maior componente do projeto: conta Steam, idioma e toda a configuração do hero grid | — |
| `ui/` | Primitivos compartilhados | [ver](ui/CLAUDE.md) |
| `vision/` | `WardMinimapTab.tsx` — aba `VISION`: wards sobre o minimapa, filtros, cobertura | — |

As pastas sem CLAUDE.md próprio têm um arquivo só; a linha acima é a documentação delas.

## Regras locais

- **Texto nunca é literal no JSX.** Tudo passa por `t()` do `LanguageContext`, e chave nunca é
  montada em runtime — tabela dinâmica é `Record<..., TranslationKey>` com literais.
- **Rótulo e cor moram na UI; número e decisão moram no motor.** `awardEngine` devolve `AwardId` +
  valor cru, e `AWARD_LABEL`/`AWARD_STYLE`/`AWARD_VALUE`/`AWARD_HINT` vivem em
  `match/TeamOverviewCard.tsx`. O mesmo vale para as regras de coaching (`RULE_TEXT` → i18n).
- **Dado ausente esconde a seção.** Nenhum componente estima para preencher lacuna; quem manda é
  `MatchDataAvailability` e o `BenchmarkSource` do valor.
- Os dois componentes que ninguém importava (`dashboard/MatchDynamicsOverview.tsx` e
  `dashboard/TeammatesMatrix.tsx`) foram apagados nos renomes da 2.0, com as dez chaves de
  tradução que só eles usavam.

## Ao sair um patch

Três lugares na UI têm dado de Dota cravado, e nenhum deles quebra visivelmente quando envelhece:

- `heroes/HeroesSection.tsx` — badge `NEW` lê `NEW_HERO_IDS` de `constants/heroes.ts`.
- `match/ScoreboardTable.tsx` — `GENERIC_CONSUMABLES` (nomes `item_*`) e o corte `cost >= 1800`
  que define "item core".
- `performance/PlayerPerformanceTab.tsx` — `deltaSec <= -45` / `>= 60` para item adiantado/atrasado (ver [performance/CLAUDE.md](performance/CLAUDE.md)).

Os limiares de destaque da lista de partidas estão em [dashboard/CLAUDE.md](dashboard/CLAUDE.md).
Roteiro completo: [docs/PATCH-CHECKLIST.md](../../docs/PATCH-CHECKLIST.md).
