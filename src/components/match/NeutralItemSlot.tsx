import React from 'react';
import type { MatchPlayer } from '../../types/dota';
import { getItem } from '../../constants/items';
import { handleItemImageError } from '../../utils/imageFallback';
import { formatDuration } from '../../utils/dotaFormatters';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../utils/cn';
import { Tooltip } from '../ui/Tooltip';

/**
 * O neutro de um jogador no detalhe da partida: o item redondo com o encantamento no canto, como
 * no HUD, e um cartão com os dois nomes e as trocas da partida (`neutral_item_history`).
 *
 * É o par do FIM da partida (`item_neutral` + `item_neutral2`); o teste do mapper confere, nas
 * duas fixtures reais, que o último item e o último encantamento do histórico são esses. A lista
 * de partidas não traz o encantamento, então lá o neutro aparece sozinho (`dashboard/ItemStrip`).
 * Sem neutro, nada.
 */
export const NeutralItemSlot: React.FC<{ player: MatchPlayer; size?: 'sm' | 'md'; className?: string }> = ({
  player,
  size = 'sm',
  className,
}) => {
  const { t } = useLanguage();
  if (!player.neutralItem) return null;
  const item = getItem(player.neutralItem);
  const enhancement = player.neutralEnhancement ? getItem(player.neutralEnhancement) : null;
  const md = size === 'md';

  return (
    <Tooltip
      content={<NeutralCard player={player} />}
      className={cn('relative shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60', className)}
    >
      <div className={cn('rounded-full overflow-hidden bg-slate-950', md ? 'w-9 h-6 border-2 border-teal-500/60 shadow-md' : 'w-5 h-4.5 border border-amber-500/60')}>
        <img src={item.imageUrl} alt={t('neutralItemAlt')} className="w-full h-full object-cover" onError={handleItemImageError} />
      </div>
      {enhancement && (
        <img
          src={enhancement.imageUrl}
          alt={t('neutralEnhancement')}
          className={cn(
            'absolute rounded-full border border-slate-950 bg-slate-900 object-cover',
            md ? '-right-1.5 -bottom-1.5 w-4 h-4' : '-right-1.5 -bottom-1 w-3 h-3',
          )}
          onError={handleItemImageError}
        />
      )}
    </Tooltip>
  );
};

/**
 * Linha do histórico só com encantamento mostra só o encantamento: o item não é deduzido da
 * linha anterior (ver `NeutralPick`).
 */
const NeutralCard: React.FC<{ player: MatchPlayer }> = ({ player }) => {
  const { t } = useLanguage();
  const item = getItem(player.neutralItem ?? 0);
  const enhancement = player.neutralEnhancement ? getItem(player.neutralEnhancement) : null;
  const history = player.neutralHistory ?? [];
  return (
    <div className="space-y-1.5 text-xs w-56 max-w-full">
      <div className="flex items-center gap-2">
        <img src={item.imageUrl} alt="" className="w-5 h-5 rounded-full object-cover border border-amber-500/60" onError={handleItemImageError} />
        <span className="font-bold text-slate-100 flex-1 min-w-0 truncate">{item.displayName}</span>
        <span className="text-[10px] text-slate-500">{t('neutralItemAlt')}</span>
      </div>
      {enhancement && (
        <div className="flex items-center gap-2">
          <img src={enhancement.imageUrl} alt="" className="w-5 h-5 rounded-full object-cover border border-slate-700" onError={handleItemImageError} />
          <span className="text-slate-200 flex-1 min-w-0 truncate">{enhancement.displayName}</span>
          <span className="text-[10px] text-slate-500">{t('neutralEnhancement')}</span>
        </div>
      )}
      {history.length > 1 && (
        <div className="border-t border-slate-800 pt-1.5">
          <div className="text-[9px] uppercase tracking-wider text-slate-500 mb-1">{t('neutralHistory')}</div>
          <ul className="space-y-0.5 font-mono text-[11px] text-slate-300">
            {history.map((h, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-slate-500 tabular-nums w-10 shrink-0">{formatDuration(h.time)}</span>
                <span className="min-w-0 truncate">
                  {[h.itemId !== null ? getItem(h.itemId).displayName : null, h.enhancementId !== null ? getItem(h.enhancementId).displayName : null]
                    .filter(Boolean)
                    .join(' + ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
