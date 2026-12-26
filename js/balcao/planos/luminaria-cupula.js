// A cúpula da luminária (bloco P, etapa P3a): uma casca redonda feita no torno
// (js/base/torno.js), com a boca embaixo para prender na base e aberta em cima.
//
//   medidasDaCupula(r)   todas as medidas, num lugar só
//   cupula(m)            { por(montagem), inclinacao, triangulos }
//   anelDeBoca(m, …)     um anel baixinho com a mesma boca, para testar o encaixe
//
// Todo desenho é uma conta: o raio de fora em cada ângulo e altura. Nada vem de arquivo de
// outra pessoa. No trançado e no canelado o lado de dentro é liso: onde o desenho é mais
// grosso passa menos luz, e ele aparece quando a luminária acende. Nas ondas o lado de
// dentro acompanha o de fora, com a mesma parede.
//
// Imprime em pé, com a boca na mesa e sem suporte. Escrito do zero para o Fatiador
// L.Y.K.E 3D. Tudo em mm e radianos; z para cima.

import { angulosDaVolta, tornear } from '../../base/torno.js';

const VOLTA = 2 * Math.PI;
export const PISO = 1.8; // mm: a aba do fundo, que a base aperta
const CHANFRO = 0.3; // mm: nas duas quinas da boca e no pé
const ABA = 16; // mm: da boca até o lado de fora do pé
export const ABA_MINIMA = 6; // mm
const LISO = 8; // mm: em cima e embaixo o desenho some aos poucos
const MAX_TRIANGULOS = 120000; // leve no PC de 4 GB
export const INCLINACAO_MAXIMA = 1; // 45°: mais que isso pede suporte

/** Os desenhos, com o relevo e o tamanho que ficam bons em cada um. */
export const DESENHOS = Object.freeze({
  losangos: { nome: 'Trançado', relevo: 1.5, tamanho: 14 },
  ondas: { nome: 'Ondas', relevo: 3, tamanho: 14 },
  canelada: { nome: 'Canelada', relevo: 2, tamanho: 12 },
  lisa: { nome: 'Lisa', relevo: 0, tamanho: 14 },
});
export const CORPOS = Object.freeze({ redondo: 'Arredondado', curvas: 'Duas curvas', reto: 'Reto' });

const suave = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** r: { boca, altura, largura, parede, corpo, desenho, relevo, tamanho, torcao }. */
export function medidasDaCupula(r) {
  const relevo = r.desenho === 'lisa' ? 0 : r.relevo;
  const boca = r.boca / 2, corpo = r.largura / 2 - relevo; // raio do corpo, sem o desenho
  const pe = Math.min(boca + ABA, corpo);
  const quantos = Math.max(6, Math.round((VOLTA * corpo) / r.tamanho)); // sempre um número inteiro em volta
  return {
    boca, corpo, pe, relevo, quantos, altura: r.altura, parede: r.parede, formato: r.corpo, desenho: r.desenho,
    casa: ((VOLTA * corpo) / quantos) * 1.3, // altura de um losango
    torcao: (r.torcao * Math.PI) / 180,
  };
}

/** O raio do corpo liso em cada altura. */
function corpoDe(m) {
  const { corpo: R, pe, altura: H } = m;
  if (m.formato === 'reto') return () => R;
  // liga os pontos [altura de 0 a 1, raio] com curvas que começam e acabam em pé
  // (cúpula larga: a barriga sobe, para a parede não deitar)
  const barriga = Math.max(0.32, Math.min(0.6, ((Math.PI / 2) * (R - pe)) / (0.62 * H)));
  const primeira = Math.min(0.42, barriga); // a de baixo, nas duas curvas
  const nos = m.formato === 'curvas'
    ? [[0, pe], [primeira, R], [(primeira + 0.8) / 2, Math.max(R * 0.78, pe * 0.9)], [0.8, R * 0.92], [1, R * 0.7]]
    : [[0, pe], [barriga, R], [Math.max(0.68, barriga), R], [1, R * 0.68]];
  return (z) => {
    const t = Math.max(0, Math.min(1, z / H));
    let i = 0;
    while (i < nos.length - 2 && t > nos[i + 1][0]) i++;
    const [t0, r0] = nos[i], [t1, r1] = nos[i + 1];
    return r0 + ((r1 - r0) * (1 - Math.cos((Math.PI * (t - t0)) / (t1 - t0)))) / 2;
  };
}

/** Quanto o desenho sobe (0 a 1) em cada ângulo e altura. */
function desenhoDe(m) {
  const n = m.quantos;
  if (m.desenho === 'ondas') return (a, z) => (1 + Math.cos(n * (a - (m.torcao * z) / m.altura))) / 2;
  if (m.desenho === 'canelada') return (a) => Math.sqrt((1 + Math.cos(n * a)) / 2 + 0.02) / Math.sqrt(1.02);
  if (m.desenho === 'losangos') {
    // duas fitas em espiral, uma para cada lado; em cada cruzamento uma passa por cima
    const fita = (x) => ((1 + Math.cos(x)) / 2) ** 2.5;
    return (a, z) => {
      const u = n * a, v = (VOLTA * z) / m.casa, cima = (Math.cos(u) + Math.cos(v)) / 2;
      return Math.max(fita(u + v) * (0.8 + 0.2 * cima), fita(u - v) * (0.8 - 0.2 * cima));
    };
  }
  return () => 0;
}

/** O anel da boca, de cima para baixo, pelo lado de dentro. */
const boca = (r) => [{ r: r + CHANFRO, z: PISO }, { r, z: PISO - CHANFRO }, { r, z: CHANFRO }, { r: r + CHANFRO, z: 0 }];

export function cupula(m) {
  const corpo = corpoDe(m), desenho = desenhoDe(m), H = m.altura;
  const fora = (a, z) => corpo(z) + m.relevo * suave(z / LISO) * suave((H - z) / LISO) * desenho(a, z);
  const acompanha = m.desenho === 'ondas'; // o lado de dentro segue o desenho
  const faces = acompanha ? 2 : 1;

  // a malha: pontos alinhados com o desenho, num total que o PC de 4 GB aguenta
  const passo = Math.max(1.2, Math.sqrt((faces * 2 * VOLTA * m.corpo * H) / (MAX_TRIANGULOS * 0.8)));
  const emVolta = m.relevo ? m.quantos * Math.max(6, Math.round((VOLTA * m.corpo) / m.quantos / passo)) : 240;
  const angulos = angulosDaVolta([], VOLTA / emVolta);
  const andares = m.relevo ? Math.ceil(H / passo) : 60;
  const alturasDe = (z0, n) => Array.from({ length: n + 1 }, (_, i) => z0 + ((H - z0) * i) / n);
  const porFora = alturasDe(CHANFRO, andares), porDentro = alturasDe(PISO, acompanha ? andares : 60).reverse();

  // a parede é medida atravessada: onde a cúpula inclina, ela fica mais larga na horizontal
  const dentro = (a, z) => {
    const f = acompanha ? fora : (_, y) => corpo(y), d = 0.05;
    const z0 = Math.max(0, z - d), z1 = Math.min(H, z + d), r = f(a, z);
    const emZ = (f(a, z1) - f(a, z0)) / (z1 - z0), emA = acompanha ? (f(a + d / r, z) - f(a - d / r, z)) / (2 * d) : 0;
    return r - m.parede * Math.min(1.8, Math.hypot(1, emZ, emA));
  };
  const aneis = [
    { r: (a) => fora(a, 0) - CHANFRO, z: 0 },
    ...porFora.map((z) => ({ r: (a) => fora(a, z), z })),
    ...porDentro.map((z) => ({ r: (a) => dentro(a, z), z })),
    ...boca(m.boca),
  ];

  // o mais inclinado: por fora quando abre subindo, por dentro quando fecha subindo
  let inclinacao = 0;
  const olhar = (f, alturas, lado) => {
    for (let i = 1; i < alturas.length; i++) {
      const dz = alturas[i] - alturas[i - 1];
      for (let j = 0; j < angulos.length; j += 2) inclinacao = Math.max(inclinacao, (lado * (f(angulos[j], alturas[i]) - f(angulos[j], alturas[i - 1]))) / dz);
    }
  };
  olhar(fora, porFora, 1);
  olhar(dentro, [...porDentro].reverse(), -1);
  return { inclinacao, triangulos: 2 * emVolta * aneis.length, por: (montagem) => tornear(montagem, angulos, aneis) };
}

/** Anel de teste da boca (raio), com riscos por fora para saber qual é qual. */
export function anelDeBoca(raio, riscos) {
  const fora = raio + 6, meio = 1 / fora, rampa = 0.6 / fora;
  const onde = Array.from({ length: riscos }, (_, i) => ((i - (riscos - 1) / 2) * 5) / fora);
  const perto = (a, o) => Math.abs(Math.atan2(Math.sin(a - o), Math.cos(a - o)));
  const borda = (a) => fora + 1.2 * Math.max(...onde.map((o) => Math.max(0, Math.min(1, (meio + rampa - perto(a, o)) / rampa))));
  const angulos = angulosDaVolta(onde.flatMap((o) => [-meio - rampa, -meio, meio, meio + rampa].map((x) => o + x)), 0.03);
  return (montagem) => tornear(montagem, angulos, [{ r: (a) => borda(a) - CHANFRO, z: 0 }, { r: borda, z: CHANFRO }, { r: borda, z: PISO }, ...boca(raio)]);
}
