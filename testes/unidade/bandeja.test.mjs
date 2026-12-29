// Balcão 4.12c: a bandeja do pedido (peças de produtos diferentes num 3MF só).
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { fontes, gerar } from '../ajuda/planos.mjs';
import { gerarChaveiro } from '../../js/balcao/chaveiro.js';
import { TAG } from '../../js/balcao/planos/tag.js';
import { LETRA_EM_PE } from '../../js/balcao/planos/letra-em-pe.js';
import { gerarPingente } from '../../js/balcao/enfeites.js';
import { SLOTS } from '../../js/balcao/padroes.js';
import { recolorir } from '../../js/balcao/recolorir.js';
import * as B from '../../js/balcao/bandeja.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { montarMesa } from '../../js/base/lote.js';
import { folha } from '../../js/base/io/pintura-bambu.js';
import { camadasDaPeca, ajustesDaPurga } from '../../js/base/purga.js';

const chaveiro = (muda = {}) => { const r = { texto: 'Ana', fonte: 'lilitaone', base: 3, ...muda }; return { receita: r, malha: gerarChaveiro(r, fontes).malha }; };
/** pedido: [[{ tipo, malha, receita?, qtd?, ajustes? }]] → { pedido, prontos }. */
function pedidoDe(...bandejas) {
  const p = { nome: 'Ana', bandejas: [] }, prontos = new Map();
  bandejas.forEach((l, i) => p.bandejas.push({ id: `b${i}`, nome: `Bandeja ${i + 1}`, itens: l.map((x, k) => {
    const id = `${i}-${k}`;
    prontos.set(id, { rotulo: x.nome || `peça ${id}`, pecas: [{ malha: x.malha, ajustes: x.ajustes, nivelavel: B.nivelavel(x.receita, x.malha) }] });
    return { id, tipo: 'x', receita: x.receita || {}, qtd: x.qtd || 1 };
  }) }));
  return { pedido: p, prontos };
}
const pintada = (malha, cores) => ({ ...malha, filamentos: SLOTS.map((s, i) => ({ cor: cores[i] || s.cor })) });

test('produtos diferentes na mesma bandeja, cada bandeja na sua placa, com o nome dela', async () => {
  const { pedido, prontos } = pedidoDe([{ ...chaveiro(), qtd: 3 }, { malha: gerar(TAG).malha }], [{ malha: gerarPingente({ forma: 'flor', filCorpo: 4, filMiolo: 4 }).malha, qtd: 2 }]);
  const m = B.montarPedido(pedido, prontos);
  assert.equal(m.placas, 2);
  assert.deepEqual(m.doGrupo, [0, 1]);
  assert.deepEqual(m.porBandeja.map((b) => [b.pecas, b.placas, b.cores.map((c) => c.n).join()]), [[4, 1, '1,4'], [2, 1, '4']]);
  const lido = await ler3mf((await new Blob((await gravar3mf(m.malha)).pedacos).arrayBuffer()), JSZip);
  assert.equal(lido.objetos.length, 6);
  assert.deepEqual(lido.placas.map((p) => [p.nome, p.objetos.length]), [['Bandeja 1', 4], ['Bandeja 2', 2]]);
});

test('o que não cabe segue na placa seguinte da mesma bandeja, e a vazia não vira placa', () => {
  const { pedido, prontos } = pedidoDe([{ ...chaveiro(), qtd: 99 }], [], [{ ...chaveiro() }]);
  const m = B.montarPedido(pedido, prontos);
  assert.ok(m.porBandeja[0].placas > 1);
  assert.equal(m.porBandeja[1].placas, 0);
  assert.equal(m.doGrupo.length, m.placas);
  assert.equal(m.doGrupo[m.placas - 1], 2);
  assert.equal(B.montarPedido(B.pedidoVazio(), new Map()), null);
});

test('cor igual vira o mesmo filamento; cor nova entra no lugar vazio do AMS', () => {
  const a = chaveiro().malha, b = pintada(chaveiro().malha, { 0: '#D91E18' }); // base vermelha, letras brancas
  const { slots, pecas } = B.unirCores([{ malha: a }, { malha: b }]);
  assert.equal(slots.length, 4);
  assert.deepEqual([slots[0].cor, slots[1].cor, slots[3].cor], ['#1A1A1A', '#D91E18', '#FFFFFF']);
  assert.deepEqual(pecas[1].malha.objetos[0].partes.map((p) => p.extrusora), [2, 4]);
  assert.equal(pecas[0].malha, a, 'quem já está certo não é copiado');
});

test('mais de quatro cores: aviso vermelho, e o botão separa em bandejas de até quatro', () => {
  const cores = [['#D91E18', '#00AA44'], ['#FF9900', '#7700AA'], ['#0077CC', '#EE88BB'], []];
  const itens = cores.map((c) => ({ malha: pintada(chaveiro().malha, { 0: c[0], 3: c[1] }) }));
  const { pedido, prontos } = pedidoDe(itens), m = B.montarPedido(pedido, prontos), c = m.analise.cartoes[0];
  assert.equal(m.slots.length, 8);
  assert.equal(c.id, 'cores');
  assert.match(c.titulo, /Bandeja 1 usa 8 cores, e o AMS tem 4 lugares/);
  assert.equal(c.botoes[0].acao, 'separar-cores');
  const novo = B.separarEmQuatro(pedido, prontos), n = B.montarPedido(novo, prontos);
  assert.equal(novo.bandejas.length, 2);
  assert.ok(n.porBandeja.every((b) => b.cores.length <= 4));
  assert.ok(!n.analise.cartoes.some((x) => x.id === 'cores'));
  assert.equal(B.itensDoPedido(novo).length, 4);
  assert.deepEqual(B.gruposDeCores([['a', 'b'], ['c', 'd'], ['e'], ['a', 'c']]), [[0, 1, 3], [2]]);
});

test('separar por combinação gasta menos, e igualar as bases junta tudo', () => {
  const itens = [chaveiro(), chaveiro({ base: 4 }), chaveiro({ texto: 'Bia' }), chaveiro({ base: 5 }), chaveiro({ base: 3, texto: 'Caio' })];
  const { pedido, prontos } = pedidoDe(itens), antes = B.montarPedido(pedido, prontos).analise;
  const novo = B.separarPorCor(pedido, prontos);
  assert.equal(novo.bandejas.length, 3);
  assert.deepEqual(novo.bandejas.map((b) => b.nome), ['Preto e branco', 'Preto e branco 2', 'Preto e branco 3']);
  assert.ok(B.montarPedido(novo, prontos).analise.custo.trocas <= antes.custo.trocas);
  assert.ok(antes.cartoes.some((c) => c.id === 'alturas' && c.botoes[0].acao === 'igualar'));
  assert.deepEqual(B.itensDoPedido(B.igualarBases(pedido, prontos)).map((x) => x.receita.base), [3, 3, 3, 3, 3]);
});

test('o ajuste de impressão vai só na peça que precisa', async () => {
  const { pedido, prontos } = pedidoDe([{ malha: gerar(LETRA_EM_PE).pecas[0].malha, ajustes: LETRA_EM_PE.ajustes }, chaveiro()]);
  const m = B.montarPedido(pedido, prontos).malha;
  assert.ok(m.objetos[0].config.some(([k, v]) => k === 'sparse_infill_density' && v === '12%'));
  assert.deepEqual(m.objetos[1].config, []);
  const lido = await ler3mf((await new Blob((await gravar3mf(m)).pedacos).arrayBuffer()), JSZip);
  assert.ok(lido.objetos[0].config.some(([k, v]) => k === 'wall_loops' && v === '2'));
});

test('mover, tirar, mudar a quantidade e apagar a bandeja', () => {
  let { pedido } = pedidoDe([chaveiro(), chaveiro()], []);
  pedido = B.moverItem(pedido, '0-0', 'b1');
  assert.deepEqual(pedido.bandejas.map((b) => b.itens.length), [1, 1]);
  assert.equal(B.moverItem(pedido, '0-0', 'nada'), pedido);
  pedido = B.mudarItem(pedido, '0-1', { qtd: 5 });
  assert.equal(B.acharItem(pedido, '0-1').qtd, 5);
  assert.equal(B.nomeLivre(pedido), 'Bandeja 3');
  pedido = B.tirarBandeja(pedido, 'b0');
  assert.deepEqual(pedido.bandejas.map((b) => [b.id, b.itens.length]), [['b1', 2]]);
  assert.equal(B.tirarBandeja(pedido, 'b1'), pedido, 'a última fica');
  assert.equal(B.itensDoPedido(B.tirarItem(pedido, '0-0')).length, 1);
});

test('pedido guardado estragado abre limpo', () => {
  const p = B.limparPedido({ bandejas: [{ itens: [{ tipo: 'chaveiro', receita: {}, qtd: 1e9 }, { tipo: 3 }, null] }] });
  assert.equal(p.bandejas[0].nome, 'Bandeja 1');
  assert.deepEqual(p.bandejas[0].itens.map((x) => x.qtd), [B.MAX_QTD]);
  assert.equal(B.limparPedido(null).bandejas.length, 1);
});

test('quantas cabem: enche a placa sem abrir outra', () => {
  const a = { malha: chaveiro().malha }, nova = gerarPingente({ forma: 'coracao', tamanho: 24 }).malha, n = B.quantasCabem([a, a, a], nova);
  assert.ok(n > 30, String(n));
  const placas = (k) => montarMesa([a, a, a, ...Array.from({ length: k }, () => ({ malha: nova }))]).placas;
  assert.deepEqual([placas(n), placas(n + 1)], [1, 2]);
});

test('arquivo do Yuri: cada objeto vira uma peça, com a pintura e as cores', () => {
  const mesa = montarMesa([chaveiro(), chaveiro({ texto: 'Bia' })]).malha, n = mesa.indices.length / 3;
  mesa.filamentos = [{ cor: '#000000' }, { cor: '#112233' }, { cor: '#445566' }, { cor: '#FF0000' }];
  // pinta de 4 o último triângulo da Bia
  const inicio = new Uint32Array(n + 1), codigos = Uint8Array.from(folha(4));
  inicio[n] = codigos.length;
  mesa.pinturaCor = { inicio, codigos, resumo: null };
  const [ana, bia] = B.separarObjetos(mesa);
  assert.equal(ana.objetos.length, 1);
  assert.equal(ana.indices.length + bia.indices.length, mesa.indices.length);
  assert.ok(!ana.pinturaCor && bia.pinturaCor.codigos.length === codigos.length);
  assert.equal(ana.filamentos[0].cor, '#1A1A1A', 'preto do arquivo = preto do AMS');
  const trocada = recolorir(bia, { 4: 2 });
  assert.deepEqual([...trocada.pinturaCor.codigos], [...folha(2)]);
  assert.ok(camadasDaPeca(trocada, ajustesDaPurga(null)).length);
  // a pintura continua no triângulo certo depois de juntar
  const j = montarMesa([{ malha: ana }, { malha: trocada }]).malha;
  assert.deepEqual([j.pinturaCor.inicio[n - 1], j.pinturaCor.inicio[n]], [0, folha(2).length]);
});
