// Etapa 1.10a — peças inteiras: mover (e a base de girar/espelhar da 1.10b),
// excluir, duplicar, renomear e os avisos da mesa. Desfazer exato, pintura e
// cor suave preservadas e 3MF ida e volta com as peças no lugar certo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { lerObj } from '../../js/base/io/obj.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { caixaDoObjeto, origemPlaca } from '../../js/base/placas.js';
import { avisosDasPecas, avisosDaExportacao, translacao, placaNoPonto } from '../../js/base/pecas.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { operacao, aplicarReceitas } from '../../js/oficina/operacoes.js';
import { objCubos, conferenciaPintura3mf } from '../gerar-modelos.mjs';
import { IMPRESSORA } from '../../js/config.js';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

const transformar = operacao('transformar');
const pecas = operacao('pecas');
const renomear = operacao('renomear');

async function gravarEReler(malha) {
  const r = await gravar3mf(malha);
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  const m = await ler3mf(buf, JSZip);
  if (m.pinturaCor) atualizarResumo(m);
  return m;
}

const cubos = () => garantirEstrutura(lerObj(new TextEncoder().encode(objCubos())));

async function conferencia() {
  const bytes = await conferenciaPintura3mf();
  const m = await ler3mf(Buffer.from(bytes), JSZip);
  if (m.pinturaCor) atualizarResumo(m);
  return m;
}

/** Volume com sinal de um objeto (positivo = normais para fora). */
function volume(m, io) {
  const o = m.objetos[io], p = m.posicoes, idx = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  return v;
}

/** Códigos da pintura de cada triângulo de um objeto (texto, para comparar). */
function pinturaDo(m, io) {
  const o = m.objetos[io], pc = m.pinturaCor;
  const r = [];
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    r.push(pc ? Array.from(pc.codigos.subarray(pc.inicio[t], pc.inicio[t + 1])).join(',') : '');
  }
  return r;
}

const perto = (a, b, f = 1e-3) => a.every((x, i) => Math.abs(x - b[i]) <= f);

test('mover: só a peça escolhida anda, vai para o espaço da placa e o desfazer volta exato', () => {
  const m = cubos();
  const antes = Float32Array.from(m.posicoes);
  const c0 = caixaDoObjeto(m, 0), c1 = caixaDoObjeto(m, 1);
  const p = { acao: 'mover', objetos: [1], matriz: translacao([10, 5, 0]), nome: 'Cubo pequeno' };
  const r = transformar.aplicar(m, p, { guardarVolta: true });
  assert.ok(m.objetos.every((o) => o.matriz), 'as peças passam para o espaço da placa');
  const d0 = caixaDoObjeto(m, 0), d1 = caixaDoObjeto(m, 1);
  // as duas foram para a placa juntas (mesmo deslocamento); a pequena andou +10, +5 a mais
  const levar = [d0.min[0] - c0.min[0], d0.min[1] - c0.min[1], d0.min[2] - c0.min[2]];
  assert.ok(perto([d1.min[0] - c1.min[0] - levar[0], d1.min[1] - c1.min[1] - levar[1], d1.min[2] - c1.min[2] - levar[2]], [10, 5, 0]));
  assert.ok(r.transformacoes.length === 2, 'a tela recebe o deslocamento das duas');
  assert.match(transformar.rotulo(p), /Mover Cubo pequeno \(X \+10, Y \+5 mm\)/);
  transformar.desfazer(m, p, r.volta);
  assert.ok(m.objetos.every((o) => o.matriz === null));
  for (let i = 0; i < antes.length; i++) assert.ok(Math.abs(m.posicoes[i] - antes[i]) < 1e-4);
});

test('mover para outra placa: a peça passa a ser daquela placa e o 3MF sai com ela lá', async () => {
  const m = cubos();
  operacao('placas').aplicar(m, { acao: 'nova' });
  const o1 = origemPlaca(1, 2);
  const c = caixaDoObjeto(m, 1);
  const alvo = [o1[0] + 128, o1[1] + 128];
  transformar.aplicar(m, { acao: 'mover', objetos: [1], matriz: translacao([alvo[0] - (c.min[0] + c.max[0]) / 2, alvo[1] - (c.min[1] + c.max[1]) / 2, 0]) });
  assert.deepEqual(m.placas.map((pl) => pl.objetos), [[0], [1]]);
  assert.equal(placaNoPonto(m, alvo[0], alvo[1]), 1);
  const r = await gravarEReler(m);
  assert.deepEqual(r.placas.map((pl) => pl.objetos), [[0], [1]]);
  for (const io of [0, 1]) assert.ok(perto(caixaDoObjeto(r, io).min, caixaDoObjeto(m, io).min), `peça ${io} no mesmo lugar`);
});

test('mover peça pintada (pintura fina e peça espelhada): a pintura volta igual do 3MF', async () => {
  const m = await conferencia();
  const n = m.objetos.length;
  assert.ok(n >= 2);
  const antes = m.objetos.map((_, io) => pinturaDo(m, io));
  for (let io = 0; io < n; io++) transformar.aplicar(m, { acao: 'mover', objetos: [io], matriz: translacao([3 + io, -7, 0]) });
  const r = await gravarEReler(m);
  for (let io = 0; io < n; io++) {
    assert.deepEqual(pinturaDo(r, io), antes[io], `pintura do objeto ${io}`);
    assert.ok(perto(caixaDoObjeto(r, io).min, caixaDoObjeto(m, io).min, 1e-3));
  }
});

test('girar e espelhar (base da 1.10b): normais para fora, pintura e posição voltam do 3MF; desfazer exato', async () => {
  const m = await conferencia();
  const antesPos = Float64Array.from(m.posicoes);
  const antesIdx = Uint32Array.from(m.indices);
  const vol = volume(m, 0);
  const pint = pinturaDo(m, 0);
  const c = caixaDoObjeto(m, 0);
  const cx = (c.min[0] + c.max[0]) / 2, cy = (c.min[1] + c.max[1]) / 2;
  // espelho em X em volta do centro da peça
  const espelho = [-1, 0, 0, 0, 1, 0, 0, 0, 1, 2 * cx, 0, 0];
  const r1 = transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: espelho }, { guardarVolta: true });
  assert.ok(Math.abs(volume(m, 0) - vol) < Math.abs(vol) * 1e-6, 'o volume continua positivo');
  // giro de 90° em Z em volta do centro
  const g = [0, 1, 0, -1, 0, 0, 0, 0, 1, cx + cy, cy - cx, 0];
  const r2 = transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: g }, { guardarVolta: true });
  const r = await gravarEReler(m);
  assert.deepEqual(pinturaDo(r, 0), pint, 'a pintura segue a peça espelhada e girada');
  assert.ok(perto(caixaDoObjeto(r, 0).min, caixaDoObjeto(m, 0).min, 1e-3));
  assert.ok(volume(r, 0) > 0);
  transformar.desfazer(m, { acao: 'mover', objetos: [0], matriz: g }, r2.volta);
  transformar.desfazer(m, { acao: 'mover', objetos: [0], matriz: espelho }, r1.volta);
  assert.deepEqual(Array.from(m.indices), Array.from(antesIdx));
  for (let i = 0; i < antesPos.length; i++) assert.equal(m.posicoes[i], antesPos[i]);
});

test('peças grudadas (pontos em comum) não se movem sozinhas', () => {
  const m = cubos();
  // gruda: o primeiro triângulo do cubo pequeno passa a usar um vértice do grande
  m.indices[m.objetos[1].primeiroTriangulo * 3] = m.indices[0];
  assert.throws(() => transformar.aplicar(m, { acao: 'mover', objetos: [1], matriz: translacao([1, 0, 0]) }), /grudada/);
});

test('excluir: some a peça, as outras ficam com pintura, placas e faixas certas', async () => {
  const m = await conferencia();
  const n = m.objetos.length;
  const nomes = m.objetos.map((o) => o.nome);
  const pint = m.objetos.map((_, io) => pinturaDo(m, io));
  const triOutros = m.objetos.reduce((s, o, io) => s + (io === 0 ? 0 : o.numTriangulos), 0);
  pecas.aplicar(m, { acao: 'excluir', objetos: [0] });
  assert.equal(m.objetos.length, n - 1);
  assert.equal(m.indices.length / 3, triOutros);
  assert.deepEqual(m.objetos.map((o) => o.nome), nomes.slice(1));
  for (let io = 0; io < n - 1; io++) assert.deepEqual(pinturaDo(m, io), pint[io + 1]);
  assert.deepEqual(m.placas.flatMap((pl) => pl.objetos).sort(), m.objetos.map((_, i) => i));
  const r = await gravarEReler(m);
  assert.equal(r.objetos.length, n - 1);
  for (let io = 0; io < n - 1; io++) assert.deepEqual(pinturaDo(r, io), pint[io + 1]);
  // todas: fica a mesa vazia (aba Criar), com as placas
  pecas.aplicar(m, { acao: 'excluir', objetos: m.objetos.map((_, i) => i) });
  assert.deepEqual([m.objetos.length, m.indices.length, m.posicoes.length, m.pinturaCor], [0, 0, 0, null]);
  assert.ok(m.placas.length >= 1 && m.placas.every((p) => p.objetos.length === 0));
});

test('duplicar: cópias com a mesma pintura, sem encostar, na mesma placa; 3MF ida e volta', async () => {
  const m = await conferencia();
  const n = m.objetos.length;
  const pint = pinturaDo(m, 0);
  const vol = volume(m, 0);
  const r = pecas.aplicar(m, { acao: 'duplicar', objetos: [0], copias: 2 });
  assert.equal(r.info.pecas, 2);
  assert.equal(m.objetos.length, n + 2);
  assert.deepEqual(m.objetos.slice(n).map((o) => o.nome), [`${m.objetos[0].nome} (2)`, `${m.objetos[0].nome} (3)`]);
  for (const io of [n, n + 1]) {
    assert.deepEqual(pinturaDo(m, io), pint);
    assert.ok(Math.abs(volume(m, io) - vol) < Math.abs(vol) * 1e-6);
    assert.ok(m.placas[0].objetos.includes(io), 'na mesma placa');
  }
  const avisos = avisosDasPecas(m);
  assert.deepEqual(avisos.filter((a) => a.tipo === 'encosta' || a.tipo === 'fora'), [], 'nenhuma cópia encosta nem sai da mesa');
  const rr = await gravarEReler(m);
  assert.equal(rr.objetos.length, n + 2);
  for (const io of [n, n + 1]) assert.deepEqual(pinturaDo(rr, io), pint);
});

test('duplicar sem lugar na placa: vai para uma placa nova', () => {
  const m = cubos();
  // o cubo grande vira um bloco de 200 mm: duas cópias não cabem na mesma mesa
  transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: translacao([0, 0, 0]) });
  const c = caixaDoObjeto(m, 0);
  const cx = (c.min[0] + c.max[0]) / 2, cy = (c.min[1] + c.max[1]) / 2;
  transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: [20, 0, 0, 0, 20, 0, 0, 0, 1, cx - 20 * cx, cy - 20 * cy, 0] });
  transformar.aplicar(m, { acao: 'mover', objetos: [1], matriz: translacao([0, 200, 0]) });
  const r = pecas.aplicar(m, { acao: 'duplicar', objetos: [0], copias: 1 });
  assert.equal(m.placas.length, 2);
  assert.ok(m.placas[1].objetos.includes(2));
  assert.match(r.info.avisos[0], /placa nova/);
});

test('duplicar leva a cor suave dos cantos junto', () => {
  const m = cubos();
  const nt = m.indices.length / 3;
  m.corSuave = new Uint8Array(nt * 9);
  for (let i = 0; i < m.corSuave.length; i++) m.corSuave[i] = (i * 7) % 251;
  const o = m.objetos[1];
  const antes = Array.from(m.corSuave.subarray(o.primeiroTriangulo * 9, (o.primeiroTriangulo + o.numTriangulos) * 9));
  pecas.aplicar(m, { acao: 'duplicar', objetos: [1], copias: 1 });
  const c = m.objetos[2];
  assert.deepEqual(Array.from(m.corSuave.subarray(c.primeiroTriangulo * 9, (c.primeiroTriangulo + c.numTriangulos) * 9)), antes);
});

test('renomear: peça e parte, com desfazer; o nome vai para o 3MF', async () => {
  const m = cubos();
  const p = { objeto: 1, nome: '  Tampa\n da caixa ', antes: m.objetos[1].nome };
  const r = renomear.aplicar(m, p);
  assert.equal(m.objetos[1].nome, 'Tampa da caixa');
  assert.equal(m.objetos[1].partes[0].nome, 'Tampa da caixa');
  const rr = await gravarEReler(m);
  assert.equal(rr.objetos[1].nome, 'Tampa da caixa');
  renomear.desfazer(m, p, r.volta);
  assert.equal(m.objetos[1].nome, 'Cubo pequeno');
  assert.throws(() => renomear.aplicar(m, { objeto: 1, nome: '   ' }), /nome/);
});

test('avisos da mesa: fora da placa, alta demais, acima da mesa e encostando', () => {
  const m = cubos();
  transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: translacao([0, 0, 0]) });
  assert.deepEqual(avisosDasPecas(m), []);
  // o grande passa da borda
  const c = caixaDoObjeto(m, 0);
  transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: translacao([IMPRESSORA.mesaX - c.max[0] + 5, 0, 0]) });
  assert.deepEqual(avisosDasPecas(m).map((a) => a.tipo), ['fora']);
  // o pequeno em cima do grande (encostando) e suspenso
  const g = caixaDoObjeto(m, 0), p = caixaDoObjeto(m, 1);
  transformar.aplicar(m, { acao: 'mover', objetos: [1], matriz: translacao([g.min[0] - p.min[0] - 3, g.min[1] - p.min[1] + 1, 2]) });
  const tipos = avisosDasPecas(m).map((a) => a.tipo).sort();
  assert.deepEqual(tipos, ['encosta', 'fora', 'solta']);
  // alto demais: 30 × na altura
  transformar.aplicar(m, { acao: 'mover', objetos: [1], matriz: [1, 0, 0, 0, 1, 0, 0, 0, 60, 0, 0, 0] });
  assert.ok(avisosDasPecas(m).some((a) => a.tipo === 'alta'));
});

test('receitas refazem igual (reabrir o projeto)', () => {
  const a = cubos(), b = cubos();
  const receitas = [
    { tipo: 'transformar', params: { acao: 'mover', objetos: [1], matriz: translacao([12, -3, 0]) } },
    { tipo: 'renomear', params: { objeto: 0, nome: 'Base' } },
    { tipo: 'pecas', params: { acao: 'duplicar', objetos: [1], copias: 2 } },
    { tipo: 'pecas', params: { acao: 'excluir', objetos: [0] } },
  ];
  for (const r of receitas) operacao(r.tipo).aplicar(a, r.params);
  const { falhas } = aplicarReceitas(b, receitas);
  assert.deepEqual(falhas, []);
  assert.deepEqual(Array.from(b.posicoes), Array.from(a.posicoes));
  assert.deepEqual(b.objetos.map((o) => o.nome), a.objetos.map((o) => o.nome));
  assert.deepEqual(b.placas.map((pl) => pl.objetos), a.placas.map((pl) => pl.objetos));
});

// --- etapa 1.10b: girar, tamanho, espelhar, deitar e gramas ---------------------

import { rotacao, escala, espelho, deitarNaFace, aplicarNoPonto, volumeEArea, estimarGramas, caixaDepoisDe } from '../../js/base/pecas.js';

test('girar: 90° em cada eixo no sentido certo, em volta do ponto dado', () => {
  const c = [10, 20, 30];
  const r = (e, p) => aplicarNoPonto(rotacao(e, 90, c), p).map((v) => +v.toFixed(9));
  assert.deepEqual(r('z', [11, 20, 30]), [10, 21, 30]);
  assert.deepEqual(r('x', [10, 21, 30]), [10, 20, 31]);
  assert.deepEqual(r('y', [10, 20, 31]), [11, 20, 30]);
  assert.deepEqual(aplicarNoPonto(rotacao('z', 37, c), c).map((v) => +v.toFixed(9)), c);
});

test('deitar pela face: a normal da face vai para baixo', () => {
  for (const n of [[1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.3, -0.5, 0.8]]) {
    const T = deitarNaFace(n, [0, 0, 0]);
    const l = Math.hypot(...n);
    const q = aplicarNoPonto(T, n.map((v) => v / l));
    assert.ok(Math.abs(q[0]) < 1e-9 && Math.abs(q[1]) < 1e-9 && Math.abs(q[2] + 1) < 1e-9, `normal ${n}`);
  }
});

test('girar 90° uma peça pintada: volume, pintura e 3MF ida e volta', async () => {
  const m = await conferencia();
  const c = caixaDoObjeto(m, 0);
  const centro = [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
  const vol = volumeEArea(m, [0]).volume;
  const pint = pinturaDo(m, 0);
  transformar.aplicar(m, { acao: 'girar', eixo: 'x', graus: 90, objetos: [0], matriz: rotacao('x', 90, centro) });
  const c2 = caixaDoObjeto(m, 0);
  assert.ok(perto([c2.max[1] - c2.min[1], c2.max[2] - c2.min[2]], [c.max[2] - c.min[2], c.max[1] - c.min[1]], 1e-3), 'Y e Z trocam de medida');
  assert.ok(Math.abs(volumeEArea(m, [0]).volume - vol) < vol * 1e-6);
  assert.match(transformar.rotulo({ acao: 'girar', eixo: 'x', graus: 90, nome: 'Cubo' }), /Girar Cubo 90° em X/);
  const r = await gravarEReler(m);
  assert.deepEqual(pinturaDo(r, 0), pint);
  assert.ok(perto(caixaDoObjeto(r, 0).min, c2.min, 1e-3));
});

test('tamanho: 150 % em volta do centro de baixo (continua na mesa), volume × 3,375', () => {
  const m = cubos();
  transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: translacao([0, 0, 0]) });
  const c = caixaDoObjeto(m, 0);
  const base = [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]];
  const v0 = volumeEArea(m, [0]).volume;
  const T = escala([1.5, 1.5, 1.5], base);
  const prev = caixaDepoisDe(m, [0], T);
  transformar.aplicar(m, { acao: 'tamanho', fatores: [1.5, 1.5, 1.5], objetos: [0], matriz: T });
  const c2 = caixaDoObjeto(m, 0);
  assert.ok(perto(c2.min, prev.min) && perto(c2.max, prev.max), 'caixaDepoisDe prevê a caixa');
  assert.ok(Math.abs(c2.min[2] - c.min[2]) < 1e-6, 'continua apoiada');
  assert.ok(Math.abs(volumeEArea(m, [0]).volume / v0 - 3.375) < 1e-4);
  assert.match(transformar.rotulo({ acao: 'tamanho', fatores: [1.5, 1.5, 1.5], nome: 'Cubo' }), /Tamanho Cubo 150 %/);
});

test('espelhar: normais para fora e 3MF ida e volta com a peça espelhada', async () => {
  const m = cubos();
  transformar.aplicar(m, { acao: 'mover', objetos: [0], matriz: translacao([0, 0, 0]) });
  const c = caixaDoObjeto(m, 1);
  transformar.aplicar(m, { acao: 'espelhar', eixo: 'y', objetos: [1], matriz: espelho('y', [0, (c.min[1] + c.max[1]) / 2, 0]) });
  assert.ok(volume(m, 1) > 0);
  assert.ok(perto(caixaDoObjeto(m, 1).min, c.min, 1e-4));
  const r = await gravarEReler(m);
  assert.ok(volume(r, 1) > 0);
  assert.ok(perto(caixaDoObjeto(r, 1).min, c.min, 1e-3));
});

test('gramas: cubo maciço pequeno ~ maciço; cubo grande ~ casca + 15 %', () => {
  // 10 mm: volume 1000, área 600 → casca 504, miolo 496 × 0,15
  const g = estimarGramas(1000, 600);
  assert.ok(Math.abs(g - ((504 + 496 * 0.15) / 1000) * 1.24) < 1e-9);
  // cubo de 2 mm: a casca é o cubo inteiro
  assert.ok(Math.abs(estimarGramas(8, 24) - (8 / 1000) * 1.24) < 1e-12);
});

// v0.1.38: o Patrick do Tripo (OBJ) saiu no Bambu com peças passando da placa, sem aviso
/** Dois cubos de OBJ (sem posição na placa) afastados de "longe" mm em Y. */
function cubosAfastados(longe, alto = 10) {
  const txt = `o A\nv 0 0 0\nv 10 0 0\nv 10 10 0\nv 0 10 0\nv 0 0 ${alto}\nv 10 0 ${alto}\nv 10 10 ${alto}\nv 0 10 ${alto}\n`
    + 'f 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n'
    + `o B\nv 0 ${longe} 0\nv 10 ${longe} 0\nv 10 ${longe + 10} 0\nv 0 ${longe + 10} 0\nv 0 ${longe} 10\nv 10 ${longe} 10\nv 10 ${longe + 10} 10\nv 0 ${longe + 10} 10\n`
    + 'f 9 12 11 10\nf 13 14 15 16\nf 9 10 14 13\nf 10 11 15 14\nf 11 12 16 15\nf 12 9 13 16\n';
  return garantirEstrutura(lerObj(new TextEncoder().encode(txt)));
}

test('avisos da exportação: OBJ que não cabe junto na placa 1, peça alta, e "arrumar" resolve', async () => {
  // juntos cabem (100 mm): nada a avisar
  assert.deepEqual(avisosDaExportacao(cubosAfastados(100)), []);
  // 300 mm de ponta a ponta: a exportação centraliza na placa 1 e as duas passam da borda
  const m = cubosAfastados(290);
  const av = avisosDaExportacao(m);
  assert.equal(av.length, 2, JSON.stringify(av));
  assert.ok(av.every((a) => a.tipo === 'fora' && /passa da borda da placa 1/.test(a.texto)));
  // o 3MF sai mesmo assim com elas fora da placa (é o que o Bambu acusa)
  const volta = await gravarEReler(cubosAfastados(290));
  const fora = avisosDasPecas(volta).filter((a) => a.tipo === 'fora');
  assert.equal(fora.length, 2);
  // arrumar nas placas: cabem (as duas na placa 1, lado a lado) e não sobra aviso
  aplicarReceitas(m, [{ tipo: 'placas', params: { acao: 'arrumar', placa: null } }]);
  assert.deepEqual(avisosDaExportacao(m), []);
  // peça mais alta que a A1
  const alta = avisosDaExportacao(cubosAfastados(20, IMPRESSORA.alturaMax + 10));
  assert.equal(alta.length, 1);
  assert.equal(alta[0].tipo, 'alta');
});
