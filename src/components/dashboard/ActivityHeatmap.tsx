import React, { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import { ActivityDay, PlayerMatchSummary } from '../../types/dota';
import { useLanguage } from '../../context/LanguageContext';
import { getHero } from '../../constants/heroes';
import { handleHeroImageError } from '../../utils/imageFallback';
import { activityDayKey } from '../../services/openDotaProfile';
import { formatGlint } from '../../utils/glint';
import { HoverCard, useHoverTarget } from '../ui/HoverCard';
import { useGlintHint } from '../ui/GlintBadge';

interface ActivityHeatmapProps {
  activityDays?: ActivityDay[];
  /**
   * As partidas de onde os dias saíram (as recentes do perfil): o cartão do dia mostra os
   * heróis jogados nele. Sem elas, o cartão fica só com a contagem.
   */
  matches?: PlayerMatchSummary[];
}

/** Heróis no cartão do dia antes de virar "+N": dia de maratona não pode cobrir a tela. */
const DAY_HERO_CAP = 8;

export const ActivityHeatmap: React.FC<ActivityHeatmapProps> = ({ activityDays = [], matches = [] }) => {
  const { t, language } = useLanguage();
  const glintHint = useGlintHint();
  const hover = useHoverTarget<number>();
  // Mesma chave UTC que montou os dias (`activityDayKey`), da mais velha à mais nova no dia.
  const byDay = useMemo(() => {
    const map = new Map<string, PlayerMatchSummary[]>();
    for (const m of matches) {
      const key = activityDayKey(m.startDateTime);
      const list = map.get(key);
      if (list) list.unshift(m);
      else map.set(key, [m]);
    }
    return map;
  }, [matches]);

  const totalMatches30d = activityDays.reduce((sum, d) => sum + d.count, 0);
  const totalWins30d = activityDays.reduce((sum, d) => sum + d.wins, 0);
  const winrate30d = totalMatches30d > 0 ? Math.round((totalWins30d / totalMatches30d) * 100) : 0;
  const maxInDay = Math.max(1, ...activityDays.map((d) => d.count));

  // A chave é UTC; formatada em UTC também, senão o rótulo anda um dia para trás no Brasil.
  const formatDay = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString(language, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

  const renderDay = (day: ActivityDay) => {
    if (day.count === 0) {
      return (
        <div className="space-y-0.5">
          <div className="font-bold text-slate-100">{formatDay(day.date)}</div>
          <div className="text-slate-400">{t('noActivity')}</div>
        </div>
      );
    }
    const played = byDay.get(day.date) ?? [];
    const rated = played.filter((m) => typeof m.glint === 'number' && Number.isFinite(m.glint));
    const avgGlint = rated.length > 0 ? rated.reduce((s, m) => s + (m.glint as number), 0) / rated.length : null;
    return (
      <div className="space-y-2 w-60 max-w-full">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-bold text-slate-100">{formatDay(day.date)}</span>
          <span className="font-mono text-[11px] text-slate-400">
            {day.count} {t('matches')}
          </span>
        </div>
        <div className="font-mono text-[11px]">
          <span className="text-emerald-400 font-bold">{day.wins}{t('wins')}</span>
          <span className="text-slate-600"> - </span>
          <span className="text-rose-400 font-bold">{day.losses}{t('losses')}</span>
          <span className="text-slate-400"> ({Math.round((day.wins / day.count) * 100)}%)</span>
        </div>
        {played.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 border-t border-slate-800 pt-2">
            {played.slice(0, DAY_HERO_CAP).map((m) => {
              const hero = getHero(m.heroId);
              return (
                <span
                  key={m.matchId}
                  className={`rounded-md p-0.5 border ${m.isVictory ? 'border-emerald-500/50 bg-emerald-950/30' : 'border-rose-500/50 bg-rose-950/30'}`}
                >
                  <img src={hero.avatarUrl} alt={hero.displayName} className="w-10 aspect-[16/9] rounded object-cover" onError={handleHeroImageError} />
                </span>
              );
            })}
            {played.length > DAY_HERO_CAP && <span className="text-[11px] font-mono text-slate-400">+{played.length - DAY_HERO_CAP}</span>}
          </div>
        )}
        {avgGlint !== null && (
          <>
            <div className="text-[11px] text-slate-300">{t('popDayGlint', { glint: formatGlint(avgGlint), count: rated.length })}</div>
            <p className="text-[10px] leading-snug text-slate-500">{glintHint}</p>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="glass-card rounded-2xl p-5 border border-slate-800 shadow-xl bg-[#111723]">
      {/* Sempre empilhado: desde 2026-11-19 o card mora só na coluna lateral do Início
          (~370px a 1440px de janela), e título e números lado a lado não cabem. */}
      <div className="flex flex-col gap-2 mb-4">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-amber-400" />
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              {t('dailyActivityTitle')}
            </h3>
            <p className="text-[10px] text-slate-400">{t('activitySubtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono">
          <span className="text-slate-300 font-bold">
            {totalMatches30d} {t('matches')} (30d)
          </span>
          <span>•</span>
          <span className={winrate30d >= 50 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
            {winrate30d}% {t('winRate')}
          </span>
        </div>
      </div>

      {/* 30-Day Activity Bar Chart.
          `gap-1` e nao `gap-1.5`: com 30 colunas, o espacamento come mais largura que as
          proprias barras quando o card esta na lateral. Medido no pior caso (breakpoint
          `lg`, card de ~386px): 29 espacos de 6px deixavam barras de 5,7px; com 4px, elas
          sobem para 7,7px. No `xl` a lateral da ~579px e as barras ficam em ~14px. */}
      <div className="grid grid-cols-15 sm:grid-cols-30 gap-1 items-end h-24 pt-2 border-b border-slate-800/80 pb-2">
        {activityDays.map((day, idx) => {
          const heightPercent = day.count > 0 ? Math.max(15, Math.round((day.count / maxInDay) * 100)) : 6;
          const winPercent = day.count > 0 ? Math.round((day.wins / day.count) * 100) : 0;

          return (
            <div
              key={day.date || idx}
              {...hover.bind(idx)}
              tabIndex={day.count > 0 ? 0 : -1}
              aria-label={`${formatDay(day.date)}: ${day.count} ${t('matches')}`}
              className="flex flex-col items-center justify-end h-full group relative rounded-t focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
            >
              {/* Stacked Win / Loss Column */}
              <div
                className={`w-full rounded-t transition-all ${
                  day.count === 0
                    ? 'bg-slate-800/40 group-hover:bg-slate-700/50'
                    : winPercent >= 50
                    ? 'bg-emerald-500/80 group-hover:bg-emerald-400 shadow-sm shadow-emerald-950'
                    : 'bg-rose-500/80 group-hover:bg-rose-400 shadow-sm shadow-rose-950'
                }`}
                style={{ height: `${heightPercent}%` }}
              />
            </div>
          );
        })}
      </div>
      {/* O cartão do dia: era um balão CSS dentro da coluna, que cortava na borda do card e
          só abria com o mouse. Agora é o `HoverCard` do app, com os heróis do dia. */}
      <HoverCard anchor={hover.anchor} id={hover.id} onClose={hover.close}>
        {hover.active !== null && activityDays[hover.active] && renderDay(activityDays[hover.active])}
      </HoverCard>

      {/* Timeline Footnote */}
      <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono mt-2">
        <span>{t('thirtyDaysAgo')}</span>
        <span>{t('today')}</span>
      </div>
      <div className="flex items-center gap-3 text-[10px] text-slate-500 font-mono mt-1.5">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded bg-emerald-500" /> &gt;50% {t('winRate')}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded bg-rose-500" /> &lt;50% {t('winRate')}
          </span>
      </div>
    </div>
  );
};
