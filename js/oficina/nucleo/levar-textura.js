// A textura depois das outras operações (fase 5). Cortar, furar ou incrustar refaz os triângulos
// atravessados, e eles perdem a marca. Aqui a face nova que está EM CIMA da superfície
// texturizada de antes (mesmo lugar na peça, olhando para o mesmo lado) ganha a marca de volta;
// a face de dentro do corte ou do furo não está sobre ela, e fica lisa.
//
// Os lugares são comparados nas medidas de fábrica da peça (objeto.matriz desfeita), então vale
// também para a parte que o corte deitou ao lado.

import { inversa } from '../../base/pecas.js';
import { GradeDeTriangulos } from './membrana.js';
import { marcasDaMalha, gravarMarcas, limparTexturas } from './textura.js';

const SEM = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const voltar = (m, x, y, z, r, i) => { r[i] = x * m[0] + y * m[3] + z * m[6] + m[9]; r[i + 1] = x * m[1] + y * m[4] + z * m[7] + m[10]; r[i + 2] = x * m[2] + y * m[5] + z * m[8] + m[11]; };

function fotografar(malha) {
  const marcas = marcasDaMalha(malha);
  if (!marcas) return null;
  const P = malha.posicoes, I = malha.indices;
  return malha.objetos.map((o) => {
    const a = o.primeiroTriangulo, b = a + o.numTriangulos, quais = [];
    for (let t = a; t < b; t++) if (marcas[t]) quais.push(t);
    const inv = inversa(o.matriz || SEM), L = new Float64Array(quais.length * 9), id = Uint8Array.from(quais, (t) => marcas[t]);
    quais.forEach((t, i) => { for (let e = 0; e < 3; e++) { const v = I[t * 3 + e] * 3; voltar(inv, P[v], P[v + 1], P[v + 2], L, i * 9 + e * 3); } });
    return { nome: o.nome, n: o.numTriangulos, k: quais.length, L, id, ids: new Set(id), grade: null };
  }).filter((x) => x.k);
}

function devolver(malha, antes) {
  const marcas = marcasDaMalha(malha) || new Uint8Array(malha.indices.length / 3), P = malha.posicoes, I = malha.indices, v = new Float64Array(9);
  let mudou = false;
  for (const o of malha.objetos) {
    const a = o.primeiroTriangulo, b = a + o.numTriangulos, tem = new Set();
    let k = 0;
    for (let t = a; t < b; t++) if (marcas[t]) { k++; tem.add(marcas[t]); }
    if (antes.some((x) => x.n === o.numTriangulos && x.k === k && x.nome === o.nome)) continue; // esta peça não mudou
    // de quem ela veio: quem tem as mesmas texturas, depois o nome
    const nota = (x) => ([...x.ids].some((i) => tem.has(i)) ? 2 : 0) + (o.nome.startsWith(x.nome) ? 1 : 0);
    const origens = antes.filter((x) => nota(x)).sort((x, y) => nota(y) - nota(x));
    const inv = inversa(o.matriz || SEM);
    for (let t = a; t < b; t++) {
      if (marcas[t]) continue;
      for (let e = 0; e < 3; e++) { const w = I[t * 3 + e] * 3; voltar(inv, P[w], P[w + 1], P[w + 2], v, e * 3); }
      const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
      if (!(l > 1e-12)) continue;
      const d = 0.02 / l, c = [0, 0, 0];
      let achou = 0;
      for (const x of origens) {
        const pos = (q, e) => x.L[q * 3 + e];
        if (!x.grade) x.grade = new GradeDeTriangulos(Uint32Array.from({ length: x.k * 3 }, (_, i) => i), pos);
        // o meio do triângulo; se ele cair bem numa emenda, um ponto ao lado
        for (const [p, q, r] of [[1 / 3, 1 / 3, 1 / 3], [0.45, 0.31, 0.24]]) {
          for (let e = 0; e < 3; e++) c[e] = v[e] * p + v[3 + e] * q + v[6 + e] * r;
          x.grade.segmento(pos, [c[0] - nx * d, c[1] - ny * d, c[2] - nz * d], [c[0] + nx * d, c[1] + ny * d, c[2] + nz * d], -1, (f, lado, tri) => {
            if (achou || !(lado > 0)) return;
            const i = tri * 9, L = x.L, ax = L[i + 3] - L[i], ay = L[i + 4] - L[i + 1], az = L[i + 5] - L[i + 2], bx = L[i + 6] - L[i], by = L[i + 7] - L[i + 1], bz = L[i + 8] - L[i + 2];
            const mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx;
            if ((mx * nx + my * ny + mz * nz) / (Math.hypot(mx, my, mz) * l || 1) > 0.995) achou = x.id[tri];
          });
          if (achou) break;
        }
        if (achou) break;
      }
      if (achou) { marcas[t] = achou; mudou = true; }
    }
  }
  if (mudou) gravarMarcas(malha, marcas);
}

const prontas = new WeakSet();
/** A operação passa a levar a textura (a mesma operação, só com o aplicar trocado); em peça sem textura, não faz nada a mais. */
export function comTextura(op) {
  if (prontas.has(op)) return op;
  prontas.add(op);
  const aplicar = op.aplicar;
  op.aplicar = function (malha, ...resto) {
    const antes = malha.texturas ? fotografar(malha) : null, r = aplicar.call(op, malha, ...resto);
    const depois = () => { if (antes && malha.texturas) { devolver(malha, antes); limparTexturas(malha); } };
    if (r && typeof r.then === 'function') return r.then((x) => { depois(); return x; });
    depois();
    return r;
  };
  return op;
}
