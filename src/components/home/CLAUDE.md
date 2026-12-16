# src/components/home/

O Início. Na 2.0 ele saiu da opção A dos wireframes (última partida no topo, tendência na largura
inteira, cards menores embaixo) e, no mesmo dia (2026-11-19), foi refeito a pedido do dono na
disposição da 1.0: **coluna principal larga com as partidas, coluna lateral de cartões pequenos**.

## Arquivos

| Arquivo | Papel | Consumido por |
| --- | --- | --- |
| `HomeSection.tsx` | Monta as duas colunas. Principal: `LastMatchCard`, `RecentMatchesCard` e `ActivityHeatmap` (gráfico largo; na lateral a principal terminava ~800 px antes). Lateral, por relevância: `RecentFormCard` (com a linha de Glint), `HeroShareCard`, `TeammatesCard` | `App.tsx` |
| `LastMatchCard.tsx` | A última partida numa faixa: herói, resultado, fila (`MatchTypeChip`), KDA, GPM, duração, Glint, "Abrir partida" e, com `isParsed === false`, o "Analisar replay" com o aviso numa linha abaixo | `HomeSection.tsx` |
| `RecentMatchesCard.tsx` | As 18 partidas seguintes, uma linha cada (herói, resultado, fila, KDA, GPM, Glint, itens com o neutro pelo `dashboard/ItemStrip` só a partir de 1600 px, quando) e "Ver todas" para Partidas. As tags da lista de Partidas ao lado do resultado (`getHomeMatchTags`, menos as que repetem coluna — pedido do dono, 2026-11-29), numa linha de altura fixa: tag que não cabe some inteira, e a altura da linha não muda (o cartão mede o mesmo antes e depois, 1103,5 px em 1440). Os itens saíram da linha abaixo de 1600 px para abrir espaço: com eles, o nome ficava com ~123 px até 1440 e quase nenhuma tag cabia; sem eles, 296 px em 1440 e todas as tags da fixture aparecem. O selo da fila (`MatchTypeChip`, ranqueada, casual, turbo...; pedido do dono, 2026-12-16) vem logo depois do resultado, antes das tags: quando a linha não cabe, somem as tags do fim, nunca a fila. A lista completa de tags e os filtros ficam em Partidas | `HomeSection.tsx` |
| `HeroShareCard.tsx` | O anel lateral: heróis das últimas 25 (ou 100) partidas, fatia = partidas, **cor = winrate** numa escala divergente (vermelho, cinza no meio, verde; satura em 25 pontos), cinza abaixo de `HERO_SHARE_MIN_SAMPLE`. Retrato na fatia que comporta, centro com o total ou o herói em foco, legenda em lista com o número exato. O hover na fatia abre um cartão (winrate, KDA, Glint médio, sequência da mais recente) ancorado no **anel inteiro**, porque sobre a fatia ele cobria o centro, que já mostra o herói em foco. Agregação em `utils/heroShare.ts` | `HomeSection.tsx` |
| `HomeSkeleton.tsx` | As duas colunas enquanto o perfil chega, na primeira carga ou na troca de conta (antes aparecia o convite "configure sua conta") | `layout/SectionSkeleton.tsx` |
| `useTrendMatches.ts` | As partidas da janela de 100: começa com as 40 do perfil e busca as 100 mais recentes **só quando o jogador escolhe a janela maior**. Expõe `loading` (o botão da janela pulsa) e `failed` (linha de erro; o clique seguinte tenta de novo) — antes o clique não dava sinal e a falha só fazia o botão sumir | `HomeSection.tsx`, `account/AccountSection.tsx` |

## Regras locais

- **O anel não divide por posição.** O da 1.0 dividia, e a lista da OpenDota não traz posição
  (`role` é `UNKNOWN`); agrupar por rota sob rótulo de posição seria inventar. A fatia é o herói,
  que vem em toda partida. A cor não identifica o herói (quem identifica é o retrato e a
  legenda), então trocar a janela não "repinta" ninguém pela posição no ranking.
- **Janela nunca maior que a lista.** Os cartões só oferecem a janela que a lista preenche, ou que
  dá para buscar (`canLoadMore`). Até as 100 chegarem, ficam na de 25.
- **A página de 100 é sob demanda, não ao abrir o Início.** Ela dispara uma tabela de percentil
  por herói, e o clique em companheiro abre o Início de outra conta: carregar sem pedido gastaria
  cota da OpenDota a cada conta vista. Partida nova no perfil (o "atualizar") descarta o que veio.
- **`isParsed` ausente não afirma nada.** O cartão só diz "replay não analisado" com
  `isParsed === false`.
- O "Analisar replay" daqui só **abre** a partida com `requestParse`; quem pede é o `App.tsx`, no
  mesmo fluxo do cartão do modo placar. Cada pedido conta como 10 chamadas: nunca dispara sem
  clique.
- **Chamada que falhou não some com o cartão** (2026-11-20). `recentMatchesFailed` (a lista de
  partidas não veio com o perfil) troca os cartões que vivem dela — recentes, atividade, forma,
  anel — pelo título e o erro, com "tentar de novo" que recarrega o perfil; antes pareciam conta
  sem partidas, com 30 dias zerados na atividade. `peersFailed` faz o mesmo com os companheiros,
  e o "tentar de novo" deles chama só `fetchPlayerPeers`. Lista que veio **vazia** segue a regra
  de cada cartão (some). O Início não ganhou skeleton por cartão: o perfil chega numa leva só
  (`Promise.all`) e o `HomeSkeleton` cobre a espera.
- Saíram do Início em 2026-11-19: o gráfico de evolução de largura inteira (foi para a Conta), os
  "Heróis principais" da carreira (a seção Heróis cobre, com período) e o cartão "Tendências" com
  barras de Glint por partida (repetia o gráfico).

## Ao sair um patch

Nada aqui muda por patch. Os limiares e o patch dos cards reaproveitados estão em
[`dashboard/CLAUDE.md`](../dashboard/CLAUDE.md).

Ver também: [../CLAUDE.md](../CLAUDE.md)
