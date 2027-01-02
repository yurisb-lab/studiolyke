// Fase 5 — textura em relevo: a marca viaja com a peça, e o relevo do arquivo fecha, não fura parede e não pendura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, volume, idaEVolta, tudoFechado } from '../cortar-boneco-comum.mjs';
import { bonecoDeOlhos } from '../modelos-boneco.mjs';
import { biblioteca, registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { criarMalha } from '../../js/base/malha.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { corSimples } from '../../js/base/pintura.js';
import { aplicarReceitas, carregarTodas } from '../../js/oficina/operacoes.js';
import { compactar } from '../../js/oficina/nucleo/selecao.js';
import { PADROES, ladrilho, amostra, fotoEmRelevo } from '../../js/oficina/nucleo/padroes-textura.js';
import { marcasDaMalha } from '../../js/oficina/nucleo/textura.js';
import { fazerTextura, malhaComRelevo } from '../../js/oficina/ops/textura.js';
import { criarPlacaDeAmostras } from '../../js/oficina/ops/placa-textura.js';
import { simplificarModelo } from '../../js/oficina/ops/simplificar.js';

await MeshoptSimplifier.ready;
registrarBiblioteca('meshopt', MeshoptSimplifier);
await carregarTodas();
const W = () => biblioteca('manifold').Manifold;
function peca(...solidos) {
  let n = 0;
  const pos = [], idx = [], objetos = [];
  solidos.forEach((s, k) => { const g = s.getMesh(), v0 = pos.length / 3; pos.push(...g.vertProperties); for (const v of g.triVerts) idx.push(v + v0); objetos.push({ nome: `Peça ${k + 1}`, primeiroTriangulo: n, numTriangulos: g.triVerts.length / 3, extrusora: 1, matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] }); n += g.triVerts.length / 3; });
  return criarMalha({ posicoes: Float32Array.from(pos), indices: Uint32Array.from(idx), objetos });
}
const cubo = (L = 30, x = 0) => W().cube([L, L, L], true).translate([x, 0, L / 2]);
const camada = (padrao, mais = {}) => ({ padrao, tamanho: PADROES[padrao].tamanho, giro: 0, ...mais });
const por = (m, mais = {}) => fazerTextura(m, { objetos: [0], onde: 'tudo', camadas: [camada('hexagono')], fundo: 0.6, ...mais });
const quantas = (m, io = 0) => { const k = marcasDaMalha(m), o = m.objetos[io]; let n = 0; if (k) for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) if (k[t]) n++; return n; };
const medida = (m, io = 0) => { const c = caixaDoObjeto(m, io); return [0, 1, 2].map((e) => c.max[e] - c.min[e]); };
const vertice = (m, v) => [0, 1, 2].map((e) => m.posicoes[v * 3 + e]);
const noErro = (m) => { const M = biblioteca('manifold').Mesh, x = new M({ numProp: 3, vertProperties: m.posicoes, triVerts: m.indices }); x.merge(); return new (W())(x).status(); };

test('desenhos: todos entre 0 e 1, com relevo, e o ladrilho emenda sem degrau', () => {
  for (const padrao of Object.keys(PADROES)) {
    if (padrao === 'foto') continue;
    const l = ladrilho(camada(padrao), false);
    let lo = 1, hi = 0, dentro = 0, emenda = 0;
    for (let i = 0; i <= 200; i++) for (let j = 0; j <= 40; j++) { const em = (q) => amostra(l, (q + 0.5) / 200, j / 40), h = em(i); lo = Math.min(lo, h); hi = Math.max(hi, h); if (i && i < 200) dentro = Math.max(dentro, Math.abs(h - em(i - 1))); }
    for (let j = 0; j <= 200; j++) emenda = Math.max(emenda, Math.abs(amostra(l, 0.9975, j / 200) - amostra(l, 1.0025, j / 200)) - 1e-9);
    assert.ok(lo >= 0 && hi <= 1 && hi - lo > 0.5, `${padrao}: ${lo.toFixed(2)} a ${hi.toFixed(2)}`);
    assert.ok(emenda <= dentro + 0.05, `${padrao}: degrau de ${emenda.toFixed(2)} na emenda (dentro ${dentro.toFixed(2)})`);
  }
});

test('cada desenho numa peça: fechada, sem passar da profundidade e sem mudar o pé', () => {
  for (const padrao of ['madeira', 'pedra', 'couro', 'tecido', 'grip', 'hexagono', 'escamas', 'lyke']) {
    const m = peca(W().cylinder(24, 12, 12, 64)), v = volume(m, m.objetos[0]);
    por(m, { camadas: [camada(padrao)], projecao: 'cilindro', fundo: 0.6, semSuporte: false });
    const { malha: r, info } = malhaComRelevo(m, { maximo: 200000 });
    assert.ok(fechado(r, r.objetos[0]), `${padrao} fechada`);
    assert.equal(noErro(r), 'NoError', padrao);
    assert.ok(info.triangulos > 5000, `${padrao}: ${info.triangulos}`);
    const cresceu = volume(r, r.objetos[0]) / v, d = medida(r);
    assert.ok(cresceu > 1.003 && cresceu < 1.13, `${padrao}: volume ${cresceu.toFixed(3)}`);
    assert.ok(d[0] <= 24 + 2 * 0.6 * 1.5 + 0.01 && d[2] <= 24.91, `${padrao}: ${d.map((x) => x.toFixed(2))}`);
    assert.ok(caixaDoObjeto(r, 0).min[2] >= -1e-6, 'não desce da mesa');
    // a peça na tela não mudou
    assert.equal(volume(m, m.objetos[0]), v);
  }
});

test('a face da mesa fica lisa, e os cortes novos também; o desenho continua de uma parte para a outra', () => {
  const m = peca(cubo());
  por(m, { semSuporte: false });
  const { malha: r } = malhaComRelevo(m);
  for (let t = 0; t < r.indices.length / 3; t++) { const z = [0, 1, 2].map((e) => r.posicoes[r.indices[t * 3 + e] * 3 + 2]); if (Math.max(...z) < 0.05) assert.ok(Math.max(...z) < 1e-6, 'pé plano'); }
  const inteiro = r;
  const corte = { tipo: 'cortar', params: { planos: [{ origem: [0, 0, 15], normal: [0, 0, 1] }], objetos: null, posicao: 'no-lugar', biscoito: null, pino: { diametro: 5, comprimento: 12, quantos: 2, folga: 0.15 }, nome: 'x' } };
  assert.deepEqual(aplicarReceitas(m, [corte]).falhas, []);
  assert.ok(m.objetos.length >= 2);
  const marcas = marcasDaMalha(m);
  let lisas = 0;
  for (let t = 0; t < marcas.length; t++) {
    const p = [0, 1, 2].map((e) => vertice(m, m.indices[t * 3 + e]));
    if (p.every((x) => Math.abs(x[2] - 15) < 1e-4)) { assert.equal(marcas[t], 0, 'a tampa do corte não tem textura'); lisas++; }
  }
  assert.ok(lisas > 4);
  const cortado = malhaComRelevo(m).malha;
  tudoFechado(cortado);
  // longe do corte, a superfície das partes é a da peça inteira
  const chave = (x) => x.map((y) => Math.round(y * 50)).join();
  const perto = (q, x) => { for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) if (q.has([0, 1, 2].map((e) => Math.round(x[e] * 50) + [a, b, c][e]).join())) return true; return false; };
  const q = new Set();
  for (let v = 0; v < inteiro.posicoes.length / 3; v++) q.add(chave(vertice(inteiro, v)));
  const altos = (M) => { let n = 0, ok = 0; for (let v = 0; v < M.posicoes.length / 3; v++) { const x = vertice(M, v); if (x[0] > 15.55 && x[0] < 15.65 && Math.abs(x[1]) < 14 && x[2] > 2 && x[2] < 12) { n++; if (perto(q, x)) ok++; } } return [n, ok]; };
  const [n, ok] = altos(cortado);
  assert.ok(n > 20 && ok / n > 0.5, `${ok} de ${n} no mesmo lugar`);
});

test('para dentro: a parede fina não fura; para fora: duas paredes que se olham não encostam', () => {
  // caixa oca com 2 mm de parede: relevo de 1,5 mm dos dois lados só pode tirar (2 − 1,2) no total
  const m = peca(cubo(30).subtract(W().cube([26, 26, 40], true).translate([0, 0, 22])));
  por(m, { sentido: 'dentro', fundo: 1.5, camadas: [camada('pedra')], semSuporte: false });
  const r = malhaComRelevo(m);
  assert.ok(fechado(r.malha, r.malha.objetos[0]));
  assert.ok(r.info.segurados > 0.5, 'segurou o relevo');
  let fora = Infinity, dentro = 0;
  for (let v = 0; v < r.malha.posicoes.length / 3; v++) { const [x, y, z] = vertice(r.malha, v); if (Math.abs(y) > 9 || z < 8 || z > 24) continue; if (x > 14) fora = Math.min(fora, x); else if (x > 12) dentro = Math.max(dentro, x); }
  assert.ok(fora - dentro >= 1.2 - 0.02, `sobram ${(fora - dentro).toFixed(2)} mm`);
  // rasgo de 1 mm: o relevo de 0,6 dos dois lados encostaria
  const f = peca(cubo(30).subtract(W().cube([1, 40, 20], true).translate([0, 0, 25])));
  por(f, { fundo: 0.6, camadas: [camada('pedra')], semSuporte: false });
  const g = malhaComRelevo(f).malha;
  let a = -1, b = 1;
  for (let v = 0; v < g.posicoes.length / 3; v++) { const [x, y, z] = vertice(g, v); if (Math.abs(y) > 13 || z < 17 || z > 28 || Math.abs(x) > 2) continue; if (x < 0) a = Math.max(a, x); else b = Math.min(b, x); }
  assert.ok(b - a >= 0.28, `vão de ${(b - a).toFixed(2)} mm`);
});

test('sem suporte: o degrau do relevo sobe em rampa', () => {
  const pior = (semSuporte, sentido) => {
    const m = peca(cubo());
    por(m, { camadas: [camada('hexagono')], fundo: 1, semSuporte, sentido });
    const r = malhaComRelevo(m).malha;
    assert.ok(fechado(r, r.objetos[0]));
    let ruim = 0, total = 0;
    for (let t = 0; t < r.indices.length / 3; t++) {
      const [a, b, c] = [0, 1, 2].map((e) => vertice(r, r.indices[t * 3 + e]));
      if ([a, b, c].some((x) => x[2] < 1 || x[2] > 28 || Math.abs(x[1]) > 13)) continue;
      const u = b.map((x, e) => x - a[e]), v = c.map((x, e) => x - a[e]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      total += l;
      if (n[2] / (l || 1) < -0.8) ruim += l; // mais que ~53° pendurado
    }
    return ruim / total;
  };
  for (const sentido of ['fora', 'dentro']) { const sem = pior(true, sentido), com = pior(false, sentido); assert.ok(com > 0.01 && sem < com * 0.25, `${sentido}: ${(sem * 100).toFixed(2)} % × ${(com * 100).toFixed(2)} %`); }
});

test('onde: parte marcada, ângulo, de um lado e adesivo; pôr de novo e tirar', () => {
  const m = peca(cubo(30), cubo(30, 60)), n = m.indices.length / 3;
  por(m, { onde: 'angulo', olha: 'lados' });
  assert.equal(quantas(m, 0), 8);
  assert.equal(quantas(m, 1), 0, 'só a peça escolhida');
  por(m, { onde: 'angulo', olha: 'cima', camadas: [camada('couro')] });
  assert.equal(quantas(m), 10);
  assert.equal(Object.keys(m.texturas).length, 2);
  por(m);
  assert.equal(Object.keys(m.texturas).length, 1, 'a que foi coberta sai da lista');
  por(m, { tirar: true });
  assert.equal(m.texturas, null);
  assert.equal(m.pinturaOutros, null);
  assert.throws(() => por(m, { tirar: true }), /não tem textura/);
  assert.throws(() => por(m, { onde: 'marcado', selecao: compactar(new Uint8Array(n)) }), /Nada marcado/);
  assert.throws(() => por(m, { camadas: [] }), /Escolha um desenho/);
  // adesivo na frente (−y), deitado 20 mm: só ali tem relevo
  por(m, { projecao: 'adesivo', adesivo: { p: [0, -15, 15], n: [0, -1, 0], giro: 0, largura: 20 }, camadas: [camada('lyke')], semSuporte: false });
  const r = malhaComRelevo(m).malha;
  tudoFechado(r);
  let fora = 0;
  for (let v = 0; v < r.posicoes.length / 3; v++) { const [x, y, z] = vertice(r, v); if (x > 20) continue; if (y < -15.01) { fora++; assert.ok(Math.abs(x) <= 10.1 && Math.abs(z - 15) < 10.1, `${x}, ${z}`); } else assert.ok(Math.abs(x) < 15.001 && y < 15.001 && z < 30.001); }
  assert.ok(fora > 200, `${fora} pontos no adesivo`);
});

test('camadas e foto: a mistura muda o relevo, e a foto vira altura', () => {
  const so = peca(cubo()), duas = peca(cubo());
  por(so, { semSuporte: false });
  por(duas, { semSuporte: false, camadas: [camada('hexagono'), camada('couro', { mistura: 'subtrair', forca: 0.5 })] });
  const a = malhaComRelevo(so).malha, b = malhaComRelevo(duas).malha;
  tudoFechado(b);
  assert.ok(volume(b, b.objetos[0]) < volume(a, a.objetos[0]) - 20);
  // foto: metade esquerda preta, direita branca
  const w = 64, h = 32, rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const c = i % w < w / 2 ? 0 : 255; rgba.set([c, c, c, 255], i * 4); }
  const foto = fotoEmRelevo(rgba, w, h, {}), m = peca(cubo());
  por(m, { camadas: [camada('foto', { foto })], projecao: 'adesivo', adesivo: { p: [0, -15, 15], n: [0, -1, 0], giro: 0, largura: 20 }, fundo: 0.8, semSuporte: false });
  const r = malhaComRelevo(m).malha;
  tudoFechado(r);
  let esq = 0, dir = 0;
  for (let v = 0; v < r.posicoes.length / 3; v++) { const [x, y, z] = vertice(r, v); if (Math.abs(z - 15) > 4) continue; if (x < -1 && x > -9) esq = Math.max(esq, -15 - y); if (x > 1 && x < 9) dir = Math.max(dir, -15 - y); }
  assert.ok(Math.abs(esq - dir) > 0.7, `${esq.toFixed(2)} × ${dir.toFixed(2)}`);
});

test('pintura do Bambu: uma cor só, e as cores continuam no lugar', async () => {
  const m = bonecoDeOlhos(), cores = (x) => { const s = new Map(); for (let t = 0; t < x.indices.length / 3; t++) { const [a, b, c] = [0, 1, 2].map((e) => vertice(x, x.indices[t * 3 + e])); const u = b.map((y, e) => y - a[e]), v = c.map((y, e) => y - a[e]); const ar = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2, k = corSimples(x.pinturaCor, t) || 1; s.set(k, (s.get(k) || 0) + ar); } return s; };
  const antes = cores(m), outra = [...antes.keys()].find((k) => k > 1);
  por(m, { onde: 'cor', filamento: outra, camadas: [camada('grip', { tamanho: 2 })], fundo: 0.3, semSuporte: false });
  const marcadas = quantas(m);
  assert.ok(marcadas > 0 && marcadas < m.indices.length / 3 / 2, `${marcadas}`);
  const r = malhaComRelevo(m).malha, depois = cores(r);
  tudoFechado(r);
  assert.ok(Math.abs(depois.get(1) - antes.get(1)) / antes.get(1) < 0.01, 'o resto do boneco não mudou');
  assert.ok(depois.get(outra) >= antes.get(outra) * 0.99 && depois.get(outra) < antes.get(outra) * 1.6);
  const v = await idaEVolta(r);
  assert.equal(v.texturas, undefined);
});

test('o 3MF normal não leva a marca do app; simplificar leva a textura junto', async () => {
  const m = peca(W().sphere(15, 96).translate([0, 0, 15]));
  por(m, { onde: 'angulo', olha: 'lados' });
  const v = await idaEVolta(m);
  assert.equal(v.pinturaOutros, null);
  const t0 = m.indices.length / 3, parte = quantas(m) / t0;
  simplificarModelo(m, { objetos: [0], alvo: Math.round(t0 * 0.4), desvio: 0.2 });
  const t1 = m.indices.length / 3;
  assert.ok(t1 < t0 * 0.8, `${t0} → ${t1}`);
  assert.ok(Math.abs(quantas(m) / t1 - parte) < 0.25, `${parte} × ${quantas(m) / t1}`);
  tudoFechado(malhaComRelevo(m).malha);
});

test('girar, mover e crescer: o desenho vai junto e não estica', () => {
  const a = peca(cubo()), b = peca(cubo()), c = peca(cubo()), g = Math.SQRT1_2;
  for (const m of [a, b, c]) por(m, { semSuporte: false, onde: 'angulo', olha: 'lados' });
  // gira 45° em pé e anda
  assert.deepEqual(aplicarReceitas(b, [{ tipo: 'transformar', params: { acao: 'girar', objetos: [0], matriz: [g, g, 0, -g, g, 0, 0, 0, 1, 12, 5, 0] } }]).falhas, []);
  const ra = malhaComRelevo(a).malha, rb = malhaComRelevo(b).malha;
  tudoFechado(rb);
  assert.ok(Math.abs(volume(ra, ra.objetos[0]) - volume(rb, rb.objetos[0])) < 2, `${volume(ra, ra.objetos[0])} × ${volume(rb, rb.objetos[0])}`);
  // o dobro do tamanho: a mesma altura de relevo, com 4 vezes a área
  assert.deepEqual(aplicarReceitas(c, [{ tipo: 'transformar', params: { acao: 'tamanho', objetos: [0], matriz: [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0] } }]).falhas, []);
  const rc = malhaComRelevo(c).malha, va = volume(ra, ra.objetos[0]) - 27000, vc = volume(rc, rc.objetos[0]) - 216000;
  assert.ok(Math.abs(vc / va - 4) < 0.25, `${(vc / va).toFixed(2)}`);
});

test('adesivo por cima: em volta dele a textura de baixo continua', () => {
  const m = peca(cubo()), so = peca(cubo());
  por(m, { semSuporte: false });
  por(so, { semSuporte: false });
  por(m, { semSuporte: false, camadas: [camada('lyke')], projecao: 'adesivo', adesivo: { p: [0, -15, 15], n: [0, -1, 0], giro: 0, largura: 12 }, fundo: 0.4 });
  const ids = Object.values(m.texturas), cola = ids.find((x) => x.projecao === 'adesivo');
  assert.ok(ids.length === 2 && cola.resto && m.texturas[cola.resto].camadas[0].padrao === 'hexagono');
  const a = malhaComRelevo(so).malha, b = malhaComRelevo(m).malha;
  tudoFechado(b);
  // na mesma face, longe do adesivo: o topo do hexágono continua a 0,6; no adesivo, o topo é 0,4
  const topo = (x, quer) => { let t = 0; for (let v = 0; v < x.posicoes.length / 3; v++) { const p = vertice(x, v); if (p[1] < -14.9 && quer(p)) t = Math.max(t, -15 - p[1]); } return t; };
  const longe = (p) => Math.abs(p[0]) > 8 && Math.abs(p[0]) < 13 && p[2] > 3 && p[2] < 27, perto = (p) => Math.abs(p[0]) < 5 && Math.abs(p[2] - 15) < 1.5;
  assert.ok(Math.abs(topo(b, longe) - topo(a, longe)) < 0.02 && topo(b, longe) > 0.55, `${topo(b, longe)}`);
  assert.ok(Math.abs(topo(b, perto) - 0.4) < 0.03, `${topo(b, perto)}`);
  fazerTextura(m, { objetos: [0], tirar: true, onde: 'tudo' });
  assert.equal(m.texturas, null);
});

test('placa de amostras: 16 plaquinhas fechadas, com número, que cabem na mesa e não furam', async () => {
  const { malha, legenda } = criarPlacaDeAmostras();
  assert.equal(malha.objetos.length, 16);
  assert.deepEqual(legenda.map((x) => x.numero), Array.from({ length: 16 }, (_, i) => i + 1));
  tudoFechado(malha);
  malha.objetos.forEach((o, io) => {
    const c = caixaDoObjeto(malha, io);
    assert.ok(c.min[0] > 5 && c.min[1] > 5 && c.max[0] < 251 && c.max[1] < 251 && Math.abs(c.min[2]) < 1e-6, o.nome);
    assert.ok(c.max[2] >= 3.59 && c.max[2] < 4.3, `${o.nome}: ${c.max[2]}`);
  });
  const v = await idaEVolta(malha);
  assert.equal(v.objetos.length, 16);
});
