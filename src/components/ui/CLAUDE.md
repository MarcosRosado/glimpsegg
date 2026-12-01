# src/components/ui/

Primitivos compartilhados entre telas. Nada de domínio de Dota mora aqui — só apresentação.

## Arquivos

| Arquivo | Papel | Consumido por |
| --- | --- | --- |
| `IconButton.tsx` | Botão de ícone padronizado do chrome | `Navbar` |
| `GlintBadge.tsx` | Chip do **Glint** (0 a 100) e o hook `useGlintHint`. A procedência faz parte do chip: um popup (`Tooltip`, no lugar do `title` nativo desde 2026-11-29) com a nota, o nome da faixa, a escala de 0 a 100 com o centro e o texto em linguagem de jogador (`glintHint`, 2026-11-29, pedido do dono: com quem compara, onde fica o meio e "aponta quem decidiu o jogo melhor do que o KDA", sem número; a frase do KDA é segurada por teste sobre `GLINT_MODEL.check`). Cinco faixas (2026-11-29): raio no meio com 75% das notas; estrela/caveira nos extremos (`extremeHigh` 80 por decisão do dono, ~3,5%, platinado/`extremeLow` 16, ~3%, magenta — cores diferentes de propósito, em magenta as duas pontas se confundiam); setas duplas no resto, ~10% de cada lado (`veryHigh` 72 verde forte, `veryLow` 25 vermelho forte); de 50 ao `veryHigh`, verde claro. Dourado ficou de fora porque o âmbar já é a faixa logo abaixo do meio. Desde 2026-11-29 o texto explicativo sai **só** daqui (decisão do dono); o hook não se usa fora do badge. Dentro de botão, `inButton` tira a parada de Tab do popup. `basis` (`GlintBasis`): com `HERO` (partida não analisada) a nota sai como **estimativa** — "~" no número, borda tracejada, chip "estimativa" e uma linha no popup (2026-12-01, pedido do dono). Não renderiza nada com nota nula | `MatchList`, `ScoreboardTable`, `LastMatchCard`, `RecentMatchesCard`, `HeroDetailPanel` |
| `EstimateChip.tsx` | Selo "estimativa" para número comparado contra constante fixa (`ROLE_BASELINE`): o `hint` diz de onde vem a estimativa e vira o `title` | `Navbar`, `ProfileHeader`, `PlayerPerformanceTab`, `AccountStats` |
| `Tooltip.tsx` | Tooltip posicionado por portal; embrulha a âncora num `div` focável | `HeroGridMirrorScreen`, `match/NeutralItemSlot`, `GlintBadge` (com `focusable={false}` dentro de botão) |
| `HoverCard.tsx` | **Cartão de resumo no hover** (2026-11-29): `useHoverTarget` devolve só os handlers, que vão na própria âncora (botão, `<g>` de SVG, coluna), e `HoverCard` é **um por lista**, ancorado no item ativo. Mesmo portal e mesma regra de posição do `Tooltip` (`utils/popoverPlacement.ts`). Fechar espera 80 ms, então passar ao vizinho troca o cartão sem piscar | `RecentFormCard`, `ActivityHeatmap`, `TeammatesCard`, `HeroShareCard` |
| `Skeleton.tsx` | `Skeleton` (bloco pulsante), `SkeletonCard` (moldura com o anúncio para leitor de tela) e `SkeletonRows` (linhas de lista). Só na **primeira** carga; recarga com dado na tela usa `opacity-60` | seções, `MatchSkeleton`, `HomeSkeleton`, `layout/SectionSkeleton`, `layout/Navbar`, `HeroDetailPanel` |
| `LoadError.tsx` | `LoadErrorNotice` (a faixa vermelha com a mensagem e "tentar de novo", que gira com `retrying`) e `LoadErrorCard` (o cartão com o título do que não veio e a faixa). Cartão cuja chamada falhou **fica**, com o erro dentro; carregado e vazio é outra regra | `AccountStats`, `AccountSection`, `HomeSection`, `MatchesSection`, `HeroesSection` |
| `PatchTransitionNotice.tsx` | Aviso temporário (chip ou banner) de que os agregados de meta ainda misturam o patch anterior. Não renderiza nada fora da janela | `Navbar`, `CoachingInsightsTab`, `HeroGridTab` |

## Regras locais

- Os limiares do Glint (`GLINT_THRESHOLDS`) moram em [`utils/glint.ts`](../../utils/CLAUDE.md),
  não neste arquivo — o badge só consome a decisão.
- `Tooltip.tsx` usa portal de propósito: dentro do `transform: scale()` da réplica do hero grid,
  posicionamento relativo quebra.
- **Âncora que já é botão usa `HoverCard`, não `Tooltip`.** O `div tabIndex=0` do `Tooltip` daria
  uma segunda parada de Tab por item e não pode existir dentro de um SVG. E o cartão substitui o
  `title` da âncora: deixar os dois mostra dois balões.
- **Os dois balões não recebem o mouse** (`pointer-events: none`): o clique continua sendo da
  âncora. Por isso nada dentro deles pode depender de hover. A explicação do Glint **não** vai
  no cartão (estava escrita no rodapé e enchia o cartão à toa; saiu em 2026-11-29): ela fica só
  no popup do `GlintBadge`.

## Ao sair um patch

Nada aqui se edita por patch. O `PatchTransitionNotice` liga e desliga por `PATCH_TRANSITION`
em [`constants/gameVersion.ts`](../../constants/CLAUDE.md), não neste diretório.

Ver também: [../CLAUDE.md](../CLAUDE.md)
