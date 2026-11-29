import React from 'react';
import type { AppSection } from './Sidebar';
import { HomeSkeleton } from '../home/HomeSkeleton';
import { Skeleton, SkeletonCard, SkeletonRows } from '../ui/Skeleton';

/**
 * A seção aberta enquanto o perfil chega: na primeira carga e, desde 2026-11-29, na troca de
 * conta (companheiro, busca, histórico). Antes a troca deixava o perfil anterior inteiro na
 * tela, sem sinal, e a lista de partidas parecia a do amigo desatualizada. Cada seção tem a
 * própria forma, para a troca não pular quando o dado chega.
 */
export const SectionSkeleton: React.FC<{ section: AppSection }> = ({ section }) => {
  switch (section) {
    case 'MATCHES':
      return (
        <div className="space-y-4">
          <FilterBarSkeleton />
          <MatchListSkeleton />
        </div>
      );
    case 'HEROES':
      return (
        <div className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3 w-64" />
            </div>
            <Skeleton className="h-8 w-56 rounded-lg" />
          </div>
          <FilterBarSkeleton />
          <SkeletonCard className="p-4">
            <Skeleton className="h-3 w-40 mb-5" />
            <SkeletonRows rows={8} avatar="square" />
          </SkeletonCard>
        </div>
      );
    case 'ACCOUNT':
      return (
        <div className="space-y-6">
          <SkeletonCard>
            <div className="flex items-center gap-4">
              <Skeleton className="w-16 h-16 rounded-2xl shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3 w-72" />
              </div>
              <Skeleton className="h-10 w-28 hidden sm:block" />
            </div>
          </SkeletonCard>
          <SkeletonCard>
            <Skeleton className="h-4 w-40 mb-5" />
            <Skeleton className="h-48 w-full" />
          </SkeletonCard>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <SkeletonCard className="lg:col-span-8">
              <Skeleton className="h-4 w-36 mb-5" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            </SkeletonCard>
            <SkeletonCard className="lg:col-span-4">
              <Skeleton className="h-4 w-32 mb-5" />
              <SkeletonRows rows={3} avatar="square" />
            </SkeletonCard>
          </div>
        </div>
      );
    case 'HOME':
    default:
      return <HomeSkeleton />;
  }
};

/** Período e patch, no formato do `PeriodPatchFilter`. */
const FilterBarSkeleton: React.FC = () => (
  <div className="flex flex-wrap items-center gap-3" aria-hidden>
    <Skeleton className="h-8 w-72 rounded-lg" />
    <Skeleton className="h-8 w-36 rounded-lg" />
  </div>
);

/** O cartão da lista de partidas. Também é o da seção Partidas quando ela busca a primeira página. */
export const MatchListSkeleton: React.FC = () => (
  <SkeletonCard>
    <Skeleton className="h-5 w-56 mb-5" />
    <SkeletonRows rows={8} />
  </SkeletonCard>
);
