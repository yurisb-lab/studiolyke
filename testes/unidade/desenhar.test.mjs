// Aba Criar (C4a, C4d e C5b): a folha de desenho, as cores do SVG, os vazados e a face plana.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from '../../node_modules/earcut/src/earcut.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { achatar, acertarTracado, arcoAte, caixaDoTracado, circuloDe, formaDoTracado, meioDoTrecho, ondeCruza, poligonoDe, retanguloDe } from '../../js/base/tracado.js';
import * as f from '../../js/oficina/nucleo/folha.js';
import { area, caixa, circulo, deContornos, inflar, intersecao, retangulo, unir } from '../../js/base/formas2d.js';
import { MAX_FUROS, PADROES_DE_VAZADO, vazar } from '../../js/base/vazados.js';
import { coresDasPintas, juntarCores, paraTracado } from '../../js/oficina/nucleo/camadas-svg.js';
import { regiaoDaFace } from '../../js/oficina/nucleo/face-plana.js';
import { translacao, rotacao, compor } from '../../js/base/pecas.js';
import { garantirEstrutura, numerarPecas } from '../../js/base/projeto.js';
import { mesaVazia } from '../../js/base/mesa-vazia.js';
import { aplicarReceitas, carregarOperacoes, operacaoPronta, numerarDepoisDe } from '../../js/oficina/operacoes.js';
import { medidasDaPeca } from '../../js/base/formas3d/objeto.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { tudoFechado, volume } from '../cortar-boneco-comum.mjs';

registrarBiblioteca('earcut', earcut);
registrarBiblioteca('clipper', clipper);
await carregarOperacoes(['forma-por', 'forma-medidas', 'forma-juntar', 'forma-separar']);

const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b})`);
const um = (c) => ({ contornos: [c] });
const nova = () => numerarPecas(garantirEstrutura(mesaVazia()));
const fazer = (m, tipo, params) => { const r = operacaoPronta(tipo).aplicar(m, params, {}); numerarDepoisDe(tipo, m); return r.info || r; };

test('traçado: arco, curva que passa pelos pontos e limites do que vem de fora', () => {
  perto(area(formaDoTracado(um(circuloDe(3, 4, 10)))), Math.PI * 100, 1, 'círculo');
  const c = caixaDoTracado(um(circuloDe(3, 4, 10)));
  perto(c.largura, 20, 0.01, 'largura');
  perto(c.altura, 20, 0.02, 'altura');
  const s = { fechado: false, pts: [[0, 0, 0, 0], [10, 10, 0, 1], [20, 0, 0, 0]] };
  assert.ok(achatar(s).some(([x, y]) => Math.hypot(x - 10, y - 10) < 1e-6), 'a curva passa pelo ponto');
  assert.ok(caixaDoTracado(um(s)).y1 < 12);
  // puxar o meio da linha até um ponto: o meio vai para lá
  const r = retanguloDe(0, 0, 20, 10);
  const k = arcoAte(r, 0, [10, -4]);
  perto(meioDoTrecho({ ...r, pts: [[0, 0, k, 0], ...r.pts.slice(1)] }, 0)[1], -4, 0.05, 'meio');
  assert.deepEqual(acertarTracado({ contornos: [{ pts: [['a', 1e9], [1, 2, 99, 'x']] }, { pts: [[1, 1]] }] }), { contornos: [{ fechado: true, pts: [[0, 2000, 0, 0], [1, 2, 4, 1]] }] });
});

test('traçado: acha onde a linha se cruza', () => {
  assert.equal(ondeCruza(um(retanguloDe(0, 0, 10, 10))), null);
  assert.ok(ondeCruza(um({ fechado: true, pts: [[0, 0, 0, 0], [10, 10, 0, 0], [10, 0, 0, 0], [0, 10, 0, 0]] })));
});

test('folha: pôr, mover, dividir, tirar, medir, espelhar e duplicar', () => {
  let t = f.porContorno({ contornos: [] }, { fechado: false, pts: [[0, 0, 0, 0]] });
  t = f.fecharContorno(f.porPonto(f.porPonto(f.porPonto(t, 0, [20, 0]), 0, [20, 10]), 0, [0, 10]), 0);
  const antes = JSON.stringify(t);
  assert.equal(area(formaDoTracado(t)), 200);
  const largo = f.medirContorno(t, 0, 0, 30);
  perto(f.caixaDe(largo, 0).x0, -5, 1e-6, 'cresce a partir do meio');
  assert.equal(area(formaDoTracado(largo)), 300);
  // dividir uma curva não muda o desenho
  const curva = f.curvar(t, 0, 0, 0.6), dividida = f.dividirLinha(curva, 0, 0, meioDoTrecho(curva.contornos[0], 0));
  assert.equal(dividida.contornos[0].pts.length, 5);
  perto(area(formaDoTracado(dividida)), area(formaDoTracado(curva)), 0.3, 'área');
  // espelhar a curva: a barriga troca de lado, com a mesma área
  const e = f.espelharContorno(curva, 0, 1);
  perto(area(formaDoTracado(e)), area(formaDoTracado(curva)), 0.05, 'espelhada');
  assert.ok(f.caixaDe(e, 0).altura > 10);
  assert.equal(f.duplicarContorno(t, 0).contornos.length, 2);
  // círculo esticado só para um lado vira oval
  const oval = f.medirContorno(um(circuloDe(0, 0, 10)), 0, 0, 40), c = f.caixaDe(oval, 0);
  perto(c.largura, 40, 0.1, 'oval'); perto(c.altura, 20, 0.1, 'oval');
  perto(area(formaDoTracado(oval)) / (Math.PI * 200), 1, 0.01, 'área do oval');
  assert.equal(f.tirarPonto(t, 0, 1).contornos[0].pts.length, 3);
  assert.equal(f.tirarPonto(f.tirarPonto(t, 0, 1), 0, 0).contornos.length, 0);
  assert.equal(JSON.stringify(t), antes, 'nada mudou o traçado antigo (o desfazer depende disso)');
  assert.deepEqual(f.naGrade([1.26, -0.2], 0.5), [1.5, 0]);
  assert.deepEqual(f.limparTracado({ contornos: [{ fechado: true, pts: [[0, 0, 0, 0], [5, 0, 0, 0]] }, { fechado: false, pts: [[0, 0, 0, 0]] }, circuloDe(0, 0, 3)] }).contornos.length, 1);
});

test('folha: o dedo acha a linha, o de dentro e o vazio', () => {
  const t = { contornos: [retanguloDe(0, 0, 40, 40), poligonoDe(20, 20, 5, 6)] };
  assert.deepEqual([f.contornoEm(t, [20, 20], 1).i, f.contornoEm(t, [5, 20], 1).i, f.contornoEm(t, [60, 20], 1)], [1, 0, null]);
  assert.equal(f.contornoEm(t, [-0.5, 20], 1).i, 0);
});

test('vazados: furos inteiros, com a margem e a parede pedidas', () => {
  const placa = deContornos([[-40, -20, 40, -20, 40, 20, -40, 20], [-5, -5, 5, -5, 5, 5, -5, 5]], { trocando: true });
  for (const { id } of PADROES_DE_VAZADO) for (const [vao, parede, margem] of [[8, 2, 4], [3, 1.2, 0], [6, 3, 6]]) {
    const r = vazar(placa, { padrao: id, vao, parede, margem });
    assert.ok(r.length > 2, `${id}: ${r.length} furos`);
    perto(area(intersecao(r, inflar(placa, -margem + 0.01))), area(r), 0.01 * r.length, `${id}: dentro da margem`);
    // engordar cada furo quase meia parede ainda deixa todos separados
    assert.equal(unir(inflar(r, parede / 2 - 0.02)).length, r.length, `${id}: parede entre furos`);
  }
  // colmeia e losango com a ponta para cima: em pé, imprimem sem suporte
  for (const id of ['colmeia', 'losangos']) for (const h of vazar(placa, { padrao: id, vao: 8, parede: 2, margem: 4 }).slice(0, 3)) {
    const topo = Math.max(...h.map((q) => q.y));
    assert.equal(h.filter((q) => topo - q.y < 10).length, 1, `${id}: uma ponta só em cima`);
  }
  assert.deepEqual(vazar(retangulo(0, 0, 6, 6), { padrao: 'furos', vao: 8, parede: 2, margem: 1 }), []);
  assert.ok(vazar(retangulo(0, 0, 250, 250), { padrao: 'furos', vao: 1, parede: 1.2, margem: 0 }).length <= MAX_FUROS);
});

test('SVG: a cor de cima recorta a de baixo, e o traço fino engrossa', () => {
  const pintas = [{ cor: '#ff0000', forma: retangulo(-50, -30, 50, 30) }, { cor: '#ffffff', forma: circulo(-20, 0, 20) }, { cor: '#0000ff', forma: retangulo(10, -10, 30, 10) }, { cor: '#ffffff', forma: retangulo(-40, -26, 40, -25.6) }];
  assert.deepEqual(coresDasPintas(pintas).map((c) => c.cor), ['#ff0000', '#ffffff', '#0000ff']);
  const r = juntarCores(pintas);
  assert.equal(r.length, 3);
  perto(r.reduce((s, c) => s + c.area, 0), 6000, 1, 'juntas cobrem tudo');
  for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.equal(area(intersecao(r[i].forma, r[j].forma)), 0, 'sem uma atravessar a outra');
  const branco = r.find((c) => c.cor === '#ffffff'), grosso = juntarCores(pintas, { engrossar: true }).find((c) => c.cor === '#ffffff');
  assert.ok(branco.finas > 20 && grosso.finas === branco.finas && grosso.area > branco.area + 20, `${branco.finas} ${branco.area} ${grosso.area}`);
  assert.equal(juntarCores(pintas, { fora: new Set(['#ff0000']) }).length, 2);
  perto(juntarCores(pintas, { escala: 0.5 }).reduce((s, c) => s + c.area, 0), 1500, 1, 'metade do tamanho');
  const t = paraTracado(pintas[2].forma);
  assert.deepEqual([t.meio, t.largura, t.altura], [[20, 0], 20, 20]);
  assert.equal(caixa(formaDoTracado(t.tracado)).x0, -10);
});

test('SVG na mesa: 3 cores numa peça só, fechada, com os filamentos do desenho', () => {
  const pintas = [{ cor: '#ff0000', forma: retangulo(-50, -30, 50, 30) }, { cor: '#ffffff', forma: circulo(-20, 0, 20) }, { cor: '#0000ff', forma: retangulo(10, -10, 30, 10) }];
  const itens = juntarCores(pintas).map((c, i) => { const t = paraTracado(c.forma); return { forma: 'desenho', medidas: { tracado: t.tracado, largura: t.largura, fundo: t.altura, altura: 3 }, papel: 'solido', filamento: i + 1, cor: c.cor, T: translacao([128 + t.meio[0], 128 + t.meio[1], 0]) }; });
  const m = nova(), r = fazer(m, 'forma-por', { itens, juntar: { nome: 'Logo', cores: true } });
  assert.deepEqual([m.objetos.length, m.objetos[0].partes.length, m.objetos[0].nome, r.avisos], [1, 3, 'Logo', []]);
  tudoFechado(m);
  perto(volume(m, m.objetos[0]), 18000, 40, 'volume');
  assert.deepEqual(m.filamentos.map((x) => x.cor.toLowerCase()), ['#ff0000', '#ffffff', '#0000ff']);
  assert.equal(fazer(m, 'forma-separar', { objeto: 0 }).pecas, 3);
});

test('face plana: a frente da caixa em pé, com o furo dela; na curva não acha', () => {
  const m = nova();
  fazer(m, 'forma-por', { itens: [{ forma: 'caixa', medidas: { largura: 60, fundo: 30, altura: 40 }, T: translacao([100, 100, 0]) }] });
  const achar = (n) => { for (let t = 0; t < m.indices.length / 3; t++) { const p = [0, 1, 2].map((k) => [...m.posicoes.subarray(m.indices[t * 3 + k] * 3, m.indices[t * 3 + k] * 3 + 3)]), u = p[1].map((x, e) => x - p[0][e]), v = p[2].map((x, e) => x - p[0][e]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...c); if (c.every((x, e) => Math.abs(x / l - n[e]) < 1e-3)) return t; } return -1; };
  let r = regiaoDaFace(m, achar([0, -1, 0]));
  assert.deepEqual([r.largura, r.altura, r.objeto, r.contornos.length].map((x) => Math.round(x * 100) / 100), [60, 40, 0, 1]);
  perto(r.area, 2400, 0.01, 'área');
  r.origem.forEach((x, e) => perto(x, [100, 85, 20][e], 1e-6, 'origem'));
  perto(r.E[1][2], 1, 1e-9, 'em cima é para cima');
  // vazado de verdade na parede da frente, e o buraco aparece no contorno da face
  const T = [...r.E[0], ...r.E[1], ...r.E[2], ...r.origem.map((x, e) => x - r.E[2][e] * 4.5)];
  fazer(m, 'forma-por', { itens: [{ forma: 'vazado', medidas: { regiao: r.contornos, padrao: 'furos', vao: 20, parede: 3, margem: 4, altura: 5 }, papel: 'furo', filamento: 1, nome: 'Vazado', T }], juntar: { objeto: 0, nome: 'Caixa' } });
  assert.equal(m.objetos.length, 1);
  tudoFechado(m);
  // (o fundo de cada furo também olha para a frente: a face é a maior)
  r = null;
  for (let t = 0; t < m.indices.length / 3; t++) { const a = regiaoDaFace(m, t); if (Math.abs(a.E[2][1] + 1) < 1e-6 && (!r || a.area > r.area)) r = a; }
  assert.ok(r.contornos.length > 1, 'os furos aparecem');
  perto(volume(m, m.objetos[0]), 72000 - (r.contornos.length - 1) * Math.PI * 100 * 4.5, 60, 'só 4,5 mm de fundura');
  // girada na mesa, a face continua sendo achada
  const m2 = nova();
  fazer(m2, 'forma-por', { itens: [{ forma: 'cilindro', medidas: { diametro: 40, altura: 20 }, T: compor(rotacao('x', 30, [0, 0, 0]), translacao([100, 100, 30])) }] });
  let maior = 0, menor = Infinity;
  for (let t = 0; t < m2.indices.length / 3; t++) { const a = regiaoDaFace(m2, t).area; maior = Math.max(maior, a); menor = Math.min(menor, a); }
  perto(maior, Math.PI * 400, 5, 'tampa');
  assert.ok(menor < 60, 'a lateral curva é só uma tira');
});

test('mudar medidas: a parede sai de verdade, e o desenho cresce para um lado só', () => {
  const m = nova();
  fazer(m, 'forma-por', { itens: [{ forma: 'caixa', medidas: { largura: 40, fundo: 30, altura: 20, parede: 2 }, T: translacao([100, 100, 0]) }] });
  const { parede, piso, colunas, linhas, divisoria, ...cheia } = medidasDaPeca(m, m.objetos[0]).medidas;
  assert.equal(parede, 2);
  fazer(m, 'forma-medidas', { objeto: 0, forma: 'caixa', medidas: cheia });
  perto(volume(m, m.objetos[0]), 24000, 1e-3, 'maciça de novo');
  fazer(m, 'forma-por', { itens: [{ forma: 'desenho', medidas: { tracado: um(retanguloDe(-10, -10, 10, 10)), altura: 4 }, T: translacao([50, 50, 0]) }] });
  const maior = um(retanguloDe(-10, -10, 30, 10));
  fazer(m, 'forma-medidas', { objeto: 1, forma: 'desenho', medidas: { ...medidasDaPeca(m, m.objetos[1]).medidas, tracado: maior, largura: 40, fundo: 20 }, desvio: [10, 0] });
  const c = caixaDoObjeto(m, 1);
  perto(c.min[0], 40, 0.005, 'o lado que não mudou fica parado');
  perto(c.max[0], 80, 0.005, 'o outro anda');
});

test('o projeto reabre igual pelas receitas: vaso, desenho na mesa e vazado', () => {
  const m = nova(), passos = [
    { tipo: 'forma-por', params: { itens: [{ forma: 'torno', medidas: {}, T: translacao([60, 60, 0]) }] } },
    { tipo: 'forma-por', params: { itens: [{ forma: 'desenho', medidas: { tracado: { contornos: [circuloDe(0, 0, 20), { fechado: false, pts: [[-30, 0, 0, 0], [0, 25, 0, 1], [30, 0, 0, 0]] }] }, altura: 6, parede: 2, cima: 0.5 }, T: translacao([180, 60, 0]) }] } },
    { tipo: 'forma-por', params: { itens: [{ forma: 'caixa', medidas: { largura: 60, fundo: 40, altura: 30, parede: 2, colunas: [20, 30] }, T: translacao([120, 180, 0]) }] } },
    { tipo: 'forma-por', params: { itens: [{ forma: 'vazado', medidas: { regiao: [[-30, -15, 30, -15, 30, 15, -30, 15]], padrao: 'losangos', altura: 3 }, papel: 'furo', nome: 'Vazado', T: [1, 0, 0, 0, 0, 1, 0, -1, 0, 120, 162.5, 15] }], juntar: { objeto: 2, nome: 'Caixa' } } },
  ];
  const r = aplicarReceitas(m, passos, {});
  assert.deepEqual(r.falhas, []);
  tudoFechado(m);
  const m2 = nova();
  assert.deepEqual(aplicarReceitas(m2, JSON.parse(JSON.stringify(passos)), {}).falhas, []);
  assert.deepEqual([...m2.indices], [...m.indices]);
  assert.deepEqual([...m2.posicoes], [...m.posicoes]);
  assert.equal(m.objetos.length, 3);
  const semFuros = nova();
  aplicarReceitas(semFuros, passos.slice(0, 3), {});
  assert.ok(volume(m, m.objetos[2]) < volume(semFuros, semFuros.objetos[2]) - 200, 'os losangos tiraram material');
});
