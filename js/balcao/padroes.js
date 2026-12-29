// Valores padrão do Balcão (mm), num arquivo leve. Um lugar só para cada número.

// chaveiro com nome (etapa 4.1a)
export const CHAVEIRO_PADRAO = Object.freeze({
  texto: 'Ana',
  fonte: 'pacifico',
  medida: 'altura', // 'altura' (das letras) ou 'largura' (do chaveiro inteiro)
  altura: 14, // mm, altura das maiúsculas
  largura: 60, // mm, comprimento total (quando medida = 'largura')
  espacamento: 0, // mm a mais entre as letras
  borda: 2.5, // mm de contorno em volta das letras
  base: 3, // mm de espessura da base
  relevo: 1, // mm das letras acima da base
  furo: 'esquerda', // 'esquerda' | 'direita' | 'cima' (na primeira letra) | 'meio' (em cima, no meio) | 'cordao' | 'nenhum'
  diametroFuro: 4, // mm
  anel: 2, // mm de parede em volta do furo
  filBase: 1, // slot 1 do AMS = preto (regra da L.Y.K.E)
  filLetras: 4, // slot 4 do AMS = branco
  // etapa 4.1b
  estilo: 'relevo', // 'relevo' (letras acima da base) | 'embutido' (rentes, topo liso) | 'mesa' (nome de mesa, letras em pé)
  engrossar: false, // engrossar os traços mais finos que TRACO_MINIMO
  espessuraMesa: 5, // mm, grossura das letras em pé (nome de mesa)
  // etapa 4.3b: enfeite preso no chaveiro e pingente solto junto
  enfeite: 'nenhum', // 'nenhum' ou uma forma de js/balcao/enfeites.js
  posEnfeite: 'depois', // 'depois' | 'antes' | 'pingo' (no lugar do pingo do "i" e do "j")
  tamanhoEnfeite: 100, // % da altura das letras
  filEnfeite: 4, // branco, como as letras
  filMiolo: 4, // o mesmo = o miolo não muda de cor
  pingente: 'nenhum', // 'nenhum' ou uma forma: pingentes soltos para pendurar na argola
  qtdPingente: 1, // quantos pingentes vão com cada chaveiro
  tamanhoPingente: 22, // mm
  furoPingente: 'meio', // 'meio' | 'ponta'
  filPingente: 4, // branco
  filMioloPingente: 4,
  // etapa 4.3c: segunda linha, formato da base e borda em outra cor
  texto2: '', // segunda linha (data, sobrenome); vazia = uma linha só
  tamanhoLinha2: 60, // % da altura das letras da primeira linha
  formato: 'contorno', // 'contorno' (em volta do nome) ou outro de FORMATOS (js/balcao/contornos.js)
  aro: false, // borda colorida em volta da base (terceira cor)
  larguraAro: 1.2, // mm, largura da borda colorida
  filAro: 2, // slot 2 do AMS (a terceira cor)
  // etapa 4.11h (js/balcao/moldura.js)
  jeitoAro: 'beirada', // 'beirada' | 'linha' (um filete para dentro) | 'janela' (moldura larga, com o nome numa janela)
  recuoAro: 3.8, // mm da beirada até o filete
  // etapa 4.6b: fontes diferentes no mesmo pedido
  fonte2: '', // fonte da segunda linha ('' = a mesma do nome)
  fontesPalavras: {}, // { 'texto:0': id, 'texto2:1': id }: a fonte de uma palavra (um nome só)
  fontesNomes: {}, // { 'ana': id }: a fonte de cada nome do lote (js/balcao/fontes-dos-nomes.js)
  // etapa 4.7d: as cores de cada nome do lote (js/balcao/cores-dos-nomes.js)
  coresNomes: {}, // { 'ana': { filBase: 2 } }
  placasPorCor: true, // cada combinação de cores na sua placa (sem purga em toda camada)
  // etapa 4.12a: o contorno, a base, a argola… de cada nome (js/balcao/visual-dos-nomes.js)
  visuaisNomes: {}, // { 'ana': { contorno: 'duplo', formato: 'nuvem' } }
  travados: [], // os nomes que o "Variar tudo" não muda
  jeitoNome: 'linha', // 'linha' | 'empilhado' | 'inicial' | 'danca' | 'arco' (js/balcao/jeitos-do-nome.js)
  verso: '', // gravado embaixo: telefone, data, recado (js/balcao/verso.js)
  maximo: 0, // mm: o comprimento máximo do chaveiro (0 = livre); o nome comprido encolhe até caber
  separarAlturas: false, // cada altura de base na sua placa (o botão do aviso)
  // etapa 4.6c: jeito do contorno
  contorno: 'liso', // 'liso' | 'fofo' | 'duplo' | 'sombra' | 'costura'
  filDetalhe: 3, // a terceira cor: a faixa do duplo, a sombra ou a costura
  // etapa 4.7a: acabamento (js/balcao/acabamento.js)
  macia: false, // beirada de cima arredondada (letras em relevo e base)
  mioloAberto: false, // o buraco das letras atravessa a base
  brilho: false, // risquinho e pingo na cor da base
});

/** Limites de cada campo [mínimo, máximo] (mm). */
export const LIMITES = Object.freeze({
  altura: [4, 80],
  largura: [15, 240],
  espacamento: [-3, 6],
  borda: [1.2, 25],
  base: [1.2, 10],
  relevo: [0.4, 5],
  diametroFuro: [2, 10],
  anel: [1.2, 5],
  espessuraMesa: [2, 15],
  tamanhoEnfeite: [40, 200],
  qtdPingente: [1, 6],
  tamanhoPingente: [10, 60],
  tamanhoLinha2: [30, 100],
  larguraAro: [0.8, 20],
  recuoAro: [1, 12],
});

export const PAREDE = 1.2; // mm de parede mínima (regra do projeto)
export const FUNDO_MINIMO = 0.8; // mm de base que sobra embaixo das letras embutidas
export const FUNDO_MESA = 10; // mm: profundidade mínima da base do nome de mesa (para ficar de pé)

/** Os limites que a base usa também no lote e nos traços finos. */
export { MAX_LETRAS, MAX_NOMES, MARGEM_LOTE, FOLGA_LOTE } from '../base/lote.js';
export { TRACO_MINIMO } from '../base/formas2d.js';

/** Os quatro filamentos do AMS: a lista comum da base (o Yuri edita os slots 2 e 3 nos Mapas). */
export { SLOTS_AMS as SLOTS } from '../base/filamentos-ams.js';

// árvore de palavras (bloco 4.5): arte vazada numa peça única
export const ARVORE_PADRAO = Object.freeze({
  largura: 200, // mm, largura da árvore (a altura vem junto)
  densidade: 'media', // 'leve' | 'media' | 'cheia': quantos galhos e folhas
  semente: 1, // número da variação (a mesma receita com a mesma semente sai igual)
  tracoMinimo: 1.2, // mm: o galho mais fino e o traço mais fino das letras (3 linhas do bico 0,4)
  // etapa 4.5b: palavras nos galhos
  modo: 'valores', // 'valores' (palavras, a primeira em destaque) | 'familia' (nomes, todos do mesmo tamanho)
  palavras: 'Gratidão\nAmor\nFé\nEsperança\nPaz\nBondade\nDeus', // uma por linha
  fonte: 'lilitaone',
  fontes: {}, // { 'amor': id }: a fonte de uma palavra (etapa 4.6b)
  tamanhoPalavras: 100, // % do tamanho que o app calcula para a copa
  inclinacao: 25, // graus: o máximo que uma palavra se inclina acompanhando o galho
  engrossar: false, // engrossar os traços das letras mais finos que o traço mínimo
});

/** Exemplos de cada modo (entram quando o Yuri troca o modo sem ter mexido no texto). */
export const EXEMPLOS_ARVORE = Object.freeze({
  valores: ARVORE_PADRAO.palavras,
  familia: 'Ana\nJoão\nMaria\nPedro\nLuísa\nRafael',
});

/** Limites da árvore [mínimo, máximo] (mm, %, graus). */
export const LIMITES_ARVORE = Object.freeze({
  largura: [80, 240],
  tracoMinimo: [0.8, 3],
  tamanhoPalavras: [50, 170],
  inclinacao: [0, 45],
});

export const MAX_PALAVRAS = 16;
export const MAX_LETRAS_PALAVRA = 24;

export const DENSIDADES = ['leve', 'media', 'cheia'];
export const ALTURA_MAXIMA_ARVORE = 250; // mm: a árvore deitada precisa caber na mesa da A1

// lote de nomes (etapa 4.3a): a lista vira chaveiros arrumados nas placas da A1
export const EXEMPLO_LOTE = 'Ana\nJoão\nMaria Clara\nPedro\nLuísa\nRafael';

// enfeites (etapa 4.3b): formas desenhadas no app, presas no chaveiro ou soltas (pingentes)
export const POSICOES_ENFEITE = ['depois', 'antes', 'lados', 'pingo']; // depois do nome, antes, um de cada lado, no pingo do "i"
export const FUROS_PINGENTE = ['meio', 'ponta', 'nenhum'];
export const PINGENTE_PADRAO = Object.freeze({
  forma: 'flor',
  tamanho: 25, // mm, o lado maior do pingente
  furo: 'meio', // 'meio' (como as flores da foto) | 'ponta' (aba com furo em cima) | 'nenhum'
  diametroFuro: 4, // mm
  espessura: 2.5, // mm
  filCorpo: 4, // branco
  filMiolo: 4, // o mesmo = sem miolo de outra cor
  quantidade: 12, // só no produto "Pingentes" (a placa cheia de enfeites)
});
export const LIMITES_PINGENTE = Object.freeze({
  tamanho: [10, 80],
  diametroFuro: [2, 8],
  espessura: [1.2, 6],
  quantidade: [1, 100],
});
export const RELEVO_MIOLO = 0.6; // mm: o miolo do pingente fica em alto-relevo (3 camadas de 0,2)
export const ANEL_PINGENTE = 1.6; // mm de parede em volta do furo da aba (furo na ponta)
