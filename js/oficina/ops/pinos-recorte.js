// Pinos na face do "Recortar pela cor" (etapa 1.11c5).
//
// A face do recorte pode ser plana (tampa reta) ou curva (face por dentro, 1.11c4). Em
// cada pedaço ligado da face (um encaixe entre a peça recortada e a vizinha) vai um pino:
//   - o lugar é o ponto da face mais longe da borda dela; a direção é a da face ali
//     (média das normais em volta), que também é a direção de montar;
//   - o furo (folga do perfil por lado, chanfro de 0,4 mm na boca e 0,4 mm de cola no
//     fundo) só vai se, dos dois lados, houver parede de 1,2 mm em volta e no fundo
//     (conferido pelo volume: o cilindro da parede tem de estar todo dentro da peça);
//   - não cabendo, tenta pino mais fino (até Ø3) e mais curto; nada coube: avisa.
// Os furos são tirados com o manifold-3d (a conta de sólidos), então a peça continua
// fechada e a pintura volta inteira onde o furo não passa. O pino sai solto, deitado
// no lado achatado (o mesmo pino do corte reto).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { biblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { coord, volumeDe } from './recortar.js';
import { paraManifold, matrizDe } from './booleana.js';
import { criarSolto } from './conectores.js';
import { deVoltaFechado, corDoTriangulo, FACE_NOVA } from './recorte-dentro.js';
import { FOLGA, PAREDE, COLA, CHANFRO, PINO_PADRAO, DIAMETRO_MINIMO } from '../padroes.js';

const AREA_MINIMA = 20; // mm²: pedaço de face menor que isso não ganha pino
const DENTRO = 0.97; // fração do cilindro da parede que precisa estar dentro da peça

/** Base (e1, e2) perpendicular ao vetor unitário d. */
export function base(d) {
  const a = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  let e1 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const l = Math.hypot(...e1);
  e1 = e1.map((x) => x / l);
  const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  return [e1, e2];
}

/**
 * Cilindro (Manifold) no eixo p + d·s, de s0 a s1, raio r (com cone de "chanfro" mm na
 * boca, em s = 0, quando chanfro > 0).
 */
export function cilindro(wasm, p, d, s0, s1, r, chanfro = 0) {
  const { Manifold } = wasm;
  const [e1, e2] = base(d);
  const seg = Math.max(24, Math.min(64, Math.round((2 * Math.PI * r) / 0.5)));
  const lixo = [];
  let m = Manifold.cylinder(s1 - s0, r, r, seg, false).translate([0, 0, s0]);
  if (chanfro > 0) {
    // cone duplo na boca: raio r + chanfro em s = 0, r a ±chanfro
    const c1 = Manifold.cylinder(chanfro, r + chanfro, r, seg, false);
    const c2 = Manifold.cylinder(chanfro, r, r + chanfro, seg, false).translate([0, 0, -chanfro]);
    lixo.push(m, c1, c2);
    m = Manifold.union([m, c1, c2]);
  }
  const t = m.transform(matrizDe(e1, e2, d, p));
  lixo.push(m);
  for (const x of lixo) x.delete();
  return t;
}

/** Volume da interseção de a com b (sem mexer nos dois). */
export function volumeJunto(a, b) {
  const i = a.intersect(b);
  const v = i.volume();
  i.delete();
  return v;
}

/** Pedaços ligados da face (triângulos com de = -1) de uma peça: [{ tris (índices na peça), area, normal }]. */
function pedacosDaFace(trab, peca, sinal) {
  const { tris, de } = peca;
  const nT = de.length;
  const chave = (v) => `${Math.fround(coord(trab, v, 0))},${Math.fround(coord(trab, v, 1))},${Math.fround(coord(trab, v, 2))}`;
  const pai = new Map();
  const raiz = (v) => { let r = v; while (pai.get(r) !== r) r = pai.get(r); return r; };
  const K = [];
  for (let i = 0; i < nT; i++) {
    if (de[i] >= 0) continue;
    const ks = [chave(tris[i * 3]), chave(tris[i * 3 + 1]), chave(tris[i * 3 + 2])];
    for (const k of ks) if (!pai.has(k)) pai.set(k, k);
    const a = raiz(ks[0]);
    for (const k of [ks[1], ks[2]]) { const b = raiz(k); if (b !== a) pai.set(b, a); }
    K.push([i, ks]);
  }
  const grupos = new Map();
  for (const [i, ks] of K) {
    const r = raiz(ks[0]);
    if (!grupos.has(r)) grupos.set(r, { tris: [], area: 0, borda: new Map() });
    const g = grupos.get(r);
    g.tris.push(i);
    // lados contados: os que aparecem uma vez só no pedaço são a borda
    for (let k = 0; k < 3; k++) {
      const a = ks[k], b = ks[(k + 1) % 3];
      const lk = a < b ? `${a}|${b}` : `${b}|${a}`;
      g.borda.set(lk, (g.borda.get(lk) || 0) + 1);
    }
  }
  const P = (v) => [coord(trab, v, 0), coord(trab, v, 1), coord(trab, v, 2)];
  const out = [];
  for (const g of grupos.values()) {
    const centros = [], normais = [], areas = [];
    for (const i of g.tris) {
      const a = P(tris[i * 3]), b = P(tris[i * 3 + 1]), c = P(tris[i * 3 + 2]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [(u[1] * v[2] - u[2] * v[1]) * sinal, (u[2] * v[0] - u[0] * v[2]) * sinal, (u[0] * v[1] - u[1] * v[0]) * sinal];
      const ar = 0.5 * Math.hypot(...n);
      g.area += ar;
      // pontos de prova no triângulo: o centro e, nos grandes (tampa reta em leque),
      // também o meio de cada lado e os pontos entre o centro e cada canto
      const pts = [[(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]];
      if (ar > 1) {
        const ctr = pts[0];
        for (const [x, y] of [[a, b], [b, c], [c, a]]) pts.push([(x[0] + y[0]) / 2, (x[1] + y[1]) / 2, (x[2] + y[2]) / 2]);
        for (const x of [a, b, c]) pts.push([(x[0] + ctr[0]) / 2, (x[1] + ctr[1]) / 2, (x[2] + ctr[2]) / 2]);
      }
      for (const q of pts) { centros.push(q); normais.push(n); areas.push(ar / pts.length); }
    }
    if (g.area < AREA_MINIMA) continue;
    // pontos da borda (lados que só um triângulo do pedaço usa)
    const borda = [];
    for (const [lk, n] of g.borda) if (n === 1) borda.push(lk.split('|')[0].split(',').map(Number));
    out.push({ centros, normais, areas, area: g.area, borda });
  }
  return out;
}

/** Lugares para o pino num pedaço da face, do mais longe da borda ao mais perto: [{ p, d, folgaBorda }]. */
function lugaresNaFace(f, quantos = 4) {
  const { centros, normais, areas, borda } = f;
  const longe = centros.map((c, i) => {
    let m = Infinity;
    for (const b of borda) { const dd = (c[0] - b[0]) ** 2 + (c[1] - b[1]) ** 2 + (c[2] - b[2]) ** 2; if (dd < m) m = dd; }
    return [Math.sqrt(m), i];
  }).sort((a, b) => b[0] - a[0]);
  const lugares = [];
  for (const [dist, i] of longe) {
    if (lugares.length >= quantos) break;
    const p = centros[i];
    // não muito perto de um lugar já escolhido
    if (lugares.some((l) => Math.hypot(l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]) < 3)) continue;
    // direção: média das normais em volta (até 4 mm)
    const d = [0, 0, 0];
    centros.forEach((c, j) => {
      if ((c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2 > 16) return;
      d[0] += normais[j][0]; d[1] += normais[j][1]; d[2] += normais[j][2];
    });
    const l = Math.hypot(...d);
    if (!(l > 0)) continue;
    lugares.push({ p, d: d.map((x) => x / l), folgaBorda: dist, area: areas[i] });
  }
  return lugares;
}

/**
 * Fura pinos nas faces do recorte de uma parte (r: resultado do recortarParte, com corpo
 * e peças). Muda r (as peças ganham os furos) e põe os pinos soltos em r.pecas.
 * opcoes: { folga, diametro, comprimento, posicao }. Devolve os avisos.
 */
export function furarPinos(trab, r, { folga = FOLGA, diametro = PINO_PADRAO.diametro, comprimento = PINO_PADRAO.comprimento, posicao = 'deitada' } = {}) {
  const avisos = [];
  if (!temBiblioteca('manifold') || !r.corpo) return avisos;
  const wasm = biblioteca('manifold');
  const { w, sinal } = r;
  const todas = [r.corpo, ...r.pecas];
  const recortadas = r.pecas.filter((p) => p.ehSel);
  if (!recortadas.length) return avisos;
  const lixo = [];
  const entradas = new Map();
  const manifoldDe = (peca) => {
    if (!entradas.has(peca)) {
      const e = paraManifold(wasm, trab, peca.tris, peca.de.length, { inverter: sinal < 0 });
      lixo.push(e.m);
      entradas.set(peca, { e, m: e.m, mudou: false });
    }
    return entradas.get(peca);
  };
  const pinos = [];
  let semLugar = 0;
  try {
    // tamanhos para tentar: o pedido, depois mais finos e mais curtos
    const tamanhos = [];
    for (let D = diametro; D >= DIAMETRO_MINIMO - 1e-9; D -= 1) {
      for (const L of [comprimento, comprimento * 0.75, comprimento * 0.5]) if (L / 2 >= Math.max(3, D * 0.6)) tamanhos.push([D, L]);
    }
    for (const peca of recortadas) {
      for (const face of pedacosDaFace(trab, peca, sinal)) {
        let posto = null;
        const lugares = lugaresNaFace(face);
        for (const [D, L] of tamanhos) {
          const rh = D / 2 + folga, h = L / 2 + COLA;
          for (const lug of lugares) {
            if (lug.folgaBorda < rh + PAREDE) continue;
            const { p, d } = lug;
            // lado da peça (para dentro: -d) e lado vizinho (+d), sem o primeiro 1 mm
            // (a face é curva perto do furo)
            const A = manifoldDe(peca);
            const wA = cilindro(wasm, p, d, -(h + PAREDE), -1, rh + PAREDE);
            const okA = volumeJunto(wA, A.m) >= DENTRO * wA.volume();
            if (!okA) { wA.delete(); continue; }
            wA.delete();
            const wB = cilindro(wasm, p, d, 1, h + PAREDE, rh + PAREDE);
            const vB = wB.volume();
            let viz = null;
            for (const outra of todas) {
              if (outra === peca) continue;
              const B = manifoldDe(outra);
              if (volumeJunto(wB, B.m) >= DENTRO * vB) { viz = B; break; }
            }
            wB.delete();
            if (!viz) continue;
            posto = { p, d, D, L, rh, h, A, B: viz };
            break;
          }
          if (posto) break;
        }
        if (!posto) { semLugar++; continue; }
        // o furo: cilindro atravessando a face, com chanfro na boca e cola no fundo
        const { p, d, D, L, rh, h, A, B } = posto;
        const furo = cilindro(wasm, p, d, -h, h, rh, CHANFRO);
        for (const X of [A, B]) {
          const novo = X.m.subtract(furo);
          lixo.push(novo);
          X.m = novo;
          X.mudou = true;
        }
        furo.delete();
        pinos.push(posto);
      }
    }
    // as peças com furo voltam para o trabalho (pedaços novos entram no fim de w)
    for (const [peca, X] of entradas) {
      if (!X.mudou) continue;
      const corDe = (i) => (peca.de[i] < 0 ? FACE_NOVA : corDoTriangulo(trab.malha, w, peca.de[i]));
      const lado = deVoltaFechado(trab, X.m, X.e, corDe);
      const nT = lado.n;
      const T = lado.T.dados, O = lado.O.dados, E = lado.E.dados;
      const novos = [];
      const de = new Int32Array(nT);
      for (let i = 0; i < nT; i++) {
        if (O[i] >= 0) de[i] = peca.de[O[i]];
        else if (E[i] === FACE_NOVA) de[i] = -1;
        else { de[i] = -2 - novos.length; novos.push([T[i * 3], T[i * 3 + 1], T[i * 3 + 2], E[i]]); }
      }
      if (novos.length) {
        const n0 = w.sel.length;
        const L2 = new Uint32Array((n0 + novos.length) * 3); L2.set(w.L);
        const o2 = new Int32Array(n0 + novos.length).fill(-1); o2.set(w.orig);
        const e2 = new Uint8Array(n0 + novos.length); e2.set(w.est);
        const s2 = new Uint8Array(n0 + novos.length); s2.set(w.sel);
        novos.forEach(([a, b, c, e], q) => { L2[(n0 + q) * 3] = a; L2[(n0 + q) * 3 + 1] = b; L2[(n0 + q) * 3 + 2] = c; e2[n0 + q] = e; s2[n0 + q] = peca.ehSel ? 1 : 0; });
        w.L = L2; w.orig = o2; w.est = e2; w.sel = s2;
        for (let i = 0; i < nT; i++) if (de[i] <= -2) de[i] = n0 + (-2 - de[i]);
      }
      peca.tris = Uint32Array.from(T.subarray(0, nT * 3));
      peca.de = de;
      peca.volume = volumeDe(trab, peca.tris, sinal);
    }
  } finally {
    for (const m of lixo) m.delete();
  }
  // os pinos soltos
  for (const pin of pinos) {
    const lado = criarSolto(trab, { tipo: 'pino', D: pin.D, L: pin.L });
    const nT = lado.n;
    const tris = Uint32Array.from(lado.T.dados.subarray(0, nT * 3));
    if (posicao === 'no-lugar') {
      // montado: dentro do furo (o pino foi feito no eixo X, achatado em z = 0)
      const [e1, e2] = base(pin.d);
      const yf = -0.8 * (pin.D / 2);
      const vistos = new Set(tris);
      for (const v of vistos) {
        const i = (v - trab.nV0) * 3;
        const x = trab.novos.dados[i] - pin.L / 2, y = trab.novos.dados[i + 1], z = trab.novos.dados[i + 2] + yf;
        for (let e = 0; e < 3; e++) trab.novos.dados[i + e] = pin.p[e] + pin.d[e] * x + e1[e] * y + e2[e] * z;
      }
    }
    const vol = Math.abs(volumeDe(trab, tris, 1));
    r.pecas.push({ tris, de: new Int32Array(nT).fill(-1), normalCorte: posicao === 'no-lugar' ? null : [0, 0, -1], volume: vol, ehSel: false, pino: true, pinoD: pin.D });
  }
  if (pinos.length) {
    const ds = [...new Set(pinos.map((x) => x.D))].sort((a, b) => b - a).map((x) => `Ø${x}`).join(', ');
    avisos.push(`${pinos.length} pino${pinos.length === 1 ? '' : 's'} (${ds}) nas faces do recorte, com folga de ${String(folga).replace('.', ',')} mm por lado.`);
  }
  if (semLugar) avisos.push(`${semLugar} face${semLugar === 1 ? '' : 's'} do recorte ficaram sem pino: não coube nem o de Ø${DIAMETRO_MINIMO} com parede de ${String(PAREDE).replace('.', ',')} mm. Cole direto ou use o corte reto com conector.`);
  return avisos;
}
