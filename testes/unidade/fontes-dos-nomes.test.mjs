// Balcão, etapa 4.6b: fonte de cada nome (lote), da segunda linha e de cada palavra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, conferirPeca } from '../ajuda/planos.mjs';
import { FONTES, fichaDaFonte } from '../../js/base/fontes.js';
import { caixa, area, subtrair, unir } from '../../js/base/formas2d.js';
import { chavesDosNomes, acompanharFontes, variarFontes, limparFontes } from '../../js/balcao/fontes-dos-nomes.js';
import { desenhar, gerarChaveiro, normalizar, fontesDoChaveiro } from '../../js/balcao/chaveiro.js';
import { desenharArvore, normalizarArvore, fontesDasPalavras } from '../../js/balcao/arvore.js';
import { normalizarGrupo, grupoPadrao, grupoDoNome, fontesDoGrupo } from '../../js/balcao/planos/letras.js';

const diferenca = (a, b) => area(subtrair(a, b)) + area(subtrair(b, a));

test('cada nome da lista tem a própria chave, mesmo repetido ou com segunda linha', () => {
  assert.deepEqual(chavesDosNomes(['Ana; 2026', 'João', 'ANA', 'ana']), ['ana', 'joão', 'ana#2', 'ana#3']);
});

test('a lista muda e cada nome continua com a fonte dele', () => {
  const antes = ['ana', 'joao', 'bia'], f = { ana: 'anton', joao: 'lobster', bia: 'pacifico' };
  assert.deepEqual(acompanharFontes(antes, ['zé', 'ana', 'joao', 'bia'], f), f, 'nome novo no começo');
  assert.deepEqual(acompanharFontes(antes, ['bia', 'ana', 'joao'], f), f, 'outra ordem');
  assert.deepEqual(acompanharFontes(antes, ['ana', 'joão', 'bia'], f), { ana: 'anton', joão: 'lobster', bia: 'pacifico' }, 'nome corrigido leva a fonte');
  assert.deepEqual(acompanharFontes(antes, ['ana', 'bia'], f), { ana: 'anton', bia: 'pacifico' }, 'quem saiu perde');
});

test('variar: ninguém repete enquanto há fonte, os estilos se misturam e cada toque muda', () => {
  const nomes = Array.from({ length: 60 }, (_, i) => `n${i}`);
  for (const [grupo, n] of [['todas', FONTES.length], ...['cursiva', 'redonda', 'alta', 'tema'].map((e) => [e, FONTES.filter((f) => f.estilo === e).length])]) {
    for (let vez = 0; vez < 9; vez++) {
      const ids = Object.values(variarFontes(nomes, grupo, vez));
      assert.equal(new Set(ids.slice(0, n)).size, Math.min(n, 60), `${grupo}, vez ${vez}`);
      if (grupo !== 'todas') assert.ok(ids.every((id) => fichaDaFonte(id).estilo === grupo));
      assert.notDeepEqual(ids, Object.values(variarFontes(nomes, grupo, vez + 1)), `${grupo}: o toque ${vez + 1} muda`);
    }
  }
  assert.equal(new Set(Object.values(variarFontes(nomes.slice(0, 4))).map((id) => fichaDaFonte(id).estilo)).size, 4, 'quatro nomes, quatro estilos');
});

test('fonte que não existe não entra; os guardados antigos abrem iguais', () => {
  assert.deepEqual(limparFontes({ ana: 'anton', bia: 'nada', c: 3 }), { ana: 'anton' });
  const velho = normalizar({ texto: 'Ana', texto2: '2026', fonte: 'lobster' });
  assert.deepEqual([velho.fonte2, velho.fontesPalavras, velho.fontesNomes], ['', {}, {}]);
  assert.deepEqual(fontesDoChaveiro(velho), ['lobster']);
  assert.deepEqual(normalizar({ fontesPalavras: { 'texto:1': 'anton', lixo: 'anton' } }).fontesPalavras, { 'texto:1': 'anton' });
  assert.equal(normalizar({ fonte2: 'nada' }).fonte2, '');
});

test('chaveiro: outra fonte na segunda linha muda só a segunda linha', () => {
  const p = { texto: 'Maria', texto2: 'Madrinha', fonte: 'titanone' };
  const igual = desenhar(p, fontes), outra = desenhar({ ...p, fonte2: 'pacifico' }, fontes);
  assert.deepEqual(fontesDoChaveiro({ ...p, fonte2: 'pacifico' }).sort(), ['pacifico', 'titanone']);
  assert.ok(diferenca(igual.letras, outra.letras) > 5);
  assert.ok(diferenca(desenhar(p, fontes.get('titanone')).letras, igual.letras) < 1e-9, 'com uma fonte só, igual a antes');
});

test('chaveiro: uma fonte por palavra, na mesma linha, numa peça fechada só', () => {
  for (const estilo of ['relevo', 'embutido', 'mesa']) for (const [a, b] of [['pacifico', 'anton'], ['bungee', 'yellowtail'], ['creepster', 'cookie']]) {
    const p = { texto: 'Maria Flor', texto2: 'Turma B', fonte: a, estilo, fontesPalavras: { 'texto:1': b, 'texto2:0': b } };
    const s = gerarChaveiro(p, fontes);
    const d = desenhar(p, fontes);
    if (estilo !== 'mesa') conferirPeca({ ...s, base: d.base }, `${estilo} ${a}+${b}`);
    const so = desenhar({ ...p, fontesPalavras: {} }, fontes);
    assert.ok(caixa(d.letras).largura > caixa(so.letras).largura * 0.4 && diferenca(d.letras, so.letras) > 3);
  }
});

test('chaveiro: o aviso de letra que falta diz qual fonte', () => {
  const s = gerarChaveiro({ texto: 'Ana Bia☂', fonte: 'pacifico', fontesPalavras: { 'texto:1': 'anton' } }, fontes);
  assert.ok(s.avisos.some((x) => /fonte Anton não tem: ☂/.test(x)), s.avisos.join(' | '));
  assert.throws(() => gerarChaveiro({ texto: 'Ana Bia', fonte: 'pacifico', fontesPalavras: { 'texto:1': 'anton' } }, new Map([['pacifico', fontes.get('pacifico')]])), /Anton ainda não foi lida/);
});

test('tag e lápis: a fonte do nome entra no lugar da geral, e a da palavra continua por cima', () => {
  const g = normalizarGrupo({ nomes: { ana: 'anton', x: 'nada' }, porPalavra: true, itens: { 'texto:1': { fonte: 'lobster' } } }, grupoPadrao('titanone'));
  assert.deepEqual(fontesDoGrupo(g).sort(), ['anton', 'lobster', 'titanone']);
  assert.equal(grupoDoNome(g, 'ana').fonte, 'anton');
  assert.equal(grupoDoNome(g, 'bia').fonte, 'titanone');
  assert.deepEqual(fontesDoGrupo(grupoDoNome(g, 'ana')).sort(), ['anton', 'lobster']);
});

test('árvore: cada palavra com a fonte dela, e continua uma peça só', () => {
  const p = normalizarArvore({ palavras: 'Amor\nPaz\nUnião', largura: 160, fonte: 'titanone', fontes: { paz: 'pacifico' } });
  assert.deepEqual(fontesDasPalavras(p), ['titanone', 'pacifico', 'titanone']);
  const a = desenharArvore(p, fontes);
  const b = desenharArvore({ ...p, fontes: {} }, fontes);
  assert.equal(a.palavras.length, 3);
  assert.ok(diferenca(a.forma, b.forma) > 5);
  assert.ok(area(unir(a.forma)) > 0);
});
