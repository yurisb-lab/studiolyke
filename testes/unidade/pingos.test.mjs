// Balcão v0.0.24: coração no pingo do "i" e do "j" nos produtos planos, em qualquer fonte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, gerar, conferirPeca, noAr, grupo } from '../ajuda/planos.mjs';
import { FONTES } from '../../js/base/fontes.js';
import { area, caixa, intersecao, subtrair, separar, pecasSoltas, textoEmForma } from '../../js/base/formas2d.js';
import { linhaDeTexto, grupoPadrao, normalizarGrupo } from '../../js/balcao/planos/letras.js';
import { desenhar } from '../../js/balcao/chaveiro.js';
import { LETREIRO } from '../../js/balcao/planos/letreiro.js';
import { TAG } from '../../js/balcao/planos/tag.js';
import { LAPIS } from '../../js/balcao/planos/lapis.js';
import { TOPO } from '../../js/balcao/planos/topo.js';

// só maiúsculas, ou (modak) com o pingo grudado na letra
const SEM_PINGO = ['luckiestguy', 'bebasneue', 'bungee', 'bangers', 'creepster', 'cinzeldecorative', 'graduate', 'permanentmarker', 'modak'];
const linha = (id, texto, coracao, mais) => linhaDeTexto(fontes, { ...grupoPadrao(id), coracao }, 'texto', texto, 20, mais);
/** Quanto a forma sobe acima das maiúsculas e os corações: pedaços lá em cima com a cara do desenho (mais largos em cima). */
const coracoes = (forma) => separar(forma).filter((p) => {
  const c = caixa(p);
  if (c.y0 < 9 || c.largura < 8 || c.largura > 22 || c.altura < c.largura * 0.7) return false;
  const meio = (c.y0 + c.y1) / 2, faixa = (a, b) => [[{ x: (c.x0 - 1) * 1000, y: a * 1000 }, { x: (c.x1 + 1) * 1000, y: a * 1000 }, { x: (c.x1 + 1) * 1000, y: b * 1000 }, { x: (c.x0 - 1) * 1000, y: b * 1000 }]];
  return area(intersecao(p, faixa(meio, c.y1))) > 1.5 * area(intersecao(p, faixa(c.y0, meio)));
}).length;

test('coração em todas as fontes que têm pingo, solto ou colado, até no "fi" de Sofia', () => {
  for (const { id } of FONTES) for (const colar of [false, true]) for (const [nome, quantos] of [['Alice', 1], ['Beatriz', 1], ['Sofia', 1], ['Benjamin', 2], ['Lívia', 1]]) {
    const rotulo = `${id} ${nome}${colar ? ' colado' : ''}`;
    const com = linha(id, nome, true, { colar }), sem = linha(id, nome, false, { colar });
    if (SEM_PINGO.includes(id)) {
      assert.ok(com.avisos.some((a) => /não tem pingo/.test(a)), rotulo);
      assert.ok(area(subtrair(com.forma, sem.forma)) + area(subtrair(sem.forma, com.forma)) < 0.5, `${rotulo}: fica igual`);
    } else {
      assert.deepEqual(com.avisos, [], rotulo);
      assert.equal(coracoes(com.forma), quantos, `${rotulo}: corações`);
    }
  }
});

test('desligado, tudo como antes; sem "i" minúsculo, nada muda nem avisa', () => {
  assert.equal(normalizarGrupo({}, grupoPadrao('titanone')).coracao, false, 'guardado antigo');
  assert.equal(normalizarGrupo({ coracao: true }, grupoPadrao('titanone')).coracao, true);
  for (const nome of ['Ana', 'MARIA', '2026']) assert.deepEqual(linha('titanone', nome, true), linha('titanone', nome, false), nome);
  const f = fontes.get('lobster');
  assert.equal(textoEmForma(f, 'Sofia').glifos.length, 4, 'sem o coração, a fonte continua juntando o fi');
  assert.equal(textoEmForma(f, 'Sofia', { pingos: true }).glifos.length, 5);
});

test('letreiro, tag, lápis e topo com coração: peça inteira e nada no ar', () => {
  for (const [produto, muda, id] of [
    [LETREIRO, { texto: 'Alice' }, 'frente'], [LETREIRO, { texto: 'Lili Sofia', maiusculas: false }, 'atras'],
    [TAG, { texto: 'Beatriz' }, 'letras'], [LAPIS, { texto: 'Vinicius' }, 'letras'], [TOPO, { texto: 'Alice' }, 'letras'], [TOPO, { texto: 'Sofia', contorno: 'costura' }, 'letras'],
  ]) for (const fonte of ['pacifico', 'titanone', 'lobster']) {
    const rotulo = `${produto.id} ${muda.texto} ${fonte}`;
    const s = gerar(produto, { ...muda, ...grupo(id, { fonte, coracao: true }) });
    conferirPeca(s, rotulo);
    assert.ok(noAr(s.nome || s.letras, s.fundo || s.base) < 0.05, `${rotulo}: apoiado`);
  }
});

test('chaveiro: enfeite no pingo de Sofia, com a segunda linha inteira', () => {
  for (const id of ['pacifico', 'lobster', 'titanone']) {
    const p = { texto: 'Sofia', texto2: 'Turma', enfeite: 'coracao', posEnfeite: 'pingo' };
    const d = desenhar(p, fontes.get(id)), sem = desenhar({ ...p, enfeite: 'nenhum' }, fontes.get(id));
    assert.equal(pecasSoltas(d.enfeite), 1, id);
    assert.ok(!d.avisos.some((a) => /pingo/.test(a)), id);
    assert.ok(Math.abs(caixa(d.letras).altura - caixa(sem.letras).altura) < 4 && caixa(d.letras).y0 < -5, `${id}: a segunda linha continua`);
  }
});
