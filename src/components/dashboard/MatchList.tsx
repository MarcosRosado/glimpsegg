import React, { useState, useMemo } from 'react';
import { ScanEye, ChevronRight, Clock, User, Users, X } from 'lucide-react';
import { PlayerMatchSummary } from '../../types/dota';
import { TranslationKey } from '../../i18n/translations';
import { getHero } from '../../constants/heroes';
import { getItem } from '../../constants/items';
import { formatDuration, timeAgoText, resolveMatchType, MatchTypeCode } from '../../utils/dotaFormatters';
import { GlintBadge } from '../ui/GlintBadge';
import { handleHeroImageError, handleItemImageError } from '../../utils/imageFallback';
import { useLanguage } from '../../context/LanguageContext';
import { MatchContextCell } from './MatchContextCell';
import { getMatchTags, MATCH_LIST_MAX_TAGS } from './matchTags';

interface MatchListProps {
  matches: PlayerMatchSummary[];
  selectedMatchId: string | null;
  onSelectMatch: (matchId: string) => void;
  /** Heroi selecionado em "Mais Jogados"; `null` = sem filtro. */
  heroFilterId?: number | null;
  onClearHeroFilter?: () => void;
}

export const MatchList: React.FC<MatchListProps> = ({
  matches,
  selectedMatchId,
  onSelectMatch,
  heroFilterId = null,
  onClearHeroFilter,
}) => {
  const { t, language } = useLanguage();
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'WON' | 'LOST'>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | MatchTypeCode>('ALL');
  const [queueFilter, setQueueFilter] = useState<'ALL' | 'SOLO' | 'PARTY'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // A lista da OpenDota nao traz posicao (`role` vem 'UNKNOWN'). Com nenhuma partida
  // posicionada, o filtro de posicao esvaziaria a lista em qualquer escolha — entao ele
  // so existe quando ha o que filtrar, mesmo padrao de `availableTypes`.
  const hasRoleData = useMemo(() => matches.some((m) => m.role && m.role !== 'UNKNOWN'), [matches]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      // Outcome filter
      if (outcomeFilter === 'WON' && !m.isVictory) return false;
      if (outcomeFilter === 'LOST' && m.isVictory) return false;

      // Role filter
      if (hasRoleData && roleFilter !== 'ALL' && m.role !== roleFilter) return false;

      // Heroi vindo do card "Mais Jogados"
      if (heroFilterId !== null && m.heroId !== heroFilterId) return false;

      // Tipo de partida e fila solo/grupo. Partida sem o dado passa pelo
      // filtro: escondê-la sugeriria que ela nao e daquele tipo, quando na
      // verdade a API so nao respondeu.
      if (typeFilter !== 'ALL') {
        const code = resolveMatchType(m.gameMode, m.lobbyType);
        if (code !== null && code !== typeFilter) return false;
      }

      if (queueFilter !== 'ALL' && m.partySize !== null && m.partySize !== undefined) {
        if (queueFilter === 'SOLO' && m.partySize > 1) return false;
        if (queueFilter === 'PARTY' && m.partySize <= 1) return false;
      }

      // Hero search
      if (searchQuery.trim()) {
        const hero = getHero(m.heroId);
        if (!hero.displayName.toLowerCase().includes(searchQuery.toLowerCase())) {
          return false;
        }
      }

      return true;
    });
  }, [matches, outcomeFilter, roleFilter, hasRoleData, typeFilter, queueFilter, heroFilterId, searchQuery]);

  // So oferece os modos que realmente aparecem no historico carregado — um
  // select com 'Battle Cup' para quem nunca jogou Battle Cup e ruido.
  const availableTypes = useMemo(() => {
    const seen = new Set<MatchTypeCode>();
    matches.forEach((m) => {
      const code = resolveMatchType(m.gameMode, m.lobbyType);
      if (code) seen.add(code);
    });
    return Array.from(seen);
  }, [matches]);

  const hasPartyData = useMemo(
    () => matches.some((m) => m.partySize !== null && m.partySize !== undefined),
    [matches],
  );

  const TYPE_LABEL: Record<MatchTypeCode, TranslationKey> = {
    RANKED: 'matchTypeRANKED',
    UNRANKED: 'matchTypeUNRANKED',
    TURBO: 'matchTypeTURBO',
    TOURNAMENT: 'matchTypeTOURNAMENT',
    BATTLE_CUP: 'matchTypeBATTLE_CUP',
    BOTS: 'matchTypeBOTS',
    EVENT: 'matchTypeEVENT',
  };

  return (
    <div className="glass-card rounded-2xl p-5 border border-slate-800/80 shadow-xl bg-[#0b101a]">
      {/* Header & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
            <ScanEye className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-100 tracking-wide">
              {t('recentMatchesTitle')}
            </h2>
            <span className="text-[11px] text-slate-400 font-mono">
              {t('showingMatches', { count: filteredMatches.length, total: matches.length })}
            </span>
            {heroFilterId !== null && (
              <button
                onClick={onClearHeroFilter}
                className="ml-2 inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25 transition"
                title={t('clearFilter')}
              >
                {getHero(heroFilterId).displayName}
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Outcome Filter */}
          <div className="flex bg-slate-900/90 p-0.5 rounded-lg border border-slate-800 text-xs font-semibold">
            <button
              onClick={() => setOutcomeFilter('ALL')}
              className={`px-3 py-1 rounded-md transition ${
                outcomeFilter === 'ALL' ? 'bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('allMatches')}
            </button>
            <button
              onClick={() => setOutcomeFilter('WON')}
              className={`px-3 py-1 rounded-md transition ${
                outcomeFilter === 'WON' ? 'bg-emerald-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('wonMatches')}
            </button>
            <button
              onClick={() => setOutcomeFilter('LOST')}
              className={`px-3 py-1 rounded-md transition ${
                outcomeFilter === 'LOST' ? 'bg-rose-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t('lostMatches')}
            </button>
          </div>

          {/* Role Filter — so com partida que tenha posicao */}
          {hasRoleData && (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-slate-900/90 border border-slate-800 text-xs text-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-cyan-500/60 font-mono transition"
          >
            <option value="ALL">{t('allRoles')}</option>
            <option value="POSITION_1">{t('pos1')}</option>
            <option value="POSITION_2">{t('pos2')}</option>
            <option value="POSITION_3">{t('pos3')}</option>
            <option value="POSITION_4">{t('pos4')}</option>
            <option value="POSITION_5">{t('pos5')}</option>
          </select>
          )}

          {/* Tipo de Partida — so aparece quando ha mais de um no historico */}
          {availableTypes.length > 1 && (
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | MatchTypeCode)}
              className="bg-slate-900/90 border border-slate-800 text-xs text-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-cyan-500/60 font-mono transition"
            >
              <option value="ALL">{t('allMatchTypes')}</option>
              {availableTypes.map((code) => (
                <option key={code} value={code}>
                  {t(TYPE_LABEL[code])}
                </option>
              ))}
            </select>
          )}

          {/* Solo / Grupo — so aparece se a API devolveu tamanho de grupo */}
          {hasPartyData && (
            <div className="flex bg-slate-900/90 p-0.5 rounded-lg border border-slate-800 text-xs font-semibold">
              <button
                onClick={() => setQueueFilter('ALL')}
                className={`px-3 py-1 rounded-md transition ${
                  queueFilter === 'ALL' ? 'bg-slate-700 text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t('allQueues')}
              </button>
              <button
                onClick={() => setQueueFilter('SOLO')}
                className={`px-2.5 py-1 rounded-md transition flex items-center gap-1 ${
                  queueFilter === 'SOLO' ? 'bg-slate-700 text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <User className="w-3 h-3" />
                {t('partySolo')}
              </button>
              <button
                onClick={() => setQueueFilter('PARTY')}
                className={`px-2.5 py-1 rounded-md transition flex items-center gap-1 ${
                  queueFilter === 'PARTY' ? 'bg-cyan-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Users className="w-3 h-3" />
                {t('partyGroup')}
              </button>
            </div>
          )}

          {/* Search Hero */}
          <input
            type="text"
            placeholder={t('filterByHeroOrId')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-slate-900/90 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-1.5 placeholder-slate-500 focus:outline-none focus:border-cyan-500/60 w-40 font-mono transition"
          />
        </div>
      </div>

      {/* Match Table / Rows */}
      <div className="space-y-2">
        {filteredMatches.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs font-mono">
            {t('noMatchesFound')}
          </div>
        ) : (
          filteredMatches.map((match) => {
            const hero = getHero(match.heroId);
            const isSelected = selectedMatchId === match.matchId;

            return (
              <div
                key={match.matchId}
                onClick={() => onSelectMatch(match.matchId)}
                /* Layout em DUAS formas, sem largura fixa que possa estourar.
                 *
                 * Ate 1400 px de viewport a linha é uma coluna: o bloco do heroi em cima e, embaixo, uma
                 * faixa que QUEBRA (`flex-wrap`) com numeros, contexto e itens. A partir de
                 * 1400 px o wrapper vira `display: contents` e os mesmos filhos passam a ser
                 * celulas da tabela de 7 colunas — mesmo DOM, duas apresentacoes.
                 *
                 * A primeira trilha é `minmax(0,1fr)`, e nao `minmax(260px,1fr)`: com um
                 * minimo em px o grid nao consegue encolher abaixo da soma das trilhas e
                 * transborda o card, que é como os itens iam parar por baixo da coluna da
                 * direita. Com `0` o nome do heroi trunca e nada vaza.
                 *
                 * `min-[1400px]` desde 2026-11-20. Foi `2xl` (1536) quando a lista ocupava 8 de
                 * 12 colunas; na seção Partidas ela tem a largura inteira, e em 1440 px ficava
                 * no modo de duas linhas com o terço direito vazio. `xl` (1280) foi testado e
                 * apertou demais: tags empilhadas e "Há 18d" quebrado, porque as trilhas fixas
                 * somam ~700 px e o herói ficava com ~240. Em 1400 ele tem ~360. */
                className={`flex flex-col gap-3 min-[1400px]:grid min-[1400px]:grid-cols-[minmax(0,1fr)_92px_96px_84px_108px_auto_20px] min-[1400px]:items-center min-[1400px]:gap-3 p-3.5 rounded-xl border transition-all cursor-pointer group ${
                  isSelected
                    ? 'border-cyan-500/80 bg-cyan-500/10 shadow-lg shadow-cyan-950/30'
                    : 'border-slate-800/80 bg-slate-900/40 hover:bg-slate-800/60 hover:border-slate-700'
                }`}
              >
                {/* 1. Left: Hero, Role, Outcome & Match Dynamics */}
                <div className="flex items-center gap-3.5 min-w-0">
                  {/* Hero Portrait with Victory/Defeat Indicator Bar */}
                  <div className="relative shrink-0">
                    <img
                      src={hero.avatarUrl}
                      alt={hero.displayName}
                      className="w-14 h-8 object-cover rounded-lg border border-slate-700 shadow-md"
                      onError={handleHeroImageError}
                    />
                    <div
                      className={`absolute top-0 bottom-0 left-0 w-1.5 rounded-l-lg ${
                        match.isVictory ? 'bg-emerald-400' : 'bg-rose-500'
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-slate-100 group-hover:text-amber-400 transition mr-0.5 whitespace-nowrap">
                        {hero.displayName}
                      </span>

                      {/* Tags de destaque: as MATCH_LIST_MAX_TAGS de maior prioridade (./matchTags) */}
                      {getMatchTags(match, t, language).slice(0, MATCH_LIST_MAX_TAGS).map((tag) => (
                        <span
                          key={tag.key}
                          className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border transition-all whitespace-nowrap ${tag.className}`}
                        >
                          {tag.icon}
                          <span>{tag.label}</span>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5 font-mono">
                      <span className={`font-bold ${match.isVictory ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {match.isVictory ? t('win') : t('loss')}
                      </span>
                      <span>•</span>
                      {/* Sem posicao conhecida a celula some: 'UNKNOWN' nao é posicao. */}
                      {match.role && match.role !== 'UNKNOWN' && (
                        <>
                          <span className="text-purple-300">{match.role.replace('POSITION_', 'Pos ')}</span>
                          <span>•</span>
                        </>
                      )}
                      <span className="flex items-center gap-1 text-slate-400">
                        <Clock className="w-3 h-3 text-slate-500" />
                        {formatDuration(match.durationSeconds)}
                      </span>
                      <span>•</span>
                      <span>{timeAgoText(match.startDateTime, t)}</span>
                    </div>
                  </div>
                </div>

                {/* Faixa que quebra ate 1400 px; `contents` a dissolve na tabela depois.
                    A borda de cima separa os numeros do bloco do heroi no modo cartao e
                    desaparece sozinha a partir de 1400 px — caixa com `display: contents` nao pinta
                    borda nem padding. */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-slate-800/60 pt-2.5 min-[1400px]:contents">
                {/* 2. KDA */}
                <div className="text-left min-[1400px]:text-center font-mono">
                  <div className="font-bold text-slate-200 text-xs">
                    <span className="text-emerald-400">{match.kills}</span> /{' '}
                    <span className="text-rose-400">{match.deaths}</span> /{' '}
                    <span className="text-amber-400">{match.assists}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-sans">{match.kda.toFixed(1)} {t('kda')}</div>
                </div>

                {/* 3. CS & GPM */}
                <div className="text-left min-[1400px]:text-center font-mono">
                  <div className="font-bold text-slate-300 text-xs">
                    {match.goldPerMinute} <span className="text-[10px] text-slate-500">{t('gpmShort')}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-sans">
                    {match.numLastHits} / {match.numDenies} CS
                  </div>
                </div>

                {/* 4. Glint. A CELULA fica sempre — é uma trilha do grid de
                    7 colunas a partir de 1400 px, e sem ela as colunas seguintes deslizam. O conteudo
                    some inteiro em partida sem nota: nem "0", nem traco, nem legenda. O
                    chip ja carrega o tooltip de procedencia. */}
                <div className="text-left min-[1400px]:text-center font-mono">
                  {typeof match.glint === 'number' && (
                    <>
                      <GlintBadge glint={match.glint} basis={match.glintBasis} />
                      <div className="text-[9px] text-slate-400 font-sans mt-0.5">{t('glint')}</div>
                    </>
                  )}
                </div>

                {/* 5. Contexto: rank medio, grupo e tipo de partida */}
                <MatchContextCell
                  bracket={match.bracket}
                  partySize={match.partySize}
                  gameMode={match.gameMode}
                  lobbyType={match.lobbyType}
                />

                {/* 6. Item Inventory */}
                <div className="flex items-center min-[1400px]:justify-center min-w-0">
                  {/* `flex-wrap` porque sao sempre 6 itens + neutro (~226px): numa trilha
                      fixa de 210px isso transbordava em QUALQUER largura, e era esse
                      excedente que aparecia por baixo do card ao lado. */}
                  <div className="flex flex-wrap items-center gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
                    {match.items.map((itemId, idx) => {
                      const item = getItem(itemId);
                      return (
                        <div
                          key={idx}
                          className="w-7 h-5 rounded bg-slate-900 border border-slate-800/80 overflow-hidden shrink-0"
                          title={item.displayName}
                        >
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.displayName}
                              className="w-full h-full object-cover"
                              onError={handleItemImageError}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                    {/* Item neutro. A vaga é SEMPRE renderizada, vazia quando nao houve
                        neutro — igual as seis vagas de item acima, que ja desenham a
                        caixa vazia para slot sem item.
                        Nao e detalhe estetico: a trilha de itens no grid e `auto`, entao
                        um bloco 32px mais estreito faz o `minmax(0,1fr)` do heroi crescer
                        32px e TODAS as colunas do meio deslizarem. Aparecia em partida
                        curta demais para o neutro dropar (a 8873711711 durou 7min50). */}
                    <div
                      className={`w-6 h-5 rounded-full border overflow-hidden shrink-0 ml-1 bg-slate-900 ${
                        match.neutralItem ? 'border-amber-500/60' : 'border-slate-800/80'
                      }`}
                      title={match.neutralItem ? getItem(match.neutralItem).displayName : undefined}
                    >
                      {match.neutralItem ? (
                        <img
                          src={getItem(match.neutralItem).imageUrl}
                          alt={t('neutralItemAlt')}
                          className="w-full h-full object-cover"
                          onError={handleItemImageError}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>

                </div>

                {/* 7. Open Arrow */}
                <div className="hidden min-[1400px]:flex items-center justify-center text-slate-500 group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all">
                  <ChevronRight className="w-5 h-5" />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
