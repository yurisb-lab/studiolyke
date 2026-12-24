// Modelos da casa no Balcão (C8d): a forma guardada vira produto só com os campos abertos, e a
// peça sai igual à da Oficina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { volume, idaEVolta } from '../cortar-boneco-comum.mjs';
import { arestasRuins } from '../ajuda/planos.mjs';
import { garantirEstrutura, numerarPecas } from '../../js/base/projeto.js';
import { caixaDoObjeto } from '../../js/base/placas.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { translacao } from '../../js/base/pecas.js';
import { mesaVazia } from '../../js/base/mesa-vazia.js';
import { itemDaPeca } from '../../js/base/formas3d/objeto.js';
import { montarItens } from '../../js/base/formas3d/montar.js';
import { letrasDaForma } from '../../js/base/letras-da-forma.js';
import { carregarOperacoes, operacaoPronta, numerarDepoisDe } from '../../js/oficina/operacoes.js';
import { normalizarReceita, camposDe } from '../../js/balcao/planos/comum.js';
import { montarMesa } from '../../js/balcao/lote.js';
import { produtoDaCasa } from '../../js/balcao/planos/casa.js';

const fetchDeAntes = globalThis.fetch;
globalThis.fetch = async (u) => {
  const arquivo = /assets\/fontes\/[^?#]+/.exec(String(u));
  if (!arquivo) return fetchDeAntes(u);
  const b = readFileSync(new URL(`../../${decodeURIComponent(arquivo[0])}`, import.meta.url));
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};
await carregarOperacoes(['forma-por', 'forma-juntar']);
const nova = () => numerarPecas(garantirEstrutura(mesaVazia()));
const fazer = (m, tipo, params) => { const r = operacaoPronta(tipo).aplicar(m, params, {}); numerarDepoisDe(tipo, m); return r.info || r; };
const em = (x, y, z = 0) => translacao([x, y, z]);
const perto = (a, b, tol, texto = '') => assert.ok(Math.abs(a - b) <= tol, `${texto} ${a} (esperado ${b})`);
const itens = (m) => m.objetos.map((o) => ({ ...itemDaPeca(m, o), T: [...o.matriz] }));
const gerar = (p, muda = {}) => p.gerar(normalizarReceita(p, muda));
const NOMES = [{ nome: 'largura', valor: 80 }, { nome: 'fundo', valor: 'largura / 2' }];
const conferir = (malha, nome) => { for (const o of malha.objetos) for (const p of o.partes) assert.equal(arestasRuins(malha, p), 0, `${nome}: ${p.nome} fechada`); };

/** Uma plaquinha com o nome em outra cor, um furo e uma peça solta do lado. */
async function plaquinha() {
  const m = nova(), l = await letrasDaForma({ texto: 'Ana', fonte: 'titanone', letra: 14 });
  const escrito = { texto: 'Ana', fonte: 'titanone', letra: 14, letraBase: 14, espaco: 0, arco: 0, altura: 3, contornos: l.contornos };
  fazer(m, 'forma-por', { juntar: { nome: 'Plaquinha' }, itens: [
    { forma: 'placa', medidas: { largura: 80, fundo: 40, altura: 3, canto: 4 }, contas: { largura: 'largura', fundo: 'fundo' }, filamento: 1, T: em(100, 100) },
    { forma: 'texto', medidas: escrito, filamento: 2, T: em(100, 100, 1.5) },
    { forma: 'cilindro', medidas: { diametro: 5, altura: 10 }, papel: 'furo', T: em(66, 100, -2) }] });
  fazer(m, 'forma-por', { itens: [{ forma: 'caixa', medidas: { largura: 10, fundo: 10, altura: 10 }, filamento: 1, nome: 'Pé', T: em(180, 100) }] });
  return m;
}

test('a peça montada fora da mesa é igual à da Oficina, cor por cor', async () => {
  const m = await plaquinha(), feitas = montarItens(itens(m));
  assert.equal(feitas.length, 2);
  m.objetos.forEach((o, io) => {
    assert.deepEqual(feitas[io].partes.map((p) => p.filamento).sort(), o.partes.map((p) => p.extrusora).sort());
    for (const p of feitas[io].partes) {
      const igual = { posicoes: p.V, indices: p.T }, v = volume(igual, { primeiroTriangulo: 0, numTriangulos: p.T.length / 3 });
      perto(v, volume(m, o.partes.find((x) => x.extrusora === p.filamento)), 0.5, `cor ${p.filamento}`);
    }
  });
});

test('só os campos abertos aparecem, e mudam a peça', async () => {
  const m = await plaquinha(), dados = { itens: itens(m), nomes: NOMES }, f = { id: 'x1', nome: 'Plaquinha' };
  const tudo = produtoDaCasa({ ...f, balcao: { nomes: ['largura'], textos: true, cores: true } }, dados);
  assert.deepEqual(camposDe(tudo).map((c) => [c.k, c.rotulo]), [['texto', 'Texto'], ['m_largura', 'largura'], ['cor1', 'Placa'], ['cor2', 'Texto']]);
  assert.deepEqual(camposDe(produtoDaCasa({ ...f, balcao: { nomes: [], textos: false, cores: true } }, dados)).map((c) => c.k), ['cor1', 'cor2']);
  const a = await gerar(tudo);
  perto(a.medidas.largura, 80, 0.01);
  conferir(a.malha, 'como guardou');
  const b = await gerar(tudo, { m_largura: 100, texto: 'Bia', cor1: 3, cor2: 4 });
  conferir(b.malha, 'mudada');
  const c = caixaDoObjeto(b.malha, 0);
  perto(c.max[0] - c.min[0], 100, 0.01, 'largura');
  perto(c.max[1] - c.min[1], 50, 0.01, 'a conta acompanha');
  assert.deepEqual(b.malha.objetos.flatMap((o) => o.partes.map((p) => p.extrusora)).sort(), [3, 3, 4]);
  assert.deepEqual(b.avisos, []);
  // as peças ficam na mesa, uma ao lado da outra
  assert.equal(b.malha.objetos.length, 2);
  perto(caixaDaMalha(b.malha).min[2], 0, 1e-6);
  assert.ok(caixaDoObjeto(b.malha, 1).max[1] < c.min[1] - 1);
  await idaEVolta(b.malha);
});

test('texto comprido diminui para caber, " / " pula de linha e texto vazio avisa', async () => {
  const m = await plaquinha(), p = produtoDaCasa({ id: 'x', nome: 'P', balcao: { nomes: [], textos: true, cores: false } }, { itens: itens(m), nomes: NOMES });
  const r = await gerar(p, { texto: 'Maria Clara Fernandes' });
  assert.match(r.avisos.join(), /comprido/);
  const letras = r.malha.objetos[0].partes.find((x) => x.extrusora === 2), I = r.malha.indices;
  let x0 = Infinity, x1 = -Infinity;
  for (let t = letras.primeiroTriangulo * 3; t < (letras.primeiroTriangulo + letras.numTriangulos) * 3; t++) { const x = r.malha.posicoes[I[t] * 3]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  perto(x1 - x0, 76, 0.5, 'cabe com 2 mm de cada lado');
  assert.deepEqual((await gerar(p, { texto: 'Lu / 2026' })).avisos, []);
  await assert.rejects(async () => gerar(p, { texto: '  ' }), /Escreva o texto/);
});

test('uma lista de nomes vai para as placas', async () => {
  const m = await plaquinha(), p = produtoDaCasa({ id: 'x', nome: 'P', balcao: { nomes: ['largura'], textos: true, cores: true } }, { itens: itens(m), nomes: NOMES });
  assert.deepEqual(p.lote.campos, ['texto']);
  const feitas = [];
  for (const texto of ['Ana', 'João', 'Bia']) feitas.push(await gerar(p, { texto }));
  const mesa = montarMesa(feitas);
  assert.equal(mesa.malha.objetos.length, 6);

  conferir(mesa.malha, 'lote');
});
