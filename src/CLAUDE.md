# src/

O renderer inteiro. É um cliente puro: nenhuma chamada sai daqui sem passar por `services/`, e
nenhum número aparece na tela sem procedência (ver a doutrina em [../CLAUDE.md](../CLAUDE.md)).

## Arquivos e pastas

| Item | Papel |
| --- | --- |
| `App.tsx` | Orquestrador único. Guarda a conta Steam configurada, o perfil atual, histórico de perfis, partida e slot selecionados, aba ativa, `section` e `heroGridView`. Monta a moldura (barra lateral + topo), as seções e a partida |
| `main.tsx` | Bootstrap do React (`createRoot` + `StrictMode`). Sem lógica de domínio |
| `index.css` | Tema global: variáveis CSS, scrollbar, `.glass-card`, `.glow-*` |
| `components/` | Toda a UI, agrupada por tela ([CLAUDE.md](components/CLAUDE.md)) |
| `constants/` | Metadados estáticos do Dota e constantes de domínio ([CLAUDE.md](constants/CLAUDE.md)) — **é aqui que patch novo dá trabalho** |
| `data/` | Tabelas **geradas** que o app embarca e carrega sob demanda. `matchups.json` (`scripts/collect-matchups.cjs`) e `itemBuilds.json` (`scripts/build-item-table.cjs --app`, no app "em teste"), lidos por `utils/metaTables.ts` via `hooks/useMetaTables.ts`. Não se editam à mão: `npm run meta:refresh` a cada release e no patch novo (`docs/PATCH-CHECKLIST.md`, 5b). Sem CLAUDE.md próprio: esta linha é a documentação |
| `context/` | `LanguageContext.tsx` — provider de i18n (`t()`, `language`, `setLanguage`), persiste em `window.api.store` ou `localStorage`. Pasta de um arquivo só, sem CLAUDE.md próprio |
| `hooks/` | Os três hooks com estado assíncrono ([CLAUDE.md](hooks/CLAUDE.md)) |
| `i18n/` | Os dois dicionários e os testes que os seguram ([CLAUDE.md](i18n/CLAUDE.md)) |
| `services/` | Rede: OpenDota, cache, resolução de patch (a STRATZ saiu do runtime em 2026-11-19) ([CLAUDE.md](services/CLAUDE.md)) |
| `types/` | Contratos de domínio ([CLAUDE.md](types/CLAUDE.md)) |
| `utils/` | Motores puros e testáveis ([CLAUDE.md](utils/CLAUDE.md)) |

## Navegação (`App.tsx`, desde a 2.0)

A moldura é a de docs/PROPOSTA-V2.md §3, com as escolhas do dono de 2026-11-19: barra lateral
que recolhe em trilho (`layout/Sidebar.tsx`), partida analisada em abas com um seletor de
jogador só. O Início foi refeito no mesmo dia, a pedido do dono, na disposição da 1.0: coluna
principal com a última partida e as recentes, coluna lateral de cartões pequenos.

**Carregamento tem forma.** Primeira carga mostra skeleton (`ui/Skeleton.tsx`) no formato do que
vai chegar: `MatchSkeleton` ao abrir partida (`loadingMatchId`; recarga da mesma partida não troca
a tela), `layout/SectionSkeleton` (na forma da seção aberta) enquanto o perfil chega, e linhas nas seções.
Recarga com dado na tela segue com `opacity-60`. **Troca de conta não é recarga** (2026-11-29):
com o perfil de outra conta na tela (`loadingProfileId`, `isSwitchingProfile`), a seção vira
skeleton e o topo esconde o nome, porque o dado anterior é de outra pessoa; antes ele ficava
inteiro e sem sinal até o novo chegar. Só a última troca escreve (`profileRunRef`): um perfil
lento que chega depois não volta à tela. Falha mostra aviso com "tentar de novo", nunca área em branco — e o
**cartão fica**, com o título e o erro dentro (`ui/LoadError.tsx`): cartão que sumia na falha
deixava a tela igual à de uma conta sem dado.

**OpenDota instável ou lenta tem aviso.** Faixa âmbar no topo (`openDotaNotice`, de
`services/openDotaHealth.ts`): "instável" quando alguma rota deu 5xx, com "tentar de novo" e
fechar (que vale até o próximo 5xx); os dois "tentar de novo" (o do aviso e o da tela de perfil
que não carregou) limpam o registro antes, senão uma rota que a nova tentativa não chama deixaria
o aviso preso depois de a OpenDota voltar; "demorando" quando a espera que deixa a tela sem nada (a
abertura, o perfil sem dado anterior, a partida nova) passa de 10 s. Na abertura o mesmo texto
sai embaixo do "Carregando". Recarga com dado na tela não conta como demora.

**"Não carregou" não é "sem conta".** Perfil que não chega com conta salva vira
`profileLoadFailedFor` e o aviso "Não foi possível carregar o perfil" (tentar de novo,
configurações). Antes, a falha dava "Nenhum Perfil Conectado" e, na abertura do app, reabria o
onboarding inteiro — com a cota diária da OpenDota esgotada, o jogador recém-cadastrado via o
app pedir a conta de novo. O "atualizar" da mesma conta que falha mantém a tela que já estava.

- **`AppSection`** (`layout/Sidebar.tsx`) — sem partida aberta: `HOME` (Início) · `MATCHES`
  (`MatchesSection`) · `HEROES` (`HeroesSection`, lista e painel do herói) · `ACCOUNT`
  (`AccountSection`: `ProfileHeader`, evolução, `AccountStats` e `QueueRankCard`) ·
  `HERO_GRID`, só com a feature ligada, com `heroGridView` `PANEL` → `HeroGridTab` ou
  `MIRROR` → `HeroGridMirrorScreen`. Seção sem dado fica em `HIDDEN_SECTIONS` e some da barra
  (hoje vazia).
- **Partida aberta** (`selectedMatch`) — duas formas, decididas por `availability.parsed`:
  - **sem análise, "modo placar"**: `ParseRequestCard`, `TeamOverviewCard variant="scoreboard"`
    (só os destaques de papel) e o `ScoreboardTable`. Sem abas, sem linha de vantagem, sem
    comparativo, sem "quem liderou" e sem melhor por posição (decisão 2 do dono);
  - **analisada**: `MatchTab` (`utils/navigation.ts`) — `SUMMARY` (`TeamOverviewCard` +
    `AdvantageTimeline` + `ScoreboardTable`) · `MY_GAME` (`PlayerPerformanceTab`) · `VISION`
    (`WardMinimapTab`) · `COACHING` (`CoachingInsightsTab`) e `FIGHTS` (`FightsTab`), esta só com
    `availability.teamfights` (`analyzedTabs`).
- **Aba inicial**: `initialMatchView` — sempre "Resumo" (decisão do dono, 2026-12-16; até a
  2.1.6 a partida analisada da conta configurada abria em "Meu jogo"). O jogador focado segue a
  conta visualizada, senão a configurada. Vale também quando a análise chega durante a espera.
- **Busca (Ctrl+K)**: `classifySearchInput` — link de partida ou id acima de 32 bits abre a
  partida; número que cabe em 32 bits busca a conta e o modal oferece a partida ao lado.

Os três modais (`OnboardingModal`, `SearchPlayerModal`, `SettingsModal`) também são montados aqui.

## Regras locais

- Componentes `.tsx` **não têm teste** — o vitest roda com `environment: 'node'` e
  `include: ['tests/**/*.test.ts', 'tests/**/*.test.cjs']`. Comportamento que precisa de teste sai
  do componente e vira função pura em `utils/` ou `services/`.
- **A suíte não mora aqui.** Todo `.test.ts` vive em `tests/`, numa árvore que espelha esta
  (`src/utils/laneResult.ts` → `tests/utils/laneResult.test.ts`); `src/` contém só o que o app
  embarca. Ver [../tests/CLAUDE.md](../tests/CLAUDE.md).
- Todo serviço tem os dois caminhos (Electron por IPC / browser por `fetch`). Código de rede novo
  precisa cobrir os dois.
- `useHeroGridSync` é instância **única**, criada no `App.tsx` e passada na prop `sync` para
  `HeroGridTab` e `HeroGridMirrorScreen`; o `SettingsModal` recebe só callbacks presos a ela. Não
  instanciar de novo.

## Ao sair um patch

Quase nada muda aqui — o `App.tsx` não conhece herói nem item. O trabalho está em
`constants/`, `utils/` e nos limiares de `components/dashboard/`. Roteiro completo em
[docs/PATCH-CHECKLIST.md](../docs/PATCH-CHECKLIST.md).
