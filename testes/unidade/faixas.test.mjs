// Etapa 2.8a: achar as bordas retas entre cores (listras) e endireitar a pintura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { acharFaixas, bordasParaReceita } from '../../js/oficina/nucleo/faixas.js';
import { endireitarMalha } from '../../js/oficina/ops/endireitar.js';
import { criarContexto, corPrincipal } from '../../js/oficina/nucleo/selecao.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

const MODELOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos');
const CAMISA = join(MODELOS, 'tripo_convert_22b41b5c_fatiador.3mf');

/** Cano listrado: filamento 1 (sem pintura) com uma listra pintada no filamento 2
 *  entre duas bordas onduladas (como a pintura de um gerador de IA). */
function canoListrado() {
  const geo = cilindro(15, 40, 120, 100);
  return pintada(geo, (x, y, z) => {
    const a = Math.atan2(y, x);
    const de = 12 + 1.5 * Math.sin(3 * a), ate = 26 + 1.2 * Math.sin(2 * a + 1);
    return z > de && z < ate ? 2 : 0;
  });
}

/** Cor (filamento) de cada triângulo, pela maior parte da pintura. */
function cores(m) {
  const n = m.indices.length / 3, c = new Uint8Array(n);
  for (let t = 0; t < n; t++) c[t] = corPrincipal(m.pinturaCor, t, 1);
  return c;
}

const plano = (b) => b.alinhada || b.livre;

test('acha as duas bordas onduladas da listra, retas no eixo Z, e sugere as duas', () => {
  const m = canoListrado();
  const r = acharFaixas(m, 0);
  const z = r.bordas.filter((b) => plano(b).eixo === 'z').sort((a, b) => plano(a).altura - plano(b).altura);
  assert.equal(z.length, 2, JSON.stringify(r.bordas.map((b) => [b.cores, plano(b).altura, plano(b).eixo])));
  assert.ok(Math.abs(plano(z[0]).altura - 12) < 1, `primeira borda perto de Z 12 (${plano(z[0]).altura})`);
  assert.ok(Math.abs(plano(z[1]).altura - 26) < 1, `segunda borda perto de Z 26 (${plano(z[1]).altura})`);
  assert.ok(z.every((b) => b.sugerida), 'as duas bordas vêm marcadas');
  assert.ok(plano(z[0]).ondula > 0.8, `antes ondula (${plano(z[0]).ondula} mm)`);
  assert.ok(plano(z[0]).faixa >= plano(z[0]).maximo, 'a faixa de endireitar cobre a onda');
});

test('endireitar: a borda fica reta, as outras cores não mudam longe da borda', () => {
  const m = canoListrado();
  const antes = cores(m);
  const r = acharFaixas(m, 0);
  const marcadas = new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id));
  const bordas = bordasParaReceita(r, { marcadas });
  const info = endireitarMalha(m, { objeto: 0, bordas });
  assert.ok(info.triangulos > 0 && info.bordas === bordas.length, JSON.stringify(info));

  const r2 = acharFaixas(m, 0);
  const z = r2.bordas.filter((b) => plano(b).eixo === 'z').sort((a, b) => plano(a).altura - plano(b).altura);
  assert.equal(z.length, 2);
  for (const b of z) assert.ok(plano(b).ondula < 0.4, `depois quase reta (${plano(b).ondula} mm)`);

  // longe das bordas (fora da faixa de endireitar) nada muda; só existem as duas cores
  const depois = cores(m), P = m.posicoes, I = m.indices;
  let mudouLonge = 0;
  for (let t = 0; t < depois.length; t++) {
    const zc = (P[I[t * 3] * 3 + 2] + P[I[t * 3 + 1] * 3 + 2] + P[I[t * 3 + 2] * 3 + 2]) / 3;
    const perto = Math.abs(zc - 12) < 4 || Math.abs(zc - 26) < 4;
    if (!perto && depois[t] !== antes[t]) mudouLonge++;
    assert.ok(depois[t] === 1 || depois[t] === 2, 'só as cores que já existiam');
  }
  assert.equal(mudouLonge, 0, 'nada muda longe das bordas');
  // a listra ficou entre as duas alturas
  for (let t = 0; t < depois.length; t++) {
    const zs = [0, 1, 2].map((k) => P[I[t * 3 + k] * 3 + 2]);
    if (Math.min(...zs) > plano(z[0]).altura + 0.5 && Math.max(...zs) < plano(z[1]).altura - 0.5) assert.equal(depois[t], 2);
    if (Math.max(...zs) < plano(z[0]).altura - 0.5) assert.equal(depois[t], 1);
  }
});

test('deslocar move a borda (receita guarda a altura nova) e a pintura segue', () => {
  const m = canoListrado();
  const r = acharFaixas(m, 0);
  const b0 = r.bordas.filter((b) => plano(b).eixo === 'z').sort((a, b) => plano(a).altura - plano(b).altura)[0];
  const bordas = bordasParaReceita(r, { marcadas: new Set([b0.id]), deslocar: { [b0.id]: 1 } });
  endireitarMalha(m, { objeto: 0, bordas });
  const r2 = acharFaixas(m, 0);
  const novo = r2.bordas.filter((b) => plano(b).eixo === 'z').sort((a, b) => plano(a).altura - plano(b).altura)[0];
  assert.ok(Math.abs(plano(novo).altura - (plano(b0).altura + 1)) < 0.3, `${plano(novo).altura} ≈ ${plano(b0).altura + 1}`);
});

test('a operação "endireitar" está registrada e roda pela ficha (receita refeita igual)', async () => {
  await carregarOperacoes(['endireitar']);
  const op = operacaoPronta('endireitar');
  const m = canoListrado();
  const r = acharFaixas(m, 0);
  const bordas = bordasParaReceita(r, { marcadas: new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id)) });
  const res = op.aplicar(m, { objeto: 0, bordas, nome: 'Perna' });
  assert.equal(res.tela, 'refazer');
  assert.ok(op.rotulo({ objeto: 0, bordas, nome: 'Perna' }).includes('2 bordas'));
  // refazer do começo (histórico de receitas) dá o mesmo resultado
  const outra = canoListrado();
  op.aplicar(outra, { objeto: 0, bordas, nome: 'Perna' });
  assert.deepEqual(Array.from(outra.pinturaCor.codigos), Array.from(m.pinturaCor.codigos));
  // sem pintura: erro claro
  const lisa = canoListrado();
  lisa.pinturaCor = null;
  assert.throws(() => op.aplicar(lisa, { objeto: 0, bordas }), /pintura/);
});

test('camisa do Tripo: acha as 4 listras do tronco, endireita e o 3MF regrava', { skip: !existsSync(CAMISA) && 'sem o arquivo' }, async () => {
  const m = await ler3mf(readFileSync(CAMISA), JSZip);
  const io = m.objetos.findIndex((o) => o.nome === 'tripo_part_0');
  assert.ok(io >= 0);
  const ctx = criarContexto(m);
  const r = acharFaixas(m, io, { ctx });
  const alturas = r.bordas.filter((b) => b.sugerida && plano(b).eixo === 'z').map((b) => plano(b).altura).sort((a, b) => a - b);
  for (const esperado of [10.8, 21.1, 34.6, 44.1]) {
    assert.ok(alturas.some((h) => Math.abs(h - esperado) < 0.6), `borda em Z ${esperado} (achou ${alturas.join(', ')})`);
  }
  const marcadas = new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id));
  const bordas = bordasParaReceita(r, { marcadas });
  const outras = m.objetos.map((o, i) => i).filter((i) => i !== io);
  const antesOutras = outras.map((i) => { const o = m.objetos[i]; return Array.from(m.pinturaCor.inicio.subarray(o.primeiroTriangulo, o.primeiroTriangulo + o.numTriangulos + 1)).map((v, k, a) => (k ? v - a[k - 1] : 0)).join(','); });
  endireitarMalha(m, { objeto: io, bordas }, { viz: ctx.viz });
  const r2 = acharFaixas(m, io, { ctx });
  for (const esperado of [10.8, 21.1, 34.6, 44.1]) {
    const b = r2.bordas.find((x) => plano(x).eixo === 'z' && Math.abs(plano(x).altura - esperado) < 0.6);
    assert.ok(b, `continua a borda em Z ${esperado}`);
    assert.ok(plano(b).ondula < 0.3, `Z ${esperado} ficou reta (${plano(b).ondula} mm)`);
    assert.ok(b.comprimento > 250, `Z ${esperado} dá a volta inteira (${b.comprimento} mm)`);
  }
  // as outras peças não mudam (tamanho da pintura de cada triângulo)
  const depoisOutras = outras.map((i) => { const o = m.objetos[i]; return Array.from(m.pinturaCor.inicio.subarray(o.primeiroTriangulo, o.primeiroTriangulo + o.numTriangulos + 1)).map((v, k, a) => (k ? v - a[k - 1] : 0)).join(','); });
  assert.deepEqual(depoisOutras, antesOutras);
  // regrava o 3MF e relê com a pintura nova
  const g = await gravar3mf(m);
  const buf = Buffer.concat(g.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
  const lida = await ler3mf(buf, JSZip);
  const r3 = acharFaixas(lida, lida.objetos.findIndex((o) => o.nome === 'tripo_part_0'));
  const b = r3.bordas.find((x) => plano(x).eixo === 'z' && Math.abs(plano(x).altura - 21.1) < 0.6);
  assert.ok(b && plano(b).ondula < 0.3, 'depois de reler continua reta');
});
