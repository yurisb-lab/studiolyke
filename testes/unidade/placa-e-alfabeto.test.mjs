// Etapas 4.8b e 4.8c: a placa de encaixar e o alfabeto avulso (letras soltas).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, gerar, conferirPeca, arestasRuins } from '../ajuda/planos.mjs';
import { area, inflar, intersecao, subtrair, unir, pecasSoltas, separar, caixa, mover, retangulo } from '../../js/base/formas2d.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { PLACA } from '../../js/balcao/planos/placa-encaixe.js';
import { ALFABETO } from '../../js/balcao/planos/alfabeto.js';
import { letraSolta, letrasDoTexto, enfileirar, coresDasLetras } from '../../js/balcao/planos/letras-soltas.js';
import { normalizarReceita, listaDoLote, ErroPlano } from '../../js/balcao/planos/comum.js';

const comFonte = (fonte, x) => ({ ...x, ver: 'mesa', grupos: { letra: { fonte } } });
const fechadas = (malha, rotulo) => { for (const o of malha.objetos) for (const p of o.partes) assert.equal(arestasRuins(malha, p), 0, `${rotulo}: ${o.nome}`); };

test('letra solta: acento e pingo presos por uma barrinha; símbolos viram desenho', () => {
  for (const id of ['fredoka', 'titanone', 'dynapuff']) for (const l of ['é', 'ã', 'i', 'Ç', 'j', 'A', '8', '♥', '★', '✿', '☁']) {
    const s = letraSolta(fontes.get(id), l, 40);
    assert.equal(pecasSoltas(unir(s.forma, s.ligacao)), 1, `${l} em ${id}`);
    assert.equal(s.ligacao.length > 0, pecasSoltas(s.forma) > 1, `${l} em ${id}: barrinha só quando precisa`);
    assert.ok(Math.abs(caixa(s.forma).x0) < 0.01);
  }
  assert.equal(letraSolta(fontes.get('fredoka'), '漢', 40), null);
  assert.deepEqual(letrasDoTexto('Ana ♥ é'), ['A', 'n', 'a', '♥', 'é']);
});

test('enfileirar: a mesma parede entre todas, sem uma entrar na outra', () => {
  const f = [retangulo(0, 0, 10, 30), retangulo(5, 0, 25, 30), 6, retangulo(0, 0, 10, 30)], xs = enfileirar(f, 2);
  assert.ok(Math.abs(xs[0]) < 0.01 && Math.abs(xs[1] + 5 - 12) < 0.02 && xs[2] === null && Math.abs(xs[3] - (12 + 20 + 2 + 6)) < 0.02, xs.join());
});

test('placa: a letra entra no vão com a folga, e a base não tem parede que quebra', () => {
  for (const [texto, fonte] of [['Helena', 'fredoka'], ['João', 'titanone'], ['Guilherme', 'dynapuff'], ['Íris ♥', 'fredoka'], ['Bia', 'pacifico']]) for (const formato of ['nuvem', 'contorno']) {
    const s = gerar(PLACA, comFonte(fonte, { texto, formato })), o = `${texto} ${formato}`;
    conferirPeca(s, o);
    for (const l of s.letras) assert.ok(area(subtrair(inflar(l.vao, 0.13), s.vaos)) < 0.02, `${o}: ${l.l} entra`);
    for (let i = 1; i < s.letras.length; i++) assert.equal(area(intersecao(inflar(s.letras[i - 1].vao, 1.8), s.letras[i].vao)) < 0.02, true, `${o}: parede entre as letras`);
    const aberta = subtrair(s.base, s.vaos);
    for (const p of separar(aberta)) assert.ok(area(inflar(p, -0.5)) > 0.05, `${o}: nada fininho`);
    assert.ok(area(subtrair(inflar(s.vaos, 2), s.base)) < 0.05, `${o}: margem em volta`);
    assert.ok(area(intersecao(inflar(s.rasos, 1.2), s.vaos)) < 0.02, `${o}: desenho longe das letras`);
  }
});

test('placa: uma cor por placa, e a barrinha do acento escondida na base', () => {
  const s = gerar(PLACA, { texto: 'Helena' });
  assert.equal(s.placas, 4);
  for (const p of s.malha.placas) assert.equal(new Set(p.objetos.map((i) => s.malha.objetos[i].partes[0].extrusora)).size, 1);
  assert.ok(!s.letras.some((l) => l.fil === 4), 'nenhuma letra na cor da base');
  assert.equal(gerar(PLACA, { texto: 'Helena', pintar: 'uma', ver: 'mesa' }).placas, 2);
  assert.equal(caixaDaMalha(s.previa).max[2].toFixed(2), '11.00');
  const largo = gerar(PLACA, { texto: 'Bartolomeu Henrique', enfeite: 'nenhum', ver: 'mesa' });
  assert.ok(largo.medidas.largura <= 246 && largo.alturaLetra >= 14 && largo.avisos.some((a) => /comprido/.test(a)));
});

test('as cores: uma, coloridas (com contraste) ou escolhidas letra por letra', () => {
  const r = normalizarReceita(PLACA, { pintar: 'escolher', coresLetras: [2, 0, 9, 'x', 4] });
  assert.deepEqual(r.coresLetras, [2, 0, 0, 0, 4]);
  assert.deepEqual(coresDasLetras(r, 5, 4), [2, 2, 3, 1, 4]);
  assert.deepEqual(coresDasLetras({ ...r, pintar: 'uma', filLetras: 3 }, 2), [3, 3]);
  // rosa e rosa-claro se confundem: não entram na roda
  const parecidas = { pintar: 'variadas', coresLetras: [], cores: ['#F8BBD0', '#1E63D0', '#FFFFFF', '#F7B5CC'] };
  assert.ok(!coresDasLetras(parecidas, 6, 4).includes(1));
});

test('alfabeto: todas as letras em três fontes, fechadas, uma cor por placa', () => {
  for (const fonte of ['fredoka', 'bevan', 'modak']) {
    const s = gerar(ALFABETO, comFonte(fonte, { texto: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ÁÇÕijãé♥★✿☁' }));
    assert.equal(s.malha.objetos.length, 47, fonte);
    fechadas(s.malha, fonte);
    for (const l of s.letras) assert.equal(pecasSoltas(unir(l.forma, l.ligacao)), 1, `${l.l} em ${fonte}`);
    for (const p of s.malha.placas) assert.equal(new Set(p.objetos.map((i) => s.malha.objetos[i].partes[0].extrusora)).size, 1);
    assert.ok(Math.abs(caixaDaMalha(s.malha).min[2]) < 1e-4);
  }
});

test('alfabeto: repetidas, quantidade, botões prontos e limites', () => {
  const s = gerar(ALFABETO, { texto: 'ANA', quantidade: 2, pintar: 'uma' });
  assert.deepEqual(s.malha.objetos.map((o) => o.nome), ['A', 'A', 'N', 'N', 'A', 'A']);
  assert.equal(s.placas, 1);
  const r = normalizarReceita(ALFABETO, {});
  assert.equal(letrasDoTexto(ALFABETO.acoes.alfabeto(r).texto).length, 26);
  assert.match(ALFABETO.acoes.simbolos(r).texto, /^ABC123♥★✿☁$/);
  assert.throws(() => gerar(ALFABETO, { texto: ' ' }), ErroPlano);
  assert.throws(() => gerar(ALFABETO, { texto: 'ABCDE', quantidade: 50 }), /até 200/);
  assert.match(gerar(ALFABETO, { texto: 'A漢' }).avisos.join(), /não tem: 漢/);
});

test('peças leves: a placa inteira e a lista cabem no PC de 4 GB', () => {
  assert.ok(gerar(PLACA, { texto: 'Helena', ver: 'mesa' }).malha.indices.length / 3 < 50000);
  const { itens, cortados } = listaDoLote(Array.from({ length: 25 }, (_, i) => `Nome ${i}`).join('\n'), PLACA.lote.campos, PLACA.lote.max);
  assert.deepEqual([itens.length, cortados], [20, 5]);
});

test('coração no pingo do i nas letras soltas, preso à letra', () => {
  for (const id of ['fredoka', 'titanone', 'bevan']) {
    const com = letraSolta(fontes.get(id), 'i', 40, { coracao: true }), sem = letraSolta(fontes.get(id), 'i', 40);
    assert.equal(pecasSoltas(unir(com.forma, com.ligacao)), 1, id);
    assert.ok(caixa(com.forma).altura > caixa(sem.forma).altura, id);
  }
  const s = gerar(PLACA, { texto: 'Iris', ver: 'mesa', grupos: { letra: { fonte: 'fredoka', coracao: true } } });
  conferirPeca(s, 'Iris com coração');
  assert.match(gerar(ALFABETO, { texto: 'ij', grupos: { letra: { fonte: 'modak', coracao: true } } }).avisos.join(), /pingo solto/);
});
