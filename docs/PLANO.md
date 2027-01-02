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
- Firebase Storage descartado: exige plano Blaze (pagamento por uso). O **Firestore** (grátis, sem cartão) guarda os "Meus arquivos" da Personalização desde o bloco 4.10, fechado para os e-mails da casa.

## Divisão em apps (decidida com o Yuri em 14/12/2026)

O sistema fica grande demais para uma tela só. Por isso o Fatiador vira **seis apps no mesmo site** (o Economizar e a Personalização entraram em 28/12/2026), com uma **base comum**. Cada app tem a própria tela, a própria versão e as próprias fases. Todos ficam no mesmo endereço (caminhos relativos), instalados como um PWA só, com uma **tela inicial** para escolher o app.

| App | Para que serve | Módulos |
| --- | --- | --- |
| **Oficina** | Editar uma peça que já existe (Bambu, Tripo, Meshy, GLB ou o 3MF que vem do chat): consertar, selecionar, pintar, cortar, conectar, texturizar | 1 Seleção, 2 Cor, 3 Corte, 4 Conectores, 5 Textura, 8 Personagens, 11 Low poly; também consertar malha (bloco 1.11), conferir suporte e guia de montagem |
| **Mapas** | Escolher um lugar e gerar o relevo | 13 Terreno: relevo, camadas do mapa, quebra-cabeça, quadro do "primeiro lar", rota do Strava |
| **Balcão** | Pedidos rápidos: preencher campos e sair o 3MF, sem mexer em malha; bom para o celular | 6 Chaveiros, 7 Geradores, 12 Modelos da casa; recebe os pacotes de modelo criados no chat (fachada, logo) |
| **Personalização** | "Meus arquivos": guardar os modelos e trocar só o nome a cada pedido, um ou a lista inteira | Bloco 4.9 |
| **Economizar** | Analisar um arquivo e devolver um 3MF que gasta menos filamento e tempo, explicando cada mudança | Bloco E1 |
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

### 5. Textura (no lugar do BumpMesh) — Oficina (feita, v0.1.99; registro na Fase 5)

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
- Segmentação automática por anatomia (cabeça, tronco, braços, pernas, pés), já com pinos: **adiantada no bloco 7.1 "Dividir boneco"**.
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
| 5. Textura (feita, falta imprimir) | Oficina | Procedurais, projeções, máscara por cor, camadas, limite por espessura, modo sem suporte, placa de amostras | Grip, madeira e pedra nos produtos |
| 6. Geradores e Mapas | Balcão, Mapas | Caixas, organizadores, divisórias, expositores, vasos low poly, caixa de coração, casa térrea e sobrado; Terreno (quebra-cabeça topográfico, primeiro lar, rota do Strava) | Embalagens e estrutura da feira |
| 7. Personagens | Oficina | Kit de personagem (pino de pescoço padrão, troca de partes, proporções, pose); segmentação por anatomia, articulações, faca com curva livre, oco com nervuras | Colecionáveis divididos e articulados |
| 8. Produção + Estúdio avançado | Oficina, Balcão, Estúdio | Arranjo nas placas, custo pelo 3MF fatiado, guia de montagem; render realista, mockups, giro 360°, card de catálogo | Produção em lote e catálogo profissional |

## Plano de implementação

A implementação anda em etapas pequenas, cada uma com uma entrega testável no seu PC e na A1. A primeira versão útil (v0.1) sai ao fim da fase 1.

### Onde estamos e próximo passo *(reorganizado em 22/12/2026, atualizado em 28/12/2026)*

> **Como manter:** este painel é curto e vale sobre o registro antigo que vem depois dele. Ao acabar cada trabalho, atualizar aqui o que foi feito, o que falta conferir e as próximas fases sugeridas. Os detalhes ficam no bloco de cada etapa. Nada começa sem o Yuri pedir.

**Versões:** Oficina v0.1.99 · Balcão v0.0.46 · Personalização v0.0.13 · Mapas v0.0.8 · Economizar v0.0.2 · Estúdio ainda não começou. O bloco 4.12 (chaveiros variados, kit por criança e bandeja, v0.0.39 a v0.0.44) vai num PR só.

**1. Falta o Yuri conferir ou imprimir** (o código está pronto)

| Ordem | O quê | App | O que decide |
| --- | --- | --- | --- |
| 1 | Teste de furo do lápis, uma tag, um letreiro e um topo de 15 cm; abrir os 3MF no Bambu Studio | Balcão | Fecha o bloco A do `PLANO-PRODUTOS.md` |
| 1b | Anel de teste da caixa labirinto e, depois, uma caixa | Balcão | A folga para girar; fecha a P5 do `PLANO-PRODUTOS.md` |
| 2 | Braço e manga do Patrick encaixados com 0,15 mm | Oficina | Se a folga do Encaixar peças (2.10) está boa |
| 3 | Placa de folgas (a nova, de 70 × 69 mm), com Multifila e com Voolt3D | Oficina | Os dois perfis de folga, a folga do furo em D e do filamento, e **as medidas da bola do pescoço** (a 7.1d já está no app com as medidas propostas) |
| 4 | Fatia de teste de uma emenda, impressa e colada | Oficina | Fecha a fase 2: o app passa para v0.2 |
| 5 | Chaveiro com flor no pingo, pingente de flor e coração de três cores | Balcão | Fecha os blocos 4.1 e 4.3 |
| 5b | Um arquivo dele no Economizar, antes e depois, fatiado no Bambu Studio | Economizar | Se os gramas e o tempo estimados estão perto; decide se vale fazer a E1c |
| 5d | Uma ponteira "Por baixo", uma "De ponta a ponta", três letras para o lápis, um "Nome vazado", um chaveiro com moldura e uma placa com flores; abrir os 3MF no Bambu Studio | Balcão | Se o furo de 8,4 / 8,0 / 7,9 mm serve deitado e se as pontes seguram; fecha a 4.11h |
| 5d2 | Uma ponteira Escolar, uma Caneta com tulipa e uma Conto de fadas, e o teste de furo da caneta; abrir os 3MF no Bambu Studio | Balcão | Se os furos de 7,8 / 8,3 / 7,7 mm seguram e se o traço da tulipa (0,9 mm) sai limpo; fecha a 4.11i |
| 5e | Um kit de criança, uma placa com nomes "variados", um par (o coração rachado e o círculo com encaixe) e uma lembrancinha com o verso gravado; abrir os 3MF no Bambu Studio e comparar o tempo e a purga com os do aviso | Balcão | Se as contas dos avisos estão perto, se a folga de 0,15 mm do par serve e se o verso sai legível; fecha o bloco 4.12 |
| 5c | Dois ou três dos "Meus arquivos" na Personalização (4.9): trocar o nome e abrir o 3MF no Bambu Studio | Personalização | Se o reconhecimento e a base que acompanha servem nos arquivos de verdade; fecha o bloco 4.9 |
| 6 | Um relevo pequeno | Mapas | Fecha os blocos M1 e M2 |
| 6b | Um olho com pupila do Destacar detalhe (2.12), encaixado com 0,15 mm | Oficina | Se a folga serve em peça pequena |
| 6c | Uma base com rebaixo para os pés (Encaixar › Base) e um animal low poly em 3 cores (Cor › Low poly) | Oficina | Se o rebaixo de 2 mm segura o pé, e se a cor troca limpa na quina |
| 6d | A placa de amostras da textura (Cor › Textura › Placa de amostras) e um boneco com hexágono só numa cor; abrir os 3MF no Bambu Studio | Oficina | Quais tamanhos saem nítidos com o bico de 0,4, se alguma parede furou e se o modo sem suporte segura nas paredes; fecha a fase 5 |
| 7 | Um boneco dividido (7.1b e 7.1c): primeiro a fatia de teste de uma junta, depois um braço e o corpo | Oficina | Se o pino em D segura e não gira, e se o pedaço de filamento serve no braço ou pulso fino |

Só na tela, no PC de 4 GB e no S23 Ultra: **a tela nova com abas (1.15): se está mais fácil achar as coisas, e se alguma ferramenta ficou na aba errada**, **as correções da varredura (1.14a a 1.14e, a lista está no Bloco 1.14)**, **Dividir boneco (7.1a e 7.1b)**, Encaixar peças (com o menino do Tripo: Fechar cada peça → Aplicar → Encaixar), face da mesa no Pôr de pé, pintura (3.1 e 3.2, com a S Pen), cores e aberturas do Tripo (2.9), faixas de cor (2.8), Caber na A1 e Dividir automático (2.4 e 2.6), palavras nos galhos (4.5b). Os passos de cada um estão no registro antigo, abaixo.

**2. Próximos blocos de código**

| Ordem | Oficina | Balcão | Mapas e Estúdio |
| --- | --- | --- | --- |
| 1 | **7.1 Dividir boneco** (7.1a, 7.1b e 7.1c feitas; 7.1d, o pescoço de bola, também, faltando o teste impresso) | **P1**: quadro de foto em camadas (a P5, caixa labirinto, está feita) | M3 Prédios |
| 2 | 3.3 Textura para AMS (feita: 3.3a, 3.3b e 3.3c) | P3: luminária; depois os blocos B (frases e placas) e C (letras com argola, taça, porta-copos) | Estúdio básico (fase 4, item 6) |
| 3 | Resto do "Preparar boneco": faixas maciças (feitas) → destacar detalhe (feito) → base para os pés (feita, v0.1.97) → aviso de partes no ar (feito na 7.2b) → botão único (feito, 2.13) | 4.5c: aro, coração e 3MF da árvore | |
| 4 | Purga e marchetaria (fase 3; feitas, 3.4 e 3.5), fase 5, textura em relevo (feita, v0.1.99) | Bloco D: clicker (só com os switches na mão) | |
| 5 | | Personalização, app próprio (bloco 4.9, feito): sugestões sem aprovação no fim do bloco, como segundo texto, texto vazado e nome em curva | |

**Varredura do app (23/12/2026):** os defeitos achados estão corrigidos (**Bloco 1.14**, 1.14a a 1.14e). Já dá para usar **mais de uma aba** da Oficina, menos com o mesmo projeto nas duas. As ideias de melhoria do fim do bloco continuam sem aprovação.

**Feito em 02/01/2027, num PR só (pedido do Yuri: "Textura em relevo (fase 5 inteira); low poly; base para os pés"):** base para os pés (v0.1.97), low poly (v0.1.98) e textura em relevo (v0.1.99). *Próximas fases sugeridas:* (1) imprimir a base, o animal low poly e a placa de amostras, e acertar os tamanhos de começar com o resultado; (2) textura nos produtos do Balcão (fundo do chaveiro, base, caixa), que hoje só existe na Oficina; (3) Estúdio básico (fase 4, item 6), para fotografar as peças.

**Próximas fases sugeridas (sugestão, não decisão):** primeiro os acertos que o Yuri pedir depois de usar a tela nova (1.15). Depois dos seis blocos, P1, quadro de foto em camadas, no Balcão. Das ideias da varredura, a mais útil parece ser o botão para baixar uma cópia de segurança de todos os projetos.

**Plano novo (pedido do Yuri em 24/12/2026):** criar peças do zero com formas, do básico ao avançado, numa aba **Criar** da Oficina. Está em `docs/PLANO-CRIAR.md`, blocos C1 a C9. **C1, C2 e C3 feitos em 24/12/2026** (v0.1.85 a v0.1.87): mesa vazia, 23 formas, somar e furar, alinhar, repetir, outra metade e as funções do dia a dia (copiar, colar, duplicar, travar…). **C4, C5 e C6 feitos em 24/12/2026** (v0.1.88 a v0.1.90): folha de desenho, peça girada, SVG por cores, texto, vazados, recipiente, divisórias e bordas. **C7, C8 e C9 feitos em 24/12/2026** (v0.1.91 a v0.1.93): tampas, roscas, dobradiça e ferragem; medidas com nome, tamanhos P/M/G, formas guardadas e modelos da casa no Balcão; caminho, luminária, torcer, dobrar e treliça. *Falta o Yuri conferir* no Bambu Studio, no PC de 4 GB e no S23 Ultra, e imprimir. *Próximas fases sugeridas:* imprimir a placa de folgas e as peças de teste do C7; pôr um modelo da casa de verdade no Balcão; depois voltar ao `docs/PLANO-PRODUTOS.md`.

**App novo (pedido do Yuri em 28/12/2026):** o **Economizar**, com a análise (v0.0.1) e o arquivo corrigido (v0.0.2) prontos. O que ficou, os limites e as próximas fases sugeridas estão no **Bloco E1**.

**Em andamento (pedido do Yuri em 23/12/2026):** seis blocos seguidos, um PR para cada, sem esperar o OK: **7.0 texto, argola e carimbo (feito, v0.1.77 a v0.1.79)** → **7.4 corte curvo (feito, v0.1.80)** → **7.1d pescoço de bola (feito, v0.1.81; falta imprimir)** → **7.3 cabeças trocáveis (feito, v0.1.82)** → **7.5 articulações (feito, v0.1.83; falta imprimir)** → **7.6 boneco oco (feito, v0.1.84; falta imprimir)**. **Os seis blocos estão prontos.** A ordem e o que cada um entrega estão no Bloco 7.0.

**Bloco anterior:** o **3.4 + 7.2**, purga, proporções e pose (escolhido pelo Yuri), feito em 23/12/2026 (v0.1.68 a v0.1.71). Falta ele conferir nos aparelhos dele, e comparar a purga do smile com a do Bambu Studio. **Depois dele:** o bloco 2.13, botão "Preparar boneco"; pronto em 23/12/2026: lista (v0.1.72), Fazer tudo (v0.1.73), conferência e escolhas guardadas (v0.1.74). Falta o Yuri usar nos aparelhos dele e abrir o 3MF no Bambu Studio. **Depois veio a Marchetaria** (bloco 3.5, v0.1.75 e v0.1.76), também em 23/12/2026: com ela, a fase 3 só tem aberta a 3.6 (base), que não é urgente. As faixas maciças (v0.1.66) e o **Destacar detalhe** (v0.1.67) foram feitos em 23/12/2026. A **3.6** (base) **não é urgente**, disse o Yuri em 23/12/2026: fica para a vez dela na ordem. O bloco 3.3 está completo: 3.3a, 3.3b e 3.3c foram feitas em 23/12/2026. A 7.1c está feita: no smile, o braço esquerdo, que ficava sem pino, agora leva um pedaço de filamento. A **7.1d** (pescoço de bola no corte) só depois de o Yuri imprimir a placa nova e aprovar as medidas da bola. O bloco 7.1 é prioridade do Yuri desde 20/12/2026 e segundo da ordem "Preparar boneco", aprovada por ele. A posição da 3.3 em relação ao resto do "Preparar boneco" e a ordem do Balcão são sugestão, não decisão.

**3. Falta o Yuri mandar ou decidir**

- Clicker: se quer entrar nesse produto e comprar switches para medir.
- Tag com NFC: diâmetro e espessura do adesivo.
- Luminária (P3): a cúpula está feita (Balcão v0.0.19); para a base, qual LED, com diâmetro e altura.

**Pendências técnicas (só quando precisar):** mover peças, girar e tamanho, organizar e projetos de `js/oficina/secoes/` para `js/base/ui/`; separar o núcleo do corte do que carrega ao abrir, se a memória apertar no PC de 4 GB.

### Registro antigo das conferências *(até 22/12/2026)*

Guardado como estava, pelos passos de conferência. Onde diz "próximo" ou "esperando o PR", vale o painel acima.

- **Próximo: bloco 2.10 (encaixar peças separadas)**, o primeiro da ordem "Preparar boneco" aprovada pelo Yuri em 22/12/2026 (item 10 da fase 2). **Feito: 2.10a, a lista de encontros (v0.1.48), 2.10b, o encaixe no formato da peça (v0.1.49), e 2.10c, parede fina, pino e tamanho (v0.1.50). Bloco 2.10 completo.** **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: abrir um boneco em peças, Corte → Encaixar peças, tocar em cada encontro e em **Encaixar**; depois mudar o tamanho para 80 % e ver o encaixe refeito. **Próximas fases sugeridas:** (1) imprimir o braço e a manga do Patrick encaixados com 0,15 mm e dizer se ficou justo ou frouxo; (2) o teste com um GLB do Tripo e um do Meshy **continua pendente**: os dois que o Yuri mandou em 22/12/2026 são bonecos inteiros, não em peças (resultado na 2.10a); falta um exportado já separado em partes; (3) o bloco 7.1 (Dividir boneco), segundo da ordem "Preparar boneco"; (4) a 3.3a, a 3.3b e a 3.3c, que esperavam este bloco e já podem ser feitas. As duas últimas **só quando ele pedir**. **Falta também ele imprimir o Patrick** e dizer se as folgas ficaram boas.

- **Depois do 2.10: bloco 7.1 "Dividir boneco"**, de volta ao plano a pedido do Yuri (22/12/2026). Prioridade dele desde 20/12/2026 ("quero essa etapa o quanto antes, assim que possível"). **Feito:** 7.1a, achar e mostrar as partes (v0.1.53, 22/12/2026), 7.1b, cortar tudo com pinos (v0.1.54, 23/12/2026), e 7.1c, pinos de boneco (v0.1.62, 23/12/2026). **Feito também:** 7.1d, pescoço de bola (v0.1.81, 24/12/2026), faltando o teste impresso. Até lá, dá para separar à mão, uma parte por vez, com o ⊘ Separar isto e o conector Pino.

- **Bloco 3.3 (textura para AMS), completo** a pedido do Yuri (22/12/2026: "Sola entra"). **Feito:** a face que vai para a mesa aparece esbranquiçada no Pôr de pé (v0.1.47). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: Corte → Pôr de pé, ver a face clara embaixo da peça. **Feito também:** 3.3a, cor lida na imagem original (v0.1.63, 23/12/2026), 3.3b, menos cliques (v0.1.64, 23/12/2026), e 3.3c, desenho da sola em cor (v0.1.65, 23/12/2026; detalhes na fase 3). A **base para peças que não param em pé** (3.6) não é urgente (Yuri, 23/12/2026). O modelo de teste é o Patrick do Tripo em GLB (150 MB, 4,9 milhões de triângulos, 7 partes): grande demais para o repositório.

- **Bloco 3.2 (conta-gotas e trocar cor), feito** a pedido do Yuri (22/12/2026, "Faça o 3.2, opção c é dispensável"): **3.2a** conta-gotas (v0.1.45) e **3.2b** trocar uma cor por outra (v0.1.46). A paleta com os filamentos reais e o aviso acima de 4 cores (3.2c) foram **dispensados**. **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra. Próximo da fase 3: textura para AMS (3.3), só quando ele pedir.

- **Bloco 3.1 (pincel, balde e espelho), feito** a pedido do Yuri (22/12/2026, "Começar bloco 3.1"). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra (com a S Pen): pintar os dois olhos de um boneco com o espelho, balde, borracha, exportar e ver as cores iguais no Bambu Studio. **3.1c feita** (v0.1.44: espelho). **3.1a feita** (v0.1.42: pincel, borracha, quinas). **3.1b feita** (v0.1.43: balde). A v0.2 continua esperando a fatia de teste impressa.

- **Bloco 2.9 (modelos do Tripo: simplificar, cores e aberturas), em andamento** a pedido do Yuri (20/12/2026, "pode fazer tudo"; nas cores, "como são modelos multipartes podem ser mais cores"; o "preenchimento" com problema é a parte de dentro das aberturas). **2.9a feita** (v0.1.35: simplificar a qualquer hora). **2.9b feita** (v0.1.36: cores do modelo para filamentos, com a parte de dentro das aberturas na cor da borda). **2.9c feita** (v0.1.37: tampar as aberturas). **Bloco 2.9 completo; falta o Yuri conferir** com o Patrick do Tripo no PC de 4 GB e no S23 Ultra. **Correção v0.1.38** (21/12/2026, achada na conferência do Yuri com o Patrick vestido com a camisa do Fortaleza): (1) as cores perdiam detalhe — o escudo ficava sem as letras "FORTALEZA", as listras brancas saíam serrilhadas e a borda verde virava cinza; agora a borda entre as cores tem **detalhe fino** (pintura fina do Bambu, pedaços de até 0,2 mm, seguindo a cor do modelo), as manchinhas limpas por padrão caem de 3 para **0,5 mm²**, as cores são agrupadas pelos cantos (a mistura na borda entre duas cores não vira cor a mais) e uma cor pequena mas bem diferente que forma um desenho ganha filamento; (2) o 3MF saiu todo preto (a cor do modelo não tinha virado filamento) e com peças passando da placa (o Bambu acusou "limite da placa"); agora **Exportar 3MF avisa antes** dos dois casos, com "Transformar em filamentos" e "Arrumar nas placas", e as propriedades dizem quando uma peça passa da borda. **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: prévia das cores do Patrick (letras do escudo e listras lisas), exportar e abrir no Bambu Studio com as peças na placa e as cores certas.

- **Bloco 4.3 (lote de nomes e enfeites, Balcão), feito** a pedido do Yuri (20/12/2026, "faça tudo"), depois de ver um gerador de chaveiros com lote de nomes e as flores que a esposa dele pendura nos chaveiros. **4.3a feita** (Balcão v0.0.7: lote de nomes nas placas, 3MF único ou ZIP com um arquivo por nome, gramas). **4.3b feita** (Balcão v0.0.8: enfeites no chaveiro e no pingo do "i", pingentes soltos e o produto Pingentes). **4.3c feita** (Balcão v0.0.9: segunda linha, formato da base e borda em outra cor). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra e imprimir um chaveiro com flor no pingo, um pingente de flor e um coração de três cores.

- **Bloco M2 (Cores, água e ruas, app Mapas), feito** a pedido do Yuri (19/12/2026, "pode começar"). Combinado: o relevo fica **liso e natural** por padrão e também existe a opção **em degraus**, para ele comparar na impressão; modo **econômico** com ruas e rios marcados no relevo na cor do terreno; prédios no bloco M3. **M2a feita** (Mapas v0.0.4: cores por altura, mar, degraus, estimativa de trocas, filamentos do AMS editáveis); **M2b feita** (Mapas v0.0.5: água e verde do OpenStreetMap, modos Uma cor / Econômico / Detalhado, camadas coloridas ou no relevo, crédito no fundo), a pedido do Yuri ("pode fazer a M2b e c", 19/12/2026). **M2c feita** (Mapas v0.0.6: ruas e estradas, quantas ruas pelo tamanho da área, largura fixa, ferrovia e trilhas opcionais, ruas desenhadas sobre o mapa). **Bloco M2 completo**; o M3 (prédios) só quando o Yuri pedir. **Mapas v0.0.7 (19/12/2026), a pedido do Yuri:** nos Mapas o preto e o branco deixaram de ser fixos (deixavam o mapa feio); as cores principais da imagem do mapa viram os quatro filamentos (1 terreno, 2 água, 3 verde, 4 ruas), todos editáveis e guardados à parte do Balcão. **Bloco M1 conferido em parte:** o Yuri gerou e exportou o 3MF (19/12/2026), ainda não imprimiu. Falta conferir no S23 Ultra, o Contorno, os guardados e imprimir um relevo pequeno.

- **Bloco 2.8 (dividir por cor em faixas) completo** a pedido do Yuri (18/12/2026, "faça tudo"): 2.8a endireitar as faixas (v0.1.33) e 2.8b fatiar nas faixas (v0.1.34). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: abrir o 3MF da camisa do Tripo ("Abrir completo"), botão direito (ou segurar) na camisa → Dividir por cor (faixas), conferir os planos, ✂ Fatiar nas faixas, ver as 5 fatias em azul e vermelho com biscoitos, exportar e abrir no Bambu Studio (cada fatia com o filamento dela), Ctrl+Z; e imprimir duas fatias para ver o encaixe. Esperando a conferência e o PR.

- **Árvore de palavras (bloco 4.5), em andamento:** 4.5a (Balcão v0.0.5) e **4.5b (Balcão v0.0.6, palavras nos galhos)** feitas em 17/12/2026. **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: Balcão → Árvore de palavras, digitar nomes, trocar Valores/Família, fonte, tamanho, folhagem e variação, ver os avisos. **Próximo: 4.5c** (aro, coração, nome na base, base de encaixe e 3MF), só quando ele pedir.
- **Última versão:** Oficina v0.1.55 (não perder trabalho, falta conferir; a v0.1.54, Dividir boneco: cortar com pinos, falta conferir; a v0.1.53, achar as partes, também; a v0.1.52, folga onde o pino não cabe, a v0.1.51, correções do Encaixar peças, a v0.1.50, parede fina, pino e tamanho no Encaixar peças, falta conferir; a v0.1.49, encaixe no formato da peça, a v0.1.48, lista de encontros, a v0.1.47, face da mesa no Pôr de pé, também), **Balcão v0.0.13** e Mapas v0.0.7. **Etapa 2.7 (fatia de teste da emenda) feita** (17/12/2026, v0.1.32): é a última etapa programada da fase 2. **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra: dividir o arco ou o smile aumentado, tocar em "Fatia de teste" numa emenda do mapa de montagem, abrir, exportar, **imprimir e colar** as duas fatias. Se encaixar e ficar alinhado, a fase 2 fecha e o app passa para **v0.2**. Antes: **Correção v0.1.28** (17/12/2026, achada na conferência do Yuri): o 3MF de modelos que não vieram do Bambu (placa de teste, STL, OBJ, GLB) sai com a configuração da A1 (antes o Bambu abria "só a geometria", com as peças fora da placa); e separar uma região da cor da própria peça pergunta o filamento da camada (antes ia sozinha para o 1, o preto). **Falta o Yuri conferir:** exportar a placa de teste e abrir no Bambu Studio sem o aviso laranja e com as peças na placa 1; separar o sorriso branco do smile azul e branco e escolher a cor.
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
| `js/mapas/`, `js/balcao/`, `js/economizar/`, `js/estudio/` | Cada app novo, quando começar |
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
  - **1.11c4 Face de encaixe por dentro.** Quando a linha da cor não fecha com uma tampa reta (ela fica numa dobra, como o tênis embaixo da calça, ou dá a volta num lugar que a tampa atravessaria, como a manga encostada no tronco ou a mão no bolso), o recorte não para mais em "linha torta demais": a face de encaixe é feita **por dentro da peça**. — ✅ **Feita na v0.1.39** (22/12/2026). Escrito do zero (`js/oficina/nucleo/face-dentro.js`): a peça vira uma grade de voxels (0,3 a 0,8 mm, conforme o tamanho), cada ponto da pele recebe "peça" ou "corpo" pela distância até a linha da cor, uma casca de 1,2 mm entra **reta na pele** e o meio é preenchido por um campo liso (sem degraus); a superfície do meio vira o cortador, que é alisado e cortado da peça com o manifold-3d (`js/oficina/ops/recorte-dentro.js`). Lascas menores que 1 mm³ voltam para a vizinha e pedaços sem volume somem. O app avisa quando uma face "volta para trás" e a peça pode prender. A tampa reta continua sendo usada quando dá. Cada triângulo troca de lado no máximo uma vez (o recorte não fica indo e voltando entre "manchas"). A busca da linha alisada ficou ~10× mais rápida (manga do cartoon boy: de 5 min para ~30 s).
  - **1.11c5 Pinos na face do recorte.** — ✅ **Feita na v0.1.40** (22/12/2026). No "Recortar seleção", escolha nova **Com pino** (padrão) / **Sem pino**. Cada face do recorte (plana ou curva) ganha um furo nas duas peças e um **pino solto** (Ø5 × 12 mm, impresso deitado), com a folga do perfil escolhido (0,15 mm por lado de partida) e chanfro na entrada. O lugar é o ponto mais longe da borda da face; se não couber com parede de 1,2 mm, tenta pinos menores (até Ø3) e mais curtos; se nem assim, avisa e deixa a face sem pino. Escrito em `js/oficina/ops/pinos-recorte.js`. Receitas antigas continuam sem pino.
  - **1.11c6 Corte reto perto da cor.** — ✅ **Feita na v0.1.41** (22/12/2026). Quando o recorte sugere o corte reto no lugar dele, o corte já vem com o **contorno certo** (o da cor, não a peça inteira naquela altura) e com a **cor trocando exatamente no corte**: cada lado fica com a sua cor numa faixa do tamanho da distância da linha ao plano (de 1,5 a 8 mm), sem sobrar listra da outra cor. Por dentro: `coresDaLinha` em `js/oficina/nucleo/corte.js`.

  Pronto quando: o "cartoon boy" do Tripo cru (`testes/modelos/cartoon boy 3d model(1).3mf`, 9 partes brancas) vira um corpo fechado com as partes pintadas, alisado, e sai recortado em cabeça, camisa, mangas, braços, calça e tênis com **faces de encaixe lisas** (sem degraus, sem beiradas abaixo de 1,2 mm, cada peça encaixa numa direção), recebe os pinos sem erro e reabre igual no Bambu Studio. — **Quase (v0.1.41):** fundido e alisado, o cartoon boy sai recortado em cabeça (com o cabelo pintado nela), camisa, 2 mangas, 2 braços com as mãos, calça e 2 tênis, tudo fechado, com pinos, e o 3MF reabre igual (teste automático). Falta: (1) as mangas, os braços e a camisa avisam que parte da face "volta para trás" (25 a 48%): no modelo do Tripo a manga é um tubo fino em volta do braço, então essas peças podem precisar de um corte reto antes ou de cola; (2) a confirmação do Yuri no PC e no S23 Ultra.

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

### Bloco 1.14 — Correções da varredura (pedida pelo Yuri em 23/12/2026; feito: 1.14a a 1.14e)

O Yuri pediu "uma varredura completa no app, e pesquise por bugs, problemas, e veja como ele pode melhorar". A varredura foi só diagnóstico. Os testes automáticos passaram: 605 de unidade e 1.118 conferências no navegador. Uma falhou, "projeto guardado abre igual" (boneco), por pressa do próprio teste: ele procura o botão Continuar antes de o botão aparecer. O app abriu certo ao repetir. Os defeitos abaixo são de situações que os testes ainda não cobrem.

Como foi achado: **[visto]** = aconteceu com o app (ou a função) rodando; **[código]** = só lido no código, falta provar.

**1.14a — Não perder trabalho (Oficina)** (v0.1.55, feita em 23/12/2026; pedido: "Começar a 1.14a")

- [x] **Duas abas da Oficina:** cada aba tem o próprio rascunho e os próprios pontos de restauração. A limpeza só leva o que é de aba fechada. "Continuar de onde parou" oferece só o trabalho de aba que fechou; ao recarregar, cada aba volta ao dela. Trabalhos de abas fechadas: os 2 mais novos esperam o Continuar, e os outros sem nome viram projeto "não salvo". O **mesmo projeto** em duas abas: o app avisa, porque a última que salvar é a que fica.
- [x] **Arquivo ruim com trabalho aberto:** o app avisa e volta sozinho ao trabalho, com os passos, as peças escondidas e a câmera. O mesmo se um desfazer, uma edição de passo ou uma operação pesada cair no meio. Se o ponto de restauração sumiu ou estragou, ele refaz pelo original.
- [x] **Adicionar modelo com textura grande:** o limite da textura fica anotado no passo "Adicionar", então o modelo volta igual em qualquer aparelho e a pintura não se perde. Vale para o que for adicionado daqui em diante: projeto antigo que já perdeu a pintura não a recupera.
- [x] **Peça escondida ou copiada troca de número:** cada peça tem um número fixo. Depois do desfazer, a escondida, a escolhida e a copiada são as mesmas. Outro projeto não herda nada.
- [x] O app pede ao navegador para não apagar os projetos quando o disco encher. Quem decide é o navegador; com o app instalado, a chance de ele aceitar é maior.
- [x] Achado no caminho: exportar **por cima do arquivo aberto** fazia o desfazer falhar, porque o app relia o arquivo do disco. Agora ele usa a cópia guardada no navegador (na aba anônima, não).

**Falta o Yuri conferir a 1.14a:** (1) abrir a Oficina em duas abas, com peças diferentes, excluir ou cortar na primeira, abrir outra peça na segunda e dar Ctrl+Z na primeira; (2) com uma peça aberta, tentar abrir um arquivo que não é modelo (renomear uma foto para .stl) e ver o trabalho continuar.

**1.14b — Atalhos (Oficina)** (v0.1.57, feita em 23/12/2026)

- [x] Ctrl+Z, Ctrl+Y, Ctrl+S, Ctrl+E e Ctrl+O funcionam depois de clicar numa caixinha ou mexer num controle deslizante. Em campo de texto ou número, Ctrl+S e Ctrl+E também; o Ctrl+Z ali continua desfazendo só o que foi digitado.
- [x] Com uma lista de escolha no foco, as setas trocam a opção e a peça fica parada.
- [x] No modo corte, Enter num botão escolhido com o Tab (ou num item do menu) aciona o botão e não corta. Depois de clicar numa opção com o mouse, Enter continua cortando.

**1.14c — Balcão** (v0.0.17, feita em 23/12/2026; pedido: "fazer tudo em blocos e no final de tudo faz um pr só")

- [x] **Dois clientes com o mesmo nome e estilo:** o app pergunta se guarda outro ("Ana (2)") ou atualiza o que está aberto. Vale para chaveiro, lote, produtos planos e Mapas. Dois lotes que só começam igual não se misturam mais.
- [x] **Emoji ou coração no nome:** nenhuma das 12 fontes tem. Agora sai do nome com aviso e a dica do enfeite "Coração", e a amostra da fonte não mostra o que não vai sair. Vale para chaveiro, lote, produtos planos e árvore.
- [x] **Lista colada do WhatsApp:** saem data, hora, remetente, traço, bolinha e número da frente, e as linhas "Mídia oculta".
- [x] **O × dos guardados tem Desfazer** por 10 segundos (Balcão e Mapas).

**1.14d — Mapas e internet ruim** (Mapas v0.0.8 e Oficina v0.1.56, feita em 23/12/2026)

- [x] **Wi-Fi conectado que não responde:** o app abre sempre pela cópia guardada no aparelho, em menos de 1 s nos testes, com qualquer internet.
- [x] **Versão nova:** o app baixa tudo por trás e mostra **Atualizar** (grava o trabalho antes). Na tela inicial entra sozinha; sem tocar em nada, entra quando o app fecha. Com outra aba aberta ele não troca, para não misturar arquivos de duas versões. **Regra que nasce daqui:** mudou qualquer arquivo do app, mude a versão; sem isso ninguém recebe a mudança.
- [x] **Mapas:** quadro com o que está baixando e botão **Cancelar**. Limites de tempo: 20 s por pedaço do relevo, 45 s por servidor do OpenStreetMap (são dois), 15 s na busca. Sem a água, o relevo sai assim mesmo, com aviso.
- [x] **Degrau falso na borda do relevo:** corrigido. Relevo guardado com esse defeito baixa as alturas de novo ao gerar.
- [x] Os descompressores de GLB (Draco e meshopt) ficam guardados para usar sem internet.

**1.14e — Leitura de arquivos e detalhes** (v0.1.58, feita em 23/12/2026)

- [x] **3MF colorido de outros programas** (cores padrão do 3MF, por peça ou por triângulo) abre com a cor, como um GLB: dá para levar aos filamentos com "Cores do modelo para filamentos" (seção Consertar). Cor que vem de uma imagem dentro do 3MF ainda não abre: o app avisa.
- [x] OBJ com cor de 0 a 255: quem decide a escala é o arquivo inteiro, então o valor 1 continua escuro.
- [x] STL de texto, OBJ e PLY com número inválido: a face sai, o app avisa quantas foram, e as medidas ficam certas. STL e PLY pela metade dizem que vieram pela metade.
- [x] A foto do 3MF é refeita quando a peça mudou. Sem mexer em nada, volta a do arquivo.
- [x] A tela vazia cita também GLB, PLY e .lyke. No S23, a versão não encosta mais no sol e o botão Apps tem 44 px; o logo saiu do topo da Oficina no celular para dar lugar.
- [x] Testes novos para cada defeito do bloco.

**Falta o Yuri conferir (1.14b a 1.14e):**

1. *Atalhos (PC):* na Oficina, excluir uma peça, clicar numa caixinha qualquer e dar Ctrl+Z: a peça volta.
2. *Balcão:* guardar dois chaveiros "Ana"; o app pergunta. Apagar um no × e tocar em Desfazer. Colar uma lista do WhatsApp em "Lote de nomes".
3. *Mapas:* Gerar relevo e tocar em Cancelar no meio.
4. *Internet:* abrir o app uma vez com internet, desligar o Wi-Fi e abrir de novo.
5. *Arquivos:* abrir um 3MF colorido que não seja do Bambu; cortar uma peça, exportar e ver a foto nova do arquivo.

**Ideias de melhoria (fora das correções, só se o Yuri quiser):** quantidade por nome no lote ("Ana 2x"); guardados do Balcão com busca e nome do cliente; botão para baixar uma cópia de segurança de todos os projetos (até o Google Drive entrar).

**O que não foi olhado a fundo:** as contas de corte, encaixe e conserto (passaram nos testes, mas não foram relidas linha a linha), aparelhos reais (tudo rodou em computador simulando o PC de 4 GB e o S23) e o 3MF aberto no Bambu Studio.

#### Bloco 1.15 — Tela com abas (pedido pelo Yuri em 23/12/2026)

> Pedido: *"quero mudar o visual, com abas em cima e na direita, uma mistura do bambu studio e silhuete, tente organizar de uma maneira que facilite […] ao passar o mouse por cima pode aparecer um informativo sobre o que o botao faz"*. O Yuri viu uma prévia clicável e aprovou. Vai em três etapas, num PR só. Vale para a Oficina; Balcão e Mapas ficam para depois.

**1.15a — Abas, fita e painel** (v0.1.59, feita em 23/12/2026)

- [x] **Abas em cima**, cada uma com a fita de ferramentas: Mesa, Consertar, Selecionar, Cor, Cortar, Encaixar.
- [x] **Abas à direita:** Ajustes (só as opções da ferramenta em uso, com o botão principal sempre à vista embaixo), Peças, Filamentos, Histórico, Modelo, Ajuda. O painel recolhe.
- [x] **Todas as funções de antes** têm lugar, e os atalhos são os mesmos: o atalho leva à aba certa. Esc sai do modo e deixa as opções à vista.
- [x] **Vistas em coluna no canto direito e avisos no canto esquerdo:** no meio, embaixo, eles tapavam a base da peça.
- [x] A tabela única das ferramentas é `js/oficina/ferramentas.js`; quem liga cada uma é `js/oficina/secoes/abas.js`. No painel, `data-f` diz de quais ferramentas é cada bloco e `data-l`, de quais abas da direita.
- [x] Teste no navegador que clica em todas as ferramentas, no PC, no tablet e no S23.

**1.15b — Dicas, busca e frase de ajuda** (v0.1.60, feita em 23/12/2026)

- [x] **Dica no botão** (`js/base/ui/dica.js`): nome, o que faz e atalho, com o mouse parado, com o foco do teclado ou com o dedo segurando. O texto é o `title` de cada botão.
- [x] **Botão apagado explica o motivo.** As frases estão em `js/oficina/nucleo/motivos.js`; botão novo que pode apagar ganha uma linha ali.
- [x] **Procurar (Ctrl+K):** acha ferramentas, abas da direita e ações do menu, também por outras palavras ("buraco", "aumentar").
- [x] **Frase sobre a peça:** o que fazer agora, mudando com o andamento. Desliga na aba Ajuda; no celular, some ao tocar na peça.
- [x] **Lembra a última aba** e a última ferramenta de cada aba.

**1.15c — Celular e tablet** (v0.1.61, feita em 23/12/2026)

- [x] **Botão Vista no celular** (antes não havia como escolher a vista por ali).
- [x] **Barrinhas sem repetir a fita:** escolher ferramenta é só na fita; a barrinha tem as opções. Com o painel aberto em Ajustes, ela some.
- [x] **Tablet:** as seis abas cabem em cima; vistas e frase ao lado do painel aberto.
- [x] No celular, um aviso de informação por vez, e o toque passa por ele até a peça.

**Sugestões para depois (sem aprovação):** levar o visual de abas para o Balcão e os Mapas; deixar o Yuri fixar as ferramentas preferidas numa aba "Favoritas"; uma visita guiada de 5 passos na primeira vez.

### Fase 2 — Divisão e conectores (Oficina, v0.2)

1. Painel de conectores após cada corte; biscoito em arco e pino com posicionamento automático. Vai em três partes (bloco 2.1, pedido inteiro pelo Yuri em 16/12/2026):
   - [x] **2.1a Biscoito em arco** (v0.1.14). *Feito em 16/12/2026:* no corte, **Conector: Biscoito (padrão) / Pino / Nenhum**. O biscoito é uma lente chata solta (duas meias-luas, 3 mm de espessura), impressa deitada, metade em cada peça; cada face cortada ganha o rasgo da meia-lente com folga de 0,15 mm em toda a volta (o biscoito não joga), chanfro de 0,4 mm na boca e reservatório de cola de 0,4 mm no meio do fundo. Vai na direção comprida da face, longe das bordas, com parede de 1,2 mm em volta e no fundo (conferido com raios dos dois lados); nas faces compridas vão dois. Tamanho automático de 40 a 20 mm (a altura de cada metade é 1/4 do comprimento, até 10 mm); se não couber, tenta 16 e 12 mm (avisa) e depois pino (avisa). Comprimento e quantidade (Auto/1/2) ajustáveis. Código em `js/oficina/ops/conectores.js` (pino e biscoito juntos; a tampa do corte ficou igual para os dois). Receitas antigas com pino continuam iguais.
   - [x] **2.1b Painel de conectores** (v0.1.15). *Feito em 16/12/2026:* depois de cada corte com conector, o painel da esquerda (no celular, a folha de baixo) mostra **Conectores do corte**: a face cortada desenhada vista de cima do corte, com os conectores numerados. Toque para escolher; arraste com o mouse, o dedo ou a caneta (fica vermelho enquanto não couber); setas do teclado também movem. No escolhido: tipo (biscoito/pino), comprimento ou diâmetro, girar 15° e 90° (biscoito) e tirar. **＋ Pôr conector** põe mais um no lugar livre; **Automático** volta a escolher sozinho. Cada mudança refaz o corte a partir da receita (lista `conectores` guardada no passo do histórico, nada de cópia do modelo); o que não couber (fora da face, parede fina, raso, encostado em outro) fica de fora com aviso e aparece em vermelho na lista. Desfazer/refazer e projetos salvos trazem o painel de volta. Código em `js/oficina/nucleo/encaixes.js` (contas leves), `js/oficina/ui/painel-encaixes.js` e `js/oficina/secoes/encaixes.js`.
   - [x] **2.1c Escala depois do corte** (v0.1.16). *Feito em 16/12/2026:* no modo Peças, mudar o tamanho (%, régua, medidas com a proporção travada, "Caber na mesa") de peças que saíram de um corte com conector **refaz o corte** no tamanho novo em vez de esticar tudo: a receita do corte ganha `escala: { fator, objetos }` (as peças crescem antes do corte, em volta do centro de baixo delas, e os planos vão junto). Os conectores automáticos são escolhidos de novo no tamanho final; os postos à mão acompanham a face (o lugar cresce, o tamanho do conector fica). Folga, chanfro e cola não mudam. As peças do mesmo corte mudam juntas; "100 %" volta ao tamanho de antes. Tamanho diferente em cada eixo, ou junto com peças de fora do corte, escala como antes e avisa. Fica no mesmo passo do histórico ("…, tamanho 150 %").
2. Perfis de folga com placa de teste. Vai em duas partes (bloco 2.2, 16/12/2026). O Yuri usa PLA da **Multifila** quase sempre e às vezes **Voolt3D** (não eSUN):
   - [x] **2.2a Perfis de folga** (v0.1.17). *Feito em 16/12/2026:* perfis **Multifila** (padrão) e **Voolt3D**, os dois com 0,15 mm até a placa de teste; criar, renomear, mudar a folga (0,05 a 0,50 mm, de 0,005 em 0,005), marcar o padrão e apagar. **Filamentos do AMS:** cada filamento (1 a 4…) é ligado uma vez a um perfil; o corte usa o perfil do filamento das peças (sem ligação: um perfil cujo nome aparece na marca/perfil do filamento no 3MF; senão o padrão; peças de perfis diferentes: o padrão, com aviso). No corte, a linha **Folga** mostra o perfil em uso e deixa escolher outro; **Perfis…** abre a lista. A receita do corte guarda a folga (número) e o perfil (`perfil: id`): mudar um perfil não mexe nos cortes feitos, mas o painel oferece **"Usar a folga dos perfis em todos os cortes"** (refaz no mesmo passo). O rótulo do histórico mostra a folga quando não é 0,15. Guardados na camada de armazenamento (coleção `perfis`, chave `folga`), comum a todos os apps (`js/base/perfis-folga.js`; o quebra-cabeça dos Mapas vai usar).
   - [x] **2.2b Placa de teste de folga** (v0.1.18). *Feito em 16/12/2026:* em **Perfis…**, **Abrir a placa** gera (no aparelho, pela mesma rotina do corte) uma placa de 70 × 46 × 8 mm com 5 rasgos de biscoito 16 × 3 e 5 furos de pino Ø 5, de 0,10 a 0,30 mm, números em relevo de 0,6 mm (em centésimos, parte própria), um biscoito e um pino soltos; abre como modelo novo (`Placa_de_teste_de_folga_{perfil}.3mf`). Depois de imprimir, **"qual encaixou melhor?"** (10 a 30) grava a folga no perfil com a data do teste (`testado`). Os números são uma casca fechada por algarismo (sem "sujeira"). Código em `js/oficina/ops/placa-folga.js`. *Na v0.1.62 (7.1c) a placa passou a 70 × 69 × 8 mm, com mais três filas: furo em D, furo de filamento e encaixe da bola do pescoço.*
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

9. **Modelos do Tripo: simplificar, cores e aberturas** *(Bloco 2.9, pedido pelo Yuri em 20/12/2026, "pode fazer tudo", com o Patrick do Tripo em OBJ com textura: 4,9 milhões de triângulos, cores misturadas e a parte de dentro das aberturas escura e manchada)*:
   - [x] **2.9a Simplificar a qualquer hora** (v0.1.35). *Feito em 20/12/2026:* antes só dava para simplificar ao abrir, e só quando o app achava o modelo grande demais para o aparelho (o OBJ do Patrick, com 213 MB, não pedia). Agora a seção **Consertar** tem o bloco **Simplificar** (e as propriedades, um atalho "simplificar" ao lado dos triângulos): **deixar com** (3 milhões a 20 mil; o sugerido é perto de 1 milhão nos modelos enormes, metade nos outros), **pode mudar até** (0,05 mm; 0,005 a 1 mm) e **só as peças escolhidas**. Prévia Antes | Depois, Aplicar, Ctrl+Z. Por dentro (`ops/simplificar.js`): cada parte separada, e dentro dela cada cor da pintura do Bambu separada com a borda travada (a linha entre as cores não anda); pintura fina e costura/suporte pintados ficam como estão; a cor do modelo vai pela cor de cada ponto; o erro é absoluto (mm) no meshoptimizer; pontos repetidos (comuns no Tripo) ficam parados e são separados de novo por leque, e se ainda sobrar fresta ou dobrinha o conserto leve fecha. Tripo de referência: 2,1 milhões → 500 mil em ~3 s, fechado e com a área de cada cor igual (diferença < 1 %).
   - [x] **2.9b Cores do modelo para filamentos** (v0.1.36). *Feito em 20/12/2026:* bloco **Cores do modelo para filamentos** na seção Consertar (e o botão **Transformar em filamentos** na seção "Cor do modelo" das propriedades), só em modelos com cor própria. **Cores por peça** (automático ou 1 a 6; dá para ajustar peça por peça), **no máximo** no total (8; de 1 a 16, acima de 4 o app avisa da troca de carretel), **limpar manchinhas menores que** 3 mm² e **pintar a parte de dentro das aberturas com a cor da borda**. Prévia com os filamentos (cor e %), as cores de cada peça e a lista das aberturas achadas, com caixinha (desmarcar uma, como uma boca aberta, refaz a prévia sem ela). Por dentro: `nucleo/aberturas.js` separa a superfície pelas quinas (30°) e marca como abertura o pedaço cercado de quina que aponta para um lado só e fica **afundado** em relação à própria borda (o primeiro jeito, por "quanto céu o ponto enxerga", não achava as bacias rasas do Tripo e era lento); `ops/cores-filamentos.js` agrupa as cores de cada peça em Lab (k-médias pesado pela área, sempre na mesma ordem), junta as parecidas entre peças (ΔE < 12) e até caber no máximo, limpa as manchinhas pela cor do vizinho, dá à abertura a cor da borda, põe a cor principal como filamento da peça e o resto como pintura do Bambu. A cor do modelo fica guardada. Tripo de referência com "textura" simulada: as 6 cores voltam, as 4 aberturas (pescoço, as duas pernas do short e a boca) ficam de uma cor só, em ~2 s.
   - [x] **2.9c Tampar as aberturas** (v0.1.37). *Feito em 20/12/2026:* bloco **Tampar as aberturas** na seção Consertar. A parte de dentro de cada abertura (pescoço, mangas, cintura) vira uma tampa: a peça fica maciça e a tampa sai na cor da borda. Prévia com a mesma lista de aberturas com caixinha da 2.9b (a lista desmarcada vale para as duas). Por dentro (`ops/tampar-aberturas.js`): para cada abertura (achada por `nucleo/aberturas.js`), tira os triângulos dela, acha a volta da borda (pontos "beliscados" e ilhas soltas entram na abertura), tampa com triângulos planos (earcut) se a borda é quase plana ou com uma membrana curva se não é, vira a tampa no mesmo sentido da bacia tirada e confere se ela cruza a peça; se cruzar, a área tirada cresce sobre os triângulos raspados e tenta de novo (até 12 voltas); um raspão mínimo na beirada é aceito com aviso, e se não der, a abertura fica como estava, com aviso. A tampa leva a cor que mais aparece na volta (filamento, pintura do Bambu e cor do modelo). A tampa fica na quina onde a bacia começa (num pote com parede reta acima do fundo, o degrau da parede fica). Tripo de referência: pescoço (curva, raspão de 10 triângulos) e as duas pernas do short (plana e curva) tampados, fechado e com as faces no sentido certo, em ~5 s; a boca do Patrick fica de fora sozinha.
   - [x] **Correção v0.1.38 (cores com detalhe e avisos ao exportar).** *Feita em 21/12/2026*, achada na conferência do Yuri (Patrick com a camisa do Fortaleza: "corrigir as cores perde detalhes importantes"; e o 3MF abriu no Bambu todo preto e com peças passando da placa). Nas cores (`ops/cores-filamentos.js`): **detalhe fino** (caixinha, ligada por padrão; receita `fino`): o triângulo que tem vizinho de outra cor vira uma árvore da pintura do Bambu (até 4 divisões, pedaços de até 0,2 mm) e cada pedaço pega a cor do modelo naquele ponto (mistura dos cantos); só valem a cor do triângulo e as dos vizinhos (pintinha solta não aparece) e a peça espelhada recebe a árvore na ordem do arquivo. As cores de cada peça são agrupadas pelos **cantos** (a média do triângulo na borda era a mistura das duas cores e virava cor a mais), a mistura de duas cores que não tem miolo é ignorada, e uma cor **pequena mas bem diferente** (ΔE ≥ 30, pelo menos 0,2 % da peça, formando um desenho e não pintinhas) ganha filamento. Manchinhas: padrão de 3 para **0,5 mm²**. Na exportação (`secoes/exportar.js` e `avisosDaExportacao` em `js/base/pecas.js`): antes de gravar, avisa da cor do modelo que não virou filamento ("Transformar em filamentos" leva ao bloco) e das peças que passam da placa ou da altura da A1, contando as de STL/OBJ onde a exportação vai pôr ("Arrumar nas placas"); as propriedades dizem "N peças passam da borda da placa" em vez de "espalhados em mais de uma placa". Camisa listrada de teste (textura com listras de 1 mm, escudo com borda verde e letras de 0,6 mm): 4 cores, letras 100 % azuis (antes 0 %), cor errada em ~5 % da área (o limite da textura conhecida só nos cantos; antes ~10 %); 2 milhões de triângulos com 186 mil na borda em ~4 s.

Pronto quando: o OBJ do Patrick abre, fica com 1 milhão de triângulos, sai em poucas cores limpas (cada peça com as dela) e com as aberturas numa cor só ou tampadas, e abre no Bambu Studio com a pintura certa.

10. **Preparar boneco** *(ordem aprovada pelo Yuri em 22/12/2026: "Sim, registre a ordem"; nasceu do teste do Patrick feito fora do app: "é o que eu quero que meu app faça")*. Um bloco por vez, cada um com o plano combinado antes:
   1. **Encaixar peças separadas** (bloco 2.10, plano abaixo).
   2. **Dividir boneco inteiro** (bloco 7.1, plano abaixo): cabeça, tronco, braços, pernas e pés, já com pinos. *(Incluído aqui a pedido do Yuri em 22/12/2026.)*
   3. [x] **Faixas maciças** (bloco 2.11, v0.1.66, feito em 23/12/2026): roupa listrada em que cada faixa é de uma cor só, por dentro e por fora, com a peça inteira (continua o 2.8).
      - *Correção do Yuri durante a etapa (23/12/2026):* a troca de cor **segue a marca que já está na peça** (o sulco da camisa sobe e desce); não é um corte reto por cima dela. Vale sobre o "reta" escrito no teste do boneco de camisa listrada.
      - *Feito:* em Cortar › Por faixas, botão **Faixas maciças**, com prévia das trocas desenhadas na peça e a altura de cada faixa. "Troca de cor": **Seguir as marcas** (padrão) ou **Reta, deitada** (uma altura só, a da frente; as costas seguem a frente). A peça vira um objeto com uma parte por faixa. Por dentro (`nucleo/marcas.js`): a linha da pintura é alisada e encostada no sulco, vira uma superfície curva, a peça é entortada para ela ficar plana, cortada com o corte de sempre e desentortada; as duas tampas usam os mesmos triângulos. `nucleo/macicas.js` escolhe as trocas; `ops/faixas-macicas.js` faz.
      - *Conferido:* na camisa do Tripo (937 mil triângulos), 5 faixas fechadas em cerca de 8 s, volume igual ao da peça (sem fresta entre as faixas), com a troca no sulco na frente, nas costas e dos lados; escudo, bico da gola, mangas e punho no lugar. Ida e volta do 3MF. PC de 4 GB e S23 simulados.
      - *Limites:* seguindo a marca, nas camadas em que ela sobe ou desce as duas cores aparecem, e a torre de purga continua precisa ali; o app diz em quantos mm de altura. Só para listras que dão a volta mais ou menos deitadas (até cerca de 25° de inclinação): listra em pé continua pintada. Marca que passa de um lado para o outro com degrau vira uma rampa.
      - *Falta:* o Yuri conferir na peça dele, no PC de 4 GB e no S23 Ultra, e imprimir uma. *Próximas fases sugeridas:* ao exportar, sugerir desligar a torre quando cada camada tiver uma cor só (hoje o aviso sai ao fazer as faixas retas).
   4. [x] **Destacar detalhe** (bloco 2.12, v0.1.67, feito em 23/12/2026): olhos, pupilas, sobrancelhas e brasão viram peças de uma cor só, com rebaixo na peça de baixo.
      - *Feito:* em Cortar › Destacar detalhe. O app acha as manchas de uma cor cercadas por outra (`nucleo/detalhes.js`), mostra a lista com cor e tamanho (a pupila recuada, dentro do olho) e a borda desenhada na peça; tocar num item olha para ele de frente. "Destacar" (`ops/destacar.js`) faz as peças, com fundo reto, e o rebaixo, com a folga do perfil, 0,3 mm de cola e uma beirada de apoio de 1 mm. A pupila empilha no olho; o brilho da cor de baixo sobe por um furo. As peças saem deitadas num lugar livre da placa. "Entra na peça": 1 a 4 mm (padrão 2), menos onde a parede é fina. Quem não dá para destacar aparece com o motivo (dá a volta na peça, tem algo na frente ou a parede é fina).
      - *Conferido:* testes de unidade (malhas fechadas, volumes, folga, uma cor por peça, receita refeita igual), PC de 4 GB e S23 simulados, ida e volta do 3MF. Nos dois modelos do Tripo os olhos e as íris saem, em 0,3 a 1,5 s cada um; numa parte de 1,5 milhão de triângulos, uns 20 s.
      - *Limites:* precisa de pintura (cor de textura passa antes por Cores do AMS). Mancha com menos de 1 mm de largura fica pintada. O contorno é alisado, então uma ponta muito fina some. Detalhe com pintura de outra cor dentro só sai com uma cor: ou marca os dois, ou o de dentro some, com aviso.
      - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra, e imprimir um olho com pupila para ver se a folga de 0,15 mm serve em peça pequena. *Próximas fases sugeridas:* gravar um número no fundo da peça e do rebaixo, para não trocar o olho esquerdo pelo direito.
   5. **Base com encaixe para os pés** (item 6 da fase 3): redonda, octogonal, escudo e outras formas.
   6. **Aviso de partes no ar:** pontas que nascem soltas e áreas sem apoio, antes de exportar.
   7. **Botão "Preparar boneco":** junta os itens 1 e 3 a 6 (se entra também o Dividir boneco, combinar no plano deste botão), com prévia antes de aplicar.

   Os itens 3.3a, 3.3b e 3.3c (textura para AMS) esperavam o bloco 2.10, que ficou pronto: todos feitos em 23/12/2026.

#### Bloco 2.13 — Botão "Preparar boneco" *(plano aprovado pelo Yuri em 23/12/2026)*

Em Cortar › **Preparar boneco**. O app olha o boneco, mostra a lista do que dá para fazer, com o que achou em cada passo, e faz tudo com um toque. Usa as ferramentas prontas; nenhum corte novo. Cada passo tem uma chave (fazer ou pular) e "Ajustar", que abre a ferramenta dele e volta para a lista.

**A ordem dos passos** (medida em 23/12/2026 com as ferramentas de hoje):

1. **Malha:** conserta só se o Bambu Studio fosse pedir.
2. **Cores:** a cor de textura vira até 4 filamentos.
3. **De pé:** nivela pelas solas.
4. **Proporções e pose:** desligado; só se o Yuri quiser mudar.
5. **Faixas maciças:** se houver listra que dê a volta.
6. **Dividir com pinos**, se o boneco é inteiro, ou **Encaixar as peças**, se já vem separado. O app escolhe sozinho.
7. **Destacar detalhe:** olhos, pupilas, sobrancelhas e brasão.
8. **Placas:** arruma tudo.
9. **Conferência:** purga, o que fica no ar e a lista das peças. Só mostra, não muda nada.

*O que as medições mostraram:*
- Destacar **antes** de dividir estraga a divisão: no boneco simples pintado saíram 4 juntas das 5 e 2 pinos. Faixas, depois dividir, depois destacar: 5 juntas, 5 pinos e tudo fechado.
- Faixas **depois** de dividir não funcionam: as partes já saíram deitadas.
- No boneco que vem em peças (Tripo 22b41b5c, 11 peças), faixas e destacar apagam a posição de montagem, e os encontros caem de 12 para 9. Ali o encaixe tem que vir **antes** das faixas. *A confirmar na 2.13a:* faixas e detalhes numa peça já encaixada.

Etapas (um PR só):

- [x] **2.13a A lista** (v0.1.72, feita em 23/12/2026): analisa o boneco no worker, passo por passo, e mostra o que achou, com prévia na peça. Ainda não muda nada.
  - *Feito:* Cortar › Preparar boneco, com chave, "Ver" e "Ajustar" em cada passo e a volta para a mesma lista. Dá para cancelar no meio. As contas estão em `js/oficina/nucleo/preparo.js` e a ordem dos passos em `preparo-passos.js`.
  - *Conferido:* no boneco listrado de teste (PC e S23, no navegador), no Tripo 4c068b38 e no cartoon boy. A corrente inteira com as receitas da lista: 5 juntas, pelo menos 5 pinos, 2 olhos, malhas fechadas e 3MF de ida e volta. Confirmado também que faixas e detalhes funcionam numa peça já encaixada (Tripo 22b41b5c).
  - *Pôr de pé sozinho só até 2 mm de corte e 10° de giro.* Acima disso o passo vem desligado, com o número na tela.
  - *Limites:* depois que a cor de textura vira filamento, faixas e detalhes são procurados de novo; antes disso a lista só avisa. Uma troca de cor só (calça e camisa) aparece, mas vem desligada.
- [x] **2.13b Fazer tudo** (v0.1.73, feita em 23/12/2026): roda os passos ligados na ordem, com "passo 3 de 7" e Cancelar. O que não der certo é pulado e explicado. Cada passo é um passo do histórico, e "Desfazer tudo" volta ao começo.
  - *Conferido no navegador, no aparelho simulado de 4 GB:* smile inteiro, lista em 13 s e tudo feito em 24 a 29 s: 5 partes, 3 pinos e 1 de filamento, 10 peças fechadas. Tripo 22b41b5c (11 peças), lista em 18 s e tudo feito em cerca de 2 minutos: 10 encaixes, 11 faixas, 4 detalhes, 15 peças fechadas. Os dois 3MF abrem de volta iguais no app. Falta abrir no Bambu Studio.
  - *Boneco com cor de textura:* as cores viram filamento primeiro, e faixas, divisão e detalhes seguem a partir delas (teste automático).
  - *Antes de cada passo o app procura de novo,* porque o passo anterior mudou a peça. É o que mais demora, e é o que mantém os cortes no lugar certo.
  - *Corrigido na 2.11:* a mão ao lado da camisa ganhava a cor da listra. Parte solta do corpo naquela altura, sem nada da cor da faixa e numa cor que segue para cima ou para baixo, fica como está. *Limite:* mão encostada (fundida) na camisa ainda pode ganhar a cor.
  - *Placas:* receita nova `arrumar` com `cada: true`, para não juntar o que já estava separado por cor.
- [x] **2.13c Conferência e receita** (v0.1.74, feita em 23/12/2026): o resumo do fim (peças, pinos, purga, o que fica no ar) e as escolhas guardadas para o próximo boneco.
  - *Feito:* depois do Fazer tudo o app confere no worker, em cerca de 2 segundos: peças e pinos (com os de reserva), malhas fechadas, tamanho, filamentos, o que nasce no ar, área virada para baixo e purga. "Ver" mostra por baixo, em vermelho; "Abrir" leva à Purga já medida. Contas em `nucleo/preparo-conferencia.js`.
  - *Escolhas:* só fica guardado o que o Yuri **desligou**. Ligar um passo que o app achou grande demais (o corte de 8 mm, por exemplo) vale só para aquele boneco, para não cortar o próximo sem querer.
  - *Conferido:* boneco listrado no PC e no S23 simulados, smile e Tripo de 11 peças; testes de malha aberta, peça grande demais e braço que nasce no ar.
  - *Limites:* a área sem apoio conta o que está mais deitado que uns 45°, até o teto dos furos dos pinos, então quase todo boneco mostra alguma coisa. A purga usa os ajustes da A1 quando o arquivo não traz os dele.
  - *Próximas fases sugeridas:* acertos depois de o Yuri usar num boneco dele.

*Limites previstos:* a prévia dos detalhes é do boneco inteiro; depois de dividir o app procura de novo, e um detalhe em cima da emenda pode ficar só pintado. Boneco pesado pode levar alguns minutos no PC de 4 GB. Não entram a base para os pés (não é urgente) nem o suporte (é do Bambu Studio).

Pronto quando: o smile (inteiro) e o boneco do Tripo em 11 peças vão de aberto a pronto nas placas com um toque, com as malhas fechadas, a pintura no lugar e o 3MF abrindo no Bambu Studio; no PC de 4 GB e no S23 Ultra.

#### Bloco 2.10 — Encaixar peças separadas *(plano aprovado pelo Yuri em 22/12/2026)*

**Para que serve:** o modelo do Tripo ou do Meshy já chega em peças (cabeça, camisa, braços), mas elas se atravessam ou só se encostam: impressas separadas, não montam. Hoje o app só faz encaixe na emenda de um corte. Aqui, a peça de dentro ganha uma **raiz** e a de fora ganha o **buraco no mesmo formato**, com folga.

**Na tela:** Corte → **Encaixar peças**. O app lista os encontros ("Cabeça entra na Camisa"); tocar num deles destaca as duas peças. Em cada um: trocar quem entra em quem, profundidade, tipo (formato da peça, pino ou nenhum) e folga (a do perfil do filamento). Prévia com as peças afastadas e botão **Encaixar**. Desfazer volta tudo.

- [x] **2.10a Achar os encontros** (v0.1.48, feita em 22/12/2026). Só mede, não muda o modelo. Lista os pares que se atravessam ou se encostam, sugere quem entra em quem, a direção de montar e a profundidade, e mostra a parede que sobraria. Peça aberta: oferece "Tampar as aberturas" (2.9c). *Pronto quando:* no Patrick de `testes/modelos/` (`tripo_convert_22b41b5c_fatiador.3mf`) e no `cartoon boy` a lista traz os encontros certos, conferidos um a um, e nenhum par que não se toca.
  - *Resultado:* Patrick com 12 encontros; cartoon boy com 8, e as duas folhinhas do cabelo (Objeto 5 e 9) ficam a 1 mm dele, sem encostar: o app avisa que cairiam soltas.
  - *Posição de montagem:* as peças desse Patrick estão espalhadas nas placas e a montagem gravada no arquivo empilha quase todas no mesmo ponto. O app usa então o lugar no modelo de origem, que o Bambu guarda em cada peça quando separa um objeto (`objeto.origem`).
  - *Para a 2.10b:* no Patrick do Tripo as peças já vêm assentadas uma na outra, face com face e sem folga. Nesses encontros falta abrir folga, chanfro e lugar da cola, não criar uma raiz nova.
  - *Para a 2.10b:* em roupa sobre corpo (camisa e mangas, cabelo e cabeça) quem entra é discutível; o botão ⇄ resolve, e a escolha tem de valer no encaixe.
  - *GLB do Tripo e do Meshy (testados em 22/12/2026, na v0.1.49, computador em modo leve simulado):* os dois arquivos trazem **uma malha só**, então não há encontro para medir. O app acerta: lista vazia e "O modelo é uma peça só: separe antes". Quem entra em quem, quanto entra e os avisos **não foram testados** com eles. Os arquivos não entram no repositório.
    - Menino do Tripo (`f6197e99-….glb`, 23 MB, 804 mil triângulos depois da textura): malha fechada, abre em cerca de 3 s, lista em cerca de 1 s. São 4 cascas: o corpo e 3 folhinhas do cabelo que não encostam nele (vão de cerca de 0,3, 0,3 e 0,7 mm com o boneco em 150 mm).
    - Detetive do Meshy (47 MB, 1,4 milhão de triângulos): malha fechada, uma casca só, abre em cerca de 5 s, lista em cerca de 1 s.
  - *Achado 1, corrigido na v0.1.50:* o Tripo abria com exatamente 1.000 mm e o app não perguntava o tamanho (`tamanhoSuspeito` só perguntava **acima** de 1.000; o Meshy, com 1.903 mm, já perguntava).
  - *Achado 2, corrigido na v0.1.50:* as 3 folhinhas soltas passavam sem aviso (agora avisam no Encaixar peças e no Conferir a malha). "Separar" dizia "é uma casca só" (`cascas` em `js/base/mesa/organizar.js` junta a casca que fica dentro da caixa da maior), "Conferir a malha" contava 4 cascas mas não avisava, e "Encaixar peças" só olhava peças já separadas. Impressas, elas cairiam.
  - *Limite conhecido:* exportar grava a montagem igual à das placas, então a posição de montado se perde no arquivo exportado.
  - *GLB já separados em partes (testados em 22/12/2026, na v0.1.50, computador em modo leve simulado; os arquivos não entram no repositório):*
    - **Detetive do Meshy** (13 peças fechadas, 1,5 milhão de triângulos, abre com 75 mm): 20 encontros, 16 encaixados em cerca de 40 s, folga medida de 0,15 a 0,20 mm. Nenhuma peça invade outra. Montagem simulada (cada peça saindo em linha reta): o boneco inteiro monta, a 75 e a 180 mm (raspão de até 1 mm³ por peça).
    - **Menino do Tripo** (10 peças, 866 mil triângulos, abre com 200 mm): 7 peças vêm com a **casca aberta** na emenda. Do jeito que abre, só 6 encontros, todos "colar", e nada para encaixar. Fechando os furos com o item de **costurar desmarcado** no Consertar: 8 encontros, 7 encaixados em 30 s (folga de 0,15 a 0,21 mm), e as 7 peças principais montam na simulação. As 3 folhinhas do cabelo continuam soltas, com aviso.
    - Nada foi impresso. Falta medir no PC de 4 GB e no S23 Ultra de verdade.
- [x] **2.10d Correções do Encaixar peças** (v0.1.51, feita em 22/12/2026).
  - *O app não terminava:* era um laço sem fim em `distancias` (`nucleo/encaixe-formato.js`), não a busca do lugar do pino, como se suspeitava. A distância guardada era arredondada para cima, e dois triângulos empatados se trocavam para sempre. Podia acontecer em qualquer encaixe: uma pirâmide de 4 faces já travava, e virou teste.
  - *Peça aberta:* o botão agora é **Fechar cada peça**: fecha os furos de cada uma, sem costurar nem juntar, com prévia (antes e depois). Ao aplicar, volta para a lista, medida de novo. O "Consertar tudo" continua como era.
  - *Aviso errado:* vazio fechado dentro da peça não conta mais como pedaço solto.
  - *Medido (computador em modo leve simulado):* menino do Tripo só pelos botões, 8 de 8 encaixes em 39 s, folga de 0,15 a 0,21 mm, 2 pinos. Detetive do Meshy sem o aviso falso.
  - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra, e imprimir um encaixe. *Próxima fase sugerida:* bloco 7.1 (Dividir boneco).
- [x] **Correção: folga onde o pino não cabe** (v0.1.52, 22/12/2026). Achada na conferência do bloco: no cartoon boy, rosto e camisa ficavam atravessados em 10 mm³, com o aviso "cole direto". Agora a folga é aberta e os 7 encaixes escolhidos saem.
- [x] **2.10b Encaixe no formato da peça** (v0.1.49, feita em 22/12/2026). Raiz afinando para dentro (entra fácil e, onde der, imprime sem suporte), buraco com a folga por lado, chanfro na entrada e 0,4 mm para a cola no fundo. Confere se a peça **consegue entrar** na direção de montar, sem ficar presa. A pintura continua onde o encaixe não mexe. *Pronto quando:* depois de encaixar, todas as peças estão fechadas, nenhuma invade a outra, a folga medida fica a até 0,05 mm da pedida e as cores são as mesmas.
  - *Medido no Patrick:* 10 dos 11 encaixes escolhidos pelo app saem, folga de 0,15 mm em todos, nenhuma peça aberta e nenhuma peça invade a outra (conferido por volume, um a um). Leva perto de 1 minuto e 1,4 GB de memória no teste em Node; **falta medir no PC de 4 GB**. Com mais de 1 milhão de triângulos no modo leve o app sugere Simplificar antes.
  - *O que não encaixa:* `tripo_part_5` em `tripo_part_1` não sai reto (bateria em 13 mm² da outra) e fica como estava, com aviso.
  - *Para a 2.10c:* a manga do Patrick fica com menos de 1,2 mm em cerca de 115 mm² e solta lascas. O app avisava, mas não corrigia; corrigido na 2.10c.
  - *Folga nas quinas vivas:* a grade de 0,2 mm deixava 0,09 mm ali; com a compensação fica de 0,105 a 0,12 mm.
  - *O `cartoon boy` tem quase todas as peças abertas:* precisa de "Tampar as aberturas" antes.
- [x] **2.10c Parede fina, pino e tamanho** (v0.1.50, feita em 22/12/2026; plano aprovado: "Pode começar a 2.10c, com as duas correções"). Se a peça de fora ficar com menos de 1,2 mm, o app afina a raiz antes de abrir o buraco; se não der, avisa e mostra onde (foi o furo na manga do Patrick). Onde as peças só se encostam, usa pino. Mudar o tamanho depois refaz os encaixes, sem escalar a folga. *Pronto quando:* a manga do Patrick sai sem furo, e a 80 % e a 120 % a folga continua a do perfil.
  - *Parede fina, medido no Patrick:* a manga sai sem furo, sem lascas e sem pedaços soltos; a área com menos de 1,2 mm caiu de 113 para 2 mm². A raiz só afina no lado que precisa.
  - *O que continua fino:* cerca de 20 mm² na beirada da manga, junto da emenda. Ela já é fina no modelo, e recuar ali abriria uma fresta à vista. O app avisa.
  - *Pino:* onde as peças quase só encostam. Ø 5 × 12 mm, diminuindo até Ø 3, até dois por encontro, com 1,2 mm de parede em volta. Os pinos viram objetos próprios ao lado das peças. Se não couber, o app diz para colar.
  - *Tamanho:* mudar o tamanho da peça depois do encaixe muda a receita daquele passo e refaz tudo na medida nova. Folga e pino continuam os mesmos, e o histórico fica com um passo só. A 80 % e a 120 %, a folga do Patrick continua a do perfil.
  - *Defeito achado e corrigido no caminho:* responder a pergunta do tamanho num arquivo em peças (GLB, OBJ) encolhia cada peça no próprio lugar e **desmontava** o boneco. Agora encolhem juntas.
  - *Partes soltas:* só avisa, com "Ver onde". Não conta o que encosta em outra peça do modelo nem o que já nasce na mesa. Para tirar: varinha no modo Casca e "Recortar seleção" (testado no menino do Tripo: as 3 folhinhas saem).
  - *Limite conhecido, de antes:* em modelo com várias cascas atravessadas na mesma peça, o "Recortar seleção" separa todas elas, não só a escolhida.
  - *Falta medir* no PC de 4 GB e no S23 Ultra de verdade: os testes só imitam os dois.

**Aproveita o que existe:** perfis de folga (2.2), pinos e parede (1.11c5), conta de sólidos que guarda a pintura (`ops/booleana.js`), grade de pontos (`nucleo/fundir.js`), raios (`nucleo/raios.js`) e refazer no tamanho novo (2.1c). Arquivos novos: `nucleo/encontros.js`, `ops/encaixar-pecas.js`, `ui/painel-encontros.js`, `secoes/encontros.js`.

**Modo leve:** um par por vez, no worker, e a grade cobre só a região do encontro, não a peça inteira. Modelo grande demais: pede para simplificar antes (2.9a).

**Cuidados aprendidos no teste:** a grade de pontos erra até uma célula (deu 0,4 mm de diferença na manga), então a folga é medida na malha final, não só calculada; limpeza de pontas soltas não pode apagar parede fina sem avisar.

**Fora deste bloco:** separar o que é uma peça só (Cortar e Recortar pela cor já fazem), faixas, detalhes, base e aviso de partes no ar.

**Riscos:** peças muito emboladas (mão no bolso) podem não ter direção de montar: o app avisa e deixa sem encaixe. A folga certa depende da impressão do Patrick: o Yuri diz se ficou justo ou frouxo antes da 2.10b.

**Como o Yuri confere:** abrir o Patrick, Encaixar peças, exportar, abrir no Bambu Studio e imprimir só um braço e uma manga.

### Bloco 7.0 — Texto, argola e carimbo (Oficina; pedido pelo Yuri em 23/12/2026)

O primeiro de seis blocos que o Yuri pediu de uma vez ("Dá pra fazer todos? 1 PR pra cada? E seguindo sem minha confirmação?"), nesta ordem: **7.0 texto, argola e carimbo → 7.4 corte curvo → 7.1d pescoço de bola → 7.3 cabeças trocáveis → 7.5 articulações → 7.6 boneco oco**. Um PR para cada, sem esperar o OK. A bola e as articulações usam as medidas propostas e ficam marcadas "falta imprimir".

- [x] **7.0a Texto na peça** (v0.1.77, feita em 23/12/2026): saltado (parte nova, com a própria cor) ou gravado, em face plana ou em curva suave; 12 letras, giro, altura, "Diminuir até caber" e edição pelo lápis do histórico. As letras prontas (contornos) ficam na receita: o projeto reabre igual sem precisar da fonte.
- [x] **7.0b Argola ou furo** (v0.1.78, feita em 24/12/2026): a argola é uma parte nova, com o pé 2,5 mm para dentro da peça e 1,2 mm de parede no mínimo; na lateral, desce até a mesa quando está perto dela. O furo vai reto da face tocada até o outro lado e recusa quando falta parede em volta.
- [x] **7.0c Carimbo L.Y.K.E embaixo** (v0.1.79, feita em 24/12/2026): nome e segunda linha (WhatsApp) gravados 0,4 mm na face da mesa, lidos por baixo; o app acha o lugar, gira 90° e diminui até 3 mm de altura. O texto fica guardado no aparelho. Um carimbo por peça de cada vez.

*Limites:* o texto vai reto para dentro da face (não se dobra em volta do braço ou de uma perna fina: o app avisa e não faz). O carimbo procura um retângulo livre: pé pequeno ou redondo demais fica sem carimbo, com aviso. Fora deste bloco: logo por imagem, QR, lote de nomes na Oficina e carimbar várias peças de uma vez.

*Falta o Yuri conferir* no PC de 4 GB e no S23 Ultra, e imprimir um carimbo de 3 a 4 mm para ver se lê bem. *Próxima fase:* 7.4, corte curvo.

Pronto quando: um nome no peito do smile e numa placa, com a malha fechada e a pintura intacta; a argola presa; o carimbo legível e sem furar peça fina.

### Bloco 7.4 — Corte curvo (Oficina; segundo dos seis blocos)

- [x] **7.4 Corte curvo** (v0.1.80, feita em 24/12/2026): Cortar › Corte curvo. A pessoa risca por cima da peça; o risco é alisado e vira uma "cortina" que segue reto para dentro da tela. É um jeito da operação Cortar, então nomes, placas, tamanho mudado depois e histórico são os mesmos.
  - *Encaixe:* as duas partes têm a mesma face curva; a folga do perfil entra só nas paredes de lado. Até dois pinos soltos (Ø5 a Ø3) na direção de encaixar, ou pino de filamento. Linha que volta para trás corta sem pino, com aviso, porque as partes entram de lado.
  - *Só o que foi riscado:* o prolongamento da linha não corta o que não foi riscado (a perna embaixo do braço).
  - *Consertado junto:* a malha da tela de um boneco grande ficava facetada depois de qualquer corte.

*Limites:* a curva é numa direção só (a da vista em que se risca); peça com vazio por dentro pede risco de ponta a ponta; no ombro muito fino (o do smile) não cabe pino. Reto para dentro da tela quer dizer que, com a câmera de perto, a linha de trás pode sair um pouco diferente da de frente: conferir girando.

*Falta o Yuri conferir* no PC de 4 GB e no S23 Ultra com a S Pen, e imprimir um ombro. *Próxima fase:* 7.1d, pescoço de bola.

Pronto quando: um ombro cortado em curva, com as duas peças fechadas encaixando e a pintura preservada.

### Bloco 7.3 — Cabeças trocáveis (Oficina; quarto dos seis blocos)

- [x] **7.3 Cabeças trocáveis** (v0.1.82, feita em 24/12/2026): Encaixar › Cabeças. Guarda a cabeça de um boneco dividido com a bola (nome, foto, pintura) e põe em outro, com prévia no boneco montado, tamanho sugerido pela largura do pescoço, giro e a opção de deixar a antiga na mesa.
  - *Encaixe:* a cabeça muda de tamanho primeiro. Depois o furo antigo é tapado e o da bola é refeito na medida fixa, com a folga do filamento de agora. Se não sobrar 1,2 mm de parede, o app recusa e pede uma cabeça maior.
  - *Guardado:* a lista passa pela camada única de armazenamento (coleção "perfis"). Usar uma cabeça copia o arquivo para dentro do projeto: apagar da lista não estraga nada.
  - *No mapa:* a cabeça nova toma o número da antiga no mapa de montagem e no "Ver montada".

*Limites:* as cabeças ficam só no aparelho em que foram guardadas (o Google Drive resolve isso quando entrar); os filamentos continuam com o número que tinham no outro boneco; um corpo que já veio sem cabeça ainda não ganha o pescoço de bola.

*Falta o Yuri conferir* no PC de 4 GB e no S23 Ultra, e imprimir duas cabeças para o mesmo corpo. *Próxima fase:* 7.5, articulações.

### Bloco 7.5 — Articulações (Oficina; quinto dos seis blocos)

- [x] **7.5 Boneco articulado** (v0.1.83, feita em 24/12/2026): Cortar › Boneco › "Deixar articulado". O app acha também cotovelos e joelhos (a seção mais fina perto do meio do braço e da perna) e troca os pinos por juntas que mexem.
  - *Ombro e pescoço:* bola. No pescoço a medida é fixa (Ø8 mm, para trocar cabeças); no ombro vale a maior que couber (Ø8, 6 ou 5 mm).
  - *Cotovelo, joelho e quadril:* dobradiça, com lingueta na parte de fora, duas bochechas na de dentro e eixo de filamento de 1,75 mm. O critério pedia bola no quadril, mas o corte ali é deitado: a bola só giraria a perna no lugar, sem deixar sentar. A dobradiça leva a perna para a frente e para trás.
  - *Quanto dobra:* cotovelo e joelho até uns 75°, para um lado só; quadril uns 40° para cada lado. Conferido com as duas partes em contas de sólidos: não batem, param retas e o furo segura o eixo.
  - *Medidas propostas* em `DOBRADICA` e `BOLAS_DA_JUNTA` (`js/oficina/padroes.js`). Precisa de uns 7 × 7 mm na junta; se não couber, avisa e a parte fica inteira ou com pino.
  - *Peça de teste:* Encaixar › Placa de teste › "Abrir as dobradiças de teste" (folgas de 0,10, 0,20 e 0,30 mm). A fatia de teste também funciona na dobradiça.
  - *Consertado junto:* duas pernas cortadas no mesmo plano perdiam o conector de uma delas no mapa e na fatia de teste.

***Falta imprimir:*** as dobradiças de teste e um boneco articulado. Se ficar dura ou frouxa, muda a folga do perfil ou `DOBRADICA`. *Falta o Yuri conferir* no PC de 4 GB e no S23 Ultra. *Próxima fase:* 7.6, boneco oco. *Sugestões para depois:* lembrar no aviso de imprimir as juntas viradas para cima; bola também no punho e no tornozelo.

### Bloco 7.6 — Boneco oco (Oficina; o último dos seis blocos)

- [x] **7.6 Deixar oco** (v0.1.84, feita em 24/12/2026): Cortar › Deixar oco, em uma peça ou em todas.
  - **Vão:** uma grade de pontos (uns 0,5 mm; mais aberta em peça grande) mede a distância de cada ponto até a casca. É vão tudo o que fica mais fundo que a parede. A superfície é alisada, mas a parede manda (o teste mede ponto a ponto: no máximo 0,2 mm a menos que o pedido).
  - **Teto de dentro:** camada por camada, de cima para baixo, o vão só alarga 45°. Onde dois telhados se encontram ou algo fica pendurado, desce uma nervura até o chão. O teste confere que nada começa no ar.
  - **Nervuras:** paredinhas de 1,2 mm em xadrez a cada 25 mm, com uma passagem em forma de casinha entre vãos vizinhos.
  - **Furo:** na sola, com 1,2 mm de parede em volta até chegar no vão. Vão sem sola embaixo (mão, por exemplo) fica fechado, com aviso.
  - **Várias cascas** que se atravessam (cabelo dentro da cabeça) são juntadas antes, senão o miolo delas ficaria.
  - Medidas em `OCO` (`js/oficina/padroes.js`); a conta em `nucleo/oco.js`, a operação em `ops/oco.js`.
  - *Limites:* braço na horizontal fica quase maciço (o telhado de 45° não cabe); a prévia mostra. Cortar depois de ocar abre o vão na face do corte, então o melhor é dividir primeiro e ocar depois. A economia de filamento é pequena com preenchimento de 15 %, e o painel diz isso.

***Falta imprimir:*** um boneco oco de uns 10 cm, com parede de 2 mm. *Falta o Yuri conferir* no PC de 4 GB e no S23 Ultra. *Próximas fases sugeridas:* (1) imprimir o que ficou marcado nos seis blocos (carimbo, ombro curvo, placa de folga com a bola, dobradiças de teste, boneco oco) e acertar as medidas; (2) P1, quadro de foto em camadas, no Balcão; (3) tampa de encaixe para o furo de baixo, para virar cofre.

Pronto quando: duas cabeças diferentes encaixam no mesmo corpo.

### Bloco 7.1 — Dividir boneco (Oficina; adiantado da fase 7 a pedido do Yuri em 20/12/2026; de volta ao plano em 22/12/2026)

Pedido do Yuri (19 e 20/12/2026): "dividir um boneco por completo, em tronco, cabeça, braços, pernas, pés etc., já com pinos", **o quanto antes**. Hoje isso dá para fazer só à mão, uma parte por vez, com o **⊘ Separar isto** (2.3b) e o conector Pino. Este bloco faz o boneco inteiro com poucos cliques: o app acha as partes sozinho, mostra antes de cortar, corta tudo de uma vez (cada corte só na sua parte) e põe pinos que não giram e não trocam de lado. É a "segmentação por anatomia" da fase 7, adiantada; o resto da fase 7 (pescoço com troca de cabeças além do pino de bola, proporções, pose, articulações, faca curva, oco) continua lá.

Por que o "✦ Sugerir cortes" de hoje não basta: ele mede a seção da peça **inteira**, de um lado ao outro. Um plano no ombro também atravessa o tronco e a cabeça, então o ponto estreito do braço some no meio da conta (no smile ele achou as pernas e um pulso, mas não os ombros). E com vários planos marcados, cada plano corta a peça toda; o "só esta parte" vale só com um plano.

**Quando:** logo depois do bloco 2.10 (encaixar peças separadas). O 2.10 cuida do modelo que **já vem em peças**; este, do boneco que vem **inteiro**. Este plano foi escrito em 20/12/2026 e não tinha sido juntado ao plano principal: antes de começar, rever com o que o 2.10 trouxer (raiz, folga, parede fina e pinos) e com o Yuri.

Três etapas, cada uma com versão, testes e commit; um PR só. O número da versão é o próximo livre da Oficina quando cada etapa for feita. Modelos de teste: `boneco_smile_azul_branco.3mf`, `cartoon boy 3d model(1).3mf` e `Menino_da_maca_sem_AMS.3mf`; fora do repositório, os dois GLB inteiros que o Yuri mandou em 22/12/2026 (menino do Tripo, com os braços ao lado do corpo, e detetive do Meshy, com a mão no chapéu e cabelo comprido: o caso difícil). *(Conferido em 22/12/2026: o Menino da maçã vem com as peças deitadas nas placas e sem a posição montada, então não serve de gabarito. O gabarito é o **Patrick** do Tripo, que guarda a montagem.)*

1. **Etapas:**
   - [x] **7.1a Achar as partes** (v0.1.53, feita em 22/12/2026; plano aprovado: "Pode começar a 7.1a"). Só acha e mostra; nada é cortado ainda.
     - *Feito:* o tronco **não** é a parte mais grossa (no cartoon boy essa é a cabeça): as pernas são o que encosta na mesa separado e se junta mais acima, e o tronco é o miolo grosso logo acima delas. Do tronco sai a distância por dentro da peça; de cada ponta volta-se medindo a seção, e o corte vai no lugar estreito perto de onde o galho nasce. Se o plano não solta a parte (mão no bolso), ela fica com o corpo, com aviso. Depois da análise no worker, mover e inclinar refaz a prévia na própria página.
     - *Conferido nos testes:* **smile** → corpo, 2 braços e 2 pernas (não tem pescoço: a cabeça é o corpo); **cartoon boy** juntado numa peça → cabeça, tronco e 2 pernas, com aviso dos braços; **Patrick** montado e juntado → cabeça, 2 braços e 2 pernas. Também girados e em outros tamanhos. Distância até as emendas do Tripo (boneco de ~190 mm): pernas ~5 mm; braço direito ~3 mm; braço esquerdo ~10 mm; **cabeça ~18 mm acima** (o app corta no lugar mais estreito, na altura da boca; o Tripo, no pescoço). Para igualar, mover ou marcar à mão.
     - *Mudou do plano abaixo:* pés e mãos vêm **desligados**; "pernas junto com o quadril" virou uma linha da lista (liga uma, desliga a outra); a grade tem cerca de 60 mil células; "Virar a frente" virou **⇄ Trocar esquerda e direita**; boneco deitado só recebe aviso; no celular há uma barra de ajuste por cima da peça.
     - *Limites conhecidos:* a medida da emenda é aproximada (vem da grade, com células de 1 a 2 mm); as peças do teste do GLB inteiro (menino do Tripo e detetive do Meshy) não estavam nesta sessão, então **falta testar nesses dois**.
     - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra. *Próxima fase sugerida:* 7.1b, cortar com pinos.
     - **Onde fica:** botão direito (ou segurar, no celular) na peça → **🧍 Dividir boneco**, ou Corte → **🧍 Dividir boneco**.
     - **Como acha (por dentro):** a peça vira uma grade de células (a mesma do Caber na A1, cerca de 150 mil; mais grossa no modo leve). Cada célula sabe a que distância está da superfície (a "grossura" ali). O centro do tronco é a célula mais funda da maior massa. A partir dele mede-se a distância **andando por dentro da peça**; fatiando essa distância em faixas, onde uma faixa se divide em pedaços nasce um galho. Sai uma árvore: tronco → galhos → pontas (o "esqueleto" do boneco). Galho pequeno (dedo, mecha de cabelo, aba de boné: pouco volume ou curto perto da grossura) volta para a parte de onde saiu.
     - **Nomes:** com o boneco em pé (+Z) e olhando para a frente (−Y, a mesma frente da 2.6b): o galho de cima é a **Cabeça**; os de baixo, as **Pernas**; os dos lados, os **Braços**; esquerdo e direito do ponto de vista do boneco. Na ponta da perna, o **Pé** (onde o galho vira para a frente ou no ponto estreito do tornozelo); na ponta do braço, a **Mão** (ponto estreito do pulso). O que sobrar (rabo, asa, chapéu, objeto na mão) vira "Parte 1, 2…", desligado, com opção de ligar e renomear. Boneco deitado ou de costas: aviso e botões **Pôr de pé** e **Virar a frente** antes de achar.
     - **Onde corta:** em cada ligação, o plano vai no lugar mais estreito perto da junção (pescoço, ombro ou axila, virilha, tornozelo, pulso), atravessado ao galho, e é afinado pela mesma nota do "Separar isto" (o galho faz o papel da parte marcada). Pesa contra passar por pintura ou detalhe de outra cor (como as emendas escondidas da 2.6b). Cada corte guarda o ponto do galho, para cortar só ele.
     - **O que separar** (cada um liga e desliga): Cabeça, Braços, Pernas e Pés ligados; **Mãos desligadas** por padrão (o pulso costuma ser fino demais para pino); **Pernas: separadas / junto com o quadril** (com o quadril, o corte vai na cintura e as duas pernas ficam numa peça).
     - **Prévia:** cada parte de uma cor com o nome por cima, os planos desenhados e a lista (nome, tamanho da emenda, conector que cabe ali). Tocar num corte: **− / ＋** move ao longo do galho (1 mm), **inclinar** (±5°), **Marcar à mão** (pincel → Separar isto troca aquele corte) e renomear a parte.
     - **Avisos:** braço ou mão colado no corpo (a faixa não se divide: um corte reto não solta; sugere deixar junto ou o "Recortar seleção"); emenda pequena demais para qualquer pino (vai colada sem pino); corte que passa por pintura.
     - Roda no worker, com progresso e Cancelar. Meta: o smile em poucos segundos no PC de 4 GB.
     - Código previsto: `js/oficina/nucleo/esqueleto.js` (grade, distâncias e galhos), `js/oficina/nucleo/boneco.js` (nomes e planos), `js/oficina/secoes/boneco.js` e `js/oficina/ui/painel-boneco.js`.
     - Pronto quando *(revisto e aprovado em 22/12/2026)*: o smile mostra corpo, 2 braços e 2 pernas; o cartoon boy juntado, cabeça, tronco e 2 pernas, com aviso nos braços; o Patrick montado, cabeça, 2 braços e 2 pernas perto das emendas originais; no máximo um ajuste à mão em cada.
   - [x] **7.1b Cortar tudo com pinos** (v0.1.54, feita em 23/12/2026; pedido: "Pode começar a 7.1b, cortar o boneco com pinos").
     - *Feito:* tudo o que está descrito abaixo, no painel, na barra do celular e no ✦ Dividir automático.
     - *Conferido nos testes* (partes sempre fechadas; tempos no computador dos testes, o PC de 4 GB deve levar mais): **smile** → 5 partes em ~27 s no navegador; perna esquerda com pino Ø4, perna direita e braço direito com Ø3, **braço esquerdo sem pino** (só cola). **Cartoon boy** → 4 partes; pernas com 1 pino cada, cabeça só cola. **Patrick** (2,1 milhões de triângulos) → 6 partes, todas com pino, ~17 s. Pintura preservada no smile.
     - *Mudou do plano abaixo:* (1) a receita é `planos: [{ origem, normal, ponto, nome, conector }]` com `boneco: { corpo, reserva }`, no mesmo formato do Caber na A1; (2) peças que se atravessam na junta são **fundidas antes** do corte (as só encostadas, do mesmo filamento, apenas até 800 mil triângulos, por causa da memória); a camada incrustada de outra cor (olho, boca) não entra na fusão e continua parte da cabeça; (3) se a face não fecha ou o encaixe não cabe, o corte anda 1 ou 2 mm sozinho, com aviso; (4) um corte que não dá certo fica de fora e os outros continuam; (5) no automático, o corpo só é dividido com **duas pernas e mais cabeça ou braço**, para não cortar chaveiro.
     - *Limites conhecidos:* em junta com 1 pino a parte ainda gira até a cola secar; o número só é gravado em face com espaço (nos bonecos pequenos quase nenhuma tem: vale o mapa com os nomes); os dois GLB inteiros do Yuri (menino do Tripo e detetive do Meshy) continuam **sem teste**.
     - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra, e imprimir uma fatia de teste. *Próximas fases sugeridas:* (1) 7.1c, pinos de boneco; (2) 3.3, textura para AMS; (3) o resto do "Preparar boneco".
     - **✂ Dividir boneco** corta todas as partes marcadas num passo só do histórico (Ctrl+Z desfaz tudo). Cada corte vale só para a parte que tem o ponto dele, como no Caber na A1 (`planos[].ponto`) e nas faixas (2.8b). Receita: `boneco: { cortes: [{ nome, plano, ponto, conector }] }`, nada de cópia do modelo.
     - **Conector automático pelo tamanho da emenda**, com a folga do perfil e parede de 1,2 mm: emenda grossa (cintura, pescoço largo) → biscoito; média → **2 pinos** (não gira); fina → 1 pino (o de lado chato da 7.1c) ou menor; fina demais → sem pino, com aviso. Dá para trocar em cada emenda no painel de conectores (2.1b).
     - **Cada parte com o nome** ("Smile · Cabeça", "Smile · Braço esquerdo"), deitada no jeito mais firme, nas placas; os pinos soltos vão junto, com **1 ou 2 de reserva** (opção). Pintura e filamentos preservados.
     - **Mapa de montagem com nomes** ("Tronco ↔ Braço esquerdo · 2 pinos · nº 1-3"), número gravado nas faces (2.4b), **Ver montada** e **Fatia de teste** (2.7) em cada emenda.
     - **✦ Dividir automático:** a receita "Boneco padrão" ganha **Dividir o corpo** (cores primeiro, depois as partes do corpo, depois caber na A1 se alguma parte ainda for grande).
     - Testes: todas as partes fechadas, pintura preservada, cada pino com parede de 1,2 mm, desfazer e refazer, projeto salvo reabrindo igual, 3MF abrindo com uma peça por parte.
   - [x] **7.1c Pinos de boneco** (v0.1.62, feita em 23/12/2026; pedido: "faca 7.1c"). Tudo, menos a opção da bola no corte do pescoço, que virou a 7.1d.
     - *Feito:* furo e pino em D (lado chato a 0,6 do raio: trava antes de 10°; o pino é impresso deitado sobre ele); lado chato do braço e da perna direitos um quarto de volta diferente dos esquerdos; letra do lado junto do número; pino de filamento; a placa de teste nova. No painel de conectores, qualquer corte ganhou **Lado chato (não gira)** e o tipo **Filamento**.
     - *Conferido nos testes* (partes sempre fechadas): **smile** → pinos em D de 4 e 3 mm, e o **braço esquerdo com um pedaço de filamento de 6 mm**: nenhuma junta fica só na cola. **Patrick** → todas as juntas com pino em D, com número e letra gravados onde cabem. **Cartoon boy** → pernas com pino em D; a **cabeça continua só cola** (falta fundo até para o filamento). Projeto guardado antes desta versão refaz igual, com pino redondo.
     - *Mudou do plano abaixo:* (1) a chave que impede trocar os lados é a **direção do lado chato**, não o tamanho: um pino menor entraria no furo maior. Com dois pinos a parte trocada não entra; com um só, ela entra torta e se vê na hora; (2) a letra do direito é um **d minúsculo**, porque o D maiúsculo de traços retos é igual ao 0; se número e letra não couberem, vai só a letra, e depois só o número; (3) o filamento só entra sozinho quando nenhum pino impresso cabe, nem andando 1 ou 2 mm com o corte; (4) a bola do pescoço está **só na placa de teste**.
     - *Medidas da bola, a conferir com o Yuri:* bola de 8 mm, haste de 5 mm e boca do encaixe 0,1 mm mais fechada que a bola de cada lado (o "clique"). Ficam em `js/oficina/padroes.js` (`BOLA_PESCOCO`).
     - *Limites conhecidos:* com um só pedaço de filamento a parte ainda gira até a cola secar (o app avisa). Achado nos testes, e já existia antes: no cartoon boy a **fatia de teste do Tronco** não sai (o app avisa que não conseguiu fechar o corte).
     - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra, e imprimir a placa nova e a fatia de teste de uma junta. *Próximas fases sugeridas:* (1) 3.3a, cor lida direto da imagem; (2) 7.1d, depois do teste da bola; (3) o resto do "Preparar boneco"; (4) a fatia de teste do cartoon boy.
     - **Pino que não gira:** furo com **lado chato** (em D), do mesmo jeito do pino solto, que já é impresso deitado sobre um lado chato. O braço só entra numa posição e não roda enquanto a cola seca.
     - **Não trocar os lados:** os pinos do lado esquerdo e do direito têm tamanho ou posição diferentes, e a letra **E** ou **D** vai gravada junto do número da emenda.
     - **Pino de filamento** para pulso e tornozelo finos: furo para um pedaço do próprio filamento de 1,75 mm, sem imprimir pino (cabe onde o pino de 3 mm não cabe).
     - **Placa de teste de folga** (2.2b) ganha um furo em D, um furo de pino de filamento e a bola do pescoço.
   - [x] **7.1d Pescoço padrão L.Y.K.E (junta de bola)** (v0.1.81, feita em 24/12/2026, com as medidas propostas porque o Yuri pediu para seguir sem esperar): opção **Bola** no encaixe da cabeça. A haste (5 mm, 7 mm para dentro) é colada no corpo e o encaixe fica na cabeça, com medida fixa, para trocar cabeças entre bonecos: bola 8 mm, clique 0,1 mm.
     - *Achado no teste:* a barriga da bola passa 1,3 mm para baixo do corte. O furo do corpo ganhou uma conchinha para ela.
     - *Limites:* pescoço com menos de uns 11 mm de largura usa pino, com aviso; a face do pescoço é plana, então a cabeça gira, mas quase não inclina.
     - ***Falta imprimir:*** a placa de teste de folga e uma cabeça. Se a bola ficar frouxa ou dura, muda só `BOLA_PESCOCO` em `js/oficina/padroes.js`. *Próxima fase:* 7.3, cabeças trocáveis.

   - *Depois, fora deste bloco (fase 7):* corte curvo ou escondido no ombro e na cintura (faca curva), articulações (dobradiça e bola móvel), pose e proporções, oco com nervuras.

Pronto quando: o boneco smile sai em corpo, braços e pernas (e o cartoon boy, também com a cabeça) com poucos cliques, cada emenda com pino que não gira e não troca de lado, os nomes no mapa de montagem, e abre no Bambu Studio com uma peça por parte; e um braço impresso encaixa no ombro sem jogar.

### Fase 3 — Cor (Oficina, v0.3)

1. Pincel inteligente com borda lisa, balde e espelho. *(bloco 3.1, começado em 22/12/2026)*
   - **3.1a (feita, v0.1.42):** modo Pintar com pincel, borracha, borda lisa e "grudar nas quinas".
   - **3.1b (feita, v0.1.43):** balde (mesma cor, até a quina, peça solta inteira), com a região destacada antes de pintar.
   - **3.1c (feita, v0.1.44):** espelho (pintar os dois lados de uma vez).
2. Conta-gotas e substituir cor. *(bloco 3.2, começado em 22/12/2026; a paleta com os filamentos reais e o aviso acima de 4 cores foram dispensados pelo Yuri)*
   - **3.2a (feita, v0.1.45):** conta-gotas (toque numa cor da peça e ela vira a cor do pincel e do balde).
   - **3.2b (feita, v0.1.46):** trocar uma cor por outra, na pintura e no corpo da peça (modelo todo, só a peça ou só a seleção).
3. Textura para AMS: modelo GLB/OBJ texturizado vira 3MF pintado (a leitura do modelo colorido e a varinha com tolerância chegam antes, na etapa 1.9 "Cor suave"); mesma projeção leva o desenho da sola para cor no pôr de pé.
   - [x] **Face da mesa no Pôr de pé** (v0.1.47): esbranquiçada, com contorno, vista através da peça (`face` em `analisarApoio`).
   - [x] **3.3a Cor lida direto da imagem** (v0.1.63, feita em 23/12/2026): ao transformar em filamentos, voltar à imagem original em vez de usar só a cor dos cantos dos triângulos. Medido no cubo com rosto: olhos com 4,0 % da área na imagem caem para 3,1 % com 5 mil triângulos e 2,1 % com 2 mil. A imagem só é carregada nessa hora; se a peça mudou demais, usa o jeito atual e avisa. Pronto quando: a 5 mil triângulos, olhos e boca ficam a até 10 % da imagem.
     - *Feito:* cada parte guarda de que arquivo veio e onde estava nele (`js/base/lugar-da-imagem.js`, `parte.imagem`); os movimentos continuam na posição do 3MF, que todas as operações já mantêm. Ao transformar em filamentos, o worker relê o arquivo sem dividir (`soImagem` nos leitores de GLB, OBJ e PLY), confere por 600 amostras se a superfície e as cores batem e lê a cor na imagem (`js/oficina/ops/cores-da-imagem.js`). A conta usa uma malha fina temporária; no fim cada triângulo da peça ganha a árvore de pintura do Bambu. A receita leva `imagem: true`; sem o campo (projetos antigos), refaz como antes.
     - *Medido no cubo com rosto (imagem: olhos 4,03 %, boca 5,14 %):* com 5 mil triângulos, olhos 3,87 % e boca 5,06 % (antes 3,40 e 4,61); com 2 mil, 3,88 e 5,06 (antes 2,54 e 3,37); com 300, 4,03 e 5,14 (antes os dois sumiam).
     - *Conferido:* girar, esticar, espelhar, desfazer, pôr de pé, cortar, duplicar, juntar, modelo adicionado, .zip com OBJ, 3MF de ida e volta, e refazer desde o arquivo. Tempo numa bola com arquivo de 576 mil triângulos e imagem de 2048 px: de 4 a 10 s no computador de teste (o PC de 4 GB deve levar mais).
     - *Limites:* peça deformada (alisar forte, refazer por voxels muito diferente) cai no jeito de antes, com aviso. Acima de 1,5 milhão de triângulos a cor vem da malha, que já guarda a imagem. O 3MF não guarda a imagem: reaberto, usa a pintura que tem.
     - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra, com um modelo do Tripo ou Meshy simplificado. *Próximas fases sugeridas:* (1) 3.3b, menos cliques; (2) 3.3c, desenho da sola em cor; (3) usar a mesma leitura da imagem na varinha por cor.
   - [x] **3.3b Menos cliques** (v0.1.64, feita em 23/12/2026): botão "Transformar em filamentos" ao abrir modelo com textura, atalho "4 cores (AMS)" e juntar duas cores na prévia.
     - *Feito:* o aviso sobre a peça (o mesmo do conserto da malha) mostra "Este modelo tem cor própria", com os dois botões que vão direto à prévia. Ele continua depois de tamanho, simplificar, conserto e tampar, e sai com qualquer outro passo ou no ×. "4 cores (AMS)" usa o automático com no máximo 4 no total. Na prévia, marcam-se duas ou mais cores e "Juntar" toma o lugar do "Aplicar"; "Separar" desfaz. A receita guarda os tons (`juntas: [['#RRGGBB', …]]`), e não os números: tom que não existe mais é ignorado.
     - *Conferido:* no PC de 4 GB e no S23 simulados: aviso, prévia, juntar, separar, aplicar, refazer desde o arquivo, desfazer e fechar o aviso.
     - *Limites:* juntar refaz a prévia inteira (no modelo grande, o mesmo tempo da primeira); por isso dá para marcar várias cores de uma vez. O tom que fica é o da cor com mais área; para outro, trocar a cor do filamento depois.
     - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra com um modelo do Tripo ou Meshy. *Próxima fase sugerida:* juntar cores sem reler a imagem, se a espera incomodar no PC de 4 GB.
   - [x] **3.3c Desenho da sola em cor** (v0.1.65, feita em 23/12/2026): no Pôr de pé, o desenho que o corte apagaria é pintado na face lisa, com o filamento escolhido.
     - *Feito:* com corte embaixo, o painel mostra "Desenho da sola": **Apagar**, **Cores** (as que a sola tinha; já vem escolhido se ela é pintada) e **Relevo** (os sulcos ou o que salta, com o filamento escolhido), com miniatura vista de baixo. A sola é lida de baixo numa grade de 0,15 mm (`js/oficina/nucleo/sola.js`) e vira pintura do Bambu nos triângulos da face lisa; a forma não muda. A receita ganha `sola: { tipo, parte, filamento }`; sem o campo (projeto antigo), a face fica lisa como antes.
     - *Conferido:* sulcos, letra que salta, sola pintada reta, inclinada e espelhada, refazer e exportar/ler o 3MF; sola arredondada e pé estreito não viram desenho falso. Nos modelos de referência pintados, aplicar funciona e custa menos de 0,3 s a mais (2 milhões de triângulos). Tela no PC de 4 GB e no S23 simulados.
     - *Limites:* sulco mais fundo que o corte não é apagado: continua sendo sulco, sem tinta. Só entra desenho com degrau de 0,15 mm ou mais, traço de até 8 mm e mancha de 1 mm² ou mais. Em modelo com textura, a cor precisa virar filamento antes (o painel avisa). Nenhum modelo de referência tem sola em relevo: o relevo foi testado só com solas feitas para o teste.
     - *Falta:* o Yuri conferir no PC de 4 GB e no S23 Ultra com um boneco de sola desenhada, e imprimir uma para ver a nitidez na primeira camada. *Próximas fases sugeridas:* as outras duas saídas do desenho da sola: corte raso que mantém o relevo e gravação de 0,4 mm.
4. Otimizador de purga.
5. Marchetaria. **Feita em 23/12/2026** (v0.1.75 e v0.1.76; bloco 3.5).
6. **Base para peças que não param em pé** *(pedida pelo Yuri em 22/12/2026)*: redonda, octogonal e outras formas, com o tamanho sugerido pela estabilidade e encaixe para os pés com a folga do perfil. — ✅ **Feita na v0.1.97** (02/01/2027, pedida pelo Yuri com o low poly e a textura).
   - **Como ficou:** Encaixar › Base. `nucleo/base-pes.js` acha o contorno do pé, o centro de massa e a menor base que aguenta 15° de inclinação em todo lado; `ops/base-pes.js` abre o rebaixo de 2 mm com a folga do perfil (ou pino Ø5, 4 ou 3, ou fio de 1,75) e faz a base como peça nova, com o nome numa parte de outra cor. No "Preparar boneco" é o passo `base`, desligado por padrão. Medidas em `BASE_PES` (`padroes.js`).
   - *Falta imprimir:* uma base com rebaixo, para saber se 2 mm de fundo e a folga do perfil seguram o pé.
   - **Teste do boneco de camisa listrada (22/12/2026), feito fora do app:** 18 cm, 22 peças com encaixe, mais 6 pinos, em 2 arquivos 3MF. O que o Yuri corrigiu e vale para o app: as faixas de trás seguem as da frente, e **cada faixa é maciça e reta, de uma cor só por camada** (a blusa inteira troca de cor 7 vezes). **Falta o Yuri imprimir e conferir as folgas.**
   - **Segunda rodada do teste do boneco (22/12/2026), feita fora do app:** cabeça de boca aberta trocável no mesmo encaixe do pescoço (fundo da boca, língua, dente, olhos e sobrancelhas em peças de uma cor só), base em forma de escudo com encaixe para os pés e o brilho do olho saindo do próprio olho branco. **O que se aprendeu:** (1) a torre de purga gasta cerca de 15 min e 6 g no corpo da camisa, e com faixas maciças dá para desligar; a opção "purgar no preenchimento" do Bambu não diminuiu a purga nesta peça, pelo G-code; (2) roupa fina do Tripo fura quando se abre o encaixe: antes de abrir, medir a parede e afinar a peça de dentro. **Falta o Yuri imprimir e dizer se as folgas ficaram boas.**
   - **Próximas fases sugeridas:** (a) na divisão por cor, opção "faixas maciças" para roupa listrada vinda de textura, alinhando frente e costas; (b) avisar partes penduradas e pontas que nascem no ar antes de exportar; (c) a ferramenta de base, com encaixe tirado do próprio pé. (d) no encaixe, conferir a parede que sobra na peça de fora e avisar quando ficar fina; (e) ao exportar, sugerir desligar a torre quando cada camada tiver uma cor só.

Pronto quando: um modelo GLB texturizado sai pintado em 4 cores e o otimizador mostra a economia em gramas.

### Bloco 3.4 + 7.2 — Purga, proporções e pose (Oficina; pedido pelo Yuri em 23/12/2026: "comece pelo 1 e 3 juntos")

*Plano aprovado pelo Yuri em 23/12/2026 ("Pode começar")*. Quatro etapas, cada uma com versão, testes e commit; um PR só. O item 7.2 é o "ajuste de proporções e pose" da fase 7, adiantado. Pedido do Yuri: poder **aumentar a proporção em 200 %, e também diminuir**.

**Medido antes de planejar** (trocas contadas camada a camada, com a tabela de purga de cada 3MF; é estimativa, ainda não comparada com o Bambu Studio):

| Peça sozinha na placa | Trocas de cor | Purga | Melhor posição das quatro medidas |
| --- | --- | --- | --- |
| Smile azul e branco (113 g se fosse maciço) | 371 | ~156 g | de costas: ~118 g |
| Camisa do Tripo (247 g se fosse maciça) | 379 | ~160 g | já é a melhor |
| Peça A_B do Tripo 4c068b38 (24 g se fosse maciça) | 424 | ~165 g | de costas: ~109 g |

A purga pode passar do peso da peça. Girar ajuda em algumas e piora em outras, então o app precisa medir cada caso. Cópias iguais na mesma placa dividem a mesma purga.

- [x] **3.4a Medidor de purga** (v0.1.68, feita em 23/12/2026): quantas trocas, quantos gramas e em que alturas, por peça e por placa, com a tabela de purga do próprio 3MF (sem ela, 280 mm³ por troca). Mostra as cores que mais custam e a faixa de altura mais cara, desenhada na peça. Roda no worker.
  - *Feito:* em Cor › Purga (`nucleo/purga.js`). Em cada camada, as cores que aparecem no contorno das peças da placa (topo e fundo pintados ocupam as camadas de casca); a melhor ordem das cores sai de uma conta exata. Mostra gramas, trocas, tempo de troca, torre, gráfico por altura, o custo de cada cor e o de cada peça.
  - *Conferido:* a conta bate com a força bruta em 20 casos sorteados; smile em 2 s; PC de 4 GB e S23 simulados.
  - *Limites:* não conta suporte, purga no preenchimento nem camada de altura variável. A torre é aproximada (medida num teste só). *Falta:* comparar com um smile fatiado no Bambu Studio e acertar a conta, se precisar.
- [x] **3.4b Como gastar menos** (v0.1.69, feita em 23/12/2026): lista de opções com a economia de cada uma, da maior para a menor: girar a peça, juntar duas cores parecidas, Destacar detalhe, Faixas maciças, separar por cor e imprimir mais cópias de uma vez. Cada uma leva à ferramenta pronta. Ao exportar, sugere desligar a torre quando cada camada tiver uma cor só.
  - *Feito:* `nucleo/economia.js` simula cada opção na placa mostrada e mede a purga de novo com ela. Girar, juntar cores (a pintura e as partes, num passo só) e repartir em placas são feitos na hora; Destacar detalhe, Faixas maciças e Duplicar abrem a ferramenta.
  - *Mudou do plano:* "Separar por cor" (a casquinha encaixada) não poupa nada, porque as cores continuam na mesma camada. No lugar entrou "Uma placa para cada cor", que poupa quando as peças já são de uma cor só.
  - *Medido (estimativa):* Tripo 4c068b38, placa 1: faixas maciças retas poupam 114 dos 153 g; camisa do 22b41b5c: 38 dos 147 g; smile: nenhuma opção boa além das cópias, porque deitar pouparia 39 g mas a peça fica mal apoiada. Conta em 2 a 5 s.
  - *Conferido:* a economia de girar bate com a peça girada de verdade (diferença menor que 0,5 g); juntar cores e repartir desfazem igual.
  - *Limites:* só giros de 90° e 180°, das três peças que mais gastam; as economias não se somam. *Próximas fases sugeridas:* achar o melhor ângulo livre e juntar com o aviso de suporte da 7.2b.
- [x] **7.2a Proporções** (v0.1.70, feita em 23/12/2026): cabeça, braços, pernas, mãos e pés, achados pelo Dividir boneco, cada um de **25 a 300 %**, com botões de 50, 75, 125, 150 e **200 %** e valor digitado. Três jeitos: tamanho todo, só comprimento ou só grossura. Os dois lados mudam juntos (dá para soltar). A junta fica lisa, sem corte, e os pés voltam para a mesa. A pintura vai junto. Avisa parede com menos de 1,2 mm e peça maior que a A1. Vale também para a parte marcada na Seleção.
  - *Feito:* em Mesa › Proporções (`nucleo/proporcoes.js`, operação `proporcoes`). Cada parte tem um peso que vai de 0 no corpo a 1 na parte, com uma passagem lisa na junta; só as posições dos pontos mudam, então pintura, cores e partes ficam iguais. A prévia muda a peça na hora, sem tocar na de verdade; "Aplicar" é um passo só no histórico. As duas pernas crescem do mesmo lugar, para os pés continuarem na mesma altura.
  - *Acrescentado:* boneco que vem em peças montadas (o cartoon boy vem em 9) ganha o botão "Juntar e achar as partes". A câmera se afasta quando a peça cresce para fora da tela. Exportar sem aplicar avisa antes.
  - *Conferido:* cabeça do cartoon boy e braços do smile a 200 % e a 50 %, sem abrir emenda e com a pintura igual; a passagem não se dobra de 60 a 300 % (a 25 %, até 3 % da junta); PC de 4 GB e S23 simulados. *Falta:* o Yuri conferir nos aparelhos dele e imprimir uma.
  - *Limites:* o cartoon boy tem os braços colados (mãos no bolso), então só a cabeça e as pernas mudam. No smile, a mão muda junto com o braço. *Próximas fases sugeridas:* escolher a altura da junta com o dedo; guardar proporções prontas ("chibi", "cabeção") para usar em outro boneco.
- [x] **7.2b Pose e partes no ar** (v0.1.71, feita em 23/12/2026): girar cabeça, braços e pernas nas juntas, com prévia. Mostra as partes que nasceriam soltas e as áreas sem apoio, porque um braço levantado pode ficar no ar.
  - *Feito:* em Mesa › Pose, com as mesmas partes e a mesma operação das Proporções (dá para trocar entre as duas sem perder nada). Três giros por parte, até 60°: para a frente ou para trás, levantar ou abaixar (abrir ou fechar) e torcer. Aqui cada lado gira sozinho; dá para juntar. "Mostrar o que fica no ar" (`nucleo/noar.js`) marca com uma bolinha cada lugar que nasce solto e pinta de vermelho o que fica virado para baixo sem apoio, com a comparação de antes e depois. Vale também nas Proporções.
  - *Conferido:* braços do smile a 30° e a 40° e cabeça do cartoon boy a 25° e a 40°, sem abrir emenda; o volume do smile muda menos de 3 %; PC de 4 GB e S23 simulados. *Falta:* o Yuri conferir nos aparelhos dele.
  - *Limites:* o que nasce no ar é visto pela grade do boneco, então ponta menor que uns 2 mm passa. A peça não ganha suporte: quem gera é o Bambu Studio. Cotovelo, joelho e dedo não dobram, só as juntas achadas. *Próximas fases sugeridas:* girar arrastando a parte na própria peça; marcar cotovelo e joelho à mão; girar uma parte já cortada em volta do pino; usar o "no ar" no Pôr de pé, para qualquer peça.

*Limites previstos:* membro colado no corpo (mão no bolso, braço junto do tronco) não muda sozinho, e o app diz qual. Pose é para giros pequenos e médios: giro grande amassa a axila e a virilha, e aí o app sugere cortar e encaixar. Peça já cortada com pinos: mudar as proporções antes do corte.

Pronto quando: a purga estimada do smile fica a até 15 % da que o Bambu Studio mostra (o Yuri confere uma peça fatiada); a cabeça do cartoon boy e os braços do smile vão a 200 % e a 50 % com a malha fechada e a pintura no lugar; um braço gira 30° sem furar.

### Bloco 3.5 — Marchetaria (Oficina; começado em 23/12/2026 a pedido do Yuri: "já comece o próximo passo")

A pintura de uma **face plana** (placa, escudo, logo, bandeira, topo) vira um quebra-cabeça: a base ganha um rebaixo e cada cor sai como peça solta, impressa sozinha. Sem troca de cor, não há purga. É diferente do que já existe: o *Separar por cor* deixa as cores juntas na mesma peça (a purga continua), e o *Destacar detalhe* só tira mancha pequena cercada por outra cor.

- [x] **3.5a Achar a face e fazer as peças** (v0.1.75, feita em 23/12/2026): o app acha as faces planas com duas cores ou mais, mostra as cores e sugere qual fica na base. As cores encostadas dividem a folga entre elas (0,15 mm no total), as que chegam na beirada saem com a lateral, e traço com menos de 1 mm fica pintado na base, com aviso. Peças deitadas na placa.
- [x] **3.5b Placas e economia** (v0.1.76, feita em 23/12/2026): uma placa para cada cor, e a opção aparece em Cor › Purga › Como gastar menos, com os gramas que poupa.

*Limites previstos:* só face plana (com relevo de até 1 mm); superfície curva continua no Destacar detalhe. Embaixo do rebaixo sobra pelo menos 1,2 mm.

Pronto quando: uma placa pintada com cores encostadas, uma delas até a beirada, vira base e peças fechadas, que entram sem se atravessar, e a purga medida cai para zero com uma placa por cor.

**Feito:** Cortar › Marchetaria. Análise em `js/oficina/nucleo/marchetaria.js`, corte em `js/oficina/ops/marchetaria.js` (contas em 2D com o manifold, sem biblioteca nova), tela em `secoes/marchetaria.js` e `ui/painel-marchetaria.js`.

**Conferido:** testes de unidade (peças e base fechadas, folga de 0,08 a 0,16 mm entre todas, nenhuma atravessa outra, chanfro, relevo de 0,8 mm, face em pé, 3MF ida e volta, purga zero com uma placa por cor) e no navegador (PC e S23). Num escudo de 150 mm com 35 peças: 8 s com 160 mil triângulos e 13 s com 640 mil, no computador dos testes. Nos modelos de referência, ele recusa as superfícies curvas dos bonecos e aceita os cubos pintados. **Não conferido:** impressão de verdade e os aparelhos do Yuri.

**Limites:** uma face por vez; superfície curva não entra; traço com menos de 1 mm não vira peça; desenho com muitas letrinhas dá muitas peças para colar; o *Ver montada* ainda não mostra as peças da marchetaria de volta na base.

**Próximas fases sugeridas (sugestão, não decisão):** imprimir uma placa pequena para achar a folga boa entre as peças; *Ver montada* e número no verso das peças, que ajudam quando são muitas; escolher cor por cor o que vira peça e o que fica pintado.

### Fase 4 — Chaveiros, Biblioteca e Estúdio básico (Balcão e Estúdio, com versão própria; low poly na Oficina)

1. Texto com fontes livres, contorno automático, argola, furo para cordão, base com nome. Vai em duas partes (bloco 4.1, adiantado a pedido do Yuri antes da Fase 2):
   - [x] **4.1a Chaveiro com nome** (Balcão v0.0.1). `balcao.html` com o cartão ativo na tela inicial e o atalho "Balcão" no ícone instalado. Nome + 12 fontes livres guardadas no app (cursivas, redondas e altas, todas com acento), tamanho pela altura das maiúsculas (padrão 14 mm) ou pelo comprimento total, contorno automático cheio (borda 2,5 mm; pingos e acentos presos; nome com espaço ganha uma barrinha por trás), argola à esquerda, à direita ou em cima, furo para cordão ou sem furo (furo Ø4 mm com anel de 2 mm, parede mínima 1,2 mm até as letras). Base de 3 mm no filamento 1 e letras +1 mm no filamento 4: duas partes do mesmo objeto. Prévia 3D com as medidas, exportar 3MF para o Bambu Studio ou abrir na Oficina pela caixa de entrada. O último chaveiro fica guardado; funciona sem internet. *Feito em 16/12/2026:* `js/base/fontes.js`, `js/base/formas2d.js` (texto em contornos, união, borda e furos com o Clipper2) e `js/base/extrudar.js` (sólido fechado a partir dos contornos) ficaram na base, para placas, medalhas e Mapas usarem depois; o chaveiro em `js/balcao/`. **Mudança:** o Clipper2 é o port `clipper2-ts` 3.0.0 (Boost); o `clipper2-js` 1.2.4 tinha um erro no contorno (cantos errados) e foi trocado antes de entrar.
   - [x] **4.1b Acabamento** (Balcão v0.0.2). Aviso de traço fino para o bico 0,4 com "engrossar", letras embutidas (rentes), nome de mesa (letras em pé numa base) e guardar/abrir chaveiros pelo nome. *Feito em 16/12/2026:* traço fino = parte com menos de 0,5 mm (`partesFinas` em `js/base/formas2d.js`), "Engrossar traços finos" engrossa só essas partes; letras embutidas num rebaixo (topo liso); nome de mesa com as letras em pé sobre um trilho, perninhas ligando acentos e pingos, base de pelo menos 10 mm de fundo; guardados na coleção `projetos` com chaves `__balcao:<estilo>:<nome>` (a lista da Oficina esconde as chaves com `__`). A extrusão passou a dividir parede e tampa em pontos alinhados e a abrir pontos onde um furo encosta no contorno (conserto de frestas raras da v0.0.1).
2. Logo PNG/SVG para chaveiro de 2 a 4 cores; QR e ímã.
3. Lote de nomes e medalhas; tempo e gramas por cor para a Calculadora 3D. *(O lote de nomes, os enfeites e as gramas pelo volume entraram no bloco 4.3, abaixo; as medalhas e o tempo pelo 3MF fatiado continuam para depois.)*
4. Biblioteca de modelos da casa: formato do pacote de modelo e os primeiros modelos.
5. Low poly com cor por faceta. — ✅ **Feito na Oficina v0.1.98** (02/01/2027, pedido pelo Yuri com a base e a textura).
   - **Como ficou:** Cor › Low poly. `nucleo/lowpoly.js` junta pontos pelo menor erro (Garland e Heckbert, escrito do zero) sem abrir a malha; `ops/low-poly.js` une as partes antes, devolve o tamanho de antes e pinta cada faceta de uma cor só. Peça com vãos por dentro ou dobras finas passa por uma grade (`porGrade`), que fecha o que uma faceta não mostraria. Medidas em `LOW_POLY` (`padroes.js`).
   - **Medido nos bonecos de `testes/modelos/`, a 1.500 facetas:** smile (1,9 milhão de triângulos) em 3 s, cartoon boy em 2 s, Tripo (2,2 milhões) em 3 s; o volume ficou entre 99 % e 101 % do original.
   - *Limites:* furo e encaixe também viram facetas, então é para fazer antes de dividir. Com poucas facetas, olho e boca se perdem se não forem marcados com a varinha. O aramado precisa de suporte em árvore. O estilo voxel e a base com nome ficaram de fora (a base é a ferramenta Base).
   - *Falta imprimir:* um animal em 3 cores.
6. Estúdio básico: PNG transparente, luz, cores do 3MF, marca d'água, formatos do Instagram, prova digital.

Pronto quando: 10 nomes saem numa placa com preço e prova, uma placa de versículo nova sai do modelo da casa sem usar IA, e um animal low poly sai em 3 cores.

### Bloco 4.3 — Lote de nomes e enfeites (Balcão; pedido pelo Yuri em 20/12/2026)

O Yuri viu um gerador de chaveiros na internet que faz **nomes em lote** e a esposa dele quer **enfeites** (flores brancas de 5 pétalas com furo no meio, penduradas na argola, e outras formas). Três etapas, cada uma com versão, testes e commit; um PR só. As formas dos enfeites são desenhadas no próprio app (nenhuma tirada de outro site).

   - [x] **4.3a Lote de nomes** (Balcão v0.0.7). No chaveiro, **Um nome | Lote de nomes**: a lista colada (um nome por linha, ou separados por vírgula; até 60) sai com a mesma fonte, tamanho, furo e cores. Os chaveiros são arrumados nas **placas da A1** (prateleiras, da mais comprida para a mais curta, 4 mm entre eles e 5 mm da borda; o que não cabe vai para outra placa) e aparecem assim na prévia. **Exportar 3MF** = um arquivo com todos (cada nome é um objeto com o nome dele, em placas); **Um arquivo por nome (ZIP)** = um 3MF para cada nome (nomes repetidos ganham _2). Avisos de cada nome juntados ("Ana, Pedro: …"). **Gramas** pelo volume (PLA 1,24 g/cm³ × 0,85, por cor) também no chaveiro de um nome. O lote fica guardado e pode ir para os guardados. *Feito em 20/12/2026:* `js/balcao/lote.js` (`nomesDoLote`, `arrumarEmPlacas`, `montarMesa`, `gramasDaMalha`); o ZIP usa o `GravadorZip` da base; os chaveiros prontos ficam numa memória curta (mudar um nome não refaz os outros). Testes novos em `lote.test.mjs` e no navegador (5 nomes numa placa, 3MF com 5 objetos, ZIP com 5 arquivos, 24 nomes grandes em 4 placas, guardar e reabrir o lote).
   - [x] **4.3b Enfeites** (Balcão v0.0.8). Biblioteca de formas próprias (flor de 5 pétalas, coração, estrela, borboleta, laço, coroa, lua, nuvem, cruz, patinha). **Enfeite no chaveiro** (antes ou depois do nome, ou no pingo do "i"), numa cor própria e com miolo de outra cor. **Pingente solto** com furo no meio ou na ponta, para pendurar na argola, junto de cada chaveiro; e **Pingentes** sozinhos, para encher uma placa. *Feito em 20/12/2026:* `js/balcao/enfeites.js` (as 10 formas desenhadas com o Clipper2, ícones em SVG, `desenharPingente` e `gerarPingente`); ajudantes novos na base em `js/base/formas2d.js` (`poligono`, `elipse`, `escalar`, `arredondar`, `pontoMaisAlto`, `caminhoSvgDaForma`, e a letra de cada glifo no `textoEmForma`). **No pingo:** o app acha o pingo do "i"/"j", tira e põe o enfeite no lugar, subindo se encostar na letra do lado; sem "i" nem "j", vai para depois do nome e avisa. **Miolo** (centro da flor, corpo da borboleta, nó do laço, joias da coroa) sai em alto-relevo de 0,6 mm na cor escolhida, só quando a cor é diferente; o miolo que encosta no furo vira um anel de pelo menos 1,6 mm. **Furo no meio** só quando sobra 1,2 mm de parede; senão vai para uma aba em cima, com aviso. Pingentes junto do chaveiro saem numa fileira embaixo dele (1 a 6) e também no lote e no ZIP. **Pingentes** é um produto novo (forma, tamanho, furo, espessura, quantidade de 1 a 100 arrumada nas placas). Testes novos em `enfeites.test.mjs` e no navegador (ícones, flor no pingo de "Lívia", aviso sem "i", 2 pingentes de coração no 3MF, lote com pingentes, 30 flores em 2 placas).
   - [x] **4.3c Extras** (Balcão v0.0.9). **Segunda linha** (nome e data, nome e sobrenome), **borda em outra cor** (três cores) e **formato da base** (contorno do nome, cápsula, retângulo arredondado, coração). *Feito em 20/12/2026:* em `js/balcao/chaveiro.js`. **Segunda linha:** menor (60% da altura das letras, ajustável de 30 a 100%), centrada embaixo, o mais perto que der sem encostar; o furo e o enfeite antes/depois ficam no meio do bloco; se a base ficar em dois pedaços, entra uma barrinha em pé. No lote, a segunda linha do campo vale para todos, e "Ana; Madrinha" na lista dá a de cada um (o ZIP sai `Chaveiro_Ana_Madrinha.3mf`). **Formato:** a forma sempre cobre o contorno com a borda inteira (cápsula com as pontas encaixadas por busca, retângulo com cantos redondos, coração do desenho dos enfeites crescendo até caber, um pouco abaixo do nome); coração muito maior que o nome avisa. **Borda em outra cor:** um aro de 1,2 mm (0,8 a 4) na volta de fora da base e da argola, em relevo como as letras (ou rente no embutido), parte "Borda" com o filamento dela; se encostar nas letras, é recortado a 0,4 mm delas e avisa. O nome de mesa não usa nenhum dos três (as opções somem). Testes novos em `extras-chaveiro.test.mjs` e no navegador (duas linhas, coração de três cores exportado, guardado com as duas linhas, lote com "Nome; linha 2" e ZIP, nome de mesa sem as opções).

### Bloco 4.6 — Mais fontes e contornos (Balcão; pedido pelo Yuri em 28/12/2026)

O Yuri pediu mais fontes, cada nome dos chaveiros (e dos outros produtos) com a própria fonte e mais opções de contorno. Plano aprovado por ele em 28/12/2026, com as imagens das fontes e dos contornos. Três etapas, um PR só.

   - [x] **4.6a 36 fontes** (Balcão v0.0.20, Oficina v0.1.94). *Feito em 28/12/2026:* 24 fontes novas (OFL e Apache 2.0) em `assets/fontes/`, grupo **Com tema** e botões de grupo em cima da grade (`montarFontes` em `js/balcao/campos.js`; só o grupo aberto baixa as letras das amostras). Um teste confere em cada fonte os acentos, a borda igual para todo lado, a amostra e a licença. Ficaram de fora as finas demais para o bico de 0,4 mm e a Courgette, em que o contorno sai errado. DynaPuff e Press Start 2P têm ♥ e ★ próprios.
   - [x] **4.6b Fonte de cada nome** (Balcão v0.0.21). *Feito em 28/12/2026:* lote (com "Variar as fontes"), segunda linha e cada palavra do chaveiro, cada criança na tag e no lápis, cada palavra da árvore. As contas ficam em `js/balcao/fontes-dos-nomes.js` (a fonte é guardada pelo nome, não pela posição) e as linhas da tela em `criarFontesDosNomes` (`js/balcao/campos.js`). `gerarChaveiro` e `desenharArvore` aceitam uma fonte ou um Map id → fonte. Sem escolher nada, as peças saem iguais às de antes.
   - [x] **4.6c Contornos** (Balcão v0.0.22). *Feito em 28/12/2026:* fofo, duplo, sombra e costura (chaveiro, topo de bolo e nome no lápis); base oval, osso, etiqueta, hexágono, faixa, nuvem, placa e círculo (chaveiro). Tudo em `js/balcao/contornos.js`: `prepararContorno` (o que a base contorna), `acabarContorno` (a beirada) e `formaDaBase` (cresce até cobrir o nome). A terceira cor sai como parte própria do 3MF, com metade da altura das letras. O nome de mesa continua sem contorno.

**Falta conferir na impressora (Yuri):** uma sombra e uma costura (tracinhos de 0,8 mm) com o bico de 0,4 mm e a fonte Cookie, a mais fina das novas.

**Próximas fases sugeridas** (nenhuma aprovada ainda):
   1. **Cores por nome no lote:** cada criança com a cor das letras dela, como já é com a fonte.
   2. **Contornos na tag, no letreiro e nos pingentes:** os mesmos jeitos (`js/balcao/contornos.js` já serve para os três).
   3. **Fontes favoritas:** marcar as que mais usa e abrir a lista nelas.

### Blocos 4.7 e 4.8 — Letras, iniciais e placas (Balcão; ideias do Yuri, aprovados em 28/12/2026)

O Yuri mandou 14 fotos de referência (13 diferentes) de chaveiros de letra, nome, flor com inicial, placa de nome e letra de mesa. As formas são desenhadas no app; nenhum arquivo dos autores das fotos entra aqui.

![Estudo das peças](imagens/bloco-4.7-estudo.png)

*Estudo de 28/12/2026, com as fontes e as funções de desenho do app. As cores são só exemplo.*

**O que as fotos tinham e o app não fazia (antes do bloco):**

| Na foto | Como era no app |
| --- | --- |
| Miolo da letra aberto, atravessando a base | A base é sempre cheia por dentro |
| Coração ou estrela no lugar do miolo do A e do B | Não tem |
| Beirada de cima macia | Letra sempre reta |
| Risquinho de brilho | Não tem |
| Argola em cima, no meio do nome | "Argola em cima" fica sobre a primeira letra |
| Nome pequeno dentro da perna da letra, em arco nas redondas | Não tem |
| Inicial com nome atravessado, em chaveiro | Só no letreiro (mínimo de 60 mm, sem argola) |
| Flor com inicial em camadas, ou em bandeja | A flor só existe como enfeite e pingente |
| Letras soltas que encaixam na placa | Não tem |
| Letra grossa que fica em pé sozinha | O letreiro vai até 12 mm de espessura e usa pé |

**Decisões do Yuri (28/12/2026):** fazer o 4.7 e o 4.8 em seguida, num PR só; liberar as **quatro cores do AMS** (vale para os produtos novos destes blocos; nos outros o 1 continua preto e o 4, branco); a placa de encaixar é **decoração**.

**Bloco 4.7 — Iniciais e nome fofinho**

   - [x] **4.7a Acabamento do chaveiro** (Balcão v0.0.25, Oficina v0.1.95). *Feito em 28/12/2026:* beirada macia, miolo aberto, brilho, argola em cima no meio e as fontes Modak e Bevan (OFL). Tudo em `js/balcao/acabamento.js`, que os produtos novos também usam. O brilho é um corte na letra até a base: aparece na cor da base, sem troca de filamento a mais. A curva da beirada tem três degraus, para um lote de 60 nomes caber na memória do PC.
   - [x] **4.7b Inicial** (Balcão v0.0.26). *Feito em 28/12/2026:* produto `js/balcao/planos/inicial.js`, com três jeitos (contorno, nome dentro, nome atravessado). O lugar do nome é achado em `nome-na-letra.js`: subindo pela perna da letra, em arco ou deitado, o que der o nome maior. As quatro cores livres ficam em `js/balcao/cores-livres.js`; um produto entra nelas com `coresLivres: true`.
   - [x] **4.7c Flor com inicial** (Balcão v0.0.27). *Feito em 28/12/2026:* `js/balcao/planos/flor.js`, em três camadas ou na bandeja, com seis formas (`formas-de-base.js`: flor, margarida, coração, nuvem, estrela, círculo). A bandeja e a flor saem em peças separadas, para colar. `varias-pecas.js` cuida dos produtos de mais de uma peça, e o `montarMesa` ganhou `porCor` (uma placa por combinação de cores).
   - [x] **4.7d Cores por nome no lote** (Balcão v0.0.28). *Feito em 28/12/2026:* `js/balcao/cores-dos-nomes.js` (sem tela) e `cores-dos-nomes-tela.js`. Vale no Chaveiro e em todo produto da tela comum que tem lista. "Variar" usa no máximo quatro combinações, para não encher de placas; cada combinação vai para a própria placa.

**Bloco 4.8 — Placas e letras de mesa** (no mesmo PR)

   - [x] **4.8a Letra em pé** (Balcão v0.0.29). *Feito em 28/12/2026:* `js/balcao/planos/letra-em-pe.js`. Letra deitada e nome em peças e placas separadas, com rebaixo de 0,6 mm. O pé é aplainado só o quanto precisa (até 6% da altura); quem ainda balança ganha aviso e a "Barra embaixo". Conta de gramas própria para peça grossa (`recheio` na ficha do produto): a casca mais 12%.
   - [x] **4.8b Placa de encaixar as letras** (Balcão v0.0.30). *Feito em 28/12/2026:* `js/balcao/planos/placa-encaixe.js`. A base não fica com parede mais fina que 1,2 mm (o pino do meio de um "e" pequeno sai). O pé da letra é 0,2 mm menor nos primeiros 0,4 mm, para a primeira camada amassada não travar no vão. Lista de até 20 nomes, para caber no PC de 4 GB.
   - [x] **4.8c Alfabeto avulso** (Balcão v0.0.30, junto da 4.8b, porque usam a mesma letra solta: `letras-soltas.js`). *Feito em 28/12/2026:* `js/balcao/planos/alfabeto.js`, até 200 letras por vez, uma cor por placa.

**O que o estudo mediu:**

   - **Nome dentro da letra:** cabe nas 26 letras. Em letra de 50 mm (Fredoka), "Gabriela" fica com 8 a 9 mm de altura na maioria. O pior caso é o S, com 4,3 mm, ainda sem traço abaixo de 0,8 mm. C, G, O e Q pedem o nome em arco (9 mm, contra 5,5 a 6,3 mm em linha reta).
   - **Placa de encaixar:** com letras de 34 mm, LUNA dá 204 mm e SOPHIE 248 mm, já no limite da mesa. GABRIELA não cabe nem com letras de 30 mm (298 mm): nome comprido diminui as letras ou divide a placa.
   - **Letra em pé:** um N de 120 × 25 mm gasta perto de 90 g pela conta de duas paredes e 12% de enchimento. A conta de gramas do Balcão supõe peça quase cheia e diria uns 300 g: precisa de outra conta para peça grossa.

**Depois, sem data:** correntinha, mosquetão, argola que abre e guizo impressos (precisam de várias impressões de teste). As letras com argola (F6) e as letras balão (M2) continuam no `PLANO-PRODUTOS.md`; a beirada macia da 4.7a adianta parte da M2.

**Para o Yuri conferir imprimindo** (o app só confere a geometria):

1. **Folga da placa de encaixar:** começa em 0,15 mm por lado. Se a letra não entrar, aumentar 0,05 em "Ajustes finos".
2. **Beirada macia:** se a curva de três degraus aparece bem com camada de 0,16 mm.
3. **Brilho:** se o risquinho fica limpo nas letras de 14 a 17 mm.
4. **Gramas da letra em pé:** comparar com o Bambu Studio (o app estima ≈ 85 g para o N de 120 × 25 mm).
5. **Nome colado na letra em pé:** se o rebaixo de 0,6 mm basta para acertar o lugar.

**Próximas fases sugeridas:**

- Placa de encaixar dividida em duas partes, para nome comprido com letra grande.
- Duas linhas na placa (nome e sobrenome).
- Furo para ímã atrás das letras do alfabeto avulso (alfabeto de geladeira).
- As cores livres também no Chaveiro, se fizer falta no uso.
- Correntinha, mosquetão, argola que abre e guizo impressos.

### Bloco 4.9 — Personalização (app próprio desde a 4.9e; pedido pelo Yuri em 28/12/2026)

"Meus arquivos" são os modelos do Yuri, cada um com um nome de exemplo ("Maria"). Ele quer deixar esses arquivos guardados no app e, a cada pedido, **só trocar o nome**: o app acha o texto, troca, mostra a prévia e salva em 3MF. Aprovado em 28/12/2026: da 4.9a até a 4.9d em seguida.

**Regra do bloco:** "Meus arquivos" ficam no aparelho dele e, desde o bloco 4.10, na nuvem fechada da casa. Não entram no repositório, que é público. Para levar de um aparelho ao outro, a nuvem ou a cópia de segurança. Os testes usam peças inventadas e o chaveiro "OSS", que já estava em `testes/modelos/`.

   - [x] **4.9a Enviar, guardar e reconhecer** (Balcão v0.0.32). *Feito em 28/12/2026:* `js/balcao/arquivos/`. O texto pode estar em letras soltas, saltadas ou afundadas, em qualquer lado da peça, reto, em pé ou torto (`cortes.js` fatia a peça, `reconhecer.js` dá nota ao que parece texto). O Yuri confere num desenho em que toca nas letras, escreve o que está lá, e `fonte-parecida.js` acha a fonte, a altura, o espaço e a grossura. O arquivo é lido num trabalhador à parte; a tela recebe só a cópia leve.
   - [x] **4.9b Trocar o nome** (Balcão v0.0.33). *Feito em 28/12/2026:* `trocar.js` e `retalho.js`. Letra solta ou saltada sai da base e o nome novo entra como uma parte própria, com o filamento que as velhas tinham; letra afundada é tampada e gravada de novo; letra encaixada num vão ganha um vão novo com a mesma folga. Mesma linha, altura, espaço e grossura; nome comprido diminui até caber, longe da beirada e dos enfeites. O que não foi cortado volta com a pintura do Bambu inteira. Cores do arquivo ou do AMS. Malha com buraco: peça de paredes retas é refeita, com aviso; as outras pedem o Consertar da Oficina.
   - [x] **4.9c Base que acompanha o nome** (Balcão v0.0.34). *Feito em 28/12/2026:* `base-do-nome.js` olha cada fatia da base e mede a borda em volta das letras (e quanto as reentrâncias são preenchidas), com a argola. Se essa conta reproduz a peça (93% ou mais), a base é refeita em volta do nome novo: mesma borda, alturas, filamentos, furo e aro, do mesmo lado. Vale para várias camadas de contorno. Opção "Base: Acompanha o nome / Fica igual"; placa, forma livre ou enfeite ao lado ficam iguais. Base pintada em mais de uma cor sai numa cor só, com aviso.
   - [x] **4.9d Lista de nomes, fonte própria e cópia de segurança** (Balcão v0.0.35). *Feito em 28/12/2026:* `lista.js` faz uma peça por nome (até 60), arrumadas nas placas da A1, sem perder a pintura, os filamentos e os ajustes; o que estava na mesma placa do arquivo anda junto. `fontes-proprias.js`: enviar TTF ou OTF, que entra na comparação e no seletor. `copia.js`: um ZIP com os arquivos, as fontes e o que o app sabe de cada um; ao trazer, o que já está no aparelho não muda. Tudo só no aparelho dele.
   - [x] **4.9e App separado** (Personalização v0.0.1, Balcão v0.0.36). *Feito em 28/12/2026, a pedido do Yuri ("acho melhor esse módulo não ficar no balcão e sim um módulo separado"):* `personalizacao.html` e `js/personalizacao/`, com cartão na tela inicial, atalho e versão própria; saiu do Balcão. O que os dois usam foi para a base (`lote.js`, `ligar.js`, `beirada-macia.js`, `nomes-das-cores.js`, `ui/campos.js`) e para `css/formulario.css`. O que já estava guardado no aparelho aparece no app novo. (Nas etapas acima, `js/balcao/arquivos/` é hoje `js/personalizacao/`.)
   - **Falta o Yuri conferir:** dois ou três dos "Meus arquivos" de verdade (se o app acha o nome, se a fonte fica parecida e se o 3MF abre certo no Bambu Studio).
   - **Próximas fases sugeridas (sem aprovação):** segundo texto no mesmo arquivo (nome e data); texto vazado (atravessa a peça); nome em curva; placa lisa que estica com o nome; um 3MF por nome num ZIP, como no lote de chaveiros.

### Bloco 4.10 — Modelos em todos os aparelhos (nuvem; pedido pelo Yuri em 28/12/2026)

O Yuri quer abrir a Personalização e já encontrar os "Meus arquivos", sem procurar nas pastas do computador. O site e o repositório são públicos, então os arquivos não podem ir neles. Vercel (grátis só sem ganho) e Cloudflare (conta com pendência) foram vistos e deixados de lado; o Yuri escolheu o **Firebase** (projeto `fatiador-lyke`, plano Spark, sem cartão).

   - [x] **4.10a Entrar com o Google e sincronizar** (Personalização v0.0.2). *Feito em 28/12/2026:* `js/base/nuvem/` (login e banco) e, na Personalização, `sincronizar.js`, `pacote.js` e `nuvem.js`. O modelo guardado num aparelho aparece no outro com foto; o arquivo baixa ao abrir e fica para usar sem internet. Fontes enviadas vão junto. Apagar vale para todos, depois do "Desfazer". Nomes de clientes e cores usadas não sobem. Quem fecha a porta é a regra de acesso no servidor (`docs/firebase-regras.txt`, sem os e-mails). Sem entrar, funciona como antes.

*Limites:* 1 GB grátis no total (perto de 200 modelos de 5 MB); o código do app continua público.

*Falta o Yuri fazer no painel do Firebase:* autorizar o domínio do app no login e colar a regra com os dois e-mails.

*Próximas fases sugeridas (sem aprovação):* pôr os "Meus arquivos" e conferir no Bambu Studio (item 5c); busca e pastas quando a lista crescer; mostrar quanto do 1 GB já foi usado; usar a mesma nuvem para os projetos da Oficina e os guardados do Balcão, no lugar do Google Drive.

### Bloco 4.11 — Meus arquivos (enviados pelo Yuri em 28/12/2026)

O Yuri mandou 12 arquivos na conversa: no app o reconhecimento sozinho erra, então cada modelo é marcado à mão aqui e volta para ele num ZIP ("Trazer cópia"). "Meus arquivos" não vão para o repositório.

   - [x] **Fichas prontas de 5 arquivos** (16 cartões; sem mudança no app). *Feito em 28/12/2026:* etiqueta com joaninha, placa com flores, placa de ondinhas, chaveiro com coração e o redondo vazado (12 desenhos, um cartão cada). Fontes achadas: Chewy, Cherry Bomb One, Saira Stencil One; nas ondinhas e no coração a fonte do criador não é livre e entrou a Londrina Solid. Testados com nomes curto, comprido e com acento, no PC e no celular simulados; falta o Bambu Studio e a impressão.

   - [x] **4.11a Todos os projetos abertos** (Personalização v0.0.3; pedido e desenho aprovados pelo Yuri em 28/12/2026). *Feito em 28/12/2026:* a tela inicial mostra todos os projetos, por grupo (`galeria.js`). **1 arquivo = 1 projeto:** o redondo é um projeto com 12 desenhos, escolhidos dentro dele (`projetos.js`). Digitando um nome em cima, a foto de cada projeto troca, uma por vez (são fotos, `foto.js`: o PC de 4 GB abre uma malha por vez), e o projeto abre já com o nome. Nome e grupo mudam em "Este projeto" e sobem para a nuvem sem reenviar o arquivo. Quem já tinha trazido os 16 cartões vê os 5 projetos sem fazer nada. Falta o Yuri conferir no PC de 4 GB, no S23 e no iPhone, com o login de verdade, e abrir os 3MF no Bambu Studio.

*Propostas (sem aprovação), o que os outros pedem do app:*

   - [x] **4.11b Estojo** (Personalização v0.0.5; pedido pelo Yuri em 28/12/2026). *Feito em 28/12/2026:* o nome solto na mesa (colado depois na tampa) usa o espaço livre da placa: não bate nos corações nem nas outras peças, e o comprido diminui, com aviso. O 3MF leva todas as placas do arquivo. *Acerto da v0.0.6 (28/12/2026):* o Yuri sentiu falta da tampa, porque a tela mostrava só a placa do nome; agora aparecem a caixa e a tampa, na tela e na foto, e só as placas chamadas de "Opcional" ficam de fora da tela. Com as cores do AMS, a tampa tem uma cor, e o nome, a caixa e os enfeites têm a outra. Fonte: Pacifico, com o espaço entre as letras marcado à mão.
   - [x] **4.11c Ponteiras de lápis** (2 modelos; Personalização v0.0.4; pedido pelo Yuri em 28/12/2026). *Feito em 28/12/2026:* a base acompanha o nome e o furo do lápis vai junto (`furo.js`), com a mesma medida e pelo menos 1,2 mm de parede: por baixo, com a caixinha (Lily), ou de ponta a ponta (Lucas). O reconhecimento também passou a achar as letras em cima de base com furo por dentro. Fontes: Titan One e Cherry Bomb One, quase idênticas às do criador.

   Os três modelos vão num ZIP à parte (Modelos-LYKE-2), que só funciona certo depois desta versão no ar. Testados com os arquivos de verdade no PC e no celular simulados; falta o Yuri abrir no Bambu Studio, imprimir e provar num lápis.

   - [x] **4.11d Letra grande com nome** (Personalização v0.0.8; pedido pelo Yuri em 28/12/2026). *Feito em 29/12/2026:* a inicial muda com o nome, então a peça é desenhada de novo com as medidas do arquivo (`letra-grande.js`): letra grande Bungee, nome Pacifico, contorno e argola no melhor canto da letra; na versão de uma cor, letra Titan One e nome Keania One (OFL, vai no ZIP) vazado onde couber, com o furo e com pontes nos miolos. A prévia passou a abrir com o nome de frente.
   - [x] **4.11e Letras avulsas para lápis** (Personalização v0.0.7; pedido pelo Yuri em 28/12/2026). *Feito em 29/12/2026:* digita o nome, e o app copia as letras do arquivo, na ordem, na placa (`letras-do-arquivo.js`). O arquivo tem o alfabeto em duas grossuras (12 e 10 mm, o furo é o mesmo, de 7,9 mm): vira uma escolha no app. Não há letras com acento no arquivo: saem sem, com aviso. Os projetos que não são de trocar o nome no lugar têm um **modo** na ficha (`modos.js`), que vem pronto no ZIP.
   - [x] **4.11f Chaveiro escolar** (Personalização v0.0.9; pedido pelo Yuri em 28/12/2026; em 29/12/2026 ele pediu que a régua acompanhe o tamanho do nome). *Feito em 29/12/2026:* o caderno e o porta-lápis saem do arquivo como estão; o nome, a régua (risquinhos de 1,35 em 1,35 mm) e o fundo são refeitos do tamanho do nome, e o coração pousa perto do meio, fora do acento (`esticar.js`). A pintura do arquivo vira uma parte por cor. A fonte do arquivo parece ser paga; no lugar vai a Fredoka, parecida.

   - [x] **Nome único: "Meus arquivos"** (Personalização v0.0.10; pedido pelo Yuri em 29/12/2026). *Feito em 29/12/2026:* o app, o plano e os textos do projeto chamam esses modelos só de "Meus arquivos". Nada mudou no funcionamento nem no que já está guardado.

   - [ ] **4.11g Acertos** (saíram do 4.11b): moldura mais baixa que as letras também conta como limite; fonte parecida não espreme nem vira o nome; texto vazado como tipo próprio (avisa miolo que cairia, sem pintar a parede do furo); fonte enviada que o leitor não abre dá aviso.

   - [x] **4.11h Modelos que cabem no Balcão, etapa 1** (Balcão v0.0.37, Personalização v0.0.11; pedido pelo Yuri em 29/12/2026: "a maior parte dos arquivos dele poderiam ir pro balcão"). O Balcão desenha a peça de novo (parecida, não idêntica), porque os arquivos não podem ir para o repositório. *Feito em 29/12/2026*, com as medidas tiradas dos arquivos que ele mandou:
     - **Inicial, "Nome vazado":** letra de 48 mm em Titan One com 2,4 mm de espessura, nome de até 6 mm em Keania One; pontes de 1,2 mm nos miolos (`js/base/pontes.js`).
     - **Nome no lápis, "Furo do lápis":** anel na ponta (como era), por baixo (furo 8,4 mm, 15 mm de fundura, borda 4 mm, com a caixinha da boca) ou de ponta a ponta (furo 8 mm, borda 2,5 mm). A espessura da base é o furo mais as duas paredes. Teste de furo deitado, com três medidas.
     - **Alfabeto avulso, "O lápis atravessa as letras":** letra de 13 mm com 12 mm de espessura e furo de 7,9 mm na mesma altura em todas. Letra baixa demais (a, g) sai sem furo, com aviso.
     - **Letra grande com nome por cima:** já existia (Inicial, "Nome atravessado").
     - O furo deitado virou parte comum (`js/base/furo-deitado.js`), usado pelos dois apps.
     - Na Personalização, os cinco modelos ficam recolhidos em "Já está no Balcão" (`NO_BALCAO`, em `projetos.js`), com o atalho; nada foi apagado. Modelo novo que mudar entra nessa tabela.
   - [x] **4.11h, etapa 2** (Balcão v0.0.38, Personalização v0.0.12; pedida pelo Yuri em 29/12/2026, com "quero opções com outras formas, além do coração"). *Feito em 29/12/2026:*
     - **Modelos prontos** no Chaveiro (`js/balcao/modelos.js`): coração na moldura, etiqueta com joaninha, placa com flores e placa de ondinhas. Cada um é uma receita do próprio chaveiro, com as medidas do arquivo; o nome fica e tudo pode ser mudado depois. As cores são os slots do AMS.
     - **Outras formas:** o coração da moldura vira qualquer uma das 14 formas (entraram joaninha, raio, casa e árvore), também depois do nome, dos dois lados ou no pingo do i.
     - **O que é novo em qualquer chaveiro** (`js/balcao/moldura.js`): borda colorida na beirada, como linha por dentro ou como moldura com janela; furo dentro da peça ou nos quatro cantos; enfeite dos dois lados; formatos Redondinho, Com orelha e Ondinhas; fonte Londrina Solid.
     - Os chaveiros já guardados saem iguais (60 combinações comparadas com a versão de antes).
     - **Conserto na base** (`js/base/extrudar.js`): numa aresta comprida, um ponto quase alinhado contava como alinhado, e o sólido saía com fresta. A conta agora é exata.
     - Na Personalização, os quatro modelos foram para "Já está no Balcão", e o atalho abre direto no modelo (`balcao.html#chaveiro:moldura`).
   - [x] **4.11h, etapa 3** (Balcão v0.0.45, Personalização v0.0.13; pedida pelo Yuri em 29/12/2026: "ficaram duas peças nos chaveiros que devem estar no balcão" e "faltou aquele que encaixa em lápis"). *Feito em 29/12/2026*, com as medidas dos arquivos; na Personalização fica só o Estojo:
     - **Redondo vazado** (`planos/redondo.js`): disco de 54 mm com 3,6 mm, letras de até 10,3 mm em Saira Stencil One (OFL), desenho e nome atravessando, uma cor só. Os 12 desenhos do arquivo e os outros do Balcão (entraram gota, seta e losango, que também servem de enfeite e pingente). Nome composto vai em duas linhas quando fica maior assim. O que segura os miolos é comum com o "Nome vazado" (`planos/vazado.js`).
     - **Chaveiro escolar** (`planos/escolar.js`, `desenhos-escolares.js`): caderno com argola, nome, régua do tamanho do nome, enfeite que desvia do acento e porta-lápis, em quatro cores livres. O caderno e o porta-lápis são desenhos novos, parecidos com os do arquivo. A régua e o encaixe são os mesmos da Personalização (`js/base/regua-do-nome.js`).
     - **Ponteira de lápis à vista:** já existia, mas escondida numa opção, e o atalho da Personalização abria no anel. O produto agora se chama "Ponteira e nome no lápis" e começa com três botões: Ponteira em pé, Ponteira deitada e Anel. Os atalhos abrem direto na peça certa (`balcao.html#lapis:ponteira`, `#inicial:vazado`, `#alfabeto:lapis`): o que vem depois dos dois-pontos é uma das `acoes` do produto.
   - [x] **4.11i Três ponteiras** (Balcão v0.0.46; pedida pelo Yuri em 30/12/2026, com três arquivos: "meus arquivos para adicionar no balcao"). *Feito em 30/12/2026*, desenhado de novo com as medidas dos arquivos:
     - **Modelos** (`MODELOS`, em `planos/lapis.js`), todos de ponta a ponta: **Escolar** (furo 7,8, base 12, letras 1,4 mm, Comic Neue), **Caneta com tulipa** (furo 8,3, base 12, letras 1 mm, Pacifico) e **Conto de fadas** (furo 7,7, base 10,2, letras 2,4 mm, Princess Sofia engrossada em 0,4). O arquivo do Conto de fadas tinha parede de 1 mm em volta do furo; aqui ficou 1,25, pela regra de 1,2 mm.
     - **Lápis ou caneta** (`objeto`) troca a medida do furo. Só a da caneta deitada (8,3) e as dos modelos vêm de arquivo; 8,1 no anel e 8,7 por baixo são contas, falta provar.
     - **Altura do furo** (`lugar`): entre o meio das letras pequenas e o meio das maiúsculas, onde a parede menos aparece. Receita sem esse campo é de antes e fica no meio: 50 peças comparadas com a versão anterior, iguais.
     - **Tulipa** em `js/base/desenhos.js` (`traco: true` nos enfeites: numa cor só, sai no traço). Fonte de traço fino leva `fina: true` no catálogo e não entra no "Variar tudo".
     - **Licenças escritas nos arquivos:** BY-NC no Escolar, BY na tulipa e a padrão do MakerWorld no Conto de fadas. Por isso nada foi copiado, e a letra Waltograph não entrou.

*Próximas fases sugeridas (sem aprovação), da 4.11i:* imprimir uma de cada e um teste de furo da caneta; os três modelos como opção do nome no lápis no kit; tulipa no traço também no chaveiro de duas cores.

*Próximas fases sugeridas (sem aprovação):* imprimir uma ponteira, umas letras para o lápis e um nome vazado do Balcão; imprimir um chaveiro com moldura e uma placa; imprimir um redondo e um escolar, e conferir se os risquinhos da régua (0,24 mm) aparecem; a ponteira como opção do nome no lápis no kit; conferir os 4 modelos novos no Bambu Studio e numa impressão; 4.11g; no estojo, escolher o puxador (coração, estrela, foguete, bola ou flor) e levar no 3MF só as placas dele; um arquivo com vários desenhos enviado pelo próprio app já virar um projeto com os desenhos dentro; busca por nome quando passar de uns 30 projetos.

### Bloco 4.12 — Chaveiros variados, Kit por criança e Bandeja (Balcão; pedido pelo Yuri em 29/12/2026)

> **Regra (pedido do Yuri):** ao acabar cada trabalho, registrar aqui o que foi feito e quais as próximas fases sugeridas. Sempre.

O pedido: gerar vários nomes com fonte, estilo, contorno e base diferentes; avisar, de um jeito didático e com botão para resolver, quando a placa vai demorar ou gastar demais; pôr modelos diferentes na mesma bandeja; e o **Kit por criança com destaque**, com os itens à escolha e pacotes guardados. *Tudo feito em 29/12/2026, num PR só:*

- [x] **4.12a Cada nome do seu jeito** (v0.0.39, `visual-dos-nomes.js` e `visuais-tela.js`): fonte, contorno, base, argola, cores, espessura e quantidade de cada nome, com miniatura. "Ana x3" na lista.
- [x] **Avisos que explicam e resolvem** (v0.0.39, `avisos-placa.js`): na ordem o que vai acontecer, por quê e como resolver, com números da placa e botões. Vermelho pede confirmação ao exportar. Um aviso por vez, o mais caro primeiro. Os números são estimativa ("cerca de"); o exato é o do Bambu Studio.
- [x] **4.12b Variar tudo e copiar visual** (v0.0.39, `variar.js`): sorteio por estilo, com regras para a placa continuar boa de imprimir; cadeado e "copiar para outros".
- [x] **4.12c Bandeja do pedido** (v0.0.41, `bandeja*.js`, `mapa.js`): peças de todos os produtos e arquivos do Yuri num 3MF só, várias bandejas, limite de 4 cores com botão para separar, completar o espaço que sobra, mapa em imagem e pedidos guardados. Os ajustes de impressão de uma peça valem só para ela.
- [x] **4.12d Um nome, várias versões** (v0.0.43, `versoes.js`): imagem numerada para o WhatsApp; as versões mandadas ficam guardadas.
- [x] **4.12e Lista sem erro** (v0.0.43, `conferir-nomes.js` e `ferramentas-do-lote.js`): repetidos, acentos e minúsculas; prova, refazer só alguns e mapa, em todos os produtos com lista.
- [x] **4.12f Kit por criança** (v0.0.40, `planos/kit.js`): primeiro botão do Balcão e do cartão da tela inicial. Chaveiro, tag e nome no lápis combinando, telefone no verso, kit da turma toda. Entraram também o **gravado no verso**, os **jeitos do nome** e o **comprimento máximo** do chaveiro.
- [x] **4.12g Pacotes do kit** (v0.0.42; pedido do Yuri: "escolher o que vai no kit… e salvar"): nove tipos de item e as peças guardadas, quantidade de cada, quatro pacotes prontos, pacotes com nome e um pacote para cada criança na lista.
- [x] **4.12h Par, coleções e lembrancinha** (v0.0.44, `planos/par.js`, `colecoes.js`): dois chaveiros que se completam, 28 receitas por tema e a lembrancinha com a festa no verso.

Limites conhecidos: os gramas e o tempo dos avisos ainda não foram comparados com o Bambu Studio neste bloco; nada foi impresso; a folga do par (0,15 mm por lado) é a proposta, ainda sem teste.

*Próximas fases sugeridas (sem aprovação):* imprimir as amostras da linha 5e e acertar as contas dos avisos; preço e orçamento do pedido pela bandeja (gramas, tempo e margem); QR do WhatsApp ou Pix gravado no chaveiro; cartela com furo para vender pendurado; par de três (mãe e dois filhos); coleções criadas pelo próprio Yuri; o kit também na Personalização, com um arquivo dele como item.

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
   - [ ] **4.5c Aro, coração e 3MF** (a próxima versão do Balcão quando for feita). Copa solta ou com **aro redondo**, **coração vazado no tronco**, passarinhos opcionais, **nome na base**; base com **encaixe justo** pela folga do perfil; prévia 3D; 3MF com árvore e base para a A1 (PLA, sem suporte, preenchimento em grade).
   - *4.5d Pedidos guardados (cliente, palavras, layout): fica para quando o Google Drive entrar (decidido com o Yuri em 17/12/2026).*

Pronto quando: uma árvore com os nomes de uma família sai numa peça só, com nenhum nome pequeno demais, e imprime deitada na A1 sem suporte, encaixando justa na base.

### Bloco M1 — Relevo (Mapas; adiantado a pedido do Yuri em 19/12/2026)

Primeiro bloco do app **Mapas** (item "relevo" da fase 6, adiantado). Três etapas, cada uma com versão, testes e commit; um PR só. Serviços de fora, grátis e sem chave, com crédito na tela: ladrilhos e busca do OpenStreetMap (Nominatim) e alturas do AWS Terrain Tiles. Escolher um lugar novo precisa de internet; o relevo já gerado abre sem.

- [x] **M1a Escolher o lugar** (Mapas v0.0.1). *Feito em 19/12/2026:* `mapas.html` com o cartão ativo na tela inicial e o atalho no ícone instalado. Mapa Leaflet 1.9.4 (BSD-2) com os ladrilhos do OpenStreetMap e **moldura parada no meio** (quadrado, retângulo com a proporção da peça, círculo): o Yuri arrasta e dá zoom no mapa por baixo dela. **Mudança do combinado:** em vez de um retângulo com alças para puxar, a moldura fica fixa e o mapa corre (no celular é bem mais fácil do que pegar alças pequenas com o dedo). Zoom contínuo (pinça e rodinha deixam a área do tamanho exato), **busca pelo nome** (Nominatim, só ao apertar Buscar; vários resultados viram lista, o escolhido é enquadrado inteiro), largura da área em km (digitar dá o zoom), tamanho da peça em mm (até 252), área, peça e escala no rótulo. A área é guardada como **centro + largura no chão** (não como zoom), igual no PC e no celular; volta ao reabrir. Código em `js/mapas/` (`geo.js` contas do Mercator, `mapa.js` mapa e moldura, `busca.js`, `padroes.js`, `app.js`).
- [x] **M1b Gerar o relevo** (Mapas v0.0.2). *Feito em 19/12/2026:* `terreno.js` escolhe o zoom dos ladrilhos (até z14 e 64 ladrilhos, uns 700 pontos de lado), baixa os ladrilhos terrarium da AWS (6 de cada vez, 3 tentativas) e monta a grade de alturas. `relevo.js` monta a peça **fechada** sem biblioteca: grade no passo escolhido, contorno da peça pela distância com sinal e **marching squares** nas células da borda (os pontos de corte são divididos entre as células vizinhas, então nada fica aberto), paredes até z = 0 e fundo (leque do centro nas formas convexas; cópia plana do topo nas outras, como o contorno de município com buracos). Altura = base + (altura − referência) × escala × exagero; abaixo do nível da água fica plano. Prévia com o `Visualizador` da base (three.js só carrega ao gerar): passo = maior lado ÷ 220 (÷ 150 no modo leve), nunca menos que 0,5 mm; a exportação usa 0,5 mm (peça de 252 mm: 514 mil triângulos em ~0,1 s, por isso ainda sem worker). As alturas da última área ficam em 'preferencias' (reabre sem internet); área mudada mostra aviso na vista 3D. **Pendências:** os slots de cor e o CSS do formulário estão copiados do Balcão (passar para a base depois); se um dia o relevo ficar lento no PC de 4 GB, levar `gerarRelevo` para um worker.
- [x] **M1c Exportar e contorno de município** (Mapas v0.0.3). *Feito em 19/12/2026:* "Exportar 3MF" refaz a peça com passo de 0,5 mm e grava com `gravar3mf` e a configuração da A1 (`assets/presets/projeto-a1.json`), sem posição: o gravador põe na placa. "Abrir na Oficina" pela caixa de entrada (`origem: 'mapas'`). Cor = slot do AMS. Formato **Contorno**: a busca pede o contorno (`polygon_geojson`, simplificado em ~30 m); `geo.js` projeta em mm (`contornoEmMm`, norte para cima, buracos e ilhas); a área é a caixa do contorno (`normalizar` põe centro e largura), o mapa fica travado com o município desenhado; o tamanho é o do maior lado. Guardados em 'projetos' com o prefixo `__mapas:` (receita) e `__mapas-dados:` (alturas, lidas só ao abrir). Mudar formato ou lugar com a vista 3D aberta volta para o mapa (o mapa escondido não tem tamanho).

Pronto quando: a Serra de Maranguape sai do mapa para um 3MF que abre no Bambu Studio sem aviso, fechada e na placa, no PC de 4 GB e no S23 Ultra.

### Bloco M2 — Cores, água e ruas (Mapas; pedido pelo Yuri em 19/12/2026)

O mapa colorido gasta trocas de filamento: o AMS troca em toda camada que tem mais de uma cor. O que é plano (mar, açude, cor por altura) quase não gasta; o que sobe e desce o morro (ruas, rios) gasta em quase todas as camadas. Por isso cada camada do mapa pode ficar **colorida**, **marcada no relevo** (alto-relevo ou sulco na cor do terreno, sem troca) ou **desligada**, com três atalhos: **Uma cor** (nenhuma troca), **Econômico** (padrão: mar, açudes e altura em cor; ruas e rios no relevo) e **Detalhado** (tudo colorido). O app mostra a **estimativa de trocas, tempo e purga** (conta por alto; o número certo é o do Bambu Studio depois de fatiar). Cada cor sai como **parte separada no 3MF**, com o filamento dela. Superfície **lisa** (padrão, natural) ou **em degraus** (curvas de nível; cada degrau de uma cor só), para o Yuri comparar na impressão. Três etapas, cada uma com versão, testes e commit; um PR só.

- [x] **M2a Cores por altura, mar e degraus** (Mapas v0.0.4). **Filamentos do AMS** editáveis (nome e cor dos slots 2 e 3; o 1 é preto e o 4 é branco), guardados na base e usados também pelo Balcão. **Terreno por altura:** 1 a 4 faixas, cada uma com o filamento dela e a altura (m) em que começa, com "dividir por igual"; o relevo continua liso, só a cor muda numa altura (corte horizontal). **Mar e lagos** (o que fica abaixo do nível da água) com cor própria, numa capa de 0,6 mm (ajustável). **Superfície em degraus:** número de degraus (padrão 12), altura de cada degrau em múltiplos da camada de 0,16 mm, detalhes menores que o bico somem e cada degrau fica dentro do de baixo (nada no ar, sem suporte). Estimativa de trocas, tempo e purga; prévia colorida; a montagem vai para um Web Worker (o manifold-3d corta as partes). O 3MF dos Mapas sai com "purgar no enchimento" ligado. Pronto quando: a serra com mar sai em 3 faixas e mar azul (lisa e em degraus), cada parte fechada e com o filamento certo no Bambu Studio. — ✅ *Feita em 19/12/2026:* `js/mapas/cores.js` monta as cores com o manifold-3d: **liso** = o sólido de `relevo.js` menos a capa do mar (prisma sobre a área abaixo do nível da água, achada pela fatia na altura da base; só "abrir" no contorno, para o mar nunca pegar morro) e cortado por planos horizontais nas alturas das faixas (`splitByPlane`); **degraus** = fatias do relevo na metade de cada degrau, limpas (abrir e fechar de 0,4 mm, pedaços < 0,8 mm² somem), cada uma dentro da de baixo, extrudadas e unidas por faixa (a faixa do degrau é a da altitude do topo dele). Mesmo filamento = uma parte só. Estimativa camada a camada (0,2 mm + 0,16 mm), começando pelo filamento carregado; constantes em `padroes.js` (`TROCA`) para ajustar depois da primeira impressão. `js/mapas/trabalhador.js` (worker aberto enquanto o app está aberto; as alturas vão uma vez por área; uma prévia de cada vez); `js/base/filamentos-ams.js` (lista viva, guardada em 'preferencias'; o Balcão usa a mesma). Peça de 252 mm em 3 faixas e mar na malha completa: ~540 mil triângulos em ~5 s no PC dos testes; degraus: ~25 mil triângulos. **Mudança:** "purgar no enchimento" ligado só no 3MF dos Mapas (`flush_into_infill`). **Falta o Yuri conferir** no PC de 4 GB e no S23 Ultra e imprimir uma peça lisa e uma em degraus para comparar.
- [x] **M2b Água e áreas verdes do OpenStreetMap** (v0.0.5). Açudes, lagoas, rios e áreas verdes (parques, mata) baixados do OpenStreetMap (Overpass, grátis e sem chave, com crédito) e guardados com a área (abre sem internet). Os atalhos de modo (Uma cor, Econômico, Detalhado) e o "colorida / marcada no relevo / desligada" de cada camada. Colorida = incrustação (capa de 0,6 mm cortada do corpo; nos degraus, só no topo de cada degrau); marcada = rio em sulco e açude rebaixado. Filtro do bico: some o que fica mais fino que 0,8 mm. Opção de gravar "© OpenStreetMap" no fundo. Pronto quando: um açude e um rio do interior aparecem na peça nos três modos. — ✅ **Feita na Mapas v0.0.5** (19/12/2026). Uma consulta ao Overpass por área ao "Gerar relevo" (servidor reserva se o primeiro falhar), guardada com as alturas; "Baixar de novo do OpenStreetMap". Modos Uma cor / Econômico (padrão) / Detalhado e "personalizado" quando o Yuri mexe à mão; cada camada (rios, açudes e lagoas, parques e matas) colorida, no relevo (sulco/rebaixo de 0,6 mm) ou desligada, com o filamento dela. Rios com largura fixa (rio 1,2 mm; riacho e canal 0,8 mm, só com a área de perto, até 25 m por mm); a camada de cima ganha onde se cruzam; filtro do bico de 0,8 mm. A capa colorida segue o terreno (a coluna da região menos ela mesma descida); o mar continua plano. "© OpenStreetMap" espelhado, 0,36 mm de fundo, no meio do fundo da peça (diminui ou avisa se não couber). Testes passando (consulta, leitura com multipolígono, modos, partes fechadas, volume do sulco, crédito; 252 mm com água e rio em ~7 s; navegador com Overpass de mentira). **Falta o Yuri conferir** com um açude e um rio de verdade do interior (ex.: Maranguape) nos três modos, no PC de 4 GB e no S23 Ultra.
- [x] **M2c Ruas e estradas** (v0.0.6). Quantas ruas (principais, médias ou todas; o automático escolhe pelo tamanho da área), largura fixa na peça (principal 1,6 mm, média 1,2 mm, comum 0,8 mm; nunca menos de 0,8 mm), ferrovia e trilhas como opção, colorida (rente ou em alto-relevo de 0,4 mm) ou marcada no relevo. As ruas escolhidas aparecem desenhadas sobre o mapa antes de gerar. Pronto quando: Maranguape com as estradas principais sai legível no modo econômico. — ✅ **Feita na Mapas v0.0.6** (19/12/2026). As ruas vêm na mesma consulta do Overpass da água e do verde, até o nível que vale para a largura da área (todas e trilhas até 8 km, médias até 60 km, só as principais além disso; túneis ficam de fora). "Quantas ruas": Auto (mais de 50 m de chão por mm de peça = só as principais; mais de 15 m = médias; senão todas), Principais, Médias ou Todas (nunca mais do que foi baixado, com aviso). Larguras fixas 1,6 / 1,2 / 0,8 mm; ferrovia e trilhas 0,8 mm, opcionais. Colorida rente (capa) ou em alto-relevo; no relevo = alto-relevo de **0,48 mm** (3 camadas de 0,16 mm, em vez dos 0,4 mm do plano, para sair em camadas inteiras) unido ao corpo. Prioridade: ruas > ferrovia > trilhas > rios > açudes > verde > mar. As linhas que entraram na peça aparecem sobre o mapa (Leaflet, na largura da peça e na cor do filamento; cinza no relevo). Testes passando (Maranguape a 80 m por mm no econômico: só as principais, em alto-relevo, peça fechada; navegador com Overpass de mentira). **Falta o Yuri conferir** com as estradas de verdade de Maranguape, no PC de 4 GB e no S23 Ultra, e imprimir para ver se as ruas de 1,6 mm ficam legíveis.

- [x] **Ajuste: cores do mapa** (Mapas v0.0.7, pedido do Yuri em 19/12/2026: "fixar os filamentos preto e branco deixa o mapa feio; veja as principais cores da imagem e aplique, só no mapa"). Ao gerar, a imagem do mapa dentro da moldura (`imagemDaMoldura` em `mapa.js`) dá as cores principais (`paleta.js`: histograma, k-médias com as cores e os cinzas separados; cinza, branco e preto não contam) e cada papel pega a sua pelo tom: água (azul), verde, ruas (tons quentes), terreno (a que mais sobra). Papel sem cor no mapa fica com uma cor de partida, nunca preto ou branco. Os quatro slots editáveis (`js/mapas/filamentos.js`, chave `filamentos-mapas`; mudar à mão desliga o automático, "Pegar as cores do mapa" religa). A regra do preto (1) e branco (4) continua no Balcão. Receitas guardadas antes trocam o 1 pelo 4 (`migrarPaleta`). **Falta o Yuri conferir** com o mapa de verdade (OpenStreetMap), no PC de 4 GB e no S23 Ultra.

### Bloco M3 — Prédios (Mapas; depois do M2)

- **Modo cidade:** área pequena (1 a 3 km de lado). Prédios do OpenStreetMap com a altura do mapa ou estimada pelos andares (ou pelo tipo), exagero da altura separado do relevo, apoiados no terreno; igrejas, praças e marcos com prioridade; o que for menor que o bico sai. Prédios com cor própria (numa cidade plana quase não gasta troca) ou na cor do terreno. Se a cidade tiver poucos prédios no OpenStreetMap (comum no interior), o app avisa; outra base aberta fica para depois. Pronto quando: um pedaço do centro de Fortaleza sai com os prédios em pé, legíveis, num 3MF que imprime sem suporte.

### Bloco E1 — Economizar (app novo; pedido pelo Yuri em 28/12/2026)

O pedido: analisar o arquivo, dizer como poupar filamento e tempo sem esquecer qualidade e resistência, **nunca sugerir preenchimento iluminação**, avisar antes o que muda, por quê e o que pode acontecer, e devolver o arquivo corrigido. Num app separado.

- [x] **E1a Análise** (Economizar v0.0.1, Oficina v0.1.96). *Feito em 28/12/2026:* página própria e cartão na tela inicial. Abre 3MF, STL, OBJ, GLB e PLY; pergunta o uso (enfeite, uso normal, aguenta força) e mostra o gasto de hoje, o de depois e um cartão por mudança: ganho, por que é melhor, o que pode acontecer, qualidade e resistência. Olha camada, paredes, preenchimento, topo e fundo, suporte, torre e purga; virar a peça e imprimir várias entram como dica. A purga e o apoio da peça passaram da Oficina para a base.
- [x] **E1b Arquivo corrigido** (Economizar v0.0.2). *Feito em 28/12/2026:* marcar e desmarcar refaz o total; baixa um 3MF novo só com os ajustes trocados (peças, cores, pintura e placas iguais), com resumo para copiar e "Abrir na Oficina".
- [ ] **E1c Comparar com o fatiado** (não começar sem o Yuri pedir): ler o 3MF já fatiado, mostrar os gramas e o tempo de verdade e acertar a estimativa com eles.

**Regras fixas:** nunca iluminação (se o arquivo chega com ela, vira grade, sem poder desmarcar, também nas peças, nas partes, nas faixas de altura e nos perfis guardados); nunca menos de 2 paredes; nunca menos de 10% de preenchimento; o suporte só sai se nenhuma peça tem parte pendurada, e o pintado à mão fica; quem aguenta força pode gastar mais; se nada vale a pena, o app diz isso. Ajuste próprio de uma peça não é mudado (o app avisa).

**Como a conta foi conferida:** os gramas ficam a até 10% das placas da abelha fatiadas sem suporte, e a uns 4% no arco inteiro. O tempo foi acertado só pela abelha e fica a até 20%. **Não entram na conta** o filamento e o tempo do suporte. Nenhum arquivo colorido foi comparado com o fatiador: é o que mais falta conferir.

**Próximas fases sugeridas (sugestão, não decisão):** 1) o Yuri comparar um arquivo antes e depois no Bambu Studio; 2) E1c; 3) estimar o suporte; 4) girar a peça direto no Economizar, em vez de só dar a dica; 5) mandar um 3MF da Oficina e do Balcão para o Economizar por um botão.

### Fase 5 — Textura em relevo (Oficina v0.1.99)

✅ **Feita em 02/01/2027**, inteira, pedida pelo Yuri com a base e o low poly. Falta imprimir.

- **Como ficou:** Cor › Textura. Nove desenhos (madeira, pedra, couro, tecido, grip, hexágono, escamas, L.Y.K.E e foto própria), até 3 juntos, com quatro jeitos de juntar. Vai na peça toda, numa parte, numa cor, pelo lado (paredes, em cima, embaixo) ou no que estiver marcado com a varinha ou o pincel de selecionar. Seis jeitos de pôr: em toda a peça (triplanar), caixa, em volta, bola, de um lado e adesivo, que fica onde a pessoa toca. Em volta do adesivo, a textura que já estava continua.
- **Leve na tela:** a operação só marca os triângulos (1 byte em cada) e guarda a receita em `malha.texturas`. O que se vê é a placa de vídeo inclinando a luz (`js/base/ui/relevo-na-tela.js`), sem nenhum triângulo a mais. O relevo de verdade nasce em `malhaComRelevo` (`ops/textura.js` e `nucleo/relevo.js`), só na hora do arquivo, uma parte por vez.
- **Cuidados automáticos:** a face da mesa, as faces novas de corte, furo e encaixe, e as faces escondidas entre partes ficam lisas. Sobra sempre 1,2 mm de parede e 0,3 mm de vão. No modo sem suporte (já ligado), o relevo sobe em rampa de 45° no máximo. O painel avisa quando o risco fica mais fino que o bico e diz o tamanho que serve. A pintura do Bambu continua.
- **Depois das outras operações** (`nucleo/levar-textura.js`): cortar, furar ou incrustar não apaga a textura, e o desenho continua de uma parte para a outra. Girar e mudar o tamanho da peça leva o desenho junto, sem esticar.
- **Placa de amostras:** 16 plaquinhas de 45 mm, os 8 desenhos em 2 tamanhos, numeradas, já com o relevo. A lista dos números está no painel. Medidas em `padroes-amostras.js` e `TEXTURA` (`padroes.js`).
- **Medido no smile (1,9 milhão de triângulos), no servidor de testes:** mudar o desenho leva de 30 a 150 ms; aplicar só no azul, 3 s; fazer o relevo no arquivo, 7 s (madeira na peça toda, 16 s). No PC de 4 GB ainda não foi medido.
- *Limites:* na divisa com a parte lisa ou com outra cor, o relevo desce até zero, então fica um sulco fino. Para dentro em parede com textura dos dois lados, cada lado usa metade do que sobra. Peça grande com desenho miúdo sai com o detalhe mais simples, e o app avisa (limite de 1,2 milhão de triângulos a mais). Low poly feito depois apaga a textura. Dobrar ou torcer peça de paredes lisas precisa vir antes da textura. A foto fica guardada no projeto.
- *Próximas fases sugeridas:* (1) imprimir a placa e acertar os tamanhos de começar; (2) textura nos produtos do Balcão; (3) mais desenhos, se a feira pedir (tijolo, trama de cesto, ondas).

### Fases 5 a 8

| Fase | Versão | Etapas em ordem | Pronto quando |
| --- | --- | --- | --- |
| 5. Textura | v0.5 | Procedurais e projeções → máscaras → camadas → limite por espessura e modo sem suporte → placa de amostras | A placa de amostras imprime sem furar paredes (o código está pronto, falta imprimir) |
| 6. Geradores e Mapas | v0.6 (Balcão e Mapas com versão própria) | Caixas e tampas → organizadores de gaveta → divisórias e etiquetas → expositores → vaso low poly → caixa de coração, casa térrea e sobrado → Mapas: relevo, quebra-cabeça, cor por altitude, bandeja com nome, primeiro lar, rota do Strava | Uma caixa com tampa encaixa na primeira impressão e o quebra-cabeça da Serra de Maranguape monta sem forçar |
| 7. Personagens | v0.7 | Segmentação com pinos (adiantada no bloco 7.1, "Dividir boneco") → pino de pescoço padrão e troca de partes → proporções e pose → articulações → faca curva e oco | Duas cabeças diferentes encaixam no mesmo corpo |
| 8. Produção | v1.0 | Arranjo nas placas → custo pelo 3MF fatiado → guia de montagem → render realista e mockups → giro 360° e card de catálogo | Um pedido de 20 unidades sai com placas, custo e fotos |

O modo turbo no Colab, se for decidido, entra junto com a fase 5.

## Riscos e testes

O maior risco é decodificar a pintura do Bambu; por isso ele é testado na fase 1, antes de qualquer outra função de cor.

| Risco | Por que importa | Como lidar |
| --- | --- | --- |
| Formato da pintura do Bambu | Gravada como árvore de subdivisão por triângulo; ler só a cor principal perde contornos | Decodificar e gravar de volta na fase 1, testando ida e volta no Bambu Studio |
| Achar as partes do boneco errado (pose aberta, braço colado, acessórios) | O corte cai no lugar errado ou não solta a parte | Prévia com nomes antes de cortar, ajuste à mão em cada corte, "Marcar à mão" pelo Separar isto, aviso quando um corte reto não solta |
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
