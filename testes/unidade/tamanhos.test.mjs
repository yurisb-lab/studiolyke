// Medidas com nome na mesa (C8a), tamanhos P/M/G (C8b) e formas guardadas (C8c).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tudoFechado, volume, idaEVolta } from '../cortar-boneco-comum.mjs';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import { registrarBiblioteca, biblioteca } from '../../js/base/bibliotecas.js';
import { garantirEstrutura, numerarPecas } from '../../js/base/projeto.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { translacao, escala } from '../../js/base/pecas.js';
import { mesaVazia } from '../../js/base/mesa-vazia.js';
import { carregarOperacoes, operacaoPronta, numerarDepoisDe } from '../../js/oficina/operacoes.js';
import { medidasDaPeca, itemDaPeca, recipienteDaPeca } from '../../js/base/formas3d/objeto.js';
import { gerarForma } from '../../js/base/formas3d/gerar.js';
import { nomesUsados } from '../../js/base/formas3d/refazer.js';

registrarBiblioteca('clipper', clipper);
await carregarOperacoes(['forma-por', 'forma-medidas', 'forma-juntar', 'forma-separar', 'forma-nomes', 'forma-tamanhos', 'forma-guardada']);

const nova = () => numerarPecas(garantirEstrutura(mesaVazia()));
const fazer = (m, tipo, params) => { const r = operacaoPronta(tipo).aplicar(m, params, {}); numerarDepoisDe(tipo, m); return r.info || r; };
const em = (x, y, z = 0) => translacao([x, y, z]);
const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto} ${a} (esperado ${b})`);
const tam = (m, io) => { const c = caixaDoObjeto(m, io); return c.max.map((v, e) => Math.round((v - c.min[e]) * 1000) / 1000); };
const nomes = (largura, altura = 25) => [{ nome: 'largura', valor: largura }, { nome: 'fundo', valor: 'largura / 2' }, { nome: 'altura', valor: altura }];
const doCaixa = { largura: 'largura', fundo: 'fundo', altura: 'altura' };

/** Caixa oca com nomes e a tampa dela, como a tela faz. */
function caixaComTampa(jeito, largura = 60) {
  const m = nova(), medidas = { largura, fundo: largura / 2, altura: 25, parede: 2, piso: 2 };
  fazer(m, 'forma-por', { itens: [{ forma: 'caixa', medidas, contas: doCaixa, T: em(128, 160) }] });
  const r = recipienteDaPeca(m, m.objetos[0]), p = { jeito, folga: 0.15, topo: 2, encaixe: 5, parede: 1.6, trava: jeito === 'dentro', caixa: { forma: r.forma, medidas: r.medidas } };
  const contas = Object.fromEntries(Object.entries(r.contas).map(([k, v]) => [`caixa.${k}`, v])), tampa = { forma: 'tampa', medidas: p, contas, solta: true, nome: 'Tampa' };
  fazer(m, 'forma-por', jeito === 'capa' ? { itens: [{ ...tampa, solta: false }] } : { itens: [{ forma: 'par-da-tampa', medidas: p, contas, papel: jeito === 'corredica' ? 'furo' : 'solido', T: r.M }, tampa], juntar: { objeto: 0, nome: 'Caixa' } });
  return m;
}
/** A folga entre a tampa e a boca (de dentro ou de fora), medida na receita e na peça. */
const ladoDaTampa = (m, io) => tam(m, io)[0];

test('C8a: mudar um número refaz a caixa e a tampa juntas, e a folga continua a mesma', () => {
  for (const jeito of ['capa', 'dentro', 'corredica', 'dobradica']) {
    const m = caixaComTampa(jeito), sobra = ladoDaTampa(m, 1) - 60;
    const r = fazer(m, 'forma-nomes', { nomes: nomes(90, 30) });
    assert.deepEqual(r.mudadas, [0, 1], jeito);
    perto(ladoDaTampa(m, 1) - 90, sobra, 0.01, `${jeito}: a tampa acompanha`);
    perto(tam(m, 0)[0], 90, 0.01, `${jeito}: largura`);
    perto(m.objetos.length, 2, 0);
    tudoFechado(m);
    const a = caixaDoObjeto(m, 0), b = caixaDoObjeto(m, 1);
    assert.ok(a.max[0] <= b.min[0] || b.max[0] <= a.min[0] || a.max[1] <= b.min[1] || b.max[1] <= a.min[1], `${jeito}: não ficam uma por cima da outra`);
    // igual à que nasce já no tamanho novo
    const direto = caixaComTampa(jeito, 90);
    fazer(direto, 'forma-nomes', { nomes: nomes(90, 30) });
    for (const io of [0, 1]) perto(volume(m, m.objetos[io]), volume(direto, direto.objetos[io]), 0.5, `${jeito}: peça ${io}`);
  }
});

test('C8a: a medida mudada à mão ou esticada na mesa sai da conta; o lugar e o nome ficam', () => {
  const m = nova();
  fazer(m, 'forma-por', { itens: [{ forma: 'caixa', medidas: { largura: 40, fundo: 20, altura: 10 }, contas: { largura: 'largura', altura: 'altura' }, nome: 'Base', T: em(60, 70) }] });
  assert.deepEqual(medidasDaPeca(m, m.objetos[0]).contas, { largura: 'largura', altura: 'altura' });
  fazer(m, 'transformar', { objetos: [0], matriz: escala([1, 1, 2], [60, 70, 0]), acao: 'tamanho' });
  assert.deepEqual(medidasDaPeca(m, m.objetos[0]).contas, { largura: 'largura' });
  fazer(m, 'forma-nomes', { nomes: nomes(50, 5) });
  assert.deepEqual([tam(m, 0), m.objetos[0].nome], [[50, 20, 20], 'Base']);
  const c = caixaDoObjeto(m, 0);
  perto((c.min[0] + c.max[0]) / 2, 60, 0.001);
  assert.deepEqual(fazer(m, 'forma-nomes', { nomes: nomes(50, 5) }).mudadas, []);
  assert.match(fazer(m, 'forma-nomes', { nomes: nomes(999) }).avisos[0], /limite.*largura/);
  assert.throws(() => fazer(m, 'forma-nomes', { nomes: [{ nome: 'a', valor: 'b' }] }), /conta/);
});

test('C8a: no grupo, o furo do meio fica no meio e o da beirada fica à mesma distância da borda', () => {
  const m = nova(), furo = (x, y) => ({ forma: 'cilindro', medidas: { diametro: 4, altura: 6 }, papel: 'furo', T: em(100 + x, 100 + y, -1) });
  fazer(m, 'forma-por', { itens: [{ forma: 'caixa', medidas: { largura: 60, fundo: 30, altura: 4 }, contas: { largura: 'largura', fundo: 'fundo' }, T: em(100, 100) }, furo(0, 0), furo(-25, -10), furo(25, 10)], juntar: { nome: 'Placa' } });
  fazer(m, 'forma-nomes', { nomes: nomes(100) });
  assert.deepEqual(tam(m, 0), [100, 50, 4]);
  tudoFechado(m);
  const lugares = itemDaPeca(m, m.objetos[0]).itens.filter((x) => x.papel === 'furo').map((x) => [Math.round(x.T[9]), Math.round(x.T[10])]);
  assert.deepEqual(lugares, [[0, 0], [-45, -20], [45, 20]]);
  perto(volume(m, m.objetos[0]), 100 * 50 * 4 - 3 * Math.PI * 4 * 4, 3);
});

test('C8b: a mesma caixa em P, M e G, cada uma na placa dela, com a folga igual', async () => {
  const m = caixaComTampa('dentro'), { Manifold, Mesh } = biblioteca('manifold');
  const r = fazer(m, 'forma-tamanhos', { objetos: [0, 1], tamanhos: [['P', 45], ['M', 60], ['G', 90]].map(([nome, l]) => ({ nome, nomes: nomes(l) })) });
  assert.equal(r.novos.length, 6);
  assert.deepEqual(m.placas.map((p) => [p.nome || '', p.objetos.length]), [['', 2], ['P', 2], ['M', 2], ['G', 2]]);
  tudoFechado(m);
  const sobras = [2, 4, 6].map((io) => [tam(m, io)[0], ladoDaTampa(m, io + 1)]);
  sobras.forEach((s, i) => perto(s[0], [45, 60, 90][i], 0.01));
  // a folga de verdade: a tampa virada no lugar dela não toca, e 0,16 mm para o lado toca
  const solido = ({ V, T }) => { const g = new Mesh({ numProp: 3, vertProperties: Float32Array.from(V), triVerts: Uint32Array.from(T) }); g.merge(); return new Manifold(g); };
  for (const io of [2, 4, 6]) {
    const caixa = itemDaPeca(m, m.objetos[io]).itens.map((x) => solido(gerarForma(x.forma, x.medidas))).reduce((a, b) => a.add(b)), t = itemDaPeca(m, m.objetos[io + 1]);
    assert.equal(t.contas, undefined, 'a cópia não muda mais com os nomes');
    const dentro = solido(gerarForma('tampa', { ...t.medidas, trava: false })).rotate([180, 0, 0]).translate([0, 0, 25 + t.medidas.topo]);
    assert.ok(caixa.intersect(dentro).volume() < 0.05, `${io}: encaixa`);
    assert.ok(caixa.intersect(dentro.translate([0.14, 0, 0])).volume() < 0.05, `${io}: 0,14 mm ainda é folga`);
    assert.ok(caixa.intersect(dentro.translate([0.17, 0, 0])).volume() > 0.05, `${io}: 0,17 mm já encosta`);
  }
  await idaEVolta(m);
  fazer(m, 'forma-nomes', { nomes: nomes(70) });
  [0, 2, 4, 6].forEach((io, i) => perto(tam(m, io)[0], [70, 45, 60, 90][i], 0.01));
});

test('C8c: a forma guardada volta igual em outro projeto e segue os nomes de lá', () => {
  const m = caixaComTampa('dentro'), itens = m.objetos.map((o) => ({ ...itemDaPeca(m, o), T: [...o.matriz] }));
  assert.deepEqual(nomesUsados({ itens }, nomes(60)).map((n) => n.nome), ['largura', 'fundo', 'altura']);
  assert.deepEqual(nomesUsados({ itens: [{ forma: 'caixa', contas: { fundo: 'fundo' } }] }, nomes(60)).map((n) => n.nome), ['largura', 'fundo']);
  const guardada = JSON.parse(JSON.stringify(itens)), n = nova();
  fazer(n, 'forma-por', { itens: [{ forma: 'esfera', medidas: {} }] });
  const r = fazer(n, 'forma-guardada', { nome: 'Caixinha', itens: guardada, nomes: nomes(60) });
  assert.deepEqual([r.novos.length, n.objetos.length, n.objetos.map((o) => o.nome).slice(1)], [2, 3, m.objetos.map((o) => o.nome)]);
  for (const k of [0, 1]) perto(volume(n, n.objetos[r.novos[k]]), volume(m, m.objetos[k]), 0.5);
  tudoFechado(n);
  const g = nova();
  fazer(g, 'forma-guardada', { nome: 'Caixinha', itens: guardada, nomes: nomes(100) });
  perto(tam(g, 0)[0], 100, 0.01);
  tudoFechado(g);
});
