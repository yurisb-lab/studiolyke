# Fatiador L.Y.K.E 3D

App web do Yuri (L.Y.K.E 3D, Pacatuba-CE) para dividir, conectar, pintar, texturizar e fotografar peças 3D e exportar 3MF pronto para o Bambu Studio. Impressora: Bambu Lab A1 com AMS (4 cores), filamento PLA da **Multifila** (às vezes **Voolt3D**), bico 0,4 mm, mesa 256 × 256 mm.

**O plano completo está em `docs/PLANO.md`. Ele é a fonte da verdade: leia antes de cada etapa.**

## Como falar com o Yuri

- Sempre em português do Brasil, em linguagem simples.
- Ele **não usa terminal**. Nunca peça para ele rodar comandos. Tudo o que ele fizer é pelo navegador: GitHub (revisar, criar PR, clicar em Merge), GitHub Pages e o próprio app.
- No fim de cada etapa, diga em poucas linhas o que mudou e **como ele testa no PC dele** (o que abrir, o que clicar, o que deve acontecer).

## Regras de código

- **JS puro** (ES modules), HTML e CSS. Sem frameworks (nada de React, Vue etc.) e sem etapa de build. O app roda abrindo o GitHub Pages.
- Bibliotecas pelo CDN (jsDelivr ou esm.sh) com **versão fixa**, via `importmap` na página de cada app (ex.: `oficina.html`).
- **Licenças:** só MIT, Apache 2.0, BSD, ISC, Boost, OFL (fontes). **Nada de GPL ou AGPL**, nem copiar código delas (BumpMesh/stlTexturizer, three-slicer etc. servem só de inspiração). Registrar cada biblioteca e licença em `LICENSES.md`.
- Bibliotecas previstas: three.js, three-mesh-bvh, manifold-3d (WASM), Clipper2, polylabel, JSZip, opentype.js, three-gpu-pathtracer.
- Comentários e nomes de interface em português.
- Unidades sempre em mm.

## Modo leve (PC de 4 GB de RAM) — regra de projeto

- Malha simplificada na tela; malha completa só no processamento e na exportação.
- Uma única cópia da malha em memória, em typed arrays, passada ao Web Worker sem duplicar (transferable).
- O histórico guarda **receitas** (parâmetros das operações), não cópias do modelo. Pontos de restauração vão para o IndexedDB.
- Processar e exportar uma parte por vez depois de dividir.
- Textura: só visual na prévia (shader); relevo real gerado na exportação.
- Pintura em arrays compactos por triângulo.
- Sem sombras/oclusão quando o modo leve estiver ligado; medidor de memória visível.

## Responsivo (desde a fase 1)

- Funciona no computador, tablet e celular. Na Oficina (bloco 1.15): abas e fita de ferramentas em cima, painel com abas à direita (em "Ajustes", só as opções da ferramenta em uso). Tablet: o painel abre por cima da peça. Celular: peça em tela cheia, abas e ferramentas embaixo, opções em folha deslizante, alvos de toque de pelo menos 44 px.
- **Ferramenta nova na Oficina** entra na tabela `js/oficina/ferramentas.js` (nome, ícone, dica, atalho), e as opções dela no painel levam `data-f="id"`.
- Gestos: um dedo gira, pinça dá zoom, dois dedos arrastam; toque rápido = varinha; segurar = menu; pincel com dedo ou caneta (Pointer Events).
- O modo leve e os avisos dependem da **capacidade medida do aparelho** (memória, WebGL/placa de vídeo, teste rápido de desempenho), não do tipo de aparelho. O celular do Yuri, um **Galaxy S23 Ultra**, tem mais memória que o PC dele e deve rodar tudo, inclusive operações pesadas. Só aparelhos fracos recebem o aviso "melhor em outro aparelho".
- **Aparelhos de teste:** o PC de 4 GB de RAM e o S23 Ultra no Chrome para Android. Toda etapa deve funcionar nos dois.
- **S Pen:** usar a pressão da caneta (Pointer Events) no pincel e mostrar a prévia do pincel quando a caneta passa sobre a tela sem tocar.
- PWA instalável (manifest + service worker), funcionando offline com o que estiver salvo.

## Preparado para depois (NÃO implementar agora — só deixar a base pronta)

- **Acesso só do Yuri:** no futuro o app pode ir para o Cloudflare Pages (repositório privado) com Cloudflare Access na frente. Por isso: usar só caminhos relativos, nunca depender do endereço do GitHub Pages, e **nunca** criar "senha" em JavaScript no próprio app (não protege nada).
- **Arquivos no Google Drive:** no futuro, sincronizar projetos, 3MFs, modelos da casa, perfis de folga e preços numa pasta "Fatiador L.Y.K.E", com o escopo `drive.file`. Por isso: toda leitura e gravação passa por **uma única camada de armazenamento** (`js/base/armazenamento.js`) com implementação local (IndexedDB) agora; o adaptador do Drive entra depois sem mudar o resto. O ID de cliente do Google fica em `js/config.js`, vazio por enquanto. Nenhum segredo no código.
- Firebase Storage está descartado (exige plano Blaze).

## Nuvem dos "Meus arquivos" (bloco 4.10, em uso)

- Só a Personalização usa: login com o Google e Firestore do Firebase, projeto `fatiador-lyke`, plano grátis (Spark). O aparelho continua sendo a base (`armazenamento.js`); a nuvem só deixa os aparelhos iguais (`js/base/nuvem/`, `js/personalizacao/sincronizar.js`).
- A `apiKey` do `js/config.js` é pública por natureza. Quem fecha o acesso é a regra no servidor (`docs/firebase-regras.txt`). **Nunca** escrever os e-mails de verdade no repositório.
- Nomes de clientes não sobem para a nuvem.

## 3MF e Bambu Studio

- Exportar 3MF **multipartes** compatível com o Bambu Studio: objetos, partes, filamento por parte, placas.
- Preservar a pintura do Bambu (`paint_color`, árvore de subdivisão por triângulo): ler, decodificar e regravar sem perder detalhe.
- Separar por cor = **incrustação**: a região pintada vira uma camada de profundidade ajustável (padrão 1 a 1,2 mm) cortada pelo corpo original; o corpo ganha só um rebaixo. Nunca projetar a área através do modelo.
- Seleção e varinha sempre só em faces visíveis por padrão, crescendo por vizinhança na superfície.

## Folgas e conectores (valores testados)

- Folga de encaixe: 0,15 mm por lado como ponto de partida; cada marca tem o próprio **perfil de folga** (Multifila, Voolt3D), ajustado pela placa de teste (etapa 2.2).
- Parede mínima ao redor de furos e rasgos: 1,2 mm.
- Ao escalar, regerar conectores no tamanho final (não escalar a folga).
- Conector prioritário: biscoito em arco (solto, impresso deitado), com reservatório de cola de 0,3 a 0,5 mm e chanfro na entrada.

## Estrutura do repositório

```
index.html   tela inicial (escolher o app); oficina.html = a Oficina (o editor);
             balcao.html = o Balcão (chaveiros e pedidos rápidos, versão própria);
             personalizacao.html = a Personalização (trocar o nome nos "Meus arquivos", versão própria);
             economizar.html = o Economizar (gastar menos filamento e tempo, versão própria)
css/         base.css (comum a todos os apps) + um por app (inicio.css, oficina.css, balcao.css…); formulario.css = o formulário ao lado da prévia, comum ao Balcão e à Personalização
js/config.js configurações (ex.: ID de cliente do Google, vazio por enquanto)
js/inicio.js tela inicial
js/base/     comum a todos os apps: malha, projeto, histórico, armazenamento, caixa de
             entrada, pintura, capacidade, memória, registro de operações (operacoes.js),
             fontes, formas 2D (texto em contornos), extrusão e torno (peças redondas), traçado (desenho da pessoa),
             camadas (recipiente, bordas, parede inclinada), girar um perfil, vazados,
             mesa vazia, lote de nomes nas placas (lote.js), beirada macia, ligar pedaços soltos, pontes nos miolos vazados (pontes.js), furo deitado do lápis (furo-deitado.js), nomes das cores, contas dos campos, desenhos (coração, estrela…), purga e apoio da peça
js/base/formas3d/ formas da aba Criar: tabela de medidas, malha, encaixes (tampa, rosca), formas livres,
             receita na peça, refazer pelas medidas com nome e montar sem a mesa (modelos da casa)
js/base/nuvem/ login com o Google e banco (Firestore), para os "Meus arquivos"
js/base/io/  3MF, STL, OBJ, GLB, PLY, pintura do Bambu
js/base/mesa/ operações da mesa (mover, girar, tamanho, placas, organizar, filamento…)
js/base/ui/  visualizador, gestos, painéis, atalhos, painéis de peças e histórico
js/oficina/  a Oficina: app.js, ferramentas.js (a tabela das abas e ferramentas),
             operacoes.js (registra as dela), nucleo/ (seleção, corte, conserto…), ops/ (uma operação por arquivo), ui/, workers/
js/balcao/   o Balcão: app.js, chaveiro.js, acabamento.js (beirada macia, miolo aberto, brilho), moldura.js (moldura com janela, linha por dentro, furos dentro e nos cantos), modelos.js (os modelos prontos do chaveiro), padroes.js, planos/ (um arquivo por produto; casa.js = formas guardadas na Oficina; pecas-de-letra.js, letras-soltas.js, formas-de-base.js e varias-pecas.js = o que os produtos de letra usam em comum),
             cores-livres.js (as 4 cores do AMS livres, só nos produtos com coresLivres), cores-dos-nomes.js (cores de cada nome da lista)
js/personalizacao/ a Personalização: app.js, tela.js, reconhecer.js (acha o nome no arquivo), trocar.js, base-do-nome.js, furo.js (furo do lápis), lista.js, copia.js; o trabalho pesado no trabalhador.js.
             modos.js = os arquivos que não são só trocar o nome no lugar (dados.modo): letras-do-arquivo.js, letra-grande.js, esticar.js
             A tela inicial é a galeria.js: 1 arquivo = 1 projeto (projetos.js; vários desenhos ficam dentro dele), com fotos (foto.js), nunca várias malhas abertas
             "Meus arquivos" ficam no aparelho e vão de um para o outro pela nuvem (nuvem.js, sincronizar.js) ou pela cópia (ZIP), nunca pelo repositório, que é público
js/economizar/ o Economizar: medir.js, conta.js (gramas e tempo), sugestoes.js (as regras), aplicar.js (grava o 3MF).
             Nunca iluminação; nunca menos de 2 paredes
js/mapas/, js/estudio/  os outros apps, quando começarem
assets/      fontes livres, presets, logo
testes/      testes automáticos + testes/modelos/ (arquivos de referência)
docs/PLANO.md
```

**Fronteira:** a base nunca importa nada de um app; um app só importa da base e de si mesmo (o teste `testes/unidade/fronteira.test.mjs` confere). Operação nova de um app entra no `operacoes.js` do app (`registrar`).

## Fluxo de trabalho

1. Um bloco do plano por sessão (uma ou mais etapas pequenas que andam juntas; as pesadas, como corte e incrustação, sozinhas). Cada etapa mantém a própria versão, os próprios testes e o próprio commit; um PR só por bloco. Comece apresentando o plano do bloco e espere o OK antes de escrever código.
2. Escreva testes automáticos em `testes/` (pode usar Node e npm **só para testes**, como devDependencies) e rode antes de terminar: abrir e exportar 3MF, malha fechada depois de cada corte, cores preservadas.
3. Use os arquivos de `testes/modelos/` como referência (ex.: boneco smile pintado, arco rendilhado).
4. Ao terminar: atualize `docs/PLANO.md` (marque a etapa), `CHANGELOG.md` e o número de versão mostrado no app (v0.1, v0.2…).
5. Não avance para a etapa seguinte sem o Yuri pedir.
