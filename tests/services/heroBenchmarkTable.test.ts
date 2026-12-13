import { afterEach, describe, it, expect, vi } from 'vitest';
import { fetchHeroBenchmarkTable } from '../../src/services/openDotaProfile';
import { statsCacheKey, writeStatsCache } from '../../src/services/statsCache';
import playerFixture from '../../src/services/__fixtures__/opendota-player.json';
import noDataFixture from '../../src/services/__fixtures__/opendota-benchmarks-no-data.json';

/**
 * `fetchHeroBenchmarkTable` sobre respostas REAIS: a tabela de um heroi com dado (Meepo, da
 * fixture do perfil) e a de um heroi que a OpenDota ainda nao agregou (todo `value` null). Pelo
 * caminho do Electron (`window.api.openDotaFetch`), o unico que roda em node sem `fetch` real.
 */
const good = (playerFixture as any).benchmarks['82'];
const empty = (noDataFixture as any).result;

function stubOpenDota(...responses: unknown[]) {
  const openDotaFetch = vi.fn();
  for (const data of responses) openDotaFetch.mockResolvedValueOnce({ success: true, status: 200, data: { result: data } });
  vi.stubGlobal('window', { api: { openDotaFetch } });
  return openDotaFetch;
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchHeroBenchmarkTable', () => {
  it('tabela sem dado volta null e nao entra no cache; a boa, quando chega, entra', async () => {
    // Id que nenhum outro teste usa: o cache em memoria do statsCache dura o arquivo inteiro.
    const hero = 9150;
    const call = stubOpenDota(empty, good);
    expect(await fetchHeroBenchmarkTable(hero)).toBeNull();
    // A segunda consulta vai de novo a rede: a resposta vazia nao ficou 7 dias no cache.
    expect(await fetchHeroBenchmarkTable(hero)).toEqual(good);
    expect(call).toHaveBeenCalledTimes(2);
    // A boa ficou: a terceira nao consulta.
    expect(await fetchHeroBenchmarkTable(hero)).toEqual(good);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('tabela vazia gravada no cache por versao anterior (sem a guarda) é ignorada', async () => {
    const hero = 9151;
    writeStatsCache(statsCacheKey(['od-benchmarks', hero]), empty);
    const call = stubOpenDota(good);
    expect(await fetchHeroBenchmarkTable(hero)).toEqual(good);
    expect(call).toHaveBeenCalledTimes(1);
  });
});
