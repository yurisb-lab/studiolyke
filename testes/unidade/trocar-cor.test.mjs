// Trocar uma cor por outra (etapa 3.2b): corpo e pintura, só as partes escolhidas, seleção, desfazer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { todasAsPartes, filamentoDaParte } from '../../js/base/projeto.js';
import { criarContexto, compactar, varinha, combinar, inverter, areasPorCor, tudo } from '../../js/oficina/nucleo/selecao.js';
import { alcancar, referencia } from '../../js/oficina/nucleo/tinta.js';
import { criarMalha } from '../../js/base/malha.js';
import { pincelCor } from '../../js/oficina/ops/pincel-cor.js';
import { baldeCor } from '../../js/oficina/ops/balde-cor.js';
import { trocarCor } from '../../js/oficina/ops/trocar-cor.js';

const SMILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos', 'boneco_smile_azul_branco.3mf');

function cubo(L = 40) {
  const posicoes = new Float32Array([0, 0, 0, L, 0, 0, L, L, 0, 0, L, 0, 0, 0, L, L, 0, L, L, L, L, 0, L, L]);
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  return criarMalha({ posicoes, indices, nome: 'cubo' });
}

/** Uma bolinha pintada em cima do cubo (pintura fina). */
function bolinha(m, x, y, r, filamento, semente = 2) {
  const ctx = criarContexto(m), alvo = new Uint8Array(ctx.nTri), marca = new Uint32Array(ctx.nTri);
  alcancar(m, ctx.viz, alvo, [semente], null, { x, y, z: 40, r }, { atravessa: () => true, marca, carimbo: 1 });
  pincelCor.aplicar(m, { alvo: compactar(alvo), pontos: Float32Array.of(x, y, 40, -r), filamento, ref: referencia(m, alvo) });
}

/** Área que sai de cada filamento (corpo e pintura). */
const areas = (m) => [...areasPorCor(m, criarContexto(m), tudo(m.indices.length / 3))];
const filamentos = (m) => todasAsPartes(m).map(({ parte, objeto }) => filamentoDaParte(parte, objeto));
const perto = (a, b, tol, texto) => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b})`);
const foto = (m) => ({
  cod: m.pinturaCor ? Buffer.from(m.pinturaCor.codigos).toString('hex') : null, ini: m.pinturaCor ? [...m.pinturaCor.inicio].join() : null,
  ext: m.objetos.map((o) => [o.extrusora, ...o.partes.map((p) => p.extrusora)]), fil: JSON.stringify(m.filamentos), apagada: !!m.pinturaApagada,
});

test('corpo: a peça troca de filamento, as outras cores ficam e desfazer volta exato', () => {
  const m = cubo();
  bolinha(m, 12, 12, 5, 2);
  bolinha(m, 28, 28, 5, 3);
  const antes = foto(m), a = areas(m);
  const r = trocarCor.aplicar(m, { de: 1, para: 4, partes: [0] }, { guardarVolta: true });
  assert.deepEqual(filamentos(m), [4]);
  assert.equal(r.mudaram, 0, 'não precisa pintar o corpo');
  const d = areas(m);
  assert.equal(d[1], 0);
  perto(d[4], a[1], 1e-3, 'o corpo');
  perto(d[2], a[2], 1e-6, 'a bolinha 2');
  perto(d[3], a[3], 1e-6, 'a bolinha 3');
  trocarCor.desfazer(m, {}, r.volta);
  assert.deepEqual(foto(m), antes);
});

test('pintura: a cor vira outra; na cor do corpo a pintura sai; trocar o corpo por uma cor pintada junta as duas', () => {
  const m = cubo();
  bolinha(m, 12, 12, 5, 2);
  bolinha(m, 28, 28, 5, 3);
  const a = areas(m), antes = foto(m);
  const r = trocarCor.aplicar(m, { de: 2, para: 3, partes: [0] }, { guardarVolta: true });
  perto(areas(m)[3], a[2] + a[3], 1e-6, 'as duas bolinhas na cor 3');
  assert.equal(trocarCor.aplicar(m, { de: 2, para: 4, partes: [0] }).nada, true, 'a cor 2 não existe mais');
  trocarCor.desfazer(m, {}, r.volta);
  assert.deepEqual(foto(m), antes);
  const r2 = trocarCor.aplicar(m, { de: 1, para: 2, partes: [0] }, { guardarVolta: true });
  assert.deepEqual(filamentos(m), [2]);
  perto(areas(m)[2], 9600 - a[3], 1e-2, 'corpo e bolinha 2 juntos');
  assert.deepEqual(m.pinturaCor.resumo.estados, [3], 'só a bolinha 3 continua pintada');
  trocarCor.desfazer(m, {}, r2.volta);
  assert.deepEqual(foto(m), antes);
  trocarCor.aplicar(m, { de: 2, para: 1, partes: [0] });
  trocarCor.aplicar(m, { de: 3, para: 1, partes: [0] });
  assert.equal(m.pinturaCor, null, 'tudo na cor do corpo: sem pintura');
  assert.equal(trocarCor.aplicar(m, { de: 1, para: 1, partes: [0] }).nada, true);
  assert.throws(() => trocarCor.aplicar(m, { de: 1, para: 2, partes: [7] }), /não existe/);
});

test('na seleção: só muda dentro dela', () => {
  const m = cubo();
  bolinha(m, 12, 12, 5, 2);
  bolinha(m, 28, 28, 5, 3);
  const ctx = criarContexto(m), a = areas(m);
  const face = varinha(m, ctx, 2, { modo: 'angulo', angulo: 30 });
  const alvo = combinar(varinha(m, ctx, 2, { modo: 'cor', cor: 1, contiguo: false }), inverter(face), 'tirar', m);
  baldeCor.aplicar(m, { alvo: compactar(alvo), filamento: 4, alcance: 'selecao' });
  const d = areas(m);
  perto(d[4], 1600 - a[2] - a[3], 1e-2, 'a face de cima, fora as bolinhas');
  perto(d[1], 8000, 1e-2, 'o resto do corpo');
  perto(d[2], a[2], 1e-6, 'a bolinha 2 ficou');
});

test('modelo colorido: o corpo na cor do modelo não muda; a pintura e o corpo num filamento definido, sim', () => {
  const m = cubo();
  m.corSuave = new Uint8Array(12 * 9).fill(120);
  bolinha(m, 12, 12, 5, 2);
  const antes = foto(m);
  assert.equal(trocarCor.aplicar(m, { de: 1, para: 3, partes: [0] }).nada, true);
  const r = trocarCor.aplicar(m, { de: 2, para: 3, partes: [0] }, { guardarVolta: true });
  assert.deepEqual(m.pinturaCor.resumo.estados, [3]);
  assert.ok(r.remendo.length > 0);
  trocarCor.desfazer(m, {}, r.volta);
  assert.deepEqual(foto(m), antes);
  m.filamentos[0] = { ...m.filamentos[0], definido: true };
  trocarCor.aplicar(m, { de: 1, para: 3, partes: [0] });
  assert.deepEqual(filamentos(m), [1], 'o filamento do corpo fica');
  assert.deepEqual(m.pinturaCor.resumo.estados, [2, 3]);
  perto(areas(m)[2] + areas(m)[3], 9600, 1e-2, 'tudo pintado');
});

test('smile: azul e branco trocados no modelo todo, 3MF ida e volta', async () => {
  const m = await ler3mf(readFileSync(SMILE), JSZip);
  const partes = todasAsPartes(m).map((_, k) => k), antes = foto(m), a = areas(m);
  const usadas = a.map((x, e) => [x, e]).filter(([x, e]) => e > 0 && x > 1).sort((x, y) => y[0] - x[0]).map(([, e]) => e);
  assert.ok(usadas.length >= 2, `cores: ${usadas}`);
  const [de, outra] = usadas, para = [1, 2, 3, 4, 5].find((n) => !usadas.includes(n));
  const t0 = performance.now();
  const r = trocarCor.aplicar(m, { de, para, partes }, { guardarVolta: true });
  assert.ok(performance.now() - t0 < 3000, 'rápido');
  const d = areas(m);
  assert.ok(d[de] < 1e-6, 'a cor antiga some');
  perto(d[para], a[de], a[de] * 1e-6 + 1e-3, 'a área passou inteira para a nova');
  perto(d[outra], a[outra], a[outra] * 1e-6 + 1e-3, 'a outra cor ficou');
  const g = await gravar3mf(m);
  const volta = await ler3mf(Buffer.concat(g.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))), JSZip);
  areas(volta).forEach((x, e) => perto(x, d[e], d[e] * 1e-4 + 1e-2, `3MF, cor ${e}`));
  trocarCor.desfazer(m, {}, r.volta);
  assert.deepEqual(foto(m), antes, 'desfazer volta letra por letra');
});
