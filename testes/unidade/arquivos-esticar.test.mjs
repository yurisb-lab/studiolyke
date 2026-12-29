// Personalização, bloco 4.11f: a régua acompanha o tamanho do nome, e o porta-lápis vai na ponta.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, arestasRuins } from '../ajuda/planos.mjs';
import { escolar, ligarManifold, JSZip } from '../ajuda/arquivos.mjs';
import { filamentosDaMalha } from '../../js/base/filamentos-ams.js';
import { area, caixa, girar, intersecao, poligonos, retangulo, subtrair } from '../../js/base/formas2d.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { corte, vistaDe } from '../../js/personalizacao/cortes.js';
import { preparar, personalizar } from '../../js/personalizacao/modos.js';

let p, m, modo;
before(async () => { await ligarManifold(); const a = escolar(); ({ m, modo } = a); p = preparar(m, a); });
const fazer = (texto, mais = {}) => personalizar(p, { texto, ...mais }, fontes);
/** O desenho de uma parte, desvirado, com o canto de baixo do fundo na origem. */
function desenho(r, nome) {
  const { malha } = r, em = (q, z) => girar(corte(vistaDe(malha.posicoes, 'cima'), malha.indices, Uint32Array.from({ length: q.numTriangulos }, (_, i) => q.primeiroTriangulo + i), z), -modo.giro);
  return em(malha.objetos[0].partes.find((q) => q.nome === nome), nome === 'Fundo' ? 0.7 : 1.8);
}
const riscos = (f) => { const c = caixa(f), y = c.y1 - 0.5; return poligonos(intersecao(f, retangulo(c.x0, y - 0.01, c.x1, y + 0.01))).map(({ fora }) => fora.filter((_, i) => !(i % 2))).map((x) => [Math.min(...x), Math.max(...x)]).sort((a, b) => a[0] - b[0]); };

test('preparar separa as pontas, a argola e o enfeite do arquivo', () => {
  assert.deepEqual([...p.esquerda.cores.keys()].sort(), [2, 3].filter((c) => p.esquerda.cores.has(c)));
  assert.ok(Math.abs(area(p.direita.cores.get(3)) - 12.8 * 18.8) < 0.5 && p.enfeite.cor === 3 && Math.abs(area(p.enfeite.forma) - Math.PI * 2.4 ** 2) < 0.3);
  assert.ok(area(p.aro) > 10 && caixa(p.aro).x1 <= modo.aro.ate + 0.01);
});

test('a régua e a peça crescem com o nome; as pontas não mudam', () => {
  const l = ['TY', 'LIA', 'JESSICA', 'MARIA EDUARDA'].map((t) => ({ t, r: fazer(t) })), largo = l.map(({ r }) => r.medidas.largura);
  assert.ok(largo.every((x, i) => !i || x > largo[i - 1] + 2), largo.join());
  for (const { t, r } of l) {
    for (const q of r.malha.objetos[0].partes) assert.equal(arestasRuins(r.malha, q), 0, `${t}: ${q.nome}`);
    const regua = desenho(r, 'Régua e enfeites'), x = riscos(regua), passos = x.slice(1).map((v, i) => v[0] - x[i][0]).slice(1, -1);
    assert.ok(passos.every((d) => Math.abs(d - 1.35) < 0.03), `${t}: risquinhos sempre na mesma distância`);
    const nome = caixa(desenho(r, 'Nome')), c = caixa(regua);
    assert.ok(c.x1 > nome.x1 && c.x1 - nome.x1 < 6, `${t}: a régua acaba no porta-lápis, logo depois do nome`);
    assert.equal(r.escala, 1);
    const rosa = poligonos(desenho(r, 'Enfeites 3')).map(({ fora }) => caixa(intersecao(desenho(r, 'Enfeites 3'), retangulo(Math.min(...fora.filter((_, i) => !(i % 2))) - 0.01, -999, Math.max(...fora.filter((_, i) => !(i % 2))) + 0.01, 999))).largura);
    assert.ok(rosa.filter((w) => Math.abs(w - 12.8) < 0.05).length === 2, `${t}: caderno e porta-lápis do tamanho do arquivo`);
  }
  assert.ok(Math.abs(largo[2] - (94 + 6 + 0.8)) < 4, `o mesmo nome dá quase a mesma largura (${largo[2]})`);
});

test('uma peça só, com o nome por inteiro (acento e enfeite não se cobrem)', () => {
  for (const t of ['JOÃO', 'ÉRICA', 'Jorge', 'I', 'ÂNGELA']) {
    const r = fazer(t);
    assert.equal(poligonos(desenho(r, 'Fundo')).length, 1, `${t}: nada solto`);
    const cores = r.malha.objetos[0].partes.slice(3).map((q) => desenho(r, q.nome));
    for (let i = 0; i < cores.length; i++) for (let k = 0; k < i; k++) assert.ok(area(intersecao(cores[i], cores[k])) < 0.05, `${t}: uma cor por lugar`);
    assert.ok(area(subtrair(cores[0], desenho(r, 'Fundo'))) < 0.05, `${t}: o fundo segura o nome todo`);
  }
});

test('comprido: encolhe para caber na mesa; demais: explica', () => {
  const r = fazer('WASHINGTON LUIZ FERNANDO');
  assert.ok(r.escala < 1 && r.medidas.largura <= 246.1);
  assert.match(r.avisos.join(), /caber na mesa/);
  assert.throws(() => fazer('W'.repeat(60)), /comprido demais/);
});

test('arquivo que não bate com as medidas explica', () => {
  const a = escolar();
  for (let i = 0; i < a.m.posicoes.length; i += 3) a.m.posicoes[i] += 500;
  assert.throws(() => preparar(a.m, a), /não é o que o projeto esperava/);
});

test('cores do arquivo ou do AMS, e o 3MF volta igual', async () => {
  assert.deepEqual(fazer('LIA').malha.objetos[0].partes.map((q) => q.extrusora), [1, 1, 1, 4, 2, 3]);
  const r = fazer('LIA', { ams: { filamentos: filamentosDaMalha(), corBase: 3, corLetras: 4 } }), e = r.malha.objetos[0].partes.map((q) => q.extrusora);
  assert.deepEqual(e.slice(0, 4), [3, 3, 3, 4]);
  assert.ok(e.slice(4).every((x) => x !== 3 && x >= 1 && x <= 4), 'enfeite nunca some no fundo');
  const v = await ler3mf(new Blob((await gravar3mf(r.malha, {})).pedacos), JSZip);
  assert.deepEqual(v.objetos[0].partes.map((q) => q.extrusora), e);
});
