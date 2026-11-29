/**
 * Onde um balão flutuante (tooltip, cartão de resumo) fica em relação à âncora, em coordenadas
 * de viewport (`position: fixed`). Pura: quem mede é o componente, aqui só se decide.
 *
 * Saiu de dentro do `ui/Tooltip.tsx` quando o cartão de resumo da partida (`ui/HoverCard.tsx`)
 * precisou da mesma regra — duas cópias divergiriam no primeiro ajuste de borda.
 */

export interface PlacementRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

export interface PlacementSize {
  width: number;
  height: number;
}

/** Folga da borda da viewport, para o balão nunca encostar. */
export const VIEWPORT_MARGIN = 8;
/** Distância entre a âncora e o balão. */
export const ANCHOR_GAP = 8;

export function placePopover(
  anchor: PlacementRect,
  bubble: PlacementSize,
  viewport: PlacementSize,
): { top: number; left: number } {
  // Abaixo por padrão; acima quando não cabe embaixo e cabe em cima.
  const below = anchor.bottom + ANCHOR_GAP;
  const above = anchor.top - bubble.height - ANCHOR_GAP;
  const fitsBelow = below + bubble.height + VIEWPORT_MARGIN <= viewport.height;
  const preferred = fitsBelow || above < VIEWPORT_MARGIN ? below : above;
  // Com a âncora perto (ou fora) da borda, nenhum dos dois lados cabe inteiro — aí o balão é
  // PRESO na viewport em vez de vazar. Sem este clamp ele saía pela borda de baixo justamente
  // no caso que o motivou: tile abaixo da dobra, alcançado por Tab.
  const maxTop = viewport.height - bubble.height - VIEWPORT_MARGIN;
  const top = Math.max(VIEWPORT_MARGIN, Math.min(preferred, Math.max(VIEWPORT_MARGIN, maxTop)));

  // Centralizado na âncora, preso dentro da viewport.
  const centered = anchor.left + anchor.width / 2 - bubble.width / 2;
  const maxLeft = viewport.width - bubble.width - VIEWPORT_MARGIN;
  const left = Math.max(VIEWPORT_MARGIN, Math.min(centered, Math.max(VIEWPORT_MARGIN, maxLeft)));

  return { top, left };
}
