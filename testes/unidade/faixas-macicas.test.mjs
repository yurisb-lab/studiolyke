// Bloco 2.11: faixas maciças (a peça inteira, cada faixa de uma cor só por dentro e por fora).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { acharFaixas } from '../../js/oficina/nucleo/faixas.js';
import { bordasMacicas, marcarMacicas, escolherCortes, faixasDosCortes, perfilDeCores } from '../../js/oficina/nucleo/macicas.js';
import { corPrincipal } from '../../js/oficina/nucleo/selecao.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

registrarBiblioteca('earcut', earcut);
await carregarOperacoes(['faixas-macicas']);
const op = operacaoPronta('faixas-macicas');
const CAMISA = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos', 'tripo_convert_22b41b5c_fatiador.3mf');

/** Cano de 40 mm: listra (filamento 2) de Z 12 a 26 na frente (−Y) e "sobe" mm acima nas costas. */
function cano({ sobe = 0, onda = 1, extra = null } = {}) {
  return pintada(cilindro(15, 40, 160, 120), (x, y, z) => {
    const e = extra && extra(x, y, z);
    if (e != null) return e;
    const a = Math.atan2(y, x), d = y > 0 ? sobe : 0;
    return z > 12 + d + onda * Math.sin(5 * a) && z < 26 + d + onda * Math.sin(4 * a + 1) ? 2 : 0;
  });
}
const receita = (m, io = 0, opcoes = {}) => {
  const r = acharFaixas(m, io);
  return { objeto: io, nome: m.objetos[io].nome, bordas: bordasMacicas(r, { marcadas: opcoes.marcadas || new Set(r.bordas.filter((b) => b.deitada && b.deitada.z).map((b) => b.id)), deslocar: opcoes.deslocar, seguir: !!opcoes.seguir }) };
};
const v3 = (m, i) => [m.posicoes[i * 3], m.posicoes[i * 3 + 1], m.posicoes[i * 3 + 2]];

function fechada(m, p) {
  const ar = new Map();
  for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) for (let k = 0; k < 3; k++) {
    const a = m.indices[t * 3 + k], b = m.indices[t * 3 + (k + 1) % 3], ch = a < b ? `${a},${b}` : `${b},${a}`, x = ar.get(ch) || [0, 0];
    x[0]++; x[1] += a < b ? 1 : -1; ar.set(ch, x);
  }
  for (const [, x] of ar) if (x[0] % 2 !== 0 || x[1] !== 0) return false;
  return true;
}
function volume(m, p) {
  let s = 0;
  for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => v3(m, m.indices[t * 3 + k]));
    s += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return s;
}
/** Área de cada cor que aparece numa parte. */
function areas(m, o, p) {
  const r = {};
  for (let t = p.primeiroTriangulo; t < p.primeiroTriangulo + p.numTriangulos; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => v3(m, m.indices[t * 3 + k]));
    const u = b.map((x, e) => x - a[e]), v = c.map((x, e) => x - a[e]);
    const cor = corPrincipal(m.pinturaCor, t, filamentoDaParte(p, o));
    r[cor] = (r[cor] || 0) + 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  return r;
}
const alturas = (m, p) => {
  let lo = Infinity, hi = -Infinity;
  for (let k = p.primeiroTriangulo * 3; k < (p.primeiroTriangulo + p.numTriangulos) * 3; k++) { const z = m.posicoes[m.indices[k] * 3 + 2]; lo = Math.min(lo, z); hi = Math.max(hi, z); }
  return [lo, hi];
};

test('escolher as trocas: as cores se alternam, a repetida das costas e a solta ficam de fora', () => {
  const b = (id, z, de, para, peso) => ({ id, z, cores: [de, para], peso, faixa: 2 });
  const r = escolherCortes([b(1, 12, 1, 2, 50), b(2, 15, 1, 2, 5), b(3, 26, 2, 1, 50), b(4, 29, 2, 1, 5), b(5, 33, 3, 4, 8)]);
  assert.deepEqual(r.cortes.map((x) => x.id), [1, 3]);
  assert.deepEqual(r.fora, [{ id: 2, motivo: 'repetida' }, { id: 4, motivo: 'repetida' }, { id: 5, motivo: 'solta' }]);
  assert.deepEqual(escolherCortes([]), { cortes: [], fora: [] });
  // duas trocas coladas: vale a de mais borda
  assert.deepEqual(escolherCortes([b(1, 12, 1, 2, 50), b(2, 12.4, 2, 1, 9)]).fora, [{ id: 2, motivo: 'fina' }]);
});

test('perfil e faixas: a cor da ponta é a que mais aparece nela', () => {
  const m = cano({ onda: 0 });
  const perfil = perfilDeCores(m, m.objetos[0], (t) => corPrincipal(m.pinturaCor, t, 1));
  const total = Object.values(perfil.cores).flat().reduce((s, x) => s + x, 0);
  assert.ok(Math.abs(total - (2 * Math.PI * 15 * 40 + 2 * Math.PI * 225)) < 10, `área ${total}`);
  const f = faixasDosCortes(perfil, [{ z: 12, cores: [1, 2] }, { z: 26, cores: [2, 1] }]);
  assert.deepEqual(f.map((x) => x.filamento), [1, 2, 1]);
  assert.deepEqual(faixasDosCortes(perfil, []), []);
});

test('listra ondulada: 1 peça com 3 partes fechadas, uma cor só em cada, mesmo volume', async () => {
  const m = cano();
  const p = receita(m);
  const antes = volume(m, m.objetos[0]);
  const { info } = op.aplicar(m, p);
  assert.equal(m.objetos.length, 1);
  const o = m.objetos[0];
  assert.equal(o.nome, 'Perna');
  assert.deepEqual(o.partes.map((q) => [q.nome, q.extrusora]), [['Faixa 1', 1], ['Faixa 2', 2], ['Faixa 3', 1]]);
  assert.ok(o.partes.every((q) => fechada(m, q)), 'fechadas');
  const soma = o.partes.reduce((s, q) => s + volume(m, q), 0);
  assert.ok(Math.abs(soma - antes) < antes * 1e-6, `volume ${soma} × ${antes}`);
  for (const q of o.partes) assert.deepEqual(Object.keys(areas(m, o, q)), [String(q.extrusora)], q.nome);
  assert.equal(info.desenhos, 0);
  assert.equal(info.misturadas, 0);
  assert.equal(info.trocas, 2);
  assert.deepEqual(m.placas.map((x) => x.objetos), [[0]]);
  // empilhadas: uma começa onde a outra acaba
  const z = o.partes.map((q) => alturas(m, q));
  assert.ok(Math.abs(z[0][1] - z[1][0]) < 1e-6 && Math.abs(z[1][1] - z[2][0]) < 1e-6, JSON.stringify(z));
  assert.ok(Math.abs(z[0][1] - 12) < 1 && Math.abs(z[1][1] - 26) < 1, JSON.stringify(z));
  // 3MF de ida e volta
  const g = await gravar3mf(m);
  const lida = await ler3mf(Buffer.concat(g.pedacos.map((x) => Buffer.from(x.buffer, x.byteOffset, x.length))), JSZip);
  assert.equal(lida.objetos.length, 1);
  assert.deepEqual(lida.objetos[0].partes.map((q) => filamentoDaParte(q, lida.objetos[0])), [1, 2, 1]);
});

test('costas em outra altura: seguem a frente', () => {
  const m = cano({ sobe: 5, onda: 0.4 });
  op.aplicar(m, receita(m));
  const o = m.objetos[0];
  assert.equal(o.partes.length, 3);
  const z = o.partes.map((q) => alturas(m, q));
  assert.ok(Math.abs(z[0][1] - 12) < 0.8 && Math.abs(z[1][1] - 26) < 0.8, `altura da frente: ${JSON.stringify(z)}`);
  for (const q of o.partes) assert.deepEqual(Object.keys(areas(m, o, q)), [String(q.extrusora)], `${q.nome} de uma cor só`);
});

test('desenhos ficam: escudo de outra cor e escudo na cor da listra vizinha', () => {
  // na frente: um retângulo da cor 3 na faixa de cima e um da cor 1 no meio da listra
  const extra = (x, y, z) => (y < -11 && Math.abs(x) < 5 && z > 30 && z < 36 ? 3 : y < -11 && Math.abs(x) < 4 && z > 15 && z < 23 ? 0 : null);
  const m = cano({ onda: 0.4, extra });
  const { info } = op.aplicar(m, receita(m));
  const o = m.objetos[0];
  const a = o.partes.map((q) => areas(m, o, q));
  assert.ok(a[2][3] > 50, `escudo de outra cor: ${JSON.stringify(a[2])}`);
  assert.ok(a[1][1] > 50, `escudo na cor da listra: ${JSON.stringify(a[1])}`);
  assert.equal(info.desenhos, 2);
  assert.ok(info.misturadas > 12 && info.misturadas < 18, `${info.misturadas} mm com mais de uma cor`);
});

test('mover a borda muda a altura da troca; sem borda ou sem pintura dá erro e não estraga', () => {
  const m = cano();
  const r = acharFaixas(m, 0);
  const id = [...r.bordas].sort((a, b) => a.deitada.z - b.deitada.z)[0].id;
  const p = receita(m, 0, { deslocar: { [id]: 2 } });
  const n = m.indices, objetos = m.objetos;
  assert.throws(() => op.aplicar(m, { ...p, bordas: [] }), /Nenhuma troca/);
  assert.throws(() => op.aplicar(m, { ...p, objeto: 9 }), /não existe/);
  assert.throws(() => op.aplicar({ ...m, pinturaCor: null }, p), /pintura/);
  assert.ok(m.indices === n && m.objetos === objetos, 'o modelo não mudou');
  op.aplicar(m, p);
  assert.ok(Math.abs(alturas(m, m.objetos[0].partes[0])[1] - (r.bordas.find((b) => b.id === id).deitada.z + 2)) < 1e-3);
});

/** Cano com um sulco em relevo que sobe e desce (±3 mm) e a pintura serrilhada perto dele. */
function canoComSulco() {
  const marca = (a) => 14 + 3 * Math.cos(2 * a), geo = cilindro(15, 40, 220, 160);
  const P = geo.posicoes;
  for (let v = 0; v < P.length / 3; v++) {
    const r = Math.hypot(P[v * 3], P[v * 3 + 1]);
    if (r < 1) continue;
    const d = Math.abs(P[v * 3 + 2] - marca(Math.atan2(P[v * 3 + 1], P[v * 3])));
    if (d < 0.4) { const k = (r - 0.5 * (1 - d / 0.4)) / r; P[v * 3] *= k; P[v * 3 + 1] *= k; }
  }
  const m = pintada(geo, (x, y, z) => { const a = Math.atan2(y, x); return z > marca(a) + 0.5 + 0.25 * Math.sin(40 * a) ? 2 : 0; });
  return { m, marca };
}

test('seguir a marca: a troca acompanha o sulco curvo, por dentro e por fora', async () => {
  const { m, marca } = canoComSulco();
  const an = acharFaixas(m, 0);
  assert.equal(marcarMacicas(an, new Set()).size, 1, 'a borda curva que dá a volta vem marcada, uma vez');
  const p = receita(m, 0, { seguir: true });
  assert.equal(p.bordas.length, 1);
  const l = p.bordas[0].linha;
  let pior = 0;
  for (let i = 0; i < l.length; i += 3) pior = Math.max(pior, Math.abs(l[i + 2] - marca(Math.atan2(l[i + 1], l[i]))));
  assert.ok(pior < 0.45, `a linha fica no sulco (${pior.toFixed(2)} mm)`);
  const antes = volume(m, m.objetos[0]), P0 = m.posicoes.slice();
  const { info } = op.aplicar(m, p);
  const o = m.objetos[0];
  assert.equal(o.partes.length, 2);
  assert.ok(o.partes.every((q) => fechada(m, q)));
  const soma = o.partes.reduce((s, q) => s + volume(m, q), 0);
  assert.ok(Math.abs(soma - antes) < antes * 1e-4, `sem fresta entre as faixas: ${soma} × ${antes}`);
  for (const q of o.partes) assert.deepEqual(Object.keys(areas(m, o, q)), [String(q.extrusora)], `${q.nome} de uma cor só`);
  // (o STL vai para o meio da mesa ao juntar as faixas: mede a partir do centro da peça)
  const meio = [0, 1].map((e) => { let a = Infinity, b = -Infinity; for (const k of m.indices) { a = Math.min(a, m.posicoes[k * 3 + e]); b = Math.max(b, m.posicoes[k * 3 + e]); } return (a + b) / 2; });
  const aqui = (v) => { const [x, y, z] = v3(m, v); return [x - meio[0], y - meio[1], z]; };
  // o topo da faixa de baixo, na superfície, anda com o sulco
  const q = o.partes[0];
  let longe = 0, ver = 0;
  const topo = new Map();
  for (let k = q.primeiroTriangulo * 3; k < (q.primeiroTriangulo + q.numTriangulos) * 3; k++) {
    const [x, y, z] = aqui(m.indices[k]);
    if (Math.hypot(x, y) < 14) continue;
    const s = Math.round((Math.atan2(y, x) * 18) / Math.PI);
    topo.set(s, Math.max(topo.get(s) ?? -Infinity, z));
  }
  for (const [s, z] of topo) { ver++; longe = Math.max(longe, Math.abs(z - marca((s * Math.PI) / 18))); }
  assert.ok(ver >= 36 && longe < 1, `${ver} direções, até ${longe.toFixed(2)} mm do sulco`);
  assert.ok(info.misturadas > 5 && info.misturadas < 8, `camadas com as duas cores: ${info.misturadas} mm`);
  // os pontos de antes ficam onde estavam
  const novos = new Set();
  for (let v = 0; v < m.posicoes.length / 3; v++) novos.add(aqui(v).map((x) => (x + 0).toFixed(4).replace('-0.0000', '0.0000')).join());
  let faltam = 0;
  for (let v = 0; v < P0.length / 3; v++) if (!novos.has([P0[v * 3], P0[v * 3 + 1], P0[v * 3 + 2]].map((x) => x.toFixed(4).replace('-0.0000', '0.0000')).join())) faltam++;
  assert.ok(faltam < 5, `${faltam} pontos mudaram de lugar`);
});

test('a camisa do Tripo: 5 faixas fechadas, escudo, gola e punho no lugar, vizinhas intactas', { skip: !existsSync(CAMISA) }, async () => {
  const m = await ler3mf(readFileSync(CAMISA), JSZip);
  const io = m.objetos.findIndex((o) => o.nome === 'tripo_part_0');
  const r = acharFaixas(m, io);
  const n = m.objetos.length, outras = m.objetos.filter((_, i) => i !== io).map((o) => [o.nome, o.numTriangulos, o.partes.length]);
  const antes = volume(m, m.objetos[io]);
  const { info } = op.aplicar(m, receita(m, io, { seguir: true, marcadas: new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id)) }));
  assert.equal(m.objetos.length, n);
  const o = m.objetos[info.objeto];
  assert.deepEqual(m.objetos.filter((x) => x !== o).map((x) => [x.nome, x.numTriangulos, x.partes.length]), outras);
  assert.deepEqual(o.partes.map((q) => q.extrusora), [6, 5, 6, 5, 6]);
  assert.ok(Math.abs(o.partes.reduce((s, q) => s + volume(m, q), 0) - antes) < Math.abs(antes) * 1e-5, 'mesmo volume: sem fresta entre as faixas');
  const a = o.partes.map((q) => areas(m, o, q));
  assert.ok(a[3][6] > 60, `escudo azul na listra vermelha (${a[3][6]})`);
  assert.ok(a[4][3] > 300, `gola branca (${a[4][3]})`);
  assert.ok(a[4][5] > 200, `punho vermelho (${a[4][5]})`);
  for (const k of [0, 1, 2]) assert.ok(a[k][o.partes[k].extrusora] / Object.values(a[k]).reduce((s, x) => s + x, 0) > 0.995, `faixa ${k + 1} de uma cor só ${JSON.stringify(a[k])}`);
  // a marca sobe do lado (Z 13) e desce na frente (Z 9): a faixa de baixo acompanha
  const topo = (x0, x1, y0, y1) => { let h = -Infinity; const q = o.partes[0]; for (let k = q.primeiroTriangulo * 3; k < (q.primeiroTriangulo + q.numTriangulos) * 3; k++) { const [x, y, z] = v3(m, m.indices[k]); if (x > x0 && x < x1 && y > y0 && y < y1) h = Math.max(h, z); } return h; };
  const frente = topo(130, 145, 0, 135), lado = topo(180, 300, 140, 160);
  assert.ok(Math.abs(frente - 9) < 0.7 && Math.abs(lado - 13.2) < 0.7, `frente Z ${frente.toFixed(1)}, lado Z ${lado.toFixed(1)}`);
});
