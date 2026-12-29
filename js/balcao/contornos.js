// Contornos e formatos de base do Balcão (etapa 4.6c).
//
// Jeitos do contorno (chaveiro, topo de bolo e nome no lápis):
//   liso     a borda lisa em volta do nome, como sempre foi;
//   fofo     a volta de fora vira gominhos, como uma nuvem;
//   duplo    uma faixa de outra cor entre as letras e a base;
//   sombra   uma sombra de outra cor, para baixo e para a direita das letras;
//   costura  tracinhos de outra cor na volta de dentro da base, como linha costurada.
// Os três últimos têm um "detalhe", que sai na terceira cor.
//
// Formatos da base (chaveiro): a forma cresce até cobrir o nome com a borda, então nada
// fica para fora. As medidas são sempre mm.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import {
  inflar, semFuros, unir, subtrair, intersecao, mover, caixa, area, circulo, elipse, capsula, retangulo,
  poligono, arredondar, escalar, caminhoSvgDaForma, ESCALA, aliviar,
} from '../base/formas2d.js';
import { desenharEnfeite } from './enfeites.js';

export const JEITOS = Object.freeze([
  { id: 'liso', nome: 'Liso' }, { id: 'fofo', nome: 'Fofo' }, { id: 'duplo', nome: 'Duplo', detalhe: 'Contorno do meio' },
  { id: 'sombra', nome: 'Sombra', detalhe: 'Sombra' }, { id: 'costura', nome: 'Costura', detalhe: 'Costura' },
]);
export const FORMATOS = Object.freeze([
  { id: 'contorno', nome: 'Do nome' }, { id: 'capsula', nome: 'Cápsula' }, { id: 'retangulo', nome: 'Retângulo' }, { id: 'coracao', nome: 'Coração' },
  { id: 'oval', nome: 'Oval' }, { id: 'circulo', nome: 'Círculo' }, { id: 'osso', nome: 'Osso' }, { id: 'etiqueta', nome: 'Etiqueta' },
  { id: 'hexagono', nome: 'Hexágono' }, { id: 'faixa', nome: 'Faixa' }, { id: 'nuvem', nome: 'Nuvem' }, { id: 'placa', nome: 'Placa' },
  { id: 'arredondado', nome: 'Redondinho' }, { id: 'orelha', nome: 'Com orelha' }, { id: 'ondinhas', nome: 'Ondinhas' },
]);
/** O jeito tem uma parte na terceira cor? Devolve o nome dela, ou ''. */
export const nomeDoDetalhe = (jeito) => (JEITOS.find((j) => j.id === jeito) || {}).detalhe || '';

/** Avisos de cor: o detalhe some no filamento da base, ou se mistura com as letras. */
export function avisosDoDetalhe({ contorno, filDetalhe, filBase, filLetras }) {
  const nome = nomeDoDetalhe(contorno);
  if (!nome) return [];
  if (filDetalhe === filBase) return [`${nome} no mesmo filamento da base: não vai aparecer em outra cor.`];
  return contorno !== 'costura' && filDetalhe === filLetras ? [`${nome} no mesmo filamento das letras: o nome vai se misturar com o detalhe.`] : [];
}

const PONTO = 0.4; // mm: meia largura do tracinho da costura (2 linhas do bico de 0,4)
const RECUO = 1.2; // mm da beirada até o meio do tracinho
const FINO = 0.2; // mm: o detalhe não tem parte mais fina que o dobro disto (o bico não faz)

const semFiapos = (f) => (f.length ? intersecao(inflar(inflar(f, -FINO), FINO + 0.01), f) : f);
/** Quanto a sombra anda (mm), pela altura das letras. */
const passoDaSombra = (altura) => Math.min(3, Math.max(1, altura * 0.12));
/** Altura do detalhe acima da base: metade das letras, em camadas de 0,2 mm (as letras ficam mais altas). */
export const alturaDoDetalhe = (relevo) => Math.min(relevo, Math.max(0.4, Math.round((relevo * 0.5) / 0.2) * 0.2));

/**
 * O que fica em cima da base antes de ela existir: { cheio, borda, detalhe }.
 * cheio: a forma que a base tem de contornar, com "borda" mm; detalhe: a parte na terceira
 * cor (duplo e sombra; a costura só existe depois da base, em acabarContorno).
 * recuo: mm da beirada já ocupados (a borda colorida), para a costura passar por dentro.
 */
export function prepararContorno(jeito, conteudo, { borda, altura, recuo = 0 }) {
  if (jeito === 'duplo') {
    const cheio = semFuros(inflar(conteudo, Math.max(1.2, borda * 0.72)));
    return { cheio, borda: Math.max(1.2, borda * 0.88), detalhe: semFiapos(subtrair(cheio, conteudo)) };
  }
  if (jeito === 'sombra') {
    // o rastro do nome andando: 1 cópia, 2, 4, 8… (cada volta dobra), a menos de 0,15 mm uma da outra
    const anda = passoDaSombra(altura), voltas = Math.ceil(Math.log2(anda / 0.15 + 1)), passo = anda / (2 ** voltas - 1);
    let cheio = conteudo;
    for (let i = 0; i < voltas; i++) cheio = unir(cheio, mover(cheio, passo * 2 ** i, -passo * 2 ** i));
    return { cheio, borda, detalhe: semFiapos(subtrair(cheio, conteudo)) };
  }
  if (jeito === 'costura') return { cheio: conteudo, borda: Math.max(borda + 1.1, RECUO + PONTO + 0.6) + recuo, detalhe: null };
  return { cheio: conteudo, borda, detalhe: null };
}

/** Pontos a passo igual ao longo dos contornos: [x, y, ângulo] (mm e rad). */
function andar(forma, passo) {
  const saida = [];
  for (const anel of forma) {
    const n = anel.length, trechos = [];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const a = anel[i], b = anel[(i + 1) % n], d = Math.hypot(b.x - a.x, b.y - a.y) / ESCALA;
      if (d) { trechos.push([a, b, d]); total += d; }
    }
    if (!total) continue;
    const k = Math.max(3, Math.round(total / passo));
    let j = 0, antes = 0;
    for (let i = 0; i < k; i++) {
      const s = (i * total) / k;
      while (j < trechos.length - 1 && antes + trechos[j][2] < s) antes += trechos[j++][2];
      const [a, b, d] = trechos[j], t = (s - antes) / d;
      saida.push([(a.x + (b.x - a.x) * t) / ESCALA, (a.y + (b.y - a.y) * t) / ESCALA, Math.atan2(b.y - a.y, b.x - a.x)]);
    }
  }
  return saida;
}

/** O jeito na beirada da base pronta (sem furo nem argola): { base, detalhe }. */
export function acabarContorno(jeito, base, { borda, recuo = 0 }) {
  if (jeito === 'fofo') {
    const r = Math.min(6, Math.max(1.8, borda));
    return { base: semFuros(unir(base, ...andar(inflar(base, -0.4), r * 1.68).map(([x, y]) => circulo(x, y, r)))), detalhe: null };
  }
  if (jeito === 'costura') {
    const m = 0.65; // meio tracinho, sem as pontas redondas
    const pontos = andar(semFuros(inflar(base, -(RECUO + recuo))), 3.2)
      .map(([x, y, a]) => capsula(x - Math.cos(a) * m, y - Math.sin(a) * m, x + Math.cos(a) * m, y + Math.sin(a) * m, PONTO));
    return { base, detalhe: pontos.length ? unir(...pontos) : null };
  }
  return { base, detalhe: null };
}

/**
 * Tira do detalhe o que ficaria perto de um círculo (o furo). Na costura, o tracinho sai
 * inteiro; nos outros, só a parte que encosta.
 */
export function longeDoFuro(jeito, detalhe, x, y, r) {
  if (!detalhe || !detalhe.length) return null;
  const fora = circulo(x, y, r);
  const fica = jeito === 'costura' ? detalhe.filter((p) => !area(intersecao([p], fora))) : semFiapos(subtrair(detalhe, fora));
  return fica.length ? fica : null;
}

// ---------------------------------------------------------------------------
// formatos da base

const ARTIGO = { coracao: 'O coração', circulo: 'O círculo', oval: 'A oval', nuvem: 'A nuvem', osso: 'O osso' };
const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A orelha da etiqueta: o meio dela (o lugar do furo) e o raio. cl: caixa do conteúdo; b: a borda. */
export function orelhaDaBase(cl, b) {
  const R = Math.min(12, Math.max(5, (cl.altura + 2 * b) * 0.29));
  return { x: cl.x0 - b - R * 0.45, y: (cl.y0 + cl.y1) / 2, R };
}

/**
 * A forma da base em volta do conteúdo (letras e enfeite), com b mm de folga; cresce até
 * caber o nome inteiro.
 */
export function formaDaBase(formato, conteudo, b, avisos = []) {
  const cl = caixa(conteudo);
  const L = cl.largura + 2 * b, H = cl.altura + 2 * b;
  const cx = (cl.x0 + cl.x1) / 2, cy = (cl.y0 + cl.y1) / 2;
  const precisa = inflar(conteudo, b - 0.05); // o que a forma tem de cobrir: a borda toda
  const cobre = (forma) => area(subtrair(precisa, forma)) < 0.05;
  /** A menor forma(s), de s = 0 a s = hi, que cobre tudo. */
  const menor = (forma, hi, voltas = 8) => {
    if (cobre(forma(0))) return forma(0);
    let lo = 0;
    for (let i = 0; i < voltas; i++) { const m = (lo + hi) / 2; if (cobre(forma(m))) hi = m; else lo = m; }
    return forma(hi);
  };
  const bloco = (l = L, h = H) => retangulo(cx - l / 2, cy - h / 2, cx + l / 2, cy + h / 2);
  const pontos = (lista) => poligono(lista.flatMap(([x, y]) => [cx + x, cy + y]));
  const CANTOS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const quadrado = () => arredondar(retangulo(cl.x0 - b, cl.y0 - b, cl.x1 + b, cl.y1 + b), Math.min(H * 0.25, 4));
  const x = L / 2, y = H / 2;

  if (formato === 'retangulo') return quadrado();
  if (formato === 'arredondado') {
    const r = Math.min(9, H * 0.3);
    return menor((s) => arredondar(bloco(L + 2 * s, H + 2 * s), r), r);
  }
  if (formato === 'orelha') {
    // retângulo com uma orelha redonda à esquerda (o furo mora nela), as quinas de dentro macias
    const { x: ox, y: oy, R } = orelhaDaBase(cl, b), dobra = R * 0.45, inteira = unir(quadrado(), capsula(ox, oy, cl.x0 - b + 1, oy, R * 0.96), circulo(ox, oy, R));
    return semFuros(unir(inteira, inflar(inflar(inteira, dobra), -dobra)));
  }
  if (formato === 'ondinhas') {
    // meias-luas do mesmo tamanho em toda a volta, com uma redonda em cada canto
    const r = Math.min(10.5, Math.max(2.2, H / 7)), l = L - 1.3 * r, h = H - 1.3 * r;
    const nx = Math.max(1, Math.round(l / (1.5 * r))), ny = Math.max(1, Math.round(h / (1.5 * r))), bolas = [];
    for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) bolas.push(circulo(cx - l / 2 + (i * l) / nx, cy + (s * h) / 2, r));
    for (let j = 1; j < ny; j++) for (const s of [-1, 1]) bolas.push(circulo(cx + (s * l) / 2, cy - h / 2 + (j * h) / ny, r));
    return semFuros(aliviar(unir(bloco(l, h), quadrado(), ...bolas), 0.01)); // (cada bola traz mais de cem pontos)
  }
  if (formato === 'capsula') {
    // as pontas redondas: entram o máximo que der sem cortar as letras das pontas
    const R = H / 2;
    return menor((s) => (L - 2 * R + 2 * s > 0
      ? capsula(cl.x0 - b + R - s, cy, cl.x1 + b - R + s, cy, R)
      : circulo(cx, cy, Math.max(R, L / 2))), R);
  }
  if (formato === 'etiqueta') return arredondar(pontos([[-x, -y], [x, -y], [x, y], [-x, y], [-x - H * 0.42, 0]]), 1.2);
  if (formato === 'hexagono') return arredondar(pontos([[-x, -y], [x, -y], [x + H * 0.42, 0], [x, y], [-x, y], [-x - H * 0.42, 0]]), 1);
  if (formato === 'faixa') {
    const ponta = x + H * 0.55, corte = x + H * 0.2;
    return arredondar(pontos([[-ponta, -y], [ponta, -y], [corte, 0], [ponta, y], [-ponta, y], [-corte, 0]]), 0.8);
  }
  if (formato === 'placa') {
    const r = Math.min(4, Math.max(2, H * 0.16));
    return menor((s) => {
      const l = L + 2 * s, h = H + s;
      return subtrair(bloco(l, h), unir(...CANTOS.map(([i, j]) => circulo(cx + (i * l) / 2, cy + (j * h) / 2, r))));
    }, 2 * r);
  }
  let forma;
  if (formato === 'osso') {
    const r = H * 0.36;
    forma = arredondar(unir(bloco(), circulo(cx - x, cy, r), circulo(cx + x, cy, r), ...CANTOS.map(([i, j]) => circulo(cx + i * (x + r * 0.45), cy + j * (y - r * 0.35), r))), 0.5);
  } else if (formato === 'oval') {
    forma = menor((s) => elipse(cx, cy, x * (1 + 0.6 * s), y * (1 + s)), 1);
  } else if (formato === 'circulo') {
    forma = circulo(cx, cy, Math.max(...precisa.flat().map((q) => Math.hypot(q.x / ESCALA - cx, q.y / ESCALA - cy))) + 0.1);
  } else if (formato === 'nuvem') {
    const volta = arredondar(bloco(L, H * 0.86), H * 0.4);
    forma = semFuros(unir(arredondar(bloco(), Math.min(3, H * 0.2)), ...andar(volta, H * 0.42).map(([px, py], i) => circulo(px, py, H * (0.27 + 0.05 * (i % 2))))));
  } else {
    // coração: o desenho dos enfeites, crescendo até cobrir o nome (o nome um pouco acima do
    // meio, onde o coração é mais largo)
    const modelo = desenharEnfeite('coracao', 100).corpo;
    let melhor = null;
    for (const sobe of [0, 0.06, 0.12]) {
      const coracao = (T) => mover(escalar(modelo, T / 100), cx, cy - sobe * T);
      let lo = Math.max(cl.largura, cl.altura) + 2 * b, hi = lo;
      for (let i = 0; i < 8 && !cobre(coracao(hi)); i++) hi *= 1.6;
      if (!cobre(coracao(hi))) continue;
      for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (cobre(coracao(m))) hi = m; else lo = m; }
      if (!melhor || hi < melhor.T) melhor = { T: hi, forma: coracao(hi) };
    }
    if (!melhor) return quadrado();
    forma = melhor.forma;
  }
  // a forma ficou muito maior que o nome (nome comprido, ou segunda linha larga): avisa
  if (area(forma) > 4.5 * area(inflar(conteudo, b))) {
    const c = caixa(forma), nome = ARTIGO[formato];
    const no = nome.replace(/^O /, 'No ').replace(/^A /, 'Na ');
    avisos.push(`${nome} ficou grande (${fmt(c.largura)} × ${fmt(c.altura)} mm) para caber o nome inteiro. ${no} ficam melhor nomes curtos; se tiver segunda linha, diminua o tamanho dela.`);
  }
  return forma;
}

// ---------------------------------------------------------------------------
// ícones dos botões (a mesma conta da peça, em volta de uma palavra de mentira)

/** { d, miolo } do ícone de um formato ou de um jeito, numa caixa de 40 × 26 centrada. */
export function iconeDoContorno(tipo, id) {
  const nome = unir(...[[-7, 3.2], [0, 2.4], [7, 2.4]].map(([px, h]) => arredondar(retangulo(px - 2.6, -3, px + 2.6, -3 + 2 * h), 0.8)));
  let corpo, miolo = null;
  if (tipo === 'formato') {
    const palavra = id === 'circulo' || id === 'coracao' ? escalar(nome, 0.6) : nome;
    corpo = id === 'contorno' ? semFuros(inflar(nome, 2.2)) : formaDaBase(id, palavra, 1.4);
  } else {
    const p = prepararContorno(id, nome, { borda: 2.4, altura: 14 });
    const a = acabarContorno(id, semFuros(inflar(p.cheio, p.borda)), { borda: 2.4 });
    corpo = subtrair(a.base, nome);
    miolo = p.detalhe || a.detalhe;
  }
  const c = caixa(corpo), f = Math.min(1.3, 38 / c.largura, 24 / c.altura);
  const dx = -(c.x0 + c.x1) / 2, dy = -(c.y0 + c.y1) / 2;
  const d = (g) => caminhoSvgDaForma(escalar(mover(g, dx, dy), f));
  return { d: d(corpo), miolo: miolo ? d(miolo) : '' };
}
