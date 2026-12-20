// A parte de dentro das aberturas (etapas 2.9b e 2.9c).
//
// Modelos do Tripo e parecidos vêm picados em peças (camisa, short, cabeça, braços…).
// Onde uma peça encaixa na outra, o gerador deixa uma "abertura": uma bacia rasa
// cercada por uma borda em quina (o pescoço e as mangas da camisa, as pernas do short).
// O gerador nunca viu essas partes, então a textura ali sai escura e manchada.
//
// Como achar: a superfície é separada pelas quinas (arestas onde a superfície dobra
// mais que ANGULO_QUINA). Cada pedaço cercado de quina é candidato; vira abertura se
//   - aponta mais ou menos para um lado só (uma bacia, não o corpo inteiro);
//   - fica AFUNDADO em relação à própria borda (uma tampa abaulada para fora, como o
//     fundo de uma cabeça que encaixa no pescoço, não conta);
//   - tem área de verdade e não é a maior parte da peça.
// Depois a abertura cresce até a quina (os triângulos da borda também são de dentro).
//
// Nada aqui muda a malha. A ordem das aberturas é sempre a mesma para a mesma malha
// (a receita guarda pelo número quais o Yuri desmarcou).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { vizinhanca, sinalDasPartes, partePorTriangulo } from './selecao.js';

export const ANGULO_QUINA = 30; // graus
export const AREA_MINIMA_ABERTURA = 5; // mm²
const COERENCIA_MINIMA = 0.5; // |soma das normais| / área: 1 = plano, 0 = esfera inteira
const FRACAO_MAXIMA_DA_PECA = 0.45; // uma abertura não é quase a peça toda

/**
 * As aberturas da malha.
 * objetos: índices (vazio = todos). viz/parteDe/sinal: reaproveita se já tiver.
 * Devolve { regiao: Int32Array (por triângulo: número da abertura ou -1),
 *           lista: [{ objeto, triangulos, area, centro: [x,y,z], normal: [x,y,z],
 *                     profundidade (mm) }] }.
 */
export function acharAberturas(malha, { objetos = null, angulo = ANGULO_QUINA, viz = null, parteDe = null, sinal = null } = {}) {
  const P = malha.posicoes, I = malha.indices;
  const nT = I.length / 3;
  const V = viz || vizinhanca(malha);
  const de = parteDe || partePorTriangulo(malha);
  const sin = sinal || sinalDasPartes(malha);
  // de que objeto é cada triângulo (-1 = fora da busca: outro objeto, modificador…)
  const lista = objetos && objetos.length ? objetos : malha.objetos.map((_, i) => i);
  const objDe = new Int32Array(nT).fill(-1);
  const areaDoObjeto = new Float64Array(malha.objetos.length);
  for (const io of lista) {
    for (const pt of malha.objetos[io].partes) {
      if (pt.subtipo && pt.subtipo !== 'normal_part') continue;
      objDe.fill(io, pt.primeiroTriangulo, pt.primeiroTriangulo + pt.numTriangulos);
      for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) areaDoObjeto[io] += area(P, I, t);
    }
  }
  // 1) barreira: triângulos que tocam uma quina, uma borda aberta ou outra peça
  const cosQ = Math.cos((angulo * Math.PI) / 180);
  const n1 = [0, 0, 0], n2 = [0, 0, 0];
  let barreira = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) {
    if (objDe[t] < 0) continue;
    normal(P, I, t, sin[de[t]], n1);
    for (let k = 0; k < 3; k++) {
      const u = V[t * 3 + k];
      if (u < 0 || objDe[u] !== objDe[t]) { barreira[t] = 1; continue; }
      if (u < t) continue; // cada aresta uma vez
      normal(P, I, u, sin[de[u]], n2);
      if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < cosQ) { barreira[t] = 1; barreira[u] = 1; }
    }
  }
  // uma volta a mais fecha os furinhos da linha de quina (senão a bacia "vaza" para fora)
  const grossa = barreira.slice();
  for (let t = 0; t < nT; t++) {
    if (!barreira[t]) continue;
    for (let k = 0; k < 3; k++) { const u = V[t * 3 + k]; if (u >= 0 && objDe[u] === objDe[t]) grossa[u] = 1; }
  }
  barreira = grossa;

  // 2) pedaços cercados de barreira
  const comp = new Int32Array(nT).fill(-1);
  const fila = new Uint32Array(nT);
  const pedacos = [];
  const c = [0, 0, 0];
  for (let s = 0; s < nT; s++) {
    if (objDe[s] < 0 || barreira[s] || comp[s] >= 0) continue;
    const id = pedacos.length;
    let ler = 0, escrever = 0;
    fila[escrever++] = s; comp[s] = id;
    let ar = 0, cx = 0, cy = 0, cz = 0, nx = 0, ny = 0, nz = 0, bx = 0, by = 0, bz = 0, bw = 0;
    while (ler < escrever) {
      const t = fila[ler++];
      const a = area(P, I, t);
      ar += a;
      centro(P, I, t, c);
      cx += c[0] * a; cy += c[1] * a; cz += c[2] * a;
      normal(P, I, t, sin[de[t]], n1);
      nx += n1[0] * a; ny += n1[1] * a; nz += n1[2] * a;
      for (let k = 0; k < 3; k++) {
        const u = V[t * 3 + k];
        if (u < 0 || objDe[u] !== objDe[s]) continue;
        if (barreira[u]) { centro(P, I, u, c); bx += c[0]; by += c[1]; bz += c[2]; bw++; continue; }
        if (comp[u] < 0) { comp[u] = id; fila[escrever++] = u; }
      }
    }
    const ln = Math.hypot(nx, ny, nz) || 1;
    const nm = [nx / ln, ny / ln, nz / ln];
    const ce = ar > 0 ? [cx / ar, cy / ar, cz / ar] : [0, 0, 0];
    // profundidade: quanto o meio do pedaço fica abaixo da borda, no sentido para fora
    const prof = bw ? (bx / bw - ce[0]) * nm[0] + (by / bw - ce[1]) * nm[1] + (bz / bw - ce[2]) * nm[2] : 0;
    pedacos.push({ objeto: objDe[s], area: ar, coerencia: ln / (ar || 1), centro: ce, normal: nm, profundidade: prof });
  }

  // 3) quais pedaços são aberturas
  const numero = new Int32Array(pedacos.length).fill(-1);
  const final = [];
  pedacos.forEach((p, i) => {
    const aObj = areaDoObjeto[p.objeto];
    const minima = Math.max(AREA_MINIMA_ABERTURA, 0.002 * aObj);
    if (p.area < minima || p.area > FRACAO_MAXIMA_DA_PECA * aObj) return;
    if (p.coerencia < COERENCIA_MINIMA) return;
    if (p.profundidade < Math.max(0.3, 0.05 * Math.sqrt(p.area))) return;
    numero[i] = final.length;
    final.push({ objeto: p.objeto, triangulos: 0, area: 0, centro: p.centro, normal: p.normal, profundidade: p.profundidade });
  });
  const regiao = new Int32Array(nT).fill(-1);
  for (let t = 0; t < nT; t++) if (comp[t] >= 0) regiao[t] = numero[comp[t]];

  // 4) a abertura cresce pela barreira até a quina (duas voltas, sem passar para outra)
  for (let volta = 0; volta < 2; volta++) {
    const novos = [];
    for (let t = 0; t < nT; t++) {
      if (regiao[t] < 0) continue;
      for (let k = 0; k < 3; k++) {
        const u = V[t * 3 + k];
        if (u >= 0 && barreira[u] && regiao[u] < 0 && objDe[u] === objDe[t]) novos.push(u, regiao[t]);
      }
    }
    for (let i = 0; i < novos.length; i += 2) if (regiao[novos[i]] < 0) regiao[novos[i]] = novos[i + 1];
  }
  for (let t = 0; t < nT; t++) {
    const r = regiao[t];
    if (r < 0) continue;
    final[r].triangulos++;
    final[r].area += area(P, I, t);
  }
  return { regiao, lista: final };
}

/** Normal (unitária, para fora da parte) do triângulo t, em out. */
function normal(P, I, t, sinal, out) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = (Math.hypot(nx, ny, nz) || 1) * sinal;
  out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
  return out;
}

function centro(P, I, t, out) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  out[0] = (P[a] + P[b] + P[c]) / 3;
  out[1] = (P[a + 1] + P[b + 1] + P[c + 1]) / 3;
  out[2] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
  return out;
}

function area(P, I, t) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
