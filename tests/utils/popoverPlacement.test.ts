import { describe, it, expect } from 'vitest';
import { placePopover, ANCHOR_GAP, VIEWPORT_MARGIN } from '../../src/utils/popoverPlacement';

const viewport = { width: 1000, height: 800 };
const bubble = { width: 200, height: 100 };
const anchor = (top: number, left: number, width = 20, height = 20) => ({ top, bottom: top + height, left, width });

describe('placePopover', () => {
  it('abaixo e centralizado quando cabe', () => {
    expect(placePopover(anchor(100, 400), bubble, viewport)).toEqual({ top: 120 + ANCHOR_GAP, left: 410 - 100 });
  });

  it('acima quando não cabe embaixo e cabe em cima', () => {
    const p = placePopover(anchor(700, 400), bubble, viewport);
    expect(p.top).toBe(700 - bubble.height - ANCHOR_GAP);
  });

  it('âncora abaixo da dobra: preso na viewport, nunca vaza por baixo', () => {
    // Nem embaixo nem em cima cabe (bolha maior que o espaço dos dois lados).
    const tall = { width: 200, height: 780 };
    const p = placePopover(anchor(900, 400), tall, viewport);
    expect(p.top + tall.height).toBeLessThanOrEqual(viewport.height);
    expect(p.top).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
  });

  it('âncora na borda direita: puxado para dentro (o ponto mais recente da linha de Glint)', () => {
    const p = placePopover(anchor(100, 990, 6), bubble, viewport);
    expect(p.left).toBe(viewport.width - bubble.width - VIEWPORT_MARGIN);
  });

  it('âncora na borda esquerda: nunca à esquerda da margem', () => {
    expect(placePopover(anchor(100, 0, 6), bubble, viewport).left).toBe(VIEWPORT_MARGIN);
  });

  it('bolha mais larga que a viewport: encosta na margem esquerda', () => {
    expect(placePopover(anchor(100, 400), { width: 1200, height: 100 }, viewport).left).toBe(VIEWPORT_MARGIN);
  });
});
