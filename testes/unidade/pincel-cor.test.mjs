// Pincel de cor, borracha (etapa 3.1a): borda lisa, pintura antiga preservada, desfazer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { pedacos, analisar, pintarSobre, folha } from '../../js/base/io/pintura-bambu.js';
import { prepararTela, parteEspelhada } from '../../js/base/pintura.js';
import { todasAsPartes } from '../../js/base/projeto.js';
import { criarContexto, compactar, varinha } from '../../js/oficina/nucleo/selecao.js';
import { alcancar, referencia, refletir, toleranciaDoEspelho, trianguloParecido, pedacosPintados, formaDoTraco, regiaoDoTraco } from '../../js/oficina/nucleo/tinta.js';
import { pincelCor } from '../../js/oficina/ops/pincel-cor.js';
import { baldeCor } from '../../js/oficina/ops/balde-cor.js';
import { criarMalha } from '../../js/base/malha.js';
import { conferenciaPintura3mf } from '../gerar-modelos.mjs';

const MODELOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos');
const SMILE = join(MODELOS, 'boneco_smile_conectores.3mf');

/** Cubo de 40 mm com 12 triângulos (faces enormes: o caso difícil da borda lisa). */
export function cubo(L = 40) {
  const posicoes = new Float32Array([0, 0, 0, L, 0, 0, L, L, 0, 0, L, 0, 0, 0, L, L, 0, L, L, L, L, 0, L, L]);
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  return criarMalha({ posicoes, indices, nome: 'cubo' });
}

/** Receita de um traço que passa pelos pontos dados ([x, y, z]), como a tela faz. */
export function receita(malha, lista, r, filamento, { aceita = null, semente } = {}) {
  const ctx = criarContexto(malha);
  const alvo = new Uint8Array(ctx.nTri), marca = new Uint32Array(ctx.nTri);
  const pontos = [];
  let A = null, t = semente, c = 0;
  for (const [x, y, z] of lista) {
    const B = { x, y, z, r };
    alcancar(malha, ctx.viz, alvo, [t], A, B, { aceita, atravessa: () => true, marca, carimbo: ++c });
    pontos.push(x, y, z, A ? r : -r);
    A = B;
  }
  return { alvo: compactar(alvo), pontos: Float32Array.from(pontos), filamento, ref: referencia(malha, alvo) };
}

/** Área pintada de cada cor e, para cada pedaço, o centro (na ordem do arquivo). */
function areas(malha) {
  const soma = new Array(19).fill(0), centros = [];
  const c = malha.pinturaCor;
  if (!c) return { soma, centros };
  const partes = todasAsPartes(malha);
  for (let t = 0; t < malha.indices.length / 3; t++) {
    if (c.inicio[t] === c.inicio[t + 1]) continue;
    const { parte, objeto } = partes.find(({ parte: p }) => t >= p.primeiroTriangulo && t < p.primeiroTriangulo + p.numTriangulos);
    const esp = parteEspelhada(objeto, parte);
    const v = (k) => { const i = malha.indices[t * 3 + k] * 3; return [...malha.posicoes.slice(i, i + 3)]; };
    pedacos(c.codigos, c.inicio[t], c.inicio[t + 1], v(0), v(esp ? 2 : 1), v(esp ? 1 : 2), (e, x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
      const u = [x1 - x0, y1 - y0, z1 - z0], w = [x2 - x0, y2 - y0, z2 - z0];
      const a = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
      soma[e] += a;
      centros.push({ e, a, p: [(x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3, (z0 + z1 + z2) / 3] });
    });
  }
  return { soma, centros };
}

const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} (esperado ${b} ± ${tol})`);

test('um toque numa face enorme sai redondo e liso', () => {
  const m = cubo();
  const r = pincelCor.aplicar(m, receita(m, [[20, 20, 40]], 5, 3, { semente: 2 }), { guardarVolta: true });
  assert.equal(r.mudaram, 2, 'só os dois triângulos de cima');
  const { soma, centros } = areas(m);
  perto(soma[3], Math.PI * 25, 0.8, 'área do círculo');
  for (const { e, p } of centros) {
    const d = Math.hypot(p[0] - 20, p[1] - 20);
    if (d < 5 - 0.25) assert.equal(e, 3, 'dentro pintado');
    if (d > 5 + 0.25) assert.equal(e, 0, 'fora não');
  }
  assert.ok(m.pinturaCor.codigos.length < 12000, `código curto (${m.pinturaCor.codigos.length} nibbles)`);
  assert.equal(m.trianguloPintados, 2);
});

test('traço comprido: a salsicha entre os pontos fica cheia', () => {
  const m = cubo();
  pincelCor.aplicar(m, receita(m, [[10, 10, 40], [30, 30, 40]], 3, 2, { semente: 2 }));
  perto(areas(m).soma[2], Math.PI * 9 + 6 * Math.hypot(20, 20), 2.5, 'área do traço');
});

test('grudar nas quinas: a tinta para na quina; sem isso, dobra para a face do lado', () => {
  const solto = cubo(), preso = cubo();
  pincelCor.aplicar(solto, receita(solto, [[20, 1, 40]], 4, 2, { semente: 2 }));
  const face = varinha(preso, criarContexto(preso), 2, { modo: 'angulo', angulo: 30 });
  pincelCor.aplicar(preso, receita(preso, [[20, 1, 40]], 4, 2, { semente: 2, aceita: (t) => !!face[t] }));
  const daFrente = (m) => areas(m).centros.filter((c) => c.e === 2 && c.p[2] < 40 - 1e-3).reduce((s, c) => s + c.a, 0);
  assert.ok(daFrente(solto) > 5, 'sem a opção, passa para a frente');
  assert.equal(daFrente(preso), 0, 'com a opção, não vaza');
  perto(areas(preso).soma[2], areas(solto).centros.filter((c) => c.e === 2 && c.p[2] > 40 - 1e-3).reduce((s, c) => s + c.a, 0), 0.01, 'em cima, igual');
});

test('pintar por cima: a cor nova entra e o resto da antiga fica; apagar limpa; desfazer volta exato', () => {
  const m = cubo();
  const voltas = [];
  const foto = () => (m.pinturaCor ? [Array.from(m.pinturaCor.codigos).join(), Array.from(m.pinturaCor.inicio).join()] : null);
  const fotos = [foto()];
  const pintar = (p) => { voltas.push([p, pincelCor.aplicar(m, p, { guardarVolta: true }).volta]); fotos.push(foto()); };
  pintar(receita(m, [[20, 20, 40]], 6, 2, { semente: 2 }));
  const a0 = areas(m).soma[2];
  pintar(receita(m, [[24, 20, 40]], 3, 4, { semente: 2 }));
  const { soma } = areas(m);
  perto(soma[4], Math.PI * 9, 0.5, 'cor nova');
  assert.ok(soma[2] < a0 - 20 && soma[2] > a0 - Math.PI * 9 - 0.5, 'a antiga só perdeu o que foi coberto');
  pintar(receita(m, [[20, 20, 40]], 9, 0, { semente: 2 }));
  assert.equal(m.pinturaCor, null, 'a borracha limpou tudo');
  while (voltas.length) {
    const [p, volta] = voltas.pop();
    fotos.pop();
    pincelCor.desfazer(m, p, volta);
    assert.deepEqual(foto(), fotos[fotos.length - 1]);
  }
});

test('repetir o mesmo traço não muda nada (não vira passo)', () => {
  const m = cubo();
  const p = receita(m, [[20, 20, 40]], 5, 2, { semente: 2 });
  pincelCor.aplicar(m, p);
  assert.equal(pincelCor.aplicar(m, p).nada, true);
  // com o filamento da própria peça também não
  assert.equal(pincelCor.aplicar(cubo(), { ...p, filamento: 1 }).nada, true);
});

test('pintarSobre fora da região devolve null e não perde divisões antigas', () => {
  const a = [0, 0, 0], b = [10, 0, 0], c = [0, 10, 0];
  const regiao = regiaoDoTraco(formaDoTraco([2, 2, 0, -1]));
  const cod = pintarSobre([], 0, 0, a, b, c, regiao, null, 5, 0.2);
  assert.ok(analisar(cod, 0, cod.length));
  const longe = regiaoDoTraco(formaDoTraco([50, 50, 0, -1]));
  assert.equal(pintarSobre(cod, 0, cod.length, a, b, c, longe, null, 7, 0.2), null);
  const tudo = regiaoDoTraco(formaDoTraco([3, 3, 0, -30]));
  assert.deepEqual([...pintarSobre(cod, 0, cod.length, a, b, c, tudo, null, 7, 0.2)], folha(7));
});

test('peça espelhada e 3MF: a pintura fina fica no lugar certo depois de exportar e reabrir', async () => {
  const m = await ler3mf(await conferenciaPintura3mf(), JSZip);
  const partes = todasAsPartes(m);
  assert.ok(partes.some(({ parte, objeto }) => parteEspelhada(objeto, parte)), 'tem peça espelhada');
  for (const { parte } of partes) {
    // o maior triângulo da parte, pintado em volta do centro dele
    let t = -1, maior = 0, centro;
    for (let k = parte.primeiroTriangulo; k < parte.primeiroTriangulo + parte.numTriangulos; k++) {
      const v = [0, 1, 2].map((e) => { const i = m.indices[k * 3 + e] * 3; return [...m.posicoes.slice(i, i + 3)]; });
      const l = Math.min(Math.hypot(...v[0].map((x, e) => x - v[1][e])), Math.hypot(...v[1].map((x, e) => x - v[2][e])));
      if (l > maior) { maior = l; t = k; centro = v[0].map((x, e) => (x + v[1][e] + v[2][e]) / 3); }
    }
    pincelCor.aplicar(m, receita(m, [centro], 2, 7, { semente: t }));
    const pint = areas(m).centros.filter((c) => c.e === 7 && Math.hypot(...c.p.map((x, e) => x - centro[e])) < 3);
    assert.ok(pint.length > 5, 'pintou');
    for (const c of pint) assert.ok(Math.hypot(...c.p.map((x, e) => x - centro[e])) < 2.2, 'dentro do traço');
  }
  const antes = areas(m).soma;
  const r = await gravar3mf(m);
  const volta = await ler3mf(Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))), JSZip);
  const depois = areas(volta).soma;
  antes.forEach((a, e) => perto(depois[e], a, 0.05, `cor ${e} depois de reabrir`));
});

test('smile: pintar em cima da pintura antiga não perde nada fora do traço', { skip: !existsSync(SMILE) }, async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  const antes = { codigos: m.pinturaCor.codigos.slice(), inicio: m.pinturaCor.inicio.slice() };
  // um ponto em cima da pintura que já existe
  let t = 0;
  while (t < antes.inicio.length - 1 && antes.inicio[t + 1] === antes.inicio[t]) t++;
  assert.ok(t < antes.inicio.length - 1, 'o smile é pintado');
  const i = m.indices[t * 3] * 3;
  const ponto = [...m.posicoes.slice(i, i + 3)];
  const p = receita(m, [ponto], 3, 3, { semente: t });
  const t0 = performance.now();
  const r = pincelCor.aplicar(m, p, { guardarVolta: true });
  const ms = performance.now() - t0;
  assert.ok(ms < 4000, `rápido (${Math.round(ms)} ms)`);
  const mudou = new Set(r.remendo);
  for (let k = 0; k < antes.inicio.length - 1; k++) {
    if (mudou.has(k)) continue;
    const a = antes.codigos.subarray(antes.inicio[k], antes.inicio[k + 1]), b = m.pinturaCor.codigos.subarray(m.pinturaCor.inicio[k], m.pinturaCor.inicio[k + 1]);
    if (a.length !== b.length || a.some((x, e) => x !== b[e])) assert.fail(`o triângulo ${k} mudou sem ser tocado`);
  }
  pincelCor.desfazer(m, p, r.volta);
  const iguais = (a, b) => Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
  assert.ok(iguais(m.pinturaCor.codigos, antes.codigos) && iguais(m.pinturaCor.inicio, antes.inicio), 'desfazer volta exato');
});

test('a receita acompanha a peça que mudou de lugar e de tamanho', () => {
  const m = cubo();
  const p = receita(m, [[20, 20, 40]], 5, 2, { semente: 2 });
  const g = cubo();
  for (let i = 0; i < g.posicoes.length; i += 3) { g.posicoes[i] = g.posicoes[i] * 2 + 7; g.posicoes[i + 1] = g.posicoes[i + 1] * 2 - 3; g.posicoes[i + 2] *= 2; }
  pincelCor.aplicar(g, p);
  perto(areas(g).soma[2], Math.PI * 100, 3, 'área quatro vezes maior');
  for (const c of areas(g).centros) if (c.e === 2) assert.ok(Math.hypot(c.p[0] - 47, c.p[1] - 37, c.p[2] - 80) < 10.3);
});

test('tela depois do traço: sem simplificador quando cabe, undefined quando não; pedaços do remendo', () => {
  const m = cubo();
  assert.equal(prepararTela(null, m, 1000), null);
  assert.equal(prepararTela(null, m, 5), undefined);
  const r = pincelCor.aplicar(m, receita(m, [[20, 20, 40]], 5, 3, { semente: 2 }));
  const tela = prepararTela(null, m, 100000);
  assert.ok(tela.detalhe.posicoes.length > 0 && tela.posicoes === null);
  assert.equal(prepararTela(null, m, 5), undefined);
  const d = pedacosPintados(m, r.remendo, criarContexto(m).parteDe, [{ cor: '#102030' }], () => '#FF0000');
  assert.equal(d.cores.length, d.posicoes.length);
  assert.ok(d.cores[0] === 16 || d.cores[0] === 255);
});

// --- balde (3.1b) ---------------------------------------------------------------

test('balde: até a quina enche só a face; mesma cor troca só os pedaços da cor; desfazer', () => {
  const m = cubo();
  const ctx = criarContexto(m);
  const face = varinha(m, ctx, 2, { modo: 'angulo', angulo: 30 });
  const r = baldeCor.aplicar(m, { alvo: compactar(face), filamento: 3, alcance: 'quina' }, { guardarVolta: true });
  assert.equal(r.mudaram, 2);
  perto(areas(m).soma[3], 1600, 1e-6, 'a face inteira');
  assert.equal(baldeCor.aplicar(m, { alvo: compactar(face), filamento: 3 }).nada, true, 'de novo não muda nada');
  // um círculo de outra cor no meio, trocado pelo balde sem mexer no resto
  pincelCor.aplicar(m, receita(m, [[20, 20, 40]], 5, 2, { semente: 2 }));
  const circulo = areas(m).soma[2];
  const alvo = varinha(m, ctx, 2, { modo: 'cor', cor: 2 });
  const t = baldeCor.aplicar(m, { alvo: compactar(alvo), filamento: 4, alcance: 'cor' }, { guardarVolta: true });
  let s = areas(m).soma;
  perto(s[4], circulo, 1e-6, 'o círculo virou a cor 4');
  assert.equal(s[2], 0);
  perto(s[3], 1600 - circulo, 1e-3, 'o resto ficou');
  baldeCor.desfazer(m, {}, t.volta);
  s = areas(m).soma;
  perto(s[2], circulo, 1e-6, 'desfez');
  // com o filamento da peça, a pintura sai
  const tudo = varinha(m, ctx, 0, { modo: 'casca' });
  baldeCor.aplicar(m, { alvo: compactar(tudo), filamento: 1, alcance: 'solta' });
  assert.equal(m.pinturaCor, null);
});

// --- espelho (3.1c) ---------------------------------------------------------------

test('espelho: acha a superfície do outro lado, virada para o lado certo; sem par, -1', () => {
  const m = cubo();
  const ctx = criarContexto(m);
  const plano = { eixo: 0, pos: 20 };
  assert.deepEqual(refletir(plano, [5, 12, 40]), [35, 12, 40]);
  const tol = toleranciaDoEspelho({ min: [0, 0, 0], max: [40, 40, 40] });
  const cima = trianguloParecido(m, ctx, 0, 12, refletir(plano, [5, 12, 40]), [0, 0, 1], tol);
  assert.ok(cima === 2 || cima === 3, 'continua em cima');
  // a face da esquerda (x = 0) espelha na da direita (x = 40)
  const lado = trianguloParecido(m, ctx, 0, 12, refletir(plano, [0, 20, 20]), refletir({ eixo: 0, pos: 0 }, [-1, 0, 0]), tol);
  assert.ok(lado === 6 || lado === 7, `face da direita (${lado})`);
  assert.equal(trianguloParecido(m, ctx, 0, 12, [35, 12, 40], [0, 0, -1], tol), -1, 'virada ao contrário não vale');
  assert.equal(trianguloParecido(m, ctx, 0, 12, refletir({ eixo: 0, pos: 35 }, [5, 12, 40]), [0, 0, 1], tol), -1, 'fora da peça');
});
