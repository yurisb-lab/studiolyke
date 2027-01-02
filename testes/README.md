# Testes automáticos

- `unidade/` — testes rápidos no Node: leitores de STL/OBJ/3MF, **3MF ida e volta** (`3mf-ida-volta.test.mjs`: abrir, exportar e reabrir sem perder objetos, partes, filamentos, placas nem pintura), simplificação, PWA e versões das bibliotecas, **pintura do Bambu** (`pintura.test.mjs`: formato, pedaços da pintura fina, trocar/apagar cor, smile ida e volta letra por letra, malha da tela por cor), **histórico e projetos** (`historico.test.mjs`: desfazer/refazer, desfazer reabrindo o original, editar passo antigo, projeto salvo, arquivo `.lyke`) e **seleção** (`selecao.test.mjs`: vizinhança, varinha por cor/ângulo/casca, faces visíveis, laço, somar/tirar, crescer/encolher, contorno da pintura fina) e **recortar pela cor** (`recortar.test.mjs`: membrana, peças fechadas, volumes, área de cada cor, faixa, manchas, casquinha, receita, 3MF ida e volta, pernas e tênis do smile). **corte básico** (`cortar.test.mjs`: corte num anel de vértices e fora dele, plano inclinado, pintura fina cortada, peça oca, pinos, **biscoito em arco** (folga medida em volta da lente, cola no fundo, parede, direção comprida, dois na face comprida, menor ou pino quando não cabe, plano inclinado, peça com furo), **painel de conectores** (lista à mão movida, trocada, girada, com um a mais e vazia; motivos fora/parede/raso/encosta; dois planos), **tamanho depois do corte** (150 % igual a cortar a peça já grande, biscoito com as mesmas medidas, tamanho acumulado, conectores à mão acompanhando a face), "3 partes", "caber na A1", comandos, prévia da seção, plano perto da cor, pôr de pé, 3MF ida e volta, smile e arco). **Sugestões de corte e separar isto** (`sugestoes.test.mjs`: área da seção, pescoço e cintura do boneco redondo, cilindro sem sugestão, boneco inclinado, cortar nas marcadas, smile e arco rápidos, cabeça marcada, perna da calça cortada só no contorno, receita igual, parte presa e ponto longe, 3MF ida e volta, só a frente pintada). **Dividir para caber na A1** (`divisao.test.mjs`: mesa útil de 252 mm, caber na diagonal, peça que já cabe e girar para caber, barra de 600 mm em 2 partes, arco em U, placa com furos deitada em 4, ordem de montagem, cores da prévia, receita igual, plano só na metade certa, arco A2 2× e smile 4× fechados, na mesa, com as cores e 3MF ida e volta). **Número das partes** (`numeros-emenda.test.mjs`: algarismos de traço reto sem ilhas, barra de 400 mm com o mapa "1 ↔ 2", as duas faces com o mesmo par espelhado, volume tirado = área × 0,4 mm e nada muda com a gravação desligada, receita igual e 3MF ida e volta, face pequena demais sem número e com aviso, "Ver montada" volta cada parte ao lugar e recusa parte espelhada ou mudada de tamanho; no `divisao.test.mjs`, o smile 4× com todas as emendas gravadas e os conectores do mapa somando os do corte). **Perfis de folga** (`perfis-folga.test.mjs`: Multifila e Voolt3D, perfil por filamento do AMS, pelo nome e misturado, mudanças e limites, guardar e ler, folga na receita do corte, **placa de teste**: 5 colunas, malha fechada sem conserto, largura de cada rasgo e furo, números em relevo, 3MF ida e volta). **Cor suave** (`cor-leitores.test.mjs`: GLB/glTF com cor, textura, Draco e meshopt, OBJ com cor e com MTL + imagem, PLY; `cor-selecao.test.mjs`: varinha com tolerância e contorno exato; `cor-pintar.test.mjs`: dividir na linha da cor, pintar, separar, recortar e o 3MF com os filamentos; `cor-operacoes.test.mjs`: a cor acompanha cortar, recortar, separar, pôr de pé, simplificar e o tamanho; os modelos coloridos vêm de `modelos-cor.mjs`, e o PNG dos testes de `png.mjs`). **Placas** (`placas.test.mjs`: grade do Bambu conferida no arco e no smile, lugar livre, nova/remover/mudar de placa, desfazer, 3MF ida e volta). **Peças** (`pecas.test.mjs`: mover, girar, mudar o tamanho, espelhar e deitar com desfazer exato, pintura e cor suave pelo 3MF, peças grudadas, excluir, duplicar, renomear, avisos da mesa, gramas e receitas). **Organizar** (`organizar.test.mjs`: juntar e separar com a pintura, cascas, adicionar outro modelo, ordem/nome/arrumar placas, .lyke com o modelo adicionado). **Consertar malha** (`consertar.test.mjs`: furos, sem fundo, faces viradas, avesso, oca, pontos e triângulos repetidos, sujeira, leque, pedaços cortados pelo gerador, pintura igual depois de desvirar, 3MF ida e volta, tripo_convert e cartoon boy; os modelos estragados de propósito vêm de `modelos-reparo.mjs`). **Partes e espessura** (`partes-espessura.test.mjs`: folhas nos três lados, capa, folha pintada, proposta de partes do boneco picado com peças de fora, receita, 3MF ida e volta, mapa de espessura em placas finas, cascas sobrepostas e nos modelos de referência). **Conserto forte** (`fundir.test.mjs`: cores por parte, união de cubos que se atravessam, pintura fina igual, voxels em peça que atravessa ela mesma, cartoon boy pela união e por voxels, receita e 3MF ida e volta). **Alisar** (`alisar.test.mjs`: ruído, volume, limite, quinas, pintura igual, só na seleção, pontos repetidos, cartoon boy). **Linha do corte** (`linha-corte.test.mjs`: escadinha alisada dentro da faixa, face de encaixe lisa e reta, peças fechadas e volume igual, reta que não cabe, laço numa cor só, limites da faixa, receita antiga e nova, 3MF ida e volta). Os modelos do recorte e do corte (perna com sapato pintado, boneco inclinado) vêm de `modelos-recorte.mjs`. **Balcão** (`balcao.test.mjs`: formas 2D, extrusão fechada (pontos alinhados, furo encostando), as 12 fontes com acento, as 12 fontes × 5 furos com malha fechada, base inteira e parede do furo, medida pelo comprimento, traços finos e engrossar, letras embutidas, nome de mesa, 3MF com 2 partes).
- `navegador/rodar.mjs` — abre o app no Chromium e simula os aparelhos de teste (PC de 4 GB, tablet, Galaxy S23 Ultra, aparelho fraco), com gestos de toque. Exporta 3MF pelo botão, pelo Ctrl+E e pela barra do celular e confere o arquivo baixado. Também confere a navegação da câmera (giro em volta do ponto tocado, toque duplo, enquadrar a seleção, "achar a peça") e as placas (criar, remover, mudar a peça de placa, a malha da tela andando junto) e o modo Peças (escolher, arrastar com mouse e dedo, setas, campos, copiar/colar, duplicar, excluir, renomear, girar pelas argolas e com dois dedos, tamanho, deitar, espelhar) e a organização (adicionar modelo, juntar, separar, esconder, placas, arrumar, medir, .lyke em outro navegador) e o Balcão (chaveiro no PC e no S23 Ultra, exportar, abrir na Oficina, sem internet) e o painel de conectores depois do corte (escolher, arrastar com mouse e dedo, girar, trocar tipo e tamanho, tirar, pôr, automático, desfazer/refazer, tamanho 150 % e 100 % refazendo o corte) e os perfis de folga (pelo filamento, ligar filamento, cortar com a folga do perfil, refazer os cortes, guardar, abrir a placa de teste, escolher qual encaixou, exportar) e o "Caber na A1" (prévia com números, só deitadas, dividir, placas, desfazer, girar para caber, S23; número nas emendas ligado, mapa de montagem, números sobre as partes, "Ver montada" e voltar, no S23 pelo botão da barra) e as sugestões de corte e o "Separar isto" (sugerir, marcar, cortar, desfazer, ajustar; pincel com mouse, tamanho e círculo; no S23 a S Pen no ar, pressão e dedo pintando) e o conserto da malha (aviso ao abrir, marcas, antes/depois, aplicar, aviso ao exportar, proposta de partes com uma peça de fora, folha com espessura e lado, mapa de espessura). Salva capturas de tela e os 3MF exportados em `testes/resultados/`.
- `trocar-cor.test.mjs` (etapa 3.2b): trocar cor no corpo, na pintura, na seleção e no modelo colorido, desfazer exato e 3MF ida e volta.
- `pincel-cor.test.mjs` (bloco 3.1): borda lisa, borracha, quinas, balde, espelho, desfazer exato e 3MF ida e volta; no navegador, `SO="pintar"`.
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

## Encaixar peças (etapa 2.10)

- `modelos-encontros.mjs`: peças simples com medida conhecida (caixa, cilindro, bola).
- `unidade/encontros.test.mjs`: quem entra, quanto, direção, parede, presa, solta, aberta, posição de montagem; e os dois bonecos de `modelos/` (Patrick e cartoon boy), par a par.
- `unidade/encaixar-pecas.test.mjs`: o encaixe (2.10b): peças fechadas, sem invasão, folga, saída reta, chanfro, profundidade, cores, receita repetida, 3MF ida e volta e o Patrick.
- `unidade/encaixar-pino-tamanho.test.mjs`: a 2.10c: pino, parede fina, partes soltas, 1 metro exato, e o tamanho a 80 % e 120 % (com o Patrick).
- Navegador: `SO=encaixar node testes/navegador/rodar.mjs` (PC de 4 GB e S23; `SO="encaixar pino"` roda só a 2.10c).

## Caixa labirinto (Balcão, bloco P)

- `unidade/labirinto-pote.test.mjs`: torno, labirinto (um caminho só, número que repete, dificuldade), pote fechado e sem suporte, pino andando pelo caminho e paredes que seguram.
- `unidade/labirinto-caixa.test.mjs`: capa, nome, folga, anel de teste, placas por cor, ajustes do Bambu, 3MF ida e volta, solução, e a capa cruzada com o pote (manifold-3d) em todo o caminho.
- Navegador: `SO="plano: caixa" node testes/navegador/rodar.mjs`.

## Luminária (Balcão, bloco P)

- `unidade/luminaria.test.mjs`: cada desenho em cada formato fechado, no tamanho e sem suporte, boca e aba do encaixe, espessura da parede, avisos, anel de teste e 3MF ida e volta.
- Navegador: `SO="plano: luminária" node testes/navegador/rodar.mjs`.

## Não perder trabalho (etapa 1.14a)

- `unidade/nao-perder-trabalho.test.mjs`: rascunho e pontos de restauração por aba, limpeza que respeita as outras abas (com travas de mentira), número fixo das peças, foto do histórico.
- Navegador: `SO="não perder" node testes/navegador/rodar.mjs` (duas abas, arquivo ruim e worker que cai no PC e no S23, peças escondidas e copiadas, textura, arquivo do disco trocado).

## Balcão: guardados, letras e listas (etapa 1.14c)

- `unidade/balcao-guardados.test.mjs`: mesmo nome, Desfazer, emoji e coração nas 12 fontes, lista do WhatsApp.
- Navegador: `SO="balcão: pedidos"`.

## Mapas e internet ruim (etapa 1.14d)

- `unidade/rede.test.mjs`: limite de tempo, Cancelar, outro servidor, borda do relevo. `unidade/pwa.test.mjs`: o que fica guardado.
- Navegador: `SO="mapas: internet ruim"` e `SO="versão nova"` (servidor que trava e que troca de versão).

## Atalhos (etapa 1.14b)

- `unidade/atalhos.test.mjs`: de quem é a tecla, do atalho ou do controle com o foco. Navegador: `SO="atalhos"`.

## Leitura de arquivos (etapa 1.14e)

- `unidade/leitura-arquivos.test.mjs`: cores padrão do 3MF, cor 0 a 255 no OBJ, números inválidos, arquivos pela metade e a foto do 3MF. Navegador: `SO="leitura"`.

## Dividir boneco (bloco 7.1)

- `modelos-boneco.mjs`: o boneco de formas simples e os de `modelos/` juntados numa peça só. `cortar-boneco-comum.mjs`: as conferências do corte.
- `unidade/boneco.test.mjs`: achar as partes (7.1a).
- `unidade/cortar-boneco.test.mjs`: cortar com pinos (7.1b): partes fechadas, parede de 1,2 mm, reserva, nomes, fatia de teste, receita repetida, folga, conectores à mão, tamanho e 3MF ida e volta. `cortar-boneco-modelos.test.mjs`: o mesmo no smile (com a pintura), no cartoon boy e no Patrick.
- Navegador: `SO=boneco node testes/navegador/rodar.mjs` (`SO=cortar-boneco` roda só o corte).

## Base para os pés (3.6)

- `unidade/base-pes.test.mjs`: formatos, graus até tombar, rebaixo com folga sem bater na peça, nome em outra cor, pino e fio, tamanho pedido, 3MF ida e volta e os bonecos de `modelos/`. O passo do "Preparar boneco" está em `preparo.test.mjs`.
- Navegador: `SO="base para os pés"` (PC de 4 GB e S23).
- `unidade/low-poly.test.mjs`: número de facetas, peça fechada, medida e volume de antes, cor trocando na quina, degradê, mosaico, aramado, varinha, peça oca, 3MF ida e volta e os bonecos de `modelos/`.
- Navegador: `SO="low poly"` (PC de 4 GB e S23).
- `unidade/textura.test.mjs`: desenhos, relevo fechado em cada um, pé, cortes e encaixes lisos, parede que sobra, rampa sem suporte, cor, adesivo por cima de outra textura, foto, 3MF ida e volta, girar e crescer, e a placa de amostras.
- Navegador: `SO="textura em relevo no PC"` e `SO="textura em relevo no S23"`.

## Economizar (bloco E1)

- `unidade/economizar.test.mjs`: fatias de cubo e esfera, gramas e tempo perto da abelha e do arco fatiados, regras das sugestões (nunca iluminação, nunca menos de 2 paredes, suporte, camada, purga), textos.
- `unidade/economizar-gravar.test.mjs`: 3MF novo ida e volta com a geometria e a pintura iguais, só os ajustes escolhidos mudados, iluminação fora de todos os cantos, STL com o perfil da A1.
- Navegador: `SO="economizar"` (PC de 4 GB e S23: abrir, trocar o uso, marcar, baixar, resumo, abrir na Oficina).
