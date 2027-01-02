// Valores padrão da Oficina (mm, %, graus), num arquivo leve: a página usa estes números
// antes de precisar do código pesado de cada operação, que carrega só quando é usado.
// Os módulos de cada operação importam daqui (um lugar só para cada valor).

// corte e pinos (etapa 1.7)
export const FOLGA = 0.15; // mm por lado: a folga de partida (receitas sem folga); a do corte vem dos perfis de folga (2.2a)
export const PAREDE = 1.2; // mm de parede mínima em volta do furo
export const COLA = 0.4; // mm de reservatório de cola no fundo de cada furo
export const CHANFRO = 0.4; // mm de chanfro na entrada do furo e nas pontas do pino
export const PINO_PADRAO = Object.freeze({ diametro: 5, comprimento: 12, quantos: 'auto', folga: FOLGA });
export const DIAMETRO_MINIMO = 3;

// pinos de boneco (etapa 7.1c)
export const LADO_CHATO = 0.6; // pino em D: o lado chato fica a 0,6 do raio (não gira e imprime deitado sem suporte)
export const FIO = 1.75; // mm: pino feito de um pedaço do próprio filamento
export const COMPRIMENTOS_FIO = Object.freeze([12, 10, 8, 6]); // mm do pedaço, do maior ao menor
// bola do pescoço (medidas propostas, até o Yuri imprimir a placa de teste e aprovar): a boca do
// encaixe é um pouco menor que a bola, para ela entrar com um clique
export const BOLA_PESCOCO = Object.freeze({ D: 8, haste: 5, clique: 0.1, pe: 7 }); // (pe: quanto a haste entra no corpo)
// bola das juntas que mexem (7.5): a maior que couber; a haste acompanha. Também em teste
export const BOLAS_DA_JUNTA = Object.freeze([BOLA_PESCOCO, Object.freeze({ D: 6, haste: 4, pe: 6 }), Object.freeze({ D: 5, haste: 3.4, pe: 5 })]);
/** A haste da bola de diâmetro D: { haste (Ø), pe }. */
export const hasteDaBola = (D) => BOLAS_DA_JUNTA.find((b) => b.D <= D + 1e-9) || BOLAS_DA_JUNTA[BOLAS_DA_JUNTA.length - 1];
// dobradiça (7.5), em mm e graus: raio e largura da lingueta (mín., máx.), parede das bochechas,
// pele entre a lingueta e a frente da peça, a abertura de cada face (dobra o dobro disso), o vão
// das faces retas, a folga a mais do eixo na lingueta, a bochecha que já pode ter furo cego e quanto o eixo entra nela
export const DOBRADICA = Object.freeze({ raio: Object.freeze([2.3, 6]), lingueta: Object.freeze([2, 8]), bochecha: 1.6, pele: 0.8, abre: 40, abreDois: 22, encosto: 0.1, livre: 0.1, cego: 2.6, pega: 6 });

// biscoito em arco (etapa 2.1): lente chata solta, impressa deitada, metade em cada peça
export const BISCOITO_PADRAO = Object.freeze({ comprimento: 'auto', espessura: 3, quantos: 'auto', folga: FOLGA });
export const COMPRIMENTOS_BISCOITO = Object.freeze([40, 35, 30, 25, 20, 16, 12]); // mm, do maior ao menor
export const BISCOITO_NORMAL = 20; // mm: menor que isso, avisa que ficou pequeno
export const BISCOITO_FUNDO = 0.25; // altura de cada metade da lente = 1/4 do comprimento…
export const BISCOITO_FUNDO_MAX = 10; // …até 10 mm
export const ESPESSURA_BISCOITO = Object.freeze([2, 5]); // mm (mín., máx.)

// ímã (etapa 2.5a): furo igual nas duas faces, um ímã de disco colado em cada lado.
// Não sai peça solta (o ímã é comprado). Os tamanhos que o Yuri usa: 8 × 3 e 8 × 2 mm.
export const IMA_PADRAO = Object.freeze({ diametro: 8, altura: 3, quantos: 'auto', folga: FOLGA });
export const TAMANHOS_IMA = Object.freeze([Object.freeze({ D: 8, H: 3 }), Object.freeze({ D: 8, H: 2 })]);
export const COLA_IMA = 0.2; // mm a mais no fundo do furo do ímã (a cola)
export const DIAMETRO_IMA = Object.freeze([3, 20]); // mm (mín., máx.)
export const ALTURA_IMA = Object.freeze([1, 10]); // mm (mín., máx.)

/** O que o conserto leve faz (cada item pode ser desligado). */
export const ITENS_PADRAO = Object.freeze({
  costurar: true, // pedaços cortados pelo gerador (borda com borda) viram uma pele só
  folhas: true, // superfícies sem espessura (cabelo, capa) ganham espessura (1.11b)
  partes: true, // peças que se encostam/atravessam viram partes de um objeto (1.11b)
  soldar: true, // pontos repetidos na borda
  limpar: true, // triângulos achatados e repetidos
  sujeira: true, // cascas minúsculas soltas
  leques: true, // arestas com 3 ou mais faces
  virar: true, // faces viradas e peça do avesso
  furos: true, // fechar furos (os grandes ganham tampa)
  macica: true, // tirar as paredes de dentro de peça oca
});

// folhas (superfícies sem espessura, etapa 1.11b)
export const ESPESSURA_FOLHA = 1.2; // mm
export const LADOS_FOLHA = ['dentro', 'centro', 'fora'];

// refazer por voxels (etapa 1.11c1)
export const RESOLUCAO_PADRAO = 0.2; // mm
export const RESOLUCAO_MIN = 0.1;
export const RESOLUCAO_MAX = 0.3;

// alisar a superfície (etapa 1.11c2)
export const LIMITE_PADRAO = 0.15; // mm
export const LIMITE_MIN = 0.02;
export const LIMITE_MAX = 0.5;
export const INTENSIDADE_PADRAO = 5;
export const QUINA_PADRAO = 40; // graus

// separar por cor = incrustação (etapa 1.8)
export const PROFUNDIDADE_PADRAO = 1; // mm
export const PROFUNDIDADE_MIN = 0.4;
export const PROFUNDIDADE_MAX = 3;
export const BORDA_MAX = 1; // mm, para mais ou para menos
export const DETALHE = Object.freeze({ profundidade: 2, min: 1, max: 6 }); // mm: quanto o detalhe destacado entra na peça (2.12)
export const MARCHETARIA = Object.freeze({ profundidade: 2, min: 1, max: 4 }); // mm: quanto as peças da marchetaria entram na base (3.5)
export const TALA_PADRAO = Object.freeze({ espessura: 2, folga: FOLGA }); // tala por fora (2.5c), mm

// simplificar a qualquer hora (etapa 2.9a)
export const DESVIO_SIMPLIFICAR = 0.05; // mm: quanto a forma pode mudar, no máximo
export const DESVIO_SIMPLIFICAR_MIN = 0.005;
export const DESVIO_SIMPLIFICAR_MAX = 1;
export const ALVO_SIMPLIFICAR_MIN = 1000; // triângulos
/** Opções do "deixar com" (triângulos), da maior para a menor. */
export const ALVOS_SIMPLIFICAR = Object.freeze([3_000_000, 2_000_000, 1_500_000, 1_000_000, 750_000, 500_000, 300_000, 200_000, 100_000, 50_000, 20_000]);

// Cores do modelo para filamentos (etapa 2.9b)
export const CORES_POR_PECA_MAX = 6; // no automático e na escolha por peça
export const MAXIMO_FILAMENTOS_PADRAO = 8; // no total (o AMS tem 4; acima disso, troca de carretel)
export const MAXIMO_FILAMENTOS = 16;
export const MANCHAS_PADRAO = 0.5; // mm²: manchinhas menores ficam com a cor do vizinho (menor que uma letra pequena)
export const MANCHAS_MAX = 50;
export const TEXTO = Object.freeze({ fonte: 'titanone', altura: 10, alturaMin: 3, alturaMax: 80, relevo: 0.8, gravado: 0.6, relevoMin: 0.2, relevoMax: 5, traco: 0.5 }); // mm: texto na peça (altura da maiúscula; quanto salta e quanto entra; traço mais fino que o bico faz)
// mm: argola e furo para o cordão. sobe: do fundo do furo até a peça; funda: quanto o pé entra nela;
// assenta: a menos disto da mesa, a argola deitada desce até ela
export const ARGOLA = Object.freeze({ furo: 4, furoMin: 1.5, furoMax: 20, parede: 2, paredeMax: 8, espessura: 3, espessuraMin: 1.2, espessuraMax: 12, sobe: 0.8, funda: 2.5, assenta: 1.5 });
// carimbo na face da mesa: altura em mm (a maior que se tenta e a menor que ainda se lê) e quanto entra (2 camadas de 0,2)
export const CARIMBO = Object.freeze({ nome: 'L.Y.K.E 3D', fonte: 'titanone', altura: 6, alturaMin: 3, alturaMax: 20, fundo: 0.4 });

// deixar oco (7.6), em mm: parede, espaço entre as nervuras, grossura delas, furo embaixo, a
// passagem de um vão para o outro, a fresta que
// fica cheia, o menor vão que vale a pena (mm³) e a menor parte da peça que ele precisa ser
export const OCO = Object.freeze({ parede: 2, paredes: Object.freeze([1.2, 5]), espaco: 25, nervura: 1.2, furo: 5, furos: Object.freeze([2, 20]), passagem: 6, vaoMinimo: 60, compensa: 0.05, fresta: 1.6, pontos: 5e6, passo: 0.45 });

// base para os pés (3.6), em mm e graus: grossura, quanto o pé entra, a beirada em volta do pé e do
// nome, quanto a peça pode inclinar sem tombar, o menor pé que segura só no encaixe (mm², depois de
// tirar 2 mm de cada lado), a base mais fina com pino, os pinos e as alturas do nome
export const BASE_PES = Object.freeze({
  espessura: 4, espessuras: Object.freeze([3, 20]), entra: 2, beira: 4, beiraNome: 2.5, firmeza: 15, peMinimo: 30, comPino: 6,
  pinos: Object.freeze([5, 4, 3]), fundos: Object.freeze([10, 8, 6]), altura: 8, alturas: Object.freeze([4, 30]), relevo: 0.8, maior: 252, fonte: 'titanone',
});

// low poly (fase 4, item 5): quantas facetas (e os botões prontos), a grossura da haste do aramado
// (mm) e até onde ele vai, e quanto a peça é achatada por dentro da conta no estilo cristal
export const LOW_POLY = Object.freeze({ facetas: 600, limites: Object.freeze([100, 5000]), prontos: Object.freeze([['muito', 'Poucas', 250], ['medio', 'Médio', 600], ['pouco', 'Muitas', 2000]]), haste: 2.4, hastes: Object.freeze([1.2, 8]), hasteFina: 1.6, arameMaximo: 1000, cristal: 0.35 });

// Textura em relevo (fase 5)
export const TEXTURA = {
  fundos: [0.1, 3], // mm: profundidade
  parede: PAREDE, // mm que sobram atrás do relevo para dentro
  vao: 0.3, // mm livres entre dois relevos que se olham
  bico: 0.42, // mm: a linha do bico de 0,4
  raso: 0.2, // mm: relevo mais raso que isto quase não aparece
  passo: [0.15, 0.3], // mm: o menor lado de triângulo do relevo
  erro: 0.03, // mm: quanto o relevo pode fugir do desenho
  triangulos: 1200000, // a mais, no arquivo todo
  camadas: 3,
};
