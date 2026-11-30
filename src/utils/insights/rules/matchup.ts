import { InsightRule } from '../types';
import { MATCHUP_MIN_SAMPLE } from '../threatProfile';

/**
 * Deficit minimo (fracao) do confronto contra o win rate do proprio heroi na mesma faixa,
 * medido pelo limite SUPERIOR de Wilson do confronto: dispara so quando nem o melhor caso
 * chega perto do que o heroi faz contra todos.
 *
 * MEDIDO, nao escolhido (2026-11-30): tabela de 2,76 milhoes de partidas ranqueadas de
 * 7.42a (`scripts/collect-matchups.cjs`) aplicada aos 107.591 jogadores com ranque das
 * partidas de 7.42a da coleta, o pior dos cinco inimigos de cada um. Taxa de disparo por
 * jogador: deficit > 3 pp 19,3% · > 4 pp 9,5% · > 5 pp 3,9%. Alvo do projeto: 5% a 15%.
 * POR FAIXA, com 4 pp (`scripts/fit-matchup-deficit.cjs`, a conta do app): Herald–Guardian
 * 8,6% · Crusader–Archon 14,9% · Legend–Ancient 14,8% · Divine–Immortal 7,1% — todas no alvo.
 * A faixa com menos partidas por par (Divine–Immortal) dispara menos: o limite superior de
 * Wilson é mais largo. Crusader–Ancient encostam no teto; refazer a medida a cada tabela nova.
 *
 * O criterio anterior (limite INFERIOR do confronto abaixo de 47%) foi calibrado para a
 * amostra da STRATZ; com milhares de partidas por par o limite inferior quase encosta no win
 * rate, e ele dispararia para 79,4% dos jogadores — acusando heroi fraco no patch, nao
 * confronto ruim. Win rate cru abaixo de 47% pelo limite superior ainda daria 27%, pelo
 * mesmo motivo.
 */
export const MATCHUP_DEFICIT_MIN = 0.04;

/**
 * Consciencia de matchup.
 *
 * Antes, o motor filtrava so aliados (`p.isRadiant === player.isRadiant`) e nunca
 * olhava os cinco inimigos, apesar de eles estarem em memoria. O filler
 * "Review defensive counter-items (BKB, Manta, Lotus Orb or Linken's)" era emitido
 * independentemente do draft.
 */
export const matchupRules: InsightRule[] = [
  {
    id: 'matchupHardCounter',
    category: 'MATCHUP',
    requires: [],
    evaluate: (ctx) => {
      const hardest = ctx.threat?.hardestMatchups?.[0];
      if (!hardest || hardest.matchCount < MATCHUP_MIN_SAMPLE) return null;
      // Desfavoravel CONTRA O PROPRIO HEROI, pelo melhor caso do confronto. Ver o limiar.
      if (hardest.deficit <= MATCHUP_DEFICIT_MIN) return null;
      return {
        type: 'IMPROVEMENT',
        magnitude: Math.min(1, hardest.deficit / (2 * MATCHUP_DEFICIT_MIN)),
        params: {
          winRate: Math.round(hardest.ourWinRate * 1000) / 10,
          baseWinRate: Math.round(hardest.heroWinRate * 1000) / 10,
          matches: hardest.matchCount,
        },
        source: 'HERO_STATS',
        sampleSize: hardest.matchCount,
        heroRefs: [hardest.heroId],
      };
    },
  },
  {
    id: 'matchupThreatMagical',
    category: 'MATCHUP',
    requires: ['damageReport'],
    evaluate: (ctx) => {
      const t = ctx.threat;
      if (!t || !t.archetypes.includes('MAGIC_BURST') || t.totalReceived < 5000) return null;
      return {
        type: 'IMPROVEMENT',
        magnitude: Math.min(1, (t.magicalPct - 0.5) / 0.35),
        params: {
          pct: Math.round(t.magicalPct * 100),
          attackerPct: t.topAttacker ? Math.round(t.topAttacker.pct * 100) : 0,
        },
        source: 'MATCH_ONLY',
        heroRefs: t.topAttacker ? [t.topAttacker.heroId] : undefined,
      };
    },
  },
  {
    id: 'matchupThreatPhysical',
    category: 'MATCHUP',
    requires: ['damageReport'],
    evaluate: (ctx) => {
      const t = ctx.threat;
      if (!t || !t.archetypes.includes('PHYSICAL_RIGHT_CLICK') || t.totalReceived < 5000) return null;
      return {
        type: 'IMPROVEMENT',
        magnitude: Math.min(1, (t.physicalPct - 0.55) / 0.35),
        params: {
          pct: Math.round(t.physicalPct * 100),
          attackerPct: t.topAttacker ? Math.round(t.topAttacker.pct * 100) : 0,
        },
        source: 'MATCH_ONLY',
        heroRefs: t.topAttacker ? [t.topAttacker.heroId] : undefined,
      };
    },
  },
  {
    id: 'matchupThreatLockdown',
    category: 'MATCHUP',
    requires: ['damageReport'],
    evaluate: (ctx) => {
      const t = ctx.threat;
      if (!t || t.controlRatio === null || !t.archetypes.includes('HARD_LOCKDOWN')) return null;
      return {
        type: 'IMPROVEMENT',
        // O arquetipo so entra acima de 1,75x; 3x (alem do p95 medido, 2,38) satura.
        magnitude: Math.min(1, (t.controlRatio - 1.5) / 1.5),
        // RAZAO contra a media dos dez jogadores DESTA partida, nunca segundos: as
        // unidades de disableDuration da API sao ambiguas, e `heroAverage` mede o
        // controle que o heroi causa, nao o que sofre — ver `threatProfile.ts`.
        params: { ratio: Math.round(t.controlRatio * 10) / 10 },
        source: 'MATCH_ONLY',
      };
    },
  },
];
