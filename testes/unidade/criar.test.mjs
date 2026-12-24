// Aba Criar (C1 a C3): pôr formas, mudar medidas, juntar, tirar, cruzar, separar e repetir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechado, tudoFechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs';
import { bonecoListrado } from '../modelos-boneco.mjs';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { garantirEstrutura, numerarPecas, corDoFilamento } from '../../js/base/projeto.js';
import { caixaDoObjeto, noEspacoDaPlaca } from '../../js/base/placas.js';
import { translacao, rotacao, escala, espelho, compor } from '../../js/base/pecas.js';
import { mesaVazia } from '../../js/base/mesa-vazia.js';
import { aplicarReceitas, carregarOperacoes, operacaoPronta, numerarDepoisDe } from '../../js/oficina/operacoes.js';
import { medidasDaPeca, construcaoDe, ehFuro } from '../../js/base/formas3d/objeto.js';

registrarBiblioteca('clipper', clipper);
await carregarOperacoes(['forma-por', 'forma-medidas', 'forma-juntar', 'forma-separar', 'cortar']);

const nova = () => numerarPecas(garantirEstrutura(mesaVazia()));
const fazer = (m, tipo, params) => { const r = operacaoPronta(tipo).aplicar(m, params, {}); numerarDepoisDe(tipo, m); return r.info || r; };
const em = (x, y, z = 0) => translacao([x, y, z]);
const por = (m, forma, medidas, T, extra = {}) => fazer(m, 'forma-por', { itens: [{ forma, medidas, T, ...extra }] }).novos[0];
const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto} ${a} (esperado ${b})`);
const tam = (m, io) => { const c = caixaDoObjeto(m, io); return c.max.map((v, e) => v - c.min[e]); };
const V = (m, io) => volume(m, m.objetos[io]);

test('mesa vazia: começa sem peça, põe, exclui tudo e volta a ficar vazia', () => {
  const m = nova();
  assert.deepEqual([m.objetos.length, m.placas.length, noEspacoDaPlaca(m)], [0, 1, true]);
  assert.match(corDoFilamento(m, 4), /^#/);
  const a = por(m, 'caixa', { largura: 30, fundo: 20, altura: 10 });
  const c = caixaDoObjeto(m, a);
  assert.deepEqual([c.min, c.max], [[113, 118, 0], [143, 138, 10]]); // no meio da mesa
  assert.equal(por(m, 'caixa', {}, null), 1);
  assert.deepEqual(m.objetos.map((o) => o.nome), ['Caixa', 'Caixa (2)']);
  assert.ok(caixaDoObjeto(m, 1).min[0] >= 146 || caixaDoObjeto(m, 1).max[0] <= 110 || caixaDoObjeto(m, 1).min[1] >= 141 || caixaDoObjeto(m, 1).max[1] <= 115, 'a segunda vai para um lugar livre');
  assert.deepEqual(m.placas[0].objetos, [0, 1]);
  fazer(m, 'pecas', { acao: 'excluir', objetos: [0, 1] });
  assert.equal(m.objetos.length, 0);
  assert.equal(por(m, 'esfera', {}, em(50, 50)), 0);
});

test('C1: porta-copos (disco com borda) fechado no 3MF, com as medidas ainda editáveis', async () => {
  const m = nova();
  por(m, 'cilindro', { diametro: 95, altura: 5 }, em(128, 128));
  por(m, 'cilindro', { diametro: 89, altura: 5 }, em(128, 128, 2), { papel: 'furo' });
  const receitas = [
    { tipo: 'forma-por', params: { itens: [{ forma: 'cilindro', medidas: { diametro: 95, altura: 5 }, T: em(128, 128) }] } },
    { tipo: 'forma-por', params: { itens: [{ forma: 'cilindro', medidas: { diametro: 89, altura: 5 }, T: em(128, 128, 2), papel: 'furo' }] } },
    { tipo: 'forma-juntar', params: { objetos: [0, 1], modo: 'somar', nome: '' } },
  ];
  const r = fazer(m, 'forma-juntar', receitas[2].params);
  assert.deepEqual([r.pedacos, r.semEncostar.length, r.avisos], [1, 0, []]);
  perto(V(m, 0), Math.PI * (47.5 ** 2 * 5 - 44.5 ** 2 * 3), 40, 'volume');
  tudoFechado(m);
  const v = await idaEVolta(m);
  perto(v.objetos[0].numTriangulos, m.objetos[0].numTriangulos, 0);
  // o projeto reabre pelas receitas, e a medida muda no passo
  receitas[0].params.itens[0].medidas.diametro = 100;
  const m2 = nova(), x = aplicarReceitas(m2, receitas, {});
  assert.deepEqual(x.falhas, []);
  perto(tam(m2, 0)[0], 100, 1e-4, 'diâmetro novo');
});

test('medidas: a forma muda no lugar, e o tamanho dado na mesa vira medida', () => {
  const m = nova();
  por(m, 'cilindro', {}, em(40, 40));
  por(m, 'caixa', { largura: 30, fundo: 20, altura: 10, canto: 2 }, compor(rotacao('z', 90, [0, 0, 0]), em(100, 60, 5)), { papel: 'furo', filamento: 3 });
  por(m, 'esfera', {}, em(200, 200));
  assert.deepEqual(medidasDaPeca(m, m.objetos[1]).medidas, { largura: 30, fundo: 20, altura: 10, canto: 2, jeito: 'redondo', onde: 'todos' });
  fazer(m, 'transformar', { acao: 'tamanho', objetos: [1], matriz: escala([1, 2, 1], [100, 60, 5]) });
  const e = medidasDaPeca(m, m.objetos[1]);
  assert.deepEqual([e.medidas.largura, e.medidas.fundo, e.esticada], [60, 20, false]); // girada: Y da mesa é a largura
  const uid = m.objetos[1].uid;
  fazer(m, 'forma-medidas', { objeto: 1, forma: 'caixa', medidas: { altura: 25 } });
  assert.deepEqual(tam(m, 1).map((v) => Math.round(v * 1e4) / 1e4), [20, 60, 25]);
  perto(caixaDoObjeto(m, 1).min[2], 5, 1e-6, 'a base não sai do lugar');
  const o = m.objetos[1];
  assert.deepEqual([o.uid, o.nome, ehFuro(o), o.partes[0].extrusora, m.placas[0].objetos], [uid, 'Furo (caixa)', true, 3, [0, 1, 2]]);
  assert.deepEqual(m.objetos.map((x) => x.nome), ['Cilindro', 'Furo (caixa)', 'Esfera']);
  tudoFechado(m);
  // esticar o cilindro só para um lado vira oval: continua assim, e o painel avisa
  fazer(m, 'transformar', { acao: 'tamanho', objetos: [0], matriz: escala([2, 1, 1], [40, 40, 0]) });
  assert.deepEqual([medidasDaPeca(m, m.objetos[0]).esticada, medidasDaPeca(m, m.objetos[0]).medidas.diametro], [true, 30]);
  fazer(m, 'forma-medidas', { objeto: 0, forma: 'cilindro', medidas: { altura: 8 } });
  assert.deepEqual(tam(m, 0).map((v) => Math.round(v * 1e3) / 1e3), [60, 30, 8]);
  // espelhada: continua fechada e com as faces para fora
  fazer(m, 'transformar', { acao: 'espelhar', objetos: [2], matriz: espelho('x', [200, 200, 0]) });
  fazer(m, 'forma-medidas', { objeto: 2, forma: 'esfera', medidas: { diametro: 12 } });
  assert.ok(V(m, 2) > 0 && fechado(m, m.objetos[2]));
});

test('C2: porta-caneta (caixa + 3 furos + base de outra cor), sem uma cor atravessar a outra', async () => {
  const m = nova();
  const caixa = por(m, 'caixa', { largura: 60, fundo: 25, altura: 60 }, em(128, 128));
  for (const x of [-18, 0, 18]) por(m, 'cilindro', { diametro: 14, altura: 60 }, em(128 + x, 128, 6), { papel: 'furo' });
  por(m, 'caixa', { largura: 70, fundo: 35, altura: 4 }, em(128, 128), { filamento: 2 });
  const r = fazer(m, 'forma-juntar', { objetos: [0, 1, 2, 3, 4], modo: 'somar' });
  assert.equal(m.objetos.length, 1);
  const o = m.objetos[0];
  assert.equal(o.partes.length, 2);
  assert.deepEqual(o.partes.map((p) => p.extrusora), [1, 2]);
  assert.deepEqual([r.pedacos, r.avisos, r.guardou], [1, [], true]);
  const vp = (p) => volume(m, { primeiroTriangulo: p.primeiroTriangulo, numTriangulos: p.numTriangulos });
  perto(vp(o.partes[1]), 70 * 35 * 4, 1, 'a base (mais nova) fica inteira');
  perto(vp(o.partes[0]), 60 * 25 * 56 - 3 * Math.PI * 49 * 54, 150, 'o corpo perde o que a base ocupa e os furos');
  const v = await idaEVolta(m);
  assert.equal(v.objetos[0].partes.length, 2);
  assert.equal(caixa, 0);
});

test('separar formas: volta cada uma no lugar, mesmo depois de mover, girar e trocar a cor', () => {
  const m = nova();
  por(m, 'caixa', { largura: 40, fundo: 40, altura: 10 }, em(100, 100));
  por(m, 'cilindro', { diametro: 10, altura: 20 }, em(100, 100, -5), { papel: 'furo', nome: 'Furo do meio' });
  por(m, 'esfera', { diametro: 12 }, em(115, 100, 5), { filamento: 2 });
  const antes = m.objetos.map((_, io) => caixaDoObjeto(m, io));
  fazer(m, 'forma-juntar', { objetos: [0, 1, 2], modo: 'somar' });
  // grupo dentro de grupo
  por(m, 'caixa', { largura: 5, fundo: 5, altura: 30 }, em(85, 85));
  const g = fazer(m, 'forma-juntar', { objetos: [0, 1], modo: 'somar' });
  assert.ok(g.guardou);
  fazer(m, 'transformar', { acao: 'mover', objetos: [0], matriz: em(20, 0, 0) });
  fazer(m, 'filamento', { objeto: 0, parte: m.objetos[0].partes.findIndex((p) => p.extrusora === 2), filamento: 4 });
  const s = fazer(m, 'forma-separar', { objeto: 0 });
  assert.equal(s.pecas, 2);
  assert.ok(construcaoDe(m, m.objetos[0]).grupo, 'o grupo de dentro volta juntado');
  fazer(m, 'forma-separar', { objeto: 0 });
  const achar = (nome) => m.objetos.findIndex((o) => o.nome === nome);
  assert.deepEqual(m.objetos.map((o) => o.nome).sort(), ['Caixa', 'Caixa (2)', 'Esfera', 'Furo do meio'].sort());
  for (const [nome, k] of [['Caixa', 0], ['Furo do meio', 1], ['Esfera', 2]]) {
    const c = caixaDoObjeto(m, achar(nome));
    for (let e = 0; e < 3; e++) { perto(c.min[e], antes[k].min[e] + (e ? 0 : 20), 1e-3, `${nome} min ${e}`); perto(c.max[e], antes[k].max[e] + (e ? 0 : 20), 1e-3, `${nome} max ${e}`); }
  }
  assert.ok(ehFuro(m.objetos[achar('Furo do meio')]));
  assert.equal(m.objetos[achar('Esfera')].extrusora, 4);
  assert.equal(new Set(m.objetos.map((o) => o.uid)).size, 4);
  tudoFechado(m);
  assert.throws(() => fazer(m, 'forma-separar', { objeto: achar('Caixa') }), /não foi feita juntando/);
});

test('tirar e cruzar', () => {
  const m = nova();
  por(m, 'caixa', { largura: 20, fundo: 20, altura: 20 }, em(100, 100));
  por(m, 'caixa', { largura: 20, fundo: 20, altura: 20 }, em(110, 100));
  por(m, 'caixa', { largura: 20, fundo: 20, altura: 20 }, em(200, 100));
  por(m, 'caixa', { largura: 20, fundo: 20, altura: 20 }, em(200, 110, 10), { filamento: 2 });
  fazer(m, 'forma-juntar', { objetos: [2, 3], modo: 'cruzar' });
  perto(V(m, 2), 20 * 10 * 10, 0.01, 'cruzar');
  assert.equal(m.objetos[2].partes.length, 1);
  fazer(m, 'forma-juntar', { objetos: [0, 1], modo: 'tirar', alvo: 1 });
  perto(V(m, 0), 10 * 20 * 20, 0.01, 'tirar');
  perto(caixaDoObjeto(m, 0).min[0], 110, 1e-4, 'fica a segunda');
  assert.equal(m.objetos.length, 2);
  tudoFechado(m);
  assert.throws(() => fazer(m, 'forma-juntar', { objetos: [0, 1], modo: 'cruzar' }), /em comum/);
  assert.equal(m.objetos.length, 2);
});

test('avisos: furo que não encosta, peça em pedaços, parede fina, só furos', () => {
  const m = nova();
  por(m, 'caixa', { largura: 30, fundo: 30, altura: 10 }, em(60, 60));
  por(m, 'cilindro', { diametro: 5, altura: 30 }, em(160, 60, -5), { papel: 'furo' });
  por(m, 'caixa', { largura: 10, fundo: 10, altura: 10 }, em(120, 60));
  const r = fazer(m, 'forma-juntar', { objetos: [0, 1, 2], modo: 'somar' });
  assert.deepEqual([r.semEncostar, r.pedacos, r.avisos.length], [['Furo (cilindro)'], 2, 2]);
  por(m, 'caixa', { largura: 20, fundo: 20, altura: 20 }, em(60, 160));
  por(m, 'cilindro', { diametro: 18.4, altura: 30 }, em(60, 160, 3), { papel: 'furo' });
  const f = fazer(m, 'forma-juntar', { objetos: [1, 2], modo: 'somar' });
  assert.ok(f.fina && f.fina.minima > 0.75 && f.fina.minima < 1, JSON.stringify(f.fina));
  // cone, cunha e pirâmide têm ponta, mas não têm parede fina
  por(m, 'cone', {}, em(200, 200));
  por(m, 'cunha', {}, em(200, 190));
  assert.equal(fazer(m, 'forma-juntar', { objetos: [2, 3], modo: 'somar' }).fina, null);
  por(m, 'esfera', {}, em(30, 200), { papel: 'furo' });
  por(m, 'esfera', {}, em(35, 200), { papel: 'furo' });
  assert.throws(() => fazer(m, 'forma-juntar', { objetos: [3, 4], modo: 'somar' }), /todas furos/i);
  por(m, 'esfera', { diametro: 5 }, em(35, 200, 10));
  assert.throws(() => fazer(m, 'forma-juntar', { objetos: [4, 5], modo: 'somar' }), /Não sobra nada/);
  assert.equal(m.objetos.length, 6);
});

test('papel: sólido vira furo e volta (com o desfazer exato)', () => {
  const m = nova();
  por(m, 'caixa', {}, em(60, 60));
  const op = operacaoPronta('papel'), p = { objetos: [0], papel: 'furo' }, r = op.aplicar(m, p);
  assert.ok(ehFuro(m.objetos[0]));
  op.desfazer(m, p, r.volta);
  assert.ok(!ehFuro(m.objetos[0]) && !('subtipoAntes' in m.objetos[0].partes[0]));
  op.aplicar(m, p);
  op.aplicar(m, { objetos: [0], papel: 'solido' });
  assert.equal(m.objetos[0].partes[0].subtipo, 'normal_part');
});

test('furo num boneco pintado: o resto da pintura não muda', () => {
  const m = numerarPecas(bonecoListrado());
  const o = m.objetos[0], c = caixaDoObjeto(m, 0), nT = o.numTriangulos;
  const codigo = (x, t) => (x.pinturaCor ? [...x.pinturaCor.codigos.subarray(x.pinturaCor.inicio[t], x.pinturaCor.inicio[t + 1])].join() : '');
  const chave = (x, t) => [0, 1, 2].map((e) => [0, 1, 2].map((k) => Math.fround(x.posicoes[x.indices[t * 3 + e] * 3 + k])).join()).sort().join('|');
  const antes = new Map();
  for (let t = 0; t < nT; t++) antes.set(chave(m, t), codigo(m, t));
  // no pé direito: a média dos pontos de baixo, daquele lado
  const meio = (c.min[0] + c.max[0]) / 2, h = c.max[2] - c.min[2];
  let sx = 0, sy = 0, n0 = 0;
  for (let v = 0; v < m.posicoes.length; v += 3) if (m.posicoes[v + 2] < h * 0.1 && m.posicoes[v] > meio) { sx += m.posicoes[v]; sy += m.posicoes[v + 1]; n0++; }
  por(m, 'cilindro', { diametro: 3, altura: 12 }, em(sx / n0, sy / n0, -1), { papel: 'furo' });
  const r = fazer(m, 'forma-juntar', { objetos: [0, m.objetos.length - 1], modo: 'somar' });
  assert.equal(r.guardou, false);
  assert.deepEqual(r.semEncostar, []);
  const n = m.objetos[0];
  let iguais = 0, mudou = 0;
  for (let t = n.primeiroTriangulo; t < n.primeiroTriangulo + n.numTriangulos; t++) {
    const a = antes.get(chave(m, t));
    if (a === undefined) continue;
    iguais++;
    if (a !== codigo(m, t)) mudou++;
  }
  assert.equal(mudou, 0);
  assert.ok(iguais > nT * 0.75, `${iguais} de ${nT} triângulos iguais`);
  assert.ok(fechado(m, n));
});

test('C3: placa de 100 × 60 com 4 furos Ø5 a 8 mm das bordas: conta exata', async () => {
  const m = nova();
  por(m, 'placa', { largura: 100, fundo: 60, altura: 4, canto: 0 }, em(128, 128));
  // o centro do primeiro furo fica a 8 + 2,5 da borda; os outros vêm do Repetir em grade
  por(m, 'cilindro', { diametro: 5, altura: 10 }, em(78 + 10.5, 98 + 10.5, -3), { papel: 'furo' });
  const passo = [100 - 21, 60 - 21];
  const r = fazer(m, 'pecas', { acao: 'repetir', objetos: [1], lugares: [em(passo[0], 0), em(0, passo[1]), em(passo[0], passo[1])], jeito: 'grade' });
  assert.deepEqual(r.novos, [2, 3, 4]);
  const placa = caixaDoObjeto(m, 0);
  for (const io of [1, 2, 3, 4]) {
    const c = caixaDoObjeto(m, io);
    perto(Math.min(c.min[0] - placa.min[0], placa.max[0] - c.max[0]), 8, 1e-4, 'até a borda em X');
    perto(Math.min(c.min[1] - placa.min[1], placa.max[1] - c.max[1]), 8, 1e-4, 'até a borda em Y');
  }
  fazer(m, 'forma-juntar', { objetos: [0, 1, 2, 3, 4], modo: 'somar' });
  assert.equal(m.objetos.length, 1);
  perto(V(m, 0), 100 * 60 * 4 - 4 * Math.PI * 6.25 * 4, 5, 'volume');
  const v = await idaEVolta(m);
  assert.deepEqual(tam(v, 0).map((x) => Math.round(x * 1e3) / 1e3), [100, 60, 4]);
});

test('repetir em círculo e a outra metade: cópias certas, com a receita', () => {
  const m = nova();
  por(m, 'cunha', {}, em(100, 128));
  const c0 = caixaDoObjeto(m, 0);
  fazer(m, 'pecas', { acao: 'repetir', objetos: [0], lugares: [espelho('x', [c0.max[0], 0, 0])], jeito: 'metade' });
  const c1 = caixaDoObjeto(m, 1);
  perto(c1.min[0], c0.max[0], 1e-6, 'encosta na original');
  assert.ok(V(m, 1) > 0 && fechado(m, m.objetos[1]) && medidasDaPeca(m, m.objetos[1]));
  const r = fazer(m, 'forma-juntar', { objetos: [0, 1], modo: 'somar' });
  assert.deepEqual([r.pedacos, r.avisos], [1, []]);
  perto(tam(m, 0)[0], 60, 1e-4);
  por(m, 'cilindro', { diametro: 6 }, em(200, 60));
  const giros = [1, 2, 3, 4, 5].map((k) => rotacao('z', k * 60, [180, 60, 0]));
  fazer(m, 'pecas', { acao: 'repetir', objetos: [1], lugares: giros, jeito: 'circulo' });
  assert.equal(m.objetos.length, 7);
  for (let io = 1; io < 7; io++) { const c = caixaDoObjeto(m, io); perto(Math.hypot((c.min[0] + c.max[0]) / 2 - 180, (c.min[1] + c.max[1]) / 2 - 60), 20, 0.05, 'no círculo'); }
  assert.throws(() => fazer(m, 'pecas', { acao: 'repetir', objetos: [1], lugares: Array(500).fill(em(1, 0)) }), /demais/);
});

test('200 furos de uma vez cabem no PC', () => {
  const m = nova();
  por(m, 'placa', { largura: 200, fundo: 200, altura: 3 }, em(128, 128));
  por(m, 'cilindro', { diametro: 5, altura: 8 }, em(38, 38, -2), { papel: 'furo' });
  const lugares = [];
  for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) if (i || j) lugares.push(em(i * 13.8, j * 13.8));
  fazer(m, 'pecas', { acao: 'repetir', objetos: [1], lugares });
  const t = performance.now(), r = fazer(m, 'forma-juntar', { objetos: m.objetos.map((_, i) => i), modo: 'somar' });
  assert.ok(performance.now() - t < 15000, `${Math.round(performance.now() - t)} ms`);
  assert.deepEqual([m.objetos.length, r.pedacos, r.avisos], [1, 1, []]);
  assert.ok(fechado(m, m.objetos[0]));
});
