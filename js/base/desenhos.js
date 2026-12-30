// Desenhos simples (flor, coração, estrela, lua…), feitos aqui mesmo, sem tirar de outro
// site. Servem aos enfeites do Balcão (js/balcao/enfeites.js) e às formas de contorno da aba
// Criar da Oficina (js/base/formas3d/). Usam o Clipper2, registrado como 'clipper'.
//
// Cada desenho: { corpo, miolo (um detalhe por dentro) ou null, furo (o ponto bom para um
// furo) ou null }, em mm, centrado em (0, 0), com o lado maior do corpo igual ao pedido.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import {
  circulo, retangulo, capsula, elipse, poligono, unir, subtrair, intersecao, inflar,
  caixa, mover, escalar, arredondar,
} from './formas2d.js';

// Desenhos em "unidades" (a forma inteira cabe mais ou menos em 1 × 1); T = mm por unidade.
export const DESENHOS = Object.freeze({
  flor(T) {
    const petalas = [];
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + (2 * Math.PI * k) / 5;
      petalas.push(circulo(0.3 * T * Math.cos(a), 0.3 * T * Math.sin(a), 0.24 * T));
    }
    return { corpo: unir(...petalas, circulo(0, 0, 0.26 * T)), miolo: circulo(0, 0, 0.14 * T), furo: [0, 0] };
  },
  coracao(T) {
    const pts = [];
    for (let k = 0; k < 160; k++) {
      const t = (2 * Math.PI * k) / 160;
      pts.push((16 * Math.sin(t) ** 3 * T) / 34, ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * T) / 34);
    }
    return { corpo: poligono(pts), miolo: null, furo: [0, 0.05 * T] };
  },
  estrela(T) {
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const a = Math.PI / 2 + (Math.PI * k) / 5;
      const r = (k % 2 ? 0.235 : 0.5) * T;
      pts.push(r * Math.cos(a), r * Math.sin(a));
    }
    return { corpo: poligono(pts), miolo: null, furo: [0, 0], arredondar: 0.035 };
  },
  borboleta(T) {
    const asas = [
      elipse(-0.26 * T, 0.13 * T, 0.25 * T, 0.18 * T, 35), elipse(0.26 * T, 0.13 * T, 0.25 * T, 0.18 * T, -35),
      elipse(-0.18 * T, -0.17 * T, 0.17 * T, 0.12 * T, -30), elipse(0.18 * T, -0.17 * T, 0.17 * T, 0.12 * T, 30),
    ];
    const recheio = elipse(0, -0.03 * T, 0.2 * T, 0.2 * T); // fecha os vãos entre as asas, junto do corpo
    const corpo = capsula(0, -0.3 * T, 0, 0.22 * T, 0.065 * T);
    const antenas = [capsula(0, 0.2 * T, -0.13 * T, 0.42 * T, 0.035 * T), capsula(0, 0.2 * T, 0.13 * T, 0.42 * T, 0.035 * T)];
    return { corpo: unir(...asas, recheio, corpo, ...antenas), miolo: inflar(corpo, -0.015 * T), furo: null };
  },
  laco(T) {
    const lacadas = [elipse(-0.24 * T, 0.05 * T, 0.25 * T, 0.16 * T, 22), elipse(0.24 * T, 0.05 * T, 0.25 * T, 0.16 * T, -22)];
    const fitas = [capsula(-0.04 * T, 0, -0.2 * T, -0.34 * T, 0.07 * T), capsula(0.04 * T, 0, 0.2 * T, -0.34 * T, 0.07 * T)];
    const no = circulo(0, 0.02 * T, 0.13 * T);
    return { corpo: unir(...lacadas, ...fitas, no), miolo: circulo(0, 0.02 * T, 0.11 * T), furo: [0, 0.02 * T] };
  },
  coroa(T) {
    const base = poligono([-0.5, -0.3, 0.5, -0.3, 0.5, 0.22, 0.25, 0.0, 0, 0.3, -0.25, 0.0, -0.5, 0.22].map((v) => v * T));
    const bolinhas = [circulo(-0.5 * T, 0.24 * T, 0.07 * T), circulo(0, 0.32 * T, 0.07 * T), circulo(0.5 * T, 0.24 * T, 0.07 * T)];
    const joias = [circulo(-0.27 * T, -0.17 * T, 0.06 * T), circulo(0.27 * T, -0.17 * T, 0.06 * T)];
    return { corpo: unir(base, ...bolinhas), miolo: unir(...joias), furo: [0, -0.13 * T], arredondar: 0.025 };
  },
  lua(T) {
    return { corpo: subtrair(circulo(0, 0, 0.5 * T), circulo(0.22 * T, 0.13 * T, 0.41 * T)), miolo: null, furo: null, arredondar: 0.02 };
  },
  nuvem(T) {
    const bolas = [circulo(-0.3 * T, -0.06 * T, 0.18 * T), circulo(-0.08 * T, 0.08 * T, 0.25 * T), circulo(0.2 * T, 0.03 * T, 0.21 * T), circulo(0.38 * T, -0.08 * T, 0.13 * T)];
    const fundo = capsula(-0.32 * T, -0.12 * T, 0.38 * T, -0.12 * T, 0.09 * T);
    return { corpo: unir(...bolas, fundo), miolo: null, furo: [-0.04 * T, -0.02 * T], arredondar: 0.03 };
  },
  cruz(T) {
    return { corpo: unir(retangulo(-0.11 * T, -0.5 * T, 0.11 * T, 0.5 * T), retangulo(-0.34 * T, 0.07 * T, 0.34 * T, 0.29 * T)), miolo: null, furo: null, arredondar: 0.02 };
  },
  joaninha(T) {
    const lados = (f) => [f(-1), f(1)];
    const corpo = circulo(0, -0.1 * T, 0.38 * T), cabeca = elipse(0, 0.3 * T, 0.19 * T, 0.14 * T);
    const patas = lados((s) => unir(capsula(s * 0.3 * T, -0.1 * T, s * 0.5 * T, -0.1 * T, 0.045 * T), capsula(s * 0.3 * T, 0.02 * T, s * 0.42 * T, 0.16 * T, 0.045 * T), capsula(s * 0.3 * T, -0.22 * T, s * 0.42 * T, -0.36 * T, 0.045 * T)));
    const antenas = lados((s) => unir(capsula(s * 0.06 * T, 0.36 * T, s * 0.17 * T, 0.49 * T, 0.035 * T), circulo(s * 0.17 * T, 0.49 * T, 0.055 * T)));
    // o miolo: a risca das asas e as pintas
    const pintas = lados((s) => unir(circulo(s * 0.18 * T, 0.03 * T, 0.075 * T), circulo(s * 0.2 * T, -0.22 * T, 0.075 * T)));
    return { corpo: unir(corpo, cabeca, ...patas, ...antenas), miolo: unir(retangulo(-0.03 * T, -0.44 * T, 0.03 * T, 0.2 * T), ...pintas), furo: null };
  },
  raio(T) {
    return { corpo: poligono([0.08, 0.5, -0.3, -0.06, -0.04, -0.06, -0.12, -0.5, 0.3, 0.12, 0.04, 0.12, 0.2, 0.5].map((v) => v * T)), miolo: null, furo: null, arredondar: 0.02 };
  },
  casa(T) {
    const corpo = poligono([-0.36, -0.42, 0.36, -0.42, 0.36, 0.04, 0.5, 0.04, 0, 0.48, -0.5, 0.04, -0.36, 0.04].map((v) => v * T));
    return { corpo, miolo: unir(retangulo(-0.1 * T, -0.42 * T, 0.1 * T, -0.12 * T), circulo(0, 0.14 * T, 0.08 * T)), furo: null, arredondar: 0.02 };
  },
  arvore(T) {
    const andar = (y, l, h) => poligono([-l, y, l, y, 0, y + h].map((v) => v * T));
    return { corpo: unir(andar(-0.32, 0.4, 0.4), andar(-0.08, 0.32, 0.36), andar(0.14, 0.23, 0.36), retangulo(-0.08 * T, -0.5 * T, 0.08 * T, -0.3 * T)), miolo: null, furo: null, arredondar: 0.02 };
  },
  gota(T) {
    const pts = [[0, 0.5]];
    for (let g = 32; g >= -212; g -= 4) pts.push([0.33 * Math.cos((g * Math.PI) / 180), -0.17 + 0.33 * Math.sin((g * Math.PI) / 180)]);
    return { corpo: poligono(pts.flatMap(([x, y]) => [x * T, y * T])), miolo: null, furo: [0, -0.17 * T], arredondar: 0.02 };
  },
  seta(T) {
    return { corpo: poligono([-0.5, -0.13, 0.04, -0.13, 0.04, -0.36, 0.5, 0, 0.04, 0.36, 0.04, 0.13, -0.5, 0.13].map((v) => v * T)), miolo: null, furo: null, arredondar: 0.02 };
  },
  losango(T) {
    return { corpo: poligono([0, 0.5, 0.36, 0, 0, -0.5, -0.36, 0].map((v) => v * T)), miolo: null, furo: [0, 0], arredondar: 0.02 };
  },
  tulipa(T) {
    // uma pétala (ou folha): duas pontas e a barriga, a sobra comum de dois círculos
    const petala = (x0, y0, x1, y1, barriga) => {
      const dx = (x1 - x0) / 2, dy = (y1 - y0) / 2, m = Math.hypot(dx, dy), r = (m * m + barriga * barriga) / (2 * barriga), k = (r - barriga) / m;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      return intersecao(circulo((cx - dy * k) * T, (cy + dx * k) * T, r * T), circulo((cx + dy * k) * T, (cy - dx * k) * T, r * T));
    };
    const meio = petala(0, -0.12, 0, 0.5, 0.13), lado = (s) => subtrair(petala(s * 0.02, -0.12, s * 0.21, 0.44, 0.15), meio), folha = (s) => petala(0, -0.5, s * 0.36, -0.12, 0.095);
    const campos = [meio, lado(-1), lado(1), folha(-1), folha(1)], traco = 0.035 * T, haste = capsula(0, -0.1 * T, 0, -0.48 * T, traco);
    // o miolo é o branco de dentro das pétalas e das folhas: sem ele, sobra a tulipa só no traço
    return { corpo: unir(...campos.map((c) => inflar(c, traco)), haste), miolo: subtrair(unir(...campos.map((c) => inflar(c, -traco))), haste), furo: null };
  },
  bola(T) {
    const pontas = (r, n, a0) => Array.from({ length: n }, (_, k) => { const a = a0 + (2 * Math.PI * k) / n; return [r * Math.cos(a) * T, r * Math.sin(a) * T]; });
    const meio = poligono(pontas(0.17, 5, Math.PI / 2).flat()), fora = pontas(0.5, 5, Math.PI / 2).map(([x, y]) => circulo(x, y, 0.13 * T));
    const riscos = pontas(0.12, 5, Math.PI / 2).map(([x, y]) => capsula(x, y, x * 4, y * 4, 0.022 * T));
    return { corpo: circulo(0, 0, 0.5 * T), miolo: unir(meio, ...fora, ...riscos), furo: null };
  },
  capelo(T) {
    const chapeu = poligono([0, 0.36, 0.5, 0.12, 0, -0.12, -0.5, 0.12].map((v) => v * T));
    const touca = poligono([-0.27, 0.02, 0.27, 0.02, 0.27, -0.2, 0.12, -0.28, -0.12, -0.28, -0.27, -0.2].map((v) => v * T));
    const fita = unir(capsula(0, 0.12 * T, 0.41 * T, 0.03 * T, 0.022 * T), capsula(0.41 * T, 0.03 * T, 0.41 * T, -0.22 * T, 0.03 * T), elipse(0.41 * T, -0.27 * T, 0.055 * T, 0.09 * T));
    return { corpo: unir(chapeu, touca, inflar(fita, 0.012 * T)), miolo: fita, furo: null };
  },
  musica(T) {
    const cabeca = (x, y) => elipse(x, y, 0.16 * T, 0.115 * T, 20);
    const viga = poligono([-0.2, 0.34, 0.36, 0.48, 0.36, 0.3, -0.2, 0.16].map((v) => v * T));
    return { corpo: unir(cabeca(-0.27 * T, -0.36 * T), cabeca(0.23 * T, -0.24 * T), retangulo(-0.2 * T, -0.36 * T, -0.12 * T, 0.32 * T), retangulo(0.28 * T, -0.24 * T, 0.36 * T, 0.44 * T), viga), miolo: null, furo: null };
  },
  dente(T) {
    const coroa = unir(elipse(-0.17 * T, 0.2 * T, 0.23 * T, 0.26 * T), elipse(0.17 * T, 0.2 * T, 0.23 * T, 0.26 * T), retangulo(-0.34 * T, -0.05 * T, 0.34 * T, 0.2 * T));
    const raiz = (s) => poligono([s * 0.36, 0, s * 0.02, 0, s * 0.06, -0.16, s * 0.14, -0.46, s * 0.25, -0.46, s * 0.32, -0.2].map((v) => v * T));
    return { corpo: unir(coroa, raiz(-1), raiz(1)), miolo: null, furo: null, arredondar: 0.03 };
  },
  patinha(T) {
    const almofada = unir(elipse(0, -0.17 * T, 0.25 * T, 0.19 * T), elipse(-0.12 * T, -0.08 * T, 0.12 * T, 0.11 * T), elipse(0.12 * T, -0.08 * T, 0.12 * T, 0.11 * T));
    const dedos = [
      elipse(-0.33 * T, 0.1 * T, 0.1 * T, 0.13 * T, 25), elipse(-0.12 * T, 0.27 * T, 0.1 * T, 0.13 * T, 8),
      elipse(0.12 * T, 0.27 * T, 0.1 * T, 0.13 * T, -8), elipse(0.33 * T, 0.1 * T, 0.1 * T, 0.13 * T, -25),
    ];
    return { corpo: unir(almofada, ...dedos), miolo: null, furo: null };
  },
});

/**
 * Desenha a forma: { corpo, miolo, furo: { x, y } | null }, centrado em (0, 0), com o lado
 * maior igual a "tamanho" (mm).
 */
export function desenhar(id, tamanho) {
  const fazer = DESENHOS[id];
  if (!fazer) throw new Error(`Não conheço o desenho "${id}".`);
  const d = fazer(100);
  const c = caixa(d.corpo);
  const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const f = tamanho / Math.max(c.largura, c.altura);
  const ajustar = (forma) => (forma ? escalar(mover(forma, -cx, -cy), f) : null);
  let corpo = ajustar(d.corpo);
  let miolo = ajustar(d.miolo);
  let furo = d.furo ? { x: (d.furo[0] - cx) * f, y: (d.furo[1] - cy) * f } : null;
  if (d.arredondar) {
    // arredondar come um pouco das pontas: volta ao tamanho pedido
    corpo = arredondar(corpo, d.arredondar * tamanho);
    const c2 = caixa(corpo);
    const cx2 = (c2.x0 + c2.x1) / 2, cy2 = (c2.y0 + c2.y1) / 2;
    const f2 = tamanho / Math.max(c2.largura, c2.altura);
    corpo = escalar(mover(corpo, -cx2, -cy2), f2);
    if (miolo) miolo = escalar(mover(miolo, -cx2, -cy2), f2);
    if (furo) furo = { x: (furo.x - cx2) * f2, y: (furo.y - cy2) * f2 };
  }
  if (miolo) miolo = intersecao(miolo, corpo);
  return { corpo, miolo: miolo && miolo.length ? miolo : null, furo };
}
