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

/** Os quatro filamentos do AMS (as cores do projeto da A1 do Yuri). */
export const SLOTS = Object.freeze([
  { n: 1, nome: 'Preto', cor: '#1A1A1A' },
  { n: 2, nome: 'Azul-marinho', cor: '#1B2A6B' },
  { n: 3, nome: 'Bege', cor: '#D9C49A' },
  { n: 4, nome: 'Branco', cor: '#FFFFFF' },
]);

// árvore de palavras (bloco 4.5): arte vazada numa peça única
export const ARVORE_PADRAO = Object.freeze({
  largura: 200, // mm, largura da árvore (a altura vem junto)
  densidade: 'media', // 'leve' | 'media' | 'cheia': quantos galhos e folhas
  semente: 1, // número da variação (a mesma receita com a mesma semente sai igual)
  tracoMinimo: 1.2, // mm: o galho mais fino e o traço mais fino das letras (3 linhas do bico 0,4)
  // estilo: 'organica' (as palavras primeiro, os galhos em volta, como as árvores de
  // palavras de MDF; o padrão) | 'natural' (a árvore cresce e cada palavra senta num galho)
  estilo: 'natural', // o orgânico vira o padrão quando estiver pronto
  acabamento: 'folhas', // só no orgânico: 'folhas' (cheia) | 'delicado' (ramos finos) | 'caracois' (galhos grossos em caracol)
  titulo: '', // só no orgânico: título grande em cima (iniciais, sobrenome)
  passarinhos: true, // só no orgânico: dois passarinhos nos galhos de cima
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
export const ESTILOS_ARVORE = ['organica', 'natural'];
export const ACABAMENTOS_ARVORE = ['folhas', 'delicado', 'caracois'];
export const MAX_LETRAS_TITULO = 16;
export const ALTURA_MAXIMA_ARVORE = 250; // mm: a árvore deitada precisa caber na mesa da A1
