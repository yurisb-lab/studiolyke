// Etapa 1.10c — organizar: juntar e separar peças, adicionar outro modelo ao projeto,
// placas (ordem, nome, arrumar). Pintura preservada, peças no lugar e 3MF ida e volta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { lerObj } from '../../js/base/io/obj.js';
import { lerStl } from '../../js/base/io/stl.js';
import { garantirEstrutura } from '../../js/base/projeto.js';
import { caixaDoObjeto, origemPlaca } from '../../js/base/placas.js';
import { atualizarResumo } from '../../js/base/pintura.js';
import { avisosDasPecas, translacao } from '../../js/base/pecas.js';
import { organizar, cascas } from '../../js/base/mesa/organizar.js';
import { adicionar } from '../../js/base/mesa/adicionar.js';
import { operacao } from '../../js/oficina/operacoes.js';
import { objCubos, conferenciaPintura3mf, cubo, stlBinario } from '../gerar-modelos.mjs';
import { IMPRESSORA } from '../../js/config.js';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

async function gravarEReler(malha) {
  const r = await gravar3mf(malha);
  const buf = Buffer.concat(r.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  const m = await ler3mf(buf, JSZip);
  if (m.pinturaCor) atualizarResumo(m);
  return m;
}
const cubos = () => garantirEstrutura(lerObj(new TextEncoder().encode(objCubos())));
async function conferencia() {
  const m = await ler3mf(Buffer.from(await conferenciaPintura3mf()), JSZip);
  if (m.pinturaCor) atualizarResumo(m);
  return m;
}
function pinturaDe(m, t0, n) {
  const pc = m.pinturaCor, r = [];
  for (let t = t0; t < t0 + n; t++) r.push(pc ? Array.from(pc.codigos.subarray(pc.inicio[t], pc.inicio[t + 1])).join(',') : '');
  return r;
}
const pinturaDo = (m, io) => pinturaDe(m, m.objetos[io].primeiroTriangulo, m.objetos[io].numTriangulos);
const perto = (a, b, f = 1e-3) => a.every((x, i) => Math.abs(x - b[i]) <= f);

/** Dois cubos que não se tocam, num objeto só (uma parte, duas cascas). */
function duasCascas() {
  const a = cubo(10), b = cubo(5, [20, 0, 0]);
  const pos = new Float32Array([...a.posicoes, ...b.posicoes]);
  const idx = new Uint32Array([...a.indices, ...Array.from(b.indices, (v) => v + 8)]);
  return garantirEstrutura(lerStl(stlBinario({ posicoes: pos, indices: idx }).buffer));
}

test('juntar: duas peças viram um objeto com duas partes; no 3MF, as partes ficam no lugar e com a pintura', async () => {
  const m = await conferencia();
  const n = m.objetos.length;
  const caixas = m.objetos.map((_, io) => caixaDoObjeto(m, io));
  const pint = [pinturaDo(m, 0), pinturaDo(m, 1)];
  const nomes = m.objetos.map((o) => o.nome);
  organizar.aplicar(m, { acao: 'juntar', objetos: [0, 1] });
  assert.equal(m.objetos.length, n - 1);
  const o = m.objetos[0];
  assert.equal(o.partes.length, 2);
  assert.deepEqual(o.partes.map((p) => p.nome), [nomes[0], nomes[1]]);
  assert.deepEqual(pinturaDe(m, o.partes[0].primeiroTriangulo, o.partes[0].numTriangulos), pint[0]);
  assert.deepEqual(pinturaDe(m, o.partes[1].primeiroTriangulo, o.partes[1].numTriangulos), pint[1]);
  const r = await gravarEReler(m);
  assert.equal(r.objetos.length, n - 1);
  assert.equal(r.objetos[0].partes.length, 2);
  const p1 = r.objetos[0].partes[1];
  // a parte 2 continua onde estava a peça 2
  const pts = [];
  for (let t = p1.primeiroTriangulo; t < p1.primeiroTriangulo + p1.numTriangulos; t++) for (let k = 0; k < 3; k++) pts.push(r.indices[t * 3 + k]);
  const min = [0, 1, 2].map((e) => Math.min(...pts.map((v) => r.posicoes[v * 3 + e])));
  assert.ok(perto(min, caixas[1].min), `${min} x ${caixas[1].min}`);
  assert.deepEqual(pinturaDe(r, p1.primeiroTriangulo, p1.numTriangulos), pint[1]);
});

test('separar: as partes de volta em peças (juntar e separar devolve as mesmas peças)', async () => {
  const m = await conferencia();
  const caixas = m.objetos.map((_, io) => caixaDoObjeto(m, io));
  const pint = m.objetos.map((_, io) => pinturaDo(m, io));
  organizar.aplicar(m, { acao: 'juntar', objetos: [0, 1] });
  organizar.aplicar(m, { acao: 'separar', objetos: [0] });
  assert.equal(m.objetos.length, caixas.length);
  for (let io = 0; io < 2; io++) {
    assert.ok(perto(caixaDoObjeto(m, io).min, caixas[io].min));
    assert.deepEqual(pinturaDo(m, io), pint[io]);
  }
  const r = await gravarEReler(m);
  for (let io = 0; io < 2; io++) assert.ok(perto(caixaDoObjeto(r, io).min, caixas[io].min));
});

test('separar uma peça de uma parte só: cada casca solta vira uma peça', async () => {
  const m = duasCascas();
  assert.equal(m.objetos.length, 1);
  organizar.aplicar(m, { acao: 'separar', objetos: [0] });
  assert.equal(m.objetos.length, 2);
  assert.deepEqual(m.objetos.map((o) => o.numTriangulos), [12, 12]);
  assert.deepEqual(m.placas[0].objetos, [0, 1]);
  const r = await gravarEReler(m);
  assert.equal(r.objetos.length, 2);
  assert.throws(() => organizar.aplicar(m, { acao: 'separar', objetos: [0] }), /Não há o que separar/);
});

test('cascas: uma casca dentro da caixa de outra (peça oca) fica junto', () => {
  const a = cubo(20), b = cubo(5, [5, 5, 5]);
  const pos = new Float32Array([...a.posicoes, ...b.posicoes]);
  const idx = new Uint32Array([...a.indices, ...Array.from(b.indices, (v) => v + 8)]);
  const m = garantirEstrutura(lerStl(stlBinario({ posicoes: pos, indices: idx }).buffer));
  assert.equal(cascas(m, m.objetos[0]).length, 1);
});

test('adicionar outro modelo: entra num lugar livre, as peças antigas não saem do lugar; 3MF ida e volta', async () => {
  const m = await conferencia();
  const antes = m.objetos.map((_, io) => caixaDoObjeto(m, io));
  const nAntes = m.objetos.length;
  const pint = m.objetos.map((_, io) => pinturaDo(m, io));
  const outro = cubos();
  const r = adicionar.aplicar(m, { chave: 'x', nome: 'cubos.obj' }, { anexos: { x: outro } });
  assert.equal(m.objetos.length, nAntes + 2);
  assert.deepEqual(r.info.novos, [nAntes, nAntes + 1]);
  for (let io = 0; io < nAntes; io++) {
    assert.ok(perto(caixaDoObjeto(m, io).min, antes[io].min), 'as antigas ficam');
    assert.deepEqual(pinturaDo(m, io), pint[io]);
  }
  assert.deepEqual(pinturaDo(m, nAntes), Array(m.objetos[nAntes].numTriangulos).fill(''), 'as novas sem pintura');
  assert.deepEqual(avisosDasPecas(m).filter((a) => a.tipo !== 'solta'), [], 'sem encostar e dentro da mesa');
  // os dois cubos novos mantêm a distância entre eles (vão juntos)
  const a = caixaDoObjeto(m, nAntes), b = caixaDoObjeto(m, nAntes + 1);
  assert.ok(Math.abs(b.min[0] - a.min[0] - 20) < 1e-4);
  const rr = await gravarEReler(m);
  assert.equal(rr.objetos.length, nAntes + 2);
  for (let io = 0; io < nAntes + 2; io++) assert.ok(perto(caixaDoObjeto(rr, io).min, caixaDoObjeto(m, io).min));
  assert.throws(() => adicionar.aplicar(m, { chave: 'sumiu', nome: 'x.stl' }, { anexos: {} }), /não está mais guardado/);
});

test('adicionar sem lugar: vai para uma placa nova', () => {
  const m = cubos();
  // o cubo grande vira 240 × 240 no centro: não sobra lugar para outro de 200
  operacao('transformar').aplicar(m, { acao: 'mover', objetos: [0], matriz: translacao([0, 0, 0]) });
  const c = caixaDoObjeto(m, 0);
  const cx = (c.min[0] + c.max[0]) / 2, cy = (c.min[1] + c.max[1]) / 2;
  operacao('transformar').aplicar(m, { acao: 'tamanho', objetos: [0], matriz: [24, 0, 0, 0, 24, 0, 0, 0, 1, cx - 24 * cx, cy - 24 * cy, 0] });
  operacao('pecas').aplicar(m, { acao: 'excluir', objetos: [1] });
  const outro = cubos();
  for (const o of [0]) operacao('transformar').aplicar(outro, { acao: 'tamanho', objetos: [o], matriz: [20, 0, 0, 0, 20, 0, 0, 0, 1, 0, 0, 0] });
  const r = adicionar.aplicar(m, { chave: 'k', nome: 'grande.obj' }, { anexos: { k: outro } });
  assert.equal(m.placas.length, 2);
  assert.deepEqual(m.placas[1].objetos, [1, 2]);
  assert.match(r.info.avisos[0], /placa nova/);
});

test('adicionar: a cor suave de um lado e a pintura do outro convivem', async () => {
  const m = cubos();
  const nt = m.indices.length / 3;
  m.corSuave = new Uint8Array(nt * 9).fill(100);
  const outro = await conferencia();
  const pint = pinturaDo(outro, 0);
  adicionar.aplicar(m, { chave: 'k', nome: 'conferencia.3mf' }, { anexos: { k: outro } });
  assert.equal(m.corSuave.length, (m.indices.length / 3) * 9);
  assert.deepEqual(pinturaDo(m, 2), pint);
  assert.equal(m.corSuave[0], 100);
  assert.equal(m.corSuave[nt * 9], 223);
});

test('placas: trocar a ordem, dar nome e arrumar', async () => {
  const m = cubos();
  const placas = operacao('placas');
  placas.aplicar(m, { acao: 'nova' });
  placas.aplicar(m, { acao: 'mover', objeto: 1, placa: 1 });
  // ordem: a placa 2 vira a 1 (as peças vão junto)
  const r = placas.aplicar(m, { acao: 'ordem', placa: 1, para: 0 }, { guardarVolta: true });
  assert.deepEqual(m.placas.map((p) => p.objetos), [[1], [0]]);
  const dentro = (io, ip) => {
    const c = caixaDoObjeto(m, io), o = origemPlaca(ip, m.placas.length);
    return c.min[0] >= o[0] - 1e-6 && c.max[0] <= o[0] + IMPRESSORA.mesaX + 1e-6 && c.min[1] >= o[1] - 1e-6 && c.max[1] <= o[1] + IMPRESSORA.mesaY + 1e-6;
  };
  assert.ok(dentro(1, 0) && dentro(0, 1));
  placas.desfazer(m, { acao: 'ordem', placa: 1, para: 0 }, r.volta);
  assert.deepEqual(m.placas.map((p) => p.objetos), [[0], [1]]);
  placas.aplicar(m, { acao: 'nome', placa: 1, nome: 'Peças pequenas' });
  assert.equal(m.placas[1].nome, 'Peças pequenas');
  const rr = await gravarEReler(m);
  assert.equal(rr.placas[1].nome, 'Peças pequenas');
  // arrumar: tudo na placa 1, sem encostar
  placas.aplicar(m, { acao: 'mover', objeto: 1, placa: 0 });
  operacao('pecas').aplicar(m, { acao: 'duplicar', objetos: [0, 1], copias: 4 });
  // bagunça: todas no mesmo lugar
  for (let io = 0; io < m.objetos.length; io++) {
    const c = caixaDoObjeto(m, io);
    operacao('transformar').aplicar(m, { acao: 'mover', objetos: [io], matriz: translacao([128 - c.min[0], 128 - c.min[1], 0]) });
  }
  assert.ok(avisosDasPecas(m).some((a) => a.tipo === 'encosta'));
  placas.aplicar(m, { acao: 'arrumar', placa: 0 });
  assert.deepEqual(avisosDasPecas(m, { maxEncostas: 100 }).filter((a) => a.tipo === 'encosta' || a.tipo === 'fora'), []);
});

test('.lyke leva os modelos adicionados junto (e volta com a mesma chave)', async () => {
  const { gravarPacote, lerPacote } = await import('../../js/base/pacote.js');
  const { chavesDosAnexos } = await import('../../js/base/projetos.js');
  const registro = {
    nome: 'mesa', base: { nome: 'cubos.obj' }, posicao: 1, selecoes: [],
    passos: [{ id: 'a', tipo: 'adicionar', params: { chave: 'arq-123', nome: 'outro.stl' }, rotulo: 'Adicionar outro.stl' }],
  };
  assert.deepEqual(chavesDosAnexos(registro), ['arq-123']);
  const modelo = new File([objCubos()], 'cubos.obj');
  const outro = new File([stlBinario(cubo(7))], 'outro.stl');
  const pacote = await gravarPacote(registro, modelo, { 'arq-123': outro });
  const lido = await lerPacote(Buffer.from(await pacote.arrayBuffer()), JSZip);
  assert.deepEqual(Object.keys(lido.anexos), ['arq-123']);
  assert.equal(lido.anexos['arq-123'].name, 'outro.stl');
  assert.equal(lido.anexos['arq-123'].size, outro.size);
  assert.equal(lido.projeto.passos[0].params.chave, 'arq-123');
});
