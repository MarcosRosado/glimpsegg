import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle, FlaskConical, Info, Lightbulb, ShoppingBag, Swords } from 'lucide-react';
import { CoachingInsight, MatchDetails, MatchPlayer } from '../../types/dota';
import { generateMatchInsights } from '../../utils/insights';
import { CATEGORY_LABEL, RULE_TEXT, SOURCE_LABEL } from '../../utils/insights/ruleText';
import { formatParams } from '../../utils/insights/formatParams';
import { RuleId } from '../../utils/insights/types';
import { getHero } from '../../constants/heroes';
import { getItem } from '../../constants/items';
import { useLanguage } from '../../context/LanguageContext';
import { effectivePosition, resolveBracket } from '../../utils/rankBracket';
import {
  ALL_BRACKETS_RULES,
  matchupView,
  buildView,
  metaCoachingInputs,
  metaTableApplies,
  type MatchupStanding,
} from '../../utils/metaTables';
import { MATCHUP_DEFICIT_MIN } from '../../utils/insights/rules/matchup';
import type { TranslationKey } from '../../i18n/translations';
import { useMetaTables } from '../../hooks/useMetaTables';
import { getCachedGamePatch } from '../../services/gameVersionService';
import { formatDuration } from '../../utils/dotaFormatters';
import { handleHeroImageError, handleItemImageError } from '../../utils/imageFallback';
import { PatchTransitionNotice } from '../ui/PatchTransitionNotice';

/**
 * Cor e rótulo de cada marcação do quadro de confrontos. Vermelho e verde só onde o
 * intervalo de Wilson exclui o winrate do herói (`matchupView`); o resto fica neutro.
 */
const MATCHUP_STANDING_STYLE: Record<MatchupStanding, { label: TranslationKey; text: string; chip: string }> = {
  HARD: { label: 'coachMatchupHard', text: 'text-rose-300', chip: 'text-rose-300 border-rose-500/40 bg-rose-950/40' },
  BELOW: { label: 'coachMatchupBelow', text: 'text-rose-300/80', chip: 'text-rose-300/80 border-rose-500/20 bg-transparent' },
  EVEN: { label: 'coachMatchupEven', text: 'text-slate-300', chip: 'text-slate-400 border-slate-700 bg-transparent' },
  ABOVE: { label: 'coachMatchupAbove', text: 'text-emerald-300', chip: 'text-emerald-300 border-emerald-500/30 bg-transparent' },
  LOW_SAMPLE: { label: 'coachMatchupLowSample', text: 'text-slate-500', chip: 'text-slate-500 border-slate-800 bg-transparent' },
};

interface CoachingInsightsTabProps {
  player: MatchPlayer;
  match: MatchDetails;
}

/** Chip de procedencia: diz de onde veio o numero, e com que amostra. */
const SourceChip: React.FC<{ insight: CoachingInsight }> = ({ insight }) => {
  const { t } = useLanguage();
  const isEstimate = insight.source === 'ROLE_BASELINE';
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border ${
        isEstimate
          ? 'text-slate-400 border-slate-700 bg-slate-900/60'
          : 'text-cyan-300/90 border-cyan-500/30 bg-cyan-950/40'
      }`}
      title={t(SOURCE_LABEL[insight.source])}
    >
      {t(SOURCE_LABEL[insight.source])}
      {insight.sampleSize ? ` · ${t('coachSampleSize', { n: insight.sampleSize })}` : ''}
    </span>
  );
};

const RefIcons: React.FC<{ insight: CoachingInsight }> = ({ insight }) => {
  if (!insight.heroRefs?.length && !insight.itemRefs?.length) return null;
  return (
    <div className="flex items-center gap-1.5">
      {insight.itemRefs?.map((id) => {
        const item = getItem(id);
        return (
          <img
            key={`i-${id}`}
            src={item.imageUrl}
            alt={item.displayName}
            title={item.displayName}
            onError={handleItemImageError}
            className="w-8 h-6 rounded border border-slate-700 object-cover"
          />
        );
      })}
      {insight.heroRefs?.map((id) => {
        const hero = getHero(id);
        return (
          <img
            key={`h-${id}`}
            src={hero.iconUrl}
            alt={hero.displayName}
            title={hero.displayName}
            onError={handleHeroImageError}
            className="w-6 h-6 rounded-full border border-slate-700 object-cover"
          />
        );
      })}
    </div>
  );
};

const InsightCard: React.FC<{
  insight: CoachingInsight;
  kind: 'STRENGTH' | 'IMPROVEMENT';
  /** Frase de ranque ja traduzida, para o marcador {bracket} dos textos de build. */
  bracketLabel: string;
  /** Conselho que sai da tabela de compras, no app "em teste" por decisão do dono. */
  testing?: boolean;
}> = ({ insight, kind, bracketLabel, testing }) => {
  const { t, language } = useLanguage();
  const text = RULE_TEXT[insight.ruleId as RuleId];
  if (!text) return null;

  // Params CRUS -> formatados no locale certo, so aqui na borda de render.
  // `bracket` entra aqui e nao no motor de proposito: é texto traduzido, e o motor
  // emite so valores crus para poder ser testado sem locale.
  const params = { ...formatParams(insight.params, language), bracket: bracketLabel };
  const isStrength = kind === 'STRENGTH';

  const accent = isStrength
    ? { border: 'border-emerald-500/25', bg: 'bg-emerald-950/20', title: 'text-emerald-300', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
    : { border: 'border-amber-500/25', bg: 'bg-amber-950/20', title: 'text-amber-300', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };

  return (
    <div className={`glass-card rounded-xl p-4 border flex flex-col ${accent.border} ${accent.bg}`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-300 border border-slate-700">
              {t(CATEGORY_LABEL[insight.category])}
            </span>
            {insight.timestampSec !== undefined && insight.timestampSec > 0 && (
              <span className="text-[10px] font-mono text-slate-400">
                {formatDuration(insight.timestampSec)}
              </span>
            )}
            {testing && (
              <span
                className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 cursor-help"
                title={t('coachBuildTestingChipHint')}
              >
                {t('coachBuildTestingChip')}
              </span>
            )}
            {insight.impact === 'HIGH' && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${accent.badge}`}>
                {insight.score}
              </span>
            )}
          </div>
          <h5 className={`text-sm font-bold ${accent.title}`}>{t(text.title, params)}</h5>
        </div>
        <RefIcons insight={insight} />
      </div>

      <p className="text-xs text-slate-300 leading-relaxed mb-3">{t(text.body, params)}</p>

      {/* mt-auto: na grade, cartões da mesma linha têm a mesma altura e o rodapé fica alinhado. */}
      <div className="flex items-center justify-between gap-2 mt-auto pt-2 border-t border-slate-800/80 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {text.stat && (
            <span className="text-[11px] font-mono font-bold text-slate-200">
              {t(text.stat, params)}
            </span>
          )}
          {text.bench && (
            <span className="text-[11px] font-mono text-slate-400">
              {t('coachBenchmarkLabel')}: {t(text.bench, params)}
            </span>
          )}
        </div>
        <SourceChip insight={insight} />
      </div>
    </div>
  );
};

export const CoachingInsightsTab: React.FC<CoachingInsightsTabProps> = ({
  player,
  match,
}) => {
  const { t, language } = useLanguage();
  const hero = getHero(player.heroId);
  const playerBracketLabel = resolveBracket(match, player).isPlayerSpecific
    ? t('coachBracketYours')
    : t('coachBracketGeneric');
  // Regra que sai da tabela de itens (todas as faixas juntas) diz "média geral" mesmo com
  // ranque. Só o confronto do draft é por faixa (`utils/metaTables.ts`).
  const bracketLabelOf = (ruleId: string) =>
    ALL_BRACKETS_RULES.has(ruleId as RuleId) ? t('coachBracketGeneric') : playerBracketLabel;
  // As mesmas regras são as que saem da tabela de compras: levam o selo "em teste".
  const isBuildRule = (ruleId: string) => ALL_BRACKETS_RULES.has(ruleId as RuleId);

  /**
   * Os confrontos voltaram na Fase 5 (2026-11-30), da tabela própria que o app embarca
   * (`src/data/matchups.json`, gerada por `scripts/collect-matchups.cjs`). A build segue
   * ESCONDIDA: a tabela de compras não passou no aceite (`useMetaTables` devolve `items:
   * null`), então `build` sai `null` e as regras de build não disparam. Enquanto a tabela
   * carrega, ou quando não vale para a partida (outro patch), a regra de confronto também não
   * dispara — sem faixa de carregamento e sem número estimado.
   *
   * `utils/buildAdvisor.ts`, `itemRowsFor` e os testes seguem no repositório: a build volta a
   * ser ligada pelo hook quando a tabela de compras passar no aceite da Fase 5.
   */
  const tables = useMetaTables();
  const currentPatch = getCachedGamePatch();
  const { threat, build } = useMemo(
    () => metaCoachingInputs(tables, match, player, currentPatch),
    [tables, match, player, currentPatch],
  );

  // Antes o motor rodava solto no corpo do render, a cada re-render.
  const insights = useMemo(
    () => generateMatchInsights(player, match, { threat, build }),
    [player, match, threat, build],
  );

  const matchupsApply = metaTableApplies(tables?.matchups, match.startDateTime, currentPatch);
  const view = useMemo(
    () => matchupView(tables?.matchups, match, player, currentPatch, MATCHUP_DEFICIT_MIN),
    [tables, match, player, currentPatch],
  );
  const typicalBuild = useMemo(
    () => buildView(tables?.items, match, player, currentPatch),
    [tables, match, player, currentPatch],
  );
  const numberFormat = new Intl.NumberFormat(language);
  const pctFormat = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dateFormat = new Intl.DateTimeFormat(language, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const tableDate = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : dateFormat.format(d);
  };

  return (
    <div className="space-y-6">
      {/* Cabecalho */}
      <div className="glass-card rounded-2xl p-5 border border-slate-800/80 bg-[#0c121e]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
            <Lightbulb className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h3 className="text-base font-black text-white tracking-wide">{t('coachingTitle')}</h3>
            <p className="text-xs text-slate-400">
              {t('coachingSubtitle')} • {hero.displayName} (
              {player.role.replace('POSITION_', 'Pos ')})
            </p>
          </div>
        </div>
      </div>

      {/* Temporario: some sozinho fora da janela de PATCH_TRANSITION. */}
      <PatchTransitionNotice variant="banner" />

      {/* O aviso de partida nao parseada que morava aqui saiu na 2.0: sem analise a partida
          abre no "modo placar", que nao tem a aba Coaching. */}

      {/* Matchups e build típica no TOPO da aba (pedidos do dono, 2026-11-30: a build é "mais
          relevante que as sugestões", e os matchups vêm antes dela). Lado a lado quando há
          largura (xl) e os dois existem; um só, ou tela estreita, ocupa a linha inteira. */}
      {(view || typicalBuild) && (
        <div className={`grid grid-cols-1 gap-4 items-start ${view && typicalBuild ? 'xl:grid-cols-2' : ''}`}>
          {/* Os cinco inimigos, sempre que a tabela vale: o cartão de "matchup ruim" só aparece
              para ~1 em 10 jogadores, e confronto que não é alerta também é informação. A
              procedência vai no rodapé do quadro. */}
          {view && tables?.matchups && (
            <section className="glass-card rounded-xl p-4 border border-slate-800 bg-slate-900/40 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <Swords className="w-4 h-4 text-slate-300" aria-hidden />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    {t('coachMatchupsTitle')}
                  </h4>
                </div>
                <p className="text-[11px] text-slate-400">
                  {t('coachMatchupsHero', {
                    hero: hero.displayName,
                    winRate: pctFormat.format(view.heroWinRate * 100),
                    bracket: view.isPlayerSpecific ? t('coachBracketYours') : t('coachBracketGeneric'),
                  })}
                </p>
              </div>
              <ul className="divide-y divide-slate-800/80">
                {view.rows.map((r) => {
                  const enemy = getHero(r.heroId);
                  const style = MATCHUP_STANDING_STYLE[r.standing];
                  const deltaPts = r.delta * 100;
                  return (
                    <li key={r.heroId} className="flex items-center gap-3 py-2">
                      <img
                        src={enemy.iconUrl}
                        alt=""
                        onError={handleHeroImageError}
                        className="w-7 h-7 rounded-full border border-slate-700 object-cover shrink-0"
                      />
                      <span className="text-xs text-slate-200 font-semibold min-w-0 truncate flex-1">
                        {enemy.displayName}
                      </span>
                      <span className={`text-xs font-mono tabular-nums ${style.text}`}>
                        {pctFormat.format(r.winRate * 100)}%
                      </span>
                      <span className={`text-[11px] font-mono tabular-nums w-16 text-right ${style.text}`}>
                        {t('coachMatchupsDelta', {
                          delta: `${deltaPts > 0 ? '+' : deltaPts < 0 ? '−' : ''}${pctFormat.format(Math.abs(deltaPts))}`,
                        })}
                      </span>
                      <span className="text-[10px] text-slate-500 tabular-nums w-20 text-right hidden sm:inline xl:hidden 2xl:inline">
                        {t('coachMatchupsGames', { n: numberFormat.format(r.matchCount) })}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border w-24 text-center shrink-0 cursor-help ${style.chip}`}
                        title={t('coachMatchupStandingHint')}
                      >
                        {t(style.label)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                {t('coachMetaSourceMatchups', {
                  matches: numberFormat.format(tables.matchups.matchesAll),
                  patch: tables.matchups.patch,
                  date: tableDate(tables.matchups.generatedAt),
                })}
              </p>
            </section>
          )}
          {/* A build típica, sempre que a tabela tem a célula. Os cartões de build só aparecem quando
              há desvio (~1 em 5 jogadores); o que o herói costuma comprar é informação em toda
              partida. Só frequência e minuto — o julgamento fica nos cartões. */}
          {typicalBuild && (
            <section className="glass-card rounded-xl p-4 border border-slate-800 bg-slate-900/40 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-slate-300" aria-hidden />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    {t('coachBuildViewTitle', {
                      hero: hero.displayName,
                      pos: (effectivePosition(player) ?? '').replace('POSITION_', ''),
                    })}
                  </h4>
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 cursor-help"
                    title={t('coachBuildTestingChipHint')}
                  >
                    {t('coachBuildTestingChip')}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 cursor-help" title={t('coachBuildViewHint')}>
                  {t('coachBuildViewSubtitle', { players: numberFormat.format(typicalBuild.players) })}
                </p>
              </div>
              <ul className="divide-y divide-slate-800/80">
                {typicalBuild.items.map((it) => {
                  const item = getItem(it.itemId);
                  return (
                    <li key={it.itemId} className="flex items-center gap-3 py-2">
                      <img
                        src={item.imageUrl}
                        alt=""
                        onError={handleItemImageError}
                        className="w-9 h-7 rounded border border-slate-700 object-cover shrink-0"
                      />
                      <span className="text-xs text-slate-200 font-semibold min-w-0 truncate flex-1">
                        {item.displayName}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums w-24 text-right hidden sm:inline xl:hidden 2xl:inline">
                        {t('coachBuildViewShare', { pct: Math.round(Math.min(1, it.share) * 100) })}
                      </span>
                      <span className="text-[11px] font-mono text-slate-300 tabular-nums w-24 text-right shrink-0">
                        {t('coachBuildViewMedian', { min: it.medianMin })}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums w-28 text-right shrink-0 ${
                          it.playerMin === null ? 'text-slate-500' : 'text-cyan-300'
                        }`}
                      >
                        {it.playerMin === null
                          ? t('coachBuildViewNotBought')
                          : t('coachBuildViewYou', { min: it.playerMin })}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {/* Build EM TESTE, dito no próprio quadro: a tabela de compras não passou no aceite da
                  Fase 5 (até 1 em cada 3 conselhos muda de uma amostra para outra) e está no app por
                  decisão do dono. O rodapé diz de onde vem, o tamanho da amostra e a data. */}
              {tables?.items && (
                <p className="flex items-start gap-2 text-[11px] text-amber-200/90 leading-relaxed border-t border-slate-800/80 pt-2">
                  <FlaskConical className="w-3.5 h-3.5 text-amber-300 mt-0.5 shrink-0" aria-hidden />
                  <span>
                    {t('coachBuildTestingBody', {
                      matches: numberFormat.format(tables.items.matches),
                      patch: tables.items.patch,
                      date: tableDate(tables.items.generatedAt),
                    })}
                  </span>
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {/* Tabela de outro patch: dito na tela, em vez de o quadro sumir sem motivo. */}
      {tables?.matchups && !matchupsApply && (
        <div className="glass-card rounded-xl p-4 border border-slate-800 bg-slate-900/40 flex items-start gap-3">
          <Info className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" aria-hidden />
          <div>
            <h4 className="text-xs font-bold text-slate-200 mb-1">{t('coachMetaSourceTitle')}</h4>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {t('coachMetaOtherPatch', { patch: tables.matchups.patch })}
            </p>
          </div>
        </div>
      )}


      {/* Forças e melhorias em blocos de largura inteira, cada um com os cartões em grade de 2.
          Lado a lado, as colunas tinham alturas sem relação (1 força contra 4 melhorias deixava
          meia tela vazia, medido em 2026-11-20). */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 px-1">
          <CheckCircle className="w-4 h-4 text-emerald-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            {t('strengthsTitle')}
          </h4>
        </div>
        {insights.strengths.length === 0 ? (
          <div className="glass-card rounded-xl p-4 border border-slate-800 bg-slate-900/40">
            <p className="text-xs text-slate-400">{t('coachNoStrengths')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {insights.strengths.map((insight) => (
              <InsightCard key={insight.ruleId} insight={insight} kind="STRENGTH" bracketLabel={bracketLabelOf(insight.ruleId)} testing={isBuildRule(insight.ruleId)} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2 px-1">
          <AlertTriangle className="w-4 h-4 text-amber-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400">
            {t('weaknessesTitle')}
          </h4>
        </div>
        {insights.improvements.length === 0 ? (
          <div className="glass-card rounded-xl p-4 border border-emerald-500/20 bg-emerald-950/20">
            <p className="text-xs text-emerald-300">{t('noMajorWeaknesses')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {insights.improvements.map((insight) => (
              <InsightCard key={insight.ruleId} insight={insight} kind="IMPROVEMENT" bracketLabel={bracketLabelOf(insight.ruleId)} testing={isBuildRule(insight.ruleId)} />
            ))}
          </div>
        )}
      </section>

    </div>
  );
};
