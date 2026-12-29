// Personalização (4.11a): cada arquivo é um projeto; os desenhos ficam dentro dele.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrumar, juntarProjetos, porGrupo, arrumacaoBoa, noBalcao, enderecoNoBalcao } from '../../js/personalizacao/projetos.js';
import { vistaDaFoto } from '../../js/personalizacao/foto.js';

const redondo = (n, desenho, mais = {}) => ({ id: `r${n}`, nome: 'Redondo vazado', projeto: 'red', desenho, grupo: 'Chaveiros', quando: 100 - n, ...mais });

test('um arquivo com vários desenhos é um projeto só, na ordem do arquivo, e abre no último usado', () => {
  const p = juntarProjetos([redondo(2, 'estrela', { usado: 9 }), { id: 'x', nome: 'Tag', quando: 1 }, redondo(1, 'coração', { usado: 3 }), redondo(3, 'lua')]);
  assert.equal(p.length, 2);
  const r = p.find((x) => x.id === 'red');
  assert.deepEqual([r.nome, r.grupo, r.itens.map((f) => f.desenho).join(), r.ultimo.desenho], ['Redondo vazado', 'Chaveiros', 'coração,estrela,lua', 'estrela']);
  assert.deepEqual([p.find((x) => x.id === 'x').grupo, p.find((x) => x.id === 'x').itens.length], ['', 1]);
});

test('os grupos: primeiro os da casa, depois os dele, e "Outros" no fim; em ordem alfabética dentro', () => {
  const de = (nome, grupo) => ({ id: nome, nome, grupo });
  const g = porGrupo(juntarProjetos([de('Tag', ''), de('Ímã', 'Festa'), de('Flores', 'Placas'), de('Ônibus', 'Chaveiros'), de('Coração', 'Chaveiros')]));
  assert.deepEqual(g.map((x) => `${x.nome}: ${x.projetos.map((p) => p.nome).join()}`), ['Chaveiros: Coração,Ônibus', 'Placas: Flores', 'Festa: Ímã', 'Outros: Tag']);
});

test('quem já tinha trazido os 16 cartões vê 5 projetos; o que ele mudou à mão fica', () => {
  const l = [...Array.from({ length: 12 }, (_, i) => ({ id: `lyke-redondo${i + 1}`, nome: i === 6 ? 'Redondo vazado, sem desenho' : `Redondo vazado, d${i}` })),
    ...['etiqueta', 'flores', 'ondinhas', 'coracao'].map((k) => ({ id: `lyke-${k}`, nome: k }))].map(arrumar);
  const p = juntarProjetos(l);
  assert.equal(p.length, 5);
  assert.deepEqual([p[0].itens.length, p[0].nome, p[0].itens.some((f) => f.desenho === 'sem desenho')], [12, 'Redondo vazado', true]);
  assert.deepEqual(porGrupo(p).map((g) => [g.nome, g.projetos.length]), [['Chaveiros', 3], ['Placas', 2]]);
  assert.equal(arrumar({ id: 'lyke-flores', nome: 'F', grupo: '' }).grupo, '');
  const dele = { id: 'abc', nome: 'Placa, grande' };
  assert.equal(arrumar(dele), dele);
});

test('o que vem de fora: só o que serve entra', () => {
  assert.deepEqual(arrumacaoBoa({ projeto: '../x y', desenho: 5, grupo: '  Festa   junina ' }), { grupo: 'Festa junina' });
  assert.deepEqual(arrumacaoBoa({ projeto: 'lyke-redondo', desenho: 'lua', grupo: '' }), { projeto: 'lyke-redondo', desenho: 'lua', grupo: '' });
});

test('a foto olha do lado do nome, com ele deitado, mesmo em peça desenhada em pé', () => {
  const c = { min: [0, 0, 0], max: [10, 30, 3] }, arr = (v) => v.map((x) => Math.round(x * 100) / 100 + 0);
  const v = (lado, giro) => { const r = vistaDaFoto(c, lado, giro); return [arr(r.lado), arr(r.cima)]; };
  assert.deepEqual(v('cima', 0), [[0, -0.42, 1], [0, 1, 0]]);
  assert.deepEqual(v('cima', 14), v('cima', 0), 'nome só inclinado não gira a peça');
  assert.deepEqual(v('cima', 90), [[0.42, 0, 1], [-1, 0, 0]]);
  assert.deepEqual(v('cima', -90), [[-0.42, 0, 1], [1, 0, 0]]);
  assert.deepEqual(v('frente', 0), [[0, -1, -0.42], [0, 0, 1]]);
  assert.deepEqual(v('nada'), v('cima', 0));
});

test('o que já está no Balcão: só os modelos prontos lá, e o atalho leva a um produto que existe', async () => {
  const { PLANOS } = await import('../../js/balcao/planos/lista.js');
  const { normalizarReceita } = await import('../../js/balcao/planos/comum.js');
  // o atalho abre já na peça certa: a ponteira não pode abrir no anel (pedido do Yuri em 29/12/2026)
  const quer = { 'lyke-letra-com-nome': ['jeito', 'atravessado'], 'lyke-letra-vazada': ['jeito', 'vazado'], 'lyke-ponteira-em-pe': ['jeito', 'baixo'], 'lyke-ponteira-deitada': ['jeito', 'atravessa'], 'lyke-letras-lapis': ['lapis', true], 'lyke-redondo': null, 'lyke-escolar': null };
  for (const [id, campo] of Object.entries(quer)) {
    const n = noBalcao({ id }), p = PLANOS.find((x) => x.id === n.produto);
    assert.ok(p && n.onde.startsWith(p.nome), id);
    assert.equal(!!n.modelo, !!campo, id);
    if (campo) assert.equal(normalizarReceita(p, p.acoes[n.modelo](normalizarReceita(p, {})))[campo[0]], campo[1], id);
  }
  const { MODELOS } = await import('../../js/balcao/modelos.js');
  for (const id of ['lyke-coracao', 'lyke-etiqueta', 'lyke-flores', 'lyke-ondinhas']) {
    const n = noBalcao({ id }), m = MODELOS.find((x) => x.id === n.modelo);
    assert.ok(m && n.onde.includes(m.nome), id);
    assert.equal(enderecoNoBalcao(n), `balcao.html#chaveiro:${m.id}`);
  }
  assert.equal(enderecoNoBalcao(noBalcao({ id: 'lyke-letras-lapis' })), 'balcao.html#alfabeto:lapis');
  for (const id of ['lyke-estojo', 'abc', 'constructor']) assert.equal(noBalcao({ id }), null, id);
});
