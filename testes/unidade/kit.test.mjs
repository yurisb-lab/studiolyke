// Balcão 4.12f: kit por criança (chaveiro + tag + lápis) e verso gravado; 4.12g: jeitos do nome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fontes, gerar, arestasRuins as ruinsDaParte } from '../ajuda/planos.mjs';
import { KIT, ITENS_DO_KIT, PACOTES_PRONTOS, definirPacotes, receitaDoPacote } from '../../js/balcao/planos/kit.js';
import { TAG } from '../../js/balcao/planos/tag.js';
import { PLANOS } from '../../js/balcao/planos/lista.js';
import { listaDoLote, normalizarReceita } from '../../js/balcao/planos/comum.js';
import { gerarChaveiro, desenhar, fontesDoChaveiro } from '../../js/balcao/chaveiro.js';
import { desenharVerso, FONTE_VERSO, FUNDURA_VERSO } from '../../js/balcao/verso.js';
import { alturaDaTroca, analisarPlacas } from '../../js/balcao/avisos-placa.js';
import { montarMesa } from '../../js/base/lote.js';
import { area, subtrair, retangulo, caixa } from '../../js/base/formas2d.js';
import { volumeDe } from '../../js/base/extrudar.js';

const ruins = (m) => m.objetos.flatMap((o) => o.partes).reduce((n, p) => n + ruinsDaParte(m, p), 0);
const volume = (m) => m.objetos.flatMap((o) => o.partes).reduce((s, p) => s + volumeDe(m.posicoes, m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos), 0);

test('o kit é o primeiro produto, em destaque', () => {
  assert.equal(PLANOS[0], KIT);
  assert.ok(KIT.destaque.includes('Chaveiro'));
  assert.equal(PLANOS.filter((p) => p.destaque).length, 1);
});

test('kit: três peças fechadas, com o nome, a mesma altura de troca e as mesmas cores', async () => {
  const r = await gerar(KIT, { texto: 'Mariana', turma: '2º ano', telefone: '85 90000-0000', contorno: 'duplo', enfeite: 'coracao' });
  assert.deepEqual(r.pecas.map((p) => p.peca), ['Chaveiro', 'Tag', 'Nome no lápis']);
  assert.equal(ruins(r.malha), 0);
  for (const p of r.pecas) {
    assert.equal(alturaDaTroca(p.malha), 3, p.peca);
    assert.ok(p.malha.objetos[0].nome.includes('Mariana'), p.malha.objetos[0].nome);
    assert.deepEqual([...new Set(p.malha.objetos[0].partes.map((x) => x.extrusora))].sort(), [1, 3, 4], p.peca);
  }
  assert.deepEqual(r.avisos, []);
});

const itens = (...l) => ({ itens: l.map((x) => (typeof x === 'string' ? { tipo: x, qtd: 1 } : x)) });

test('kit: escolhe os itens e a quantidade, e vazio explica', async () => {
  const r = await gerar(KIT, itens('chaveiro', { tipo: 'lapis', qtd: 2 }, { tipo: 'pingente', qtd: 1, forma: 'estrela' }, { tipo: 'chaveiro', qtd: 1, forma: 'nuvem' }));
  assert.deepEqual(r.pecas.map((p) => p.peca), ['Chaveiro', 'Nome no lápis', 'Nome no lápis', 'Pingente', 'Chaveiro']);
  assert.match(r.pecas[3].malha.objetos[0].nome, /estrela/);
  assert.ok(Math.abs(volume(r.pecas[0].malha) - volume(r.pecas[4].malha)) > 10, 'cada chaveiro com a sua base');
  assert.match(r.detalhe, /chaveiro, 2 nomes no lápis, pingente e chaveiro/);
  await assert.rejects(gerar(KIT, itens()), /O kit está vazio/);
  await assert.rejects(gerar(KIT, { texto: ' ' }), /nome da criança/);
});

test('kit: todo item combina (peças fechadas, com o nome) e a letra em pé leva o ajuste só dela', async () => {
  const r = await gerar(KIT, itens(...ITENS_DO_KIT.map((x) => x.id)));
  assert.equal(ruins(r.malha), 0);
  assert.equal(r.pecas.length, ITENS_DO_KIT.length + 1, 'a letra em pé são duas');
  assert.ok(r.pecas.every((p) => p.malha.objetos[0].partes.every((x) => x.extrusora >= 1 && x.extrusora <= 4)));
  const com = r.malha.objetos.filter((o) => (o.config || []).some(([k, v]) => k === 'sparse_infill_density' && v === '12%'));
  assert.equal(com.length, 2);
});

test('kit: os pacotes prontos saem inteiros', async () => {
  for (const p of PACOTES_PRONTOS) {
    const r = await gerar(KIT, p.receita);
    assert.equal(r.pecas.length >= p.receita.itens.length, true, p.nome);
    assert.deepEqual(r.avisos, [], p.nome);
  }
});

test('kit: um guardado entra com o visual dele e só troca o nome', async () => {
  const r = await gerar(KIT, { texto: 'Bia', telefone: '85 90000-0000', ...itens({ tipo: 'chaveiro', qtd: 1, rotulo: 'Ana', receita: { texto: 'Ana', fonte: 'pacifico', filBase: 2, formato: 'osso', pingente: 'flor' } }, { tipo: 'inicial', qtd: 1, rotulo: 'Inicial azul', receita: { texto: 'Ana', letra: 'A', cores: ['#0000AA', '#1B2A6B', '#FFFFFF', '#101010'], filBase: 3, filLetra: 4 } }, { tipo: 'letreiro', qtd: 1, rotulo: 'Porta', receita: { variacao: 'livre', atras: 'Ana', frente: 'Lu' } }) });
  assert.deepEqual(r.pecas.map((p) => p.peca), ['Ana', 'Inicial azul', 'Porta']);
  assert.match(r.pecas[0].malha.objetos[0].nome, /Bia/);
  assert.equal(r.pecas[0].malha.objetos[0].partes[0].extrusora, 2);
  assert.ok(!r.pecas.some((p) => /Ana/.test(p.malha.objetos[0].nome)), r.pecas.map((p) => p.malha.objetos[0].nome).join());
  assert.deepEqual([...new Set(r.pecas[1].malha.objetos[0].partes.map((x) => x.extrusora))].sort(), [1, 4], 'cor livre vira a do AMS');
  const fontesDele = KIT.fontesExtras(normalizarReceita(KIT, { texto: 'Bia', ...itens({ tipo: 'chaveiro', qtd: 1, rotulo: 'Ana', receita: { texto: 'Ana', fonte: 'pacifico' } }) }));
  assert.deepEqual(fontesDele, ['pacifico']);
  await assert.rejects(gerar(KIT, itens({ tipo: 'casa-x', qtd: 1, rotulo: 'Gato', receita: { texto: 'A' } })), /Gato: este modelo não está mais no Balcão/);
});

test('pacote: guarda os itens e o visual, sem os dados da criança, e cada um pode ter o seu na lista', async () => {
  const minha = normalizarReceita(KIT, { texto: 'Ana', telefone: '85 90000-0000', turma: 'B', contorno: 'duplo', filBase: 2, ...itens('chaveiro', 'topo') }), pacote = { id: 'x', nome: 'Pacote Festa do João', receita: receitaDoPacote(minha) };
  assert.ok(!JSON.stringify(pacote.receita).match(/Ana|90000/));
  definirPacotes([pacote]);
  const { itens: linhas } = listaDoLote('Ana; 1º A; ; festa do joao\nBia; 1º A; 85 1; Quarto\nCaio\nDuda;;;Praia', KIT.lote.campos), geral = normalizarReceita(KIT, {});
  const r = linhas.map((l) => KIT.resolver({ ...geral, ...l.valores }));
  assert.deepEqual([r[0].filBase, r[0].contorno, r[0].texto, r[0].turma, r[0].itens.map((x) => x.tipo).join()], [2, 'duplo', 'Ana', '1º A', 'chaveiro,topo']);
  assert.deepEqual([r[1].filBase, r[1].telefone, r[1].itens.map((x) => x.tipo).join()], [1, '85 1', 'letraempe,mesa']);
  assert.deepEqual(r[2].itens, geral.itens);
  assert.match((await KIT.gerar(r[3], fontes)).avisos.join(), /Não achei o pacote "Praia"/);
  definirPacotes([]);
});

test('kit: a turma toda sai sem aviso vermelho e uma troca de cor por placa', async () => {
  const { itens: linhas } = listaDoLote('Ana; 1º A; 85 90000-0001\nJoão x2; 1º A\nMaximiliano', KIT.lote.campos);
  assert.deepEqual(linhas.map((i) => i.qtd), [1, 2, 1]);
  const pecas = (await Promise.all(linhas.map(async (i) => (await KIT.gerar(normalizarReceita(KIT, i.valores), fontes)).pecas.map((p) => ({ ...p, nome: i.nome }))))).flat();
  const mesa = montarMesa(pecas, { porCor: true }), a = analisarPlacas(pecas, mesa.lugares);
  assert.equal(mesa.combinacoes, 1);
  assert.equal(a.nivel, 'verde');
});

test('kit: o telefone vai no verso (ou na frente da tag)', async () => {
  const [sem, verso, frente] = await Promise.all([gerar(KIT, { turma: '1º A' }), gerar(KIT, { turma: '1º A', telefone: '85 90000-0000' }), gerar(KIT, { turma: '1º A', telefone: '85 90000-0000', ondeTelefone: 'frente' })]);
  const menor = (a, b) => assert.ok(volume(a) < volume(b) - 1, `${volume(a)} ${volume(b)}`);
  menor(verso.pecas[0].malha, sem.pecas[0].malha);
  menor(verso.pecas[1].malha, sem.pecas[1].malha);
  assert.ok(Math.abs(volume(frente.pecas[0].malha) - volume(sem.pecas[0].malha)) < 0.01, 'na frente, o chaveiro fica liso atrás');
  assert.deepEqual(KIT.fontesExtras(normalizarReceita(KIT, { telefone: '1' })), [FONTE_VERSO]);
});

test('verso: rebaixo de 0,6 mm espelhado, dentro da peça, com 1 mm até a beirada', () => {
  const base = retangulo(-40, -15, 40, 15), v = desenharVerso(base, '85 90000-0000', fontes, 3);
  assert.ok(v.altura >= 3 && v.altura <= 7);
  const c = caixa(v.forma);
  assert.ok(c.x0 > -39.1 && c.x1 < 39.1 && c.y0 > -14.1 && c.y1 < 14.1);
  assert.equal(area(subtrair(v.forma, base)), 0);
  // o "8" vem primeiro: lido por trás (x ao contrário), fica no lado direito do desenho
  const um = desenharVerso(base, 'L.....', fontes, 3).forma, cu = caixa(um), direita = area(subtrair(um, retangulo(cu.x0 - 1, -99, (cu.x0 + cu.x1) / 2, 99)));
  assert.ok(direita > area(um) * 0.6, 'espelhado');
});

test('verso: base fina, peça pequena e letra que não existe explicam', () => {
  assert.match(desenharVerso(retangulo(0, 0, 60, 20), 'Oi', fontes, 1.2).avisos[0], /precisa de 1,4 mm/);
  assert.match(desenharVerso(retangulo(0, 0, 8, 6), 'Aniversário da Mariana', fontes, 3).avisos[0], /não coube/);
  assert.deepEqual(desenharVerso(retangulo(0, 0, 60, 20), '  ', fontes, 3).forma, []);
});

for (const estilo of ['relevo', 'embutido', 'mesa']) test(`chaveiro ${estilo} com verso: malha fechada e volume menor`, () => {
  const r = { texto: 'Ana', fonte: 'lilitaone', estilo, furo: 'esquerda' }, com = gerarChaveiro({ ...r, verso: '20/12/2026' }, fontes), sem = gerarChaveiro(r, fontes);
  assert.equal(ruins(com.malha), 0);
  assert.ok(com.verso.altura >= 2.6);
  assert.ok(volume(com.malha) < volume(sem.malha));
  assert.ok(fontesDoChaveiro({ ...r, verso: 'x' }).includes(FONTE_VERSO) && !fontesDoChaveiro(r).includes(FONTE_VERSO));
});

test('tag com verso: fechada, e o fundo só muda nos primeiros 0,6 mm', () => {
  const a = gerar(TAG, { verso: '85 90000-0000' }), b = gerar(TAG);
  assert.equal(ruins(a.malha), 0);
  assert.ok(volume(b.malha) - volume(a.malha) < 82 * 38 * FUNDURA_VERSO);
});

test('jeitos do nome: inicial grande, letras dançando e em arco saem fechados e presos', () => {
  const base = { texto: 'Mariana', fonte: 'lilitaone', altura: 14 }, reto = caixa(desenhar(base, fontes).letras);
  for (const jeitoNome of ['inicial', 'danca', 'arco']) for (const furo of ['esquerda', 'direita', 'cima', 'meio']) {
    const g = gerarChaveiro({ ...base, jeitoNome, furo, contorno: 'duplo', enfeite: 'coracao', posEnfeite: 'lados' }, fontes);
    assert.equal(ruins(g.malha), 0, `${jeitoNome} ${furo}`);
    assert.deepEqual(g.avisos, [], `${jeitoNome} ${furo}`);
  }
  assert.ok(caixa(desenhar({ ...base, jeitoNome: 'arco' }, fontes).letras).altura > reto.altura * 1.3);
  assert.ok(caixa(desenhar({ ...base, jeitoNome: 'inicial' }, fontes).letras).altura > reto.altura * 1.4);
  assert.deepEqual(caixa(desenhar({ ...base, jeitoNome: 'nada' }, fontes).letras), reto, 'jeito que não existe = numa linha');
});
