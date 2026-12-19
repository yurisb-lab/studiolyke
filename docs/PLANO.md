# Fatiador L.Y.K.E 3D — plano do app

Nov 24, 2026 · @Yuri

## Visão geral

Um app web próprio, no GitHub Pages, para dividir, conectar, pintar, texturizar e fotografar peças 3D e exportar 3MF pronto para o Bambu Studio (A1 + AMS). Ele junta num só lugar o que hoje está espalhado em split3mf, BumpMesh, geradores de chaveiro e conversores de imagem.

Por que fazer o próprio: liberdade total para pintar e dividir qualquer modelo, inclusive personagens, e funções pensadas para a L.Y.K.E 3D (chaveiros, lote de nomes, custo, fotos de venda).

**Decisões já tomadas**

- Código escrito do zero, em JS puro, sem nada em AGPL. As ferramentas de referência servem só de inspiração.
- Tudo roda no navegador, sem servidor; os arquivos nunca saem do computador.
- Fatiamento continua no Bambu Studio; o app não gera G-code.
- Saída principal: 3MF multipartes, com pintura e filamento por parte.
- Venda de peças de personagens licenciados: checar a licença de cada modelo antes de vender; uso pessoal é livre.

## Ferramentas de referência

Seis ferramentas foram avaliadas; cinco viram inspiração para módulos e uma ficou de fora.

| Ferramenta | O que faz | O que aproveitar | Veredito |
| --- | --- | --- | --- |
| [split3mf](https://split3mf.com/) | Separa 3MF pintado por cor, corta por plano ou desenho, conectores automáticos | Ideia central de separar por cor mantendo a pintura | Base dos módulos de corte, cor e conectores. Corrigir a seleção que pega o branco de baixo e perde o contorno |
| [BumpMesh](https://github.com/CNCKitchen/stlTexturizer) | Texturas de relevo (displacement) no navegador; 96 texturas, 7 projeções, máscaras | Fluxo de textura, exclusão automática da face da mesa, subdivisão adaptativa | Vira o módulo de textura, escrito do zero (o original é AGPL) |
| [3D Keychain Generator](https://madegooddesigns.com/?p=139806) | Chaveiro com nome, fontes livres, 3MF em 2 cores | opentype.js (MIT) + Google Fonts (OFL), troca de cor por altura | Módulo de chaveiros, prioridade alta |
| [ContainerCAD](https://containercad.com/) | Recipientes que preenchem uma gaveta, com folgas calculadas | Partir da medida do espaço; matemática de folgas entre módulos | Módulo de geradores, prioridade média |
| Conversores STL → imagem ([exemplo](https://www.printready3d.com/convert/stl-to-png)) | PNG transparente, ângulo e fundo | Base para fotos de venda | Módulo Estúdio, bem mais completo |
| [three-slicer](https://socket.dev/npm/package/three-slicer) | Fatiador OrcaSlicer em WASM | — | Fora: AGPL, versão 0.1, depende de React e repete o Bambu Studio |

Também avaliada depois: a [STLAI](https://get.stlflix.com/launch-stlai/). As ferramentas de edição (texto, furo para cordão, redimensionar, trocar partes, proporções, pose) viram o Kit de personagem; a geração por IA a partir de foto e os modelos da biblioteca deles ficam fora.

E o [Terrain 6](https://makerworld.com/en/crowdfunding/294-terrain-6-make-a-puzzle-of-anywhere), quebra-cabeça topográfico de qualquer lugar, pago por geração: vira o módulo Terreno, escrito do zero com dados de relevo abertos.

E o [TOPO.mapper](https://makerworld.com/en/models/2272481-topo-mapper-print-every-place-on-earth), gratuito no navegador: mapas e relevo com prédios, ruas, água e áreas verdes em 3MF multipartes. Suas camadas de mapa entram no módulo Terreno; até lá, dá para usar o próprio TOPO.mapper e trazer o 3MF para o app.

## Arquitetura e base técnica

O coração do app é um **histórico de operações**, como num CAD: cada corte, conector, pintura ou texto é um passo editável. Mudar um passo antigo refaz tudo dali para frente sem perder pintura nem textura.

**Ordem fixa na exportação:** importar → pintar → texturizar → cortar → conectores → texto e logo → simplificar → exportar 3MF. A textura vem antes do corte para o padrão continuar entre as partes.

**A seleção é peça central:** a mesma região selecionada serve para pintar, separar, cortar, texturizar ou proteger.

| Peça | Uso | Licença |
| --- | --- | --- |
| three.js | Visualização 3D e renders | MIT |
| three-mesh-bvh | Clique, pincel, "só visível", mapa de espessura | MIT |
| manifold-3d (WASM) | Cortes, uniões e subtrações; leva a identidade de cada triângulo, o que preserva a pintura | Apache 2.0 |
| Clipper2 + polylabel | Seções 2D e posição dos conectores | Boost / ISC |
| JSZip | Ler e gravar 3MF | MIT |
| opentype.js | Fontes dos chaveiros e textos | MIT |
| three-gpu-pathtracer | Render realista no Estúdio | MIT |

- **Desempenho:** contas pesadas em Web Workers; malha simplificada só para a visualização.
- **Dados:** projetos e perfis (folgas, filamentos, preços) salvos no navegador (IndexedDB); funciona offline como PWA.
- **Publicação:** `index.html` + alguns módulos JS, com bibliotecas pelo CDN, enviados pela interface web do GitHub, sem terminal.

## Modo leve (PC de 4 GB)

O app é construído para rodar num PC de 4 GB de RAM desde a fase 1; isso é regra de projeto, não um ajuste posterior.

**Regras de memória**

- **Malha leve na tela:** a visualização usa uma versão simplificada; a malha completa fica só no processamento e na exportação.
- **Uma cópia só da malha** em memória, em arrays compactos, passada ao worker sem duplicar.
- **Histórico guarda receitas, não modelos:** cada passo salva só os parâmetros; pontos de restauração vão para o disco (IndexedDB).
- **Uma parte por vez:** depois de dividir, processa e exporta parte por parte, liberando memória entre elas.
- **Textura só visual na prévia;** o relevo real é gerado no final, parte por parte.
- **Pintura em arrays compactos** por triângulo, nunca objetos soltos.

**Na tela**

- Liga sozinho quando o navegador indica pouca memória, e pode ser ligado ou desligado à mão.
- Sem sombras nem oclusão de ambiente; resolução de tela reduzida; render realista desativado.
- Medidor de memória no canto da tela.
- Ao abrir um modelo, estima a memória necessária e sugere simplificar antes de começar.

**Dicas de uso:** fechar o Bambu Studio enquanto usa o app e deixar poucas abas abertas.

Modo turbo no Google Colab (pacote de trabalho processado no notebook) fica como opção para decidir depois, só para trabalhos pesados.

## Responsivo e preparado para depois

O app funciona no computador, no tablet e no celular desde a fase 1, e já nasce com a base pronta para senha e sincronização, que ficam desligadas por enquanto.

**Responsivo (fase 1)**

- Computador: ferramentas à esquerda, propriedades à direita. Tablet: painéis em gavetas. Celular: peça em tela cheia, barra de ferramentas embaixo e opções em folha deslizante, com botões grandes.
- Toque: um dedo gira, pinça dá zoom, dois dedos arrastam; toque rápido usa a varinha; segurar abre o menu; pincel com dedo ou caneta.
- O modo leve e os avisos dependem da memória e da placa de vídeo medidas no aparelho, não do tipo de aparelho: o Galaxy S23 Ultra do Yuri tem mais memória que o PC dele e deve rodar tudo, inclusive operações pesadas. Só aparelhos fracos recebem o aviso "melhor em outro aparelho". Aparelhos de teste: o PC de 4 GB e o S23 Ultra no Chrome. S Pen: pressão no pincel e prévia do pincel ao passar a caneta sobre a tela.
- Instalável como app (PWA) na tela inicial.

**Para depois (não implementar agora; só deixar a base pronta)**

- **Acesso só do Yuri:** publicar pelo Cloudflare Pages com repositório privado e Cloudflare Access na frente (código de uso único no e-mail, plano gratuito). Base: o app usa só caminhos relativos e não depende do endereço do GitHub Pages, para trocar de hospedagem sem mudar código. Nunca fazer "senha" em JavaScript no próprio app.
- **Arquivos no Google Drive:** pasta "Fatiador L.Y.K.E" com projetos, 3MFs, modelos da casa, perfis de folga e preços, sincronizada entre PC e celular, com a permissão `drive.file` (só os arquivos do app). Base: toda gravação passa por uma camada de armazenamento única, hoje só local (IndexedDB), para depois ligar o Drive sem mexer no resto. O ID de cliente do Google fica num arquivo de configuração, vazio por enquanto.
- Firebase Storage descartado: exige plano Blaze (pagamento por uso).

## Divisão em apps (decidida com o Yuri em 14/12/2026)

O sistema fica grande demais para uma tela só. Por isso o Fatiador vira **quatro apps no mesmo site**, com uma **base comum**. Cada app tem a própria tela, a própria versão e as próprias fases. Todos ficam no mesmo endereço (caminhos relativos), instalados como um PWA só, com uma **tela inicial** para escolher o app.

| App | Para que serve | Módulos |
| --- | --- | --- |
| **Oficina** | Editar uma peça que já existe (Bambu, Tripo, Meshy, GLB ou o 3MF que vem do chat): consertar, selecionar, pintar, cortar, conectar, texturizar | 1 Seleção, 2 Cor, 3 Corte, 4 Conectores, 5 Textura, 8 Personagens, 11 Low poly; também consertar malha (bloco 1.11), conferir suporte e guia de montagem |
| **Mapas** | Escolher um lugar e gerar o relevo | 13 Terreno: relevo, camadas do mapa, quebra-cabeça, quadro do "primeiro lar", rota do Strava |
| **Balcão** | Pedidos rápidos: preencher campos e sair o 3MF, sem mexer em malha; bom para o celular | 6 Chaveiros, 7 Geradores, 12 Modelos da casa; recebe os pacotes de modelo criados no chat (fachada, logo) |
| **Estúdio** | Fotos de venda e prova digital de qualquer 3MF | 9 Estúdio |

A parte pesada (consertar, fundir por voxels, cortar) fica na Oficina, porque usa a mesma peça aberta, o mesmo histórico e a mesma seleção. O que muda é que ela passa a **carregar só quando é usada**: quem só move e exporta não carrega o conserto forte (bom para o PC de 4 GB).

**Base comum** (escrita uma vez, usada pelos quatro): abrir e gravar 3MF/STL/OBJ/GLB/PLY, pintura do Bambu, filamentos do AMS, a **mesa** (mover, girar, tamanho, placas da A1, arrumar, mesa cheia), visualizador 3D e gestos, histórico de receitas, projetos e camada de armazenamento, modo leve e medidor de memória, visual (botões, gavetas, folha do celular). Depois entram nela: perfis de folga (conectores, caixas, quebra-cabeça), texto e fontes (chaveiro, texto na Oficina, nome na bandeja do mapa), biblioteca de ornamentos (placas e quadros) e as regras fixas da L.Y.K.E (slot 1 do AMS = preto, slot 4 = branco; sem suporte; ímã 8×3 com furo Ø8,3 × 3,2 mm).

**Como os apps conversam:** pelo 3MF, sempre, e por uma **caixa de entrada** na camada de armazenamento: "Abrir na Oficina" ou "Mandar para o Estúdio" leva a peça de um app para outro sem baixar nem subir arquivo (mesmo site = mesmo armazenamento do navegador). Quando o Google Drive entrar, vale para os quatro.

**O que fica fora do app:**

- **Criação no chat do Claude:** fachadas a partir de foto, logo fiel a partir de foto e a primeira versão de cada produto continuam pelas skills (modelagem-3d-lyke, fachadas-lyke, logo-fiel-lyke). Elas dependem de julgamento (o que é relevo, o que simplificar para o bico 0,4, simetria) que um app sem IA não tem. Regra: **cada produto custa IA uma vez só**; o chat entrega o 3MF e o pacote de modelo, e as variações (tamanho, nome, ímã, quadro, lote) saem no app.
- **Preço e custo:** ficam na **Calculadora 3D** (calc3d), que já existe. O app entrega o tempo e os gramas por cor para ela.
- **Clientes e pedidos:** ficam no **CRM**.

## Módulos e funções

Treze módulos, ligados pelo histórico e pelo sistema de seleção, repartidos entre os quatro apps (o app de cada um vem no título).

### 1. Seleção (estilo Photoshop) — Oficina

- **Varinha mágica 3D** por cor, por ângulo (tolerância em graus) ou por casca; opção Contíguo; Shift soma, Alt subtrai.
- **Só faces visíveis** ligado por padrão: nunca pega o que está escondido dentro da peça.
- Laço, retângulo e pincel de seleção; expandir, contrair, suavizar borda, inverter.
- Seleções salvas com nome ("olhos", "base").
- Contorno animado na borda e contador de área em cm².
- Atalhos: W varinha, L laço, B pincel, G balde, I conta-gotas, \[ \] tamanho, Ctrl+Shift+I inverter, Ctrl+D desmarcar.

### 2. Cor e pintura — Oficina

- **Decodificar a pintura do Bambu:** cada triângulo pintado vira os sub-triângulos reais, para o contorno do sorriso existir na malha.
- **Separar por cor como incrustação:** a região vira uma camada de profundidade *d* (1 a 1,2 mm), cortada pelo corpo original; o branco ganha só um rebaixo.
- Direção pelas normais (peças curvas) ou por eixo (peças planas); modo por casca para olhos que são corpos separados.
- Pincel com tamanho em mm e borda lisa, pincel que gruda nas quinas, balde, espelho, conta-gotas, substituir cor.
- Paleta com os filamentos reais e aviso acima de 4 cores (AMS).
- Textura → AMS: modelo GLB/OBJ texturizado vira 3MF pintado em até 4 cores.
- Otimizador de purga e modo marchetaria (pintura vira peças que se encaixam).

### 3. Corte — Oficina

- **Clique e corte:** clica na peça, o plano aparece alinhado; rodinha move, Enter corta.
- **Sugestões automáticas** nos pontos estreitos (pescoço, cintura, base).
- **Separar isto:** pinta uma região e o app acha o melhor plano.
- **Faca:** riscar reto, em degrau ou curva livre na tela.
- **Por comando:** "3 partes iguais", "Z = 40 mm", "caber na A1", "frente e trás".
- Pela fronteira de cor; divisão automática otimizada para a mesa da A1.
- **Dividir automático** (pedido pelo Yuri em 03/12/2026): um botão analisa a peça, corta por cor e por tamanho, põe os conectores e reparte nas placas, sempre com prévia antes de cortar. Segue uma **receita de divisão** que o Yuri cria e salva (detalhes na etapa 2.6).
- Prévia ao vivo da seção, alertas de lascas e ilhas, atalhos X/Y/Z, R e Shift.
- Depois: cada parte deita sozinha pela face cortada, vista explodida, corte editável no histórico.

**Pôr de pé** (modo do corte): acha as solas, nivela o modelo pelo plano que toca as duas, corta o mínimo para ficar firme e mostra a estabilidade pelo centro de massa e o ângulo até tombar. O desenho da sola pode ser removido, mantido num corte raso, virar cor para o AMS ou gravação de 0,4 mm; sem cortar, há base unindo os pés ou furo para peso.

### 4. Conectores — Oficina

- Painel **"Conectores desta emenda"** abre logo após cada corte, já com sugestão.
- **Biscoito em arco** (prioridade): solto e impresso deitado, ou lingueta integrada; profundidade com reservatório de cola de 0,3 a 0,5 mm, folga de 0,15 a 0,2 mm, canaletas para a cola, chanfro na entrada, biscoitos extras na placa.
- Outros tipos: pino, rabo de andorinha, baioneta, rosca, snap-fit, ímã, parafuso ou inserto, degrau de sobreposição, tala por trás, articulações.
- Posicionamento automático na área útil da seção, vários ao longo de emendas longas, encaixe à prova de erro.
- Parede mínima de 1,2 mm; se não couber, sugere tala.
- Perfis de folga por filamento com peça de teste; prévia em raio-X; "usar em todos os cortes".

### 5. Textura (no lugar do BumpMesh) — Oficina

- Texturas procedurais (madeira, pedra, couro, tecido, grip, hexágono, escamas), fotos próprias como relevo e monograma L.Y.K.E.
- Projeções triplanar, caixa, cilíndrica, esférica, planar e modo adesivo.
- Máscara por cor, por parte, por ângulo e pincel; exclusão automática da face da mesa, cortes, conectores e textos.
- Camadas com modos de mistura; profundidade em mm limitada pela espessura; modo sem suporte; aviso de detalhe menor que o bico.
- Prévia na placa de vídeo; malha real só na exportação; placa de amostras numeradas para a feira.

### 6. Chaveiros e personalização — Balcão (o texto e a argola aplicados num modelo qualquer ficam na Oficina)

- Nome com contorno automático, borda ajustável e fontes livres.
- Logo PNG/SVG para chaveiro de 2 a 4 cores; QR code, ímã, abridor, clicker, textura no fundo.
- **Lote:** lista de nomes vira placa cheia ou um arquivo por criança.
- Texto em relevo sobre superfície curva, argola ou furo para cordão em qualquer modelo, base com nome, carimbo L.Y.K.E embaixo.
- **Medalhas** (ideia de 26/11/2026): medalhas de corrida em lote para eventos, igrejas e escolas (duas cores, passagem para a fita de cetim) e medalha pequena com logo e cordão, como brinde de marca.
- Logo vinda da skill logo-fiel-lyke (SVG já limpo) vira chaveiro ou medalha em lote.
- Preço: tempo e gramas por cor vão para a Calculadora 3D (o preço não é refeito no app).

### 7. Geradores — Balcão

- Organizadores de gaveta, caixas com tampa deslizante ou de encaixe, divisórias, etiqueta em relevo, expositores para a feira.
- **Caixa de coração "eu te amo"** (porta-bombom) com tampa de letras em relevo, versão própria com frase ou nome (ideia de 26/11/2026).
- **Casa térrea e sobrado com medidas ajustáveis** (como o prédio paramétrico da skill fachadas-lyke): corpo em pé numa cor, telhado e janelas encaixados em outra, sem troca de cor camada a camada.
- **Árvore de palavras** (arte vazada, pedida pelo Yuri em 17/12/2026; bloco 4.5): árvore da vida com galhos e folhas naturais, palavras e nomes da família pendurados nos galhos, copa solta ou com aro, coração no tronco, nome na base; peça única, impressa deitada, com base de encaixe justo.

### 8. Personagens — Oficina

- **Kit de personagem:** pino de pescoço padrão L.Y.K.E (junta de bola com medida fixa), cabeças e acessórios trocáveis, corpos base próprios.
- Ajuste de proporções por região (alongar, engrossar ou encurtar braços e pernas) e pose simples girando as partes nas juntas.
- Segmentação automática por anatomia (cabeça, tronco, braços).
- Articulações: junta de bola e dobradiça no lugar do corte.
- Cortes não planos e oco com nervuras e furo de dreno.
- Geração por IA a partir de foto fica fora do app; usar STLAI ou outro serviço só para essa etapa.

### 9. Estúdio (fotos de venda) — Estúdio

- Render com as cores do 3MF e materiais de filamento (fosco, silk, metalizado, translúcido).
- Linhas de camada simuladas, presets de luz de estúdio, modo foto realista.
- Fundos, mockups (parede, mochila, prateleira, mão), formatos 1:1, 4:5 e 9:16.
- Marca d'água L.Y.K.E + WhatsApp, card de catálogo com preço, grade de variações de cor.
- Giro 360° em vídeo ou GIF, vista explodida animada.
- **Prova digital** para o cliente aprovar antes de imprimir, inclusive em lote.
- Fotos prontas para o Catálogo L.Y.K.E 3D (página já existente no Claude).

### 10. Produção — repartida

- Arranjo automático nas placas da A1, inclusive para pedidos de muitas unidades, e mesa cheia com faixa para a torre de limpeza (**base comum**, a mesa).
- Custo: estimativa rápida pelo volume e leitura do 3MF já fatiado pelo Bambu (gramas e tempo exatos), enviados para a Calculadora 3D (**Balcão**).
- Guia de montagem em PDF com numeração das partes (**Oficina**).
- **Conferir suporte** (regra do Yuri: toda peça imprime sem suporte; nada virado para baixo mais deitado que 45°, fora a mesa), mapa de balanço e orientação automática (**Oficina**). (O reparo de malha e o mapa de espessura subiram para o bloco 1.11.)

### 11. Estilizar (low poly) — Oficina

- Reduz qualquer modelo a 100 a 5.000 faces planas, mantendo silhueta, simetria e detalhes protegidos com a varinha.
- Estilos: facetado clássico, triângulos uniformes, cristal e aramado (com checagem de espessura das hastes).
- Cor por faceta para o AMS: degradê por altura, mosaico com a paleta ou por região; a troca de cor cai na aresta.
- Base plana ou pedestal com nome; mais tarde, estilo voxel.
- Usa o mesmo simplificador do modo leve, então deixa o modelo mais leve.

### 12. Biblioteca de modelos da casa — Balcão

- Os produtos fixos da L.Y.K.E viram modelos com campos editáveis: nome, frase, tamanho, cores, fonte.
- **Cada produto custa IA uma vez só:** é criado numa conversa com o Claude, que entrega o 3MF e o pacote de modelo para o app; as variações saem no app, sem IA.
- Cada modelo guarda as medidas e folgas testadas, as cores padrão e o preço.
- Primeiros modelos: chaveiro com nome, miçanga de letra, passador, placa de versículo com moldura 21×21, quadro de palavra vazada, ímã 5×5, polaroid, porta-photocard e caixas.
- Ideias de 26/11/2026 (planilha "Ideias de produtos 3D"): **ornamentos para as placas** (borboleta, pombo, cruz, laço, cordão de três dobras, data), **porta-foto de 3 fotos "FAMÍLIA"** (com versão de Natal), **quadro luminoso com versículo em espiral** (vazado, com passagem para LED), **quadro de camisa** 12×18 (time local ou camisa genérica; sem escudo e patrocinador de marca registrada).
- **Fachadas e logos feitas no chat** chegam como pacote de modelo: a fachada vira ímã de geladeira, quadro emoldurado ou miniatura, em vários tamanhos e com a faixa do nome editável, sem gastar IA de novo.
- Importar e exportar modelos, com cópia de segurança no repositório do GitHub.

### 13. Terreno (quebra-cabeça topográfico) — Mapas

- Escolher um lugar no mapa (busca, retângulo, círculo ou contorno de município) e gerar o relevo real.
- Relevo do [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles), gratuito e sem chave, com crédito obrigatório; resolução de cerca de 12 a 30 m, então funciona melhor para serras, litoral e regiões.
- Ajustes: tamanho em mm, exagero vertical, espessura da base, nível do mar.
- Quebra-cabeça por curvas de nível, clássico com encaixe sobre o relevo, ou misto, usando os perfis de folga.
- Cores: sólida, por altitude (cada peça de uma cor só, sem purga) ou por imagem de satélite reduzida a 4 cores; para vender, só imagens com licença comercial.
- Molduras retangular, quadrada, circular ou hexagonal; bandeja com rebaixo, nome do lugar, coordenadas e seta do norte.
- Produtos: Serra de Maranguape, litoral de Fortaleza, Jericoacoara, Chapada do Araripe, Morro do Careca, quebra-cabeças para escolas e presentes personalizados.

**Camadas do mapa** (inspiradas no TOPO.mapper)

- Do OpenStreetMap, com crédito: prédios em relevo, ruas, rios, água e áreas verdes, cada camada como uma parte separada no 3MF, com sua cor no AMS.
- Prédios com a altura do mapa ou estimada, apoiados no terreno, com prioridade para marcos como igrejas e praças.
- Litoral fechado corretamente em baías e ilhas; mar plano em azul.
- Filtro automático de detalhes menores do que o bico imprime; exagero do relevo de 10 a 500%.
- Marcador de ponto (coração ou pino) num local escolhido.
- **Rota do Strava** (arquivo GPX) em vermelho sobre o relevo, em hexágono, com distância, tempo e elevação na borda (ideia de 26/11/2026).
- Saída 2D opcional: pôster de curvas de nível em PNG ou SVG.

**Produto novo:** quadro de mapa em relevo dentro da moldura padrão 21×21, com o local do casamento ou da casa marcado.

## Fases de desenvolvimento

Oito fases. A fase 1 resolve as maiores frustrações com o split3mf, e as fases 2 e 3 (divisão, conectores e cor) vêm antes dos chaveiros, por serem a prioridade.

Com a divisão em apps (14/12/2026), cada fase pertence a um app. Antes da fase 2 entra o **bloco 1.12, arrumação em apps**. As fases da Oficina continuam a numeração de hoje (v0.2, v0.3…); Mapas, Balcão e Estúdio ganham versão própria quando começarem (v0.0.1 de cada um). Como os apps são separados, uma fase do Balcão, do Estúdio ou do Mapas pode ser adiantada sem esperar as fases da Oficina, quando o Yuri pedir.

| Fase | App | O que entra | Já serve para |
| --- | --- | --- | --- |
| 1. Fundação | Oficina e base comum | Modo leve como regra; histórico de operações; abrir e exportar 3MF com a pintura do Bambu decodificada; seleção (varinha, laço, só visível, seleções salvas); recortar pela cor; corte por clique e por comando; pôr de pé; separar por cor como incrustação; cor suave (modelos coloridos e varinha com tolerância); arrumar a mesa; consertar malha (Meshy, Tripo) | Separar olhos e sorriso sem pegar o branco; cortes simples; separar modelos com cor suave; usar modelos de IA sem consertar fora do app |
| 2. Divisão e conectores | Oficina | Painel de conectores; biscoito em arco e pino; perfis de folga; sugestões automáticas e "separar isto"; divisão otimizada para a A1 com numeração; rabo de andorinha, ímã, degrau e tala; dividir automático com receitas | Peças grandes como o arco montadas com cola e encaixe |
| 3. Cor | Oficina | Pincel inteligente, espelho, substituir cor, paleta; textura → AMS; otimizador de purga; marchetaria | Colorir qualquer modelo e economizar filamento |
| 4. Chaveiros, Biblioteca e Estúdio básico | Balcão, Estúdio (low poly na Oficina) | Nome com contorno, logo, lote de nomes, QR, ímã e furo para cordão, medalhas, tempo e gramas para a Calculadora 3D; biblioteca de modelos da casa (pacote de modelo vindo do chat); low poly com cor por faceta; PNG transparente, luz, marca d'água, formatos do Instagram, prova digital | Pedidos repetidos sem gastar IA; vender e mandar prova ao cliente |
| 5. Textura | Oficina | Procedurais, projeções, máscara por cor, camadas, limite por espessura, modo sem suporte, placa de amostras | Grip, madeira e pedra nos produtos |
| 6. Geradores e Mapas | Balcão, Mapas | Caixas, organizadores, divisórias, expositores, vasos low poly, caixa de coração, casa térrea e sobrado; Terreno (quebra-cabeça topográfico, primeiro lar, rota do Strava) | Embalagens e estrutura da feira |
| 7. Personagens | Oficina | Kit de personagem (pino de pescoço padrão, troca de partes, proporções, pose); segmentação por anatomia, articulações, faca com curva livre, oco com nervuras | Colecionáveis divididos e articulados |
| 8. Produção + Estúdio avançado | Oficina, Balcão, Estúdio | Arranjo nas placas, custo pelo 3MF fatiado, guia de montagem; render realista, mockups, giro 360°, card de catálogo | Produção em lote e catálogo profissional |

## Plano de implementação

A implementação anda em etapas pequenas, cada uma com uma entrega testável no seu PC e na A1. A primeira versão útil (v0.1) sai ao fim da fase 1.

### Onde estamos e próximo passo *(atualizado em 19/12/2026)*

- **Bloco M1 (Relevo, app Mapas) completo** a pedido do Yuri (19/12/2026, "Faca relevo" e "Comece"): M1a escolher o lugar (Mapas v0.0.1), M1b gerar o relevo (v0.0.2) e M1c exportar, contorno do município e guardados (v0.0.3). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: Serra de Maranguape → Gerar relevo → ajustes → Exportar 3MF → abrir no Bambu Studio (sem aviso, fechada, na placa); buscar Maranguape → Contorno → gerar e exportar; guardar e reabrir; Abrir na Oficina. Depois, imprimir um relevo pequeno. Esperando a conferência e o PR. Os próximos passos dos Mapas (ex.: mar e alturas em cores) só quando ele pedir.

- **Bloco 2.8 (dividir por cor em faixas) completo** a pedido do Yuri (18/12/2026, "faça tudo"): 2.8a endireitar as faixas (v0.1.33) e 2.8b fatiar nas faixas (v0.1.34). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: abrir o 3MF da camisa do Tripo ("Abrir completo"), botão direito (ou segurar) na camisa → Dividir por cor (faixas), conferir os planos, ✂ Fatiar nas faixas, ver as 5 fatias em azul e vermelho com biscoitos, exportar e abrir no Bambu Studio (cada fatia com o filamento dela), Ctrl+Z; e imprimir duas fatias para ver o encaixe. Esperando a conferência e o PR.

- **Árvore de palavras (bloco 4.5), em andamento:** 4.5a (Balcão v0.0.5) e **4.5b (Balcão v0.0.6, palavras nos galhos)** feitas em 17/12/2026. **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: Balcão → Árvore de palavras, digitar nomes, trocar Valores/Família, fonte, tamanho, folhagem e variação, ver os avisos. **Próximo: 4.5c** (aro, coração, nome na base, base de encaixe e 3MF), só quando ele pedir.
- **Última versão:** Oficina v0.1.32 e **Balcão v0.0.6**. **Etapa 2.7 (fatia de teste da emenda) feita** (17/12/2026, v0.1.32): é a última etapa programada da fase 2. **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: dividir o arco ou o smile aumentado, tocar em "Fatia de teste" numa emenda do mapa de montagem, abrir, exportar, **imprimir e colar** as duas fatias. Se encaixar e ficar alinhado, a fase 2 fecha e o app passa para **v0.2**. Antes: **Correção v0.1.28** (17/12/2026, achada na conferência do Yuri): o 3MF de modelos que não vieram do Bambu (placa de teste, STL, OBJ, GLB) sai com a configuração da A1 (antes o Bambu abria "só a geometria", com as peças fora da placa); e separar uma região da cor da própria peça pergunta o filamento da camada (antes ia sozinha para o 1, o preto). **Falta o Yuri conferir:** exportar a placa de teste e abrir no Bambu Studio sem o aviso laranja e com as peças na placa 1; separar o sorriso branco do smile azul e branco e escolher a cor.
- **Conferência do Yuri em 17/12/2026 (roteiro de testes):** parte 1 toda ok (tela inicial e 4 cartões, tema claro/escuro guardado, smile e arco abrindo, gestos, Apps e "Continuar de onde parou", app instalado abrindo sem internet); parte 2 ok (varinha no olho, pincel, desfazer/refazer; falta a S Pen); "Sugerir cortes" no smile azul e branco ok (as duas pernas acima dos tênis e um pulso). Faltam as partes 3 a 7 do roteiro (corte e conectores, Caber na A1, Bambu Studio, Balcão e impressões). **Bloco 2.4 completo** (2.4a dividir para caber na A1 e 2.4b numeração das partes, 17/12/2026); esperando a conferência do Yuri e o PR. **Bloco 1.13 (visual novo e modo claro) completo** (1.13a modo claro e 1.13b visual novo, 16/12/2026), pedido pelo Yuri antes da etapa 2.4; esperando a conferência dele e o PR. **Blocos 2.1, 2.2 e 2.3 completos** (o 2.3 juntado no PR #22). Feitos: fase 1, blocos 1.10 (arrumar a mesa), 1.11 (consertar malha) e 1.12 (arrumação em apps, PR #17 juntado em 16/12/2026). **Bloco 4.1 (chaveiro com nome no Balcão) adiantado a pedido do Yuri e feito** (4.1a e 4.1b).
- **Falta o Yuri conferir o bloco 1.13** no PC de 4 GB e no S23 Ultra: tudo abre claro, o sol troca para o escuro e volta igual ao reabrir, a letra nova aparece (também sem internet, com o app instalado), o carimbo da peça no canto, e cortar, selecionar, pintar e exportar funcionando como antes.
- **Falta o Yuri conferir o bloco 2.3** no PC de 4 GB e no S23 Ultra (com a S Pen): sugerir cortes no smile e no arco, marcar várias e cortar, pincel (B, tamanho, pressão, círculo), "Separar isto" numa perna ou braço, só esse contorno cortado, desfazer.
- **Falta o Yuri conferir o bloco 4.1** no PC de 4 GB e no S23 Ultra: cartão do Balcão, chaveiro com nome nas fontes, furos e cores, letras embutidas, nome de mesa, aviso de traço fino, guardados, exportar e abrir no Bambu Studio, abrir na Oficina, e imprimir um chaveiro de teste (argola, parede do furo, letras na segunda cor). As próximas partes do Balcão (4.2 logo/QR/ímã, 4.3 lote e medalhas, 4.4 modelos da casa) só quando ele pedir.
- **Falta o Yuri conferir o bloco 1.12** no PC de 4 GB e no S23 Ultra: tela inicial com os 4 cartões, Oficina pelo cartão, botão Apps, "Continuar de onde parou", atalho "Oficina" no ícone instalado, e cortar, consertar, alisar, incrustar e desfazer funcionando como antes. Se algo falhar, conserta-se antes de seguir.
- **Falta o Yuri conferir o bloco 2.4** no PC de 4 GB e no S23 Ultra: "Caber na A1" numa peça grande (smile aumentado), dividir, o mapa de montagem ("1 ↔ 2: 1 biscoito"), os números sobre as partes, "Ver montada" e voltar, exportar e conferir no Bambu Studio o número gravado nas duas faces de cada emenda; imprimir uma emenda de teste para ver se o número (0,4 mm) fica legível.
- **Bloco 2.5 completo** (17/12/2026): 2.5a ímã (v0.1.25), 2.5b degrau e rabo de andorinha (v0.1.26) e 2.5c tala (v0.1.27); juntado no PR #25; esperando a conferência do Yuri.
- **Bloco 2.6 completo** (17/12/2026, as três partes de uma vez a pedido do Yuri): 2.6a análise das cores (v0.1.29), 2.6b emendas escondidas (v0.1.30) e 2.6c o botão ✦ Dividir automático com receitas (v0.1.31). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: abrir o smile, tocar em ✦ Dividir automático, ver a lista (tênis → Incrustar), Aplicar tudo, desfazer passo a passo; numa peça aumentada para não caber (smile a 300 %), ver as partes divididas, numeradas e nas placas; salvar uma receita com nome; exportar e abrir no Bambu Studio. **Decisão da v0.2:** passa para v0.2 quando a **fatia de teste** impressa encaixar e colar alinhada (fim da fase 2; o arco inteiro ficou grande demais para imprimir só para testar, decidido com o Yuri em 17/12/2026).
- **Na próxima sessão**, o Claude Code lê este plano, apresenta o plano do bloco e espera o OK do Yuri antes de escrever código.
- **Pendências guardadas (só quando precisar):**
  - Peças, girar e tamanho, organizar e projetos ainda moram em `js/oficina/secoes/`. Vão para `js/base/ui/` quando o segundo app (Balcão ou Mapas) começar.
  - O núcleo do corte ainda carrega ao abrir a Oficina. Separar a parte que a tela usa fora do modo corte (deitar numa face, plano do corte) se a memória no PC de 4 GB voltar a apertar.
  - Mapas e Estúdio aparecem como "em breve" na tela inicial; cada um ganha `mapas.html` ou `estudio.html` e versão própria (v0.0.1) quando o Yuri pedir.

### Como vamos trabalhar

- **O Claude Code escreve e testa o código na nuvem (claude.ai/code)** antes de entregar: testes automáticos de abrir e exportar, malha fechada depois de cada corte, cores preservadas.
- **Você testa no seu PC e imprime** as peças de validação; o retorno decide se a etapa fecha.
- **Publicação sem terminal**, pelo Claude Code na nuvem: cada etapa vira uma branch; você revisa as mudanças, cria o PR e clica em Merge no GitHub. O GitHub Pages atualiza o app sozinho.
- **Um bloco por sessão** do Claude Code (um bloco = uma ou mais etapas pequenas que andam juntas, por exemplo 1.4 + 1.5; as pesadas, como corte e incrustação, ficam sozinhas). Cada etapa continua com a própria versão e os próprios testes; o Yuri testa uma vez no fim do bloco, com um PR só. Este plano fica no repositório como docs/PLANO.md e o CLAUDE.md guarda as regras; no fim de cada etapa o Claude Code marca o que ficou pronto.
- **Versões numeradas** (v0.1, v0.2…) com a lista de mudanças dentro do app; o GitHub guarda as anteriores para voltar se algo der errado. Dentro da fase 1, cada etapa sobe um número (v0.0.1, v0.0.2…) até a v0.1 no fim da fase.

### Estrutura do repositório

| Pasta | O que guarda |
| --- | --- |
| `index.html`, `css/` | Página e visual |
| `js/core/` | Histórico, malha, seleção, controle de memória |
| `js/io/` | Leitura e gravação de 3MF, STL, OBJ e da pintura do Bambu |
| `js/ops/` | Uma operação por arquivo: corte, conectores, incrustação, textura, low poly, chaveiro |
| `js/ui/` | Visualizador, ferramentas, painéis, atalhos |
| `js/oficina/workers/` | Processamento pesado da Oficina fora da tela (cada app terá o seu, se precisar) |
| `assets/` | Fontes livres, presets de textura, logo L.Y.K.E |
| `testes/` | Modelos de referência e testes automáticos |

Depois do bloco 1.12 (arrumação em apps), a estrutura passa a ser:

| Pasta | O que guarda |
| --- | --- |
| `index.html` | Tela inicial: escolher o app |
| `oficina.html`, `mapas.html`, `balcao.html`, `estudio.html` | Uma página por app (as três últimas entram quando cada app começar) |
| `css/base.css`, `css/<app>.css` | Visual comum e o de cada app |
| `js/config.js` | Configurações (versões, bibliotecas, ID do Google vazio) |
| `js/base/` | Base comum: malha, projeto, histórico, armazenamento e caixa de entrada, capacidade e memória, pintura |
| `js/base/io/` | Leitura e gravação de 3MF, STL, OBJ, GLB, PLY e da pintura do Bambu |
| `js/base/mesa/` | Operações da mesa: mover, girar, tamanho, placas, arrumar, juntar e separar, renomear, filamento |
| `js/base/ui/` | Visualizador, gestos, painéis, atalhos, propriedades, painéis de peças e histórico, janela de projetos |
| `js/oficina/` | A Oficina: `app.js` (liga as seções), `estado.js`, `secoes/` (uma por seção da tela), `nucleo/` (seleção, corte, conserto…), `ops/` (cortar, recortar, incrustar, consertar…), `fichas.js` e `padroes.js`, `ui/` (painéis), `workers/` (processamento pesado fora da tela) |
| `js/mapas/`, `js/balcao/`, `js/estudio/` | Cada app novo, quando começar |
| `assets/`, `testes/` | Como antes |

Regra da fronteira: a base comum nunca importa nada de um app; um app só importa da base e de si mesmo (um teste confere).

### Etapa 0 — Preparação

- [ ] Escolher o nome do app e criar o repositório no GitHub, com o Pages ligado.
- [x] Conectar o GitHub no claude.ai/code e subir o CLAUDE.md e o docs/PLANO.md no repositório.
- [x] Separar os arquivos de teste: o boneco smile pintado no Bambu Studio (3MF), o arco rendilhado, um chaveiro de 2 cores e uma figura com peças separadas. *(todos em `testes/modelos/`; em 17/12/2026 o Yuri enviou o chaveiro de 2 cores `Name_Keychain_Font_Basic(2).3mf`, a figura `Minecraft_Bee_All_Parts_Bambu_Studio.3mf` e o `boneco_smile_azul_branco.3mf`)*
- [ ] Anotar o modelo do seu PC e o navegador usado, para calibrar o modo leve.

### Fase 1 — Fundação (sai a v0.1)

1. **Esqueleto e modo leve:** página, visualizador, abrir STL/OBJ/3MF, malha leve na tela, medidor de memória, layout responsivo e gestos de toque. Pronto quando: o arco e o smile abrem no seu PC sem travar. — ✅ **Feita na v0.0.1** (27/11/2026). Testes automáticos passando, inclusive abrindo o arco (1,1 milhão de triângulos, ~1,6 s) e o smile (553 mil, ~1 s) no perfil do PC de 4 GB; falta a confirmação do Yuri no PC e no S23 Ultra de verdade.
2. **3MF ida e volta:** ler objetos, partes e filamentos; exportar no formato do Bambu Studio. Pronto quando: um 3MF reaberto no Bambu fica igual ao original. — ✅ **Feita na v0.0.2** (27/11/2026). Lê objetos, partes, filamentos, placas, ajustes e configurações do projeto; cada parte aparece na cor do filamento, que pode ser trocado na lista; exporta no formato do Bambu (botão, Ctrl+E, barra do celular). A pintura do Bambu já é guardada e regravada igual (ainda sem aparecer na tela). Conferido no Bambu Studio 02.08.02.61 (linha de comando): o smile e o arco exportados dão os mesmos gramas por filamento e por placa que os originais. Falta a confirmação do Yuri no PC e no S23 Ultra.
3. **Pintura do Bambu:** decodificar e regravar a pintura fina. Pronto quando: o smile vai e volta sem perder nenhuma cor. — ✅ **Feita na v0.0.3** (28/11/2026). A pintura aparece na tela com os pedaços reais da pintura fina, mostra a área por cor, troca e apaga cor; o smile volta igual letra por letra (147.643 triângulos pintados, nos dois tênis). O formato foi escrito do zero. **Conferido pelo Yuri no Bambu Studio do PC (28/11/2026):** o `testes/modelos/conferencia_pintura.3mf` aparece igual ao app (F em cima, triângulo azul e cantinho bege na frente, cubo espelhado ao contrário), confirmando a leitura da pintura fina com 1, 2 e 3 lados divididos e em peça espelhada. Falta testar o app no PC e no S23 Ultra.
4. **Histórico:** operações editáveis, desfazer, salvar e abrir projeto, pela camada de armazenamento única (local agora, Google Drive depois). — ✅ **Feita na v0.0.4** (28/11/2026, no bloco A junto com a 1.5). Desfazer/refazer (botões, Ctrl+Z/Ctrl+Y), painel Histórico com voltar, editar e apagar passo; o histórico guarda receitas, com desfazer rápido limitado em memória e, acima disso, reabre o original e refaz as receitas. Projetos salvos no navegador, salvamento automático com "Continuar de onde parou?" e arquivo `.lyke` para levar entre aparelhos. Testes automáticos passando (smile volta letra por letra; desfazer ~0,3 s rápido, ~1,6 s reabrindo); falta a confirmação do Yuri no PC e no S23 Ultra.
5. **Seleção:** varinha (cor, ângulo, casca), laço, só visível, ajustes, seleções salvas. — ✅ **Feita na v0.0.5** (28/11/2026, bloco A com a 1.4). Varinha por cor (com o contorno exato da pintura fina), ângulo e casca; laço com mouse, dedo ou S Pen; só faces visíveis por padrão (mapa de profundidade da tela), crescendo pela superfície; somar/tirar (Shift/Alt ou botões), crescer/encolher em mm, inverter, tudo, limpar; seleções salvas no projeto; cada seleção entra no histórico. No arco (1,1 milhão de triângulos, perfil do PC de 4 GB): primeira varinha 0,4 s, depois ~50 ms. Falta a confirmação do Yuri no PC e no S23 Ultra.
6. **Recortar pela cor:** a região selecionada (perna, sapato…) sai como peça maciça, cortada na linha exata da cor; o corpo fecha o corte na cor original. *(Etapa pedida pelo Yuri em 28/11/2026, antes do corte básico.)* — ✅ **Feita na v0.0.6** (28/11/2026). Botão "✂ Recortar seleção" (seção Seleção, barrinha sobre a peça, menu de segurar, Ctrl+X). O corte segue a pintura fina (os pedaços viram triângulos de verdade, sem deixar "T" na malha) e é fechado por uma membrana igual nas duas peças: plana (earcut, várias direções, com a linha simplificada nos zigue-zagues) ou em disco "bolha de sabão"; laços um dentro do outro (perna oca no encaixe do pino) viram uma membrana com furo. Ajustes: completar pela cor (lado de trás), levar junto as manchas pequenas, peça deitada ao lado ou no lugar. Manchas finas ficam só pintadas; seleção que é só uma casquinha (olho, sorriso) pede a incrustação; linha torta demais (ex.: o cabedal do tênis do smile, em "L" com o bico) explica e pede ajuste. Roda no worker, entra no histórico como receita, com ponto de restauração. Testes passando (peças fechadas, volumes somam, área de cada cor igual, 3MF ida e volta; pernas do smile cortadas a 15 mm em ~0,8 s). Falta a confirmação do Yuri no PC e no S23 Ultra.
7. **Corte básico:** clique e corte, por comando, caber na A1; partes deitam pela face cortada; pino simples; pôr de pé com medidor de estabilidade. Também resolve o que a membrana não fecha (linha da cor torta demais): corte reto perto da cor. — ✅ **Feita na v0.0.7** (29/11/2026). Seção "Corte" (C): toque na peça e o plano aparece ali (X, Y, Z ou alinhado à face; R gira 90°); move pela rodinha, setas, campo em mm, régua ou arrastando a alça (mouse, dedo ou S Pen); prévia ao vivo do contorno com a área e avisos de lascas, pedacinhos soltos e plano fora da peça; Enter corta. Por comando: "Z = 40", "3 partes em X", "metade", "frente e trás", "caber na A1". As partes saem fechadas (tampa plana com furos quando a seção tem vazios), mantêm a pintura do Bambu (a pintura fina cortada vira os pedaços reais) e deitam pela face cortada lado a lado, ou ficam no lugar. Pino de encaixe opcional: furos nas duas faces com folga de 0,15 mm, chanfro de 0,4 mm, 0,4 mm de cola no fundo e parede mínima de 1,2 mm; 1 ou 2 por contorno (auto); diminui sozinho (até Ø3) se não couber; pinos soltos deitados com um lado achatado. Pôr de pé: acha o plano que toca as solas embaixo do centro de massa, corta o mínimo (passos de 0,1 mm) para aguentar a firmeza pedida (padrão 10°) e mostra o medidor (graus até tombar e área de apoio). Recorte pela cor com linha torta demais oferece um plano reto perto da linha. Corte e pôr de pé entram no histórico como receita (editar move o plano ou muda o corte embaixo). Escrito do zero, sem manifold (a tampa e os furos são montados direto, então as peças saem fechadas sem booleana). Testes passando (peças fechadas, volumes, cores, pinos, A1, comandos, smile e arco). Falta a confirmação do Yuri no PC e no S23 Ultra.
8. **Separar por cor:** incrustação com profundidade ajustável. Pronto quando: o teste do smile passa (olho sozinho, sorriso com contorno exato, branco só com rebaixo). — ✅ **Feita na v0.0.8** (29/11/2026). "◧ Separar seleção" e "Separar todas as cores" (seção Seleção, barrinha, menu de segurar, Ctrl+Shift+X): a cor vira uma camada que segue a superfície e o corpo ganha só o rebaixo; camada e corpo viram partes do mesmo objeto do 3MF, cada uma no seu filamento, encostando exatamente (fechadas, volume soma o original). Ajustes: profundidade (0,4 a 3 mm, padrão 1), direção pela peça ou por eixo X/Y/Z, **borda** de −1 a +1 mm, **suavizar borda** (fiel, suave, bem suave, mantendo a área) e **juntar cores** numa camada só *(pedidos pelo Yuri em 29/11/2026)*; completar pela cor. Fundo mínimo de 0,8 mm embaixo da camada; em curvas fechadas e textura miúda o fundo segue a superfície "vista de longe" e fica mais raso onde dobraria (com aviso); casca solta de uma cor vira parte sem afundar. Entra no histórico como receita (editar profundidade, borda, direção, suavizar). Testes passando, inclusive o **rosto do smile** (sintético: nos modelos de referência os olhos e a boca são peças soltas, não pintadas) e os tênis do smile de verdade (~10 s; a malha deles tem cascas sobrepostas e textura de 0,002 mm, então a camada fica rasa em boa parte, com aviso). Falta a confirmação do Yuri no PC e no S23 Ultra.

Ajustes pedidos pelo Yuri em 29/11/2026, entre a 1.8 e a 1.9 (mexem na tela 3D, num bloco só):

- **1.8a Navegação da câmera** — ✅ **Feita na v0.0.9** (29/11/2026). O giro (um dedo ou botão esquerdo) é em volta do ponto da peça que foi tocado, que fica parado na tela (fora da peça: em volta do centro dela), com uma bolinha laranja mostrando o centro do giro; antes o centro do giro "andava" com o zoom pelo ponteiro e com o arrastar, e a peça voava para fora da tela. Duplo clique ou toque duplo centraliza a vista ali (no corte, cada toque continua pondo o plano). F, o botão Enquadrar e o menu enquadram **a seleção**, se houver (o menu também tem "Enquadrar a peça"). Botão "achar a peça" no canto da área 3D, que fica laranja com o texto "Achar a peça" quando ela sai da tela. O corte de perto/longe da câmera se ajusta a cada movimento (chega a 0,5 mm da superfície sem cortar). Transições suaves de ~0,3 s ao enquadrar e trocar de vista (mais curtas no modo leve, nenhuma com "reduzir movimento"). O ponto embaixo do dedo é achado lendo 5 × 5 pixels de profundidade, rápido mesmo com 1 milhão de triângulos. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
- **1.8b Placas** — ✅ **Feita na v0.0.10** (29/11/2026). Todas as placas aparecem lado a lado na tela, numeradas, na mesma grade do Bambu (passo de 307,2 mm = mesa + 1/5; as colunas mudam com o número de placas, e as peças andam junto com a placa delas). Um 3MF com várias placas abre com cada peça no lugar real dela (antes tudo era amontoado numa mesa só). Na lista de objetos, cada peça tem "Placa" (inclusive "＋ Placa nova"); cada placa tem "Ver" (leva a câmera até ela) e "Remover" (menos a placa 1; as peças vão para a placa 1); "＋ Nova placa" no fim da lista. A peça vai para o lugar livre mais perto do centro da placa (3 mm das outras, dentro da mesa). STL/OBJ: no primeiro uso das placas, as peças vão para o espaço da placa do mesmo jeito que a exportação já fazia (o 3MF exportado não muda). Cada ação é um passo do histórico (receita), com desfazer na hora; a malha leve da tela anda junto, sem ser refeita (1 milhão de triângulos: 0,1 s). Exporta com cada peça na placa certa. Testes passando (grade conferida no arco de 9 placas e no smile de 3); falta conferir no Bambu Studio do PC e no S23 Ultra.

9. **Cor suave** *(fecha a fase 1; pedido pelo Yuri em 29/11/2026, antes ficava na fase 3)*: abrir modelos coloridos (OBJ e GLB com cor por vértice e GLB com textura), **varinha por cor com tolerância** (0 a 100 %: quanto mais alta, mais tons vizinhos ela pega), a superfície dividida onde a cor muda (para o contorno ficar certo, como na pintura fina) e a separação dessas cores pela incrustação da 1.8 (ou virando pintura do Bambu em até 4 cores). Pronto quando: um modelo GLB colorido com variação suave de cor tem uma região selecionada pela tolerância e sai como camada no 3MF, e o resultado reabre igual no Bambu Studio.

   Dividida em três partes (bloco de 29/11/2026, um PR só):

   - **1.9a Abrir modelos coloridos** — ✅ **Feita na v0.0.11** (29/11/2026). GLB/glTF (cor por ponto, cor do material, textura; comprimido com Draco ou meshopt), OBJ com cor e OBJ + MTL + imagem (arquivos escolhidos juntos ou .zip), PLY (texto e binário, cor e textura). A cor fica por canto de triângulo (`malha.corSuave`, 9 bytes por triângulo) e aparece na tela; a textura divide a superfície onde a imagem muda (sem frestas), até o limite do aparelho (guardado no projeto). GLB em metros / OBJ minúsculo: o app pergunta a maior medida (passo "Tamanho" no histórico). A cor acompanha cortar, recortar, separar, pôr de pé, simplificar e desfazer. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra (e o GLB dele em `testes/modelos/`).
   - **1.9b Varinha com tolerância** — ✅ **Feita na v0.0.12** (29/11/2026). Régua de 0 a 100 % (ΔE em Lab, como o olho vê), que refaz a última varinha na hora; contorno exato no meio dos triângulos (a linha da cor corta cada triângulo em linha reta), no destaque e na área; somar/tirar/inverter, histórico e projeto guardam a cor tocada e a tolerância; completar pela cor segue a cor suave. Recortar/separar ainda arredondam para triângulos inteiros (a divisão de verdade vem na 1.9c). Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
   - **1.9c Dividir na cor, pintar e separar** — ✅ **Feita na v0.1.0** (29/11/2026). A superfície é dividida de verdade na linha da cor (sem frestas, mesmo volume); "Pintar seleção" (vira pintura do Bambu num filamento novo com a cor média, ou num existente); "Separar" e "Recortar" num modelo colorido completam pela cor, dividem e pintam antes. O 3MF sai com a lista de filamentos e as cores (configuração A1 do Yuri para modelos que não vieram do Bambu). Testes passando, inclusive o "pronto" (GLB com degradê → tolerância → camada no 3MF que reabre igual no leitor do app). **Falta a conferência no Bambu Studio do PC** (nesta sessão o download do Bambu Studio para Linux foi bloqueado) e a confirmação do Yuri no PC e no S23 Ultra.

   **Fase 1 completa na v0.1.0.**

   - **Correção v0.1.1** (29/11/2026, pedida pelo Yuri: "não consigo recortar nada" num modelo do Tripo). Recortar uma parte inteira selecionada (peça solta pela varinha por casca) dava erro; agora ela sai do objeto como um objeto separado, no mesmo lugar, mesmo com furo na malha. E "completar pela cor" numa parte de uma cor só não engole mais a parte inteira: fica a seleção marcada (laço, varinha), com aviso. Testes novos em `recortar.test.mjs` e `cor-pintar.test.mjs`.

### Bloco 1.10 — Arrumar a mesa (pedido pelo Yuri em 29/11/2026, antes da fase 2)

Funções básicas que tinham ficado de fora: pegar, mover, girar, mudar o tamanho e organizar as peças nas placas. Entraram também três ideias escolhidas pelo Yuri: gramas estimados ao mudar o tamanho, aviso de tamanho (passou de 256 mm) e girar com dois dedos no celular.

- **1.10a Pegar e mover** — ✅ **Feita na v0.1.2** (29/11/2026). Modo Peças (M): o toque escolhe a peça inteira (caixa laranja), Shift ou "＋" soma, "Todas" (Ctrl+A) escolhe todas. Mover arrastando (mouse, dedo, S Pen; fora da peça o dedo gira a vista), pelas setas (0,1 a 10 mm) e pelos campos X/Y/Z; centralizar na placa; baixar até a mesa. A peça arrastada para outra placa passa a ser dela. Duplicar (× até 50), copiar/colar, excluir e renomear. Avisos da mesa (fora da placa, alta demais, no ar, entrando na mesa, encostando) com caixa vermelha. Tudo no histórico. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
- **1.10b Girar, tamanho e deitar** — ✅ **Feita na v0.1.3** (29/11/2026). Girar: régua com prévia ao vivo, ±90°, campo de graus, argolas na tela (R, de 15 em 15°) e dois dedos torcendo no celular; a peça continua apoiada. Tamanho: régua de 10 a 300 % com medidas e gramas ao vivo, 50/100/150/200 % (100 % = tamanho do arquivo), campo de %, L/P/A em mm com cadeado de proporção, juntas ou cada uma. Gramas estimados (eSUN PLA+, 2 paredes, 15 %). Aviso de tamanho e "Caber na mesa". Deitar pela face (F) e espelhar X/Y/Z. Enquadrar também no Z. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
- **1.10c Placas e organização** — ✅ **Feita na v0.1.4** (29/11/2026). Adicionar modelo à mesma mesa (o arquivo fica guardado e vai no .lyke), juntar peças num objeto com partes, separar (partes ou cascas soltas), esconder/mostrar (só na tela), placas com ↑ ↓, nome e arrumar (uma ou todas, sobra vai para placa nova), arrastar entre placas na tela (desde a 1.10a) e régua de medir. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.

   **Bloco 1.10 completo na v0.1.4.**

### Bloco 1.11 — Consertar malha (pedido pelo Yuri em 04/12/2026, antes da fase 2)

O Yuri vai usar muitos modelos do **Meshy** e do **Tripo**, que chegam com furos, faces viradas, peças ocas ou sem fundo, superfícies sem espessura, partes que se atravessam e divisão em partes nos lugares errados. Vem antes da fase 2 porque os conectores usam booleanas (manifold-3d), que falham em malha quebrada.

Regras do bloco: o conserto **nunca** muda nada sem mostrar antes (antes e depois na tela, "Consertar tudo" ou item por item); entra no histórico como receita; a cor, a pintura do Bambu e a cor suave vão junto para a malha consertada; tudo roda no worker, uma parte por vez, com barra de progresso e cancelar. Arquivos de referência do Meshy e do Tripo vão para `testes/modelos/` (o Yuri sobe pelo GitHub).

- **1.11a Diagnóstico e conserto leve.** Ao abrir, o app confere a malha e mostra um resumo simples ("14 furos, 3 partes se atravessando, 2 mil faces viradas, peça oca"), com os pontos marcados na tela. "Consertar tudo" faz o conserto leve, que mantém todo o detalhe: soldar pontos repetidos, tirar triângulos repetidos, achatados e sujeira solta, desvirar faces, fechar furos acompanhando a curva em volta (furo grande ganha uma tampa, com aviso de que a forma que faltava não é adivinhada), fechar peça oca ou sem fundo para ficar maciça. Pronto quando: os modelos de referência do Meshy e do Tripo saem com a malha fechada (sem bordas abertas, sem faces viradas) e a pintura igual. — ✅ **Feita na v0.1.5** (05/12/2026). Ao abrir, o app confere a malha (no worker, uma parte por vez; no modo leve, sozinho até 800 mil triângulos, acima disso pelo botão) e mostra um aviso sobre a peça com o resumo simples, os botões Ver e Consertar tudo, e as marcas na tela (borda dos furos, faces viradas, arestas em leque, paredes de dentro, sujeira; partes se atravessando no "ver"). Seção nova **Consertar** com cada item, caixinha, "ver" (mostra só aquilo e enquadra) e Marcas na tela. **Consertar tudo** mostra a prévia com **Antes | Depois** (o que é novo em verde, o desvirado em azul) e só muda a peça no **Aplicar**; Cancelar não muda nada. O conserto leve: costura os pedaços cortados no lugar errado pelo gerador (decidido com o Yuri: entra aqui, não na 1.11b; a cor do pedaço vira pintura), solda pontos repetidos, tira triângulos achatados/repetidos e sujeira solta, desfaz arestas em leque, desvira faces e peças do avesso, fecha furos acompanhando a curva (grande ganha tampa, com aviso) e tira a parede de dentro de peça oca ("deixar maciça", ligado por padrão). A pintura do Bambu vai junto (a árvore do triângulo desvirado é reescrita com o mesmo desenho), a pintura de suporte/costura e a cor suave também. Entra no histórico como receita, com ponto de restauração. Exportar avisa antes quando o Bambu pediria conserto. Sem arquivos do Meshy nas referências: os defeitos foram imitados em modelos de teste (`testes/modelos-reparo.mjs`); o "cartoon boy" do Tripo cru sai fechado (5 pedaços costurados, 23 furos, 395 leques) e o tripo_convert só perde o fragmento solto. Partes se atravessando são só mostradas (ficam para a 1.11b). Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
- **1.11b Partes e espessura.** Arrumar a divisão em partes que vem errada do gerador: juntar sozinho os pedaços que se encostam ou se atravessam e os fragmentos minúsculos ao vizinho, deixando separado só o que faz sentido (olho, peça solta), com a lista para o Yuri ajustar (usa o juntar/separar da 1.10c). Dar espessura às superfícies "folha" (cabelo, roupa, capa), padrão 1,2 mm. **Mapa de espessura** na tela, com aviso nas paredes mais finas do que o bico de 0,4 mm imprime. Pronto quando: um modelo do Tripo picado em partes vira um objeto com partes que fazem sentido, e as folhas saem com espessura. — ✅ **Feita na v0.1.6** (05/12/2026). A conferência agora também acha **peças que se encostam, se atravessam ou ficam uma dentro da outra** e propõe juntá-las num objeto com partes (usa o juntar da 1.10c; cada parte com o filamento dela; pedacinho aberto grudado numa peça vira parte dela, com a cor virando pintura, e os minúsculos saem como sujeira; peça solta longe fica sozinha). Na seção Consertar a proposta aparece por objeto, com **caixinha em cada peça** para deixá-la de fora. **Folhas** (casca aberta em que o raio para dentro sai pelo lado aberto, diferente de furo) ganham espessura: padrão **1,2 mm para dentro** (a face que se vê fica no lugar), com campo de 0,4 a 5 mm e lado **para dentro / centrado / para fora**; a pele de trás leva a pintura da frente e a parede da borda pega a cor da borda. Tudo entra na mesma receita "Consertar malha" (itens, espessura, lado e peças de fora) e na mesma prévia Antes | Depois. **Mapa de espessura** (botão na seção Consertar): calcula no worker, na malha completa, uma parte por vez (raio para dentro de cada ponto até a saída de verdade, contando cascas sobrepostas e ignorando as dobrinhas de malha amassada) e pinta a peça de vermelho (fino) a azul (3 mm ou mais), com legenda e aviso da área com menos de 0,4 mm (não imprime) e de 0,4 a 0,8 mm (fraco). No smile leva uns 4 s no PC deste teste. A busca de raios ficou mais rápida (anda só pelas células que o raio cruza). Sem modelo do Tripo cru picado em objetos nas referências: o "boneco picado" de `testes/modelos-reparo.mjs` imita o caso; o cartoon boy junta as 7 peças num objeto. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
- **1.11c Conserto forte, alisar e encaixe liso** *(bloco pesado, sozinho; ampliado pelo Yuri em 05/12/2026)*. Motivo: o "Menino da maçã sem AMS" (`testes/modelos/Menino_da_maca_sem_AMS.3mf`, dividido pelo Claude do chat, fora do app) saiu com a malha fechada, mas as **faces de encaixe** seguem a cor ponto por ponto por dentro do boneco: escadinha, caroços, partes que prendem e beiradas com menos de 0,4 mm. Impressas, as peças não se montam e são ruins de segurar, lixar e colar. As peças precisam sair **lisas**. Três etapas, cada uma com versão, testes e commit; um PR só:
  - **1.11c1 Fundir ou refazer a malha.** Para malha muito quebrada ou partes que se atravessam: **fundir** num corpo só pela união do manifold-3d quando a malha permitir; senão, **refazer a malha** por voxels (código próprio, resolução escolhida de 0,1 a 0,3 mm, em blocos para caber no PC de 4 GB) e **simplificar** sem perder a forma. A cor e a pintura passam para a malha nova pela superfície mais próxima; cada parte do Tripo vira uma cor pintada (assim a linha entre camisa e manga continua conhecida). Avisa quanto detalhe fino pode perder e quanto tempo deve levar. — ✅ **Feita na v0.1.7** (05/12/2026). Bloco novo **Conserto forte** na seção Consertar, com prévia Antes | Depois, Aplicar e Cancelar. Jeito **automático**: primeiro o conserto leve, depois as partes de cada objeto viram um corpo só pela **união do manifold-3d 3.5.5** (Apache 2.0, carregado só quando precisa); se a união não der, refaz por voxels sozinho e avisa. Jeito **refazer por voxels** (escrito do zero): resolução de 0,1 a 0,3 mm (padrão 0,2), dentro/fora pelo número de voltas em colunas, distância só numa faixa fina perto da superfície, duas fatias por vez na memória, tetraedros e simplificação sem perder a forma (meshoptimizer, erro de 1/4 da resolução); mostra quanto tempo deve levar neste aparelho e avisa que detalhes menores que 2× a resolução podem sumir. **Cada parte vira uma cor** (ligado por padrão, quando todas estão no mesmo filamento, como no Tripo): ganha um filamento novo, e depois de fundir a linha entre camisa e manga continua na peça como pintura. A pintura passa: triângulo que não mudou leva a árvore inteira; triângulo novo de uma cor só fica dessa cor; o resto é pintado pela cor do ponto mais perto. Partes que ainda se atravessam por dentro depois da união (a mão no bolso do cartoon boy) são avisadas, sugerindo refazer por voxels. Entra no histórico como receita ("Fundir num corpo só" / "Refazer a malha (0,2 mm)"), com ponto de restauração. Cartoon boy cru: pela união ~2,5 s (9 cores, corpo fechado); por voxels de 0,3 mm ~17 s, fechado, sem nada se atravessando e com o volume da união (diferença menor que 2%). Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
  - **1.11c2 Alisar a superfície.** Tira o "ruído" e as ondinhas do gerador sem encolher a peça (alisamento que não murcha), com intensidade ajustável e um limite de quanto cada ponto pode andar (padrão 0,15 mm), preservando quinas e detalhes marcados (olhos, boca, dedos). Prévia Antes | Depois e mapa de quanto andou; a pintura vai junto. Entra no histórico como receita. — ✅ **Feita na v0.1.8** (05/12/2026). Bloco **Alisar a superfície** na seção Consertar: intensidade de 1 a 10 (padrão 5), "andar no máximo" de 0,02 a 0,5 mm (padrão 0,15), quina a partir de 10° a 90° (padrão 40°) e "Só na seleção". Escrito do zero: cada ponto anda **só na direção da normal** (a linha da cor não escorrega), passos de Taubin (λ 0,5 / μ −0,53) para não murchar, e o limite é conferido a cada passo; quinas, bordas abertas e pontos fora da seleção ficam parados; pontos repetidos na mesma posição andam juntos (a malha não abre). Os triângulos não mudam, então a pintura do Bambu, a cor suave, as partes e a seleção ficam iguais. Prévia Antes | Depois com o **mapa de quanto andou** (verde: perto do máximo; azul: um pouco). Entra no histórico como receita ("Alisar a superfície (0,15 mm)"). Os "detalhes marcados" (olhos, boca, dedos) ficam protegidos pela quina, pelo limite e pelo "Só na seleção" (selecionar o que alisar). Bola com ruído: o erro cai ~45% e o volume muda menos de 0,5%; cartoon boy fundido alisa em ~0,4 s. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.
  - **1.11c3 Alisar a linha do corte.** No "Recortar pela cor" (e no corte reto perto da cor), a linha onde a cor muda deixa de seguir cada ponto da pintura: é alisada **sobre a superfície**, sem sair de uma faixa em volta da linha original (padrão 1,5 mm), ou endireitada num plano quando der ("reto"). A pintura acompanha a linha nova. A face de encaixe sai **plana ou levemente curva**, igual nas duas peças, sem degrau, sem caroço e sem beirada fina (parede mínima de 1,2 mm na borda); cada peça entra na vizinha numa direção só, sem prender. Recebe o pino/conector com a folga do perfil (0,15 mm). Prévia da linha original e da alisada antes de cortar. — ✅ **Feita na v0.1.9** (05/12/2026), com pendências. No "Recortar pela cor" entrou a **Linha do corte**: **Alisar** (padrão), **Reta** ou **Seguir a pintura**, com "Pode sair da cor até" de 0,3 a 5 mm (padrão 1,5). Escrito do zero (`js/ops/linha-corte.js`): a linha da cor é refeita em pontos a cada 0,25 mm, alisada sobre a pele (alisamento simples com o tamanho do laço mantido, presa na faixa e projetada na superfície) ou posta no plano que melhor passa por ela (se não couber na faixa, alisa e avisa); os triângulos perto da linha são **repintados** pela linha nova e o recorte segue a pintura nova, então as duas peças ficam iguais na emenda. Avisos de beirada fina (face encostando muito inclinada na pele), de face curva e de seleção que não separa duas cores. **👁 Ver a linha do corte** mostra a linha da cor (vermelha) e a do corte (verde) sem cortar. A receita guarda linha e faixa (editáveis no histórico); receitas antigas seguem a pintura. Na perna de teste com a cor em escadinha, o desvio da face de encaixe cai de 0,38 mm (seguir) para 0,08 mm (alisar) e 0,02 mm (reta). **Pendências:** (1) **pinos/conectores na face do recorte** não entraram (o código dos pinos do corte reto não serve para a face curva; fica para a fase 2.1, painel de conectores); (2) a linha alisada no **corte reto perto da cor** não entrou; (3) a parede mínima de 1,2 mm na borda é só **avisada**, não corrigida. Testes passando; falta a confirmação do Yuri no PC e no S23 Ultra.

  Pronto quando: o "cartoon boy" do Tripo cru (`testes/modelos/cartoon boy 3d model(1).3mf`, 9 partes brancas) vira um corpo fechado com as partes pintadas, alisado, e sai recortado em cabeça, camisa, mangas, braços, calça e tênis com **faces de encaixe lisas** (sem degraus, sem beiradas abaixo de 1,2 mm, cada peça encaixa numa direção), recebe os pinos sem erro e reabre igual no Bambu Studio. — **Ainda não**: o cartoon boy é fundido (1.11c1) e alisado (1.11c2), e a linha de cada cor é alisada, mas o recorte do corpo fundido ainda para em "linha torta demais" na maioria das cores: a face plana que fecha o corte atravessaria o braço ou a mão no bolso. Precisa de uma face de encaixe que acompanhe a forma por dentro (ou cortar em mais de um passo); os pinos também faltam (acima).

Pronto quando (bloco): um arquivo do Meshy e um do Tripo abrem, são consertados com "Consertar tudo", cortam sem erro e exportam um 3MF que o Bambu Studio abre sem pedir reparo.

### Bloco 1.12 — Arrumação em apps (decidido com o Yuri em 14/12/2026, antes da fase 2)

Prepara a divisão em quatro apps (ver "Divisão em apps") **sem mudar nada do que a Oficina já faz**. Bloco sozinho, com quatro etapas; cada uma tem a própria versão, os próprios testes e o próprio commit; um PR só. Regras: todos os testes que já existem continuam passando a cada etapa; os projetos salvos no navegador, o salvamento automático e o arquivo `.lyke` continuam abrindo; o PWA instalado continua funcionando (mesmo endereço, mesmo armazenamento).

- [x] **1.12a Tela inicial e casca comum** (v0.1.10). `index.html` vira a **tela inicial** com os quatro apps em cartões grandes (Oficina ativa; Mapas, Balcão e Estúdio com "em breve") e "Continuar de onde parou" quando houver salvamento automático. A Oficina de hoje passa para `oficina.html`, igualzinha. Botão **Apps** no cabeçalho para voltar ao início. **Caixa de entrada** na camada de armazenamento (guardar um arquivo para outro app e abrir por `oficina.html?abrir=…`), pronta para quando os outros apps chegarem. PWA: service worker com as páginas novas e atalho "Oficina" no ícone instalado. Testes: caixa de entrada (guardar, abrir, apagar), lista do service worker igual aos arquivos que existem, a Oficina abre o smile e o arco como antes. *Feito em 16/12/2026:* `index.html` é a tela inicial (`js/inicio.js`, `css/inicio.css`, leve: sem o 3D), a Oficina mora em `oficina.html` com o botão Apps (grava o trabalho antes de sair), `js/core/caixa-entrada.js` guarda na coleção `arquivos` com chaves `caixa:<id>` (sem mudar a versão do banco; a limpeza de arquivos não apaga a caixa; itens vencem em 7 dias), `oficina.html?continuar` reabre o rascunho sem perguntar. As cores, botões e a marca já foram para `css/base.css` (estilos da Oficina conferidos iguais).
- [x] **1.12b Base comum** (v0.1.11). Os arquivos mudam de pasta, sem mudar o que fazem: o que serve a todos os apps vai para `js/base/` (malha, projeto, histórico, armazenamento, leitores e gravador, pintura do Bambu, visualizador, gestos, painéis e a **mesa**: mover, girar, tamanho, placas, arrumar, juntar e separar); o que é só da Oficina vai para `js/oficina/` (seleção, corte, membrana, recortar, incrustar, linha do corte, consertar, fundir, alisar, espessura e seus painéis). A lista de operações vira um **registro**: a base conhece as operações da mesa e cada app registra as suas, para o histórico refazer qualquer receita. O `css/app.css` se divide em `base.css` e `oficina.css`. Atualiza caminhos nos testes, no worker, no service worker e no CLAUDE.md. Teste novo: **fronteira** (nenhum arquivo da base importa da Oficina). *Feito em 16/12/2026:* 71 arquivos mudaram de pasta sem mudar o que fazem. `js/base/operacoes.js` é o registro (conhece as 9 operações da mesa; `registrar()` para os apps) e `js/oficina/operacoes.js` registra as 8 da Oficina; o worker e o `tarefas.js` ficaram em `js/oficina/` (o worker refaz operações da Oficina). `css/app.css` virou `css/oficina.css`. Teste novo `testes/unidade/fronteira.test.mjs`.
- [x] **1.12c Dividir o app.js** (v0.1.12). O arquivo principal (4.362 linhas) vira `js/oficina/app.js` curto, que só liga as partes, e um arquivo por seção da tela em `js/oficina/secoes/`: abrir e exportar, câmera, seleção, recortar e separar, consertar, conserto forte, corte. As partes da mesa (peças, girar e tamanho, organizar) e de projetos/salvamento automático vão para `js/base/ui/`, para os outros apps usarem. Nenhum botão muda. Teste no navegador passa por cada seção (abrir, selecionar, recortar, cortar, consertar, mover, desfazer, exportar). *Feito em 16/12/2026:* `js/oficina/app.js` (358 linhas: início, botões e atalhos), `js/oficina/estado.js` (o estado dividido e o visualizador, painéis e menu) e 13 seções em `js/oficina/secoes/` (abrir, exportar, histórico, seleção e câmera, recortar, consertar, conserto forte, peças, girar e tamanho, organizar, corte, projetos, painéis). **Mudança no plano:** peças, girar e tamanho, organizar e projetos ficaram em `js/oficina/secoes/` por enquanto, porque ainda usam o estado da Oficina (seleção, corte, conserto); vão para `js/base/ui/` quando o segundo app (Balcão ou Mapas) precisar delas, já sabendo do que ele precisa. Conferido com o eslint (nenhum nome sem import) e com todos os testes.
- [x] **1.12d Carregar só quando usa** (v0.1.13). Hoje a página e o worker carregam todas as operações ao abrir. Passa a ser: a página conhece só a "ficha" de cada operação (nome, se é editável, se é pesada) e baixa o código na primeira vez que a operação é usada; antes de refazer o histórico, o worker carrega só as operações que aparecem nas receitas; os leitores carregam só o do formato aberto; as seções Consertar, Conserto forte e Corte carregam o código ao serem abertas. Medir no perfil do PC de 4 GB, antes e depois, a memória e o tempo para abrir o smile e o arco, e registrar aqui. *Feito em 16/12/2026:* `js/oficina/fichas.js` tem a ficha das 8 operações da Oficina (o código vem por `import()` na primeira vez; o registro da base ganhou `carregarOperacoes` e avisa "ainda não foi carregada" em vez de quebrar); o histórico carrega as operações do caminho antes de refazer; o worker carrega o leitor do formato e as operações das receitas por `import()`; números padrão em `js/oficina/padroes.js`. Medido no perfil do PC de 4 GB (mediana de 5, `testes/navegador/medir.mjs`), antes → depois: abrir a Oficina 80 módulos / 1.049 KB → 68 / 714 KB e 7,1 → 6,7 MB de memória do JS; smile 1,97 s / 28,1 MB → 2,04 s / 27,7 MB; arco 1,30 s / 55,6 MB → 1,34 s / 55,2 MB (tempos iguais dentro da variação); worker depois dos dois modelos 47 módulos / 648 KB → 34 / 351 KB. **Mudança no plano:** o núcleo do corte (com a membrana) continua carregando ao abrir, porque a tela usa partes dele fora do modo corte (deitar numa face, o plano do corte); as seções Consertar e Conserto forte já não puxam o código pesado (usam arquivos leves de cores, frases e estimativa).

Pronto quando: a tela inicial mostra os quatro apps; a Oficina faz tudo o que fazia na v0.1.9 (testes automáticos e o teste no navegador passando, smile e arco abrindo, desfazer, projetos antigos reabrindo, 3MF exportado igual); nenhum arquivo da base depende da Oficina; e a Oficina abre usando menos memória no PC de 4 GB.

   **Bloco 1.12 completo na v0.1.13** (16/12/2026, PR #17). Falta a conferência do Yuri no PC e no S23 Ultra.

### Bloco 1.13 — Visual novo e modo claro (pedido pelo Yuri em 16/12/2026, antes da etapa 2.4)

O Yuri achou o visual antigo e pediu um modo claro. Viu três prévias (Bancada, Prancheta técnica e Padrão) e escolheu **azul e laranja**: o estilo da Prancheta (branco, linhas finas, cantos pouco arredondados) com o **azul** em tudo o que se aperta (botões, abas, item atual) e o **laranja L.Y.K.E** no que está marcado na peça (seleção, laço, pincel, plano de corte, conectores) e no logo. O app abre **sempre no claro**; o escuro fica num botão (sol/lua) no topo. Vale para a tela inicial, a Oficina e o Balcão. Os botões e painéis continuam nos mesmos lugares. Duas etapas, cada uma com versão, testes e commit; um PR só.

- [x] **1.13a Modo claro** (Oficina v0.1.21, Balcão v0.0.3). *Feito em 16/12/2026:* cores por função em `css/base.css` (fundo, painéis, campo, bordas, texto em 3 tons, ação azul, marca laranja, ok/atenção/perigo com a cor do texto de cada um, sombra, véu e as cores da cena 3D `--3d-*`), tema claro no `:root` e escuro em `:root[data-tema="escuro"]`. A escolha fica na camada de armazenamento (`preferencias/tema`, `js/base/tema.js`) com uma cópia no localStorage que o `js/base/tema-cedo.js` (script comum no `<head>`) usa para pintar a página certa antes de ela aparecer. O visualizador 3D lê as cores do tema e troca na hora (mesa, grade, números das placas, seleção, plano de corte, contorno, régua de medir, peça sem filamento), sem refazer a peça. A barra do navegador e o manifest ficaram claros. As cores fixas do tema escuro saíram de `oficina.css` e `balcao.css`. Teste novo `testes/unidade/tema.test.mjs` (as cores existem nos dois temas, contraste de texto de pelo menos 4,5 nos dois, nenhuma cor fixa antiga, toda página com o tema cedo e o botão).
- [x] **1.13b Visual novo** (Oficina v0.1.22, Balcão v0.0.4). *Feito em 16/12/2026:* letra **Archivo** (OFL, variável, 88 KB, só latino com acentos) guardada em `assets/fontes/app/` e carregada cedo em cada página; títulos das seções na Archivo estreita, sem caixa alta, com linha fina entre as seções; linha firme embaixo do topo (a "prancheta"); cantos de 6 px (4 px nos pequenos, 10 px nas barrinhas, avisos e diálogos); botões e campos brancos com borda, o principal em azul; abas num trilho cinza com a escolhida em branco e azul; histórico em linhas soltas com o passo atual em azul-claro; barrinhas sobre a peça sólidas (sem vidro) com sombra; **carimbo** com o nome, as medidas e o número de objetos da peça no canto de cima da vista (computador e tablet; some no celular e no tablet quando a barrinha está aberta); painel de ferramentas um pouco mais largo (256 px); campos, caixas de marcar, rolagem, seleção de texto e cursor nas cores do tema; os emojis coloridos dos botões (🩺 🛠️ 🧱 🪄 🌡️ 📏 🖌 👁 🗑 🔒 ★) viraram ícones desenhados (`js/base/ui/icones.js`). Movimento: gavetas e folha do celular abrem com saída rápida e chegada suave, avisos e barrinhas entram deslizando de leve, os cartões da tela inicial sobem um pouco ao passar o mouse; tudo desligado se o aparelho pedir menos movimento. Tela inicial com título maior e os apps "em breve" tracejados; Balcão no mesmo estilo (nome, fontes, abas, campos). Teste novo `testes/unidade/visual.test.mjs`.

Pronto quando: o app abre claro no PC de 4 GB e no S23 Ultra, o sol troca para o escuro e a escolha volta igual ao reabrir, todo texto dá para ler nos dois temas, e cortar, selecionar, pintar e exportar funcionam como antes.

   **Bloco 1.13 completo na v0.1.22 (Balcão v0.0.4)** (16/12/2026). Falta a conferência do Yuri no PC e no S23 Ultra.

### Fase 2 — Divisão e conectores (Oficina, v0.2)

1. Painel de conectores após cada corte; biscoito em arco e pino com posicionamento automático. Vai em três partes (bloco 2.1, pedido inteiro pelo Yuri em 16/12/2026):
   - [x] **2.1a Biscoito em arco** (v0.1.14). *Feito em 16/12/2026:* no corte, **Conector: Biscoito (padrão) / Pino / Nenhum**. O biscoito é uma lente chata solta (duas meias-luas, 3 mm de espessura), impressa deitada, metade em cada peça; cada face cortada ganha o rasgo da meia-lente com folga de 0,15 mm em toda a volta (o biscoito não joga), chanfro de 0,4 mm na boca e reservatório de cola de 0,4 mm no meio do fundo. Vai na direção comprida da face, longe das bordas, com parede de 1,2 mm em volta e no fundo (conferido com raios dos dois lados); nas faces compridas vão dois. Tamanho automático de 40 a 20 mm (a altura de cada metade é 1/4 do comprimento, até 10 mm); se não couber, tenta 16 e 12 mm (avisa) e depois pino (avisa). Comprimento e quantidade (Auto/1/2) ajustáveis. Código em `js/oficina/ops/conectores.js` (pino e biscoito juntos; a tampa do corte ficou igual para os dois). Receitas antigas com pino continuam iguais.
   - [x] **2.1b Painel de conectores** (v0.1.15). *Feito em 16/12/2026:* depois de cada corte com conector, o painel da esquerda (no celular, a folha de baixo) mostra **Conectores do corte**: a face cortada desenhada vista de cima do corte, com os conectores numerados. Toque para escolher; arraste com o mouse, o dedo ou a caneta (fica vermelho enquanto não couber); setas do teclado também movem. No escolhido: tipo (biscoito/pino), comprimento ou diâmetro, girar 15° e 90° (biscoito) e tirar. **＋ Pôr conector** põe mais um no lugar livre; **Automático** volta a escolher sozinho. Cada mudança refaz o corte a partir da receita (lista `conectores` guardada no passo do histórico, nada de cópia do modelo); o que não couber (fora da face, parede fina, raso, encostado em outro) fica de fora com aviso e aparece em vermelho na lista. Desfazer/refazer e projetos salvos trazem o painel de volta. Código em `js/oficina/nucleo/encaixes.js` (contas leves), `js/oficina/ui/painel-encaixes.js` e `js/oficina/secoes/encaixes.js`.
   - [x] **2.1c Escala depois do corte** (v0.1.16). *Feito em 16/12/2026:* no modo Peças, mudar o tamanho (%, régua, medidas com a proporção travada, "Caber na mesa") de peças que saíram de um corte com conector **refaz o corte** no tamanho novo em vez de esticar tudo: a receita do corte ganha `escala: { fator, objetos }` (as peças crescem antes do corte, em volta do centro de baixo delas, e os planos vão junto). Os conectores automáticos são escolhidos de novo no tamanho final; os postos à mão acompanham a face (o lugar cresce, o tamanho do conector fica). Folga, chanfro e cola não mudam. As peças do mesmo corte mudam juntas; "100 %" volta ao tamanho de antes. Tamanho diferente em cada eixo, ou junto com peças de fora do corte, escala como antes e avisa. Fica no mesmo passo do histórico ("…, tamanho 150 %").
2. Perfis de folga com placa de teste. Vai em duas partes (bloco 2.2, 16/12/2026). O Yuri usa PLA da **Multifila** quase sempre e às vezes **Voolt3D** (não eSUN):
   - [x] **2.2a Perfis de folga** (v0.1.17). *Feito em 16/12/2026:* perfis **Multifila** (padrão) e **Voolt3D**, os dois com 0,15 mm até a placa de teste; criar, renomear, mudar a folga (0,05 a 0,50 mm, de 0,005 em 0,005), marcar o padrão e apagar. **Filamentos do AMS:** cada filamento (1 a 4…) é ligado uma vez a um perfil; o corte usa o perfil do filamento das peças (sem ligação: um perfil cujo nome aparece na marca/perfil do filamento no 3MF; senão o padrão; peças de perfis diferentes: o padrão, com aviso). No corte, a linha **Folga** mostra o perfil em uso e deixa escolher outro; **Perfis…** abre a lista. A receita do corte guarda a folga (número) e o perfil (`perfil: id`): mudar um perfil não mexe nos cortes feitos, mas o painel oferece **"Usar a folga dos perfis em todos os cortes"** (refaz no mesmo passo). O rótulo do histórico mostra a folga quando não é 0,15. Guardados na camada de armazenamento (coleção `perfis`, chave `folga`), comum a todos os apps (`js/base/perfis-folga.js`; o quebra-cabeça dos Mapas vai usar).
   - [x] **2.2b Placa de teste de folga** (v0.1.18). *Feito em 16/12/2026:* em **Perfis…**, **Abrir a placa** gera (no aparelho, pela mesma rotina do corte) uma placa de 70 × 46 × 8 mm com 5 rasgos de biscoito 16 × 3 e 5 furos de pino Ø 5, de 0,10 a 0,30 mm, números em relevo de 0,6 mm (em centésimos, parte própria), um biscoito e um pino soltos; abre como modelo novo (`Placa_de_teste_de_folga_{perfil}.3mf`). Depois de imprimir, **"qual encaixou melhor?"** (10 a 30) grava a folga no perfil com a data do teste (`testado`). Os números são uma casca fechada por algarismo (sem "sujeira"). Código em `js/oficina/ops/placa-folga.js`.
3. Sugestões automáticas de corte e "separar isto". Vai em duas partes (bloco 2.3, pedido inteiro pelo Yuri em 16/12/2026):
   - [x] **2.3a Sugerir cortes** (v0.1.19). *Feito em 16/12/2026:* no modo Corte, **✦ Sugerir cortes** mede a área da seção ao longo de X, Y, Z e das direções da própria peça (eixos principais) e acha os vales (pontos estreitos: pescoço, cintura, tornozelo) que são pelo menos 40 % mais estreitos que as partes vizinhas, com pelo menos 3 % do volume de cada lado e sem lasca. A lista numerada mostra posição, área e quanto é mais estreito, com os avisos do corte; a 1ª já vem no plano. **Marcar várias** corta todas de uma vez (conectores automáticos, folga do perfil); **Ajustar** deixa uma só no plano para mover à mão. Roda no worker (o smile leva cerca de 0,2 s). Código em `js/oficina/nucleo/sugestoes.js`.
   - [x] **2.3b Pincel e "Separar isto"** (v0.1.20). *Feito em 16/12/2026:* **Pincel de seleção** (tecla **B**; "Pintar seleção" passou para **G**) com tamanho em mm (0,5 a 60, **[** e **]**), pressão da S Pen (25 a 100 % do tamanho) e círculo de prévia quando a caneta ou o mouse passa sem tocar; cresce pela superfície, respeita "só faces visíveis". **⊘ Separar isto** acha o melhor plano reto que solta a parte marcada (direções da borda, do eixo da parte, X/Y/Z e inclinações; nota pelo que fica do lado errado, pelo que sobra da borda e pelo tamanho da seção); pintou só a frente, completa o lado de trás. O corte vai **só no contorno marcado** (receita `limite: { ponto, lado }`): a outra perna que o plano também cruza fica inteira; se a parte encosta no resto em outro lugar, avisa. Formato em L ou parte presa dos dois lados não se solta com um plano reto: o app explica e sugere o "Recortar seleção".
4. Divisão otimizada para a A1 com numeração das partes. Vai em duas partes (bloco 2.4, 17/12/2026). Combinado com o Yuri: mesa útil de **252 mm** (2 mm de margem de cada lado); número gravado como o **par da emenda** ("2-3") nas duas faces:
   - [x] **2.4a Dividir para caber na A1** (v0.1.23). *Feito em 17/12/2026:* **Caber na A1** (no painel do Corte ou o comando "caber na A1") planeja no worker o **menor número de partes** que cabem na A1 (de pé, deitadas ou na diagonal): a peça vira uma grade de células (cerca de 150 mil), e uma busca testa cortes nos **pontos estreitos** (vales da seção), no **maior pedaço que ainda cabe** e em partes iguais, nas direções X, Y, Z e da própria peça; evita lascas e pedacinhos (menos de 1 cm³). Os cortes são **em sequência**: cada plano vale só para a parte que tem o ponto dele (receita `planos[].ponto`). Se a peça já cabe girando, oferece só **↻ Girar para caber** (gira e centraliza na placa). Prévia: os planos (cada um só no pedaço que corta), **cada parte de uma cor com o número por cima** e a lista com as medidas como vão na mesa, "deitada", "em pé" ou "na diagonal". Opções **Menos partes** / **Emendas menores** e **Só partes deitadas** (placa fina em pé não vale; pode dar mais partes). **✂ Dividir** corta com os conectores de sempre (biscoito e folga do perfil) e a receita `caber`: os pedaços soltos viram objetos, cada parte é **numerada na ordem de montagem** ("Arco · 1", de baixo para cima e da esquerda para a direita), **deita no jeito mais firme e baixo** (o lado achado pelo planejador entra nas opções) e vai para uma placa na ordem dos números (placa nova quando precisa). Avisa parte que ainda não cabe e pedacinho solto (o corte rente a uma ponta). Arco A2 aumentado 2×: 2 partes em cerca de 3 s; smile 4×: 4 partes em cerca de 5 s. Código em `js/oficina/nucleo/divisao.js` e `js/oficina/secoes/dividir.js`.
   - [x] **2.4b Numeração das partes** (v0.1.24). *Feito em 17/12/2026:* ao dividir, cada emenda ganha o **par dos números** ("1-2", o menor primeiro) **gravado 0,4 mm** nas duas faces do corte (uma é o espelho da outra, e cada uma se lê de fora). Algarismos de **traço reto** (sete segmentos, sem ilhas soltas), de 8 mm de altura, diminuindo até 4 mm se a face for pequena; o lugar fica longe da borda e dos rasgos dos conectores (parede de 1,2 mm) e o texto segue o lado comprido da face. Face pequena demais: sem número e com aviso. A opção **Gravar o número nas emendas** (ligada) desliga tudo. No painel, o **mapa de montagem** ("1 ↔ 2 · 1 biscoito · nº "1-2" gravado"); na tela, o **número sobre cada parte** nas placas e o botão **Ver montada**, que mostra as partes coloridas no lugar de montagem só na tela (o modelo não muda; parte espelhada ou com outro tamanho fica de fora com aviso). Smile 4×: 6 emendas gravadas em cerca de 7 s. Código em `js/oficina/ops/numeros-emenda.js`, `js/oficina/nucleo/algarismos.js` (os mesmos algarismos da placa de teste), `js/oficina/nucleo/montagem.js` e `js/oficina/secoes/montagem.js`.
5. Rabo de andorinha, ímã, degrau e tala. Vai em três partes (bloco 2.5, pedido inteiro pelo Yuri em 17/12/2026). Ímãs que o Yuri usa: **8 × 3 e 8 × 2 mm**; tala **rebaixada** (por cima só quando a peça é fina demais):
   - [x] **2.5a Ímã** (v0.1.25). *Feito em 17/12/2026:* no corte, **Conector: Biscoito / Pino / Ímã / Nenhum**. Furo igual nas duas faces, sem peça solta: diâmetro do ímã + folga do perfil de cada lado, altura + 0,2 mm de cola, chanfro e parede de 1,2 mm (em volta e no fundo). Tamanhos 8 × 3 (padrão) e 8 × 2 prontos, campos Ø e altura para outro; um ou dois pares por face (Auto/1/2), como o pino. Não cabendo o pedido, tenta os outros tamanhos (mais baixos, com aviso); não troca por pino. Aviso dos polos depois do corte (juntar os dois ímãs, marcar as faces de fora, colar com a marca para dentro). No painel de conectores, tipo **Ímã** com Ø e altura. Receita: `ima: { diametro, altura, quantos, folga }` e, à mão, `{ tipo: 'ima', D, H }`. O mapa de montagem conta os pares de ímãs. Código em `js/oficina/ops/conectores.js` (`escolherImas`) e `js/oficina/nucleo/encaixes.js` (`redondo`: pino e ímã têm a mesma boca).
   - [x] **2.5b Degrau e rabo de andorinha** (v0.1.26). *Feito em 17/12/2026:* no corte, **Emenda: Reta / Degrau / Andorinha**. Perfil pela face inteira, no meio, na direção comprida (↻ Girar 90°), altura auto ou 2 a 12 mm; sem conectores. Feito com o manifold-3d: parte de baixo = peça ∩ cortador, de cima = peça − cortador com a folga só nas faces que travam (faces planas encostam: emenda rente, número da 2.4b na face plana). Degrau: metade no plano, metade "altura" acima. Andorinha: 15° de cada lado. Parede de 1,2 mm conferida (fica mais baixo; senão corta reto e avisa). Deitar sem o encaixe pendurado (o teto do encaixe conta como ponte até 20 mm). Pintura preservada. Receita: `emenda: { tipo, altura, giro, folga }`. Código em `js/oficina/ops/emenda-perfil.js` e `js/oficina/ops/booleana.js`.
   - [x] **2.5c Tala** (v0.1.27). *Feito em 17/12/2026:* interruptor **Tala por fora** no corte (junto ou não com o conector). Lado reto e plano da seção (de preferência o de trás, +Y), conferido com raios dos dois lados do corte; até 30 mm de largura e 15 mm de cada lado (1,5 mm antes do fim da parte plana), 2 mm de espessura. Rebaixo nas duas partes pelo manifold-3d (tala + folga do perfil em volta + 0,1 mm de cola), longe dos conectores; parede atrás < 1,2 mm → por cima, com aviso; sem lado reto → sem tala, com aviso. Peça solta deitada. Sugerida no aviso quando nenhum conector cabe. Receita: `tala: { espessura, folga }`. Código em `js/oficina/ops/tala.js`.
6. **Dividir automático com receitas** *(pedido pelo Yuri em 03/12/2026; depende das etapas 2.1 a 2.4)*. Um botão "Dividir automático" junta tudo o que veio antes:
   - **Analisar:** cores da peça, tamanho, pontos estreitos (pescoço, cintura, base) e o que passa de 256 mm.
   - **Cortar por cor:** região grossa (perna, sapato) sai como peça pelo "Recortar pela cor" (1.6); casquinha (olho, sorriso) vira incrustação de 1 a 1,2 mm (1.8). Cor suave (1.9) entra pela tolerância da varinha.
   - **Cortar por tamanho:** o que não cabe na A1 é dividido nos pontos estreitos (2.3/2.4), evitando cortar detalhes finos e emendas em faces muito visíveis.
   - **Conectores:** biscoito em arco ou pino em cada emenda (2.1), com a folga do perfil do filamento (2.2) e parede mínima de 1,2 mm; onde não couber, avisa e sugere tala.
   - **Placas:** cada parte deita pela face cortada, ganha número e vai para as placas pelo "Arrumar todas" (1.10c); a sobra vai para placa nova.
   - **Receitas de divisão:** o Yuri monta e salva o próprio padrão com nome (ex.: "Boneco padrão": olhos e boca incrustados 1 mm, sapatos recortados com pino, o resto dividido para caber na A1 com biscoito, arrumar as placas) e usa em qualquer arquivo. As receitas ficam no projeto e na camada de armazenamento (vão para o Google Drive quando ele entrar).
   - **Prévia antes de cortar:** os cortes desenhados na peça, a lista de conectores e os avisos; "Aplicar tudo" ou ajustar/tirar um corte antes. Depois de aplicado, cada corte e conector continua editável no histórico (receitas, não cópias).
   - **Modo leve:** processa uma parte por vez no worker, com barra de progresso e opção de cancelar; no PC de 4 GB um modelo grande como o arco pode levar alguns minutos.

   - [x] **2.6a Análise das cores** (v0.1.29). *Feito em 17/12/2026:* cada mancha de outra cor é medida com raios para dentro (`nucleo/raios.js`, `nucleo/automatico.js`): casquinha → incrustar; parte maciça (1 borda, raios na mesma cor, ≥ 2 mm) → separar com conector se o corte reto solta bem, senão recortar pela cor; mancha < 3 mm² fica pintada. O incrustar e o recortar aceitam `regioes: [{ cor, ponto }]` (a região é achada de novo a cada vez).
   - [x] **2.6b Emendas escondidas** (v0.1.30). *Feito em 17/12/2026:* o planejador do Caber na A1 (`nucleo/divisao.js`) ganhou `esconder`: cada corte paga pelo detalhe (pintura ou parte de outra cor) e pela frente (−Y) que atravessa na superfície.
   - [x] **2.6c Receitas e o botão** (v0.1.31). *Feito em 17/12/2026:* botão **✦ Dividir automático** com prévia (ação de cada cor num seletor, Ver, planos na peça, peças grandes), **Aplicar tudo** passo a passo (incrustar → recortar/separar no lugar → dividir no tamanho planejando de novo → arrumar as placas), Cancelar no progresso, cada passo no histórico. Receitas com nome (`nucleo/receitas-divisao.js`, coleção "perfis"): "Boneco padrão", "Só cores", "Só caber na A1" e as do Yuri; a usada vai no projeto. Conferido nos testes: o smile sai com os tênis incrustados sem ajuste; o arco aumentado 2,6× é analisado em ~22 s (13 peças a dividir).

   Pronto quando: o smile, com uma receita salva, sai separado por cor e com conectores sem nenhum ajuste manual, e o arco sai dividido em partes que cabem na A1, numeradas e arrumadas nas placas, reabrindo igual no Bambu Studio.

7. **Fatia de teste da emenda** *(decidido com o Yuri em 17/12/2026: o arco inteiro é grande demais para imprimir só para testar)*:
   - [x] **2.7 Fatia de teste** (v0.1.32). *Feito em 17/12/2026:* no **mapa de montagem**, cada emenda ("1 ↔ 2") tem o botão **Fatia de teste**. Opções: **espessura** de cada lado (padrão 15 mm, de 8 a 40; nunca menos que o fundo do furo + 1,2 mm de parede + 1 mm, o biscoito de 40 mm pede 13) e **Emenda inteira** / **Só em volta do conector** (um retângulo em volta do conector maior e do número, se estiver a até 25 mm; já vem marcado quando a emenda passa de 60 mm, como o tronco do smile 4× e a faixa do arco 2×). **Abrir a fatia** monta no worker e abre como **modelo novo** (`Fatia_de_teste_1-2_{peça}.3mf`; o trabalho atual fica guardado): as duas partes voltam ao lugar da montagem, cada uma é cortada a "espessura" da emenda (e no contorno da face, com 0,3 mm de sobra, ou no retângulo do conector) pelo mesmo corte do "pôr de pé" (tampa fechada, pintura junto), ficam só os pedaços que tocam a emenda (o rendilhado não solta pedacinhos), cada fatia deita pela face cortada com a **emenda para cima** (o rasgo aberto, sem suporte), gira para caber (na diagonal se precisar), e o **conector solto** vai junto (biscoito ou pino; o ímã não, com aviso). Do 3MF da peça vai só a configuração do projeto. A divisão passou a guardar em cada emenda o plano, o retângulo das faces, os conectores (com o fundo do furo) e o lugar do número (`ops/numeros-emenda.js`). Smile 4× e arco 2× (só em volta do conector): fatias de 16 × 53 a 27 × 53 mm (15 mm de altura) em 0,1 s, numa placa. Código em `js/oficina/ops/fatia-teste.js`, `js/oficina/nucleo/fatia.js` (contas leves da tela) e `js/oficina/secoes/fatia.js`.

Pronto quando: uma fatia de teste é impressa e colada sem desalinhar *(antes: o arco rendilhado inteiro; trocado em 17/12/2026 a pedido do Yuri)*.

8. **Dividir por cor em faixas** *(Bloco 2.8, pedido pelo Yuri em 18/12/2026 com a camisa listrada do Tripo: "clicar na peça e dividir por cor, já com encaixes, agregando cores para o corte sair retilíneo")*:
   - [x] **2.8a Endireitar as faixas** (v0.1.33). *Feito em 18/12/2026:* **botão direito** (ou **segurar**, no celular) na peça → **Dividir por cor (faixas)**, ou Corte → **≡ Dividir por cor (faixas)**. O app procura, na pintura do Bambu da peça, as **bordas entre duas cores que seguem uma linha reta** (listras): junta as arestas entre cada par de cores, acha planos com uma busca robusta (sorteio de 3 pontos + ajuste), junta os pedaços da mesma borda quebrados pela pintura (escudo, gola) e mede quanto cada borda **ondula** (p90) e se ela dá a volta inteira (contorno da seção). Com **Reto no eixo** (ligado), a borda que está a até 8° de X, Y ou Z fica reta nesse eixo. A lista mostra cada borda (cores, altura, comprimento, ondulação), com marcar/desmarcar e **− / ＋** (0,5 mm); os planos aparecem na peça. **Endireitar a pintura** repinta só a faixa em volta de cada borda marcada (largura pela ondulação, de 1,5 a 8 mm): de um lado do plano a cor de baixo, do outro a de cima; triângulos que o plano atravessa ganham pintura fina (pedaços de 0,1 mm). Longe da borda e nas outras peças nada muda; uma borda não pinta por cima de outra paralela marcada. É um passo do histórico (receita com os planos; Ctrl+Z desfaz). Camisa do Tripo (937 mil triângulos): 13 bordas, 6 marcadas (Z 10,8 · 21,1 · 34,6 · 44,1 e as duas da manga); endireitar em ~3 s, as 4 do tronco passam de 2 a 3 mm de ondulação para menos de 0,1 mm e dão a volta inteira. Código em `js/oficina/nucleo/faixas.js` (achar), `js/oficina/ops/endireitar.js` (operação), `js/oficina/secoes/faixas.js` e `js/oficina/ui/painel-faixas.js` (tela).
   - [x] **2.8b Fatiar nas faixas** (v0.1.34). *Feito em 18/12/2026:* no mesmo painel, **✂ Fatiar nas faixas** (encaixe: biscoito, pino, ímã ou nenhum; número gravado nas emendas). Corta a peça nos planos das bordas marcadas, cada plano **só no contorno da borda** (não pega outro lugar da peça; um corte que não dá certo fica de fora com aviso e os outros continuam) e no modo do "Caber na A1" (cada plano corta o pedaço dele, partes numeradas, deitadas, nas placas, mapa de montagem e fatia de teste). Antes do corte a pintura da peça fica explícita; depois, **cada fatia ganha o filamento da cor que cobre mais área dela** (tampas e furos nessa cor) e, perto de cada corte, a outra cor da borda que ondulava para dentro da fatia vira a cor dela: a troca de cor fica exatamente no corte, **sem endireitar antes** (endireitar e depois cortar criava milhões de triângulos). Listra estreita (duas bordas paralelas a menos de 5 mm, como o punho da manga) não vira corte: fica pintada (e é endireitada num passo antes, se ondular). O **✦ Dividir automático** avisa das listras e tem o botão para o painel. Busca do lugar do conector muito mais rápida (grade 3D dos triângulos e só até a fundura do furo: na camisa, 222 s → 19 s, os mesmos encaixes). Correção: lado de comprimento zero (vértices repetidos do Tripo) travava a pintura fina no corte. Camisa do Tripo: 5 fatias (azul, vermelha, azul, vermelha e a de cima azul com a gola e o punho pintados), todas fechadas, 7 biscoitos, em ~19 s. Código em `js/oficina/ops/cores-faixas.js` e no `cortar.js` (`faixas`, limite por plano).

Pronto quando: a camisa do Tripo sai, com poucos cliques, em fatias de uma cor cada, com encaixes, e abre no Bambu Studio com o filamento certo em cada fatia.

### Fase 3 — Cor (Oficina, v0.3)

1. Pincel inteligente com borda lisa, balde e espelho.
2. Conta-gotas, substituir cor e paleta com os filamentos reais (aviso acima de 4 cores).
3. Textura para AMS: modelo GLB/OBJ texturizado vira 3MF pintado (a leitura do modelo colorido e a varinha com tolerância chegam antes, na etapa 1.9 "Cor suave"); mesma projeção leva o desenho da sola para cor no pôr de pé.

4. Otimizador de purga.
5. Marchetaria.

Pronto quando: um modelo GLB texturizado sai pintado em 4 cores e o otimizador mostra a economia em gramas.

### Fase 4 — Chaveiros, Biblioteca e Estúdio básico (Balcão e Estúdio, com versão própria; low poly na Oficina)

1. Texto com fontes livres, contorno automático, argola, furo para cordão, base com nome. Vai em duas partes (bloco 4.1, adiantado a pedido do Yuri antes da Fase 2):
   - [x] **4.1a Chaveiro com nome** (Balcão v0.0.1). `balcao.html` com o cartão ativo na tela inicial e o atalho "Balcão" no ícone instalado. Nome + 12 fontes livres guardadas no app (cursivas, redondas e altas, todas com acento), tamanho pela altura das maiúsculas (padrão 14 mm) ou pelo comprimento total, contorno automático cheio (borda 2,5 mm; pingos e acentos presos; nome com espaço ganha uma barrinha por trás), argola à esquerda, à direita ou em cima, furo para cordão ou sem furo (furo Ø4 mm com anel de 2 mm, parede mínima 1,2 mm até as letras). Base de 3 mm no filamento 1 e letras +1 mm no filamento 4: duas partes do mesmo objeto. Prévia 3D com as medidas, exportar 3MF para o Bambu Studio ou abrir na Oficina pela caixa de entrada. O último chaveiro fica guardado; funciona sem internet. *Feito em 16/12/2026:* `js/base/fontes.js`, `js/base/formas2d.js` (texto em contornos, união, borda e furos com o Clipper2) e `js/base/extrudar.js` (sólido fechado a partir dos contornos) ficaram na base, para placas, medalhas e Mapas usarem depois; o chaveiro em `js/balcao/`. **Mudança:** o Clipper2 é o port `clipper2-ts` 3.0.0 (Boost); o `clipper2-js` 1.2.4 tinha um erro no contorno (cantos errados) e foi trocado antes de entrar.
   - [x] **4.1b Acabamento** (Balcão v0.0.2). Aviso de traço fino para o bico 0,4 com "engrossar", letras embutidas (rentes), nome de mesa (letras em pé numa base) e guardar/abrir chaveiros pelo nome. *Feito em 16/12/2026:* traço fino = parte com menos de 0,5 mm (`partesFinas` em `js/base/formas2d.js`), "Engrossar traços finos" engrossa só essas partes; letras embutidas num rebaixo (topo liso); nome de mesa com as letras em pé sobre um trilho, perninhas ligando acentos e pingos, base de pelo menos 10 mm de fundo; guardados na coleção `projetos` com chaves `__balcao:<estilo>:<nome>` (a lista da Oficina esconde as chaves com `__`). A extrusão passou a dividir parede e tampa em pontos alinhados e a abrir pontos onde um furo encosta no contorno (conserto de frestas raras da v0.0.1).
2. Logo PNG/SVG para chaveiro de 2 a 4 cores; QR e ímã.
3. Lote de nomes e medalhas; tempo e gramas por cor para a Calculadora 3D.
4. Biblioteca de modelos da casa: formato do pacote de modelo e os primeiros modelos.
5. Low poly com cor por faceta.
6. Estúdio básico: PNG transparente, luz, cores do 3MF, marca d'água, formatos do Instagram, prova digital.

Pronto quando: 10 nomes saem numa placa com preço e prova, uma placa de versículo nova sai do modelo da casa sem usar IA, e um animal low poly sai em 3 cores.

### Bloco 4.5 — Árvore de palavras (Balcão; pedido pelo Yuri em 17/12/2026)

Gerador de **arte vazada** como as árvores da vida de MDF: a árvore com galhos ramificados e folhas em todos os ramos, as palavras e os nomes espalhados pela copa, pendurados ou apoiados nos galhos, tudo numa **peça única**, personalizada por cliente. Fica **dentro do Balcão**, com um seletor no alto do formulário ("Chaveiro | Árvore de palavras"). Uma primeira versão feita no chat (`arvore-de-palavras.html`, um arquivo só) desenhava num quadro de pixels, juntava as palavras no centro e ligava as peças soltas com pontes; serviu só de ponto de partida. Na nova, tudo é desenhado em contornos exatos (Clipper2) e a árvore cresce por **colonização de espaço** (código próprio).

Decisões do Yuri (17/12/2026): árvore no **filamento 1 (preto)** e base no **filamento 4 (branco)**; **traço mínimo de 1,2 mm** (3 linhas do bico 0,4), com opção de mudar no app; **preenchimento em grade** (nunca lightning) e **sem suporte**; espessura padrão de 4 mm na impressão. **Laser fica para depois:** o Yuri não corta a laser hoje. Se um dia entrar, é só exportar o mesmo contorno em SVG (o desenho já é vetorial) e usar traço mínimo de ~1,5 mm e espessura de 3 mm (MDF fino quebra).

1. **Etapas:**
   - [x] **4.5a Árvore natural** (Balcão v0.0.5). *Feito em 17/12/2026:* `js/balcao/arvore.js` (o desenho) e `js/balcao/arvore-tela.js` (a tela). A copa é uma oval de borda ondulada com "pontos de luz" espalhados por igual; o tronco sobe do chão e os galhos crescem passo a passo na direção da luz mais perto, dividindo-se sozinhos; a grossura de cada galho vem de quantas pontas ele segura (a ponta tem 1,5 × o traço mínimo); folhas em amêndoa nas pontas, ao longo dos galhos finos e em raminhos curtos, sem se amontoar; pé do tronco alargado com o chão reto. Tudo vira uma forma só, com os cantinhos entre galhos arredondados e os vãos estreitos demais fechados; pedaço solto é ligado por um galhinho ou sai. Folhagem **leve, média ou cheia**, **Outra variação** (o número da variação fica na receita: a mesma receita sai igual), largura exata da peça (80 a 240 mm), traço mínimo nos ajustes finos. Prévia plana no palco, refeita a cada mudança; a última árvore volta ao reabrir.
   - [x] **4.5b Palavras nos galhos** (Balcão v0.0.6). *Feito em 17/12/2026:*
     - **Palavras:** modos **Valores** (a primeira maior) e **Família** (mesmo tamanho), uma por linha (até 16); fonte (as 12 livres), tamanho (%), inclinação máxima e "Engrossar traços finos".
     - **Palavra num galho próprio:** a árvore cresce livre primeiro; cada palavra ganha um lugar espalhado pela copa, sem galho grosso por trás, e um galho que nasce de um galho da árvore, sobe em arco (nunca em barriga, que parece varal), passa por baixo das letras e afina até a ponta, com galhinhos e folhas por baixo. Cada letra senta no galho, girada pela curva.
     - **Poda e rebrota:** os galhos que passariam pelas letras são podados e os vãos voltam a crescer em volta delas. Cedilha e descendentes ganham um vão no galho; acentos, uma perninha.
     - **Avisos:** palavra que não coube; letra fina para o bico de 0,4 mm.
     - **Forma da árvore**, ajustada com o Yuri vendo as prévias:
       - copa redonda (com uma volta de pontos de luz perto da borda);
       - ondulação suave na árvore toda;
       - grossura pela regra das áreas (expoente 2), com galhos grossos que afinam com a altura;
       - folhas mais espaçadas.
     - **Ficou de fora:** o estilo "pendurada" (palavra pendurada por raminhos) não foi feito. Todas as palavras ficam apoiadas no galho.
     - **Tentativas descartadas:**
       - um crescimento "ramificado" (galhos-mestres em leque, como as fotos de referência de MDF e do aro): o Yuri achou horrível e pediu para voltar;
       - a opção **folhas ao vento** (folhas curvadas, pendendo para um lado): em duas versões não ficou bonita, e o Yuri pediu para voltar às folhas normais. Se ele quiser de novo, pedir uma foto de referência antes.
   - [ ] **4.5c Aro, coração e 3MF** (Balcão v0.0.7). Copa solta ou com **aro redondo**, **coração vazado no tronco**, passarinhos opcionais, **nome na base**; base com **encaixe justo** pela folga do perfil; prévia 3D; 3MF com árvore e base para a A1 (PLA, sem suporte, preenchimento em grade).
   - *4.5d Pedidos guardados (cliente, palavras, layout): fica para quando o Google Drive entrar (decidido com o Yuri em 17/12/2026).*

Pronto quando: uma árvore com os nomes de uma família sai numa peça só, com nenhum nome pequeno demais, e imprime deitada na A1 sem suporte, encaixando justa na base.

### Bloco M1 — Relevo (Mapas; adiantado a pedido do Yuri em 19/12/2026)

Primeiro bloco do app **Mapas** (item "relevo" da fase 6, adiantado). Três etapas, cada uma com versão, testes e commit; um PR só. Serviços de fora, grátis e sem chave, com crédito na tela: ladrilhos e busca do OpenStreetMap (Nominatim) e alturas do AWS Terrain Tiles. Escolher um lugar novo precisa de internet; o relevo já gerado abre sem.

- [x] **M1a Escolher o lugar** (Mapas v0.0.1). *Feito em 19/12/2026:* `mapas.html` com o cartão ativo na tela inicial e o atalho no ícone instalado. Mapa Leaflet 1.9.4 (BSD-2) com os ladrilhos do OpenStreetMap e **moldura parada no meio** (quadrado, retângulo com a proporção da peça, círculo): o Yuri arrasta e dá zoom no mapa por baixo dela. **Mudança do combinado:** em vez de um retângulo com alças para puxar, a moldura fica fixa e o mapa corre (no celular é bem mais fácil do que pegar alças pequenas com o dedo). Zoom contínuo (pinça e rodinha deixam a área do tamanho exato), **busca pelo nome** (Nominatim, só ao apertar Buscar; vários resultados viram lista, o escolhido é enquadrado inteiro), largura da área em km (digitar dá o zoom), tamanho da peça em mm (até 252), área, peça e escala no rótulo. A área é guardada como **centro + largura no chão** (não como zoom), igual no PC e no celular; volta ao reabrir. Código em `js/mapas/` (`geo.js` contas do Mercator, `mapa.js` mapa e moldura, `busca.js`, `padroes.js`, `app.js`).
- [x] **M1b Gerar o relevo** (Mapas v0.0.2). *Feito em 19/12/2026:* `terreno.js` escolhe o zoom dos ladrilhos (até z14 e 64 ladrilhos, uns 700 pontos de lado), baixa os ladrilhos terrarium da AWS (6 de cada vez, 3 tentativas) e monta a grade de alturas. `relevo.js` monta a peça **fechada** sem biblioteca: grade no passo escolhido, contorno da peça pela distância com sinal e **marching squares** nas células da borda (os pontos de corte são divididos entre as células vizinhas, então nada fica aberto), paredes até z = 0 e fundo (leque do centro nas formas convexas; cópia plana do topo nas outras, como o contorno de município com buracos). Altura = base + (altura − referência) × escala × exagero; abaixo do nível da água fica plano. Prévia com o `Visualizador` da base (three.js só carrega ao gerar): passo = maior lado ÷ 220 (÷ 150 no modo leve), nunca menos que 0,5 mm; a exportação usa 0,5 mm (peça de 252 mm: 514 mil triângulos em ~0,1 s, por isso ainda sem worker). As alturas da última área ficam em 'preferencias' (reabre sem internet); área mudada mostra aviso na vista 3D. **Pendências:** os slots de cor e o CSS do formulário estão copiados do Balcão (passar para a base depois); se um dia o relevo ficar lento no PC de 4 GB, levar `gerarRelevo` para um worker.
- [x] **M1c Exportar e contorno de município** (Mapas v0.0.3). *Feito em 19/12/2026:* "Exportar 3MF" refaz a peça com passo de 0,5 mm e grava com `gravar3mf` e a configuração da A1 (`assets/presets/projeto-a1.json`), sem posição: o gravador põe na placa. "Abrir na Oficina" pela caixa de entrada (`origem: 'mapas'`). Cor = slot do AMS. Formato **Contorno**: a busca pede o contorno (`polygon_geojson`, simplificado em ~30 m); `geo.js` projeta em mm (`contornoEmMm`, norte para cima, buracos e ilhas); a área é a caixa do contorno (`normalizar` põe centro e largura), o mapa fica travado com o município desenhado; o tamanho é o do maior lado. Guardados em 'projetos' com o prefixo `__mapas:` (receita) e `__mapas-dados:` (alturas, lidas só ao abrir). Mudar formato ou lugar com a vista 3D aberta volta para o mapa (o mapa escondido não tem tamanho).

Pronto quando: a Serra de Maranguape sai do mapa para um 3MF que abre no Bambu Studio sem aviso, fechada e na placa, no PC de 4 GB e no S23 Ultra.

### Fases 5 a 8

| Fase | Versão | Etapas em ordem | Pronto quando |
| --- | --- | --- | --- |
| 5. Textura | v0.5 | Procedurais e projeções → máscaras → camadas → limite por espessura e modo sem suporte → placa de amostras | A placa de amostras imprime sem furar paredes |
| 6. Geradores e Mapas | v0.6 (Balcão e Mapas com versão própria) | Caixas e tampas → organizadores de gaveta → divisórias e etiquetas → expositores → vaso low poly → caixa de coração, casa térrea e sobrado → Mapas: relevo, quebra-cabeça, cor por altitude, bandeja com nome, primeiro lar, rota do Strava | Uma caixa com tampa encaixa na primeira impressão e o quebra-cabeça da Serra de Maranguape monta sem forçar |
| 7. Personagens | v0.7 | Pino de pescoço padrão e troca de partes → proporções e pose → articulações → segmentação → faca curva e oco | Duas cabeças diferentes encaixam no mesmo corpo |
| 8. Produção | v1.0 | Arranjo nas placas → custo pelo 3MF fatiado → guia de montagem → render realista e mockups → giro 360° e card de catálogo | Um pedido de 20 unidades sai com placas, custo e fotos |

O modo turbo no Colab, se for decidido, entra junto com a fase 5.

## Riscos e testes

O maior risco é decodificar a pintura do Bambu; por isso ele é testado na fase 1, antes de qualquer outra função de cor.

| Risco | Por que importa | Como lidar |
| --- | --- | --- |
| Formato da pintura do Bambu | Gravada como árvore de subdivisão por triângulo; ler só a cor principal perde contornos | Decodificar e gravar de volta na fase 1, testando ida e volta no Bambu Studio |
| Malhas pesadas (1 milhão+ triângulos) | Navegador fica lento ou sem memória | Workers, malha simplificada na tela, limite de triângulos na exportação |
| Textura → pintura | Precisa subdividir para pegar detalhes, o arquivo cresce | Subdividir só nas fronteiras de cor; orçamento de triângulos |
| Booleanas em malha quebrada | Corte ou conector falha | Diagnóstico e reparo automático ao abrir (bloco 1.11, antes da fase 2) |
| Folga dos conectores | Varia com filamento e impressora | Peça de teste e perfil por filamento |
| Arrumação em apps (bloco 1.12) | Mover e dividir arquivos pode quebrar o que já funciona | Uma etapa por vez, sem mudar comportamento; todos os testes a cada etapa; teste de fronteira; projetos antigos reabrindo |

**Testes de validação**

- [ ] **Boneco smile azul e branco:** clicar no olho seleciona só o olho; o sorriso sai com o contorno exato; o corpo branco sai inteiro, só com o rebaixo.
- [ ] **Ida e volta do 3MF:** abrir um 3MF pintado no app, exportar e reabrir no Bambu Studio sem perder nenhuma cor. *(v0.0.2: a pintura já volta igual, conferido fatiando o smile. v0.0.3: a pintura aparece na tela, dá para trocar e apagar cor, e volta letra por letra; o `conferencia_pintura.3mf` foi conferido pelo Yuri no Bambu do PC em 28/11/2026 e bateu; falta exportar o smile pelo app e reabrir no Bambu do PC.)*
- [ ] **Arco rendilhado:** dividir para caber na A1 com biscoitos em arco e imprimir a **fatia de teste** de uma emenda: encaixa e cola sem desalinhar (a peça inteira não precisa ser impressa para o teste).
- [ ] **Teste de folga:** imprimir a placa de folgas de 0,10 a 0,30 mm com Multifila e com Voolt3D e salvar os dois perfis.
- [ ] **Lote de chaveiros:** gerar 10 nomes numa placa e conferir preço e prova digital.
