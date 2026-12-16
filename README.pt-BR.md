# GlimpseGG

[English](README.md) · **Português (pt-BR)**

Aplicativo desktop de análise pós-jogo de Dota 2. Lê dados públicos da OpenDota, com a arte de
heróis e itens vinda da Valve, e transforma uma partida já encerrada em leitura tática: scoreboard,
timeline de vantagem, mapa de visão e insights por jogador. **Nenhum token de API é exigido.**

Construído com Electron + React + TypeScript + Vite. Interface em português (pt-BR) e inglês (en-US).

## Por que existe

Uma partida encerrada deixa muitos números para trás. O GlimpseGG transforma esses números numa
leitura que dá para usar: como foi a sua lane, quanto custaram as suas mortes, quais lutas mudaram
o jogo e quanto você pesou no resultado. Todo número na tela diz de onde veio.

O app é pequeno de propósito. Não há backend, conta nem token: é um cliente desktop que lê a
OpenDota, que é pública, e a arte da Valve. O que a OpenDota não sustenta fica escondido, nunca
estimado. Os números próprios do app, a nota de impacto **Glint** e o veredito de lane, seguem
regras publicadas e são medidos em partidas que o ajuste não viu. A fórmula do Glint está mais
abaixo, em [Como o Glint é calculado](#como-o-glint-é-calculado).

## Recursos

Uma barra lateral com cinco seções — **Início**, **Partidas**, **Heróis**, **Conta** e o
**Layout espelho** — que recolhe num trilho de ícones.

**Início** — duas colunas. Na principal, a sua última partida, com o estado do replay e o botão
"Analisar replay" ali mesmo, as partidas anteriores e a sua atividade nos últimos 30 dias. Na
lateral, forma recente com a linha do Glint, um anel com os heróis das últimas 25 ou 100 partidas
colorido pelo winrate e companheiros (clique num deles para abrir a conta).

**Resumo no hover** — passe o mouse numa partida da forma recente, num ponto da linha do Glint ou
do gráfico da Conta e um cartão mostra herói, resultado, duração, K/D/A, GPM, Glint e os itens com
o neutro; o clique abre a partida. A linha do Glint também funciona pelo teclado (as setas trocam
de partida, Enter abre). Um dia da atividade mostra os heróis que você jogou, uma fatia do anel o
seu desempenho com aquele herói, e um companheiro quantas partidas vocês jogaram um contra o outro.

**Partidas, Heróis, Conta**
- Lista de partidas que carrega além das 40 primeiras, com filtro de período e de patch e o item neutro em cada linha
- O seu desempenho em cada herói, por período e patch, com o herói escolhido e as últimas partidas dele ao lado da lista
- A evolução do Glint, do winrate e do farm, e os totais da carreira (cada um com a própria amostra), recordes e divisão por patch, fila, lane e lado

**Análise de partida** — o estado do replay decide o layout
- **Ainda não analisada:** a partida abre como placar, diz isso e oferece pedir a análise. A
  OpenDota analisa replay a pedido, então este é o caso comum.
- **Analisada:** cinco abas com um seletor de jogador só. As suas partidas abrem em Meu jogo.
  - `RESUMO` — destaques, vantagem de ouro/xp e chance de vitória (a partir do min 10), momento de virada, placar
  - `MEU JOGO` — veredito de lane (net worth **e** XP aos 10 min, os dois à vista), eficiência
    de lane, tempo dos itens e uso de item ativo, o custo das suas mortes, radar
  - `LUTAS` — o que cada luta custou a cada lado e quais objetivos caíram depois dela
  - `VISÃO` — wards reais no minimapa, com tempo de vida, autor, dewards e cobertura
  - `COACHING` — diagnóstico determinístico; todo card diz de onde vem o número
- **Itens neutros** — o placar e Meu jogo mostram o item neutro com o encantamento escolhido para
  ele, e cada troca na partida com o minuto
- **Glint** — a nota de impacto, por jogador (veja [Como o Glint é calculado](#como-o-glint-é-calculado))

O que cada aba mostra depende do que a OpenDota tem daquela partida. Quando falta um dado, a seção
é escondida — nunca estimada. A recomendação de build e o coaching minuto a minuto contra a média
do herói estão escondidos por esse motivo: a OpenDota não tem volume para sustentá-los.

**Layout espelho de heróis** — grava uma cópia do seu layout do Dota, reordenada por win rate
- O seu layout **nunca é alterado**: o espelho é um elemento **novo** ao lado dele, e a gravação
  aborta se qualquer outra coisa no arquivo tiver mudado
- Ordenado pelo GlimpseScore, que combina o win rate do meta no patch com o seu próprio histórico
- Não precisa de token — o win rate de meta vem da OpenDota

## Como o Glint é calculado

O Glint é uma nota de 0 a 100 de um jogador numa partida. Ele estima quanto o jogador somou para a
vitória, e o centro é 50.

**Entradas.** Oito percentis que a OpenDota calcula para cada jogador de uma partida analisada:
onde o jogador ficou, entre partidas do **mesmo herói** (partida inteira, todos os ranks), em ouro
por minuto, XP por minuto, abates, mortes, assistências, last hits, denies e dano em herói, todos
por minuto. Cada percentil `p` vai de 0 a 1. Mortes entram invertidas: menos mortes, percentil
maior.

**Fórmula.** Com a posição `k` do jogador (1 a 5) conhecida, o papel `r` é core nas posições 1–3 e
suporte nas 4–5:

```
raw(r) = w0(r) + Σ wi(r) · pi  +  d · min(T, 60)        i = 1..8
x      = raw(r) + o(k)
S_k(x) = 50 + (x − c(k)) · b(k)   se x < c(k)
         50 + (x − c(k)) · u(k)   senão
Glint  = round( clamp( S_k(x), 0, 100 ) )
```

`T` é a duração da partida em minutos e `d = −0,438` ponto por minuto. O percentil compara o
jogador com o mesmo herói em qualquer duração, e partida longa infla estatística por minuto; o
termo de duração tira esse viés.

Pesos do modelo atual (v5.3, 2026-11-29; os pesos, o termo de duração e os deslocamentos são os da
v5.1, ajustada em 2026-11-24):

| Pesos | w0 | GPM | XPM | Abates | Mortes | Assistências | Last hits | Denies | Dano em herói |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| core | 17,79 | 27,71 | 22,03 | 9,69 | 22,97 | 4,16 | 0 | 0 | 3,49 |
| suporte | 34,62 | 9,62 | 0 | 22,75 | 14,33 | 17,34 | 1,94 | 1,63 | 0 |
| sem papel | 26,45 | 15,24 | 13,47 | 17,50 | 20,61 | 10,29 | 0 | 0 | 3,11 |

Deslocamento por posição `o(k)`: pos 1 −0,98 · pos 2 −3,29 · pos 3 +1,65 · pos 4 +0,32 ·
pos 5 −0,05. Ele dá à nota a mesma média em toda posição.

Escala por posição `S_k` (nova na v5.3): a mediana `c(k)` de cada posição vai a 50, e a distância
abaixo e acima dela é esticada por `b(k)` e `u(k)`, para que os 2,5% de cima e de baixo de toda
posição caiam no mesmo lugar da tela. Antes dela, o mid caía na faixa de baixo uma vez e meia mais
do que chegava à de cima, e o suporte quase nunca caía nela.

| Posição | c(k) | b(k) abaixo | u(k) acima |
| --- | --- | --- | --- |
| 1 | 51,58 | 0,8932 | 1,0171 |
| 2 | 51,65 | 0,8656 | 1,0342 |
| 3 | 50,94 | 0,9525 | 0,9456 |
| 4 | 48,58 | 1,6053 | 1,0844 |
| 5 | 48,39 | 1,6258 | 1,0689 |

Os pesos já trazem a escala da tela: a mediana cai em 50 e a faixa do percentil 10 ao 90 ocupa 48
pontos. Nenhum peso é negativo, então cada estatística só soma.

**Sem posição** (a lista de partidas, uma partida ainda não analisada), o Glint é a nota que a
partida teria, em média, nas posições em que o herói é jogado:

```
Glint = round( clamp( Σ s(h,k) · S_k( raw(r(k)) + o(k) ), 0, 100 ) )        k = 1..5
```

`s(h,k)` é a fatia das linhas de treino do herói `h` na posição `k` (`heroPositionShare` em
[`src/utils/glint.ts`](src/utils/glint.ts), 128 heróis). Quando a partida foi analisada, a lista
também traz a lane dela (`lane_role`: safe, mid, off), e `s(h,k)` é multiplicada pela frequência
com que a posição `k` joga naquela lane (`laneGivenPosition`) e normalizada. Assim a posição
exata sai certa em cerca de 92% das linhas, contra 67% da fatia do herói sozinha. Herói fora
dessa tabela usa `raw(sem papel) − 0,03`.

A lista de partidas não traz percentis, então o app os calcula a partir dos totais do jogador e da
tabela pública `GET /benchmarks?hero_id=`, por interpolação linear, com as mortes invertidas do
mesmo jeito. Contra os percentis que a OpenDota manda com a partida, a diferença mediana é de 0,002
a 0,003.

**Dado faltando.** Se faltar qualquer um dos oito percentis ou a duração, não há nota: o chip
some. Ele nunca mostra 0 no lugar.

**De onde vêm os pesos.** Eles foram ajustados em 5.199 partidas
([`scripts/fit-glint-experimental.cjs`](scripts/fit-glint-experimental.cjs)) contra uma referência
de **contribuição para a vitória**. Um modelo de probabilidade de vitória lê a vantagem de ouro e
de XP minuto a minuto, e a variação da probabilidade em cada minuto vai para os jogadores que a
moveram. Numa luta, o lado que ganhou divide o ganho pela fatia de dano, cura e abates, e o lado
que perdeu divide a perda pelas mortes. Fora das lutas, cada jogador recebe pelo ouro e pela XP que
ele mesmo ganhou. A referência desconta a média da posição. Detalhes em
[`scripts/lib/impact.cjs`](scripts/lib/impact.cjs) e
[`docs/PROPOSTA-REGUA-GLINT.md`](docs/PROPOSTA-REGUA-GLINT.md).

**Como foi conferido.** A v5.3 entrou no ar em 2026-11-29 por decisão do mantenedor, antes da
medida dela em partidas novas. A medida saiu em 2026-11-30, em 2.393 partidas do patch 7.42a que
o ajuste nunca viu, e a v5.3 passou na regra escrita antes da coleta
([`docs/PROPOSTA-REGUA-GLINT.md`](docs/PROPOSTA-REGUA-GLINT.md), "v5.3: regra para ficar"):

| | Glint (partida) | Glint (lista de partidas) | KDA |
| --- | --- | --- | --- |
| Ordena os jogadores do time pela contribuição (ρ de Spearman) | 0,523 | 0,497 | 0,398 |

Lista contra partida: r 0,990. Correlação com a duração da partida: −0,03. Mediana por posição
entre 49 e 51 na partida e entre 46 e 51 na lista. Calibrado em 96% a 98% dos 46 heróis com
partidas suficientes. As partidas são de uma janela só, de ~3 horas de 2026-11-30, e a medida
diária continua.

**Limites.** O percentil é por herói, não por posição nem por rank: 50 é o meio de todo mundo que
jogou aquele herói, não "o esperado no seu rank". Sem a análise do replay a partida não tem posição
nem lane, e a nota sai como estimativa pelo herói, marcada com "~"; analisar o replay dá a nota da
posição. Na lista de partidas, o suporte de um herói que também é jogado como core ainda pode sair
abaixo da partida. O tooltip não divide a nota por
estatística: as oito andam juntas, e "puxada pelo farm" seria causa inventada.

## Telas

As capturas abaixo saem do app em execução (versão 2.0, patch 7.42). O perfil exibido é uma conta
pública de alto ranque (`86745912`), usada apenas para ilustrar as telas — nenhum dado do
mantenedor aparece aqui. Essa conta não tem partida recente sem análise, então o modo placar é
mostrado com outra partida pública (`9091277624`), aberta pela busca. Placar, companheiros e
recordes mostram apelidos e avatares públicos de outros jogadores, como o Dota e a OpenDota
mostram. As telas de hero grid usam um **layout fictício** agrupado pelos quatro atributos, como o
Dota entrega por padrão: o grid é um arquivo local, então não existe "o grid de outro jogador" para
exibir.

**Início** — a última partida, as anteriores e a atividade; ao lado, forma recente, o anel de heróis e companheiros.

![Início](docs/screenshots/home.pt-BR.png)

**Partida ainda não analisada** — o placar, os destaques que só dependem do placar e o cartão que
pede a análise do replay e lista o que ela libera.

![Partida no modo placar](docs/screenshots/match-scoreboard.pt-BR.png)

**`RESUMO`** — prêmios, quem liderou a partida, melhor de cada posição, comparativo entre as
equipes, a vantagem de ouro/xp e o placar. O gráfico de vantagem tem uma terceira visão, a
**chance de vitória**: a chance da Radiant minuto a minuto pela vantagem de ouro e xp, com as lutas
que a mudaram 17 pontos ou mais marcadas. É um modelo próprio (`scripts/fit-win-probability.cjs`),
ajustado em 7.41 e 7.42 e validado em 18.932 partidas ranqueadas em All Pick de 7.42a, e só aparece nesse modo. Começa no minuto 10, porque antes
disso a calibração não passou (decisão do dono, 2026-12-16), e não vê draft, itens, construções,
Roshan nem buyback.

![Aba Resumo de uma partida analisada](docs/screenshots/match-summary.pt-BR.png)

**`MEU JOGO`** — uso de item ativo (usos registrados, ritmo como piso), o radar com o selo de
estimativa e o veredito de rota com **as duas** diferenças aos 10 minutos, patrimônio e xp.

![Aba Meu jogo de uma partida analisada](docs/screenshots/match-my-game.pt-BR.png)

**`LUTAS`** — cada luta, o que rendeu para cada lado, o que o jogador escolhido fez nela e os
objetivos que caíram até a luta seguinte. Sem selo de "luta vencida": nenhum critério para isso foi
medido.

![Aba Lutas de uma partida analisada](docs/screenshots/match-fights.pt-BR.png)

**`VISÃO`** — wards reais sobre o minimapa, com raio de visão, tempo de vida, autor, dewards e
cobertura, navegáveis pela linha do tempo da partida.

![Aba Visão de uma partida analisada](docs/screenshots/match-vision.pt-BR.png)

**`COACHING`** — diagnóstico determinístico. Cada card traz o número e a procedência, com o tamanho
da amostra quando há uma.

![Aba Coaching de uma partida analisada](docs/screenshots/match-coaching.pt-BR.png)

**Heróis** — o seu desempenho em cada herói, por período e patch, com as últimas partidas do herói
escolhido ao lado da lista; menos de 5 partidas sai marcado como amostra pequena.

![Seção Heróis](docs/screenshots/heroes.pt-BR.png)

**Conta** — a evolução do Glint, do winrate e do farm, totais da carreira com a amostra de cada
linha, fila e rank, recordes e contagens.

![Seção Conta](docs/screenshots/account.pt-BR.png)

**Hero grid — o espelho** — a réplica do que o app gravou na sua coleção de layouts do Dota, com os
grupos nas posições que ocupam no jogo e o GlimpseScore que definiu a ordem dentro de cada um.

![Réplica do espelho de heróis](docs/screenshots/hero-grid-mirror.png)

**Hero grid — painel de sincronização** — quando o grid foi gravado pela última vez, a partir de
qual fonte, e o ranking herói a herói com as componentes de meta e pessoal de cada nota.

![Painel de sincronização do hero grid](docs/screenshots/hero-grid-panel.png)

**Busca** — procura jogador por SteamID32/64, vanity URL ou nome, ou abre partida pelo id, com
histórico e favoritos. Abre com `Ctrl K`.

![Modal de busca](docs/screenshots/search.pt-BR.png)

**Configurações** — idioma da interface, conta Steam ativa e a configuração do layout espelho.

![Configurações da aplicação](docs/screenshots/settings.pt-BR.png)

**Onboarding** — a primeira execução pede o idioma da interface (inglês por padrão) e a conta Steam
a acompanhar. Nenhum token é pedido.

![Tela de onboarding](docs/screenshots/onboarding.pt-BR.png)

## Requisitos

- Node.js 24+
- npm 10+

## Instalação

Baixe o binário da sua plataforma na página de [Releases](https://github.com/MarcosRosado/glimpsegg/releases):

| Plataforma | Artefato |
| --- | --- |
| Windows | `GlimpseGG-Setup-<versão>-x64.exe` (instalador) ou `GlimpseGG-Portable-<versão>-x64.exe` |
| Linux | `GlimpseGG-<versão>-linux-x86_64.AppImage` |
| macOS | `GlimpseGG-<versão>-mac-<arch>.dmg` |

O app se atualiza sozinho a partir das Releases deste repositório.

## Nenhum token é exigido

O GlimpseGG não precisa de token de API nem de conta. Tudo o que ele mostra vem de endpoints
públicos.

## Privacidade

**GlimpseGG não tem servidor próprio.** Não existe backend, banco de dados ou serviço
operado por este projeto. Nada que você faz no app é enviado para nenhuma infraestrutura
nossa, porque ela não existe.

Consequências práticas:

- **Nenhum dado seu é armazenado em servidor.** Não há cadastro, conta, login nem perfil
  do lado do projeto.
- **Nenhuma telemetria ou analytics.** O app não coleta métricas de uso, não tem crash
  reporter e não embute SDK de rastreamento.
- **Nenhuma credencial está envolvida.** O app não pede token, chave nem login de nenhum
  serviço de terceiros.

O app é apenas um cliente: ele fala direto com APIs públicas de terceiros para montar as
telas. Para transparência, tudo com que ele se comunica:

| Destino | Para quê | O que é enviado |
| --- | --- | --- |
| `api.opendota.com` | Perfis, histórico e detalhes de partida, pedidos de parse de replay, win rate de heróis, duplas, busca de jogador | O Steam Account ID, o ID da partida ou o termo de busca |
| `cdn.cloudflare.steamstatic.com` | Ícones de heróis e itens (Valve) | Nada além da requisição da imagem |
| `avatars.steamstatic.com` | Avatares de jogadores (Valve) | Nada além da requisição da imagem |
| `www.opendota.com` | Ícones de rank | Nada além da requisição da imagem |
| `fonts.googleapis.com`, `fonts.gstatic.com` | Fontes Inter e JetBrains Mono | Nada além da requisição da fonte |
| `github.com` | Verificação de atualização do app | Nada além da versão consultada |

Uma Content-Security-Policy no bundle de produção restringe as conexões exatamente a
essa lista — qualquer outro destino é bloqueado pelo próprio Chromium.

### O que fica armazenado localmente

As configurações — idioma da interface, conta Steam, preferências do layout espelho — ficam em
texto claro, **localmente**, sem criptografia:

- **Desktop:** `glimpsegg_config.json` dentro do diretório `userData` do Electron
  (`~/.config/GlimpseGG` no Linux, `%APPDATA%\GlimpseGG` no Windows,
  `~/Library/Application Support/GlimpseGG` no macOS). Até a 2.0 ele se chamava
  `stratz_app_config.json`; no primeiro início o app copia as configurações e deixa o arquivo
  antigo intocado.
- **Browser (dev):** `localStorage`.

Um token salvo por uma versão anterior à 2.0 pode continuar lá (`stratzApiKey` no
`stratz_app_config.json` antigo, `stratz_api_key` no `localStorage`). O app não o lê e não o copia
para o arquivo novo. Esse token não pode ser revogado: mantenha-o fora de issues, logs e prints, ou
apague-o. Trate a máquina como o limite de confiança: qualquer processo com acesso ao seu perfil de
usuário consegue ler esse arquivo.

## Desenvolvimento

```bash
npm install
npm run electron:dev     # Vite + Electron com HMR
```

Nenhum `.env` é necessário para rodar o app.

Outros scripts:

| Script | O que faz |
| --- | --- |
| `npm run dev` | Só o Vite, no browser (sem as APIs do Electron) |
| `npm run build` | Type-check (`tsc -b`) + bundle de produção |
| `npm run electron:start` | Electron sobre o bundle já compilado |
| `npm run electron:test-clean` | Electron com `userData` isolado, para testar o onboarding do zero |
| `npm run icons:generate` | Rasteriza todos os ícones a partir de `build/icon.svg` |
| `npm run icons:check` | Confere se os binários de ícone estão em sincronia com o master |
| `npm test` | Testes unitários (vitest) das funções puras — roda no CI antes do build |
| `npm run test:watch` | Idem, em modo watch |
| `npm run dist` | Empacota AppImage para Linux |
| `npm run dist:all` | Empacota macOS + Windows + Linux |

Os testes moram em [`tests/`](tests/), espelhando a árvore do código — não ficam junto dele. `src/` e
`electron/` contêm só o que o app embarca.

### Identidade visual

A arte da marca vive em dois lugares, e **alterar um exige revisar o outro**:

| Arquivo | Papel |
| --- | --- |
| `build/icon.svg` | Fonte-mestre do ícone de app. Todos os PNGs, o `.ico` e o `public/favicon.svg` são **gerados** dele — não edite os derivados à mão. |
| `src/components/brand/BrandMark.tsx` | Monograma in-app (Navbar, splash, onboarding). Redesenho manual na grade de 24px, `currentColor`. |

Depois de mexer no master, rode `npm run icons:generate` e **commite os binários junto com o SVG**:
o CI não regenera ícones, então um commit sem eles publica uma release com a arte antiga sem
qualquer sinal de erro. O `npm run icons:check` roda no CI justamente para barrar isso.

Duas restrições do master, ambas impostas por preflight no gerador:

- **Nada de elementos de texto** — a fonte que o fontconfig resolve varia por máquina
  (`fc-match "JetBrains Mono"` aqui devolve Noto Sans), então o mesmo SVG rasterizaria diferente
  em cada lugar. Letras vão como `<path>`.
- **ImageMagick com delegate `RSVG`** — sem librsvg o ImageMagick cai no renderizador `MSVG`
  interno, que ignora gradientes e filtros e produziria um ícone destruído sem erro.

### Fontes de dados

- **OpenDota** (REST, `api.opendota.com`) — perfis, histórico e detalhes de partida, pedidos de
  parse de replay, o win rate de heróis por trás do layout espelho, duplas, busca por vanity URL.
  Público, sem chave.
- **Valve** — arte de heróis e itens e avatares de jogadores, pela CDN da Steam. O catálogo de
  itens que o app embarca é gerado em tempo de desenvolvimento a partir do datafeed da Valve
  (`scripts/sync-items-full.cjs`).
- **STRATZ** — não é consultada. As primeiras versões foram feitas sobre ela, e as telas nasceram
  inspiradas nela.

Não há nenhum modelo de linguagem envolvido. O motor de coaching é determinístico: cada número
exibido rastreia para um campo específico da resposta da fonte, e o card mostra a procedência, com
o tamanho da amostra quando há uma. Quando a OpenDota não processou o replay, a análise
correspondente simplesmente não aparece — nada é estimado para preencher a lacuna.

### Assets de terceiros

- `public/minimap.png` — minimapa do Dota 2 (patch 7.41), obtido em
  <https://liquipedia.net/dota2/Minimap>. É arte da Valve, incluída aqui apenas para
  renderizar o posicionamento de wards. Não é coberta pela licença MIT deste repositório.
  O mapeamento de coordenadas foi calibrado contra esta imagem: com as células 64–192 do
  mapa esticadas de borda a borda, as duas runas de poder do rio caem sobre a água e
  97% de uma amostra de 544 wards reais caem sobre terreno.

## Releases

Todo push na `main` incrementa a versão patch, cria a tag e publica uma release com os artefatos das
três plataformas, via GitHub Actions. Os gates são `icons:check`, `npm test` e `npm run build`
— um teste vermelho bloqueia a release. Uma versão major ou minor (como a 2.0.0) sai editando
`version` no `package.json` uma vez, no commit da versão; o workflow passa a usá-la em vez de
somar 1 ao patch. Se existir `docs/release-notes/v<versão>.md`, ele vira as notas da release.

## Contato

Marcos Rosado — <contato@marcosrosado.dev>

Bugs e sugestões: abra uma [issue](https://github.com/MarcosRosado/glimpsegg/issues).
Nunca inclua token nem qualquer outro segredo em issues, logs ou prints.

## Licença

MIT — veja [LICENSE](LICENSE).
