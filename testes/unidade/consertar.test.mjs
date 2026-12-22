// Etapa 1.11a — conferir e consertar a malha (conserto leve): cada defeito dos modelos
// do Meshy/Tripo é achado e consertado, a malha fica fechada, a pintura do Bambu vai
// junto, e o 3MF consertado volta igual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { diagnosticar, frasesDoResumo } from '../../js/oficina/nucleo/diagnostico.js';
import { consertarMalha } from '../../js/oficina/ops/consertar.js';
import { operacao, aplicarReceitas } from '../../js/oficina/operacoes.js';
import { inverterCodigo, pedacos, pintarPorRegiao, folha } from '../../js/base/io/pintura-bambu.js';
import * as M from '../modelos-reparo.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODELOS = join(RAIZ, 'testes', 'modelos');

const diag = (m) => diagnosticar(m, { earcut });
const chaves = (d) => frasesDoResumo(d.total).map((f) => f.chave);
/** Sobrou algo que o conserto leve resolve? */
const temConsertavel = (d) => chaves(d).some((k) => k !== 'cruzamentos' && k !== 'soltas'); // (esses dois só avisam)

/**
 * Conferência independente: cada parte fechada (cada aresta em exatamente 2 triângulos,
 * em sentidos opostos) e com volume positivo. Devolve o volume de cada parte.
 */
function conferirFechada(m) {
  const volumes = [];
  for (const { parte } of todasAsPartes(m)) {
    const ar = new Map();
    let vol = 0;
    const P = m.posicoes, I = m.indices;
    for (let t = parte.primeiroTriangulo; t < parte.primeiroTriangulo + parte.numTriangulos; t++) {
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        const chave = a < b ? `${a},${b}` : `${b},${a}`;
        const x = ar.get(chave) || { n: 0, s: 0 };
        x.n++;
        x.s += a < b ? 1 : -1;
        ar.set(chave, x);
      }
      const [a, b, c] = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    for (const [k, x] of ar) assert.ok(x.n === 2 && x.s === 0, `aresta ${k} com ${x.n} triângulos (sentido ${x.s}) em "${parte.nome}"`);
    assert.ok(vol > 0, `volume de "${parte.nome}" positivo (${vol})`);
    volumes.push(vol);
  }
  return volumes;
}

async function gravarEReler(malha) {
  const r = await gravar3mf(malha);
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  return ler3mf(buf, JSZip);
}

// ---------- cada defeito ----------

test('cubo com furos: acha os 3 furos e fecha (volume do cubo inteiro)', () => {
  const m = M.cuboComFuros();
  const d = diag(m);
  assert.equal(d.total.furos, 3);
  assert.ok(d.bambuPedeReparo, 'o Bambu pediria conserto');
  assert.ok(d.marcas.furos.length + d.marcas.furosGrandes.length > 0, 'bordas dos furos marcadas');
  const r = consertarMalha(m, {});
  assert.equal(r.furos, 3);
  assert.ok(r.fechada);
  const [vol] = conferirFechada(m);
  assert.ok(Math.abs(vol - 24 ** 3) < 0.5, `volume ${vol}`);
  assert.equal(temConsertavel(diag(m)), false);
});

test('peça sem fundo: o fundo aberto ganha tampa (com aviso de furo grande)', () => {
  const m = M.cuboComFuros({ semFundo: true });
  const d = diag(m);
  assert.equal(d.total.furos, 4);
  assert.ok(d.total.furosGrandes >= 1);
  const r = consertarMalha(m, {});
  assert.ok(r.avisos.some((a) => /furo/i.test(a)), 'avisa da tampa do furo grande');
  const [vol] = conferirFechada(m);
  assert.ok(Math.abs(vol - 24 ** 3) < 0.5, `volume ${vol}`);
});

test('faces viradas: acha a mancha e desvira (marcadas na tela)', () => {
  const { malha: m, viradas } = M.cuboComViradas();
  const d = diag(m);
  assert.equal(d.total.viradas, viradas.length);
  assert.equal(d.marcas.viradas.length, viradas.length * 9);
  const r = consertarMalha(m, {});
  assert.equal(r.viradas, viradas.length);
  conferirFechada(m);
});

test('peça do avesso: vira inteira (volume positivo)', () => {
  const m = M.bolaDoAvesso();
  assert.equal(diag(m).total.avesso, 1);
  const r = consertarMalha(m, {});
  assert.equal(r.avesso, 1);
  conferirFechada(m);
});

test('peça oca: tira a parede de dentro e fica maciça (e "deixar maciça" desligado mantém)', () => {
  const m = M.bolaOca();
  const n0 = m.indices.length / 3;
  const d = diag(m);
  assert.equal(d.total.oca, 1);
  assert.ok(d.marcas.oca.length > 0);
  const sem = M.bolaOca();
  consertarMalha(sem, { macica: false });
  assert.equal(sem.indices.length / 3, n0, 'sem "maciça", as duas cascas ficam');
  consertarMalha(m, {});
  const fora = M.bola(12, [0, 0, 12]).indices.length / 3;
  assert.equal(m.indices.length / 3, fora, 'só a casca de fora');
  conferirFechada(m);
});

test('pontos repetidos, triângulos repetidos e achatados ("sopa" de STL)', () => {
  const { malha: m, triangulosBons } = M.cuboSopa();
  const d = diag(m);
  assert.ok(d.total.soldados > 0);
  assert.equal(d.total.achatados + d.total.repetidos, 3);
  consertarMalha(m, {});
  assert.equal(m.indices.length / 3, triangulosBons);
  const [vol] = conferirFechada(m);
  assert.ok(Math.abs(vol - 8000) < 0.5);
});

test('sujeira solta: o triangulinho e a bolinha somem, a peça fica', () => {
  const m = M.cuboComSujeira();
  const n = M.cuboGrade(20, 4).indices.length / 3;
  assert.equal(diag(m).total.sujeira, 2);
  consertarMalha(m, {});
  assert.equal(m.indices.length / 3, n);
  conferirFechada(m);
});

test('aresta em leque: separa as faces e a malha fica sem leque', () => {
  const m = M.cubosEmLeque();
  const d = diag(m);
  assert.ok(d.total.leques > 0);
  assert.ok(d.marcas.leques.length > 0);
  consertarMalha(m, {});
  conferirFechada(m);
  assert.equal(diag(m).total.leques, 0);
});

test('peça cortada em pedaços no lugar errado: costura numa só; a cor do pedaço vira pintura; o olho fica parte separada', () => {
  const m = M.bolaEmPedacos();
  const d = diag(m);
  assert.equal(d.total.emendas, 1);
  assert.equal(d.total.pedacosCosturados, 3);
  assert.ok(d.total.cruzamentos >= 1, 'o olho entra na cabeça');
  const r = consertarMalha(m, {});
  assert.equal(r.costurados, 3);
  assert.equal(m.objetos.length, 1, 'um objeto (1.11b: o olho vira parte dele)');
  const partes = m.objetos[0].partes;
  assert.equal(partes.length, 2, 'a cabeça costurada e o olho');
  const olho = partes.find((p) => p.nome === 'Olho');
  assert.ok(olho && filamentoDaParte(olho, m.objetos[0]) === 3, 'o olho continua no filamento 3');
  conferirFechada(m);
  // o pedaço de cima (filamento 2) virou pintura na cor 2
  const cabeca = partes.find((p) => p !== olho);
  atualizarResumo(m);
  let pint2 = 0;
  for (let t = cabeca.primeiroTriangulo; t < cabeca.primeiroTriangulo + cabeca.numTriangulos; t++) {
    const a = m.pinturaCor.inicio[t], b = m.pinturaCor.inicio[t + 1];
    if (b - a && Buffer.compare(Buffer.from(m.pinturaCor.codigos.subarray(a, b)), Buffer.from(folha(2))) === 0) pint2++;
  }
  assert.ok(pint2 > 50, `${pint2} triângulos do pedaço de cima pintados na cor 2`);
  assert.deepEqual(m.placas[0].objetos, [0]);
  // sem a proposta de partes, o olho continua outra peça
  const sem = M.bolaEmPedacos();
  consertarMalha(sem, { partes: false });
  assert.equal(sem.objetos.length, 2);
  assert.ok(sem.objetos.some((o) => o.nome === 'Olho'));
});

test('pintura do Bambu vai junto: desvirar mantém o desenho; a tampa pega a cor em volta', () => {
  const m = M.cuboPintadoEstragado();
  const antes = { pos: m.posicoes.slice(), idx: m.indices.slice(), cor: { codigos: m.pinturaCor.codigos.slice(), inicio: m.pinturaCor.inicio.slice() } };
  const resumoAntes = m.pinturaCor.resumo;
  const r = consertarMalha(m, {}, { marcarMudancas: true });
  assert.equal(r.viradas, 8);
  assert.equal(r.furos, 1);
  conferirFechada(m);
  assert.deepEqual(m.pinturaCor.resumo.estados, resumoAntes.estados);
  // cada triângulo de antes está no depois, com a mesma cor em cada ponto
  const chaveDe = (P, a, b, c) => [a, b, c].map((v) => `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`).sort().join('|');
  const depois = new Map();
  for (let t = 0; t < m.indices.length / 3; t++) depois.set(chaveDe(m.posicoes, m.indices[t * 3], m.indices[t * 3 + 1], m.indices[t * 3 + 2]), t);
  let comparados = 0;
  for (let t = 0; t < antes.idx.length / 3; t++) {
    const [a, b, c] = [antes.idx[t * 3], antes.idx[t * 3 + 1], antes.idx[t * 3 + 2]];
    const u = depois.get(chaveDe(antes.pos, a, b, c));
    assert.ok(u !== undefined, `triângulo ${t} sumiu`);
    const pA = [a, b, c].map((v) => [antes.pos[v * 3], antes.pos[v * 3 + 1], antes.pos[v * 3 + 2]]);
    const pD = [0, 1, 2].map((k) => { const v = m.indices[u * 3 + k]; return [m.posicoes[v * 3], m.posicoes[v * 3 + 1], m.posicoes[v * 3 + 2]]; });
    for (const bar of [[0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.34, 0.33, 0.33]]) {
      const x = [0, 1, 2].map((e) => bar[0] * pA[0][e] + bar[1] * pA[1][e] + bar[2] * pA[2][e]);
      assert.equal(
        corNoPonto(m.pinturaCor.codigos, m.pinturaCor.inicio[u], m.pinturaCor.inicio[u + 1], pD, x),
        corNoPonto(antes.cor.codigos, antes.cor.inicio[t], antes.cor.inicio[t + 1], pA, x),
        `cor do triângulo ${t} no ponto ${x}`,
      );
    }
    comparados++;
  }
  assert.equal(comparados, antes.idx.length / 3);
  // a tampa do furo da lateral (sem pintura em volta) fica sem pintura
  for (const t of r.novos) assert.equal(m.pinturaCor.inicio[t + 1] - m.pinturaCor.inicio[t], 0);
});

/** Cor (estado) da pintura no ponto x de um triângulo de cantos P (0 = cor da parte). */
function corNoPonto(nib, ini, fim, P, x) {
  if (fim <= ini) return 0;
  let achou = 0, melhor = -Infinity;
  pedacos(nib, ini, fim, P[0], P[1], P[2], (e, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    const w = baricentricas([ax, ay, az], [bx, by, bz], [cx, cy, cz], x);
    const m = Math.min(...w);
    if (m > melhor) { melhor = m; achou = e; }
  });
  return achou;
}

function baricentricas(a, b, c, p) {
  const v0 = b.map((x, i) => x - a[i]), v1 = c.map((x, i) => x - a[i]), v2 = p.map((x, i) => x - a[i]);
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const d00 = dot(v0, v0), d01 = dot(v0, v1), d11 = dot(v1, v1), d20 = dot(v2, v0), d21 = dot(v2, v1);
  const den = d00 * d11 - d01 * d01;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return [1 - v - w, v, w];
}

test('árvore de pintura desvirada: o mesmo desenho nos mesmos pontos (sorteio)', () => {
  let semente = 7;
  const aleat = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
  let pontos = 0, iguais = 0;
  for (let k = 0; k < 150; k++) {
    const P = [0, 1, 2].map(() => [aleat() * 20, aleat() * 20, aleat() * 20]);
    const cx = aleat() * 20, cy = aleat() * 20, r = 3 + aleat() * 8;
    const corDe = (x, y) => (Math.hypot(x - cx, y - cy) < r ? 2 : x > 12 ? 3 : 0);
    const cod = Uint8Array.from(pintarPorRegiao(P[0], P[1], P[2], corDe, 1 + Math.floor(aleat() * 5)));
    if (!cod.length) continue;
    const inv = inverterCodigo(cod, 0, cod.length);
    assert.ok(inv, 'árvore desvirada');
    const Q = [P[0], P[2], P[1]];
    for (let j = 0; j < 40; j++) {
      let u = aleat(), v = aleat();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const x = [0, 1, 2].map((e) => P[0][e] + u * (P[1][e] - P[0][e]) + v * (P[2][e] - P[0][e]));
      pontos++;
      if (corNoPonto(cod, 0, cod.length, P, x) === corNoPonto(inv, 0, inv.length, Q, x)) iguais++;
    }
  }
  assert.ok(iguais / pontos > 0.99, `${iguais} de ${pontos} pontos com a mesma cor`);
});

test('itens desligados: o conserto só mexe no que está marcado', () => {
  const m = M.cuboComFuros();
  const n = m.indices.length / 3;
  const r = consertarMalha(m, { furos: false });
  assert.equal(r.tampas, 0, 'nenhum furo fechado');
  assert.equal(m.indices.length / 3, n);
});

test('receita no histórico: aplicar de novo (reabrir) dá o mesmo resultado', () => {
  const a = M.cuboComViradas().malha, b = M.cuboComViradas().malha;
  const op = operacao('consertar');
  assert.equal(op.pesada, true);
  assert.match(op.rotulo({ resumo: '8 faces viradas' }), /8 faces viradas/);
  op.aplicar(a, { itens: {} });
  aplicarReceitas(b, [{ tipo: 'consertar', params: { itens: {} } }]);
  assert.deepEqual(Array.from(a.indices), Array.from(b.indices));
  assert.deepEqual(Array.from(a.posicoes), Array.from(b.posicoes));
});

test('3MF consertado: grava, relê e continua fechado e com a pintura', async () => {
  const m = M.cuboPintadoEstragado();
  consertarMalha(m, {});
  const v = await gravarEReler(m);
  atualizarResumo(v);
  conferirFechada(v);
  assert.deepEqual(Array.from(v.indices), Array.from(m.indices));
  assert.deepEqual(Buffer.from(v.pinturaCor.codigos), Buffer.from(m.pinturaCor.codigos));
  assert.equal(temConsertavel(diag(v)), false);
});

// ---------- os modelos de referência ----------

test('tripo_convert (já passou pelo Bambu): só tira o fragmento solto; olhos e pintura ficam', async () => {
  const m = await ler3mf(readFileSync(join(MODELOS, 'tripo_convert_4c068b38-8f7b-43e5-9b22-ac216c17c6df.3mf')), JSZip);
  atualizarResumo(m);
  const objetos = m.objetos.map((o) => o.nome);
  const estados = m.pinturaCor.resumo.estados.join();
  const d = diag(m);
  assert.ok(d.total.sujeira >= 1, 'o fragmento de 6 triângulos é sujeira');
  assert.equal(d.total.furos, 0);
  assert.equal(d.total.soltas, 2, 'dois pedaços a 0,3 mm do corpo (2.10c)');
  const n = m.indices.length / 3;
  consertarMalha(m, {});
  assert.deepEqual(m.objetos.map((o) => o.nome), objetos, 'as mesmas peças');
  assert.equal(m.pinturaCor.resumo.estados.join(), estados, 'a mesma pintura');
  assert.ok(n - m.indices.length / 3 < 200, 'só saiu a sujeira');
  assert.equal(temConsertavel(diag(m)), false);
  const v = await gravarEReler(m);
  atualizarResumo(v);
  assert.equal(temConsertavel(diag(v)), false, 'continua ok depois do 3MF');
});

test('cartoon boy (Tripo cru): costura os pedaços, fecha os furos e fica sem problema', async () => {
  const m = await ler3mf(readFileSync(join(MODELOS, 'cartoon boy 3d model(1).3mf')), JSZip);
  const d = diag(m);
  assert.ok(d.total.emendas >= 1 && d.total.furos > 0 && d.total.leques > 0, JSON.stringify(d.total));
  const r = consertarMalha(m, {});
  assert.ok(r.costurados >= 2);
  const depois = diag(m);
  assert.equal(temConsertavel(depois), false, JSON.stringify(depois.total));
  conferirFechada(m);
  const v = await gravarEReler(m);
  assert.equal(temConsertavel(diag(v)), false);
});

for (const nome of ['boneco_smile_conectores.3mf', 'arco_rendilhado_A.3mf']) {
  test(`${nome}: malha boa não tem nada a consertar`, async () => {
    const m = await ler3mf(readFileSync(join(MODELOS, nome)), JSZip);
    const d = diag(m);
    assert.equal(d.problemas, false, JSON.stringify(d.total));
    assert.equal(d.bambuPedeReparo, false);
  });
}
