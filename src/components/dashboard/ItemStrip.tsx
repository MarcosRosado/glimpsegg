import React from 'react';
import { getItem } from '../../constants/items';
import { handleItemImageError } from '../../utils/imageFallback';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../utils/cn';

/**
 * Os seis slots do inventário e o neutro, numa linha só — a faixa da lista de partidas do
 * Início e do cartão de resumo da partida. Largura fixa (seis slots sempre, vazio tracejado):
 * com largura variável as colunas da esquerda dançavam linha a linha.
 *
 * O neutro é o item com que o jogador **terminou** a partida (`item_neutral`), redondo como no
 * HUD. A lista de partidas da OpenDota não traz o encantamento (`item_neutral2` só vem no
 * detalhe da partida; a rota da lista ignora o campo), então aqui ele não aparece — o par
 * completo está no placar.
 */
export const ItemStrip: React.FC<{
  items: number[];
  neutralItem?: number;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ items, neutralItem, size = 'md', className }) => {
  const { t } = useLanguage();
  const slots = Array.from({ length: 6 }, (_, i) => items[i] ?? 0);
  const box = size === 'sm' ? 'w-[22px] h-4' : 'w-6 h-[18px]';
  const round = size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]';
  const neutral = neutralItem ? getItem(neutralItem) : null;

  return (
    <span className={cn('flex items-center gap-0.5 shrink-0', className)}>
      {slots.map((id, i) => {
        if (!id) return <span key={i} className={cn(box, 'rounded-sm border border-dashed border-slate-800')} aria-hidden />;
        const item = getItem(id);
        return (
          <img
            key={`${id}-${i}`}
            src={item.imageUrl}
            alt={item.displayName}
            title={item.displayName}
            className={cn(box, 'rounded-sm object-cover border border-slate-800')}
            onError={handleItemImageError}
          />
        );
      })}
      {neutral ? (
        <img
          src={neutral.imageUrl}
          alt={`${t('neutralItemAlt')}: ${neutral.displayName}`}
          title={`${t('neutralItemAlt')}: ${neutral.displayName}`}
          className={cn(round, 'ml-1 rounded-full object-cover border border-amber-500/60 bg-slate-950')}
          onError={handleItemImageError}
        />
      ) : (
        <span className={cn(round, 'ml-1 rounded-full border border-dashed border-slate-800')} aria-hidden />
      )}
    </span>
  );
};
