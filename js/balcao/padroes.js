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
});

export const MAX_LETRAS = 40;
export const PAREDE = 1.2; // mm de parede mínima (regra do projeto)

/** Os quatro filamentos do AMS (as cores do projeto da A1 do Yuri). */
export const SLOTS = Object.freeze([
  { n: 1, nome: 'Preto', cor: '#1A1A1A' },
  { n: 2, nome: 'Azul-marinho', cor: '#1B2A6B' },
  { n: 3, nome: 'Bege', cor: '#D9C49A' },
  { n: 4, nome: 'Branco', cor: '#FFFFFF' },
]);
