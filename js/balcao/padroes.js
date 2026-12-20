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
  furo: 'esquerda', // 'esquerda' | 'direita' | 'cima' | 'cordao' | 'nenhum'
  diametroFuro: 4, // mm
  anel: 2, // mm de parede em volta do furo
  filBase: 1, // slot 1 do AMS = preto (regra da L.Y.K.E)
  filLetras: 4, // slot 4 do AMS = branco
  // etapa 4.1b
  estilo: 'relevo', // 'relevo' (letras acima da base) | 'embutido' (rentes, topo liso) | 'mesa' (nome de mesa, letras em pé)
  engrossar: false, // engrossar os traços mais finos que TRACO_MINIMO
  espessuraMesa: 5, // mm, grossura das letras em pé (nome de mesa)
});

/** Limites de cada campo [mínimo, máximo] (mm). */
export const LIMITES = Object.freeze({
  altura: [4, 80],
  largura: [15, 240],
  espacamento: [-3, 6],
  borda: [1.2, 10],
  base: [1.2, 10],
  relevo: [0.4, 5],
  diametroFuro: [2, 10],
  anel: [1.2, 5],
  espessuraMesa: [2, 15],
});

export const MAX_LETRAS = 40;
export const PAREDE = 1.2; // mm de parede mínima (regra do projeto)
export const TRACO_MINIMO = 0.5; // mm: traço mais fino que isso sai falhado com o bico de 0,4 mm
export const FUNDO_MINIMO = 0.8; // mm de base que sobra embaixo das letras embutidas
export const FUNDO_MESA = 10; // mm: profundidade mínima da base do nome de mesa (para ficar de pé)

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
export const MAX_NOMES = 60; // nomes num lote (mais que isso: dividir em dois pedidos)
export const MARGEM_LOTE = 5; // mm da borda da mesa até o primeiro chaveiro
export const FOLGA_LOTE = 4; // mm entre um chaveiro e outro na placa
export const EXEMPLO_LOTE = 'Ana\nJoão\nMaria Clara\nPedro\nLuísa\nRafael';

// estimativa de gramas pelo volume (o Bambu Studio dá o número exato depois de fatiar)
export const DENSIDADE_PLA = 1.24; // g/cm³
export const FATOR_CHEIO = 0.85; // peça fina sai quase cheia (paredes + 15% de enchimento): ajustar comparando com o Bambu
