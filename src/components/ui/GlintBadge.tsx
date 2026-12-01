import React from 'react';
import { Zap, Star, Skull, ChevronsUp, ChevronsDown } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { TranslationKey } from '../../i18n/translations';
import { Tooltip } from './Tooltip';
import {
  GLINT_MEDIAN,
  formatGlint,
  getGlintBadgeStyle,
  getGlintIconKind,
  isGlintEstimate,
  type GlintBasis,
  type GlintIconKind,
} from '../../utils/glint';

/**
 * O chip do Glint, em um lugar so — substitui o `ImpBadge` desde que a STRATZ saiu.
 *
 * A procedencia faz parte do chip, nao de quem o usa: o popup (`Tooltip`) explica o que a nota é
 * (`utils/glint.ts`) e o que a medida achou, entao quem renderiza nao consegue
 * exibir a nota sem ela. O selo "beta" saiu em 2026-11-28, quando a v5.1 passou a regua na 7.42a
 * (decisao do dono); o tooltip ficou. `glint` nulo ou ausente nao renderiza nada — nunca "0".
 */
/**
 * "Muito alto"/"muito baixo" levam setas duplas, nao chama nem gelo: o 🔥 ja é a sequencia de
 * vitorias ("Embalado") no Inicio, e a nota é posicao numa escala, nao estado de animo.
 */
const ICONS: Record<GlintIconKind, typeof Zap> = {
  STAR: Star,
  VERY_HIGH: ChevronsUp,
  ZAP: Zap,
  VERY_LOW: ChevronsDown,
  SKULL: Skull,
};

/**
 * O texto do popup, em linguagem de jogador (pedido do dono, 2026-11-29): com o que a nota
 * compara (mesmo herói, qualquer rank), onde fica o meio e o resultado da medida ("aponta quem
 * decidiu o jogo melhor do que o KDA"), sem ρ, sem percentil e sem contagem de partidas. Os
 * numeros da medida ficam em `GLINT_MODEL.check` e nos docs; a frase sobre o KDA é segurada por
 * teste (`check.teamRhoList > check.teamRhoKda`), entao um reajuste que perca do KDA fica vermelho
 * em vez de deixar o popup mentindo.
 */
function useGlintHint(): string {
  const { t } = useLanguage();
  return t('glintHint', { center: GLINT_MEDIAN });
}

/** O nome da faixa no popup. O raio (o miolo, 75% das notas) nao tem nome: o numero basta. */
const TIER_LABEL: Record<GlintIconKind, TranslationKey | null> = {
  STAR: 'glintTierExtremeHigh',
  VERY_HIGH: 'glintTierVeryHigh',
  ZAP: null,
  VERY_LOW: 'glintTierVeryLow',
  SKULL: 'glintTierExtremeLow',
};

/**
 * Onde a nota cai de 0 a 100, com o centro marcado. Da forma ao "Centro em 50" do texto: quem le
 * ve de cara se 62 é muito ou pouco, sem fazer a conta.
 */
const GlintScale: React.FC<{ glint: number }> = ({ glint }) => {
  const pct = Math.min(100, Math.max(0, glint));
  return (
    <div aria-hidden>
      <div className="relative h-1.5 rounded-full bg-gradient-to-r from-rose-500/60 via-slate-600 to-emerald-500/60">
        <span className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-slate-300/60" style={{ left: `${GLINT_MEDIAN}%` }} />
        <span
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0d1320] bg-slate-100 shadow"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-500">
        <span>0</span>
        <span>{GLINT_MEDIAN}</span>
        <span>100</span>
      </div>
    </div>
  );
};

export const GlintBadge: React.FC<{
  glint: number | null | undefined;
  size?: 'sm' | 'md';
  className?: string;
  /**
   * O badge mora dentro de um botao (a linha que abre a partida): o popup abre so no hover, sem
   * parada de Tab propria dentro do botao.
   */
  inButton?: boolean;
  /**
   * De onde a nota tirou a posicao. `HERO` (partida nao analisada) sai como estimativa: "~" no
   * numero, borda tracejada, o chip "estimativa" e uma linha no popup (pedido do dono,
   * 2026-12-01). Ausente = sem marca.
   */
  basis?: GlintBasis | null;
}> = ({ glint, size = 'md', className = '', inButton = false, basis }) => {
  const { t } = useLanguage();
  const hint = useGlintHint();
  if (typeof glint !== 'number') return null;
  const style = getGlintBadgeStyle(glint);
  const kind = getGlintIconKind(glint);
  const Icon = ICONS[kind];
  const tier = TIER_LABEL[kind];
  const small = size === 'sm';
  const estimate = isGlintEstimate(basis);
  const shown = formatGlint(glint, basis);
  // Caveira so de traco, mais grossa: preenchida ela perde os vazados e vira um borrao.
  const isSkull = kind === 'SKULL';
  // As setas duplas tambem sobem um tamanho e engrossam o traco: no `sm` (11px) o par de chevrons
  // fino some ao lado do numero.
  const isChevrons = kind === 'VERY_HIGH' || kind === 'VERY_LOW';
  const iconSize = isSkull || isChevrons ? (small ? 'w-3.5 h-3.5' : 'w-4 h-4') : small ? 'w-3 h-3' : 'w-3.5 h-3.5';
  const iconProps = {
    className: `shrink-0 ${iconSize} ${kind === 'STAR' ? 'fill-current' : ''}`,
    strokeWidth: isSkull || isChevrons ? 2.5 : undefined,
    'aria-hidden': true,
  };
  // O anel é so dos extremos (2% a 3%): platinado na estrela, magenta na caveira. Muito alto e muito
  // baixo ficam na escala verde/vermelho, sem anel.
  const ring = kind === 'STAR' ? 'ring-1 ring-slate-200/50' : isSkull ? 'ring-1 ring-fuchsia-400/40' : '';

  // O popup do app, no lugar do `title` nativo (uma linha cinza crua, depois de um segundo): a
  // nota, a faixa, onde ela cai na escala e a procedencia. É o UNICO lugar do app com a
  // explicacao do Glint (decisao do dono, 2026-11-29).
  const popup = (
    <div className="w-72 max-w-full space-y-2.5">
      <div className="flex items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${style.bg} ${style.text} ${style.border}`}>
          <Icon {...iconProps} />
          <span className="font-mono text-sm font-black leading-none">{shown}</span>
        </span>
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{t('glint')}</span>
        {estimate && (
          <span className="rounded border border-dashed border-slate-500 px-1 text-[10px] font-semibold text-slate-300">
            {t('estimateChip')}
          </span>
        )}
        {tier && <span className={`ml-auto text-[11px] font-bold ${style.text}`}>{t(tier)}</span>}
      </div>
      <GlintScale glint={glint} />
      {estimate && <p className="text-[11px] leading-snug text-slate-300">{t('glintEstimateHint')}</p>}
      <p className="border-t border-slate-800 pt-2 text-[11px] leading-snug text-slate-400">{hint}</p>
    </div>
  );

  return (
    <Tooltip content={popup} focusable={!inButton} className="inline-flex cursor-help rounded-md">
      <div
        aria-label={`${t('glint')}: ${shown}${tier ? ` (${t(tier)})` : ''}${estimate ? ` (${t('estimateChip')})` : ''}`}
        className={`inline-flex items-center gap-1 border font-black leading-none ${
          small ? 'px-2 py-0.5 rounded-md text-[11px]' : 'px-3 py-1 rounded-xl text-xs shadow-md'
        } ${style.bg} ${style.text} ${style.border} ${estimate ? 'border-dashed' : ''} ${ring} ${className}`}
      >
        <Icon {...iconProps} />
        <span className="leading-none">{shown}</span>
      </div>
    </Tooltip>
  );
};
