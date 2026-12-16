# src/types/

Os contratos do app. Com `strict: false` no `tsconfig.app.json`, união fechada e `Record<K, V>`
daqui são praticamente a única rede de tipos que existe — ver *Gates* em
[../../CLAUDE.md](../../CLAUDE.md).

## Arquivos

| Arquivo | Papel | Consumido por |
| --- | --- | --- |
| `dota.ts` | Domínio da partida e do perfil: `MatchDetails`, `MatchPlayer` (com `neutralEnhancement` e `neutralHistory`/`NeutralPick` desde 2026-11-29), `PlayerProfileSummary`, `PlayerMatchSummary`, `MatchDataAvailability`, `BenchmarkSource`, `CoachingInsight`, `VisionData`/`WardPlacement`/`VisionSource`, `Role`, `Lane`, `LaneOutcome`, `PlayerLaneResult`, `LaneId`, `PlayerLaneAdvantage`, `MatchDynamicType`, `RadarStats`, `LaningStats`, `DamageReport` | `services/`, `utils/`, `components/`, `App.tsx` |
| `electron.d.ts` | Superfície do `window.api`: `ElectronApi` (`store`, `openDotaFetch` (com `status` no erro HTTP, para o aviso de instabilidade), `openDotaRequestParse`, `resolveSteamId`, `windowControl`, `updater`, `getPlatform`, `getVersion`, `heroGrid`), `AppConfig` e `HeroGridApi`. Traz o `declare global` que tipa `Window.api` | ambiente global — todo `window.api` do renderer |
| `heroGrid.ts` | Formato bruto do arquivo da Valve (`HeroGridFile`, `HeroGridConfig`, `HeroGridCategory`) e os tipos da feature: `MetaWinrate`, `PersonalWinrate`, `HeroScore`, `MirrorResult`, `HeroGridPreferences`, `SyncOutcome`, `SyncState`, `HeroGridResult`, `HeroGridErrorCode` | `services/heroGrid/`, `utils/heroGrid/`, `hooks/useHeroGridSync.ts`, `components/heroGrid/` |

## Regras locais

- **`MatchDataAvailability` tem 16 flags** (`parsed`, `perMinuteStats`, `networthSeries`,
  `deathEvents`, `damageReport`, `wards`, `advantageTimeline`, `heroAverage`, `abilities`,
  `laneOutcomes`, `imp`, `glint`, `parsePending`, `teamfights`, `objectives`, `winProbability`).
  A última (2026-12-16) diz que `AdvantagePoint.radiantWinProbability` tem curva: a chance de
  vitória de `utils/winProbability.ts`, `null` antes do minuto 10 e do primeiro buraco das
  séries de vantagem em diante — ao contrário de `goldAdvantage`/`experienceAdvantage`, que o
  mapper preenche com 0, a chance não inventa "empatado". `teamfights` e `objectives`
  entraram com as métricas da 2.0: `MatchDetails.teamfights`/`objectives` são `null` sem parse
  (a resposta nem traz os arrays), e `MatchObjective.takenBy` de construção sai do **dono** lido
  do nome, não de quem deu o golpe final — torre negada é torre perdida. `glint` diz que ao menos um jogador tem a nota
  própria (`MatchPlayer.glint`, de `utils/glint.ts`). `imp` e `parsePending` nasceram com o mapper da OpenDota:
  `imp` diz se `MatchPlayer.imp` é o IMP real da STRATZ (no caminho OpenDota é `false` e o campo é
  só um `0` de marcador), e `parsePending` diz que a fonte ainda não parseou o replay mas **pode**
  parsear a pedido. Condição nova de disponibilidade **entra aqui**, não vira `if` solto no
  componente. Regra ou seção que exija flag ausente é pulada, nunca estimada.
- **`MatchDeathEvent.x`/`y` são opcionais.** A OpenDota não dá a posição da morte; evento sem
  coordenada alimenta regra e contagem e fica fora de `VisionData.deaths`, que é o que o mapa plota.
- **`BenchmarkSource` carrega procedência, e a UI renderiza isso.** `ROLE_BASELINE` é constante
  estática e **precisa** aparecer rotulado como estimativa.
- **`'UNKNOWN'` é membro legítimo de `Role`, `Lane`, `MapTeam` e `PlayerLaneResult`** — é assim que
  o app diz "não sei" em vez de chutar. Remover esse membro para "simplificar" reintroduz o palpite.
- `AppConfig` tem **todas** as chaves da feature de hero grid opcionais: quem atualiza de uma versão
  anterior não as tem no arquivo de config (`glimpsegg_config.json`, antes `stratz_app_config.json`), e ausente lê como o default de
  `utils/heroGrid/preferences.ts`, que mantém a feature desligada. O default mora num lugar só.
- `window.api.heroGrid` é opcional de propósito: ausente no caminho browser e num preload antigo.
  Os dois casos significam a mesma coisa para a UI — não há como gravar layout.
- **Sem index signature em `heroGrid.ts`.** Campo desconhecido que a Valve acrescente é preservado
  em **runtime** (spread no `mirrorBuilder` + serializador próprio), não pelo tipo; um
  `[k: string]: unknown` só silenciaria erro de digitação.

## Ao sair um patch

Nada aqui muda por patch de Dota. Estes tipos descrevem a **forma** da resposta e do arquivo, não o
conteúdo do jogo: herói, item e habilidade novos entram em `constants/`, e valor de meta é dado, não
tipo. O que mexe neste diretório é mudança de **schema** — campo novo da STRATZ que se queira expor,
`version` novo do `hero_grid_config.json`, ou canal IPC novo no preload.

Ver também: [../CLAUDE.md](../CLAUDE.md) · [../services/CLAUDE.md](../services/CLAUDE.md) ·
[../services/heroGrid/CLAUDE.md](../services/heroGrid/CLAUDE.md) ·
[docs/PATCH-CHECKLIST.md](../../docs/PATCH-CHECKLIST.md)
