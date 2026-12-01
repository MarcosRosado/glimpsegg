# tools/

Ferramentas de **uso manual**, com interface, que rodam fora do app. Nada aqui vai para o
bundle nem para o instalador (o `files` do `electron-builder` só leva `dist/`, `electron/` e o
ícone) nem passa pelo `tsc` ou pelo vitest. A diferença para `scripts/`: lá mora o que roda
sozinho e imprime número; aqui, o que precisa de olho e mão.

## `minimap-calibration/` — calibragem do minimapa

| Arquivo | O que é |
| --- | --- |
| `index.html` | A ferramenta. Abre direto do disco (`file://`), sem servidor nem build |
| `build-wards.cjs` | Gera `wards.js` a partir da coleta (`.gabarito/matches/`) |
| `wards.js` | **Gerado.** A nuvem de wards reais de um patch, agregada por célula (`[x, y, quantas]`, sem partida nem jogador) |

**Para que serve.** `MAP_IMAGE_INSET` (`src/constants/mapGeometry.ts`) diz onde as células
64..192 da API caem dentro de `public/minimap.png`. Arte nova invalida o número, mesmo com o
mesmo tamanho de imagem — foi o que aconteceu na 7.42 (2026-11-30): mesma moldura, outro
enquadramento.

**Como usar (arte nova):**

1. Trocar `public/minimap.png` pela arte nova, ou carregá-la em "Outra arte" sem trocar ainda.
2. `node tools/minimap-calibration/build-wards.cjs --patch <patch>` — wards do patch da arte,
   que precisa ter partidas na coleta.
3. Se a moldura preta da arte mudou, medir (`magick arte.png -bordercolor black -border 1
   -fuzz 6% -trim info:`) e trocar `ART` no `index.html`.
4. Abrir `tools/minimap-calibration/index.html` no navegador. Marcar as duas runas de
   **bounty** e depois as de **poder** com a lupa (clicar ou arrastar nela move em fração de
   pixel; setas 0,25 px). Se o patch moveu um spot de runa, corrigir a célula na lista.
5. Afinar a escala em "Setas movem a nuvem" até as concentrações de wards caírem nas rampas,
   nas bordas de high ground e na margem do rio, com **fora da arte** perto de 0%.
6. "Copiar resultado" e levar o bloco para `MAP_IMAGE_INSET` (e `MAP_LANDMARKS`, se mudou);
   atualizar o `OLD` do `index.html` para o valor novo; rodar
   `npx vitest run tests/utils/minimapCoords.test.ts` e ajustar a trava de span dele.

**Por que a nuvem de wards, e não só as runas.** As quatro runas ficam a menos de 40 células
do centro e a API arredonda posição em passos de 2 células: 1 a 2 células de erro nelas viram
~5% de escala nas bordas. Na 7.42, a calibragem só por runas punha 0,5% das wards na moldura
preta; a afinada pela nuvem, 0,018%.

**Armadilhas.**

- `wards.js` é script, não JSON, de propósito: `fetch()` não funciona em página aberta do
  disco. Não "simplificar" para `fetch('wards.json')`.
- A página guarda as âncoras e a afinação no `localStorage` do navegador. Para recomeçar numa
  arte nova: "Recomeçar" e "Zerar afinação".
- `OLD` no `index.html` é cópia de `MAP_IMAGE_INSET`: só serve de ponto de partida e de
  comparação na saída, mas fica errado em silêncio se não for atualizado junto.
- Automatizar já foi tentado e falhou (registro SIFT da arte nova contra a antiga; encaixe da
  densidade de wards contra pixels escuros) — detalhes no comentário de `MAP_IMAGE_INSET`.

Ver também: [../CLAUDE.md](../CLAUDE.md) · [../public/CLAUDE.md](../public/CLAUDE.md) ·
[../src/constants/CLAUDE.md](../src/constants/CLAUDE.md) ·
[docs/PATCH-CHECKLIST.md](../docs/PATCH-CHECKLIST.md)
