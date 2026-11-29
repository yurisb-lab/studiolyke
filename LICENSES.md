# Bibliotecas e licenças

Regra do projeto: só MIT, Apache 2.0, BSD, ISC, Boost e OFL (fontes). Nada de GPL ou AGPL.

## Usadas pelo app (carregadas do CDN jsDelivr, versão fixa)

| Biblioteca | Versão | Licença | Para que serve | Desde |
| --- | --- | --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) (com OrbitControls) | 0.187.0 | MIT | Visualizador 3D, giro/zoom/arrasto | v0.0.1 |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) (simplificador em WASM) | 1.3.0 | MIT | Malha leve da tela e "simplificar ao abrir" | v0.0.1 |
| [JSZip](https://github.com/Stuk/jszip) | 3.10.2 | MIT **ou** GPL-3.0, à escolha. **Usada pela opção MIT.** Inclui o pako (MIT). | Abrir o 3MF (que é um ZIP) | v0.0.1 |
| [earcut](https://github.com/mapbox/earcut) | 3.0.2 | ISC | Triangular a tampa plana do recorte pela cor | v0.0.6 |

Para gravar o 3MF o app usa o compressor que já vem no navegador (`CompressionStream`), sem biblioteca nova.

## Usadas só nos testes automáticos (não vão para o app)

| Ferramenta | Versão | Licença |
| --- | --- | --- |
| Playwright | 1.63.0 | Apache 2.0 |
| three, meshoptimizer, jszip, earcut (mesmas versões acima, servidas do `node_modules` nos testes) | — | ver acima |

## Previstas para as próximas etapas

three-mesh-bvh (MIT), manifold-3d (Apache 2.0), Clipper2 (Boost), polylabel (ISC), opentype.js (MIT), three-gpu-pathtracer (MIT).

O Bambu Studio (AGPL) foi usado só como programa, para fatiar e conferir os 3MF exportados; nenhum código dele está no app.

A membrana do recorte pela cor (`js/core/membrana.js`, etapa 1.6) e o recorte (`js/ops/recortar.js`) foram escritos do zero; o split3mf serviu só de ideia.

O corte por plano, os pinos e o pôr de pé (`js/ops/cortar.js`, `js/ops/por-de-pe.js`, `js/core/corte.js`, etapa 1.7) também foram escritos do zero, sem biblioteca nova: a tampa usa a mesma membrana (earcut) e os furos são montados direto, sem booleana. O corte do Bambu Studio e do PrusaSlicer (AGPL) não foi olhado nem copiado.

A leitura e a gravação da pintura do Bambu (`js/io/pintura-bambu.js`, etapa 1.3) foram escritas do zero a partir do formato do arquivo (a árvore de subdivisão em hexadecimal). Nenhum código do Bambu Studio nem do PrusaSlicer (ambos AGPL) foi copiado.

Ferramentas de referência como BumpMesh/stlTexturizer e three-slicer (AGPL) servem só de inspiração: nenhum código delas é copiado.
