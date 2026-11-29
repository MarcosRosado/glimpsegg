import React from 'react';
import {
  Swords, Zap, Trophy, Shield, Flame, RotateCcw, Crown, Coins,
  Users, Crosshair, Hammer, HeartPulse, Ban, ChevronsUp, Hourglass, PiggyBank, ShieldCheck,
} from 'lucide-react';
import { PlayerMatchSummary } from '../../types/dota';
import { TranslationKey } from '../../i18n/translations';
import { formatGold } from '../../utils/dotaFormatters';
import { GLINT_THRESHOLDS, formatGlint } from '../../utils/glint';
import { LANE_RESULT_KEY, hasLaneVerdict, isLaneWin, isLaneLoss } from '../../utils/laneResult';

/*
 * As tags de destaque de uma partida da lista. Moravam dentro do `MatchList.tsx`; sairam
 * para ca em 2026-11-29 quando o Inicio passou a mostrar algumas delas nas partidas
 * recentes (`home/RecentMatchesCard`). A funcao devolve a lista INTEIRA, ordenada por
 * prioridade, e cada tela decide o recorte: a lista de Partidas corta em `MATCH_LIST_MAX_TAGS`;
 * o Inicio filtra antes por `HOME_TAG` e corta em `HOME_MAX_TAGS`.
 */

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** União fechada: a política do Início é `Record<MatchTagKey, boolean>`, e chave errada não compila. */
export type MatchTagKey =
  | 'dyn-stomp' | 'dyn-comeback' | 'dyn-win' | 'dyn-contested' | 'dyn-fast-loss' | 'dyn-loss'
  | 'lane-result' | 'impact-high' | 'impact-low'
  | 'award-mvp' | 'award-top-sup' | 'award-top-core' | 'ctx-flawless'
  | 'acc-immortal' | 'acc-high-glint' | 'acc-heavy-farm' | 'acc-kda-10'
  | 'acc-kill-participation' | 'acc-damage-share' | 'acc-cs-per-min' | 'acc-tower-damage'
  | 'acc-healing' | 'acc-denies' | 'acc-max-level' | 'ctx-marathon' | 'acc-unspent-gold';

export interface MatchTag {
  key: MatchTagKey;
  label: string;
  icon?: React.ReactNode;
  className: string;
  priority: number;
}

/**
 * Limiares das tags.
 *
 * CALIBRACAO — 100 partidas reais de um perfil de bracket 6 (Divine/Immortal),
 * consultadas na STRATZ em 2026-08-30. A taxa de disparo medida esta ao lado de cada
 * constante; o alvo foi a faixa de 5% a 15%, que é onde a tag ainda significa
 * "destaque". Numero fora dessa faixa vira decoracao: `goldPerMinute >= 750`, o valor
 * anterior de `FARM_GPM`, disparava em **59%** das partidas — a mediana da amostra é
 * 835 de GPM.
 *
 * A amostra é de UM jogador, entao ela calibra bem a ordem de grandeza e mal a cauda
 * por posicao (só 10-11 partidas de cada suporte). Refazer a medicao antes de mexer
 * nestes numeros, e nao ajusta-los "no olho" — foi assim que o 750 envelheceu sem
 * ninguem notar.
 *
 * Limiares RELATIVOS (participacao em abates, fatia de dano) sao preferidos aos
 * absolutos onde possivel: sao razoes sobre o time, entao nao envelhecem quando um
 * patch infla a economia do jogo.
 */
const FARM_GPM = 1500;               // 10% — p90 da amostra é 1498
const KILL_PARTICIPATION_PCT = 80;   //  9%
const DAMAGE_SHARE_PCT = 33;         // 10%
const CS_PER_MIN = 8;                //  9%
const TOWER_DAMAGE = 12000;          // 11%
const HERO_HEALING = 5000;           //  6%
const DENIES = 15;                   //  6%
const MAX_LEVEL = 30;                // 13% — nivel maximo do Dota
const MARATHON_MIN = 60;             //  6%
const UNSPENT_GOLD = 5000;           // 15%
/**
 * Limiares de NOTA das tags, na escala do Glint (0 a 100).
 *
 * Ate 2026-11-19 estas tags liam o IMP da STRATZ (`imp >= 25`, `>= 15`, `<= -10`). A
 * conversao foi POR QUANTIL, nao por soma de 50, e a v5 do Glint (2026-11-22), a v5.1
 * (2026-11-24) e a v5.3 (2026-11-29) mantiveram as taxas: cada limiar dispara na mesma taxa de
 * antes (o valor muda; o `poor` foi de 45 para 44 na v5.3). As taxas ao lado sao as medidas em
 * `src/utils/glint.ts` (`GLINT_THRESHOLDS`, linhas de treino) — sao a taxa do LIMIAR sozinho; `STOMP` e `HIGH_IMPACT` ainda cruzam
 * com outra condicao (duracao, KDA), entao a tag dispara menos que isso. Refazer com
 * `node scripts/fit-glint-experimental.cjs`, nunca no olho.
 */
const GLINT_STOMP = GLINT_THRESHOLDS.strong;        // 72 — 12,3% (era IMP >= 25)
const GLINT_HIGH_IMPACT = GLINT_THRESHOLDS.good;    // 65 — 23,3% (era IMP >= 15)
const GLINT_LOW_IMPACT = GLINT_THRESHOLDS.poor;     // 44 — 40,9% (era IMP <= -10)
const GLINT_HIGHLIGHT = GLINT_THRESHOLDS.strong;    // 72 — 12,3% (era IMP >= 25)

/**
 * Teto da lista de Partidas. O teto era 3, e com o conjunto novo isso escondia tag em 16% das
 * partidas. Com 4, cai para 11% — e a media medida é 2.29 tags por partida.
 */
export const MATCH_LIST_MAX_TAGS = 4;

/** Todas as tags que a partida dispara, da maior prioridade para a menor, sem teto. */
export function getMatchTags(match: PlayerMatchSummary, t: Translate, locale: string): MatchTag[] {
  const tags: MatchTag[] = [];
  // `|| 2100` assumia 35 minutos quando a duracao nao vinha, e essa suposicao decidia
  // sozinha qual badge aparecia (stomp <=32min, comeback >=42min). Sem duracao real, os
  // criterios que dependem dela simplesmente nao se aplicam.
  const durMin = match.durationSeconds > 0 ? match.durationSeconds / 60 : null;
  const kda = match.kda || ((match.kills + match.assists) / Math.max(1, match.deaths));
  // Estreitado UMA vez. Partida sem nota fica `null` e nenhuma tag de nota dispara:
  // em JS `null <= 41` é verdadeiro, entao comparar o campo cru marcaria "Baixo
  // Impacto" em toda partida sem tabela de percentil. E nada de `|| 0` — Glint 0 é nota.
  const glint = typeof match.glint === 'number' && Number.isFinite(match.glint) ? match.glint : null;

  // 1. RESULTADO DA PARTIDA (Match Dynamic Outcome)
  if (match.isVictory) {
    if (durMin !== null && durMin <= 32 && (kda >= 5.0 || match.goldPerMinute >= 720 || (glint !== null && glint >= GLINT_STOMP))) {
      tags.push({
        key: 'dyn-stomp',
        label: t('badgeStomp'),
        icon: <Flame className="w-2.5 h-2.5" />,
        className: 'bg-orange-500/20 text-orange-300 border-orange-500/40 font-bold',
        priority: 75,
      });
    } else if ((durMin !== null && durMin >= 42) || match.deaths >= 7) {
      tags.push({
        key: 'dyn-comeback',
        label: t('badgeComeback'),
        icon: <RotateCcw className="w-2.5 h-2.5" />,
        className: 'bg-purple-500/20 text-purple-300 border-purple-500/40 font-bold',
        priority: 70,
      });
    } else {
      tags.push({
        key: 'dyn-win',
        label: t('badgeSolidWin'),
        icon: <Swords className="w-2.5 h-2.5" />,
        className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-medium',
        priority: 30,
      });
    }
  } else {
    if (durMin !== null && durMin >= 40) {
      tags.push({
        key: 'dyn-contested',
        label: t('badgeContested'),
        icon: <Swords className="w-2.5 h-2.5" />,
        className: 'bg-blue-500/20 text-blue-300 border-blue-500/40 font-medium',
        priority: 40,
      });
    } else if (durMin !== null && durMin <= 28) {
      tags.push({
        key: 'dyn-fast-loss',
        label: t('badgeFastLoss'),
        icon: <Flame className="w-2.5 h-2.5" />,
        className: 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-medium',
        priority: 35,
      });
    } else {
      tags.push({
        key: 'dyn-loss',
        label: t('badgeLoss'),
        icon: <Shield className="w-2.5 h-2.5" />,
        className: 'bg-rose-500/15 text-rose-300 border-rose-500/30 font-medium',
        priority: 20,
      });
    }
  }

  // 2. RESULTADO DA ROTA — do veredito real (`laneResult`), e so dele. Desde que a
  // lista vem da OpenDota o campo chega 'UNKNOWN' e o badge fica omitido (a regra
  // propria é a Fase 3 de docs/PLANO-OPENDOTA.md).
  //
  // Este bloco decidia a rota por nota de impacto, `kda`, `numLastHits`, `deaths` e `isVictory`,
  // todos da PARTIDA INTEIRA. `deaths >= 7 && !isVictory` marcava "Rota Dificil" numa
  // safelane atropelada que perdeu o jogo depois. Sem `laneResult`, a partida nao foi
  // parseada e nenhum badge de rota aparece — omitir é a saida honesta, estimar nao é.
  if (hasLaneVerdict(match.laneResult)) {
    const won = isLaneWin(match.laneResult);
    const lost = isLaneLoss(match.laneResult);
    const stomp = match.laneResult === 'STOMP_WON' || match.laneResult === 'STOMP_LOST';
    tags.push({
      key: 'lane-result',
      label: t(LANE_RESULT_KEY[match.laneResult]),
      className: won
        ? stomp
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-bold'
          : 'bg-teal-500/20 text-teal-300 border-teal-500/40 font-medium'
        : lost
          ? stomp
            ? 'bg-rose-500/25 text-rose-200 border-rose-500/50 font-bold'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-medium'
          : 'bg-slate-500/20 text-slate-300 border-slate-500/40 font-medium',
      // Alta de proposito, atras so do MVP. Com o teto de 4 tags, a rota é o unico
      // eixo aqui que a linha nao mostra de outro jeito — vitoria/derrota ja aparece
      // em texto ao lado do placar, entao o badge de resultado pode ser cortado.
      priority: stomp ? 95 : won || lost ? 82 : 64,
    });
  }

  // 2b. IMPACTO INDIVIDUAL. Mede a partida inteira, e o rotulo agora diz isso — era
  // este numero que se passava por veredito de rota. Le o Glint; sem nota, sem tag.
  if (glint !== null && glint >= GLINT_HIGH_IMPACT && kda >= 4) {
    tags.push({
      key: 'impact-high',
      label: t('badgeHighImpact'),
      className: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold',
      priority: 58,
    });
  } else if (glint !== null && glint <= GLINT_LOW_IMPACT) {
    tags.push({
      key: 'impact-low',
      label: t('badgeLowImpact'),
      className: 'bg-slate-600/25 text-slate-300 border-slate-600/40 font-medium',
      priority: 22,
    });
  }

  // 3. DESTAQUES INDIVIDUAIS (Awards & Accolades)
  //
  // Os tres premios abaixo so disparam com `award` vindo da fonte. A lista da OpenDota
  // nao traz premio (exigiria os dez jogadores), entao hoje nenhum aparece — e é assim
  // que deve ser. Os atalhos por nota que havia aqui (`|| imp >= 35` para MVP, posicao
  // de suporte + `imp >= 15` para Top Sup) foram REMOVIDOS em vez de convertidos para
  // Glint: "MVP" é afirmacao sobre os dez jogadores, e a nota de um jogador so nao
  // sustenta o rotulo. Nota alta ja tem a tag propria
  // (`acc-high-glint`), que diz o que é.
  if (match.award === 'MVP') {
    tags.push({
      key: 'award-mvp',
      label: t('badgeMvp'),
      icon: <Trophy className="w-3 h-3 text-amber-400" />,
      className: 'bg-amber-500/20 text-amber-300 border-amber-500/50 font-black shadow-sm shadow-amber-950',
      priority: 100,
    });
  }

  if (match.award === 'TOP_SUPPORT') {
    tags.push({
      key: 'award-top-sup',
      label: t('badgeTopSupport'),
      icon: <Shield className="w-3 h-3 text-purple-400" />,
      className: 'bg-purple-500/20 text-purple-300 border-purple-500/50 font-bold',
      priority: 90,
    });
  }

  // `TOP_CORE` vinha da STRATZ e era simplesmente ignorado, embora `TOP_SUPPORT`
  // fosse honrado logo acima. Na amostra de calibracao apareceu em 8% das partidas.
  if (match.award === 'TOP_CORE') {
    tags.push({
      key: 'award-top-core',
      label: t('badgeTopCore'),
      icon: <Swords className="w-3 h-3 text-orange-400" />,
      className: 'bg-orange-500/20 text-orange-300 border-orange-500/50 font-bold',
      priority: 89,
    });
  }

  // Raro (3% da amostra) e coletivo, mas é o tipo de partida que se lembra.
  if (match.keptAllTowers) {
    tags.push({
      key: 'ctx-flawless',
      label: t('badgeNoTowersLost'),
      icon: <ShieldCheck className="w-2.5 h-2.5 text-teal-300" />,
      className: 'bg-teal-500/20 text-teal-200 border-teal-500/50 font-bold',
      priority: 88,
    });
  }

  if (match.deaths === 0) {
    tags.push({
      key: 'acc-immortal',
      label: t('badgeNoDeaths'),
      icon: <Crown className="w-2.5 h-2.5 text-cyan-400" />,
      className: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold',
      priority: 85,
    });
  }

  // Sem teto: o teto antigo (`imp < 35`) existia so para ceder lugar ao MVP por nota,
  // que saiu.
  if (glint !== null && glint >= GLINT_HIGHLIGHT && match.award !== 'MVP') {
    tags.push({
      key: 'acc-high-glint',
      label: t('badgeGlint', { value: formatGlint(glint) }),
      icon: <Zap className="w-2.5 h-2.5 text-amber-400" />,
      className: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40 font-bold',
      priority: 65,
    });
  }

  // 750 GPM disparava em 59% das partidas da amostra de calibracao — nao era
  // destaque, era ruido. A mediana ali é 835 e o p90 é 1498. Ver o bloco de
  // calibracao acima.
  if (match.goldPerMinute >= FARM_GPM) {
    tags.push({
      key: 'acc-heavy-farm',
      label: t('badgeFarm', { value: match.goldPerMinute }),
      icon: <Coins className="w-2.5 h-2.5 text-amber-400" />,
      className: 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-medium',
      priority: 50,
    });
  }

  if (match.deaths > 0 && kda >= 10) {
    tags.push({
      key: 'acc-kda-10',
      label: t('badgeKda', { value: kda.toFixed(1) }),
      className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-medium',
      priority: 45,
    });
  }

  // 4. MEDIDAS DE JOGO, cada uma com um eixo que nenhuma outra tag cobre.
  //    Todas guardadas por `!= null`: campo ausente = sem tag, nunca zero.

  // Presenca nas lutas. Razao sobre os abates do time, entao imune a inflacao de
  // patch — diferente de GPM/dano absolutos.
  if (match.killParticipationPct != null && match.killParticipationPct >= KILL_PARTICIPATION_PCT) {
    tags.push({
      key: 'acc-kill-participation',
      label: t('badgeKillParticipation', { value: Math.round(match.killParticipationPct) }),
      icon: <Users className="w-2.5 h-2.5 text-sky-400" />,
      className: 'bg-sky-500/20 text-sky-300 border-sky-500/40 font-bold',
      priority: 62,
    });
  }

  if (match.damageSharePct != null && match.damageSharePct >= DAMAGE_SHARE_PCT) {
    tags.push({
      key: 'acc-damage-share',
      label: t('badgeDamageShare', { value: Math.round(match.damageSharePct) }),
      icon: <Swords className="w-2.5 h-2.5 text-red-400" />,
      className: 'bg-red-500/20 text-red-300 border-red-500/40 font-bold',
      priority: 57,
    });
  }

  // CS por minuto e GPM medem coisas diferentes: ouro vem tambem de abates e de
  // bounty. Na amostra, as duas tags coincidiram em so 4 das 100 partidas.
  if (durMin !== null && match.numLastHits / durMin >= CS_PER_MIN) {
    tags.push({
      key: 'acc-cs-per-min',
      label: t('badgeCsPerMin', { value: (match.numLastHits / durMin).toFixed(1) }),
      icon: <Crosshair className="w-2.5 h-2.5 text-lime-400" />,
      className: 'bg-lime-500/20 text-lime-300 border-lime-500/40 font-medium',
      priority: 52,
    });
  }

  if (match.towerDamage != null && match.towerDamage >= TOWER_DAMAGE) {
    tags.push({
      key: 'acc-tower-damage',
      label: t('badgeTowerDamage', { value: formatGold(match.towerDamage, locale) }),
      icon: <Hammer className="w-2.5 h-2.5 text-orange-400" />,
      className: 'bg-orange-500/20 text-orange-300 border-orange-500/40 font-medium',
      priority: 48,
    });
  }

  if (match.heroHealing != null && match.heroHealing >= HERO_HEALING) {
    tags.push({
      key: 'acc-healing',
      label: t('badgeHealing', { value: formatGold(match.heroHealing, locale) }),
      icon: <HeartPulse className="w-2.5 h-2.5 text-emerald-400" />,
      className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-medium',
      priority: 47,
    });
  }

  // `numDenies` ja vinha no historico e nao era usado por nenhuma tag.
  if (match.numDenies >= DENIES) {
    tags.push({
      key: 'acc-denies',
      label: t('badgeDenies', { value: match.numDenies }),
      icon: <Ban className="w-2.5 h-2.5 text-violet-400" />,
      className: 'bg-violet-500/20 text-violet-300 border-violet-500/40 font-medium',
      priority: 44,
    });
  }

  if (match.level != null && match.level >= MAX_LEVEL) {
    tags.push({
      key: 'acc-max-level',
      label: t('badgeMaxLevel'),
      icon: <ChevronsUp className="w-2.5 h-2.5 text-indigo-400" />,
      className: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 font-medium',
      priority: 33,
    });
  }

  if (durMin !== null && durMin >= MARATHON_MIN) {
    tags.push({
      key: 'ctx-marathon',
      label: t('badgeMarathon'),
      icon: <Hourglass className="w-2.5 h-2.5 text-slate-300" />,
      className: 'bg-slate-500/20 text-slate-300 border-slate-500/40 font-medium',
      priority: 28,
    });
  }

  // Fato, nao repreensao: ouro que terminou a partida em maos em vez de virar item.
  if (match.unspentGold != null && match.unspentGold >= UNSPENT_GOLD) {
    tags.push({
      key: 'acc-unspent-gold',
      label: t('badgeUnspentGold', { value: formatGold(match.unspentGold, locale) }),
      icon: <PiggyBank className="w-2.5 h-2.5 text-yellow-500" />,
      className: 'bg-yellow-600/15 text-yellow-200/90 border-yellow-600/40 font-medium',
      priority: 18,
    });
  }

  return tags.sort((a, b) => b.priority - a.priority);
}

/**
 * Quais tags o Início mostra nas partidas recentes (`home/RecentMatchesCard`). A linha de lá
 * já traz resultado, K/D/A, GPM, Glint, itens e duração, então fica de fora o que repetiria
 * uma coluna, e o que não é destaque:
 * - resultado padrão (`dyn-win`, `dyn-loss`) e as dinâmicas largas (`dyn-comeback` também
 *   dispara com 7 mortes numa vitória; `dyn-contested` e `dyn-fast-loss` dizem só a duração
 *   do jogo perdido) — uma delas sai em TODA partida, e a linha já diz vitória/derrota;
 * - nota (`acc-high-glint`, `impact-high`, `impact-low`) — o `GlintBadge` está na mesma linha,
 *   e o limiar de `impact-low` dispara em ~41% das partidas;
 * - `acc-heavy-farm` (coluna de GPM), `ctx-marathon` (duração ao lado) e `acc-unspent-gold`
 *   (fato, não destaque).
 * Sem nenhuma, a linha fica sem chip — resultado válido.
 */
export const HOME_TAG: Record<MatchTagKey, boolean> = {
  'dyn-stomp': true,
  'dyn-comeback': false,
  'dyn-win': false,
  'dyn-contested': false,
  'dyn-fast-loss': false,
  'dyn-loss': false,
  'lane-result': true,
  'impact-high': false,
  'impact-low': false,
  'award-mvp': true,
  'award-top-sup': true,
  'award-top-core': true,
  'ctx-flawless': true,
  'acc-immortal': true,
  'acc-high-glint': false,
  'acc-heavy-farm': false,
  'acc-kda-10': true,
  'acc-kill-participation': true,
  'acc-damage-share': true,
  'acc-cs-per-min': true,
  'acc-tower-damage': true,
  'acc-healing': true,
  'acc-denies': true,
  'acc-max-level': true,
  'ctx-marathon': false,
  'acc-unspent-gold': false,
};

/** Teto do Início: a linha é estreita, e a lista completa está em Partidas. */
export const HOME_MAX_TAGS = 2;

/** As tags do Início: filtra por `HOME_TAG` ANTES de cortar, senão o teto gastaria vaga com tag escondida. */
export function getHomeMatchTags(match: PlayerMatchSummary, t: Translate, locale: string): MatchTag[] {
  return getMatchTags(match, t, locale).filter((tag) => HOME_TAG[tag.key]).slice(0, HOME_MAX_TAGS);
}
