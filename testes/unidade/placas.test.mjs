// Etapa 1.8b — placas: a grade do Bambu, criar, remover e mudar peça de placa,
// desfazer exato e 3MF ida e volta com cada peça na placa certa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { lerObj } from '../../js/base/io/obj.js';
import { lerStl } from '../../js/base/io/stl.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { colunas, origemPlaca, caixaDoObjeto, acharLugar, noEspacoDaPlaca } from '../../js/base/placas.js';
import { operacao, aplicarReceitas } from '../../js/oficina/operacoes.js';
import { objCubos, stlBinario, esfera } from '../gerar-modelos.mjs';
import { IMPRESSORA } from '../../js/config.js';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODELOS = join(RAIZ, 'testes', 'modelos');
const op = operacao('placas');

async function gravarEReler(malha) {
  const r = await gravar3mf(malha);
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  return ler3mf(buf, JSZip);
}

const cubos = () => garantirEstrutura(lerObj(new TextEncoder().encode(objCubos())));

/** A peça está inteira dentro da mesa da placa ip (com n placas)? */
function dentroDaPlaca(malha, io, ip, n = malha.placas.length) {
  const c = caixaDoObjeto(malha, io), o = origemPlaca(ip, n);
  const f = 1e-6;
  return c.min[0] >= o[0] - f && c.max[0] <= o[0] + IMPRESSORA.mesaX + f && c.min[1] >= o[1] - f && c.max[1] <= o[1] + IMPRESSORA.mesaY + f;
}

const sobrepoe = (a, b) => a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[1] < b.max[1] && a.max[1] > b.min[1];

test('grade de placas igual à do Bambu (colunas e passo de 307,2 mm)', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 9, 10].map(colunas), [1, 2, 2, 2, 3, 3, 3, 3, 4]);
  assert.deepEqual(origemPlaca(1, 2), [307.2, 0, 0]);
  assert.deepEqual(origemPlaca(2, 3), [0, -307.2, 0]);
  assert.deepEqual(origemPlaca(3, 9), [0, -307.2, 0]);
  assert.deepEqual(origemPlaca(8, 9).map((v) => +v.toFixed(6)), [614.4, -614.4, 0]);
});

for (const nome of ['arco_rendilhado_A.3mf', 'boneco_smile_conectores.3mf']) {
  test(`${nome}: cada peça está dentro da placa dela na grade`, async () => {
    const m = await ler3mf(readFileSync(join(MODELOS, nome)), JSZip);
    assert.ok(noEspacoDaPlaca(m));
    assert.ok(m.placas.length > 1);
    m.placas.forEach((pl, ip) => {
      for (const io of pl.objetos) assert.ok(dentroDaPlaca(m, io, ip), `${m.objetos[io].nome} na placa ${ip + 1}`);
    });
  });
}

test('acharLugar: centro livre, ao lado quando ocupado, null quando não cabe', () => {
  const o = [0, 0, 0];
  assert.deepEqual(acharLugar(o, 20, 20, []), [128, 128]);
  const ocupada = { min: [108, 108, 0], max: [148, 148, 10] };
  const l = acharLugar(o, 20, 20, [ocupada]);
  const caixa = { min: [l[0] - 10, l[1] - 10], max: [l[0] + 10, l[1] + 10] };
  assert.ok(!sobrepoe(caixa, { min: [105, 105], max: [151, 151] }), 'não encosta (3 mm de folga)');
  assert.ok(Math.hypot(l[0] - 128, l[1] - 128) < 40, 'perto do centro');
  assert.equal(acharLugar(o, 300, 20, []), null);
});

test('STL: nova placa leva a peça para o espaço da placa sem mudar o 3MF exportado', async () => {
  const stl = garantirEstrutura(lerStl(stlBinario(esfera(15, 8, 16, [40, -30, 7]))));
  const antes = await gravarEReler(stl);
  const r = op.aplicar(stl, { acao: 'nova' });
  assert.ok(noEspacoDaPlaca(stl));
  assert.equal(stl.placas.length, 2);
  assert.ok(dentroDaPlaca(stl, 0, 0));
  assert.equal(r.movimentos.length, 1);
  const depois = await gravarEReler(stl);
  let pior = 0;
  for (let i = 0; i < antes.posicoes.length; i++) pior = Math.max(pior, Math.abs(antes.posicoes[i] - depois.posicoes[i]));
  assert.ok(pior < 1e-4, `mesma posição na placa 1 (${pior} mm; o STL guarda em precisão simples)`);
  assert.equal(depois.placas.length, 2);
  assert.deepEqual(depois.placas[1].objetos, []);
});

test('mudar peça de placa, exportar e reabrir: placa e posição certas', async () => {
  const m = cubos();
  op.aplicar(m, { acao: 'mover', objeto: 1, placa: 1, nome: 'Cubo pequeno' });
  assert.equal(m.placas.length, 2, '"placa nova" cria a placa');
  assert.deepEqual(m.placas.map((p) => p.objetos), [[0], [1]]);
  assert.ok(dentroDaPlaca(m, 0, 0) && dentroDaPlaca(m, 1, 1));
  const c = caixaDoObjeto(m, 1);
  assert.ok(Math.abs((c.min[0] + c.max[0]) / 2 - (307.2 + 128)) < 1e-4 && Math.abs(c.min[2]) < 1e-4, 'no centro da placa 2, na mesa');
  const r = await gravarEReler(m);
  assert.deepEqual(r.placas.map((p) => p.objetos.map((i) => r.objetos[i].nome)), [['Cubo grande'], ['Cubo pequeno']]);
  assert.ok(dentroDaPlaca(r, 0, 0) && dentroDaPlaca(r, 1, 1));
  const c2 = caixaDoObjeto(r, 1);
  for (let e = 0; e < 3; e++) assert.ok(Math.abs(c2.min[e] - c.min[e]) < 1e-4, 'mesma posição depois de reabrir');
});

test('desfazer volta (posições, posição no 3MF e placas)', () => {
  const m = cubos();
  const pos0 = Float64Array.from(m.posicoes);
  const placas0 = JSON.stringify(m.placas);
  const matrizes0 = JSON.stringify(m.objetos.map((o) => o.matriz));
  const r = op.aplicar(m, { acao: 'mover', objeto: 1, placa: 1, nome: 'Cubo pequeno' });
  const d = op.desfazer(m, {}, r.volta);
  assert.ok(m.posicoes.every((v, i) => Math.abs(v - pos0[i]) < 1e-4), 'mesmas posições (o OBJ guarda em precisão simples)');
  assert.equal(JSON.stringify(m.placas), placas0);
  assert.equal(JSON.stringify(m.objetos.map((o) => o.matriz)), matrizes0);
  assert.equal(d.movimentos.length, r.movimentos.length);
  assert.deepEqual(d.movimentos[0].d, r.movimentos[0].d.map((x) => -x));
});

test('com 5 placas o Bambu usa 3 colunas: as peças andam junto com a placa delas', async () => {
  const m = cubos();
  op.aplicar(m, { acao: 'mover', objeto: 1, placa: 1, nome: 'Cubo pequeno' }); // 2 placas
  op.aplicar(m, { acao: 'nova' }); // 3
  op.aplicar(m, { acao: 'mover', objeto: 1, placa: 2, nome: 'Cubo pequeno' }); // placa 3 = linha 2, coluna 1
  assert.ok(dentroDaPlaca(m, 1, 2, 3));
  op.aplicar(m, { acao: 'nova' }); // 4: ainda 2 colunas
  assert.ok(dentroDaPlaca(m, 1, 2, 4));
  op.aplicar(m, { acao: 'nova' }); // 5: 3 colunas, a placa 3 vai para a primeira linha
  assert.equal(colunas(5), 3);
  assert.ok(dentroDaPlaca(m, 1, 2, 5), 'a peça foi junto para o novo lugar da placa 3');
  const r = await gravarEReler(m);
  assert.equal(r.placas.length, 5);
  assert.ok(r.placas[2].objetos.length === 1 && dentroDaPlaca(r, r.placas[2].objetos[0], 2, 5));
});

test('remover placa: as peças vão para a placa 1 sem encostar nas outras', () => {
  const m = cubos();
  op.aplicar(m, { acao: 'mover', objeto: 1, placa: 1, nome: 'Cubo pequeno' });
  op.aplicar(m, { acao: 'nova' });
  op.aplicar(m, { acao: 'remover', placa: 1 });
  assert.equal(m.placas.length, 2);
  assert.deepEqual(m.placas.map((p) => p.id), [1, 2]);
  assert.deepEqual(m.placas[0].objetos, [0, 1]);
  assert.ok(dentroDaPlaca(m, 0, 0) && dentroDaPlaca(m, 1, 0));
  assert.ok(!sobrepoe(caixaDoObjeto(m, 0), caixaDoObjeto(m, 1)), 'não ficaram uma em cima da outra');
  assert.throws(() => op.aplicar(m, { acao: 'remover', placa: 0 }), /placa 1 não pode/);
});

test('smile: levar o tênis para a placa 1 acha lugar livre', async () => {
  const m = await ler3mf(readFileSync(join(MODELOS, 'boneco_smile_conectores.3mf')), JSZip);
  const io = m.objetos.findIndex((o) => o.nome === 'Tênis esquerdo');
  op.aplicar(m, { acao: 'mover', objeto: io, placa: 0, nome: 'Tênis esquerdo' });
  assert.ok(m.placas[0].objetos.includes(io) && !m.placas[1].objetos.includes(io));
  assert.ok(dentroDaPlaca(m, io, 0));
  const t = caixaDoObjeto(m, io);
  for (const outro of m.placas[0].objetos) {
    if (outro !== io) assert.ok(!sobrepoe(t, caixaDoObjeto(m, outro)), `não encosta em ${m.objetos[outro].nome}`);
  }
});

test('receitas reaplicadas dão o mesmo resultado (refazer / reabrir projeto)', () => {
  const a = cubos(), b = cubos();
  const receitas = [
    { tipo: 'placas', params: { acao: 'mover', objeto: 1, placa: 1, nome: 'Cubo pequeno' } },
    { tipo: 'placas', params: { acao: 'nova' } },
    { tipo: 'placas', params: { acao: 'mover', objeto: 0, placa: 2, nome: 'Cubo grande' } },
  ];
  for (const r of receitas) op.aplicar(a, r.params);
  const { falhas } = aplicarReceitas(b, receitas);
  assert.equal(falhas.length, 0);
  assert.ok(a.posicoes.every((v, i) => v === b.posicoes[i]));
  assert.equal(JSON.stringify(a.placas), JSON.stringify(b.placas));
});

test('rótulos do histórico', () => {
  assert.equal(op.rotulo({ acao: 'nova' }), 'Nova placa');
  assert.equal(op.rotulo({ acao: 'remover', placa: 2 }), 'Placa 3 removida (peças na placa 1)');
  assert.equal(op.rotulo({ acao: 'mover', placa: 1, nome: 'Olho' }), 'Olho → placa 2');
});

test('arrumar cada placa: nenhuma peça troca de placa, nada se encosta e o desfazer volta', async () => {
  const m = await ler3mf(readFileSync(join(MODELOS, 'boneco_smile_conectores.3mf')), JSZip);
  const antes = m.placas.map((p) => p.objetos.join()), pos = m.posicoes.slice(), p = { acao: 'arrumar', placa: null, cada: true };
  assert.ok(antes.filter(Boolean).length > 1);
  assert.equal(op.rotulo(p), 'Arrumar cada placa');
  const { volta } = op.aplicar(m, p);
  assert.deepEqual(m.placas.map((x) => x.objetos.join()), antes);
  m.placas.forEach((pl, ip) => pl.objetos.forEach((io, k) => {
    assert.ok(dentroDaPlaca(m, io, ip));
    for (const outra of pl.objetos.slice(k + 1)) assert.ok(!sobrepoe(caixaDoObjeto(m, io), caixaDoObjeto(m, outra)));
  }));
  op.desfazer(m, p, volta);
  assert.ok(m.posicoes.every((x, i) => Math.abs(x - pos[i]) < 1e-3));
});
