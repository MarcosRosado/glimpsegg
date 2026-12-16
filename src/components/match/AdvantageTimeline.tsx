import React, { useId, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceDot,
} from 'recharts';
import { AdvantagePoint, MatchTeamfight } from '../../types/dota';
import { Coins, Info, TrendingUp } from 'lucide-react';
import { formatGold, formatMatchClock, formatSignedGold } from '../../utils/dotaFormatters';
import { WIN_PROBABILITY_MODEL, WinProbabilitySwing, formatWinChance, winProbabilitySwings } from '../../utils/winProbability';
import { useLanguage } from '../../context/LanguageContext';
import { Tooltip as HintTooltip } from '../ui/Tooltip';

interface AdvantageTimelineProps {
  timeline: AdvantagePoint[];
  /** `availability.winProbability`: sem ela, o botao "Chance de vitoria" nao aparece. */
  showWinChance?: boolean;
  /** Lutas da partida, para marcar as que mudaram a chance (`winProbabilitySwings`). */
  teamfights?: MatchTeamfight[] | null;
}

type Metric = 'GOLD' | 'XP' | 'WIN';

/** Ponto da curva de chance: a chance da Radiant em 0..100, so do minuto mostrado em diante. */
interface WinPoint {
  minute: number;
  winPct: number;
  swing: WinProbabilitySwing | null;
}

export const AdvantageTimeline: React.FC<AdvantageTimelineProps> = ({ timeline, showWinChance = false, teamfights }) => {
  const { t, language } = useLanguage();
  const [metric, setMetric] = useState<Metric>('GOLD');
  // `id` de degrade por instancia: `url(#...)` resolve no documento inteiro, e dois graficos na
  // mesma tela com o mesmo id pintariam o segundo com o corte do primeiro.
  const gradientId = useId().replace(/:/g, '');

  // A chance vem pronta do mapper (`radiantWinProbability`, null antes do min 10 e em buraco);
  // aqui so vira porcentagem e ganha a luta que termina naquele minuto, se ela passou do piso.
  const win = useMemo(() => {
    if (!showWinChance) return null;
    const series = timeline.map((p) => p.radiantWinProbability ?? null);
    const swings = winProbabilitySwings(series, teamfights);
    const byEnd = new Map(swings.map((s) => [s.toMinute, s]));
    const points: WinPoint[] = timeline
      .filter((p) => typeof p.radiantWinProbability === 'number')
      .map((p) => ({ minute: p.minute, winPct: 100 * (p.radiantWinProbability as number), swing: byEnd.get(p.minute) ?? null }));
    if (points.length < 2) return null;
    // O degrade se mede pela caixa da area, que vai da linha de 50% ao pico: o corte verde/vermelho
    // tem de cair na altura dos 50%, nao no meio da caixa.
    const hi = Math.max(50, ...points.map((p) => p.winPct));
    const lo = Math.min(50, ...points.map((p) => p.winPct));
    const split = hi === lo ? 0.5 : (hi - 50) / (hi - lo);
    return { points, swings, split };
  }, [timeline, teamfights, showWinChance]);
  const activeMetric: Metric = metric === 'WIN' && !win ? 'GOLD' : metric;
  const pctOf = (x: number) => (100 * x).toLocaleString(language, { maximumFractionDigits: 1 });
  const winHint = (
    <div className="space-y-1 max-w-xs">
      <p>{t('winChanceHint')}</p>
      <p>
        {t('winChanceAccuracy', {
          n: WIN_PROBABILITY_MODEL.validation.accuracyMatchesAt[20].toLocaleString(language),
          patch: WIN_PROBABILITY_MODEL.validation.patch,
          pct: pctOf(WIN_PROBABILITY_MODEL.validation.accuracyAt[20]),
        })}
      </p>
    </div>
  );
  const swingText = (s: WinProbabilitySwing) =>
    t('winChanceSwing', {
      time: formatMatchClock(s.start),
      team: s.delta > 0 ? t('radiant') : t('dire'),
      pts: Math.round(Math.abs(s.delta) * 100),
    });

  // Escala da serie MOSTRADA (ouro ou XP), simetrica em torno do zero. Antes saia so do ouro, e na
  // visao de XP, que costuma passar do ouro no fim, o recharts esticava o eixo sozinho e as marcas
  // viravam "144" e "-24,9k". Marcas fixas em -max, -max/2, 0, max/2, max.
  const leadValues = timeline.map((d) => (metric === 'XP' ? d.experienceAdvantage : d.goldAdvantage) || 0);
  const leadMaxAbs = Math.max(...leadValues.map(Math.abs), 5000);
  const domainMax = Math.ceil(leadMaxAbs / 5000) * 5000;
  const leadTicks = [-domainMax, -domainMax / 2, 0, domainMax / 2, domainMax];
  // O degrade se mede pela caixa da area, que vai da linha do zero ao pico da curva, nao pelo eixo
  // inteiro: com 50% fixo, o corte verde/vermelho caia no meio da caixa e uma partida toda do Dire
  // saia pintada de verde. O corte vai para a altura do zero, calculada da serie mostrada.
  const leadHi = Math.max(0, ...leadValues);
  const leadLo = Math.min(0, ...leadValues);
  const leadSplit = leadHi === leadLo ? 0.5 : leadHi / (leadHi - leadLo);

  // Estado vazio: sem curva, sem grafico. O fallback antigo desenhava a curva de
  // OUTRA partida (o dataset de demonstracao) como se fosse desta.
  if (timeline.length === 0) {
    return (
      <div className="glass-card rounded-2xl p-8 border border-slate-800 bg-[#111723] text-center">
        <TrendingUp className="w-10 h-10 text-slate-600 mx-auto mb-3" />
        <h3 className="text-sm font-bold text-slate-200 mb-2">{t('advantageTimelineTitle')}</h3>
        <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
          {t('advantageTimelineUnavailable')}
        </p>
      </div>
    );
  }

  return (
    <div className="glass-card rounded-2xl p-5 border border-slate-800 shadow-xl bg-[#111723]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
            {activeMetric === 'WIN' ? t('winChance') : t('advantageTimelineTitle')}
          </h2>
          {activeMetric === 'WIN' && (
            <HintTooltip content={winHint} className="inline-flex text-slate-500 hover:text-slate-300 cursor-help">
              <Info className="w-3.5 h-3.5" aria-label={t('winChanceHint')} />
            </HintTooltip>
          )}
        </div>

        {/* Metric Selector Toggle */}
        <div className="flex bg-slate-900/80 p-1 rounded-lg border border-slate-800 text-xs">
          <button
            onClick={() => setMetric('GOLD')}
            className={`px-3 py-1 font-semibold rounded-md transition ${
              activeMetric === 'GOLD' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('goldLead')}
          </button>
          <button
            onClick={() => setMetric('XP')}
            className={`px-3 py-1 font-semibold rounded-md transition ${
              activeMetric === 'XP' ? 'bg-cyan-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('xpLead')}
          </button>
          {win && (
            <button
              onClick={() => setMetric('WIN')}
              className={`px-3 py-1 font-semibold rounded-md transition ${
                activeMetric === 'WIN' ? 'bg-violet-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('winChance')}
            </button>
          )}
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {activeMetric === 'WIN' && win ? (
            <AreaChart data={win.points} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
              <defs>
                <linearGradient id={`win-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" stopOpacity={0.4} />
                  <stop offset={win.split} stopColor="#34d399" stopOpacity={0.05} />
                  <stop offset={win.split} stopColor="#f87171" stopOpacity={0.05} />
                  <stop offset="100%" stopColor="#f87171" stopOpacity={0.4} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="minute"
                tickLine={false}
                axisLine={{ stroke: '#334155' }}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(m) => `${m}m`}
              />
              <YAxis
                tickLine={false}
                axisLine={{ stroke: '#334155' }}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tickFormatter={(v) => `${v}%`}
              />
              <ReferenceLine y={50} stroke="#475569" strokeDasharray="3 3" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const data = payload[0].payload as WinPoint;
                  const radiantFav = data.winPct >= 50;
                  return (
                    <div className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl shadow-2xl text-xs font-mono max-w-[16rem]">
                      <div className="text-slate-400 font-sans font-bold border-b border-slate-800 pb-1 mb-2">
                        {t('advantageTimeLabel')}: {data.minute}:00
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-400 font-sans">{t('winChanceRadiant')}:</span>
                        <span className={`font-black ${radiantFav ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {formatWinChance(data.winPct / 100)}
                        </span>
                      </div>
                      {data.swing && (
                        <p className="mt-2 pt-2 border-t border-slate-800 font-sans text-violet-300 leading-snug">
                          {swingText(data.swing)}
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="winPct"
                baseValue={50}
                stroke="#a78bfa"
                strokeWidth={2}
                fill={`url(#win-${gradientId})`}
                isAnimationActive={false}
              />
              {win.swings.map((s) => {
                const pt = win.points.find((p) => p.minute === s.toMinute);
                return pt ? (
                  <ReferenceDot
                    key={`${s.fromMinute}-${s.toMinute}`}
                    x={s.toMinute}
                    y={pt.winPct}
                    r={5}
                    fill="#a78bfa"
                    stroke="#0f172a"
                    strokeWidth={2}
                  />
                ) : null;
              })}
            </AreaChart>
          ) : (
          <AreaChart data={timeline} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
            <defs>
              <linearGradient id={`lead-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity={0.4} />
                <stop offset={leadSplit} stopColor="#34d399" stopOpacity={0.05} />
                <stop offset={leadSplit} stopColor="#f87171" stopOpacity={0.05} />
                <stop offset="100%" stopColor="#f87171" stopOpacity={0.4} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="minute"
              tickLine={false}
              axisLine={{ stroke: '#334155' }}
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              tickFormatter={(m) => `${m}m`}
            />
            <YAxis
              tickLine={false}
              axisLine={{ stroke: '#334155' }}
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              domain={[-domainMax, domainMax]}
              ticks={leadTicks}
              tickFormatter={(v) => formatGold(v, language)}
            />
            <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0].payload as AdvantagePoint;
                  const goldLead = data.goldAdvantage;
                  const xpLead = data.experienceAdvantage;
                  const isRadiantLead = goldLead >= 0;

                  return (
                    <div className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl shadow-2xl text-xs font-mono">
                      <div className="text-slate-400 font-sans font-bold border-b border-slate-800 pb-1 mb-2">
                        {t('advantageTimeLabel')}: {data.minute}:00
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-400 font-sans">{t('goldLead')}:</span>
                          <span
                            className={`font-black ${
                              isRadiantLead ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isRadiantLead ? `${t('radiant')} ` : `${t('dire')} `}
                            {formatSignedGold(goldLead, language)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-400 font-sans">{t('xpLead')}:</span>
                          <span
                            className={`font-bold ${
                              xpLead >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {xpLead >= 0 ? `${t('radiant')} ` : `${t('dire')} `}
                            {formatSignedGold(xpLead, language)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Area
              type="monotone"
              dataKey={activeMetric === 'GOLD' ? 'goldAdvantage' : 'experienceAdvantage'}
              stroke={activeMetric === 'GOLD' ? '#fbbf24' : '#38bdf8'}
              strokeWidth={2}
              fill={`url(#lead-${gradientId})`}
            />
          </AreaChart>
          )}
        </ResponsiveContainer>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2 px-2 gap-3 flex-wrap">
        <span className="text-emerald-400/80 font-bold flex items-center gap-1">
          {activeMetric === 'WIN' ? t('winChanceRadiantHint') : t('advantageRadiantHint')}
        </span>
        {activeMetric === 'WIN' && win && win.swings.length > 0 && (
          <span className="text-violet-300/80 font-bold">
            {t('winChanceSwingLegend', { pts: Math.round(WIN_PROBABILITY_MODEL.fightSwingFloor * 100) })}
          </span>
        )}
        <span className="text-rose-400/80 font-bold flex items-center gap-1">
          {activeMetric === 'WIN' ? t('winChanceDireHint') : t('advantageDireHint')}
        </span>
      </div>
    </div>
  );
};
