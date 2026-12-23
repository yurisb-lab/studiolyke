// A cor lida direto da imagem original (etapa 3.3a), para transformar em filamentos.
//
// Depois de simplificar, a malha só guarda a cor dos cantos dos triângulos, e o desenho
// pequeno (um olho) encolhe ou some. Aqui a cor volta a ser lida na imagem do arquivo:
//   1. cada parte sabe onde estava no arquivo (base/lugar-da-imagem.js); por amostras,
//      confere-se que a superfície e as cores de agora batem com as de lá;
//   2. a malha é dividida (só para a conta) onde a imagem muda, até LADO_MIN mm, e cada
//      canto recebe a cor do ponto mais perto na superfície do arquivo;
//   3. quem chama agrupa as cores nessa malha fina e junta os pedaços na árvore de pintura
//      do triângulo de verdade: a malha da peça não muda.
// Ponto sem superfície por perto (a tampa de um corte) fica com a cor que a malha já tinha.
//
// imagens = { fonte: { posicoes, indices, cores, tex, uv, texturas } } (leitores com soImagem)

import { ArrayCrescente } from '../../base/malha.js';
import { LINEAR, paraSrgb } from '../../base/cor-suave.js';
import { amostrar, dividir } from '../../base/textura.js';
import { inversa } from '../../base/pecas.js';
import { lugarDaImagem } from '../../base/lugar-da-imagem.js';

const LADO_MIN = 0.3; // mm: lado menor que isso não é mais dividido
const PASSO = 0.25; // mm entre as amostras ao longo de um lado
const DIFERENCA = 20; // 0–255, no pior canal: a imagem muda ali
const PASSOS_MAX = 14;
const TRIANGULOS_A_MAIS = 500_000; // quanto a malha da conta pode crescer
const LADO_GRANDE = 2.5; // mm: acima disso divide sempre (não pular um desenho no meio)
const TRIANGULOS_DO_GRANDE = 60_000; // … desde que a peça toda não passe de mais ou menos isso
export const LIMITE_TRIANGULOS = 1_500_000; // malha maior que isso já tem a imagem nos cantos
// conferência do lugar
const AMOSTRAS = 600;
const PERTO = 0.01; // da diagonal do arquivo: longe disso não é a mesma superfície
const PERTO_MEDIANA = 0.0025;
const NORMAL_MIN = 0.3; // cosseno entre as faces
const COR_PARECIDA = 60;

/**
 * Malha fina com a cor da imagem. Devolve { fina, inicio (pedaços de cada triângulo:
 * inicio[t] até inicio[t + 1]), avisos } ou { fina: null, avisos } (usar a cor da malha).
 */
export function corDaImagem(malha, imagens, { aoProgresso = null } = {}) {
  const avisos = [], nT = malha.indices.length / 3;
  const nada = { fina: null, avisos };
  if (nT > LIMITE_TRIANGULOS) return nada;
  const superficies = new Map(), partes = [], mudaram = new Set(), semArquivo = new Set();
  let alguma = false;
  malha.objetos.forEach((o, io) => o.partes.forEach((pt) => {
    const item = { objeto: o, parte: pt, lugar: null };
    partes.push(item);
    if (!pt.imagem || !pt.numTriangulos || (pt.subtipo && pt.subtipo !== 'normal_part')) return;
    const nome = o.nome || `Peça ${io + 1}`, bruta = imagens && imagens[pt.imagem.fonte];
    if (!bruta || !bruta.texturas || !bruta.texturas.length) { semArquivo.add(nome); return; }
    if (!superficies.has(pt.imagem.fonte)) superficies.set(pt.imagem.fonte, new Superficie(bruta));
    item.lugar = conferirLugar(malha, pt, superficies.get(pt.imagem.fonte), lugarDaImagem(o, pt));
    if (item.lugar) alguma = true;
    else mudaram.add(nome);
  }));
  const lista = (s) => [...s].slice(0, 4).join(', ') + (s.size > 4 ? '…' : '');
  if (semArquivo.size) avisos.push(`Não achei a imagem original de: ${lista(semArquivo)}. Usei a cor guardada na malha: desenhos pequenos podem sair menores.`);
  if (mudaram.size) avisos.push(`Mudou demais desde o arquivo original: ${lista(mudaram)}. Usei a cor guardada na malha: desenhos pequenos podem sair menores.`);
  if (!alguma) return nada;
  if (aoProgresso) aoProgresso(0.2);

  // lado que é dividido sempre, sem gastar a conta toda com faces lisas
  let areaTotal = 0;
  for (let t = 0; t < nT; t++) areaTotal += areaDe(malha.posicoes, malha.indices, t);
  const grande = Math.max(LADO_GRANDE, Math.sqrt(areaTotal / TRIANGULOS_DO_GRANDE / 0.43));

  const Tipo = malha.posicoes.constructor;
  const pos = new ArrayCrescente(Tipo, malha.posicoes.length + 3 * 4096);
  pos.dados.set(malha.posicoes);
  pos.tamanho = malha.posicoes.length;
  let indices = malha.indices, cores = malha.corSuave.slice(), pai = new Uint32Array(nT);
  for (let t = 0; t < nT; t++) pai[t] = t;
  let objetos = partes.map(({ parte }) => ({ primeiroTriangulo: parte.primeiroTriangulo, numTriangulos: parte.numTriangulos }));
  // as faixas das partes em ordem (dividir() devolve cada uma no lugar novo)
  let conferir = new Uint8Array(nT).fill(1);
  const orcamento = nT + TRIANGULOS_A_MAIS;
  const K = 67108864; // 2^26
  const chave = (a, b) => (a < b ? a * K + b : b * K + a);
  const n = [0, 0, 0], q = [0, 0, 0];
  for (let passo = 0; passo < PASSOS_MAX; passo++) {
    if (aoProgresso) aoProgresso(0.2 + 0.8 * (passo / PASSOS_MAX));
    const P = pos.dados, pedidos = new Map();
    partes.forEach(({ lugar }, ip) => {
      if (!lugar) return;
      const faixa = objetos[ip];
      for (let t = faixa.primeiroTriangulo; t < faixa.primeiroTriangulo + faixa.numTriangulos; t++) {
        if (!conferir[t] || !normalDe(P, indices, t, n)) continue;
        lugar.face(n);
        const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3, o = t * 9;
        const cantos = [a, b, c];
        const no = (u, v, w) => lugar.cor(P[a] * u + P[b] * v + P[c] * w, P[a + 1] * u + P[b + 1] * v + P[c + 1] * w, P[a + 2] * u + P[b + 2] * v + P[c + 2] * w, q);
        const lados = [0, 0, 0];
        for (let k = 0; k < 3; k++) { const x = cantos[k], y = cantos[(k + 1) % 3]; lados[k] = Math.hypot(P[y] - P[x], P[y + 1] - P[x + 1], P[y + 2] - P[x + 2]); }
        const maior = Math.max(lados[0], lados[1], lados[2]);
        // os cantos, um tiquinho para dentro (na quina, a cor é a desta face)
        const e = Math.min(0.02, 0.005 / Math.max(maior, 1e-6));
        for (let k = 0; k < 3; k++) {
          const w = [e, e, e];
          w[k] = 1 - 2 * e;
          if (no(w[0], w[1], w[2])) { cores[o + k * 3] = q[0]; cores[o + k * 3 + 1] = q[1]; cores[o + k * 3 + 2] = q[2]; }
        }
        const muda = (u, v, w) => {
          if (!no(u, v, w)) return false;
          for (let k = 0; k < 3; k++) if (Math.abs(q[k] - (cores[o + k] * u + cores[o + 3 + k] * v + cores[o + 6 + k] * w)) > DIFERENCA) return true;
          return false;
        };
        const pedir = (k) => {
          const c1 = chave(indices[t * 3 + k], indices[t * 3 + ((k + 1) % 3)]), nota = pedidos.get(c1);
          if (nota === undefined || nota < lados[k]) pedidos.set(c1, lados[k]);
        };
        for (let k = 0; k < 3; k++) {
          const L = lados[k];
          if (L <= LADO_MIN) continue;
          let pede = L > grande;
          if (!pede) {
            // a cor das pontas já é diferente (a borda passa aqui) ou muda no caminho
            for (let x = 0; x < 3 && !pede; x++) pede = Math.abs(cores[o + k * 3 + x] - cores[o + ((k + 1) % 3) * 3 + x]) > DIFERENCA;
            const m = Math.min(8, Math.ceil(L / PASSO));
            for (let i = 1; i < m && !pede; i++) {
              const w = [0, 0, 0];
              w[k] = 1 - i / m; w[(k + 1) % 3] = i / m;
              pede = muda(w[0], w[1], w[2]);
            }
          }
          if (pede) pedir(k);
        }
        if (maior > 2 * LADO_MIN && (muda(1 / 3, 1 / 3, 1 / 3) || muda(2 / 3, 1 / 6, 1 / 6) || muda(1 / 6, 2 / 3, 1 / 6) || muda(1 / 6, 1 / 6, 2 / 3))) {
          for (let k = 0; k < 3; k++) if (lados[k] > LADO_MIN) pedir(k);
        }
      }
    });
    if (!pedidos.size || passo === PASSOS_MAX - 1) break;
    const sobra = orcamento - indices.length / 3;
    let marcados = pedidos, ultimo = false;
    if (pedidos.size * 2 > sobra) {
      ultimo = true;
      marcados = new Map([...pedidos].sort((x, y) => y[1] - x[1]).slice(0, Math.max(0, Math.floor(sobra / 2))));
      if (!marcados.size) break;
    }
    const r = dividir(pos, indices, cores, pai, null, objetos, marcados, chave);
    indices = r.indices; cores = r.cores; pai = r.tex; objetos = r.objetos; conferir = r.novos;
    if (ultimo) passo = PASSOS_MAX - 2; // só mais uma volta, para ler a cor dos pedaços novos
  }

  const inicio = new Uint32Array(nT + 1);
  for (let t = 0; t < pai.length; t++) inicio[pai[t] + 1]++;
  for (let t = 0; t < nT; t++) inicio[t + 1] += inicio[t];
  const faixa = (x) => ({ primeiroTriangulo: inicio[x.primeiroTriangulo], numTriangulos: inicio[x.primeiroTriangulo + x.numTriangulos] - inicio[x.primeiroTriangulo] });
  const fina = {
    ...malha,
    posicoes: pos.final(), indices, corSuave: cores, pinturaCor: null, pinturaOutros: null,
    objetos: malha.objetos.map((o) => ({ ...o, ...faixa(o), partes: o.partes.map((pt) => ({ ...pt, ...faixa(pt), primeiroVertice: 0, numVertices: 0 })) })),
  };
  return { fina, inicio, avisos };
}

/**
 * O lugar da parte no arquivo, se bate: { face(n), cor(x, y, z, out) } ou null. Amostras
 * espalhadas pela área: a maioria precisa estar na superfície do arquivo, virada para o mesmo
 * lado e com a cor parecida (peça cortada: as tampas não contam contra, até a metade).
 */
function conferirLugar(malha, pt, S, T) {
  if (!T) return null;
  const Ti = inversa(T);
  if (!Ti || !Ti.every(Number.isFinite)) return null;
  const P = malha.posicoes, I = malha.indices, cor = malha.corSuave;
  const face = [0, 0, 1];
  let sinal = 1, alcance = S.diagonal * PERTO;
  const lugar = {
    face(n) {
      let s = 0;
      for (let i = 0; i < 3; i++) { face[i] = n[0] * T[i * 3] + n[1] * T[i * 3 + 1] + n[2] * T[i * 3 + 2]; s += face[i] * face[i]; }
      s = sinal / (Math.sqrt(s) || 1);
      face[0] *= s; face[1] *= s; face[2] *= s;
    },
    cor(x, y, z, out) {
      const d = S.achar(x * Ti[0] + y * Ti[3] + z * Ti[6] + Ti[9], x * Ti[1] + y * Ti[4] + z * Ti[7] + Ti[10], x * Ti[2] + y * Ti[5] + z * Ti[8] + Ti[11], face, alcance);
      if (d < 0) return false;
      S.corDoAchado(out);
      return true;
    },
  };
  const t0 = pt.primeiroTriangulo, nt = pt.numTriangulos;
  const soma = new Float64Array(nt + 1);
  for (let i = 0; i < nt; i++) soma[i + 1] = soma[i] + areaDe(P, I, t0 + i);
  if (!(soma[nt] > 0)) return null;
  // o conserto pode ter virado as faces: tenta os dois lados
  for (const s of [1, -1]) {
    sinal = s;
    const dist = [], n = [0, 0, 0], q = [0, 0, 0];
    let total = 0, iguais = 0, i = 0;
    for (let a = 0; a < AMOSTRAS; a++) {
      const alvo = ((a + 0.5) / AMOSTRAS) * soma[nt];
      while (i < nt - 1 && soma[i + 1] < alvo) i++;
      const t = t0 + i;
      if (!normalDe(P, I, t, n)) continue;
      // ponto espalhado dentro do triângulo (sempre o mesmo)
      let u = (a * 0.7548776662466927) % 1, v = (a * 0.5698402909980532) % 1;
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v, A = I[t * 3] * 3, B = I[t * 3 + 1] * 3, C = I[t * 3 + 2] * 3, o = t * 9;
      total++;
      lugar.face(n);
      const x = [0, 1, 2].map((e) => P[A + e] * w + P[B + e] * u + P[C + e] * v);
      if (!lugar.cor(x[0], x[1], x[2], q)) continue;
      dist.push(S.distancia);
      let dif = 0;
      for (let e = 0; e < 3; e++) dif = Math.max(dif, Math.abs(q[e] - (cor[o + e] * w + cor[o + 3 + e] * u + cor[o + 6 + e] * v)));
      if (dif < COR_PARECIDA) iguais++;
    }
    if (dist.length < total * 0.5) continue;
    dist.sort((x, y) => x - y);
    if (dist[dist.length >> 1] <= S.diagonal * PERTO_MEDIANA && iguais >= dist.length * 0.5) return lugar;
  }
  return null;
}

/** A superfície do arquivo numa grade: o ponto mais perto (virado para o mesmo lado) e a cor dele. */
export class Superficie {
  constructor(bruta) {
    this.b = bruta;
    const P = bruta.posicoes, I = bruta.indices, nT = I.length / 3;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < I.length; i++) for (let e = 0; e < 3; e++) { const x = P[I[i] * 3 + e]; if (x < min[e]) min[e] = x; if (x > max[e]) max[e] = x; }
    this.diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
    // célula do tamanho dos triângulos, sem passar de ~3 milhões de células
    let area = 0;
    for (let t = 0; t < nT; t++) area += areaDe(P, I, t);
    const folga = this.diagonal * 1e-4;
    const lado = [0, 1, 2].map((e) => max[e] - min[e] + 2 * folga);
    this.h = Math.max(1.5 * Math.sqrt(area / Math.max(1, nT)), Math.cbrt((lado[0] * lado[1] * lado[2]) / 3e6), this.diagonal / 400);
    this.min = min.map((x) => x - folga);
    this.n = lado.map((x) => Math.max(1, Math.ceil(x / this.h)));
    const celulas = this.n[0] * this.n[1] * this.n[2];
    const inicio = new Uint32Array(celulas + 1);
    this.percorrer((c) => { inicio[c + 1]++; });
    for (let c = 0; c < celulas; c++) inicio[c + 1] += inicio[c];
    const cheio = inicio.slice(0, celulas), lista = new Uint32Array(inicio[celulas]);
    this.percorrer((c, t) => { lista[cheio[c]++] = t; });
    this.inicio = inicio; this.lista = lista;
    this.t = -1; this.u = 0; this.v = 0; this.distancia = 0;
    this.p = [0, 0, 0];
  }

  /** Cada célula que cada triângulo toca (a caixa dele, menos as células longe do plano). */
  percorrer(f) {
    const { posicoes: P, indices: I } = this.b, { h, min, n } = this, m = [0, 0, 0], a0 = [0, 0, 0], a1 = [0, 0, 0];
    for (let t = 0; t < I.length / 3; t++) {
      const A = I[t * 3] * 3, B = I[t * 3 + 1] * 3, C = I[t * 3 + 2] * 3;
      for (let e = 0; e < 3; e++) {
        a0[e] = Math.min(n[e] - 1, Math.max(0, Math.floor((Math.min(P[A + e], P[B + e], P[C + e]) - min[e]) / h)));
        a1[e] = Math.min(n[e] - 1, Math.max(0, Math.floor((Math.max(P[A + e], P[B + e], P[C + e]) - min[e]) / h)));
      }
      const varias = a1[0] - a0[0] + a1[1] - a0[1] + a1[2] - a0[2] > 1 && normalDe(P, I, t, m);
      const raio = 0.5 * h * (Math.abs(m[0]) + Math.abs(m[1]) + Math.abs(m[2])) * 1.001;
      for (let z = a0[2]; z <= a1[2]; z++) for (let y = a0[1]; y <= a1[1]; y++) for (let x = a0[0]; x <= a1[0]; x++) {
        if (varias && Math.abs((min[0] + (x + 0.5) * h - P[A]) * m[0] + (min[1] + (y + 0.5) * h - P[A + 1]) * m[1] + (min[2] + (z + 0.5) * h - P[A + 2]) * m[2]) > raio) continue;
        f((z * n[1] + y) * n[0] + x, t);
      }
    }
  }

  /** Distância até o ponto mais perto (até "alcance"), ou -1. Guarda o triângulo e o lugar nele. */
  achar(x, y, z, face, alcance) {
    const { h, min, n } = this;
    const gx = (x - min[0]) / h, gy = (y - min[1]) / h, gz = (z - min[2]) / h;
    const cx = Math.floor(gx), cy = Math.floor(gy), cz = Math.floor(gz);
    const fx = gx - cx, fy = gy - cy, fz = gz - cz;
    this.t = -1;
    this.melhor = alcance * alcance;
    const h2 = h * h, borda = Math.min(fx, 1 - fx, fy, 1 - fy, fz, 1 - fz);
    // distância (em células, ao quadrado) do ponto até a fileira que fica a d células dele
    const ate = (d, f) => (d > 0 ? (d - f) * (d - f) : d < 0 ? (f - d - 1) * (f - d - 1) : 0);
    for (let r = 0; ; r++) {
      if (r && (r - 1 + borda) * (r - 1 + borda) * h2 >= this.melhor) break;
      for (let k = -r; k <= r; k++) {
        if (cz + k < 0 || cz + k >= n[2]) continue;
        const dz = ate(k, fz);
        if (dz * h2 >= this.melhor) continue;
        for (let j = -r; j <= r; j++) {
          if (cy + j < 0 || cy + j >= n[1]) continue;
          const dyz = dz + ate(j, fy);
          if (dyz * h2 >= this.melhor) continue;
          const pulo = !r || k === r || k === -r || j === r || j === -r ? 1 : 2 * r; // (só a casca)
          for (let i = -r; i <= r; i += pulo) {
            if (cx + i < 0 || cx + i >= n[0] || (dyz + ate(i, fx)) * h2 >= this.melhor) continue;
            this.naCelula(((cz + k) * n[1] + cy + j) * n[0] + cx + i, x, y, z, face);
          }
        }
      }
    }
    if (this.t < 0) return -1;
    this.distancia = Math.sqrt(this.melhor);
    return this.distancia;
  }

  naCelula(c, x, y, z, face) {
    const { posicoes: P, indices: I } = this.b, L = this.lista;
    for (let q = this.inicio[c], fim = this.inicio[c + 1]; q < fim; q++) {
      const t = L[q];
      if (t === this.t) continue;
      const A = I[t * 3] * 3, B = I[t * 3 + 1] * 3, C = I[t * 3 + 2] * 3;
      const abx = P[B] - P[A], aby = P[B + 1] - P[A + 1], abz = P[B + 2] - P[A + 2];
      const acx = P[C] - P[A], acy = P[C + 1] - P[A + 1], acz = P[C + 2] - P[A + 2];
      const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
      const apx = x - P[A], apy = y - P[A + 1], apz = z - P[A + 2];
      const n2 = nx * nx + ny * ny + nz * nz;
      if (!(n2 > 0)) continue;
      const alt = apx * nx + apy * ny + apz * nz;
      if (alt * alt >= this.melhor * n2) continue; // já o plano está mais longe
      const lado = nx * face[0] + ny * face[1] + nz * face[2];
      if (lado <= 0 || lado * lado < NORMAL_MIN * NORMAL_MIN * n2) continue;
      // o ponto do triângulo mais perto (pesos u de B e v de C)
      const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
      const ab2 = abx * abx + aby * aby + abz * abz, ac2 = acx * acx + acy * acy + acz * acz, abac = abx * acx + aby * acy + abz * acz;
      let u = (ac2 * d1 - abac * d2) / n2, v = (ab2 * d2 - abac * d1) / n2, d;
      if (u >= 0 && v >= 0 && u + v <= 1) d = (alt * alt) / n2;
      else {
        // no contorno: o melhor dos três lados
        const u1 = ate1(d1 / ab2), v2 = ate1(d2 / ac2), s3 = ate1((ab2 - abac - d1 + d2) / (ab2 + ac2 - 2 * abac)); // (de B para C)
        const e1 = longe2(apx - abx * u1, apy - aby * u1, apz - abz * u1);
        const e2 = longe2(apx - acx * v2, apy - acy * v2, apz - acz * v2);
        const e3 = longe2(apx - abx * (1 - s3) - acx * s3, apy - aby * (1 - s3) - acy * s3, apz - abz * (1 - s3) - acz * s3);
        if (e1 <= e2 && e1 <= e3) { d = e1; u = u1; v = 0; }
        else if (e2 <= e3) { d = e2; u = 0; v = v2; }
        else { d = e3; u = 1 - s3; v = s3; }
      }
      if (d < this.melhor) { this.melhor = d; this.t = t; this.u = u; this.v = v; }
    }
  }

  /** A cor (0–255) da imagem no último ponto achado. */
  corDoAchado(out) {
    const { tex, uv, cores, texturas } = this.b, { t, u, v } = this, w = 1 - u - v, o = t * 6, c = t * 9;
    const tx = tex[t] ? texturas[tex[t] - 1] : null;
    if (tx) amostrar(tx, uv[o] * w + uv[o + 2] * u + uv[o + 4] * v, uv[o + 1] * w + uv[o + 3] * u + uv[o + 5] * v, this.p);
    for (let e = 0; e < 3; e++) {
      const base = Math.round(cores[c + e] * w + cores[c + 3 + e] * u + cores[c + 6 + e] * v);
      const p = tx ? Math.round(this.p[e]) : 255;
      out[e] = base >= 255 ? p : p >= 255 ? base : paraSrgb(LINEAR[p] * LINEAR[base]);
    }
  }
}

const longe2 = (x, y, z) => x * x + y * y + z * z;
const ate1 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0); // (NaN vira 0)

function areaDe(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

/** Normal (tamanho 1) do triângulo t em out; false se ele não tem área. */
function normalDe(P, I, t, out) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
  if (!(l > 1e-20)) return false;
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return true;
}
