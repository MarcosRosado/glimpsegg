# Proposta — a régua própria do Glint

**Estado em 2026-11-28: régua em uso; a v5.1 passou em 7.42 (2026-11-24) e em 7.42a (2026-11-28) e saiu do experimental (fim do §7).** Histórico: proposta de 2026-11-21; leitura de "impactante" decidida no mesmo dia (A, §2). O parágrafo abaixo é do tempo da proposta. Nada no app muda por causa deste arquivo: `glint.ts`, limiares,
tooltip e `fit-glint-experimental.cjs` ficam como estão até a régua ser aceita e medida.

Origem: decisão **D8** de [PLANO-OPENDOTA.md](PLANO-OPENDOTA.md) — "o Glint é uma medida nova e
não precisa ser 100% compatível com a STRATZ. É importante que ela seja impactante, mas pode ser
da própria forma". O aceite da Fase 4 (r ≥ 0,85 contra IMP + 50, etc.) media o quanto o Glint
imita o IMP. Sem o IMP como alvo, falta dizer **o que faz uma nota de impacto ser boa**. Este
documento propõe essa régua.

## 1. O que a medição exploratória mostrou

Números de uma passada exploratória (scripts descartáveis, não versionados) sobre o que estava em
`.gabarito/` em 2026-11-21: 2.573 partidas, 25.730 linhas de jogador (1.847 de 7.41, 726 de
7.42). **Não são a medida oficial** — o 7.42 já foi visto no ajuste e o 7.41 é o treino (ver §5).

| | Glint (pesos por papel) | Glint `any` (lista) | Média de 3 percentis (abates, mortes, assist.) | Média dos 8 percentis | IMP + 50 |
| --- | --- | --- | --- | --- | --- |
| Correlação com o Glint | — | 0,97 | **0,96** | 0,75 | 0,82 (o ajuste) |
| Time vencedor com média maior | 90,9% | 90,4% | 90,8% | 92,7% | 78% |
| Melhor da partida no time perdedor | 11% | — | 9% | 11% | 23–25% |
| Mediana por posição 1–5 | 44 45 42 49 49 | 47 47 45 44 43 | 53 54 51 48 48 | 58 60 55 45 45 | 42 43 43 47 47 |
| Correlação com a duração | 0,02 | — | 0,04 | 0,20–0,25 | 0,02 |
| Diferença mediana 1º–2º da partida | 5 (p25: 2) | — | 5,8 | 5,8 | 8 |
| 1º e 2º empatados na nota arredondada (a da tela) | 6,3% | 7,3% | 6,1% | 5,1% | 4,2% |

O que isso diz:

1. **O Glint de hoje é, quase inteiro, um percentil de abates, mortes e assistências.** A média
   simples desses três percentis tem correlação 0,96 com ele e separa vencedor de perdedor do
   mesmo jeito (AUC 0,882 contra 0,877). Os outros cinco percentis quase não mexem na nota — e
   ouro e dano entram com peso **negativo**, por colinearidade.
2. **Ele é mais preso ao resultado do que o IMP.** O melhor da partida sai do time perdedor em
   11% dos jogos (IMP: 23–25%). Não há taxa "certa" para isso; é a pergunta da §2.
3. **A calibração é o que ele faz bem.** Mediana parecida entre posições, nenhuma dependência de
   duração. A média ingênua dos oito percentis falha nos dois (cores ~15 pontos acima de
   suportes; r 0,20–0,25 com a duração).
4. **Os pesos `any` (lista de partidas) invertem a ordem por posição** — cores 47, suportes
   43–44 — enquanto os pesos por papel põem os suportes no topo. A mesma partida pode trocar de
   lado entre lista e detalhe.
5. **Sinais fora do modelo, dentro do mesmo time, não servem de régua crua.** Dano em torre,
   cura, stuns e wards correlacionam com o Glint entre −0,02 e 0,21, mas quase tudo é
   **posição** (wards puxam para o suporte). Cada time tem um jogador por posição, então dentro
   do time a comparação é sempre entre funções diferentes.
6. **Estabilidade do mesmo jogador não é medível hoje**: as partidas em disco não têm
   `account_id` (anônimas). Fica fora da régua até haver fonte.

## 2. O que "impactante" mede — decidido: A

**Decidido pelo dono em 2026-11-21: leitura A**, contribuição para a vitória — "acredito que a A
seja mais impactante; para o próprio Dota o MVP sempre vem do time que venceu". Consequências:
R6 fica só relatada (sem piso de "melhor no perdedor"), e a referência de R5 é a da §4. O MVP
do app já sai do time vencedor (superlativos, `awardEngine`) e continua assim; o maior Glint
pode, raramente, cair no time perdedor — Glint e MVP respondem perguntas diferentes.

A comparação que levou à decisão:

As duas leituras puxam a régua para lados opostos:

| | A. Contribuição para a vitória | B. Desempenho apesar do resultado |
| --- | --- | --- |
| Pergunta | "Quanto você moveu a partida a favor do seu time?" | "Quanto você jogou bem, ganhando ou perdendo?" |
| Relação com o resultado | Alta por construção (o time que venceu moveu mais) | Fraca de propósito |
| Melhor da partida no perdedor | Raro, mas possível (quem segurou lutas que o time perdeu) | Comum |
| Risco | Virar um detector de quem venceu | Elogiar estatística vazia (farm sem luta, KDA de quem fugiu) |

**Recomendação: A, medida por evento — não por placar final.** A nota responde "quanto você moveu
a partida", e a ligação com a vitória **aparece** em vez de ser imposta: abate que virou torre
vale mais do que abate no fim de uma luta perdida, e o suporte do time perdedor que ganhou as três
lutas do meio do jogo é creditado por elas. É o que separa "impacto" de "KDA bonito", e é
exatamente onde o Glint de hoje (um KDA percentil) é fraco. O MVP já cobre "quem decidiu o
resultado" por superlativos; o Glint ganha papel próprio medindo **influência** ao longo da
partida.

Se a escolha for B, a régua continua valendo; muda a referência da R5 (§3) e entra um piso para
"melhor da partida no perdedor".

## 3. A régua

Três exigências para cada critério, todas de propósito:

- **A nota atual tem de poder falhar nele.** Critério que tudo passa não é aceite.
- **Tem uma linha de base nomeada para bater**: a média de 3 percentis (abates, mortes,
  assistências) e a média dos 8. Se oito pesos ajustados não batem a média de três números, o
  modelo não merece a complexidade.
- **O limiar não sai do valor atual do Glint.** Sai de um princípio (quantil da própria escala,
  ruído de amostra) escrito **antes** da medida oficial.

Todos os critérios são medidos **duas vezes**: com os pesos por papel (detalhe da partida) e com
os pesos `any` (lista de partidas, partida não parseada).

| # | Critério | Limiar proposto | Por quê | Hoje (exploratório) |
| --- | --- | --- | --- | --- |
| R1 | **Calibração por posição** | A mediana de cada posição cai entre o p40 e o p60 da escala inteira | Uma posição não pode nascer 10 pontos de percentil acima de outra. É o teste para algum dia poder dizer "50 = esperado" | Glint 5/5 · `any` 5/5 · média de 8: 1/5 |
| R2 | **Calibração por herói** | ≥ 80% dos heróis com **200+** linhas com mediana entre p40 e p60 | Herói não pode dar nota sozinho. Com 40 linhas o erro da mediana (~3,6 pontos) é do tamanho da faixa, por isso o piso de 200 | Glint 98% de 51 heróis (7.41 + 7.42). Folgado para todas as candidatas: é guarda, não discrimina |
| R3 | **Independência da duração** | \|r\| ≤ 0,10 entre nota e duração | Partida longa não pode inflar nota (é o defeito de qualquer total por minuto) | Glint 0,02 · média de 8: 0,20–0,25 |
| R4 | **"Melhor" que se decide** | 1º e 2º da partida com a mesma nota arredondada (a que a tela mostra) em ≤ 10% das partidas | `TOP_CORE`/`TOP_SUPPORT` são slots fixos, sem margem: empate decidido no arredondamento não é destaque | Glint 6,3% (a primeira versão desta tabela dizia 12%, medido na nota sem arredondar) |
| R5 | **Concorda com a contribuição medida por evento**, dentro do mesmo time | Spearman médio dentro do time e "mesmo melhor do time" **acima** da média de 3 percentis, pelo limite inferior do IC95 | O critério de impacto propriamente dito (§4). Dentro do time, para tirar o resultado da conta | Depende da referência da §4 |
| R6 | **Relação com o resultado** | Só relatado. Com a leitura B, piso de "melhor no perdedor" a definir | Não há taxa certa (§1, item 2) | 90,9% · 11% |
| R7 | **IMP como sanidade** | Só relatado. Correlação abaixo de 0,5 exige explicação escrita antes de lançar | Divergir do IMP é permitido (D8); divergir sem saber por quê, não | r 0,82 · dentro do time 0,65 |
| R8 | **Lista e detalhe contam a mesma história** | Correlação ≥ 0,95 entre pesos por papel e `any` na mesma linha, **e** R1 passa nos dois | A mesma partida não pode trocar de lado entre telas | r 0,97, mas ordem por posição invertida (§1, item 4) |
| R9 *(desejável)* | **Composição explicável** | Pesos não negativos (ou componentes separados) | Só com isso o tooltip pode dizer o que puxou a nota, que a Fase 4 queria e hoje é proibido | Ouro e dano negativos (falha) |

**Fora da régua, declarado:** estabilidade do mesmo jogador (sem `account_id` no disco) e
monotonia por ranque (o percentil é por herói em todos os ranques; a nota sai quase plana de
Herald a Immortal e não há expectativa medida para comparar).

## 4. A referência de contribuição (R5): probabilidade de vitória por evento

R5 precisa de uma régua **de fora** das oito entradas do Glint, ou mede a si mesma. A proposta é
a técnica padrão de análise esportiva para "impacto": **probabilidade de vitória adicionada**.

1. **Modelo de probabilidade de vitória** a partir de `radiant_gold_adv` e `radiant_xp_adv` por
   minuto: P(vitória | vantagem de ouro, vantagem de xp, minuto). Ajustado no volume, sem a
   STRATZ. Vale para qualquer patch e é validado sozinho antes de servir de régua (calibração por
   decil e Brier, em partidas que não entraram no ajuste).
2. **Atribuição** de cada variação de probabilidade a quem a causou, com as fontes que a
   OpenDota já entrega na partida parseada (conferido: presentes em 200 de 200 partidas de
   volume):
   - `teamfights[]`: a variação de cada luta, dividida pela participação de cada jogador
     (dano, abates, mortes, `gold_delta` e `xp_delta` da luta);
   - `objectives[]` com `player_slot`: torres, Roshan, first blood;
   - entre eventos, o resto (farm, rotação silenciosa) dividido pela fatia de ouro e xp que
     cada jogador ganhou no intervalo.
3. **A régua é a fatia de cada jogador** no que o time moveu. A soma do time tende ao resultado,
   então R5 compara só **dentro do time**, onde o resultado é constante.

O que isso **é**: um segundo modelo, com hipóteses declaradas — não verdade de campo. Por isso
ele tem de passar na própria validação (passo 1) e mostrar quanto da variação total consegue
atribuir; o que não atribuir fica relatado, não espalhado.

O que isso **destrava**, se passar: um **alvo próprio** para ajustar o Glint no lugar do IMP. As
oito entradas continuam sendo percentis (é o que a lista de partidas tem), mas o alvo deixa de
depender da STRATZ — e então **todo o volume de 7.42 vira dado de treino**, sem esperar a STRATZ
conhecer o patch.

**Alternativa barata, complementar:** um painel cego — o dono marca o "mais impactante" de cada
time em ~60 partidas sem ver nota nenhuma, e R5 é medida também contra isso. Não escala, mas
diz se a referência por evento concorda com quem joga.

## 5. Protocolo

1. **Fechar a régua antes de medir.** O dono responde a §2; os limiares da §3 ficam escritos
   aqui antes de qualquer número oficial. Mexer em limiar depois de ver a medida é o que o
   projeto proíbe para o veredito de rota, e vale igual aqui.
2. **`scripts/measure-glint.cjs`** (novo, offline): R1–R9 para o Glint (pesos por papel e
   `any`), as duas linhas de base e o IMP onde houver, com IC95 onde o critério pede. Mesma
   disciplina dos outros scripts de medição: lê `.gabarito/`, nunca ajusta para passar.
3. **Referência de contribuição** (`scripts/build-impact-reference.cjs`, novo): modelo de
   probabilidade de vitória + atribuição, com a validação do passo 1 da §4 impressa.
4. **Conjunto da medida oficial: partidas de 7.42 colhidas a partir de 2026-11-22.** O 7.42 em
   disco hoje já foi olhado (é onde o Glint foi testado e onde esta proposta explorou), e o
   7.41 é o treino. A medida sai a partir de 500 partidas novas (o script se recusa abaixo
   disso); com a coleta agora só em 7.42, devem levar poucos dias.
5. **Resultado:**
   - o Glint atual passa → sai de "experimental"; o tooltip troca as métricas contra o IMP
     pelas da régua própria;
   - não passa (o esperado em R4 e R9, e provável em R5, já que hoje ele é um KDA percentil) →
     reajuste com o alvo próprio da §4 e nova medida em partidas ainda não vistas.

## 6. O que não muda

Peso e limiar saem de script, nunca do olho. Todo número de Glint sai com procedência e com o
rótulo enquanto for experimental. Percentil faltando ⇒ `null`. Nenhuma composição no tooltip
enquanto R9 não passar. Limiar se converte por quantil, não por soma.

## 7. Estado da implementação (2026-11-21)

Os passos 2 e 3 da §5 estão feitos; a medida oficial espera partidas.

- **`scripts/build-impact-reference.cjs`** + **`scripts/lib/impact.cjs`**: modelo de
  probabilidade de vitória e atribuição. **A referência passou na própria validação** (ajuste
  em 1.847 partidas de 7.41, validação em 726 de 7.42): log loss 0,548 contra 0,561 do modelo
  só de ouro com peso fixo e 0,693 da constante; maior desvio de calibração entre decis, 2,7
  pontos; acerta o lado vencedor em 65% no minuto 10, 73% no 20 e 79% no 30. Na atribuição,
  44% da variação de probabilidade cai em luta; o resíduo da linearização fora de luta é 11%
  dela. Descontada a média da posição, a contribuição correlaciona 0,66 com a média de 3
  percentis e 0,60 com o percentil de ouro/min — parecida com as entradas do Glint, mas não
  igual. Uma tentativa de fechar a conta escalando cada minuto foi descartada: a razão explode
  quando a soma linear fica perto de zero e a referência virou ruído (comentário em
  `lib/impact.cjs`).
- **`scripts/measure-glint.cjs`**: R1 a R9 para `glint`, `glint-any`, `kda3`, `media8` e `imp`.
  Medida oficial só com 7.42 fora de `.gabarito/glint-seen-2026-11-21.json` (as 2.573 partidas
  congeladas antes da coleta de 2026-11-21) e a partir de 500 partidas; `--explore` mede tudo
  e diz no topo que não decide nada. Roda na rotina diária, depois do critério de corte.

**Prévia exploratória** (`--explore`, 2.573 partidas, inclui treino e partidas já vistas — não é
a medida): o Glint atual **passa** R1, R2, R3, R4 e R8 e **falha** R5 e R9. Em R5 ele fica
**abaixo** da média de 3 percentis (Spearman dentro do time 0,362 contra 0,382; mesmo melhor do
time 35% contra 41%, IC95 da diferença inteiro abaixo de zero). O IMP fica ainda mais abaixo
(0,329; 34%).

**O reajuste contra o alvo próprio** (exploratório, script descartável: os oito percentis
ajustados à contribuição descontada da posição em 7.41, medidos em 7.42): Spearman 0,515 e mesmo
melhor do time em 50%, contra 0,384 e 41% da média de 3 percentis. É o caminho do passo 5 da §5.

**Ressalva que a medida oficial tem de carregar:** a referência credita ouro e xp ganhos fora
de luta, e abates e mortes em luta, então ela favorece **por construção** quem farma e quem
abate — e ouro/min e abates são entradas do Glint. Parte do ganho do reajuste é essa
afinidade. É a hipótese da leitura A ("ouro e xp no momento que pesa = impacto", que é a
premissa do modelo de probabilidade), declarada, não um defeito escondido; mas por isso R5 não
basta sozinha, e R1 (calibração por posição) segura o reajuste de virar "nota de farm".

**Conferências feitas antes de congelar a referência** (2026-11-21, antes de existir medida
oficial — depois dela, mexer na referência seria ajuste posterior, que a §5 proíbe):

- `teamfights[].players[i]` é `players[i]`: as 736.956 habilidades usadas em luta são todas do
  jogador do mesmo índice. 44% da referência depende disso.
- **Viés de posição em R5.** Descontar a média da posição centra a referência mas não iguala a
  dispersão (desvio de 0,18 na posição 1 contra 0,13 nas 4 e 5). O melhor do time pela
  referência, porém, se divide quase por igual entre as posições (22, 20, 18, 19 e 21%):
  não há tendência a coroar core. Fica só o desconto da média — padronizar por posição diria
  "relativo à função", e na leitura A o carry que move mais probabilidade teve mais impacto.

**Reajuste contra o alvo próprio (2026-11-22, madrugada) — candidato v5 TRAVADO às 01:28.** A ordem do roteiro mudou: o reajuste e o segundo congelamento vieram **antes** da
medida do passo 2, porque a coleta tinha parado em 71/500 por um 429 (consertado no coletor).
`fit-glint-experimental.cjs --target contrib` treina só na lista de 2026-11-21 (2.572 partidas,
7.41 e 7.42); `.gabarito/glint-seen-2026-11-22.json` (2.646 ids, tudo em disco antes do
reajuste) separa o conjunto em que o reajuste será medido (`measure-glint.cjs --model <bloco>
--seen <as duas listas>`, a partir de 500 partidas). Quatro versões, todas guardadas em
`.gabarito/glint-candidate-2026-11-22*.json`, as três últimas **depois de ver número** (o
histórico está no cabeçalho do script; o holdout interno foi lido em toda iteração e deixou de
ser limpo):

| Versão | O que muda | Holdout interno (493 partidas) |
| --- | --- | --- |
| v1 | pesos não negativos sobre os oito percentis | R5 0,545 · **R3 0,146 (falha)** · R8 0,950 |
| v2 | + duração em minutos como termo livre, por papel | R3 0,009 · R5 0,563 · **R8 0,934 (falha)** |
| v3 | pesos sem papel imitam a nota do detalhe | igual à v2 (R8 0,933) |
| v4 | um coeficiente de duração para os três conjuntos, teto de 60 min (regra de linearidade escrita antes) | R3 0,010 · R5 0,548 (kda3 0,403) · **R8 0,948** · **R1 da lista falha** (pos 2: 56, faixa 45–55) |
| **v5 — travada** | opção (b) do dono: sem posição, a nota é o detalhe esperado para o herói, p × core + (1−p) × suporte, com p = fatia de core do herói no treino (100+ linhas; 103 heróis); pesos, duração e limiares da v4 | perna sem posição: **R1 passa** (53 55 50 46 47), R3 0,003, **R8 0,975**, R5 0,509 |

O que se aprendeu: o alvo não tem relação com a duração (r 0,000); o viés de R3 está nas
entradas (o percentil de xp/min correlaciona 0,52 com a duração). Corrigir isso por papel separa
a lista do detalhe (R8). E sem papel a nota não consegue centrar a posição 2 (R1 da lista). Com
isso, R8 e R1 sem papel são o gargalo. A leitura de R9 passou a ser **sobre os oito pesos**: o
termo de duração é normalização, não composição (decidido depois de ver o R3, por isso
declarado). Na trava, nada disso tinha entrado em `src/`: `computeGlint` só ganhou os argumentos
de duração e de herói, neutros para o modelo de então (testado). **Na mesma manhã a v5 foi para o
app por decisão do dono, antes da medida oficial** (plano, fim do roteiro do Glint): a medida
abaixo passa a decidir se ela fica, não se entra.

A regra de trava da v5 foi escrita antes do ajuste (R1, R3 nas duas pernas e R8 no holdout
interno) e passou; a prévia exploratória (`--explore --model`, partidas de treino) passa R1 a R5,
R8 e R9 nas duas pernas. **A medida que decide** é a de `measure-glint.cjs --seen <as duas
listas>` (o modelo do app, que é a v5 colada; com `--model
.gabarito/glint-candidate-2026-11-22-v5.json` a saída é idêntica), a partir de 500 partidas de
7.42 colhidas depois do segundo congelamento; a rotina diária a imprime na seção "Glint no ar
(v5)". Nada entrou em disco entre o segundo congelamento e a trava, e nenhuma partida posterior
a ele foi olhada, então ele vale como fronteira da v5 sem um terceiro. Mudar o candidato agora
exige um novo congelamento. O alvo usa `.gabarito/impact/wp-model.json`, que a rotina regrava
todo dia a partir do 7.41 — estável enquanto o 7.41 não crescer (1.847 partidas de treino).

**Como ler o veredito.** R2 e R4 passam para todas as candidatas na prévia: são guardas, não
separam. Quem decide são R1, R3 (que reprovam a média de 8), R5 e R9. R2 sem amostra (menos de
10 heróis com 200+ linhas) sai `n/d` e **não conta como aprovação**: o veredito espera R2 medida.
O IC95 de R5 reamostra partidas, não times (os dois lados do mesmo jogo andam juntos).

### Medida oficial da v5 e o ajuste fino v5.1 (2026-11-24)

**A medida oficial da v5 saiu no log de 2026-11-23** (2.555 partidas de 7.42 colhidas depois do
segundo congelamento; a coleta de 2026-11-22 parou cedo com a OpenDota instável — timeouts e
HTTP 520/521 —, e a de 2026-11-23 rodou inteira):

| Critério | Detalhe (por papel) | Lista (sem posição) |
| --- | --- | --- |
| R1 | passa (53 56 50 48 49; faixa 46–56) | **falha** (53 **56** 50 46 47; faixa 45–55) |
| R2 | passa (100% de 50 heróis — medida, não mais `n/d`) | passa (98%) |
| R3 | r −0,00 | r −0,00 |
| R4 | 4,8% | 5,5% |
| R5 | **0,521** (kda3 0,390; IC95 da diferença [0,120; 0,140]) | 0,478 |
| R8 | r 0,975, mas exige R1 nas duas pernas ⇒ **falha** | |
| R9 | passa | |

No mesmo log o modelo antigo, ajustado ao IMP, falha R5 (0,336, abaixo do KDA) e R9. Pela letra
do roteiro a v5 falhou (só por R8, via R1 da lista, por 1 ponto). **O dono decidiu mantê-la**
("é uma métrica muito melhor que a antiga") e pediu ajuste fino.

**Terceiro congelamento** antes de qualquer outra leitura: `.gabarito/glint-seen-2026-11-24.json`
(5.201 partidas, tudo em disco). Diagnóstico exploratório sobre ele: contra o alvo, o detalhe dá
+2,4 pontos à posição 2 e −2,8 à posição 3, desvio constante nos dois patches que o alvo (que já
desconta a média da posição) não explica; e a lista dá ~3 pontos a menos ao suporte de herói
misto, porque os pesos de core aplicados ao jogo de suporte puxam a nota para baixo. O segundo
pediria inferir a posição pelas estatísticas — modelo novo, não ajuste fino — e ficou de fora,
declarado.

**v5.1** (`fit-glint-experimental.cjs --refine`, regra escrita no cabeçalho antes da primeira
execução): pesos, duração e teto da v5 intocados; um **deslocamento por posição** que dá à nota
a mesma média em toda posição (−0,98 · −3,29 · +1,65 · +0,32 · −0,05); a lista vira o detalhe
esperado pelas **cinco** posições do herói (`heroPositionShare`, 127 heróis); limiares
recalculados por taxa-alvo (mudam em até 1 ponto). Holdout interno (contém a medida da v5, já
lida — conferência): detalhe 52 52 50 49 49 (faixa 45–55), R5 0,539 (v5 0,530); lista 52 54 50
46 47 (faixa 44–55), R5 0,488 (v5 0,489); R8 0,974; R3 0,000. Passou a regra de trava e foi
travada em `.gabarito/glint-candidate-2026-11-24-v5.1.json`. A margem da lista na posição 4 é de
1 ponto — o defeito do suporte de herói misto, que ficou de fora.

**O que decide:** `measure-glint.cjs --model .gabarito/glint-candidate-2026-11-24-v5.1.json
--seen <as três listas>`, a partir de 500 partidas de 7.42 colhidas depois do terceiro
congelamento; a rotina diária imprime na seção "ajuste fino v5.1". Passou: entra no
`glint.ts` (o `computeGlint` já aceita `positionOffset`, `heroPositionShare` e `anyOffset`, e
quem chama passa a posição). Falhou: a v5 segue no ar, e o que falhou volta ao dono.

**2026-11-24, depois: a v5.1 foi para o app por decisão do dono, antes da medida dela** ("Pode
subir a atualização para o app"), como a v5 dois dias antes. Colada de
`.gabarito/glint-candidate-2026-11-24-v5.1.json`; a medida pela função do app sai idêntica à do
candidato (conferido nas 2.555 partidas da medida da v5). O tooltip passou a citar a conferência
nessas 2.555 partidas, que o ajuste fino viu (ρ da lista 0,48 contra 0,39 do KDA). A folga do
"dia difícil" foi conferida de novo (folga 4: 67% e 68%, iguais aos da v5) e ficou. A medida
oficial da v5.1 (a seção "Glint no ar (v5.1)" da rotina diária) passa a decidir se ela **fica**;
a da v5 segue no log, pelo candidato travado, para o registro.

### Medida oficial da v5.1: passou, fica (2026-11-24)

Log de 2026-11-24, seção "Glint no ar (v5.1)": `measure-glint.cjs` **sem `--model`**, ou seja, o
`GLINT_MODEL` do app, sobre 2.416 partidas de 7.42 fora dos três congelamentos (24.160 linhas).

| Critério | Detalhe (`glint`) | Lista (`glint-any`) | KDA |
| --- | --- | --- | --- |
| R1 mediana por posição | 51 52 50 48 48 (faixa 45–55) — passa | 51 53 50 46 47 (faixa 44–54) — passa | 53 55 51 49 48 |
| R2 por herói | 94% de 47 heróis — passa | 94% de 47 — passa | 98% |
| R3 duração | r 0,00 — passa | r 0,01 — passa | r 0,05 |
| R4 empate no topo | 5,2% — passa | 5,0% — passa | 5,0% |
| R5 Spearman no time · mesmo melhor | 0,519 · 47,2% — passa (IC95 da diferença 0,138–0,152) | 0,467 · 46,6% — passa | 0,377 · 40,9% |
| R6 time vencedor com média maior | 94,5% | 94,0% | 91,5% |

R7 (sanidade, só relatado): r 0,85 contra IMP + 50 em 672 linhas. R8: lista × detalhe r 0,973 e
R1 nos dois — passa. R9: pesos não negativos — passa. O defeito que tirou a v5 do aceite (lista
com mediana 56 na posição 2) sumiu: a posição 2 da lista ficou em 53.

**A v5.1 fica**; a v5 deixa de ser a volta. Ressalvas registradas, nenhuma muda o veredito:

- **R2 sobre 47 heróis, não 101.** A amostra é de um dia; a medida acumula nos próximos logs.
- **Uma janela só.** As 2.416 partidas começaram entre 09:29 e 10:17 UTC de 2026-11-19 — a trilha
  desce a partir do cursor, e essa faixa é contígua à do treino.
- **Nada sobre a 7.42a** (notícia da Steam em 2026-11-24 às 23:39 UTC; o 08:00 UTC do datafeed
  da Valve é marcador de data). Pelo mesmo motivo, a trilha não colhia partida mais nova que o
  início dela, e a OpenDota dá o mesmo `patch` (61) às duas. **Resolvido no mesmo dia**, por
  decisão do dono: a rotina passou a colher a trilha 7.42a e a imprimir a medida da v5.1 só nela
  (`measure-glint.cjs --patch 7.42a`, a partir de 500 partidas). Virada e folga em
  [COLETA-GABARITO.md](COLETA-GABARITO.md), "Trilha 7.42a".
- **Quarto congelamento.** Essas partidas já foram lidas: quem reajustar o modelo daqui em diante
  congela a lista antes de olhar, como nas três vezes anteriores.

### Medida na 7.42a e saída do experimental (2026-11-28)

Log de 2026-11-28, seção "Glint no ar (v5.1) só em 7.42a": `measure-glint.cjs --patch 7.42a`,
o `GLINT_MODEL` do app, sobre 9.724 partidas de 7.42a fora dos três congelamentos (97.240 linhas).
A seção passou em todos os quatro logs desde que encheu (25/11, 2.403 partidas, a 28/11).

| Critério | Detalhe (`glint`) | Lista (`glint-any`) | KDA |
| --- | --- | --- | --- |
| R1 mediana por posição | 52 51 51 49 48 (faixa 45–55) — passa | 52 53 50 45 47 (faixa 44–54) — passa | 53 54 51 48 48 |
| R2 por herói | 98% de 121 heróis — passa | 97% de 121 — passa | 100% |
| R3 duração | r 0,00 — passa | r 0,00 — passa | r 0,05 |
| R4 empate no topo | 5,1% — passa | 5,7% — passa | 5,7% |
| R5 Spearman no time · mesmo melhor | 0,533 · 48,9% — passa (IC95 da diferença 0,146–0,149) | 0,478 · 47,5% — passa | 0,389 · 42,1% |
| R6 time vencedor com média maior | 95,9% | 95,6% | 93,4% |

R7 (sanidade, só relatado): r 0,73 contra IMP + 50 em 10.195 linhas. R8: lista × detalhe r 0,974
e R1 nos dois — passa. R9: pesos não negativos — passa.

**Pela §5, o Glint passou → sai de "experimental"; o dono decidiu tirar o rótulo no mesmo dia.**
O tooltip trocou a conferência interna (2.555 partidas que o ajuste fino viu) por esta medida
(`GLINT_MODEL.check`). O que a §6 manda continua: procedência no tooltip, percentil faltando ⇒
`null`, nenhuma composição, limiar por quantil.

Ressalvas:

- **Uma tarde só.** As 9.724 partidas começaram entre 14h e 19h UTC de 2026-11-25: a trilha
  desce ~1h15 de jogo por dia de coleta a partir do topo em que abriu. A medida de 24/11 (19/11,
  09h–10h UTC, 7.42) deu os mesmos números, então são duas janelas e dois patches de acordo. No
  mesmo dia veio o quarto congelamento (`.gabarito/glint-seen-2026-11-28.json`) e o cursor voltou
  ao topo; a seção "janela nova" da rotina mede o que vier, a partir de 500 partidas.
- **Posição 4 da lista a 1 ponto do piso** (45, faixa 44–54): o defeito do suporte de herói misto.
- **Caudas desiguais por posição** (leitura de 2026-11-29, só relatada desde então no fim do
  `measure-glint.cjs`): no detalhe da 7.42a, o mid cai em ≤ 15 em 4,9% e sobe a ≥ 81 em 3,3%; o
  suporte nunca cai em ≤ 15. A v5.2 (escala por posição, `fit-glint-experimental.cjs --scale`)
  igualou o detalhe mas falhou na própria regra de trava: R5 −0,013 nas duas pernas e a posição 4
  da lista pior (5,3% / 1,8%). Parte da assimetria é o alvo: a referência concorda menos quando o
  suporte ganha cauda de baixo. A v5.3 (a mesma escala, com a queda do R5 aceita pelo dono, mais a
  rota da partida parseada na lista) também não travou, por pouco: pos 4 da lista 2,03 vezes
  (4,44% / 2,19%), teto 2,0; o R5 da lista subiu com a rota (0,459 → 0,483).
- **R6 caiu de 97,3% para 95,9%** ao longo dos quatro logs, com o KDA caindo junto (95,7% →
  93,4%): é a amostra mudando, não o modelo, e o R6 não tem piso.


## v5.3: regra para ficar (escrita em 2026-11-29, antes da coleta de 30/11)

A v5.3 (escala por posição da v5.2 + rota da partida parseada no histórico) **não travou** na
regra dela: pos 4 do histórico com 4,44% de caveira para 2,19% de estrela, 2,03 vezes, teto 2,0.
O dono a pôs no app assim mesmo ("Pode subir a 5.3 para o app"), com a estrela em 80 em vez dos 81
do script, e aceitou de antemão a queda do R5 que a v5.2 mostrou (~0,013). A exceção está no
bloco (`.gabarito/glint-candidate-2026-11-29-v5.3.json`, `ownerDecision`); a regra do bloco não
foi reescrita.

O que decide se ela **fica** é a medida em partidas novas: 7.42a colhida depois do quinto
congelamento, a partir de 500 partidas, nas duas seções do log diário ("Glint no ar (v5.3)" e
"v5.1 nas mesmas partidas"). Escrita antes de qualquer dessas partidas existir:

1. **Régua de sempre:** R1–R5, R8 e R9 passam nos dois caminhos (`glint` e `glint-any`, este com
   a rota), como na medida da v5.1.
2. **Caudas no detalhe:** em toda posição, caveira (≤ `extremeLow`) e estrela (≥ `extremeHigh`)
   entre 1,5% e 4,5% (a estrela em 80 sobe a taxa de ~2,8% para ~3,5%).
3. **Caudas no histórico com rota:** posições 1, 2, 3 e 5 com a maior das duas no máximo o dobro
   da menor; posição 4 no máximo **2,5 vezes** e **menor que a da v5.1** nas mesmas partidas.
   A rota não separa pos 3 de pos 4 nem pos 1 de pos 5, e é esse o limite que sobra. As caudas
   das duas são lidas **nos cortes do app** (caveira ≤ 16, estrela ≥ 80): a seção da v5.1 imprime
   também esses, marcados "(cortes do app)", além dos do bloco dela (≤ 11 / ≥ 84).
4. **R5 contra a v5.1, nas mesmas partidas:** histórico (`glint-any`) no máximo 0,005 abaixo —
   a rota deve compensar a escala —; detalhe no máximo **0,02** abaixo (a queda aceita, com folga
   de ruído). As duas pernas continuam acima do `kda3` pelo IC95 (o R5 da régua).

Passou: a v5.3 fica, `GLINT_MODEL.check` vira a medida oficial (`kind: 'official'`, e o tooltip
volta ao texto "partidas que o ajuste não viu"). Falhou qualquer item: volta a v5.1 (o mesmo
`GLINT_MODEL` sem `positionScale` e `laneGivenPosition`, e os limiares dela), com nota de versão.

### Resultado: a v5.3 fica (log de 2026-11-30, lido em 2026-12-01)

Primeira coleta depois do quinto congelamento: 2.393 partidas de 7.42a, quase todas jogadas entre
~16h e ~19h UTC de 30/11 (a trilha voltou ao topo e desce a partir dele). Passou os quatro itens:

| Item | Medida | Limite | |
| --- | --- | --- | --- |
| 1. Régua | R1–R5, R8 e R9 passam em `glint` e `glint-any`; lista × detalhe r 0,990 | todos | passa |
| 2. Caudas no detalhe (≤ 16 / ≥ 80) | pos 1 2,9/3,7 · pos 2 2,7/3,2 · pos 3 2,5/3,2 · pos 4 2,8/3,2 · pos 5 3,5/3,3 | 1,5%–4,5% | passa |
| 3. Caudas no histórico com rota | pos 1 1,3× · pos 2 1,2× · pos 3 1,6× · pos 5 1,3× · pos 4 3,9/2,5 = 1,6× (v5.1 nas mesmas: 3,0/1,0 = 3,0×) | 2× / 2,5× e menor que a v5.1 | passa |
| 4. R5 contra a v5.1 | lista 0,497 vs 0,491 (+0,006) · detalhe 0,523 vs 0,537 (−0,014); KDA 0,398, as duas acima pelo IC95 | −0,005 / −0,02 | passa |

A folga mais curta é a do item 4 no detalhe (0,006 do teto). No item 3, "menor que a da v5.1"
foi lido como a **razão** entre as caudas (1,6× contra 3,0×), que é o que a regra mede nas outras
posições; a caveira da pos 4, sozinha, subiu de 3,0% para 3,9%, porque a escala da v5.3 alarga o
lado de baixo do suporte de propósito. `GLINT_MODEL.check` passou a esta
medida (`kind: 'official'`). A parte da regra que mandava o tooltip voltar ao texto "partidas que o
ajuste não viu" **não se aplica mais**: desde 2026-11-29, por pedido do dono, o tooltip fala em
linguagem de jogador e não cita tipo de medida; o `check` só segura a frase sobre o KDA.

Ressalvas, nenhuma de bloqueio: R2 sobre 46 heróis (a amostra por herói ainda é curta); uma janela
de ~3 horas de um dia só; e o histórico **sem rota** (`glint-norota`, o caminho de partida não
parseada), que fica fora da regra, saiu desigual — pos 2 com 1,9% de caveira para 4,5% de estrela
(2,4×) e pos 4 com 5,1% para 2,2% (2,3×). A rota é o que equilibra a pos 4; sem ela, a v5.3 repete a
v5.2. Mexer nisso seria reajuste: sexto congelamento (com estas 2.393 partidas dentro) e decisão
do dono.

## Bex & Bogg na fatia por posição: regra para ficar (escrita em 2026-12-13, antes do sexto congelamento)

Bex & Bogg (id 150) saiu em 09/12, depois do ajuste da `heroPositionShare` (só heróis com 100+
linhas nas listas congeladas). Sem fatia, a nota do histórico dele usa os pesos sem papel, ignora a
rota e sai sempre marcada como estimativa ("~"), mesmo na partida parseada. O diagnóstico de 13/12
(4.226 linhas do Bex de 09 e 10/12, lidas — por isso entram no congelamento) deu, entre a nota do
histórico com rota e a do detalhe na mesma linha, p10 −8 e p90 +6 no Bex, contra −2 e +1 nos outros
heróis. O dono pediu o ajuste ("Pode fazer os ajustes e fazer o deploy depois").

**O que muda, e só isso:** `heroPositionShare[150]`, contada por
`fit-glint-experimental.cjs --hero-share 150` sobre o **sexto congelamento**
(`.gabarito/glint-seen-2026-12-13.json`, tudo em disco em 13/12), com a mesma regra das outras
fatias (fatia das linhas com `position_est` em cada posição, 100+ linhas). Pesos, deslocamentos,
escala, `laneGivenPosition` e limiares ficam os da v5.3; a nota de todo outro herói não muda, e o
script confere isso linha a linha.

**Trava (no ajuste, partidas da lista com id % 5 === 0, linhas do Bex com posição; conferência,
não medida):** média de |histórico com rota − detalhe| menor com a fatia do que sem ela, e
|mediana do histórico com rota − mediana do detalhe| ≤ 2.

**Ficar (medida em 7.42a fora dos seis congelamentos, colhida a partir de 14/12, linhas do Bex com
posição, a partir de 300 linhas; `measure-glint.cjs --hero 150`):**

1. **Mais perto do detalhe:** média de |histórico com rota − detalhe| menor com a fatia do que sem
   ela, nas mesmas linhas.
2. **Centro no lugar:** |mediana do histórico com rota − mediana do detalhe| ≤ 2.
3. **Pode largar o "~":** histórico com rota × detalhe nas linhas do Bex com r ≥ 0,95 (o corte do
   R8). Com a fatia, a partida parseada do Bex passa a ter base `LANE`, que não leva a marca de
   estimativa — e é este item que sustenta isso para ele.

O histórico **sem rota** (`glint-norota`) só é relatado, como na regra da v5.3. Passou: a fatia
fica. Falhou qualquer item: a fatia sai (o Bex volta aos pesos sem papel e ao "~"), com nota de
versão. Fatia de herói lançado há quatro dias é meta de lançamento; ela envelhece, e o próximo
reajuste a conta de novo com o resto.

**Resultado (log de 2026-12-14): a fatia fica.** 381 partidas de 7.42a colhidas em 14/12, fora dos
seis congelamentos, com 381 linhas do Bex com posição (a regra pedia 300). A coleta parou num 503
do filtro de herói da OpenDota às ~17h38, já acima do piso.

| Nas linhas do Bex | média \|histórico − detalhe\| | p10 / p90 | mediana histórico − detalhe | r |
| --- | --- | --- | --- | --- |
| com fatia | 1,79 | −3 / +2 | 0 | 0,986 |
| sem fatia | 4,32 | −7 / +6 | −3 | 0,957 |
| com fatia, sem rota (só relatado) | 3,64 | −6 / +5 | −2 | 0,971 |

1. Mais perto do detalhe: **passa** (1,79 contra 4,32). 2. Centro: **passa** (0, mediana do
detalhe 50). 3. r ≥ 0,95: **passa** (0,986), e com isso a partida parseada do Bex segue sem o "~"
(base `LANE`). O histórico sem rota também chegou mais perto com a fatia (3,64 contra 4,32). Nada
muda no app: a fatia já estava no ar desde a 2.1.4. A medida geral da v5.3 nas mesmas partidas
não saiu (pede 500) e não entra nesta regra. A coleta foi desligada no mesmo dia.
