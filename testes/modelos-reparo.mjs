// Modelos de teste do conserto da malha (etapa 1.11a): peças "estragadas" de propósito,
// imitando os defeitos dos modelos do Meshy e do Tripo (furos, faces viradas, peça do
// avesso, oca, sem fundo, pontos repetidos, pedaços soltos, arestas em leque e peça
// cortada em pedaços no lugar errado).
import { criarMalha } from '../js/base/malha.js';
import { atualizarResumo } from '../js/base/pintura.js';
import { folha, pintarPorRegiao } from '../js/base/io/pintura-bambu.js';
import { esferaFechada } from './modelos-recorte.mjs';

/** Cubo fechado subdividido (n × n quadrados por face), lado L, canto em "origem". Triângulos para fora. */
export function cuboGrade(L = 20, n = 6, origem = [0, 0, 0]) {
  const pos = [], idx = [];
  const mapa = new Map();
  const ponto = (x, y, z) => {
    const k = `${x},${y},${z}`;
    let v = mapa.get(k);
    if (v === undefined) {
      v = pos.length / 3;
      mapa.set(k, v);
      pos.push(origem[0] + (x * L) / n, origem[1] + (y * L) / n, origem[2] + (z * L) / n);
    }
    return v;
  };
  // cada face: (eixo fixo, valor, eixos u e v, normal para fora)
  const faces = [
    [2, 0, 1, 0, -1], [2, n, 0, 1, 1], // baixo, cima
    [1, 0, 0, 2, -1], [1, n, 2, 0, 1], // frente, trás
    [0, 0, 2, 1, -1], [0, n, 1, 2, 1], // esquerda, direita
  ];
  for (const [fixo, valor, eu, ev] of faces) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const c = (a, b) => {
          const p = [0, 0, 0];
          p[fixo] = valor; p[eu] = a; p[ev] = b;
          return ponto(p[0], p[1], p[2]);
        };
        const a = c(i, j), b = c(i + 1, j), d = c(i + 1, j + 1), e = c(i, j + 1);
        idx.push(a, b, d, a, d, e);
      }
    }
  }
  // orientação: confere pela normal do primeiro triângulo de cada face e acerta para fora
  const P = pos, T = idx;
  const centro = [origem[0] + L / 2, origem[1] + L / 2, origem[2] + L / 2];
  for (let t = 0; t < T.length / 3; t++) {
    const [a, b, c] = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]];
    const u = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
    const v = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const g = [(P[a * 3] + P[b * 3] + P[c * 3]) / 3 - centro[0], (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3 - centro[1], (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3 - centro[2]];
    if (nn[0] * g[0] + nn[1] * g[1] + nn[2] * g[2] < 0) { T[t * 3 + 1] = c; T[t * 3 + 2] = b; }
  }
  return { posicoes: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** Uma peça só (um objeto, uma parte) a partir de posições e índices. */
export function peca(geo, nome = 'Peça', extrusora = 1) {
  const m = criarMalha({ posicoes: geo.posicoes, indices: geo.indices, objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: geo.indices.length / 3, extrusora }] });
  m.filamentos = [{ cor: '#FFFFFF', tipo: 'PLA' }, { cor: '#1B2A6B', tipo: 'PLA' }, { cor: '#D81E1E', tipo: 'PLA' }];
  return m;
}

/** Junta várias geometrias numa malha, cada uma um objeto (pedaços do gerador). */
export function juntarObjetos(lista) {
  let nP = 0, nI = 0;
  for (const { geo } of lista) { nP += geo.posicoes.length; nI += geo.indices.length; }
  const posicoes = new Float32Array(nP), indices = new Uint32Array(nI);
  const objetos = [];
  let oP = 0, oI = 0;
  for (const { geo, nome, extrusora = 1 } of lista) {
    posicoes.set(geo.posicoes, oP);
    for (let i = 0; i < geo.indices.length; i++) indices[oI + i] = geo.indices[i] + oP / 3;
    objetos.push({ nome, primeiroTriangulo: oI / 3, numTriangulos: geo.indices.length / 3, extrusora });
    oP += geo.posicoes.length;
    oI += geo.indices.length;
  }
  const m = criarMalha({ posicoes, indices, objetos });
  m.filamentos = [{ cor: '#FFFFFF', tipo: 'PLA' }, { cor: '#1B2A6B', tipo: 'PLA' }, { cor: '#D81E1E', tipo: 'PLA' }];
  return m;
}

/** Tira triângulos (lista de índices de triângulo). */
export function semTriangulos(geo, tirar) {
  const fora = new Set(tirar);
  const idx = [];
  for (let t = 0; t < geo.indices.length / 3; t++) if (!fora.has(t)) idx.push(geo.indices[t * 3], geo.indices[t * 3 + 1], geo.indices[t * 3 + 2]);
  return { posicoes: geo.posicoes, indices: new Uint32Array(idx) };
}

/** Vira triângulos (troca dois cantos). */
export function virados(geo, lista) {
  const indices = geo.indices.slice();
  for (const t of lista) { const b = indices[t * 3 + 1]; indices[t * 3 + 1] = indices[t * 3 + 2]; indices[t * 3 + 2] = b; }
  return { posicoes: geo.posicoes, indices };
}

/** Desfaz o compartilhamento dos pontos (cada triângulo com os seus: "sopa de triângulos", como STL). */
export function soltarPontos(geo) {
  const n = geo.indices.length;
  const posicoes = new Float32Array(n * 3), indices = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const v = geo.indices[i];
    posicoes[i * 3] = geo.posicoes[v * 3]; posicoes[i * 3 + 1] = geo.posicoes[v * 3 + 1]; posicoes[i * 3 + 2] = geo.posicoes[v * 3 + 2];
    indices[i] = i;
  }
  return { posicoes, indices };
}

/** Triângulos cujo centro cumpre "teste(x, y, z)". */
export function triangulosOnde(geo, teste) {
  const r = [];
  const P = geo.posicoes, I = geo.indices;
  for (let t = 0; t < I.length / 3; t++) {
    let x = 0, y = 0, z = 0;
    for (let c = 0; c < 3; c++) { const v = I[t * 3 + c] * 3; x += P[v]; y += P[v + 1]; z += P[v + 2]; }
    if (teste(x / 3, y / 3, z / 3)) r.push(t);
  }
  return r;
}

/** Junta duas geometrias numa só (mesma parte). */
export function somar(a, b) {
  const posicoes = new Float32Array(a.posicoes.length + b.posicoes.length);
  posicoes.set(a.posicoes, 0);
  posicoes.set(b.posicoes, a.posicoes.length);
  const indices = new Uint32Array(a.indices.length + b.indices.length);
  indices.set(a.indices, 0);
  const d = a.posicoes.length / 3;
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = b.indices[i] + d;
  return { posicoes, indices };
}

/** Esfera (Float32) de raio r e centro c. */
export function bola(r = 10, c = [0, 0, 10], seg = 32, aneis = 20) {
  const g = esferaFechada(r, seg, aneis, null, c);
  return { posicoes: new Float32Array(g.posicoes), indices: g.indices };
}

// ---------- os casos ----------

/** Cubo com 3 furos pequenos (um, dois e quatro quadradinhos) e o fundo inteiro aberto ("sem fundo"). */
export function cuboComFuros({ semFundo = false } = {}) {
  const g = cuboGrade(24, 6);
  const tirar = [
    ...triangulosOnde(g, (x, y, z) => z > 23.9 && x > 8 && x < 12 && y > 8 && y < 12), // furo de um quadrado no topo
    ...triangulosOnde(g, (x, y, z) => x > 23.9 && y > 4 && y < 12 && z > 8 && z < 12), // dois quadrados na direita
    ...triangulosOnde(g, (x, y, z) => y < 0.1 && x > 8 && x < 16 && z > 8 && z < 16), // quatro quadrados na frente
    ...(semFundo ? triangulosOnde(g, (x, y, z) => z < 0.1) : []),
  ];
  return peca(semTriangulos(g, tirar), semFundo ? 'Sem fundo' : 'Cubo com furos');
}

/** Cubo com faces viradas (uma mancha de 10 triângulos). */
export function cuboComViradas() {
  const g = cuboGrade(20, 6);
  const lista = triangulosOnde(g, (x, y, z) => z > 19.9 && x < 7 && y < 7).slice(0, 10);
  return { malha: peca(virados(g, lista), 'Faces viradas'), viradas: lista };
}

/** Bola do avesso (todas as faces para dentro). */
export function bolaDoAvesso() {
  const g = bola(10);
  return peca(virados(g, Array.from({ length: g.indices.length / 3 }, (_, t) => t)), 'Do avesso');
}

/** Bola oca: casca de fora e a de dentro (parede por dentro), como os modelos ocos. */
export function bolaOca() {
  const fora = bola(12, [0, 0, 12]);
  const dentro = bola(10, [0, 0, 12], 28, 16);
  // a de dentro virada para dentro (casca oca "certa"): a parede da peça oca
  return peca(somar(fora, virados(dentro, Array.from({ length: dentro.indices.length / 3 }, (_, t) => t))), 'Oca');
}

/** Cubo em "sopa de triângulos" (pontos repetidos), com dois triângulos repetidos e um achatado. */
export function cuboSopa() {
  const g = soltarPontos(cuboGrade(20, 4));
  const n = g.indices.length / 3;
  const extra = [g.indices[0], g.indices[1], g.indices[2], g.indices[3], g.indices[4], g.indices[5], g.indices[6], g.indices[6], g.indices[7]];
  const indices = new Uint32Array(g.indices.length + extra.length);
  indices.set(g.indices, 0);
  indices.set(extra, g.indices.length);
  return { malha: peca({ posicoes: g.posicoes, indices }, 'Sopa'), triangulosBons: n };
}

/** Cubo com sujeira: um triangulinho solto e uma bolinha minúscula longe. */
export function cuboComSujeira() {
  const g = cuboGrade(20, 4);
  const lixo = { posicoes: new Float32Array([30, 0, 0, 30.3, 0, 0, 30, 0.3, 0]), indices: new Uint32Array([0, 1, 2]) };
  const bolinha = bola(0.4, [40, 5, 5], 8, 6);
  return peca(somar(somar(g, lixo), bolinha), 'Com sujeira');
}

/** Dois cubos que dividem uma aresta (a aresta fica com 4 faces: "leque"). */
export function cubosEmLeque() {
  const a = cuboGrade(10, 2, [0, 0, 0]);
  const b = cuboGrade(10, 2, [10, 10, 0]);
  const m = somar(a, b);
  // solda os pontos iguais (a aresta x = 10, y = 10 vira comum)
  const P = m.posicoes, mapa = new Map(), novo = new Uint32Array(P.length / 3);
  const pos = [];
  for (let v = 0; v < P.length / 3; v++) {
    const k = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`;
    let w = mapa.get(k);
    if (w === undefined) { w = pos.length / 3; mapa.set(k, w); pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
    novo[v] = w;
  }
  const indices = m.indices.map((v) => novo[v]);
  return peca({ posicoes: new Float32Array(pos), indices }, 'Leque');
}

/**
 * Bola cortada pelo gerador em 3 objetos (as bordas se encostam, sem pontos em comum),
 * o de cima em outra cor; e um "olho" (bola pequena fechada) que entra na cabeça.
 */
export function bolaEmPedacos() {
  const g = soltarPontos(bola(12, [0, 0, 12], 32, 20));
  const pedaco = (teste) => {
    const lista = triangulosOnde(g, teste);
    const idx = new Uint32Array(lista.length * 3);
    lista.forEach((t, i) => { idx[i * 3] = g.indices[t * 3]; idx[i * 3 + 1] = g.indices[t * 3 + 1]; idx[i * 3 + 2] = g.indices[t * 3 + 2]; });
    return compactar({ posicoes: g.posicoes, indices: idx });
  };
  const baixo = pedaco((x, y, z) => z < 8);
  const meio = pedaco((x, y, z) => z >= 8 && z < 17);
  const cima = pedaco((x, y, z) => z >= 17);
  const olho = bola(2, [0, -11, 14], 12, 8);
  return juntarObjetos([
    { geo: meio, nome: 'Meio' },
    { geo: baixo, nome: 'Baixo' },
    { geo: cima, nome: 'Cima', extrusora: 2 },
    { geo: olho, nome: 'Olho', extrusora: 3 },
  ]);
}

/** Tira os pontos que nenhum triângulo usa. */
export function compactar(geo) {
  const novo = new Int32Array(geo.posicoes.length / 3).fill(-1);
  const pos = [];
  const indices = new Uint32Array(geo.indices.length);
  for (let i = 0; i < geo.indices.length; i++) {
    const v = geo.indices[i];
    if (novo[v] < 0) { novo[v] = pos.length / 3; pos.push(geo.posicoes[v * 3], geo.posicoes[v * 3 + 1], geo.posicoes[v * 3 + 2]); }
    indices[i] = novo[v];
  }
  return { posicoes: new Float32Array(pos), indices };
}

/**
 * Cubo pintado (pintura do Bambu): o topo na cor 2, metade da frente na cor 3 em
 * pintura fina (árvore subdividida); com uma mancha de faces viradas e um furo na lateral.
 */
export function cuboPintadoEstragado() {
  const g = cuboGrade(24, 6);
  const tirar = triangulosOnde(g, (x, y, z) => x > 23.9 && y > 8 && y < 12 && z > 8 && z < 12);
  const vir = triangulosOnde(g, (x, y, z) => z > 23.9 && x < 8 && y < 8);
  const geo = semTriangulos(virados(g, vir), tirar);
  const m = peca(geo, 'Pintado');
  const P = m.posicoes, I = m.indices, n = I.length / 3;
  const cods = [], ini = [0];
  for (let t = 0; t < n; t++) {
    let x = 0, y = 0, z = 0;
    for (let c = 0; c < 3; c++) { const v = I[t * 3 + c] * 3; x += P[v]; y += P[v + 1]; z += P[v + 2]; }
    x /= 3; y /= 3; z /= 3;
    let c = [];
    if (z > 23.9) c = folha(2);
    // pintura fina (árvore subdividida): a fronteira x = 6 passa pelo meio dos triângulos
    else if (y < 0.1) {
      const Q = [0, 1, 2].map((k) => [P[I[t * 3 + k] * 3], P[I[t * 3 + k] * 3 + 1], P[I[t * 3 + k] * 3 + 2]]);
      c = pintarPorRegiao(Q[0], Q[1], Q[2], (px) => (px < 6 ? 3 : 0), 4);
    }
    cods.push(...c);
    ini.push(cods.length);
  }
  m.pinturaCor = { codigos: Uint8Array.from(cods), inicio: Uint32Array.from(ini) };
  atualizarResumo(m);
  return m;
}

/**
 * Capa (folha): meio cilindro aberto, uma pele só (raio 15, altura 30), com a normal
 * para fora; e a mesma capa junto de uma bola fechada (o corpo) como outro objeto.
 */
export function capa(r = 15, h = 30, seg = 24, aneis = 12, centro = [0, 0, 0]) {
  const pos = [], idx = [];
  for (let k = 0; k <= aneis; k++) {
    for (let s = 0; s <= seg; s++) {
      const a = Math.PI * (s / seg); // meia volta
      pos.push(centro[0] + r * Math.cos(a), centro[1] + r * Math.sin(a), centro[2] + (h * k) / aneis);
    }
  }
  const v = (k, s) => k * (seg + 1) + s;
  for (let k = 0; k < aneis; k++) {
    for (let s = 0; s < seg; s++) idx.push(v(k, s), v(k, s + 1), v(k + 1, s + 1), v(k, s), v(k + 1, s + 1), v(k + 1, s));
  }
  return { posicoes: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** Folha plana (quadrado de lado L, n × n), normal para +Z, a "z" de altura. */
export function folhaPlana(L = 20, n = 8, z = 5) {
  const pos = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push((L * i) / n, (L * j) / n, z);
  const v = (i, j) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) idx.push(v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j), v(i + 1, j + 1), v(i, j + 1));
  return { posicoes: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/**
 * Boneco picado pelo gerador em objetos: cabeça (bola), dois olhos (bolinhas fechadas
 * que entram na cabeça, outro filamento), um chapéu que encosta no topo, um fragmento
 * aberto (pedaço de pele) grudado na cabeça e uma peça solta longe (fica sozinha).
 */
export function bonecoPicado() {
  const cabeca = bola(12, [0, 0, 12], 32, 20);
  const olhoE = bola(2, [-4, -11, 14], 12, 8);
  const olhoD = bola(2, [4, -11, 14], 12, 8);
  const chapeu = (() => { const g = cuboGrade(10, 2, [-5, -5, 24]); return g; })();
  // fragmento: dois triângulos encostados na pele da cabeça (abertos)
  const P = cabeca.posicoes, I = cabeca.indices;
  const t0 = 40;
  const p = [0, 1, 2].map((k) => [P[I[t0 * 3 + k] * 3], P[I[t0 * 3 + k] * 3 + 1], P[I[t0 * 3 + k] * 3 + 2]]);
  const fragmento = { posicoes: new Float32Array([...p[0], ...p[1], ...p[2]].map((x, i) => x * (i % 3 === 2 ? 1 : 1.002))), indices: new Uint32Array([0, 1, 2]) };
  const solta = cuboGrade(8, 2, [40, 0, 0]);
  return juntarObjetos([
    { geo: cabeca, nome: 'Cabeça' },
    { geo: olhoE, nome: 'Olho E', extrusora: 3 },
    { geo: olhoD, nome: 'Olho D', extrusora: 3 },
    { geo: chapeu, nome: 'Chapéu', extrusora: 2 },
    { geo: fragmento, nome: 'Fragmento', extrusora: 2 },
    { geo: solta, nome: 'Base solta' },
  ]);
}

/**
 * Pote com uma bacia rasa em cima (etapa 2.9c): como a cintura de um short do Tripo,
 * onde a perna encaixa. Superfície de revolução fechada: fundo, parede, aba em cima,
 * parede da bacia (fundo mm) e o fundo da bacia, abaulado para baixo (cai mais
 * `cai` mm no meio), como nas peças do Tripo. Medidas em mm.
 */
export function pote(raio = 20, altura = 30, borda = 4, fundo = 2, cai = 4, seg = 64) {
  const ri = raio - borda;
  const perfil = [[0, 0]];
  for (let r = 2; r <= raio; r += 2) perfil.push([r, 0]);
  for (let z = 2; z <= altura; z += 2) perfil.push([raio, z]);
  for (let r = raio - 1; r >= ri; r -= 1) perfil.push([r, altura]);
  perfil.push([ri, altura - fundo / 2], [ri, altura - fundo]);
  for (let r = ri - 1; r >= 1; r -= 1) perfil.push([r, altura - fundo - cai * (1 - (r / ri) ** 2)]);
  perfil.push([0, altura - fundo - cai]);
  // anéis (os polos são um ponto só)
  const pos = [], idx = [], anel = [];
  for (const [r, z] of perfil) {
    if (r === 0) { anel.push([pos.length / 3]); pos.push(0, 0, z); continue; }
    const ids = [];
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      ids.push(pos.length / 3);
      pos.push(r * Math.cos(a), r * Math.sin(a), z);
    }
    anel.push(ids);
  }
  for (let i = 0; i + 1 < anel.length; i++) {
    const A = anel[i], B = anel[i + 1];
    for (let s = 0; s < seg; s++) {
      const s1 = (s + 1) % seg;
      if (A.length === 1) idx.push(A[0], B[s1], B[s]);
      else if (B.length === 1) idx.push(A[s], A[s1], B[0]);
      else idx.push(A[s], A[s1], B[s1], A[s], B[s1], B[s]);
    }
  }
  const g = { posicoes: new Float32Array(pos), indices: new Uint32Array(idx) };
  // lado de fora para fora (volume positivo)
  let v = 0;
  const P = g.posicoes, I = g.indices;
  for (let t = 0; t < I.length / 3; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  if (v < 0) for (let t = 0; t < I.length / 3; t++) { const x = I[t * 3 + 1]; I[t * 3 + 1] = I[t * 3 + 2]; I[t * 3 + 2] = x; }
  return g;
}
