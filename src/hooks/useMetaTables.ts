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
 * paga os ~340 KB, e uma vez só por sessão (a promessa fica no módulo). Sem rede: o arquivo
 * vai dentro do app, gerado por `scripts/collect-matchups.cjs`. Falha de carga devolve
 * `null`, e as regras que dependem dele não disparam — nunca há fallback.
 *
 * `items` fica `null` de propósito: a tabela de compras (`scripts/build-item-table.cjs`)
 * NÃO passou no aceite da Fase 5 em 2026-11-30 e mora em `.gabarito/`, fora do app. Quando
 * passar, ela entra em `src/data/` e é carregada aqui, ao lado dos confrontos.
 */
let pending: Promise<MetaTables> | null = null;

function loadMetaTables(): Promise<MetaTables> {
  if (!pending) {
    pending = import('../data/matchups.json')
      .then((m) => m.default as unknown as MatchupTable)
      .catch(() => null)
      .then((matchups) => ({ matchups, items: null }));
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
