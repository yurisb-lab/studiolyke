# Bibliotecas e licenças

Regra do projeto: só MIT, Apache 2.0, BSD, ISC, Boost e OFL (fontes). Nada de GPL ou AGPL.

## Usadas pelo app (carregadas do CDN jsDelivr, versão fixa)

| Biblioteca | Versão | Licença | Para que serve | Desde |
| --- | --- | --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) (com OrbitControls e SVGLoader) | 0.187.0 | MIT | Visualizador 3D, giro/zoom/arrasto; abrir desenho SVG na Oficina (v0.1.88, carregado só quando usado) | v0.0.1 |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) (simplificador em WASM) | 1.3.0 | MIT | Malha leve da tela e "simplificar ao abrir" | v0.0.1 |
| [JSZip](https://github.com/Stuk/jszip) | 3.10.2 | MIT **ou** GPL-3.0, à escolha. **Usada pela opção MIT.** Inclui o pako (MIT). | Abrir o 3MF (que é um ZIP) | v0.0.1 |
| [earcut](https://github.com/mapbox/earcut) | 3.0.2 | ISC | Triangular a tampa plana do recorte pela cor | v0.0.6 |
| [Draco](https://github.com/google/draco) (decodificador em WASM, o que vem junto com o three.js 0.187.0) | 1.5.x (do three 0.187.0) | Apache 2.0 | Abrir GLB comprimido com Draco (carregado só quando o arquivo pede) | v0.0.11 |
| meshoptimizer (decodificador `meshopt_decoder.mjs`) | 1.3.0 | MIT | Abrir GLB comprimido com meshopt (EXT_meshopt_compression) | v0.0.11 |
| [manifold-3d](https://github.com/elalish/manifold) (WASM) | 3.5.5 | Apache 2.0 | União das partes no conserto forte; corte com degrau e rabo de andorinha (v0.1.26) e rebaixo da tala (v0.1.27); cores e degraus dos Mapas (Mapas v0.0.4) e capas da água e do verde (Mapas v0.0.5) (carregada só quando usada) | v0.1.7 |
| [opentype.js](https://github.com/opentypejs/opentype.js) | 1.3.4 | MIT | Ler as fontes do chaveiro (Balcão); letras do "© OpenStreetMap" no fundo do relevo (Mapas v0.0.5) | Balcão v0.0.1 |
| [clipper2-ts](https://github.com/countertype/clipper2-ts) (port do Clipper2 de Angus Johnson) | 3.0.0 | Boost (BSL-1.0) | União das letras, contorno (borda) e furos do chaveiro (Balcão); linhas dos rios (Mapas v0.0.5) e das ruas, ferrovia e trilhas (Mapas v0.0.6) nos Mapas | Balcão v0.0.1 |
| [Firebase JS SDK](https://github.com/firebase/firebase-js-sdk) (só o app e o login; traz junto o idb, ISC, e o tslib, 0BSD) | 13.5.1 | Apache 2.0 | Entrar com o Google para ter os modelos em todos os aparelhos (Personalização). O banco (Firestore) é chamado direto, sem biblioteca | Personalização v0.0.2 |
| [Leaflet](https://github.com/Leaflet/Leaflet) (JS e CSS) | 1.9.4 | BSD-2-Clause | O mapa para escolher o lugar (Mapas) | Mapas v0.0.1 |

## Dados e serviços de mapa (Mapas)

Chamados direto do navegador, só quando o Yuri escolhe um lugar. Grátis, sem chave e sem cadastro; o crédito aparece na tela, como as licenças pedem.

| Serviço | Licença dos dados | Para que serve | Desde |
| --- | --- | --- | --- |
| Ladrilhos do [OpenStreetMap](https://www.openstreetmap.org/copyright) (`tile.openstreetmap.org`) | ODbL (dados) e CC BY-SA (desenho), crédito "© OpenStreetMap" | O mapa de fundo | Mapas v0.0.1 |
| [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) (`overpass-api.de`, reserva `overpass.private.coffee`) com dados do [OpenStreetMap](https://www.openstreetmap.org/copyright) | Dados ODbL, crédito "© colaboradores do OpenStreetMap" (no rodapé e, se o Yuri quiser, gravado no fundo da peça); uma consulta por área, só ao gerar | Açudes, lagoas, rios e áreas verdes (Mapas v0.0.5); ruas, estradas, ferrovia e trilhas (Mapas v0.0.6) | Mapas v0.0.5 |
| [Nominatim](https://nominatim.org) (`nominatim.openstreetmap.org`) | ODbL, crédito "© OpenStreetMap"; no máximo 1 busca por segundo, só quando o Yuri aperta Buscar | Buscar o lugar pelo nome | Mapas v0.0.1 |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) da Mapzen na AWS (`s3.amazonaws.com/elevation-tiles-prod`, formato terrarium) | Dados abertos (SRTM, GMTED, ETOPO1 e outros, domínio público ou com crédito); crédito "Terrain Tiles (Mapzen e AWS)" no rodapé | As alturas do relevo, só ao apertar "Gerar relevo" | Mapas v0.0.2 |

## Fontes do Balcão (guardadas no app, em `assets/fontes/`)

As 12 primeiras vêm do repositório [google/fonts](https://github.com/google/fonts); as 24 do Balcão v0.0.20, do Google Fonts (com o texto da licença tirado do pacote Fontsource de cada uma). A licença de cada uma está em `assets/fontes/licencas/`. A OFL permite usar as fontes em produtos vendidos (o chaveiro impresso) e guardar junto com o app; só não deixa vender a fonte sozinha.

| Fonte | Licença |
| --- | --- |
| Pacifico, Lobster, Kaushan Script, Grand Hotel, Titan One, Lilita One, Sniglet, Righteous, Bebas Neue, Anton | SIL Open Font License 1.1 (OFL) |
| Desde o Balcão v0.0.20: Leckerli One, Cookie, Damion, Galada, Oleo Script, Sansita Swashed, Baloo 2, Fredoka, Bubblegum Sans, DynaPuff, Chango, Boogaloo, Oswald, Passion One, Alfa Slab One, Bungee, Bangers, Press Start 2P, Creepster, Black Ops One, Cinzel Decorative, Graduate | SIL Open Font License 1.1 (OFL) |
| Desde o Balcão v0.0.23: Modak (só o alfabeto latino, 120 KB) e Bevan, do repositório google/fonts | SIL Open Font License 1.1 (OFL) |
| Desde o Balcão v0.0.38: Londrina Solid (Black), do repositório google/fonts | SIL Open Font License 1.1 (OFL) |
| Desde o Balcão v0.0.37: Cherry Bomb One (só o alfabeto latino) e Keania One, do repositório google/fonts | SIL Open Font License 1.1 (OFL) |
| Desde o Balcão v0.0.45: Saira Stencil One; desde a v0.0.46: Comic Neue (Bold) e Princess Sofia, do repositório google/fonts | SIL Open Font License 1.1 (OFL) |
| Chewy, Luckiest Guy; desde o Balcão v0.0.20: Yellowtail, Permanent Marker | Apache 2.0 |

## Letra da interface (guardada no app, em `assets/fontes/app/`)

| Fonte | Licença | Para que serve | Desde |
| --- | --- | --- | --- |
| [Archivo](https://github.com/Omnibus-Type/Archivo) (variável: peso 100–900, largura 62–125 %; só o alfabeto latino com acentos, 88 KB, tirada do Google Fonts) | SIL Open Font License 1.1 (OFL), em `assets/fontes/licencas/archivo-OFL.txt` | Letra de todos os apps (bloco 1.13b) | v0.1.22 |

Os ícones dos botões (`js/base/ui/icones.js`) foram desenhados para o app; nenhum veio de pacote de ícones.

Para gravar o 3MF o app usa o compressor que já vem no navegador (`CompressionStream`), sem biblioteca nova.

## Usadas só nos testes automáticos (não vão para o app)

| Ferramenta | Versão | Licença |
| --- | --- | --- |
| Playwright | 1.63.0 | Apache 2.0 |
| three, meshoptimizer, jszip, earcut, manifold-3d, opentype.js, clipper2-ts, leaflet (mesmas versões acima, servidas do `node_modules` nos testes) | — | ver acima |
| [draco3d](https://www.npmjs.com/package/draco3d) (codificador, para gerar o GLB comprimido dos testes) | 1.5.7 | Apache 2.0 |

O pacote npm do manifold-3d traz junto, só para a linha de comando dele, o gltf-transform (MIT) e o sharp (Apache 2.0), que instala os binários do libvips (LGPL-3.0). Nenhum deles é usado pelos testes nem pelo app: ficam só no `node_modules` da máquina que roda os testes (fora do repositório). O app carrega do CDN apenas `manifold.js` e `manifold.wasm` (Apache 2.0).

## Previstas para as próximas etapas

three-mesh-bvh (MIT), polylabel (ISC), three-gpu-pathtracer (MIT).

O Bambu Studio (AGPL) foi usado só como programa, para fatiar e conferir os 3MF exportados; nenhum código dele está no app.

A membrana do recorte pela cor (`js/oficina/nucleo/membrana.js`, etapa 1.6) e o recorte (`js/oficina/ops/recortar.js`) foram escritos do zero; o split3mf serviu só de ideia.

O corte por plano, os pinos e o pôr de pé (`js/oficina/ops/cortar.js`, `js/oficina/ops/por-de-pe.js`, `js/oficina/nucleo/corte.js`, etapa 1.7) também foram escritos do zero, sem biblioteca nova: a tampa usa a mesma membrana (earcut) e os furos são montados direto, sem booleana. O corte do Bambu Studio e do PrusaSlicer (AGPL) não foi olhado nem copiado.

O conserto da malha (`js/oficina/nucleo/reparo.js`, `js/oficina/nucleo/diagnostico.js`, `js/oficina/ops/consertar.js`, etapa 1.11a) foi escrito do zero, sem biblioteca nova (os furos planos usam o earcut; os curvos, a mesma membrana da etapa 1.6). O reparo do Bambu Studio, do PrusaSlicer e do admesh (AGPL/GPL) não foi olhado nem copiado.
Na etapa 1.11c1, o refazer por voxels (`js/oficina/nucleo/fundir.js`: dentro/fora, distância na faixa da superfície e tetraedros) e a passagem da pintura para a malha nova (`js/oficina/ops/fundir.js`) foram escritos do zero; o manifold-3d só faz a união. O alisar a superfície (`js/oficina/nucleo/alisar.js`, etapa 1.11c2) também foi escrito do zero. O alisar a linha do corte (`js/oficina/ops/linha-corte.js`, etapa 1.11c3) também foi escrito do zero. Na etapa 2.5b, o perfil da emenda (`js/oficina/ops/emenda-perfil.js`) e a ida e volta da malha com a pintura (`js/oficina/ops/booleana.js`) foram escritos do zero; o manifold-3d só faz a interseção e a subtração. A tala (`js/oficina/ops/tala.js`, etapa 2.5c) também foi escrita do zero.
Na etapa 1.11b, a proposta de partes (`js/oficina/nucleo/partes.js`), a espessura das folhas (`js/oficina/nucleo/folhas.js`) e o mapa de espessura (`js/oficina/nucleo/espessura.js`) também foram escritos do zero, sem biblioteca nova.

A leitura e a gravação da pintura do Bambu (`js/base/io/pintura-bambu.js`, etapa 1.3) foram escritas do zero a partir do formato do arquivo (a árvore de subdivisão em hexadecimal). Nenhum código do Bambu Studio nem do PrusaSlicer (ambos AGPL) foi copiado.

Os leitores de GLB/glTF, OBJ com cor e PLY (`js/base/io/gltf.js`, `js/base/io/obj.js`, `js/base/io/ply.js`) e a leitura da cor da textura (`js/base/textura.js`, `js/base/cor-suave.js`, etapa 1.9) e a divisão na linha da cor com a pintura (`js/oficina/nucleo/selecao-suave.js`, `js/oficina/ops/pintar.js`, etapas 1.9b e 1.9c) foram escritos do zero a partir das especificações públicas (glTF 2.0 da Khronos, OBJ/MTL, PLY), sem usar o GLTFLoader do three.js: assim a malha vai direto para os arrays compactos, sem uma segunda cópia.

A configuração de projeto usada nos 3MF de modelos que não vieram do Bambu (`assets/presets/projeto-a1.json`) é a do próprio Yuri, tirada de um 3MF dele (Bambu Lab A1, bico 0,4 mm); são só ajustes, sem código.

O chaveiro do Balcão (`js/balcao/chaveiro.js`), o texto em contornos (`js/base/formas2d.js`) e a extrusão dos contornos (`js/base/extrudar.js`, etapa 4.1a) foram escritos do zero; o opentype.js só lê a fonte, o Clipper2 faz a união, a borda e os furos, e o earcut triangula a tampa. O `clipper2-js` 1.2.4 (Boost) foi testado e descartado: errava os cantos do contorno.

A aba Criar (formas, folha de desenho, peça girada, recipiente, bordas e vazados: `js/base/camadas.js`, `tracado.js`, `girar.js`, `vazados.js` e `js/oficina/secoes/folha.js`) foi escrita do zero, e também as tampas, roscas, dobradiças, formas livres, deformações e medidas com nome (`js/base/formas3d/encaixes.js`, `livres.js`, `js/base/deformar.js`, `nomes.js`). O manifold-3d faz a conta dos sólidos e a grade da treliça. O SVGLoader só lê o arquivo SVG; as camadas de cor são do app, com o Clipper2.

Ferramentas de referência como BumpMesh/stlTexturizer e three-slicer (AGPL) servem só de inspiração: nenhum código delas é copiado.
