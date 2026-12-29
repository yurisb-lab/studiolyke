// Balcão 4.12d (um nome, várias versões) e 4.12e (conferir os nomes da lista).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fontes } from '../ajuda/planos.mjs';
import { acentoDe, conferirNomes, porAcentos, porMaiusculas, tirarRepetidos, nomeDaProva } from '../../js/balcao/conferir-nomes.js';
import { fazerVersoes } from '../../js/balcao/versoes.js';
import { gerarChaveiro, normalizar } from '../../js/balcao/chaveiro.js';
import { CHAVEIRO_PADRAO, SLOTS } from '../../js/balcao/padroes.js';
import { alturaDaTroca } from '../../js/balcao/avisos-placa.js';

test('conferir: acento que faltou, sem mexer em quem já está certo', () => {
  assert.deepEqual([acentoDe('Joao'), acentoDe('joao'), acentoDe('JOAO'), acentoDe('João'), acentoDe('Maria'), acentoDe('Luiza')], ['João', 'joão', 'JOÃO', null, null, null]);
  const lista = 'Joao Pedro x2; 1º A Joao\nAna\nVitoria\nMaria-Julia';
  assert.deepEqual(conferirNomes(lista).acentos.map((x) => x.de), ['Joao', 'Vitoria', 'Julia']);
  assert.equal(porAcentos(lista, conferirNomes(lista).acentos), 'João Pedro x2; 1º A Joao\nAna\nVitória\nMaria-Júlia');
  assert.deepEqual(conferirNomes(lista, new Set(['joao', 'vitoria', 'julia'])).acentos, []);
});

test('conferir: repetidos (com ou sem acento) e minúsculas', () => {
  const lista = 'Ana\nJoao; 1º A\nana\nJoão; 1º A\nJoão; 2º B\nmaria dos santos';
  const c = conferirNomes(lista);
  assert.deepEqual(c.repetidos.map((x) => [x.nome, x.vezes]), [['Ana', 2], ['Joao', 2]]);
  assert.equal(tirarRepetidos(lista, c.repetidos.map((x) => x.chave)), 'Ana\nJoao; 1º A\nJoão; 2º B\nmaria dos santos');
  assert.equal(tirarRepetidos(lista, [c.repetidos[0].chave]).split('\n').length, 5);
  assert.deepEqual(conferirNomes(lista, new Set(c.repetidos.map((x) => x.chave))).repetidos, []);
  assert.deepEqual(c.minusculas, ['ana', 'maria dos santos']);
  assert.match(porMaiusculas(lista), /Ana\nJoão; 1º A\nJoão; 2º B\nMaria dos Santos$/);
  assert.deepEqual(conferirNomes('Ana, joao, Bia').acentos, [{ de: 'joao', para: 'joão' }], 'lista numa linha só, com vírgulas');
  assert.deepEqual(conferirNomes(''), { repetidos: [], acentos: [], minusculas: [] });
});

test('prova: o nome mais comprido', () => assert.equal(nomeDaProva([{ nome: 'Ana' }, { nome: 'Maximiliano' }, { nome: 'Bia' }]).nome, 'Maximiliano'));

test('versões: diferentes entre si, iguais na mesma vez, e todas saem', () => {
  const receita = normalizar({ ...CHAVEIRO_PADRAO, texto: 'Helena', verso: '85 9', pingente: 'flor' }), partes = [{ k: 'filBase', geral: 1 }, { k: 'filLetras', geral: 4, sobre: 'filBase' }];
  const faz = (vez) => fazerVersoes({ receita, quantas: 12, vez, partes, slots: SLOTS });
  assert.deepEqual(faz(3), faz(3));
  assert.notDeepEqual(faz(3), faz(4));
  const v = faz(3);
  assert.equal(new Set(v.map((r) => JSON.stringify([r.fonte, r.contorno, r.formato, r.filBase, r.jeitoNome]))).size, 12);
  assert.equal(new Set(v.map((r) => r.fonte)).size, 12, 'nenhuma fonte se repete');
  for (const r of v) {
    assert.deepEqual([r.texto, r.verso, r.pingente], ['Helena', '85 9', 'nenhum']);
    const g = gerarChaveiro(normalizar(r), fontes);
    assert.equal(alturaDaTroca(g.malha), 3);
  }
});
