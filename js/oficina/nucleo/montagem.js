// Montagem depois do "Caber na A1" (etapa 2.4b), sem tela: as peças divididas da malha
// (pelo objeto.montada de cada parte) e o giro que leva cada parte de volta ao lugar
// dela na montagem (pelos quatro pontos guardados no corte).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

/** As peças divididas da malha: [{ id, peca, total, gravou, emendas, partes: [{ io, numero, nome }] }]. */
export function gruposDeMontagem(m) {
  if (!m) return [];
  const grupos = new Map();
  m.objetos.forEach((o, io) => {
    const md = o.montada;
    if (!md || !md.id) return;
    if (!grupos.has(md.id)) grupos.set(md.id, { id: md.id, peca: md.peca, total: md.total, gravou: md.gravou !== false, emendas: md.emendas || [], partes: [] });
    grupos.get(md.id).partes.push({ io, numero: md.numero, nome: o.nome, parte: md.parte || null });
  });
  return [...grupos.values()].map((g) => ({ ...g, partes: g.partes.sort((a, b) => a.numero - b.numero) })).sort((a, b) => a.id - b.id);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return l > 0 ? a.map((x) => x / l) : null; };

/** Base de três pontos (colunas e1, e2, e3), ou null se estiverem alinhados. */
function baseDe(P0, P1, P2) {
  const e1 = unit(sub(P1, P0));
  if (!e1) return null;
  const w = sub(P2, P0);
  const e2 = unit(sub(w, e1.map((x) => x * dot(w, e1))));
  if (!e2) return null;
  return [e1, e2, cruz(e1, e2)];
}

/**
 * Giro R (linhas) e deslocamento t que levam a parte de onde está agora para o lugar
 * dela na montagem: q = R·p + t. null se a parte mudou de forma (tamanho, espelho).
 */
export function voltaParaMontagem(m, o) {
  const refs = o.montada && o.montada.refs;
  if (!refs || refs.length < 3) return null;
  const p = m.posicoes, idx = m.indices;
  const P = [], Q = [];
  for (const r of refs) {
    const t = o.primeiroTriangulo + r.t;
    if (r.t < 0 || r.t >= o.numTriangulos) return null;
    const v = idx[t * 3 + r.k] * 3;
    P.push([p[v], p[v + 1], p[v + 2]]);
    Q.push(r.p);
  }
  // distâncias iguais (só girou e andou)
  for (let i = 0; i < P.length; i++) {
    for (let j = i + 1; j < P.length; j++) {
      const dp = Math.hypot(...sub(P[i], P[j])), dq = Math.hypot(...sub(Q[i], Q[j]));
      if (Math.abs(dp - dq) > 0.02 + dq * 1e-4) return null;
    }
  }
  const BP = baseDe(P[0], P[1], P[2]), BQ = baseDe(Q[0], Q[1], Q[2]);
  if (!BP || !BQ) return null;
  // espelhada? (o quarto ponto do outro lado do plano dos três)
  if (P.length > 3) {
    const sp = dot(sub(P[3], P[0]), BP[2]), sq = dot(sub(Q[3], Q[0]), BQ[2]);
    if (Math.abs(sq) > 0.05 && Math.sign(sp) !== Math.sign(sq)) return null;
  }
  // R = BQ · BPᵀ (as bases nas colunas)
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => BQ[0][i] * BP[0][j] + BQ[1][i] * BP[1][j] + BQ[2][i] * BP[2][j]));
  const rp = R.map((l) => dot(l, P[0]));
  return { R, t: [Q[0][0] - rp[0], Q[0][1] - rp[1], Q[0][2] - rp[2]] };
}

/**
 * Quatro vértices bem separados do objeto (o primeiro, o mais longe dele, o mais longe
 * da reta dos dois e o mais longe do plano dos três), pelo triângulo e o canto:
 * { t (desde o primeiro triângulo), k, p }.
 * Com eles a tela acha o giro e o deslocamento que levam a parte de volta à montagem.
 */
export function pontosDeReferencia(m, o) {
  const p = m.posicoes, idx = m.indices, t0 = o.primeiroTriangulo, nT = o.numTriangulos;
  const pt = (i) => { const v = idx[(t0 * 3) + i] * 3; return [p[v], p[v + 1], p[v + 2]]; };
  const A = pt(0);
  let ib = 0, db = -1;
  for (let i = 0; i < nT * 3; i++) {
    const q = pt(i);
    const d = (q[0] - A[0]) ** 2 + (q[1] - A[1]) ** 2 + (q[2] - A[2]) ** 2;
    if (d > db) { db = d; ib = i; }
  }
  const B = pt(ib);
  const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const lu = Math.hypot(...u) || 1;
  let ic = 0, dc = -1;
  for (let i = 0; i < nT * 3; i++) {
    const q = pt(i);
    const w = [q[0] - A[0], q[1] - A[1], q[2] - A[2]];
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const d = Math.hypot(...x) / lu;
    if (d > dc) { dc = d; ic = i; }
  }
  // e o mais longe do plano dos três (diz se a parte foi espelhada)
  const C = pt(ic), w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const ln = Math.hypot(...nn) || 1;
  let id = 0, dd = -1;
  for (let i = 0; i < nT * 3; i++) {
    const q = pt(i);
    const d = Math.abs((q[0] - A[0]) * nn[0] + (q[1] - A[1]) * nn[1] + (q[2] - A[2]) * nn[2]) / ln;
    if (d > dd) { dd = d; id = i; }
  }
  return [0, ib, ic, id].map((i) => ({ t: Math.floor(i / 3), k: i % 3, p: pt(i) }));
}
