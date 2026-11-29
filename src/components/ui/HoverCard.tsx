import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placePopover } from '../../utils/popoverPlacement';
import { OPEN_DELAY_MS } from './Tooltip';

/**
 * Cartão de resumo no hover: o "popup" das listas pequenas (forma recente, linha de Glint,
 * atividade, anel de heróis, companheiros), que antes só tinham o `title` nativo — uma linha
 * cinza, sem herói nem cor, que aparece depois de um segundo.
 *
 * ## Por que não é o `Tooltip`
 *
 * O `Tooltip` embrulha a âncora num `<div tabIndex=0>`. Nestas listas a âncora já é um
 * `<button>` (ou um `<g>` dentro de um SVG): o embrulho criaria uma segunda parada de Tab por
 * item e, no SVG, nem pode existir. Aqui a âncora é de quem chama — `useHoverTarget` devolve só
 * os handlers, que vão no próprio botão — e o cartão é UM por lista, ancorado no item ativo.
 * Posição e portal seguem a mesma regra do `Tooltip` (`utils/popoverPlacement.ts`).
 *
 * O cartão não recebe o mouse (`pointer-events: none`), como o `Tooltip`: o clique continua
 * sendo da âncora (abrir a partida, a conta, o herói). Por isso nada dentro dele depende de
 * hover. A explicação do Glint não vai no cartão: desde 2026-11-29 ela mora só no popup do
 * `GlintBadge` (decisão do dono; escrita em todo cartão, enchia o cartão à toa).
 */

/** Fechar espera um pouco: passar de um item ao vizinho troca o cartão sem piscar. */
const CLOSE_DELAY_MS = 80;

export interface HoverTarget<K> {
  /** A chave do item ativo, ou `null` com o cartão fechado. */
  active: K | null;
  anchor: Element | null;
  /** O id que o cartão usa; vai no `aria-describedby` do item ativo. */
  id: string;
  /**
   * Handlers para o elemento âncora do item `key`. `anchorOf` troca a âncora (o anel de heróis
   * ancora o cartão no anel inteiro, não na fatia, para não cobrir o centro).
   */
  bind: (key: K, anchorOf?: (el: Element) => Element | null) => {
    onMouseEnter: (e: React.MouseEvent<Element>) => void;
    onMouseLeave: () => void;
    onFocus: (e: React.FocusEvent<Element>) => void;
    onBlur: () => void;
    'aria-describedby': string | undefined;
  };
  /** Abre já, ancorado em `el` — o caminho do teclado quando o foco não muda de elemento. */
  show: (key: K, el: Element | null) => void;
  close: () => void;
}

export function useHoverTarget<K>(): HoverTarget<K> {
  const [state, setState] = useState<{ key: K; el: Element } | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isOpen = useRef(false);
  const id = useId();

  const clear = () => {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
  };
  useEffect(() => clear, []);

  const show = useCallback((key: K, el: Element | null) => {
    clear();
    if (!el) return;
    isOpen.current = true;
    setState({ key, el });
  }, []);

  const close = useCallback(() => {
    clear();
    isOpen.current = false;
    setState(null);
  }, []);

  const bind = useCallback(
    (key: K, anchorOf?: (el: Element) => Element | null) => ({
      onMouseEnter: (e: React.MouseEvent<Element>) => {
        const el = anchorOf ? anchorOf(e.currentTarget) : e.currentTarget;
        clear();
        // Já aberto (vindo do vizinho): troca na hora. Fechado: espera o atraso do hover.
        if (isOpen.current) show(key, el);
        else openTimer.current = setTimeout(() => show(key, el), OPEN_DELAY_MS);
      },
      onMouseLeave: () => {
        if (openTimer.current) clearTimeout(openTimer.current);
        openTimer.current = null;
        closeTimer.current = setTimeout(close, CLOSE_DELAY_MS);
      },
      onFocus: (e: React.FocusEvent<Element>) => show(key, anchorOf ? anchorOf(e.currentTarget) : e.currentTarget),
      onBlur: close,
      'aria-describedby': state && state.key === key ? id : undefined,
    }),
    [show, close, state, id],
  );

  return { active: state?.key ?? null, anchor: state?.el ?? null, id, bind, show, close };
}

export const HoverCard: React.FC<{
  anchor: Element | null;
  id: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ anchor, id, onClose, children }) => {
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [tick, setTick] = useState(0);
  // Âncora que saiu da tela (o clique navegou e o botão desmontou sem `mouseleave`): o cartão
  // ficaria preso no canto, medido de um elemento que não existe mais.
  const open = anchor !== null && anchor.isConnected;

  // Medido depois de existir, como no `Tooltip`: sem a altura real não dá para decidir o lado.
  useLayoutEffect(() => {
    if (!anchor || !anchor.isConnected || !bubbleRef.current) {
      setCoords(null);
      return;
    }
    const next = placePopover(anchor.getBoundingClientRect(), bubbleRef.current.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    setCoords((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next));
  }, [anchor, children, tick]);

  // Escape fecha; rolagem e resize reposicionam (fechar na rolagem quebra o foco por Tab).
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const reposition = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setTick((n) => n + 1);
      });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      ref={bubbleRef}
      id={id}
      role="tooltip"
      style={{ position: 'fixed', top: coords?.top ?? 0, left: coords?.left ?? 0, visibility: coords ? 'visible' : 'hidden' }}
      className="z-[60] w-max max-w-[min(18rem,calc(100vw-1rem))] pointer-events-none rounded-xl border border-slate-700 bg-[#0d1320] px-3 py-2.5 shadow-2xl shadow-black/60 text-xs text-slate-200"
    >
      {children}
    </div>,
    document.body,
  );
};
