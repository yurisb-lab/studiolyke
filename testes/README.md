# Testes automáticos

- `unidade/` — testes rápidos no Node: leitores de STL/OBJ/3MF, **3MF ida e volta** (`3mf-ida-volta.test.mjs`: abrir, exportar e reabrir sem perder objetos, partes, filamentos, placas nem pintura), simplificação, PWA e versões das bibliotecas, **pintura do Bambu** (`pintura.test.mjs`: formato, pedaços da pintura fina, trocar/apagar cor, smile ida e volta letra por letra, malha da tela por cor), **histórico e projetos** (`historico.test.mjs`: desfazer/refazer, desfazer reabrindo o original, editar passo antigo, projeto salvo, arquivo `.lyke`) e **seleção** (`selecao.test.mjs`: vizinhança, varinha por cor/ângulo/casca, faces visíveis, laço, somar/tirar, crescer/encolher, contorno da pintura fina) e **recortar pela cor** (`recortar.test.mjs`: membrana, peças fechadas, volumes, área de cada cor, faixa, manchas, casquinha, receita, 3MF ida e volta, pernas e tênis do smile). **corte básico** (`cortar.test.mjs`: corte num anel de vértices e fora dele, plano inclinado, pintura fina cortada, peça oca, pinos, "3 partes", "caber na A1", comandos, prévia da seção, plano perto da cor, pôr de pé, 3MF ida e volta, smile e arco). **Cor suave** (`cor-leitores.test.mjs`: GLB/glTF com cor, textura, Draco e meshopt, OBJ com cor e com MTL + imagem, PLY; `cor-selecao.test.mjs`: varinha com tolerância e contorno exato; `cor-pintar.test.mjs`: dividir na linha da cor, pintar, separar, recortar e o 3MF com os filamentos; `cor-operacoes.test.mjs`: a cor acompanha cortar, recortar, separar, pôr de pé, simplificar e o tamanho; os modelos coloridos vêm de `modelos-cor.mjs`, e o PNG dos testes de `png.mjs`). **Placas** (`placas.test.mjs`: grade do Bambu conferida no arco e no smile, lugar livre, nova/remover/mudar de placa, desfazer, 3MF ida e volta). **Peças** (`pecas.test.mjs`: mover, girar, mudar o tamanho, espelhar e deitar com desfazer exato, pintura e cor suave pelo 3MF, peças grudadas, excluir, duplicar, renomear, avisos da mesa, gramas e receitas). Os modelos do recorte e do corte (perna com sapato pintado, boneco inclinado) vêm de `modelos-recorte.mjs`.
- `navegador/rodar.mjs` — abre o app no Chromium e simula os aparelhos de teste (PC de 4 GB, tablet, Galaxy S23 Ultra, aparelho fraco), com gestos de toque. Exporta 3MF pelo botão, pelo Ctrl+E e pela barra do celular e confere o arquivo baixado. Também confere a navegação da câmera (giro em volta do ponto tocado, toque duplo, enquadrar a seleção, "achar a peça") e as placas (criar, remover, mudar a peça de placa, a malha da tela andando junto) e o modo Peças (escolher, arrastar com mouse e dedo, setas, campos, copiar/colar, duplicar, excluir, renomear). Salva capturas de tela e os 3MF exportados em `testes/resultados/`.
- `gerar-modelos.mjs` — cria os modelos de teste em `testes/gerados/` (inclusive um STL de 1 milhão de triângulos e um projeto do Bambu completo, `projeto-bambu.3mf`).
- `modelos/` — arquivos de referência do Yuri (smile, arco…). **Todo arquivo .stl/.obj/.3mf/.glb/.gltf/.ply/.zip colocado aqui é aberto automaticamente pelo teste do navegador.**

Rodar: `npm install` e depois `npm test`. Para rodar só uma parte do teste do navegador: `SO="histórico" node testes/navegador/rodar.mjs` (o nome da seção, ou um pedaço dele).

## Conferência no Bambu Studio de verdade (fora do `npm test`)

**Pintura fina (v0.0.3):** o Yuri abriu `modelos/conferencia_pintura.3mf` no Bambu Studio 02.08.02.61 do PC (28/11/2026). O desenho bateu com o do app: F azul em cima legível (ao contrário no cubo espelhado), triângulo azul na frente com a ponta no centro e cantinho bege em cima à esquerda (à direita no espelhado). Isso confirma as divisões de 1, 2 e 3 lados, a ordem dos filhos e o lado especial.

Na etapa 1.2 os 3MF exportados também foram fatiados no Bambu Studio 02.08.02.61 para Linux (linha de comando `--slice 0`), comparando gramas por filamento e por placa com o arquivo original. Isso não faz parte do `npm test` (o Bambu tem ~230 MB e licença AGPL; só é usado como ferramenta, sem copiar código).

Resultado na v0.0.2 (gramas por placa, filamento entre parênteses):

| Modelo | Original | Exportado pelo app |
| --- | --- | --- |
| Smile, placa 1 / 2 / 3 | 69,05 (2) · 26,81 (2) + 73,52 (4) · 15,19 (4) | igual |
| Arco, placas 1 a 9 | 157,16 · 159,71 · 154,24 · 66,28 · 67,19 · 67,53 · 67,18 · 66,27 · 236,85 | igual |

O tempo estimado varia um pouco a cada fatiamento **do mesmo arquivo** (no arco, até ~2% entre duas fatiadas do original), então o tempo não serve para comparar; os gramas, sim.

