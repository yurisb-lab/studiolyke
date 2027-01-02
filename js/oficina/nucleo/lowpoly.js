// Low poly (fase 4, item 5): a peça refeita com poucas faces planas, sempre fechada.
//
// Como funciona: as arestas vão sendo encolhidas da que muda menos a forma para a que muda mais
// (erro quádrico, Garland e Heckbert). Cada ponto lembra os planos por onde passou e fica no lugar
// que erra menos, por isso a peça não murcha. Uma aresta só some se a malha continua fechada e
// nenhuma face vira do avesso. Pontos travados (o que foi marcado com a varinha) não andam.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const N = 10; // números por quádrica: a2 ab ac ad b2 bc bd c2 cd d2

/** Fila de prioridade em arrays compactos: o menor custo sai primeiro. */
class Fila {
  constructor(n) { this.n = 0; this.reservar(Math.max(1024, n)); }
  reservar(n) {
    const c = new Float64Array(n), d = new Int32Array(n * 4);
    if (this.c) { c.set(this.c); d.set(this.d); }
    this.c = c; this.d = d; this.max = n;
  }
  por(custo, a, b, sa, sb) {
    if (this.n === this.max) this.reservar(Math.ceil(this.max * 1.5));
    const { c, d } = this;
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= custo) break;
      c[i] = c[p]; const x = i * 4, y = p * 4; d[x] = d[y]; d[x + 1] = d[y + 1]; d[x + 2] = d[y + 2]; d[x + 3] = d[y + 3];
      i = p;
    }
    c[i] = custo; d[i * 4] = a; d[i * 4 + 1] = b; d[i * 4 + 2] = sa; d[i * 4 + 3] = sb;
  }
  tirar(r) {
    const { c, d } = this;
    for (let e = 0; e < 4; e++) r[e] = d[e];
    const n = --this.n, custo = c[n];
    let i = 0;
    for (;;) {
      let f = i * 2 + 1;
      if (f >= n) break;
      if (f + 1 < n && c[f + 1] < c[f]) f++;
      if (c[f] >= custo) break;
      c[i] = c[f]; const x = i * 4, y = f * 4; d[x] = d[y]; d[x + 1] = d[y + 1]; d[x + 2] = d[y + 2]; d[x + 3] = d[y + 3];
      i = f;
    }
    c[i] = custo; d.copyWithin(i * 4, n * 4, n * 4 + 4);
  }
}

/**
 * V: Float64Array (pontos), T: triângulos para fora (malha fechada), cor: Uint8Array por triângulo.
 * { alvo (faces), parelho (0 = só a forma; maior = faces de tamanho igual), guardarCor (a linha das
 *   cores segura as arestas), travado: Uint8Array por triângulo, iguais (refaz em triângulos
 *   parecidos), achatar (1 = normal; menor = facetas compridas em pé), aoProgresso }
 * Devolve { V, T, cor, travado } compactos.
 */
export function facetar(V0, T0, cor0, { alvo, parelho = 0.002, guardarCor = false, travado = null, iguais = false, achatar = 1, aoProgresso = null } = {}) {
  const m = new MalhaViva(V0, T0, cor0, travado, achatar);
  if (iguais) m.dividirCompridas(Math.sqrt((4 * m.area()) / (Math.sqrt(3) * alvo)) * 0.75);
  m.parelho = iguais ? 0.3 : parelho;
  m.quadricas(guardarCor);
  m.encolher(alvo, aoProgresso);
  if (iguais) for (let i = 0; i < 6; i++) { m.virarArestas(guardarCor); m.assentar(); }
  return m.sair();
}

class MalhaViva {
  constructor(V, T, cor, travado, achatar) {
    const nV = V.length / 3, nT = T.length / 3;
    this.V = Float64Array.from(V); this.nV = nV;
    this.T = Int32Array.from(T); this.nT = nT; this.vivas = nT;
    this.cor = Uint8Array.from(cor);
    this.fixo = travado ? Uint8Array.from(travado) : new Uint8Array(nT);
    this.achatar = achatar;
    let z0 = Infinity;
    for (let v = 0; v < nV; v++) { if (V[v * 3 + 2] < z0) z0 = V[v * 3 + 2]; }
    if (achatar !== 1) for (let v = 0; v < nV; v++) this.V[v * 3 + 2] = z0 + (this.V[v * 3 + 2] - z0) * achatar;
    this.z0 = z0;
    this.preso = new Uint8Array(nV); // 1: não anda (canto de face travada)
    for (let t = 0; t < nT; t++) if (this.fixo[t]) for (let e = 0; e < 3; e++) this.preso[T[t * 3 + e]] = 1;
    this.chao = new Uint8Array(nV); // 1: está na mesa, e continua nela
    for (let t = 0; t < nT; t++) if ([0, 1, 2].every((e) => this.V[T[t * 3 + e] * 3 + 2] < z0 + 1e-3)) for (let e = 0; e < 3; e++) this.chao[T[t * 3 + e]] = 1;
    this.ligarCantos();
  }

  /** Listas "cantos de cada ponto": cabe[v] → canto → prox[canto]. */
  ligarCantos() {
    this.cabe = new Int32Array(this.nV).fill(-1);
    this.fim = new Int32Array(this.nV).fill(-1);
    this.prox = new Int32Array(this.nT * 3).fill(-1);
    for (let c = 0; c < this.nT * 3; c++) if (this.T[c] >= 0) this.porCanto(this.T[c], c);
  }
  porCanto(v, c) {
    this.prox[c] = -1;
    if (this.cabe[v] < 0) this.cabe[v] = c; else this.prox[this.fim[v]] = c;
    this.fim[v] = c;
  }

  /** As faces vivas em volta do ponto (os cantos mortos saem da lista no caminho). */
  faces(v, lista) {
    let n = 0, antes = -1;
    for (let c = this.cabe[v]; c >= 0; c = this.prox[c]) {
      if (this.T[c] !== v) { if (antes >= 0) this.prox[antes] = this.prox[c]; else this.cabe[v] = this.prox[c]; continue; }
      lista[n++] = (c / 3) | 0;
      antes = c;
    }
    this.fim[v] = antes;
    lista.length = n;
    return lista;
  }

  area() {
    let s = 0;
    for (let t = 0; t < this.nT; t++) if (this.T[t * 3] >= 0) s += this.normal(t)[3];
    return s;
  }

  /** [nx, ny, nz, área]; normal com tamanho 1. */
  normal(t) {
    const { V, T } = this, a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    return l > 1e-14 ? [x / l, y / l, z / l, l / 2] : [0, 0, 0, 0];
  }

  crescer(nV, nT) {
    const mais = (x, n) => { const r = new x.constructor(n); r.set(x); return r; };
    if (nV * 3 > this.V.length) { const n = Math.ceil(nV * 1.5); this.V = mais(this.V, n * 3); this.preso = mais(this.preso, n); this.chao = mais(this.chao, n); this.cabe = mais(this.cabe, n); this.fim = mais(this.fim, n); }
    if (nT * 3 > this.T.length) { const n = Math.ceil(nT * 1.5); this.T = mais(this.T, n * 3); this.cor = mais(this.cor, n); this.fixo = mais(this.fixo, n); this.prox = mais(this.prox, n * 3); }
  }

  /** Divide ao meio as arestas maiores que L, a mais comprida de cada face primeiro. */
  dividirCompridas(L) {
    const L2 = L * L, teto = Math.max(400000, this.nT * 2);
    const maior = (t) => {
      const { V, T } = this;
      let m = 0, q = 0;
      for (let e = 0; e < 3; e++) { const a = T[t * 3 + e] * 3, b = T[t * 3 + ((e + 1) % 3)] * 3, d = (V[a] - V[b]) ** 2 + (V[a + 1] - V[b + 1]) ** 2 + (V[a + 2] - V[b + 2]) ** 2; if (d > m) { m = d; q = e; } }
      return [m, q];
    };
    for (let t = 0; t < this.nT && this.nT < teto;) {
      let [d, e] = maior(t);
      if (d <= L2 * 1.0001) { t++; continue; }
      // anda até a face em que a aresta é a mais comprida das duas: as fatias saem parecidas
      let s = t, outro = this.vizinha(s, e);
      for (let k = 0; k < 200; k++) {
        if (outro < 0) break;
        const [d2, e2] = maior(outro);
        if (d2 <= d * (1 + 1e-9)) break;
        s = outro; d = d2; e = e2; outro = this.vizinha(s, e);
      }
      if (outro < 0) { t++; continue; }
      this.dividir(s, e, outro);
    }
  }

  /** A face do outro lado da aresta e da face t. */
  vizinha(t, e) {
    const { T } = this, a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)];
    for (let c = this.cabe[b]; c >= 0; c = this.prox[c]) {
      if (T[c] !== b) continue;
      const u = (c / 3) | 0, k = c - u * 3;
      if (T[u * 3 + ((k + 1) % 3)] === a && u !== t) return u;
    }
    return -1;
  }

  dividir(t, e, u) {
    this.crescer(this.nV + 1, this.nT + 2);
    const { V, T } = this, a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)], m = this.nV++;
    for (let k = 0; k < 3; k++) V[m * 3 + k] = (V[a * 3 + k] + V[b * 3 + k]) / 2;
    this.preso[m] = this.fixo[t] || this.fixo[u] ? 1 : 0;
    this.chao[m] = this.chao[a] && this.chao[b] && V[m * 3 + 2] < this.z0 + 1e-3 ? 1 : 0;
    this.cabe[m] = this.fim[m] = -1;
    // em cada lado, "b" (em t) ou "b" (em u) vira m, e a outra metade é uma face nova
    for (const x of [t, u]) {
      let k = 0;
      while (T[x * 3 + k] !== b) k++;
      const n = this.nT++, f = [T[x * 3], T[x * 3 + 1], T[x * 3 + 2]];
      for (let i = 0; i < 3; i++) { const v = f[i] === a ? m : f[i]; T[n * 3 + i] = v; }
      this.cor[n] = this.cor[x]; this.fixo[n] = this.fixo[x];
      this.faces(b, []); // limpa a lista antes de mexer no canto
      T[x * 3 + k] = m;
      this.faces(b, []);
      this.porCanto(m, x * 3 + k);
      for (let i = 0; i < 3; i++) this.porCanto(T[n * 3 + i], n * 3 + i);
    }
    this.vivas += 2;
  }

  quadricas(guardarCor) {
    const Q = this.Q = new Float64Array(this.nV * N), { V, T } = this;
    const plano = (v, x, y, z, d, w) => { const q = v * N; Q[q] += w * x * x; Q[q + 1] += w * x * y; Q[q + 2] += w * x * z; Q[q + 3] += w * x * d; Q[q + 4] += w * y * y; Q[q + 5] += w * y * z; Q[q + 6] += w * y * d; Q[q + 7] += w * z * z; Q[q + 8] += w * z * d; Q[q + 9] += w * d * d; };
    for (let t = 0; t < this.nT; t++) {
      const [x, y, z, A] = this.normal(t);
      if (!A) continue;
      const a = T[t * 3], d = -(x * V[a * 3] + y * V[a * 3 + 1] + z * V[a * 3 + 2]), w = A / 3;
      for (let e = 0; e < 3; e++) {
        const v = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)];
        plano(v, x, y, z, d, w);
        // um fiapo de peso no lugar de antes: no plano, o ponto fica no meio do que juntou
        const g = w * 1e-4, px = V[v * 3], py = V[v * 3 + 1], pz = V[v * 3 + 2];
        plano(v, 1, 0, 0, -px, g); plano(v, 0, 1, 0, -py, g); plano(v, 0, 0, 1, -pz, g);
        if (!guardarCor && !this.fixo[t]) continue;
        const u = this.vizinha(t, e);
        if (u < 0 || (this.cor[u] === this.cor[t] && this.fixo[u] === this.fixo[t])) continue;
        // a linha entre duas cores: um plano em pé, em cima da aresta
        const ex = V[b * 3] - px, ey = V[b * 3 + 1] - py, ez = V[b * 3 + 2] - pz, l = Math.hypot(ex, ey, ez) || 1;
        const nx = (ey * z - ez * y) / l, ny = (ez * x - ex * z) / l, nz = (ex * y - ey * x) / l, dd = -(nx * px + ny * py + nz * pz);
        plano(v, nx, ny, nz, dd, l * l); plano(b, nx, ny, nz, dd, l * l);
      }
    }
  }

  /** O melhor lugar para juntar a e b: custo em this.custo, lugar em this.x, y, z. */
  lugar(a, b) {
    const { Q, V } = this, i = a * N, j = b * N, q = this.q || (this.q = new Float64Array(N));
    for (let k = 0; k < N; k++) q[k] = Q[i + k] + Q[j + k];
    const erro = (x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
    const por = (x, y, z) => { this.x = x; this.y = y; this.z = z; this.custo = Math.max(0, erro(x, y, z)) + junto; };
    const l2 = (V[a * 3] - V[b * 3]) ** 2 + (V[a * 3 + 1] - V[b * 3 + 1]) ** 2 + (V[a * 3 + 2] - V[b * 3 + 2]) ** 2, junto = this.parelho * l2 * l2; // aresta curta some antes
    const pa = this.preso[a], pb = this.preso[b];
    if (pa || pb) { const v = (pa ? a : b) * 3; por(V[v], V[v + 1], V[v + 2]); return; }
    const noChao = this.chao[a] || this.chao[b], mx = (V[a * 3] + V[b * 3]) / 2, my = (V[a * 3 + 1] + V[b * 3 + 1]) / 2, mz = noChao ? this.z0 : (V[a * 3 + 2] + V[b * 3 + 2]) / 2;
    const perto = 1.5 * Math.hypot(V[a * 3] - V[b * 3], V[a * 3 + 1] - V[b * 3 + 1], V[a * 3 + 2] - V[b * 3 + 2]);
    let x = mx, y = my, z = mz, ok = false;
    if (noChao) {
      const r1 = -(q[3] + q[2] * z), r2 = -(q[6] + q[5] * z), det = q[0] * q[4] - q[1] * q[1];
      if (det > 1e-10 * (q[0] + q[4]) ** 2) { x = (r1 * q[4] - r2 * q[1]) / det; y = (q[0] * r2 - q[1] * r1) / det; ok = true; }
    } else {
      const c0 = q[4] * q[7] - q[5] * q[5], c1 = q[2] * q[5] - q[1] * q[7], c2 = q[1] * q[5] - q[2] * q[4], det = q[0] * c0 + q[1] * c1 + q[2] * c2, tr = q[0] + q[4] + q[7];
      if (det > 1e-12 * tr ** 3) {
        x = -(c0 * q[3] + c1 * q[6] + c2 * q[8]) / det;
        y = -(c1 * q[3] + (q[0] * q[7] - q[2] * q[2]) * q[6] + (q[1] * q[2] - q[0] * q[5]) * q[8]) / det;
        z = -(c2 * q[3] + (q[1] * q[2] - q[0] * q[5]) * q[6] + (q[0] * q[4] - q[1] * q[1]) * q[8]) / det;
        ok = true;
      }
    }
    if (ok && z >= this.z0 - 1e-9 && Math.hypot(x - mx, y - my, z - mz) <= perto) { por(x, y, Math.max(z, this.z0)); return; }
    // sem solução boa: o melhor entre as pontas e o meio
    por(mx, my, mz);
    let melhor = [this.custo, mx, my, mz];
    for (const v of [a, b]) {
      if (noChao && !this.chao[v]) continue;
      const c = Math.max(0, erro(V[v * 3], V[v * 3 + 1], V[v * 3 + 2])) + junto;
      if (c < melhor[0]) melhor = [c, V[v * 3], V[v * 3 + 1], V[v * 3 + 2]];
    }
    [this.custo, this.x, this.y, this.z] = melhor;
  }

  /** Pode juntar a e b no lugar (this.x, y, z)? A malha continua fechada e nenhuma face vira. */
  pode(a, b, Fa, Fb) {
    this.ligadas = false;
    const { T, V, marca } = this, vez = ++this.vez;
    let comuns = 0, pares = 0;
    for (const t of Fa) for (let e = 0; e < 3; e++) marca[T[t * 3 + e]] = vez;
    const vistos = ++this.vez;
    for (const t of Fb) {
      let tem = false;
      for (let e = 0; e < 3; e++) { const v = T[t * 3 + e]; if (v === a) tem = true; else if (v !== b && marca[v] === vez) { comuns++; marca[v] = vistos; } }
      if (tem) pares++;
    }
    if (pares !== 2 || comuns !== 2) return false;
    if (Fa.length + Fb.length - 4 < 3) return false;
    // os dois pontos do lado não podem ficar com menos de três faces
    for (const t of Fa) {
      let tem = false, c = -1;
      for (let e = 0; e < 3; e++) { const v = T[t * 3 + e]; if (v === b) tem = true; else if (v !== a) c = v; }
      if (tem && this.faces(c, this.l3).length <= 3) return false;
      if (tem && this.fixo[t]) return false;
    }
    this.ligadas = true; // (a malha deixa; falta a forma)
    return this.serve(Fa, a, b) && this.serve(Fb, b, a);
  }

  /** As faces de v (menos as que têm w) continuam para o mesmo lado, e sem virar lasca, com v no lugar novo? */
  serve(F, v, w) {
    const { T, V, x, y, z } = this, vx = V[v * 3], vy = V[v * 3 + 1], vz = V[v * 3 + 2];
    for (let i = 0; i < F.length; i++) {
      const t = F[i] * 3, k = T[t] === v ? 0 : T[t + 1] === v ? 1 : 2, p = T[t + ((k + 1) % 3)] * 3, q = T[t + ((k + 2) % 3)] * 3;
      if (p === w * 3 || q === w * 3) continue;
      const px = V[p], py = V[p + 1], pz = V[p + 2], ex = V[q] - px, ey = V[q + 1] - py, ez = V[q + 2] - pz;
      const ax = vx - px, ay = vy - py, az = vz - pz, bx = x - px, by = y - py, bz = z - pz;
      const ux = ey * az - ez * ay, uy = ez * ax - ex * az, uz = ex * ay - ey * ax, nx = ey * bz - ez * by, ny = ez * bx - ex * bz, nz = ex * by - ey * bx;
      const l0 = Math.sqrt(ux * ux + uy * uy + uz * uz), l1 = Math.sqrt(nx * nx + ny * ny + nz * nz), ee = ex * ex + ey * ey + ez * ez;
      const s1 = l1 / Math.max(1e-30, ee, bx * bx + by * by + bz * bz);
      if (s1 < 0.05 && s1 * 1.01 < l0 / Math.max(1e-30, ee, ax * ax + ay * ay + az * az)) return false; // lasca
      if (l0 > 1e-12 && ux * nx + uy * ny + uz * nz < 0.15 * l0 * l1) return false; // viraria do avesso
    }
    return true;
  }

  /** O melhor lugar viraria uma face: tenta as pontas e o meio (o erro continua anotado nas quádricas). */
  outroLugar(a, b, Fa, Fb) {
    if (!this.ligadas || this.preso[a] || this.preso[b]) return false;
    const { V } = this, chao = this.chao[a] || this.chao[b];
    for (const f of [0.5, 0, 1]) {
      if (chao && !(f === 0 ? this.chao[a] : f === 1 ? this.chao[b] : this.chao[a] && this.chao[b])) continue;
      this.x = V[a * 3] * (1 - f) + V[b * 3] * f; this.y = V[a * 3 + 1] * (1 - f) + V[b * 3 + 1] * f; this.z = V[a * 3 + 2] * (1 - f) + V[b * 3 + 2] * f;
      if (this.serve(Fa, a, b) && this.serve(Fb, b, a)) return true;
    }
    return false;
  }

  encolher(alvo, aoProgresso) {
    const { T } = this, selo = this.selo = new Int32Array(this.nV), fila = new Fila(this.nT * 2), comeco = this.vivas;
    this.marca = new Int32Array(this.nV); this.vez = 0; this.l3 = [];
    const por = (a, b) => { if (this.preso[a] && this.preso[b]) return; this.lugar(a, b); fila.por(this.custo, a, b, selo[a], selo[b]); };
    for (let t = 0; t < this.nT; t++) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)]; if (a < b) por(a, b); }
    const r = [0, 0, 0, 0], Fa = [], Fb = [];
    let adiadas = [];
    // o que não podia antes pode poder depois, com a vizinhança mudada: volta para a fila de tempos em tempos
    let rever = this.vivas * 0.8, fez = 0, antes = 0;
    while (this.vivas > alvo) {
      if (!fila.n || this.vivas < rever) {
        if (!fila.n && fez === antes) break;
        rever = this.vivas * 0.8; antes = fez;
        const l = adiadas;
        adiadas = [];
        for (let i = 0; i < l.length; i += 4) if (selo[l[i]] === l[i + 2] && selo[l[i + 1]] === l[i + 3]) por(l[i], l[i + 1]);
        if (!fila.n) break;
      }
      fila.tirar(r);
      const a = r[0], b = r[1];
      if (selo[a] !== r[2] || selo[b] !== r[3]) continue;
      this.faces(a, Fa); this.faces(b, Fb);
      this.lugar(a, b);
      if (!this.pode(a, b, Fa, Fb) && !this.outroLugar(a, b, Fa, Fb)) { adiadas.push(a, b, r[2], r[3]); continue; }
      this.juntar(a, b, Fa, Fb);
      fez++;
      if (aoProgresso && (fez & 16383) === 0) aoProgresso((comeco - this.vivas) / (comeco - alvo));
      selo[a]++; selo[b] = -1;
      // as arestas em volta do ponto novo
      const vez = ++this.vez;
      this.faces(a, Fa);
      for (const t of Fa) for (let e = 0; e < 3; e++) { const v = T[t * 3 + e]; if (v !== a && this.marca[v] !== vez) { this.marca[v] = vez; por(a, v); } }
    }
  }

  juntar(a, b, Fa, Fb) {
    const { T, V, Q } = this;
    V[a * 3] = this.x; V[a * 3 + 1] = this.y; V[a * 3 + 2] = this.z;
    for (let k = 0; k < N; k++) Q[a * N + k] += Q[b * N + k];
    this.preso[a] |= this.preso[b]; this.chao[a] |= this.chao[b];
    for (const t of Fb) {
      let tem = false;
      for (let e = 0; e < 3; e++) if (T[t * 3 + e] === a) tem = true;
      if (tem) { T[t * 3] = T[t * 3 + 1] = T[t * 3 + 2] = -1; this.vivas--; }
    }
    this.faces(a, Fa); // tira os cantos mortos antes de receber os de b
    for (const t of Fb) for (let e = 0; e < 3; e++) if (T[t * 3 + e] === b) { T[t * 3 + e] = a; this.porCanto(a, t * 3 + e); }
    this.cabe[b] = this.fim[b] = -1;
  }

  /** Vira a aresta quando as duas faces ficam mais parecidas, sem mudar a forma. */
  virarArestas(guardarCor) {
    const { T, V } = this, angulo = (a, b, c) => { const u = [0, 1, 2].map((e) => V[b * 3 + e] - V[a * 3 + e]), v = [0, 1, 2].map((e) => V[c * 3 + e] - V[a * 3 + e]), l = Math.hypot(...u) * Math.hypot(...v); return l ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / l))) : 0; };
    for (let t = 0; t < this.nT; t++) for (let e = 0; e < 3 && T[t * 3] >= 0; e++) {
      const a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)], c = T[t * 3 + ((e + 2) % 3)], u = this.vizinha(t, e);
      if (u < 0 || this.fixo[t] || this.fixo[u] || (guardarCor && this.cor[t] !== this.cor[u])) continue;
      const d = T[u * 3] !== a && T[u * 3] !== b ? T[u * 3] : T[u * 3 + 1] !== a && T[u * 3 + 1] !== b ? T[u * 3 + 1] : T[u * 3 + 2];
      if (angulo(c, a, b) + angulo(d, a, b) <= Math.PI + 0.02) continue;
      const n1 = this.normal(t), n2 = this.normal(u);
      if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < 0.94) continue; // quina: fica
      if (this.faces(a, []).length <= 3 || this.faces(b, []).length <= 3) continue;
      if (this.faces(c, []).some((f) => T[f * 3] === d || T[f * 3 + 1] === d || T[f * 3 + 2] === d)) continue;
      // t = (a, b, c), u = (b, a, d)  →  t = (a, d, c), u = (d, b, c)
      T[t * 3] = T[t * 3 + 1] = T[t * 3 + 2] = T[u * 3] = T[u * 3 + 1] = T[u * 3 + 2] = -1;
      for (const v of [a, b, c, d]) this.faces(v, []);
      [a, d, c].forEach((v, k) => { T[t * 3 + k] = v; this.porCanto(v, t * 3 + k); });
      [d, b, c].forEach((v, k) => { T[u * 3 + k] = v; this.porCanto(v, u * 3 + k); });
      const m1 = this.normal(t), m2 = this.normal(u), ok = (m) => m[3] > 0 && (m[0] * n1[0] + m[1] * n1[1] + m[2] * n1[2] > 0.8) && (m[0] * n2[0] + m[1] * n2[1] + m[2] * n2[2] > 0.8);
      if (ok(m1) && ok(m2)) continue;
      T[t * 3] = T[t * 3 + 1] = T[t * 3 + 2] = T[u * 3] = T[u * 3 + 1] = T[u * 3 + 2] = -1;
      for (const v of [a, b, c, d]) this.faces(v, []);
      [a, b, c].forEach((v, k) => { T[t * 3 + k] = v; this.porCanto(v, t * 3 + k); });
      [b, a, d].forEach((v, k) => { T[u * 3 + k] = v; this.porCanto(v, u * 3 + k); });
    }
  }

  /** Cada ponto vai para o meio dos vizinhos, segurado pelos planos que ele lembra. */
  assentar() {
    const { T, V, Q } = this, F = [];
    for (let v = 0; v < this.nV; v++) {
      if (this.preso[v] || this.cabe[v] < 0 || !this.faces(v, F).length) continue;
      let x = 0, y = 0, z = 0, n = 0, A = 0;
      for (const t of F) { A += this.normal(t)[3]; for (let e = 0; e < 3; e++) { const u = T[t * 3 + e]; if (u !== v) { x += V[u * 3]; y += V[u * 3 + 1]; z += V[u * 3 + 2]; n++; } } }
      x /= n; y /= n; z /= n;
      if (this.chao[v]) z = this.z0;
      const g = 0.004 * A, q = v * N, a = Q[q] + g, b = Q[q + 1], c = Q[q + 2], d = Q[q + 4] + g, e = Q[q + 5], f = Q[q + 7] + g, r1 = g * x - Q[q + 3], r2 = g * y - Q[q + 6], r3 = g * z - Q[q + 8];
      const c0 = d * f - e * e, c1 = c * e - b * f, c2 = b * e - c * d, det = a * c0 + b * c1 + c * c2;
      if (!(det > 1e-12 * (a + d + f) ** 3)) continue;
      const de = [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]], antes = F.map((t) => this.normal(t));
      V[v * 3] = (c0 * r1 + c1 * r2 + c2 * r3) / det;
      V[v * 3 + 1] = (c1 * r1 + (a * f - c * c) * r2 + (b * c - a * e) * r3) / det;
      V[v * 3 + 2] = this.chao[v] ? this.z0 : Math.max(this.z0, (c2 * r1 + (b * c - a * e) * r2 + (a * d - b * b) * r3) / det);
      if (F.some((t, i) => { const k = this.normal(t); return k[3] < 0.1 * antes[i][3] || k[0] * antes[i][0] + k[1] * antes[i][1] + k[2] * antes[i][2] < 0.3; })) for (let k = 0; k < 3; k++) V[v * 3 + k] = de[k];
    }
  }

  sair() {
    const de = new Int32Array(this.nV).fill(-1), V = [], T = [], cor = [], fixo = [];
    for (let t = 0; t < this.nT; t++) {
      if (this.T[t * 3] < 0) continue;
      for (let e = 0; e < 3; e++) {
        const v = this.T[t * 3 + e];
        if (de[v] < 0) { de[v] = V.length / 3; V.push(this.V[v * 3], this.V[v * 3 + 1], this.achatar !== 1 ? this.z0 + (this.V[v * 3 + 2] - this.z0) / this.achatar : this.V[v * 3 + 2]); }
        T.push(de[v]);
      }
      cor.push(this.cor[t]); fixo.push(this.fixo[t]);
    }
    return { V: Float64Array.from(V), T: Uint32Array.from(T), cor: Uint8Array.from(cor), travado: Uint8Array.from(fixo) };
  }
}

/** Uma cor para cada faceta pela altura: n faixas, com as facetas da emenda misturadas. */
export function degrade(V, T, cores) {
  const nT = T.length / 3, cor = new Uint8Array(nT), z = (t) => (V[T[t * 3] * 3 + 2] + V[T[t * 3 + 1] * 3 + 2] + V[T[t * 3 + 2] * 3 + 2]) / 3;
  let a = Infinity, b = -Infinity;
  for (let v = 2; v < V.length; v += 3) { a = Math.min(a, V[v]); b = Math.max(b, V[v]); }
  const n = cores.length;
  for (let t = 0; t < nT; t++) cor[t] = cores[Math.max(0, Math.min(n - 1, Math.floor(((z(t) - a) / (b - a || 1)) * n + (sorte(t) - 0.5) * 0.35)))];
  return cor;
}

/** Cores misturadas: faceta vizinha nunca repete a cor, se der. */
export function mosaico(T, cores) {
  const nT = T.length / 3, cor = new Uint8Array(nT), arestas = new Map(), usadas = new Int32Array(256);
  for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)], k = a < b ? a * 4194304 + b : b * 4194304 + a, l = arestas.get(k); if (l) l.push(t); else arestas.set(k, [t]); }
  for (let t = 0; t < nT; t++) {
    const viz = new Set();
    for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + ((e + 1) % 3)]; for (const u of arestas.get(a < b ? a * 4194304 + b : b * 4194304 + a)) if (u !== t && cor[u]) viz.add(cor[u]); }
    const livres = cores.filter((c) => !viz.has(c)), lista = livres.length ? livres : cores;
    // a menos usada até agora, com um pouco de sorte no empate
    lista.sort((x, y) => usadas[x] - usadas[y] + (sorte(t * 7 + x) - sorte(t * 7 + y)) * 6);
    cor[t] = lista[0]; usadas[cor[t]]++;
  }
  return cor;
}

/** Número "sorteado" de 0 a 1, sempre o mesmo para o mesmo t (a receita refeita sai igual). */
function sorte(t) { let x = (t + 1) * 2654435761 >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }
