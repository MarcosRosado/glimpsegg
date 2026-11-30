import { useEffect, useState } from 'react';
import type { ItemBuildTable, MatchupTable } from '../utils/metaTables';

export interface MetaTables {
  matchups: MatchupTable | null;
  items: ItemBuildTable | null;
}

/**
 * As tabelas de meta de `src/data/`, carregadas sob demanda.
 *
 * O `import()` dinâmico vira um pedaço separado do bundle: só quem abre a aba de coaching
 * paga os ~770 KB, e uma vez só por sessão (a promessa fica no módulo). Sem rede: os
 * arquivos vão dentro do app, gerados por `npm run meta:refresh` (`scripts/collect-matchups.cjs`
 * e `scripts/build-item-table.cjs`). Falha de carga devolve `null`, e as regras que dependem
 * da tabela não disparam — nunca há fallback.
 *
 * A tabela de compras NÃO passou no aceite da Fase 5 (2026-11-30) e está no app por decisão
 * do dono, rotulada "em teste" na tela (`CoachingInsightsTab`).
 */
let pending: Promise<MetaTables> | null = null;

function loadMetaTables(): Promise<MetaTables> {
  if (!pending) {
    pending = Promise.all([
      import('../data/matchups.json').then((m) => m.default as unknown as MatchupTable).catch(() => null),
      import('../data/itemBuilds.json').then((m) => m.default as unknown as ItemBuildTable).catch(() => null),
    ]).then(([matchups, items]) => ({ matchups, items }));
  }
  return pending;
}

export function useMetaTables(): MetaTables | null {
  const [tables, setTables] = useState<MetaTables | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadMetaTables().then((t) => {
      if (!cancelled) setTables(t);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return tables;
}
