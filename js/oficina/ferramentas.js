// As abas e as ferramentas da Oficina (bloco 1.15), numa tabela só. Dela saem as abas de
// cima, a fita de ícones, o que aparece no painel "Ajustes", as dicas, e a busca.
// Só dados: quem liga e desliga cada coisa é js/oficina/secoes/abas.js.
//
// Cada ferramenta:
//   id, nome, icone    como aparece na fita
//   dica, tecla        o que faz e o atalho do teclado
//   agora              a frase sobre a peça: o que fazer com a ferramenta ligada
//   secao              qual seção do painel Ajustes tem as opções dela
//   modo               o que fica ligado na peça ('' = nada: o toque continua sendo a varinha)
//   precisa            o que falta para usar: 'modelo', 'selecao', 'peca', 'duas', 'cor' ou ''
//   acao               true = faz na hora, sem abrir opções
//   busca              outras palavras para achar na busca

const f = (id, nome, icone, dica, extra = {}) => ({ id, nome, icone, dica, tecla: '', agora: '', secao: '', modo: '', precisa: 'modelo', acao: false, busca: '', ...extra });
const M = 'Clique numa peça e ';

export const ABAS = [
  {
    id: 'mesa', nome: 'Mesa', icone: 'mesa', dica: 'Mover, girar, dar tamanho e arrumar as peças na placa.',
    grupos: [[
      f('mover', 'Mover', 'mover', 'Arrasta a peça na mesa ou move por medida.', { tecla: 'M', agora: `${M}arraste para mover`, secao: 'pecas', modo: 'pecas', busca: 'posição centralizar baixar mesa esconder mostrar renomear nome' }),
      f('girar', 'Girar', 'girar', 'Gira a peça pelas argolas na tela ou pelo ângulo.', { tecla: 'R', agora: `${M}puxe uma argola para girar`, secao: 'pecas', modo: 'argolas', busca: 'rodar virar graus rotação' }),
      f('tamanho', 'Tamanho', 'tamanho', 'Muda o tamanho por porcentagem ou digitando a medida.', { agora: `${M}digite a medida que quer`, secao: 'pecas', modo: 'pecas', busca: 'escala aumentar diminuir medida mm altura largura gramas peso' }),
      f('espelhar', 'Espelhar', 'espelhar', 'Vira a peça como num espelho.', { agora: `${M}escolha a direção do espelho`, secao: 'pecas', modo: 'pecas', busca: 'espelho inverter lado' }),
    ], [
      f('deitar', 'Deitar face', 'deitar', 'Toque numa face e ela vai para a mesa.', { tecla: 'F', agora: 'Toque na face que vai encostar na mesa', secao: 'pecas', modo: 'deitar', busca: 'apoiar base virar baixo' }),
      f('pe', 'Pôr de pé', 'pe', 'Nivela pelas solas e corta o mínimo para o boneco ficar firme.', { agora: 'Confira a firmeza e aplique', secao: 'corte', modo: 'pe', busca: 'ficar em pé firme tombar sola equilíbrio' }),
      f('proporcoes', 'Proporções', 'proporcoes', 'Aumenta ou diminui a cabeça, os braços, as mãos, as pernas ou os pés do boneco, sem cortar.', { agora: 'Escolha a parte e o tamanho dela', secao: 'corte', busca: 'cabeção chibi boneco cabeça braço perna mão pé aumentar diminuir 200' }),
      f('pose', 'Pose', 'pose', 'Gira a cabeça, os braços e as pernas do boneco na junta, sem cortar, e mostra o que fica no ar.', { agora: 'Escolha a parte e gire', secao: 'corte', busca: 'girar braço levantar perna cabeça posição boneco suporte no ar articular' }),
      f('caber', 'Caber na mesa', 'caber', 'Diminui a peça até caber nos 256 mm da A1.', { agora: `${M}ajuste o tamanho dela`, secao: 'pecas', modo: 'pecas', busca: 'grande diminuir A1' }),
    ], [
      f('arrumar', 'Arrumar', 'placa', 'Espalha as peças na placa sem encostar uma na outra.', { agora: 'Escolha o que arrumar: esta placa ou todas', secao: 'pecas', modo: 'pecas', busca: 'organizar placas espalhar' }),
      f('juntar', 'Juntar', 'juntar', 'Junta as peças escolhidas num objeto só.', { agora: 'Escolha duas ou mais peças para juntar', secao: 'pecas', modo: 'pecas', busca: 'unir montar objeto' }),
      f('separar', 'Separar', 'separar', 'Separa as partes de um objeto em peças soltas.', { agora: `${M}separe as partes dela`, secao: 'pecas', modo: 'pecas', busca: 'dividir partes cascas' }),
      f('duplicar', 'Duplicar', 'copiar', 'Faz cópias da peça escolhida.', { tecla: 'Ctrl C, Ctrl V', agora: `${M}diga quantas cópias quer`, secao: 'pecas', modo: 'pecas', busca: 'copiar colar cópia' }),
      f('excluir', 'Excluir', 'lixo', 'Tira da mesa a peça escolhida. O Desfazer traz de volta.', { tecla: 'Delete', precisa: 'peca', acao: true, busca: 'apagar remover tirar' }),
    ], [
      f('medir', 'Medir', 'regua', 'Mostra a distância entre dois pontos da peça.', { agora: 'Toque em dois pontos da peça', secao: 'medir', modo: 'medir', busca: 'régua distância paquímetro' }),
    ]],
  },
  {
    id: 'criar', nome: 'Criar', icone: 'formas', dica: 'Montar uma peça do zero com formas prontas, ou somar e furar a peça que já está na mesa.',
    grupos: [[
      f('formas', 'Formas', 'formas', 'Caixa, cilindro, esfera, coração, engrenagem e outras formas, com a medida que você quiser.', { agora: 'Escolha uma forma no painel e ponha na mesa', secao: 'criar', modo: 'pecas', precisa: '', busca: 'criar do zero nova peça cubo caixa bola cilindro cone tubo anel estrela coração desenhar tinkercad geométrica novo' }),
      f('desenhar', 'Desenhar', 'desenhar', 'Desenha um contorno e dá altura a ele, gira meio perfil para fazer vaso ou copo, ou abre um SVG.', { agora: 'Escolha no painel o que desenhar', secao: 'criar', modo: 'pecas', precisa: '', busca: 'svg logo desenho esboço linha curva arco perfil torno girar vaso copo pião puxador extrudar altura polígono vetor' }),
      f('escrever', 'Escrever', 'escrever', 'Texto como peça, ou como furo: 36 letras, espaço e arco. Dá para mudar depois.', { agora: 'Escreva no painel e ponha na mesa', secao: 'criar', modo: 'pecas', precisa: '', busca: 'nome letra fonte palavra placa letreiro arco texto 3d' }),
      f('tampas', 'Tampas', 'tampas', 'Faz a tampa da sua caixa, pote com rosca, parafuso grande e dobradiça, já com a folga do filamento.', { agora: 'Escolha uma caixa oca, ou uma peça no painel', secao: 'criar', modo: 'pecas', precisa: '', busca: 'tampa rosca pote parafuso porca dobradiça trava encaixe deslizante correr clique fechar caixa' }),
      f('ferragem', 'Ferragem', 'ferragem', 'Furo para ímã, parafuso de metal, porca e prego de parede, na medida certa.', { agora: 'Escolha o furo e toque na face da peça', secao: 'criar', modo: 'pecas', precisa: '', busca: 'ímã imã parafuso m2 m3 m4 m5 porca prego pendurar parede furo metal' }),
      f('livres', 'Livres', 'livres', 'Liga dois contornos, segue um caminho (alça, gancho, moldura) e faz casca vazada de luminária.', { agora: 'Escolha uma forma no painel e ponha na mesa', secao: 'criar', modo: 'pecas', precisa: '', busca: 'loft ligar contornos caminho alça gancho moldura luminária abajur casca vazada treliça orgânico' }),
      f('deformar', 'Deformar', 'deformar', 'Torce, afina ou dobra a peça inteira, da base até o topo.', { agora: `${M}diga quanto torcer, afinar ou dobrar`, secao: 'criar', modo: 'pecas', busca: 'torcer torção espiral afinar conicidade dobrar curvar entortar deformar twist' }),
      f('nomes', 'Medidas', 'nomes', 'Dá nome às medidas: muda um número e as peças acompanham. Faz a mesma peça em P, M e G.', { agora: 'Dê nome às medidas da peça escolhida', secao: 'criar', modo: 'pecas', precisa: '', busca: 'medidas com nome variável parâmetro conta fórmula tamanhos pequeno médio grande p m g' }),
      f('minhas', 'Guardadas', 'minhas', 'Guarda uma forma sua com nome e foto, para usar em outro projeto ou no Balcão.', { agora: 'Escolha uma peça para guardar, ou uma guardada', secao: 'criar', modo: 'pecas', precisa: '', busca: 'minhas formas biblioteca guardar modelo da casa mandar para o balcão' }),
      f('vazar', 'Vazados', 'vazar', 'Colmeia, furos redondos, losangos ou listras numa face plana, com margem.', { agora: 'Toque na face plana que vai ser vazada', secao: 'criar', modo: 'pecas', busca: 'colmeia favo hexágono grade tela ventilação listras vazado padrão leve' }),
      f('combinar', 'Somar e furar', 'combinar', 'Junta as formas numa peça só. As que são furo tiram material.', { tecla: 'Ctrl G', agora: 'Segure Shift e clique nas peças que vão juntar', secao: 'criar', modo: 'pecas', busca: 'agrupar juntar unir furo subtrair cortar interseção cruzar booleana separar desagrupar união sólido' }),
      f('alinhar', 'Alinhar', 'alinhar', 'Põe uma peça no centro, na beirada, encostada ou a uma distância certa da outra.', { agora: 'Escolha a peça que vai andar', secao: 'criar', modo: 'pecas', busca: 'centralizar encostar meio distância régua borda grade lado a lado em cima' }),
      f('repetir', 'Repetir', 'repetir', 'Faz cópias em linha, em grade ou em círculo, com a distância certa.', { agora: `${M}diga quantas cópias quer`, secao: 'criar', modo: 'pecas', busca: 'padrão linha grade círculo cópias série array duplicar igual' }),
      f('metade', 'Outra metade', 'metade', 'Espelha a peça ou cria o outro lado dela, para sair igual dos dois lados.', { agora: `${M}escolha o lado da outra metade`, secao: 'criar', modo: 'pecas', busca: 'espelhar espelho simétrico simetria virar lado igual' }),
    ], [
      f('copiar', 'Copiar', 'copiar', 'Copia a peça escolhida.', { tecla: 'Ctrl C', precisa: 'peca', acao: true, busca: 'cópia ctrl c' }),
      f('colar', 'Colar', 'colar', 'Põe na mesa a peça que você copiou.', { tecla: 'Ctrl V', acao: true, busca: 'ctrl v cópia' }),
      f('dobrar', 'Duplicar', 'duplicar', 'Faz mais uma, num lugar livre. Segurar Alt e arrastar faz a cópia no lugar que você quer.', { tecla: 'Ctrl D', precisa: 'peca', acao: true, busca: 'cópia repetir outra igual' }),
      f('travar', 'Travar', 'cadeado', 'A peça travada não anda, não muda e não é excluída sem querer. De novo, destrava.', { tecla: 'Ctrl L', precisa: 'peca', acao: true, busca: 'destravar bloquear cadeado prender fixar' }),
      f('esconder', 'Esconder', 'esconder', 'Esconde a peça escolhida. Sem nenhuma escolhida, mostra todas.', { tecla: 'Ctrl H', acao: true, busca: 'mostrar ver ocultar olho todas' }),
      f('apoiar', 'Baixar até a mesa', 'baixar', 'Cada peça escolhida desce, ou sobe, até encostar na mesa.', { tecla: 'D', precisa: 'peca', acao: true, busca: 'descer chão apoiar encostar mesa' }),
      f('apagar', 'Apagar', 'lixo', 'Tira a peça escolhida do projeto.', { tecla: 'Delete', precisa: 'peca', acao: true, busca: 'excluir remover deletar jogar fora' }),
    ]],
  },
  {
    id: 'consertar', nome: 'Consertar', icone: 'consertar', dica: 'Achar e corrigir defeitos da malha antes de cortar.',
    grupos: [[
      f('conferir', 'Conferir', 'conferir', 'Procura furos, pedaços soltos e faces viradas.', { agora: 'Confira a malha antes de cortar ou exportar', secao: 'consertar', busca: 'erro defeito furo buraco malha reparar consertar tudo' }),
      f('mapa', 'Espessura', 'espessura', 'Pinta a peça mostrando onde a parede é fina demais.', { agora: 'Vermelho é fino demais para o bico 0,4', secao: 'consertar', busca: 'parede fina mapa bico' }),
    ], [
      f('forte', 'Conserto forte', 'blocos', 'Junta partes que se atravessam num corpo só, sem perder detalhe.', { agora: 'Escolha o jeito e veja a prévia', secao: 'consertar', busca: 'fundir voxels unir corpo só refazer' }),
      f('alisar', 'Alisar', 'alisar', 'Tira o ruído da superfície sem encolher a peça. As quinas ficam.', { agora: 'Escolha a força e veja a prévia', secao: 'consertar', busca: 'suavizar liso ruído ondinhas' }),
      f('simplificar', 'Simplificar', 'simplificar', 'Tira triângulos sem mudar a forma. A peça fica leve.', { agora: 'Escolha com quantos triângulos ficar', secao: 'consertar', busca: 'leve triângulos pesado diminuir malha' }),
      f('tampar', 'Tampar', 'tampar', 'Fecha as bacias escondidas dos modelos em peças (Tripo).', { agora: 'Veja a prévia antes de aplicar', secao: 'consertar', busca: 'aberturas pescoço mangas cintura fechar' }),
    ], [
      f('cores', 'Cores do AMS', 'filamento', 'Transforma as cores do modelo em filamentos do AMS.', { agora: 'Escolha quantas cores usar e veja a prévia', secao: 'consertar', precisa: 'cor', busca: 'textura filamentos converter cor' }),
    ]],
  },
  {
    id: 'selecionar', nome: 'Selecionar', icone: 'varinha', dica: 'Marcar uma parte da peça para pintar, recortar ou separar.',
    grupos: [[
      f('varinha', 'Varinha', 'varinha', 'Um toque marca a região da mesma cor ou até a quina.', { tecla: 'W', agora: 'Toque na peça para marcar uma região', secao: 'selecao', modo: 'varinha', busca: 'mágica cor ângulo casca tolerância' }),
      f('laco', 'Laço', 'laco', 'Desenhe em volta da parte que quer marcar.', { tecla: 'L', agora: 'Desenhe em volta da parte que quer marcar', secao: 'selecao', modo: 'laco', busca: 'contorno desenhar' }),
      f('marcador', 'Pincel', 'pincel', 'Passe por cima para marcar aos poucos. As teclas [ e ] mudam o tamanho.', { tecla: 'B', agora: 'Passe o pincel na parte que quer marcar', secao: 'selecao', modo: 'marcador', busca: 'marcar pintar seleção' }),
    ], [
      f('tudo', 'Tudo', 'tudo', 'Marca a peça inteira.', { tecla: 'Ctrl A', acao: true, busca: 'selecionar tudo' }),
      f('inverter', 'Inverter', 'inverter', 'Marca o que não estava marcado.', { tecla: 'Ctrl I', acao: true, busca: 'trocar seleção' }),
      f('limpar', 'Limpar', 'limpar', 'Tira a marcação.', { tecla: 'Ctrl D', precisa: 'selecao', acao: true, busca: 'desmarcar apagar seleção' }),
    ], [
      f('isto', 'Separar isto', 'isolar', 'Acha o melhor corte reto para soltar a parte marcada (um braço, um tênis).', { agora: 'Marque a parte e clique em Separar isto', secao: 'selecao', busca: 'braço perna soltar corte reto' }),
      f('recortar', 'Recortar', 'recortar', 'A parte marcada sai maciça, cortada na linha onde a cor muda.', { tecla: 'Ctrl X', agora: 'Marque a parte e recorte', secao: 'selecao', busca: 'tirar cor maciça pino linha' }),
      f('salvas', 'Salvas', 'salvas', 'Guarda a marcação com um nome para usar de novo.', { agora: 'Marque uma parte e dê um nome para ela', secao: 'selecao', busca: 'guardar seleção salvar nome' }),
    ]],
  },
  {
    id: 'cor', nome: 'Cor', icone: 'pincel', dica: 'Pintar a peça, separar as cores para o AMS e mudar o jeito da superfície.',
    grupos: [[
      f('pincel', 'Pincel', 'pincel', 'Pinta com o filamento escolhido, com mouse, dedo ou S Pen.', { tecla: 'T', agora: 'Passe o pincel na peça. O botão direito mexe na vista', secao: 'tinta', modo: 'pincel', busca: 'pintar tinta espelho quina caneta' }),
      f('balde', 'Balde', 'balde', 'Um toque enche a região com a cor.', { tecla: 'K', agora: 'Toque na região para encher de cor', secao: 'tinta', modo: 'balde', busca: 'encher preencher pintar' }),
      f('borracha', 'Borracha', 'borracha', 'Volta para a cor original da peça.', { tecla: 'E', agora: 'Passe por cima para apagar a tinta', secao: 'tinta', modo: 'borracha', busca: 'apagar tinta' }),
      f('gotas', 'Conta-gotas', 'gotas', 'Pega a cor tocada para você continuar pintando com ela.', { tecla: 'I', agora: 'Toque numa cor da peça', secao: 'tinta', modo: 'gotas', busca: 'pegar cor' }),
      f('trocar', 'Trocar cor', 'trocar', 'Troca uma cor por outra na peça toda.', { agora: 'Escolha a cor nova e toque na que vai sair', secao: 'tinta', modo: 'trocar', busca: 'substituir filamento mudar cor' }),
    ], [
      f('pintar', 'Pintar seleção', 'pintar', 'Pinta de uma vez a parte marcada.', { tecla: 'G', agora: 'Marque a parte e pinte com o filamento', secao: 'selecao', busca: 'colorir marcação filamento' }),
      f('incrustar', 'Separar por cor', 'camada', 'A cor vira uma camada encaixada no corpo, pronta para o AMS.', { tecla: 'Ctrl Shift X', agora: 'Marque a cor, ou separe todas de uma vez', secao: 'selecao', busca: 'incrustar incrustação camada AMS profundidade' }),
    ], [
      f('textura', 'Textura', 'textura', 'Madeira, pedra, couro, tecido, grip, hexágono, escamas, o seu nome ou uma foto em relevo na peça.', { agora: 'Escolha o desenho e veja na peça', secao: 'corte', busca: 'relevo madeira pedra couro tecido grip antiderrapante hexágono colmeia escamas foto imagem monograma lyke adesivo amostras desenho superfície' }),
      f('lowpoly', 'Low poly', 'lowpoly', 'A peça vira poucas faces planas, como um cristal lapidado, com a cor trocando na quina.', { agora: 'Escolha o estilo e quantas facetas, e veja como fica', secao: 'corte', busca: 'facetado facetas geométrico triângulos origami cristal diamante aramado arame animal degradê mosaico polígonos estilizar' }),
    ], [
      f('purga', 'Purga', 'purga', 'Conta as trocas de cor e mostra quanto filamento vai para o lixo, e onde.', { agora: 'Veja quanto se gasta nas trocas de cor', secao: 'purga', busca: 'lixo desperdício gasto troca torre gramas economia otimizar poop' }),
    ]],
  },
  {
    id: 'cortar', nome: 'Cortar', icone: 'tesoura', dica: 'Dividir a peça em partes que cabem na A1 e se encaixam.',
    grupos: [[
      f('plano', 'Plano', 'plano', 'Corte reto. Toque na peça e arraste o plano até o lugar.', { tecla: 'C', agora: 'Toque na peça e arraste o plano até onde quer cortar', secao: 'corte', modo: 'plano', busca: 'cortar conector biscoito pino ímã emenda degrau andorinha tala reto' }),
      f('curva', 'Corte curvo', 'curva', 'Risque a linha por cima da peça e ela é cortada ali, em curva. Bom para ombro e quadril.', { agora: 'Risque por cima da peça, de um lado ao outro', secao: 'corte', modo: 'riscar', busca: 'riscar linha desenhar ombro quadril curva livre caneta S Pen torto' }),
      f('sugerir', 'Sugerir', 'sugerir', 'Procura os pontos estreitos (pescoço, cintura) e sugere onde cortar.', { agora: 'Marque os cortes que quer usar', secao: 'corte', busca: 'pescoço cintura tornozelo estreito' }),
      f('comando', 'Por comando', 'comando', 'Escreva o corte: Z = 40, 3 partes, metade.', { agora: 'Escreva o corte e veja o plano na peça', secao: 'corte', busca: 'digitar metade partes iguais frente e trás' }),
    ], [
      f('preparar', 'Preparar boneco', 'preparar', 'Olha o boneco e mostra, na ordem certa, tudo o que falta para imprimir.', { agora: 'Confira cada passo antes de fazer tudo e o resumo no fim', secao: 'corte', busca: 'tudo de uma vez um toque pronto automático personagem lista passos conferir' }),
      f('a1', 'Caber na A1', 'caber', 'Divide a peça grande em partes que cabem na mesa.', { agora: 'Veja as partes e corte', secao: 'corte', busca: 'grande dividir mesa 256' }),
      f('auto', 'Automático', 'auto', 'Separa as cores e divide tudo seguindo uma receita pronta.', { agora: 'Escolha a receita, confira a lista e aplique', secao: 'corte', busca: 'receita tudo de uma vez' }),
      f('faixas', 'Por faixas', 'faixas', 'Listras: uma peça por faixa, ou a peça inteira com faixas maciças.', { agora: 'Marque as bordas das faixas', secao: 'corte', busca: 'listras endireitar pintura cor maciça camisa roupa torre purga' }),
      f('detalhe', 'Destacar detalhe', 'detalhe', 'Olho, sobrancelha ou brasão pintado vira uma peça encaixada, de uma cor só.', { agora: 'Marque os detalhes que quer destacar', secao: 'corte', busca: 'olhos pupila sobrancelha brasão escudo logo incrustar peça solta cor encaixe rebaixo' }),
      f('marchetaria', 'Marchetaria', 'marchetaria', 'Placa, escudo ou logo pintado: cada cor da face vira uma peça que se encaixa na base, sem purga.', { agora: 'Escolha a cor que fica na base e faça as peças', secao: 'corte', busca: 'quebra-cabeça mosaico placa logo escudo bandeira face plana encaixe cores peça solta purga' }),
      f('boneco', 'Boneco', 'boneco', 'Acha cabeça, tronco, braços e pernas e mostra onde cortar.', { agora: 'Confira as partes achadas e divida', secao: 'corte', busca: 'cabeça tronco braço perna personagem articulado dobradiça joelho cotovelo ombro' }),
      f('oco', 'Deixar oco', 'oco', 'Tira o miolo da peça e deixa só a parede, com um furo embaixo. O teto de dentro sai sem suporte.', { agora: 'Escolha a parede e veja por dentro', secao: 'corte', busca: 'boneco oco vazio miolo parede casca nervura furo dreno economizar filamento plástico leve luz led cofre' }),
    ]],
  },
  {
    id: 'encaixar', nome: 'Encaixar', icone: 'encaixe', dica: 'Fazer as partes se encaixarem, testar a folga e pôr nome ou argola.',
    grupos: [[
      f('conectores', 'Conectores', 'conector', 'Mostra os conectores do último corte para mudar o tipo, o tamanho e o lugar.', { agora: 'Arraste os conectores no desenho da face', secao: 'corte', busca: 'biscoito pino ímã mover girar tirar pôr' }),
      f('encontros', 'Encaixar peças', 'encaixe', 'Para modelo que já vem em peças: mostra quem entra em quem.', { agora: 'Confira cada encontro e encaixe', secao: 'corte', busca: 'montar peças prontas encontro' }),
    ], [
      f('cabecas', 'Cabeças', 'cabeca', 'Guarda a cabeça de um boneco e põe em outro. A bola do pescoço tem sempre a mesma medida.', { agora: 'Escolha uma cabeça guardada para ver no boneco', secao: 'corte', busca: 'trocar cabeça pescoço bola kit personagem guardar encaixe padrão rosto' }),
      f('montada', 'Ver montada', 'montagem', 'Mostra as partes juntas, como ficam depois de coladas.', { agora: 'Junte as faces com o mesmo número', secao: 'corte', busca: 'montagem emendas números colar' }),
      f('fatia', 'Fatia de teste', 'fatia', 'Imprime só um pedacinho da emenda para ver se encaixa.', { agora: 'Escolha a emenda que quer testar', secao: 'corte', busca: 'testar emenda' }),
    ], [
      f('folga', 'Folgas', 'folga', 'A folga de cada marca de filamento, usada em todo encaixe.', { agora: 'Uma folga para cada marca de filamento', secao: 'corte', precisa: '', busca: 'perfil Multifila Voolt3D espaço aperto' }),
      f('teste', 'Placa de teste', 'teste', 'Peça com vários encaixes para achar a melhor folga.', { agora: 'Imprima e diga qual encaixou melhor', secao: 'corte', precisa: '', busca: 'folga calibrar perfil' }),
    ], [
      f('base', 'Base', 'base', 'Base para a peça que não para em pé, com o rebaixo no formato do pé e o nome na frente.', { agora: 'Escolha o formato e veja a peça na base', secao: 'corte', busca: 'base para os pés pedestal suporte tombar cair equilíbrio ficar em pé boneco plataforma redonda escudo nome troféu' }),
      f('texto', 'Texto', 'texto', 'Escreve na peça: nome no peito, na base ou na placa, saltado ou gravado, em face plana ou curva.', { agora: 'Toque na peça onde o texto vai ficar', secao: 'corte', modo: 'colocar', busca: 'nome escrever letra relevo gravar saltado fonte palavra número' }),
      f('argola', 'Argola', 'argola', 'Argola que nasce da peça, ou um furo, para virar chaveiro ou pingente.', { agora: 'Toque na peça onde o cordão vai passar', secao: 'corte', modo: 'colocar', busca: 'furo furar cordão chaveiro pingente pendurar buraco corrente' }),
      f('carimbo', 'Carimbo', 'carimbo', 'Grava o seu nome na face que fica na mesa. O app acha o lugar e o tamanho.', { agora: 'Toque em outra peça para carimbar nela', secao: 'corte', modo: 'colocar', busca: 'marca logo assinatura embaixo base fundo whatsapp gravar lyke' }),
    ]],
  },
];

/** As abas da direita. "ajustes" mostra só as opções da ferramenta em uso. */
export const LADO = [
  { id: 'ajustes', nome: 'Ajustes', icone: 'ajustes', dica: 'As opções da ferramenta que você está usando, e só elas.' },
  { id: 'pecas', nome: 'Peças', icone: 'pecas', dica: 'Lista de peças e placas. Esconder, dar nome e trocar de placa.' },
  { id: 'filamentos', nome: 'Filamentos', icone: 'filamento', dica: 'As cores do AMS e quanto cada uma pinta.' },
  { id: 'historico', nome: 'Histórico', icone: 'hist', dica: 'Todos os passos. Clique num deles para voltar.' },
  { id: 'modelo', nome: 'Modelo', icone: 'info', dica: 'Medidas, triângulos, memória e modo leve.' },
  { id: 'ajuda', nome: 'Ajuda', icone: 'ajuda', dica: 'Os atalhos do teclado e os gestos, num lugar só.' },
];

/** Todas as ferramentas, cada uma com a aba dela. */
export const FERRAMENTAS = ABAS.flatMap((a) => a.grupos.flat().map((x) => ({ ...x, aba: a.id, nomeAba: a.nome })));

const PELO_ID = new Map(FERRAMENTAS.map((x) => [x.id, x]));
export const ferramenta = (id) => PELO_ID.get(id) || null;

/** As ferramentas que usam uma seção do painel Ajustes (para o CSS mostrar só ela). */
export const daSecao = (secao) => FERRAMENTAS.filter((x) => x.secao === secao).map((x) => x.id);

/**
 * O que está ligado na peça agora, como id de ferramenta (o "s" é o estado da Oficina).
 * A ordem é a de quem manda no toque: prévia do conserto, corte, régua, tinta, peças,
 * as análises (que dividem o painel do corte) e, sem nada disso, a seleção.
 */
export function ferramentaLigada(s) {
  if (s.conserto.previa) {
    const tipo = s.conserto.previa.receita && s.conserto.previa.receita.tipo;
    return { fundir: 'forte', alisar: 'alisar', simplificar: 'simplificar', 'cores-filamentos': 'cores', 'tampar-aberturas': 'tampar' }[tipo] || 'conferir';
  }
  const c = s.corte;
  if (c.ativo) return c.modo === 'pe' ? 'pe' : c.divisao ? 'a1' : c.sugestoes ? 'sugerir' : 'plano';
  if (s.medida.ativo) return 'medir';
  if (s.tinta.ativo) return s.tinta.ferramenta;
  if (s.pecas.ativo) return s.pecas.deitar ? 'deitar' : s.pecas.argolas ? 'girar' : 'mover';
  if (s.colocar && s.colocar.ativo) return s.colocar.modo;
  if (s.riscar && s.riscar.ativo) return 'curva';
  if (s.encontros.ativo) return 'encontros';
  if (s.boneco.ativo) return s.boneco.modo || 'boneco';
  if (s.faixas.ativo) return 'faixas';
  if (s.detalhes.ativo) return 'detalhe';
  if (s.marchetaria && s.marchetaria.ativo) return 'marchetaria';
  if (s.auto.ativo) return 'auto';
  if (s.cabecas && s.cabecas.ativo) return 'cabecas';
  if (s.oco && s.oco.ativo) return 'oco';
  if (s.base && s.base.ativo) return 'base';
  if (s.textura && s.textura.ativo) return 'textura';
  if (s.lowpoly && s.lowpoly.ativo) return 'lowpoly';
  if (s.preparo && s.preparo.ativo) return 'preparar';
  return { laco: 'laco', pincel: 'marcador' }[s.sel.opcoes.ferramenta] || 'varinha';
}

export const SO_SELECAO = new Set(['varinha', 'laco', 'marcador']);
const CORTE = new Set(['plano', 'sugerir', 'comando', 'a1']); // o mesmo plano, com opções diferentes

/** A ferramenta mostrada combina com o que está ligado? (ex.: Tamanho com o modo Peças) */
export function combinam(ligada, mostrada) {
  if (ligada === mostrada) return true;
  const a = ferramenta(ligada), b = ferramenta(mostrada);
  if (!a || !b) return false;
  if (a.modo === 'pecas' && b.modo === 'pecas') return true;
  return ligada !== 'a1' && CORTE.has(ligada) && CORTE.has(mostrada) && mostrada !== 'a1';
}
