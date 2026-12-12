#!/usr/bin/env bash
# Atualiza as duas tabelas de meta que o app embarca (Fase 5 de docs/PLANO-OPENDOTA.md) e roda o
# aceite da build, para o registro. Rodar da raiz, antes de cada release:
#
#   npm run meta:refresh                 # patch padrão dos scripts (hoje 7.42a)
#   PATCH=7.42b npm run meta:refresh     # patch novo: virada em scripts/lib/patches.cjs antes
#
# - Confrontos: uma chamada ao explorer da OpenDota por página, e cada uma custa 10 do saldo do
#   dia (para com saldo abaixo de 500). Fechou em 56 páginas com 6 dias de patch (2026-11-30);
#   com 17 dias (2026-12-11) não fecha numa execução — ver o cabeçalho de collect-matchups.cjs.
# - Build: offline, sobre a coleta em .gabarito/matches/ (a rotina diária a faz crescer).
# - Aceite da build: só relata. A build está no app por decisão do dono, rotulada "em teste";
#   o resultado vai para .gabarito/logs/meta-refresh-<data>.log.
# Depois: conferir o diff de src/data/ e commitar junto com a release.
set -euo pipefail
cd "$(dirname "$0")/.."
PATCH="${PATCH:-7.42a}"
mkdir -p .gabarito/logs
LOG=".gabarito/logs/meta-refresh-$(date +%F).log"
{
  echo "== $(date -Is) · patch $PATCH"
  echo "-- confrontos"
  node scripts/collect-matchups.cjs --patch "$PATCH"
  echo "-- build"
  node scripts/build-item-table.cjs --patch "$PATCH" --app
  node scripts/build-item-table.cjs --patch "$PATCH" --half even
  node scripts/build-item-table.cjs --patch "$PATCH" --half odd
  echo "-- aceite da build (só relata)"
  node scripts/accept-item-builds.cjs --patch "$PATCH" || true
  echo "-- limiar do confronto ruim, por faixa"
  node scripts/fit-matchup-deficit.cjs --patch "$PATCH"
} 2>&1 | grep -v "^  página " | tee -a "$LOG"
echo "log: $LOG"
