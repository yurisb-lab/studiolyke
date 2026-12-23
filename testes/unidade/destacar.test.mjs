// Bloco 2.12: destacar detalhe (olho, pupila, sobrancelha e brasão como peças de uma cor só).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from 'earcut';
import Manifold from 'manifold-3d';
import JSZip from 'jszip';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { filamentoDaParte } from '../../js/base/projeto.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { acharDetalhes } from '../../js/oficina/nucleo/detalhes.js';
import { corPrincipal } from '../../js/oficina/nucleo/selecao.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { esferaFechada, pintada, cilindro, corDaCara } from '../modelos-recorte.mjs';
import { caixa } from '../modelos-encontros.mjs';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
registrarBiblioteca('earcut', earcut);
await carregarOperacoes(['destacar-detalhe']);
const op = operacaoPronta('destacar-detalhe');

const cara = () => pintada(esferaFechada(20, 128, 96), corDaCara, 3);
const receita = (r, quais = r.detalhes, mais = {}) => ({ detalhes: quais.map((d) => ({ cor: d.cor, ponto: d.ponto, caixa: d.caixa })), folga: 0.15, ...mais });

const v3 = (m, i) => [m.posicoes[i * 3], m.posicoes[i * 3 + 1], m.posicoes[i * 3 + 2]];
const trisDe = (o) => Array.from({ length: o.numTriangulos }, (_, i) => o.primeiroTriangulo + i);
function solido(m, o) {
  const T = m.indices.slice(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3);
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.posicoes), triVerts: T });
  mesh.merge();
  return new wasm.Manifold(mesh); // (malha aberta dá erro aqui)
}
/** Cores que aparecem na pele de um objeto. */
const cores = (m, o) => new Set(trisDe(o).map((t) => corPrincipal(m.pinturaCor || null, t, filamentoDaParte(o.partes[0], o))));
/** Desfaz o giro e o lugar da placa: a peça volta para onde estava no modelo. */
function noLugar(s, G) {
  // G = [R (colunas), t]: x' = R x + t  →  x = Rᵀ (x' − t)
  const [a, b, c, d, e, f, g, h, i, x, y, z] = G;
  return s.translate([-x, -y, -z]).transform([a, d, g, 0, b, e, h, 0, c, f, i, 0, 0, 0, 0, 1]);
}

test('acha olho, pupila e sobrancelha, com quem está dentro de quem', () => {
  const r = acharDetalhes(cara());
  assert.equal(r.detalhes.length, 6);
  const olhos = r.detalhes.filter((d) => d.cor === 2), pretos = r.detalhes.filter((d) => d.cor === 3);
  assert.equal(olhos.length, 2);
  assert.equal(pretos.filter((d) => d.dentro != null).length, 2, 'as pupilas estão dentro dos olhos');
  for (const p of pretos) if (p.dentro != null) assert.equal(r.detalhes[p.dentro].cor, 2);
  assert.ok(Math.abs(olhos[0].tamanho[0] - 9.2) < 0.8 && Math.abs(olhos[0].tamanho[1] - 9.2) < 0.8, String(olhos[0].tamanho));
  assert.ok(olhos[0].linhas.length > 60);
});

test('rosto: cada detalhe vira peça de uma cor só, fechada, com a folga em volta', () => {
  const m = cara(), antes = solido(m, m.objetos[0]).volume(), r = acharDetalhes(m);
  m.placas = [{ nome: '', objetos: [0] }];
  m.objetos[0].matriz = [1, 0, 0, 0, 1, 0, 0, 0, 1, 128, 128, 0];
  for (let i = 0; i < m.posicoes.length; i += 3) { m.posicoes[i] += 128; m.posicoes[i + 1] += 128; }
  for (const d of r.detalhes) { for (const e of [0, 1]) { d.ponto[e] += 128; d.caixa[e] += 128; d.caixa[e + 3] += 128; } }
  const { info } = op.aplicar(m, receita(r));
  assert.equal(info.feitos, 6, JSON.stringify(info.ficaram));
  assert.equal(m.objetos.length, 7);
  assert.equal(m.placas[0].objetos.length, 7);
  const corpo = solido(m, m.objetos[0]);
  // a pele do corpo ficou sem as cores destacadas
  assert.deepEqual([...cores(m, m.objetos[0])], [1]);
  let soma = 0;
  for (const o of m.objetos.slice(1)) {
    const s = solido(m, o), c = s.boundingBox();
    assert.equal(cores(m, o).size, 1, o.nome);
    assert.equal(s.decompose().length, 1);
    assert.ok(Math.abs(c.min[2]) < 1e-3, 'deitada na mesa');
    assert.ok(s.slice(0.05).area() > 0.4 * s.slice(1.5).area(), 'o fundo é reto');
    soma += s.volume();
  }
  assert.ok(corpo.volume() + soma < antes, 'tirou a folga e a cola');
  assert.ok(corpo.volume() + soma > antes - 260, `${antes - corpo.volume() - soma} mm³`);
});

test('as peças encaixam: nada se atravessa e a folga é a pedida', () => {
  const m = cara(), r = acharDetalhes(m), olho = r.detalhes.find((d) => d.cor === 2), pupila = r.detalhes.find((d) => d.dentro === olho.id);
  const { info } = op.aplicar(m, receita(r, [olho, pupila]));
  assert.equal(info.feitos, 2);
  const corpo = solido(m, m.objetos[0]);
  const O = noLugar(solido(m, m.objetos[1]), info.pecas[0].giro), Pu = noLugar(solido(m, m.objetos[2]), info.pecas[1].giro);
  assert.ok(corpo.intersect(O).volume() < 0.05, 'olho × rosto');
  assert.ok(O.intersect(Pu).volume() < 0.05, 'pupila × olho');
  // o brilho: o olho branco aparece por dentro da pupila
  assert.equal(Pu.genus(), 1);
  // folga medida na parede: crescer a pupila menos que a folga não encosta; mais, encosta
  const G = info.pecas[1].giro, lado = [G[0], G[3], G[6]]; // (um lado da peça deitada: anda de través, sem afundar)
  const anda = (s, x) => s.translate(lado.map((v) => v * x));
  for (const x of [0.12, -0.12]) assert.ok(anda(Pu, x).intersect(O).volume() < 0.3, `cabe a ${x}`);
  assert.ok(anda(Pu, 0.3).intersect(O).volume() > 0.5);
  // o pedaço de rosto embaixo do olho tem parede
  assert.ok(corpo.decompose().length === 1);
});

test('só a pupila: o olho continua pintado e o brilho sobe por dentro dela', () => {
  const m = cara(), r = acharDetalhes(m), pupila = r.detalhes.find((d) => d.dentro != null);
  const { info } = op.aplicar(m, receita(r, [pupila]));
  assert.equal(info.feitos, 1);
  assert.deepEqual([...cores(m, m.objetos[0])].sort(), [1, 2, 3]);
  assert.equal(solido(m, m.objetos[1]).genus(), 1);
});

test('brasão: escudo com estrela da cor da camisa e cores que se encostam', () => {
  // disco de 60 mm: escudo metade 2, metade 3, com uma bola da cor da placa no meio
  const g = cilindro(30, 8, 180, 8);
  const m = pintada(g, (x, y, z) => {
    if (z < 7.9 || Math.abs(x) > 10 || Math.abs(y) > 12) return 0;
    if (Math.hypot(x - 5, y) < 2.5) return 0;
    return x < 0 ? 2 : 3;
  }, 6);
  const r = acharDetalhes(m);
  assert.equal(r.detalhes.length, 2);
  const { info } = op.aplicar(m, receita(r));
  assert.equal(info.feitos, 2, JSON.stringify(info.ficaram));
  const [A, B] = [1, 2].map((i) => noLugar(solido(m, m.objetos[i]), info.pecas[i - 1].giro));
  assert.ok(A.intersect(B).volume() < 0.05);
  const vao = A.minGap(B, 1);
  assert.ok(vao > 0.13 && vao < 0.17, `folga entre as duas metades: ${vao}`);
  assert.deepEqual([...cores(m, m.objetos[0])], [1]);
});

test('parede fina: entra menos, e fina demais fica só pintado', () => {
  const placa = (h) => {
    const m = pintada(caixa([0, 0, 0], [30, 30, h]), (x, y, z) => (z > h - 0.01 && Math.hypot(x - 15, y - 15) < 6 ? 2 : 0), 7);
    return m;
  };
  const m = placa(3), r = op.aplicar(m, receita(acharDetalhes(m)));
  assert.equal(r.info.feitos, 1);
  assert.match(r.info.avisos.join(' '), /parede é fina/);
  const f = placa(2);
  assert.throws(() => op.aplicar(f, receita(acharDetalhes(f))), /1,2 mm de parede/);
});

test('o que dá a volta não é detalhe', () => {
  const m = pintada(cilindro(10, 40, 96, 40), (x, y, z) => (z > 10 && z < 16 ? 2 : 0));
  const r = acharDetalhes(m);
  assert.equal(r.detalhes.length, 0);
  assert.equal(r.volta, 1);
});

test('salva e abre: as peças continuam com o filamento delas', async () => {
  const m = cara(), r = acharDetalhes(m);
  op.aplicar(m, receita(r));
  const g = await gravar3mf(m);
  const n = await ler3mf(Buffer.concat(g.pedacos.map((x) => Buffer.from(x.buffer, x.byteOffset, x.length))), JSZip);
  assert.equal(n.objetos.length, 7);
  assert.deepEqual(n.objetos.map((o) => filamentoDaParte(o.partes[0], o)), m.objetos.map((o) => filamentoDaParte(o.partes[0], o)));
});

test('pintura de outra cor dentro do detalhe sai com aviso; marcar o olho marca a pupila', async () => {
  const { marcar, sugeridos, emOrdem } = await import('../../js/oficina/nucleo/detalhes-marcas.js');
  const m = cara(), r = acharDetalhes(m), olho = r.detalhes.find((d) => d.cor === 2), pupila = r.detalhes.find((d) => d.dentro === olho.id);
  assert.equal(sugeridos(r).size, 6);
  assert.deepEqual(emOrdem(r).map((x) => x.nivel).sort(), [0, 0, 0, 0, 1, 1]);
  const s = new Set();
  marcar(r, s, olho.id, true);
  assert.deepEqual([...s].sort(), [olho.id, pupila.id].sort());
  marcar(r, s, pupila.id, false);
  assert.equal(s.size, 0, 'sem a pupila, o olho teria duas cores');
  marcar(r, s, pupila.id, true);
  assert.deepEqual([...s], [pupila.id]);
  const { info } = op.aplicar(m, receita(r, [olho]));
  assert.equal(cores(m, m.objetos[1]).size, 1);
  assert.match(info.avisos.join(' '), /cada peça tem uma cor só/);
});
