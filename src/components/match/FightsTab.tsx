import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Swords, Skull, Flag, ChevronDown, RotateCcw } from 'lucide-react';
import { MatchDetails, MatchPlayer } from '../../types/dota';
import { summarizeFights, type FightSummary, type FightSide, type FightPlayerLine } from '../../utils/matchMetrics/fights';
import {
  buildFightTimeline,
  barPercent,
  fightPlayersBySide,
  type FightTimeline,
} from '../../utils/matchMetrics/fightTimeline';
import { formatMatchClock, formatGold } from '../../utils/dotaFormatters';
import { useLanguage } from '../../context/LanguageContext';
import { getHero } from '../../constants/heroes';
import { handleHeroImageError } from '../../utils/imageFallback';
import { cn } from '../../utils/cn';
import { HoverCard, useHoverTarget } from '../ui/HoverCard';
import { OBJECTIVE_LABEL } from './objectiveLabels';

/**
 * Aba "Lutas" (docs/PROPOSTA-V2.md §3.4): o que cada luta rendeu, lado a lado.
 *
 * DESCRITIVA de propósito. Não há "luta vencida" nem "luta convertida": nenhum limiar para
 * isso foi medido por taxa de disparo, e rótulo sem medida é o que a doutrina proíbe. Por isso
 * o infográfico não tem cor de vencedor: mortes e ouro são marcas SEPARADAS, cada lado com a
 * sua, e uma luta em que as duas discordam (mais mortes e mais ouro do mesmo lado) aparece
 * como discorda.
 *
 * Duas camadas:
 *  - a LINHA DO TEMPO da partida, com cada luta no minuto em que aconteceu e as mortes de cada
 *    lado empilhadas (Radiant acima do eixo, Dire abaixo), os objetivos numa faixa própria e a
 *    morte do jogador escolhido em destaque. Clicar numa luta abre o cartão dela;
 *  - os CARTÕES, um por luta, com tudo o que a tabela antiga tinha (mortes, buybacks, ouro e
 *    XP de cada lado, o jogador e os objetivos até a luta seguinte) e, aberto, os dez heróis
 *    com o dano de cada um. Os dez, sempre: a OpenDota lista todos em toda luta, então zero de
 *    dano não vira "fora da luta", e o maior dano não ganha selo (ordenar não é premiar).
 *
 * Geometria e escalas moram em `utils/matchMetrics/fightTimeline.ts`, testadas sobre as
 * fixtures reais. Sem `availability.teamfights` a função devolve `null` e o App nem mostra a aba.
 */

const signed = (n: number, locale: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatGold(Math.abs(n), locale)}`;

/** Cores de lado: as mesmas do resto da partida (emerald Radiant, rose Dire). */
const SIDE_DOT = { radiant: 'bg-emerald-400', dire: 'bg-rose-400' } as const;
const SIDE_TEXT = { radiant: 'text-emerald-400', dire: 'text-rose-400' } as const;
const SIDE_BAR = { radiant: 'bg-emerald-400/70', dire: 'bg-rose-400/70' } as const;

/** Altura de cada morte empilhada na linha do tempo (ponto de 6 px + 2 px de folga). */
const DOT_STEP_PX = 8;

/** Quantos objetivos aparecem abertos; o resto fica num "+N", recolhido mas alcançável. */
const OPEN_OBJECTIVES = 3;

/**
 * Os objetivos até a luta seguinte. A janela vai até a PRÓXIMA luta, que pode vir 20 minutos
 * depois, e a lista então fica longa. O corte é por QUANTIDADE, não por distância: cortar por
 * distância diria "estes não têm a ver com a luta", e esse limiar nunca foi medido. Nada some —
 * o resto abre no clique, e cada linha diz a distância em mm:ss.
 */
const ObjectiveList: React.FC<{ items: FightSummary['objectivesAfter'] }> = ({ items }) => {
  const { t } = useLanguage();
  const row = (o: FightSummary['objectivesAfter'][number], i: number) => (
    <li key={i} className="flex items-center gap-1.5 text-[11px]">
      <Flag className={cn('w-3 h-3 shrink-0', o.objective.takenBy === 'RADIANT' ? 'text-emerald-400' : 'text-rose-400')} aria-hidden />
      <span className="text-slate-200">{t(OBJECTIVE_LABEL[o.objective.kind])}</span>
      <span className="text-slate-500">
        {t('fightsTakenBy', { team: o.objective.takenBy === 'RADIANT' ? t('radiant') : t('dire') })}
        {' · '}
        {o.secondsAfterEnd < 0
          ? t('fightsDuringFight')
          : t('fightsTimeAfter', { time: formatMatchClock(Math.round(o.secondsAfterEnd)) })}
      </span>
    </li>
  );
  const open = items.slice(0, OPEN_OBJECTIVES);
  const rest = items.slice(OPEN_OBJECTIVES);
  return (
    <div>
      <ul className="space-y-0.5">{open.map(row)}</ul>
      {rest.length > 0 && (
        <details className="mt-0.5">
          <summary className="cursor-pointer text-[11px] text-cyan-300/80 hover:text-cyan-200 select-none">
            {t('fightsMoreObjectives', { count: rest.length })}
          </summary>
          <ul className="space-y-0.5 mt-0.5">{rest.map((o, i) => row(o, i + OPEN_OBJECTIVES))}</ul>
        </details>
      )}
    </div>
  );
};

/** Pilha de mortes de um lado num marcador. As do jogador escolhido ficam junto ao eixo, com anel. */
const DeathStack: React.FC<{ deaths: number; playerDeaths: number; side: 'radiant' | 'dire' }> = ({
  deaths,
  playerDeaths,
  side,
}) => (
  <div className={cn('flex flex-col items-center gap-0.5', side === 'radiant' ? 'justify-end' : 'justify-start')}>
    {Array.from({ length: deaths }, (_, i) => {
      // Radiant cresce para cima: o ponto junto ao eixo é o ÚLTIMO da coluna.
      const fromAxis = side === 'radiant' ? deaths - 1 - i : i;
      const isPlayer = fromAxis < playerDeaths;
      return (
        <span
          key={i}
          className={cn('block w-1.5 h-1.5 rounded-full', SIDE_DOT[side], isPlayer && 'ring-2 ring-amber-300')}
        />
      );
    })}
  </div>
);

const FightTimelineChart: React.FC<{
  fights: FightSummary[];
  timeline: FightTimeline;
  player: MatchPlayer | undefined;
  openIndex: number | null;
  onSelect: (index: number) => void;
}> = ({ fights, timeline, player, openIndex, onSelect }) => {
  const { t, language } = useLanguage();
  const hover = useHoverTarget<number>();
  const byIndex = useMemo(() => new Map(fights.map((f) => [f.index, f])), [fights]);
  // Altura de cada metade: a pilha mais alta da partida, com piso para não achatar partida calma.
  const laneHeight = Math.max(3, timeline.maxSideDeaths) * DOT_STEP_PX + 6;
  const hovered = hover.active !== null ? byIndex.get(hover.active) : undefined;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/40 px-3 pt-3 pb-2">
      <div className="flex gap-2">
        {/* Rótulos dos lados, alinhados às duas metades. */}
        <div className="flex flex-col text-[10px] font-semibold uppercase tracking-wider shrink-0 w-14">
          <span className={cn('flex items-end pb-1', SIDE_TEXT.radiant)} style={{ height: laneHeight }}>
            {t('radiant')}
          </span>
          <span className="h-px" />
          <span className={cn('flex items-start pt-1', SIDE_TEXT.dire)} style={{ height: laneHeight }}>
            {t('dire')}
          </span>
        </div>

        <div className="relative flex-1 min-w-0" role="group" aria-label={t('fightsTimelineLabel')}>
          {/* Marcas de minuto, de cima a baixo, bem discretas. */}
          {timeline.ticks.map((tk) => (
            <span
              key={tk.seconds}
              aria-hidden
              className="absolute top-0 w-px bg-slate-800/70"
              style={{ left: `${tk.at * 100}%`, height: laneHeight * 2 + 1 }}
            />
          ))}
          {/* O eixo, com o trecho real de cada luta. */}
          <div className="absolute inset-x-0 h-px bg-slate-700" style={{ top: laneHeight }} aria-hidden />
          {timeline.marks.map((m) => (
            <span
              key={m.index}
              aria-hidden
              className="absolute h-[3px] -translate-y-px rounded-full bg-slate-400/80"
              style={{
                top: laneHeight,
                left: `${m.spanStart * 100}%`,
                width: `max(2px, ${(m.spanEnd - m.spanStart) * 100}%)`,
              }}
            />
          ))}

          {/* Os marcadores: um botão por luta, com as mortes de cada lado. */}
          <div className="relative" style={{ height: laneHeight * 2 + 1 }}>
            {timeline.marks.map((m) => {
              const f = byIndex.get(m.index);
              if (!f) return null;
              const playerDeaths = f.player?.deaths ?? 0;
              const isOpen = openIndex === f.index;
              const { onMouseEnter, onMouseLeave, onFocus, onBlur, 'aria-describedby': describedBy } = hover.bind(f.index);
              return (
                <button
                  key={m.index}
                  type="button"
                  onClick={() => onSelect(f.index)}
                  onMouseEnter={onMouseEnter}
                  onMouseLeave={onMouseLeave}
                  onFocus={onFocus}
                  onBlur={onBlur}
                  aria-describedby={describedBy}
                  aria-pressed={isOpen}
                  aria-label={t('fightsMarkerLabel', {
                    n: f.index,
                    time: formatMatchClock(f.start),
                    radiant: f.radiant.deaths,
                    dire: f.dire.deaths,
                  })}
                  className={cn(
                    'absolute top-0 bottom-0 -translate-x-1/2 min-w-[10px] rounded-md flex flex-col transition',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400',
                    isOpen ? 'bg-cyan-400/15 ring-1 ring-cyan-400/60' : 'hover:bg-slate-700/40',
                  )}
                  style={{ left: `${m.marker * 100}%`, width: `${timeline.gap * 100}%` }}
                >
                  <span className="flex flex-col justify-end pb-1" style={{ height: laneHeight }}>
                    <DeathStack
                      deaths={f.radiant.deaths}
                      playerDeaths={player?.isRadiant ? playerDeaths : 0}
                      side="radiant"
                    />
                  </span>
                  <span className="h-px" />
                  <span className="flex flex-col justify-start pt-1" style={{ height: laneHeight }}>
                    <DeathStack deaths={f.dire.deaths} playerDeaths={player && !player.isRadiant ? playerDeaths : 0} side="dire" />
                  </span>
                </button>
              );
            })}
          </div>

          {/* Faixa dos objetivos, colorida por quem levou. */}
          {timeline.objectives.length > 0 && (
            <div className="relative h-4 mt-1" aria-hidden>
              {timeline.objectives.map((o, i) => {
                const label = `${t(OBJECTIVE_LABEL[o.objective.kind])} ${t('fightsTakenBy', {
                  team: o.objective.takenBy === 'RADIANT' ? t('radiant') : t('dire'),
                })} · ${formatMatchClock(o.objective.time)}`;
                const round = o.objective.kind === 'ROSHAN' || o.objective.kind === 'TORMENTOR';
                return (
                  <span
                    key={i}
                    title={label}
                    className={cn(
                      'absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 border border-slate-950',
                      round ? 'rounded-full' : 'rotate-45',
                      o.objective.takenBy === 'RADIANT' ? 'bg-emerald-400/80' : 'bg-rose-400/80',
                    )}
                    style={{ left: `${o.at * 100}%` }}
                  />
                );
              })}
            </div>
          )}

          {/* Rótulos de minuto. */}
          <div className="relative h-4 mt-0.5 text-[10px] font-mono text-slate-500" aria-hidden>
            {timeline.ticks.map((tk, i) => (
              <span
                key={tk.seconds}
                className={cn('absolute', i === 0 ? '' : '-translate-x-1/2')}
                style={{ left: `${tk.at * 100}%` }}
              >
                {formatMatchClock(tk.seconds)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Legenda: identidade nunca só por cor. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 pl-16 text-[10px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="flex gap-0.5">
            <span className={cn('w-1.5 h-1.5 rounded-full', SIDE_DOT.radiant)} />
            <span className={cn('w-1.5 h-1.5 rounded-full', SIDE_DOT.dire)} />
          </span>
          {t('fightsLegendDeath')}
        </span>
        {player && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ring-2 ring-amber-300" />
            {t('fightsLegendPlayerDeath', { hero: getHero(player.heroId).displayName })}
          </span>
        )}
        {timeline.objectives.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rotate-45 bg-slate-400" />
            {t('fightsLegendObjective')}
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-[3px] rounded-full bg-slate-400/80" />
          {t('fightsLegendSpan')}
        </span>
      </div>

      <HoverCard anchor={hover.anchor} id={hover.id} onClose={hover.close}>
        {hovered && (
          <div className="space-y-1">
            <div className="font-semibold text-slate-100">
              {t('fightsFightTitle', { n: hovered.index })}{' '}
              <span className="font-mono font-normal text-slate-400">
                {formatMatchClock(hovered.start)}–{formatMatchClock(hovered.end)}
              </span>
            </div>
            {(['radiant', 'dire'] as const).map((key) => (
              <div key={key} className="flex items-center gap-2 font-mono text-[11px]">
                <span className={cn('w-14 font-sans font-semibold', SIDE_TEXT[key])}>{t(key)}</span>
                <Skull className="w-3 h-3 text-slate-500" aria-hidden />
                <span className="text-slate-200">{hovered[key].deaths}</span>
                <span className="text-slate-400">
                  {signed(hovered[key].goldDelta, language)} {t('fightsGoldShort')}
                </span>
              </div>
            ))}
          </div>
        )}
      </HoverCard>
    </div>
  );
};

/** Uma linha de lado no cartão: mortes, buybacks, barra de ouro e o XP. */
const SideLine: React.FC<{ side: FightSide; which: 'radiant' | 'dire'; maxGold: number }> = ({ side, which, maxGold }) => {
  const { t, language } = useLanguage();
  return (
    <div className="grid grid-cols-[3.5rem_2.5rem_minmax(0,1fr)] items-center gap-2 font-mono text-xs">
      <span className={cn('font-sans text-[11px] font-semibold', SIDE_TEXT[which])}>{t(which)}</span>
      <span className="flex items-center gap-1 text-slate-200" title={t('fightsDeathsHint')}>
        <Skull className={cn('w-3 h-3', side.deaths > 0 ? 'text-slate-300' : 'text-slate-600')} aria-hidden />
        <span className={side.deaths > 0 ? 'text-slate-100 font-semibold' : 'text-slate-500'}>{side.deaths}</span>
      </span>
      <span className="flex items-center gap-2 min-w-0" title={t('fightsGoldXpHint')}>
        <span className="relative h-1.5 w-20 sm:w-28 shrink-0 rounded-full bg-slate-800/80 overflow-hidden" aria-hidden>
          <span
            className={cn('absolute inset-y-0 left-0 rounded-full', side.goldDelta >= 0 ? 'bg-amber-400/80' : 'bg-slate-400/70')}
            style={{ width: `${barPercent(side.goldDelta, maxGold)}%` }}
          />
        </span>
        <span className="text-[11px] text-slate-400 truncate">
          <span className={side.goldDelta >= 0 ? 'text-yellow-300' : 'text-slate-300'}>{signed(side.goldDelta, language)}</span>{' '}
          {t('fightsGoldShort')} · {signed(side.xpDelta, language)} {t('fightsXpShort')}
        </span>
        {side.buybacks > 0 && (
          <span className="text-amber-300 text-[10px] whitespace-nowrap" title={t('fightsBuybacksHint')}>
            {t('fightsBuybacks', { count: side.buybacks })}
          </span>
        )}
      </span>
    </div>
  );
};

/** Um herói no detalhe aberto: retrato, mortes, buyback e a barra de dano. */
const HeroLine: React.FC<{ line: FightPlayerLine; maxDamage: number; isSelected: boolean }> = ({
  line,
  maxDamage,
  isSelected,
}) => {
  const { t, language } = useLanguage();
  const hero = line.heroId !== null ? getHero(line.heroId) : null;
  const which = line.isRadiant ? 'radiant' : 'dire';
  return (
    <li
      className={cn(
        'grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-2 rounded-md px-1.5 py-1',
        isSelected ? 'bg-amber-400/10 ring-1 ring-amber-400/50' : '',
      )}
    >
      {hero ? (
        <img
          src={hero.avatarUrl}
          alt={hero.displayName}
          className={cn('w-9 h-5 object-cover rounded border border-slate-700', line.deaths > 0 && 'grayscale opacity-60')}
          onError={handleHeroImageError}
        />
      ) : (
        <span className="w-9 h-5 rounded border border-slate-800 bg-slate-900" />
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] min-w-0">
          <span className={cn('truncate', isSelected ? 'text-amber-200 font-semibold' : 'text-slate-200')}>
            {hero?.displayName ?? '?'}
          </span>
          {line.deaths > 0 && (
            <span className="flex items-center gap-0.5 text-rose-300 shrink-0" title={t('fightsHeroDeathsHint')}>
              <Skull className="w-3 h-3" aria-hidden />
              {line.deaths > 1 && <span className="font-mono text-[10px]">×{line.deaths}</span>}
              <span className="sr-only">{t('fightsYouDied')}</span>
            </span>
          )}
          {line.buybacks > 0 && (
            <span className="flex items-center text-amber-300 shrink-0" title={t('fightsHeroBuybackHint')}>
              <RotateCcw className="w-3 h-3" aria-hidden />
              <span className="sr-only">{t('fightsHeroBuybackHint')}</span>
            </span>
          )}
          <span className="ml-auto font-mono text-[10px] text-slate-400 shrink-0">
            {signed(line.goldDelta, language)} {t('fightsGoldShort')}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-0.5" title={t('fightsDamageHint')}>
          <span className="relative h-1.5 flex-1 rounded-full bg-slate-800/80 overflow-hidden" aria-hidden>
            <span
              className={cn('absolute inset-y-0 left-0 rounded-full', SIDE_BAR[which])}
              style={{ width: `${barPercent(line.damage, maxDamage)}%` }}
            />
          </span>
          <span className="font-mono text-[10px] text-slate-300 w-[5.5rem] text-right shrink-0">
            {line.damage.toLocaleString(language)} {t('fightsDamageShort')}
          </span>
        </div>
        {line.healing > 0 && (
          <div className="font-mono text-[10px] text-slate-500">
            {line.healing.toLocaleString(language)} {t('fightsHealShort')}
          </div>
        )}
      </div>
    </li>
  );
};

const FightCard: React.FC<{
  fight: FightSummary;
  maxGold: number;
  player: MatchPlayer | undefined;
  isOpen: boolean;
  onToggle: () => void;
  cardRef: (el: HTMLElement | null) => void;
}> = ({ fight: f, maxGold, player, isOpen, onToggle, cardRef }) => {
  const { t, language } = useLanguage();
  const bySide = useMemo(() => fightPlayersBySide(f), [f]);
  const playerHero = player ? getHero(player.heroId) : null;
  const detailId = `fight-detail-${f.index}`;

  return (
    <article
      ref={cardRef}
      className={cn(
        'rounded-xl border bg-slate-900/40 transition scroll-mt-24',
        isOpen ? 'border-cyan-500/40' : 'border-slate-800',
      )}
      aria-labelledby={`fight-title-${f.index}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-[6rem_minmax(0,1fr)_minmax(0,13rem)_minmax(0,15rem)] gap-x-4 gap-y-2 p-3">
        <div className="flex lg:flex-col items-baseline lg:items-start gap-2 lg:gap-0.5">
          <h3 id={`fight-title-${f.index}`} className="text-xs font-bold text-slate-100">
            {t('fightsFightTitle', { n: f.index })}
          </h3>
          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
            {formatMatchClock(f.start)}–{formatMatchClock(f.end)}
          </span>
        </div>

        <div className="space-y-1.5 min-w-0">
          <SideLine side={f.radiant} which="radiant" maxGold={maxGold} />
          <SideLine side={f.dire} which="dire" maxGold={maxGold} />
        </div>

        <div className="min-w-0">
          {f.player && playerHero ? (
            <div className="flex items-center gap-2">
              <img
                src={playerHero.avatarUrl}
                alt={playerHero.displayName}
                className={cn('w-9 h-5 object-cover rounded border', f.player.deaths > 0 ? 'border-rose-500/60' : 'border-slate-700')}
                onError={handleHeroImageError}
              />
              <div className={cn('text-[11px] leading-tight', f.player.deaths > 0 ? 'text-rose-300' : 'text-slate-300')}>
                {f.player.deaths > 0 ? t('fightsYouDied') : t('fightsYouSurvived')}
                <div className="font-mono text-[10px] text-slate-400">
                  {signed(f.player.goldDelta, language)} {t('fightsGoldShort')} · {f.player.damage.toLocaleString(language)}{' '}
                  {t('fightsDamageShort')}
                </div>
              </div>
            </div>
          ) : (
            <span className="text-[11px] text-slate-600">{t('fightsYouAbsent')}</span>
          )}
        </div>

        <div className="min-w-0">
          {f.objectivesAfter.length > 0 && (
            <>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">{t('fightsObjectivesAfter')}</div>
              <ObjectiveList items={f.objectivesAfter} />
            </>
          )}
        </div>
      </div>

      <div className="border-t border-slate-800/80">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls={detailId}
          className="w-full flex items-center gap-1.5 px-3 py-1.5 text-[11px] text-cyan-300/80 hover:text-cyan-200"
        >
          <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', isOpen && 'rotate-180')} aria-hidden />
          {t('fightsHeroes')}
        </button>
        {isOpen && (
          <div id={detailId} className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 px-3 pb-3">
            {(['radiant', 'dire'] as const).map((key) => (
              <div key={key} className="min-w-0">
                <div className={cn('text-[10px] font-semibold uppercase tracking-wider mb-1', SIDE_TEXT[key])}>{t(key)}</div>
                <ul className="space-y-0.5">
                  {bySide[key].map((line) => (
                    <HeroLine
                      key={line.playerSlot}
                      line={line}
                      maxDamage={bySide.maxDamage}
                      isSelected={line.playerSlot === player?.playerSlot}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
};

export const FightsTab: React.FC<{ match: MatchDetails; playerSlot: number }> = ({ match, playerSlot }) => {
  const { t } = useLanguage();
  const fights = useMemo(() => summarizeFights(match, playerSlot), [match, playerSlot]);
  const timeline = useMemo(() => (fights ? buildFightTimeline(match, fights) : null), [match, fights]);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const cardRefs = useRef(new Map<number, HTMLElement>());

  // Clique vindo da linha do tempo: rola DEPOIS de o cartão abrir, senão o detalhe nasce fora da tela.
  const [scrollTarget, setScrollTarget] = useState<number | null>(null);

  // Outra partida: o cartão aberto era da anterior.
  useEffect(() => {
    setOpenIndex(null);
    setScrollTarget(null);
  }, [match.id]);

  useEffect(() => {
    if (scrollTarget === null) return;
    cardRefs.current.get(scrollTarget)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setScrollTarget(null);
  }, [scrollTarget, openIndex]);

  if (!fights || !timeline) return null;
  const player = match.players.find((p) => p.playerSlot === playerSlot);

  const selectFromTimeline = (index: number) => {
    setOpenIndex(index);
    setScrollTarget(index);
  };

  return (
    <section className="glass-card rounded-2xl border border-slate-800 bg-[#0f1624] p-5 space-y-4" aria-labelledby="fights-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-cyan-400" aria-hidden />
          <h2 id="fights-title" className="text-xs font-bold uppercase tracking-wider text-slate-200">
            {t('fightsTitle')}
          </h2>
        </div>
        <span className="text-[11px] text-slate-500" title={t('fightsSourceHint')}>
          {t('fightsCount', { count: fights.length })}
        </span>
      </div>
      <p className="text-xs text-slate-400 leading-relaxed">{t('fightsExplain')}</p>

      {fights.length === 0 ? (
        <p className="text-xs text-slate-500">{t('fightsNone')}</p>
      ) : (
        <>
          <FightTimelineChart
            fights={fights}
            timeline={timeline}
            player={player}
            openIndex={openIndex}
            onSelect={selectFromTimeline}
          />
          <div className="space-y-2">
            {fights.map((f) => (
              <FightCard
                key={f.index}
                fight={f}
                maxGold={timeline.maxSideGold}
                player={player}
                isOpen={openIndex === f.index}
                onToggle={() => setOpenIndex((cur) => (cur === f.index ? null : f.index))}
                cardRef={(el) => {
                  if (el) cardRefs.current.set(f.index, el);
                  else cardRefs.current.delete(f.index);
                }}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
