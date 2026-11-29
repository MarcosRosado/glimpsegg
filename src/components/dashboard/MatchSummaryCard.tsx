import React from 'react';
import type { PlayerMatchSummary } from '../../types/dota';
import { getHero } from '../../constants/heroes';
import { handleHeroImageError } from '../../utils/imageFallback';
import { formatDuration, timeAgoText } from '../../utils/dotaFormatters';
import { formatGlint, getGlintColor } from '../../utils/glint';
import { useLanguage } from '../../context/LanguageContext';
import { useGlintHint } from '../ui/GlintBadge';
import { ItemStrip } from './ItemStrip';

/**
 * O resumo de uma partida dentro do `HoverCard` (a variante "B" escolhida pelo dono em
 * 2026-11-29): herói, resultado, duração e quando; K/D/A, GPM e Glint; itens com o neutro.
 *
 * Só com o que a LISTA de partidas traz — o cartão monta no hover, e buscar a partida a cada
 * ponto da linha de Glint gastaria cota da OpenDota. Por isso não há posição, veredito de lane,
 * prêmio nem net worth aqui (a lista não tem; ver `services/openDotaProfile.ts`).
 *
 * O cartão não recebe o mouse, então a procedência do Glint vai ESCRITA no rodapé (o texto
 * inteiro de `useGlintHint`), e só quando a partida tem nota. Sem nota, a coluna some — nunca "0".
 */
export const MatchSummaryCard: React.FC<{
  match: PlayerMatchSummary;
  /** Linha extra embaixo dos números (o gráfico da Conta põe a média móvel ou o winrate acumulado). */
  extra?: React.ReactNode;
}> = ({ match, extra }) => {
  const { t, language } = useLanguage();
  const glintHint = useGlintHint();
  const hero = getHero(match.heroId);
  const glint = typeof match.glint === 'number' && Number.isFinite(match.glint) ? match.glint : null;

  return (
    <div className="space-y-2 w-64 max-w-full">
      <div className="flex items-center gap-2.5">
        <img src={hero.avatarUrl} alt="" className="w-16 aspect-[16/9] rounded object-cover shrink-0" onError={handleHeroImageError} />
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-100 truncate">{hero.displayName}</div>
          <div className="text-[11px]">
            <span className={match.isVictory ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
              {match.isVictory ? t('win') : t('loss')}
            </span>
            <span className="text-slate-500 font-mono">
              {' · '}
              {formatDuration(match.durationSeconds)}
              {' · '}
              {timeAgoText(match.startDateTime, t)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-4 border-t border-slate-800 pt-2">
        <Stat label={t('popKda')} value={`${match.kills}/${match.deaths}/${match.assists}`} />
        <Stat label="GPM" value={match.goldPerMinute.toLocaleString(language)} className="text-yellow-300" />
        {glint !== null && <Stat label={t('glint')} value={formatGlint(glint)} className={getGlintColor(glint)} />}
      </div>
      {extra}

      <div className="border-t border-slate-800 pt-2">
        <ItemStrip items={match.items} neutralItem={match.neutralItem} />
      </div>

      {match.isParsed === false && (
        <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-300">
          {t('parsePendingTitle')}
        </span>
      )}
      {glint !== null && <p className="text-[10px] leading-snug text-slate-500">{glintHint}</p>}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string; className?: string }> = ({ label, value, className }) => (
  <div>
    <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
    <div className={`font-mono text-sm font-bold tabular-nums ${className ?? 'text-slate-100'}`}>{value}</div>
  </div>
);
