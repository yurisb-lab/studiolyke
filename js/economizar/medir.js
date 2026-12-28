// As medidas da peça que decidem o gasto (etapa a do Economizar): em cada altura, quanto
// contorno (paredes) e quanta área (miolo), e quanta superfície olha para cima ou para
// baixo em cada inclinação (topo e fundo maciços). Com isso dá para calcular gramas e tempo
// de qualquer ajuste sem abrir a malha de novo. Só lê a malha.

export const FATIAS_MAX = 240; // cortes por peça: mais que isso não muda a conta
export const INCLINACOES = 45; // faixas de inclinação, da parede em pé à face deitada
const PASSO_MIN = 0.2; // mm
const SEM_APOIO = -0.72; // mais deitado que uns 45°
const PLANA = -0.985; // praticamente um teto reto
const NA_MESA = 0.3; // mm acima da mesa que ainda conta como apoiado

const normal = (p) => !p.subtipo || p.subtipo === 'normal_part';

/**
 * Mede um objeto: { altura, passo, contorno (mm), area (mm²), lados (quantos segmentos), voltas,
 *   cima, baixo (mm² por inclinação), volume (mm³), semApoio, tetoReto (mm²), alturaSemApoio }.
 * O corte k fica no meio da faixa de altura k.
 */
export function medirObjeto(malha, io) {
  const o = malha.objetos[io], P = malha.posicoes, I = malha.indices, partes = o.partes.filter(normal);
  let lo = Infinity, hi = -Infinity;
  for (const p of partes) for (let k = p.primeiroTriangulo * 3; k < (p.primeiroTriangulo + p.numTriangulos) * 3; k++) { const z = P[I[k] * 3 + 2]; if (z < lo) lo = z; if (z > hi) hi = z; }
  if (!(hi > lo)) return null;
  const altura = hi - lo, n = Math.max(1, Math.min(FATIAS_MAX, Math.ceil(altura / PASSO_MIN))), passo = altura / n;
  const contorno = new Float64Array(n), area = new Float64Array(n), lados = new Uint32Array(n);
  const cima = new Float64Array(INCLINACOES + 1), baixo = new Float64Array(INCLINACOES + 1);
  let volume = 0, semApoio = 0, tetoReto = 0, alturaSemApoio = 0;
  // as contas de área partem de um canto da peça (longe da origem, os números grandes perdem precisão)
  const v0 = I[partes[0].primeiroTriangulo * 3] * 3, X = P[v0], Y = P[v0 + 1];
  for (const p of partes) {
    for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const ax = P[a] - X, ay = P[a + 1] - Y, az = P[a + 2] - lo, bx = P[b] - X, by = P[b + 1] - Y, bz = P[b + 2] - lo, cx = P[c] - X, cy = P[c + 1] - Y, cz = P[c + 2] - lo;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(l > 0)) continue;
      volume += (ax * nx + ay * ny + az * nz) / 6;
      const q = nz / l, m0 = Math.min(az, bz, cz), m1 = Math.max(az, bz, cz);
      (q > 0 ? cima : baixo)[Math.round(Math.abs(q) * INCLINACOES)] += l / 2;
      if (q < SEM_APOIO && m1 > NA_MESA) { semApoio += l / 2; alturaSemApoio += (l / 2) * ((m0 + m1) / 2); if (q < PLANA) tetoReto += l / 2; }
      // os cortes que passam por este triângulo
      for (let k = Math.max(0, Math.ceil(m0 / passo - 0.5)); k < n; k++) {
        const z = (k + 0.5) * passo;
        if (z >= m1) break;
        if (z < m0) continue;
        // os dois lados cruzados, na ordem que deixa a peça à esquerda
        let ex = 0, ey = 0, sx = 0, sy = 0;
        const lado = (x1, y1, z1, x2, y2, z2) => {
          if ((z1 > z) === (z2 > z)) return;
          const f = (z - z1) / (z2 - z1), x = x1 + f * (x2 - x1), y = y1 + f * (y2 - y1);
          if (z1 > z) { ex = x; ey = y; } else { sx = x; sy = y; }
        };
        lado(ax, ay, az, bx, by, bz); lado(bx, by, bz, cx, cy, cz); lado(cx, cy, cz, ax, ay, az);
        contorno[k] += Math.hypot(sx - ex, sy - ey);
        area[k] += (ex * sy - ey * sx) / 2;
        lados[k]++;
      }
    }
  }
  for (let k = 0; k < n; k++) area[k] = Math.abs(area[k]);
  return { altura, passo, contorno, area, lados, cima, baixo, volume: Math.abs(volume), semApoio, tetoReto, alturaSemApoio: semApoio ? alturaSemApoio / semApoio : 0 };
}
