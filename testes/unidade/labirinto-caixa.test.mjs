// Balcão, bloco P, etapas P5b e P5c: capa com pino, nome na tampa, anel de teste, placas,
// ajustes do Bambu, 3MF ida e volta e a imagem da solução.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import Module from 'manifold-3d';
import { gerar, arestasRuins } from '../ajuda/planos.mjs';
import { caixa, area } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { comAjustes } from '../../js/base/io/projeto-bambu.js';
import { normalizarReceita } from '../../js/balcao/planos/comum.js';
import { LABIRINTO } from '../../js/balcao/planos/labirinto.js';
import { pontosDoCaminho } from '../../js/balcao/planos/labirinto-pecas.js';
import { ligadas } from '../../js/balcao/planos/labirinto-caminho.js';

const receita = (x) => normalizarReceita(LABIRINTO, x);
const A1 = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url)));
const fechadas = (malha, rotulo) => { for (const o of malha.objetos) for (const p of o.partes) { assert.equal(arestasRuins(malha, p), 0, `${rotulo}: ${o.nome} / ${p.nome}`); assert.ok(volumeDe(malha.posicoes, malha.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) > 0, `${rotulo}: ${p.nome} virada para fora`); } };

/** Raio da superfície da malha no ângulo e na altura (o mais longe ou o mais perto do eixo). */
function raiosEm(malha, objeto, angulo, z) {
  const { posicoes: p, indices: ix } = malha, d = [Math.cos(angulo), Math.sin(angulo)], achados = [];
  for (let t = objeto.primeiroTriangulo; t < objeto.primeiroTriangulo + objeto.numTriangulos; t++) {
    const v = [0, 1, 2].map((k) => { const i = ix[t * 3 + k] * 3; return [p[i] * d[0] + p[i + 1] * d[1], -p[i] * d[1] + p[i + 1] * d[0], p[i + 2] - z]; });
    // onde o raio (lado = 0, altura = 0) fura o triângulo
    const [a, b, c] = v, det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (Math.abs(det) < 1e-12) continue;
    const s = (-a[1] * (c[2] - a[2]) + (c[1] - a[1]) * a[2]) / det, u = (-(b[1] - a[1]) * a[2] + a[1] * (b[2] - a[2])) / det;
    if (s < -1e-6 || u < -1e-6 || s + u > 1 + 1e-6) continue;
    const r = a[0] + s * (b[0] - a[0]) + u * (c[0] - a[0]);
    if (r > 0) achados.push(r);
  }
  return achados.sort((x, y) => x - y);
}

test('caixa: pote e capa fechados, na mesa, com e sem nome', () => {
  for (const [rotulo, muda] of [
    ['padrão', {}], ['sem nome', { texto: '' }], ['só a data', { texto: '', texto2: '25/12/2026' }], ['nome e data', { texto: 'João Inês', texto2: '12/06' }],
    ['comprido', { texto: 'Maximiliano Guilherme de Souza Conceição' }], ['curto', { texto: 'Li' }], ['facetada', { fora: 'facetado' }], ['lisa', { fora: 'liso' }],
    ['pequena', { diametro: 25, altura: 35, dificuldade: 'dificil' }], ['grande', { diametro: 90, altura: 150 }], ['mesma cor', { filPote: 2 }], ['quebrada', { diametro: 33.3, altura: 61.7 }],
  ]) {
    const s = gerar(LABIRINTO, muda);
    fechadas(s.malha, rotulo);
    fechadas(s.previa, `${rotulo} (prévia)`);
    assert.equal(s.malha.objetos.length, 2, rotulo);
    assert.ok(Math.abs(caixaDaMalha(s.malha).min[2]) < 1e-4, `${rotulo}: apoiada na mesa`);
    assert.ok(s.folga > 0.25, rotulo);
  }
});

test('nome: cabe na tampa, espelhado na impressão e do lado certo na caixa', () => {
  const s = gerar(LABIRINTO, { texto: 'Flor', texto2: '', ver: 'fechada' }), m = s.medidasDaCaixa;
  for (const muda of [{}, { texto: 'Ana Beatriz', texto2: '2026' }]) {
    const x = gerar(LABIRINTO, muda), longe = Math.max(...x.nome.flat().map((v) => Math.hypot(v.x, v.y))) / 1000;
    assert.ok(longe < x.medidasDaCaixa.fora - 2 && longe > x.medidasDaCaixa.fora - 3, `usa a tampa toda (${longe.toFixed(1)})`);
  }
  const centro = (malha, parte) => { let sx = 0, n = 0; for (let t = parte.primeiroTriangulo * 3; t < (parte.primeiroTriangulo + parte.numTriangulos) * 3; t++) { sx += malha.posicoes[malha.indices[t] * 3]; n++; } return sx / n; };
  const capa = s.pecas.capa.objetos[0], nome = capa.partes[1];
  assert.deepEqual(capa.partes.map((p) => [p.nome, p.extrusora]), [['Capa', 2], ['Nome', 4]]);
  const impresso = centro(s.pecas.capa, nome), montado = centro(s.previa, s.previa.objetos[1].partes[1]);
  assert.ok(Math.abs(impresso) > 0.05 && Math.abs(impresso + montado) < 1e-3, 'virar a capa desfaz o espelho');
  assert.ok(Math.abs(volumeDe(s.pecas.capa.posicoes, s.pecas.capa.indices, nome.primeiroTriangulo, nome.primeiroTriangulo + nome.numTriangulos) / (area(s.nome) * 0.68) - 1) < 0.005, '4 camadas de fundura');
  assert.ok(caixa(gerar(LABIRINTO, { tamanhoNome: 50 }).nome).largura < caixa(gerar(LABIRINTO).nome).largura * 0.55);
  assert.ok(gerar(LABIRINTO, { filNome: 2 }).avisos.some((a) => /mesma cor/.test(a)));
  assert.ok(m.fora > 0);
});

test('fechada: a capa assenta no pé, com o pino na partida e a folga pedida', () => {
  for (const folgaGiro of [0.2, 0.3, 0.5]) {
    const s = gerar(LABIRINTO, { ver: 'fechada', folgaGiro, fora: 'liso' }), m = s.medidasDaCaixa, [p, c] = s.previa.objetos;
    const cx = caixaDaMalha(s.previa);
    assert.ok(Math.abs(cx.max[2] - (70 + 2 + 0.5 + 2.4)) < 1e-3, 'altura fechada');
    // longe do pino: vão de "folga" entre a superfície do pote e a capa
    const cristaDoPote = Math.max(...raiosEm(s.previa, p, Math.PI, m.pe + 0.4)), dentroDaCapa = raiosEm(s.previa, c, Math.PI, m.pe + 0.7)[0];
    assert.ok(Math.abs(dentroDaCapa - cristaDoPote - folgaGiro) < 0.02, `folga ${(dentroDaCapa - cristaDoPote).toFixed(3)}`);
    // no pino: a ponta entra no canal da partida e não toca o fundo
    const ponta = raiosEm(s.previa, c, 0, m.primeira)[0], fundo = Math.max(...raiosEm(s.previa, p, 0, m.primeira));
    assert.ok(Math.abs(ponta - fundo - 0.3) < 0.03, `ponta a ${(ponta - fundo).toFixed(3)} do fundo`);
    assert.ok(ponta < m.labirinto - 1.5, 'o pino entra bem no canal');
  }
});

test('prova com as malhas: a capa nunca entra no pote em todo o caminho, e bate se for por fora dele', async () => {
  const wasm = await Module();
  wasm.setup();
  const solido = (malha, o) => {
    // só os sólidos de torno (sem a fatia do nome): uma casca fechada cada
    const ini = o.primeiroTriangulo * 3, idx = malha.indices.subarray(ini, ini + o.numTriangulos * 3);
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(malha.posicoes), triVerts: Uint32Array.from(idx) });
    mesh.merge();
    return new wasm.Manifold(mesh);
  };
  for (const muda of [{}, { dificuldade: 'dificil', folgaGiro: 0.2, numero: 42 }, { diametro: 25, altura: 40 }]) {
    const s = gerar(LABIRINTO, { texto: '', ver: 'fechada', ...muda }), m = s.medidasDaCaixa, lab = s.labirinto;
    const p = solido(s.previa, s.previa.objetos[0]), c = solido(s.previa, s.previa.objetos[1]);
    const em = (a, z) => p.intersect(c.rotate([0, 0, (a * 180) / Math.PI]).translate([0, 0, z - m.primeira])).volume();
    // encostada no pé a capa toca na borda (vão zero): sobe um fio de cabelo
    for (const [a, z] of pontosDoCaminho(m, lab, 2.5)) assert.ok(em(a, z + 0.01) < 1e-3, `bate em ${a.toFixed(2)} rad, ${z.toFixed(1)} mm`);
    assert.ok(em(0, m.primeira + 6) > 1, 'puxar a capa fechada bate na parede');
  }
});

test('capa sem suporte: por dentro, nada pende mais que 45°', () => {
  const s = gerar(LABIRINTO), { posicoes: p, indices: ix } = s.pecas.capa;
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => ix[t + k] * 3);
    const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], tam = Math.hypot(...n);
    if (tam < 1e-9 || Math.max(p[a + 2], p[b + 2], p[c + 2]) < 0.7) continue; // a tampa e a emenda do nome
    assert.ok(n[2] / tam > -0.75, `inclinação ${(n[2] / tam).toFixed(3)} em z = ${p[a + 2].toFixed(1)}`);
  }
});

test('cores: diferentes em placas separadas; iguais na mesma', () => {
  const duas = gerar(LABIRINTO), uma = gerar(LABIRINTO, { filPote: 2 });
  assert.deepEqual([duas.placas, duas.malha.placas.map((p) => p.objetos)], [2, [[0], [1]]]);
  assert.ok(duas.avisos.some((a) => /placas separadas/.test(a)));
  assert.deepEqual([uma.placas, uma.malha.placas.map((p) => p.objetos)], [1, [[0, 1]]]);
  const maior = gerar(LABIRINTO, { filPote: 2, diametro: 90, altura: 150 });
  const c = caixaDaMalha(maior.malha);
  assert.ok(maior.placas > 1 || (c.max[0] - c.min[0] < 246 && c.max[1] - c.min[1] < 246), 'a maior ainda cabe');
});

test('anel de teste: um de dentro e três de fora, com riscos e folgas em volta da escolhida', () => {
  for (const diametro of [25, 40, 90]) for (const folgaGiro of [0.2, 0.3, 0.6]) {
    const s = gerar(LABIRINTO, { fazer: 'teste', diametro, folgaGiro });
    fechadas(s.malha, `teste ${diametro}`);
    assert.equal(s.malha.objetos.length, 4);
    assert.deepEqual(s.folgas.map((f) => f.toFixed(2)), [-0.1, 0, 0.1].map((d) => (folgaGiro + d).toFixed(2)));
    assert.ok(s.medidas.espessura < 16, 'baixinho');
  }
  assert.match(gerar(LABIRINTO, { fazer: 'teste' }).avisos[0], /1 risco = 0,2 mm, 2 riscos = 0,3 mm, 3 riscos = 0,4 mm/);
});

test('3MF: suporte desligado e 3 paredes só neste produto; peças, cores e placas voltam iguais', async () => {
  const cfg = comAjustes(A1, LABIRINTO.ajustes);
  assert.deepEqual([cfg.enable_support, cfg.wall_loops], ['0', '3']);
  assert.deepEqual([A1.enable_support, A1.wall_loops], ['1', '2'], 'o projeto dos outros produtos não muda');
  const dif = cfg.different_settings_to_system[0].split(';');
  assert.ok(dif.includes('enable_support') && dif.includes('wall_loops') && dif.includes('wall_generator'));
  assert.equal(new Set(dif).size, dif.length);
  assert.equal(comAjustes(A1, undefined), A1);
  const s = gerar(LABIRINTO), g = await gravar3mf(s.malha, { modeloProjeto: cfg });
  const bytes = new Uint8Array(await new Blob(g.pedacos).arrayBuffer());
  const zip = await JSZip.loadAsync(bytes), lido = JSON.parse(await zip.file('Metadata/project_settings.config').async('string'));
  assert.deepEqual([lido.enable_support, lido.wall_loops], ['0', '3']);
  const m = await ler3mf(bytes, JSZip);
  assert.deepEqual(m.objetos.map((o) => o.partes.map((p) => `${p.nome},${p.extrusora}`)), [['Pote,4'], ['Capa,2', 'Nome,4']]);
  assert.equal(m.placas.length, 2);
  assert.ok(bytes.length < 3e6, `arquivo de ${(bytes.length / 1e6).toFixed(1)} MB`);
});

test('solução: a imagem segue o caminho e escapa o nome', () => {
  const r = receita({ texto: 'Ana & <Léo>', numero: 321, dificuldade: 'dificil' }), s = LABIRINTO.imagens.solucao(r);
  assert.match(s.svg, /nº 321 · Ana &amp; &lt;Léo&gt;/);
  assert.ok(!/NaN|undefined/.test(s.svg));
  const lab = gerar(LABIRINTO, { numero: 321, dificuldade: 'dificil' }).labirinto;
  for (let i = 1; i < lab.caminho.length; i++) assert.ok(ligadas(lab, lab.caminho[i - 1]).includes(lab.caminho[i]));
  assert.ok(s.svg.includes(`caminho de ${lab.caminho.length} casas`), 'o mesmo labirinto da peça');
  assert.equal(LABIRINTO.rotulo(r), 'Ana & <Léo> · nº 321');
  const n = LABIRINTO.acoes.sortear(r).numero;
  assert.ok(Number.isInteger(n) && n >= 1 && n <= 9999);
});
