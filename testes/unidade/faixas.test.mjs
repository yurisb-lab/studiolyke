// Etapa 2.8a: achar as bordas retas entre cores (listras) e endireitar a pintura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { ler3mf } from '../../js/base/io/3mf.js';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { acharFaixas, bordasParaReceita, bordasDoFatiar } from '../../js/oficina/nucleo/faixas.js';
import { endireitarMalha } from '../../js/oficina/ops/endireitar.js';
import { criarContexto, corPrincipal } from '../../js/oficina/nucleo/selecao.js';
import { carregarOperacoes, operacaoPronta } from '../../js/oficina/operacoes.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

registrarBiblioteca('earcut', earcut);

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

// ---------- 2.8b: fatiar nas faixas ----------

/** Receita do fatiar como o painel monta (todas as bordas sugeridas que viram corte). */
function receitaFatiar(m, io, r, extra = {}) {
  const marcadas = new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id));
  const { cortar } = bordasDoFatiar(r, { marcadas });
  const planos = bordasParaReceita(r, { marcadas: cortar }).map((b) => ({
    origem: b.origem, normal: b.normal, ponto: b.ponto, cores: b.cores, faixa: b.faixa,
    limite: { ponto: b.limite || b.ponto, lado: 1 },
  }));
  return {
    planos, objetos: [io], posicao: 'deitada',
    biscoito: { comprimento: 'auto', espessura: 3, quantos: 'auto', folga: 0.15 },
    caber: { deitadas: false, numeros: true, jeitos: [] }, faixas: true, nome: 'Perna em faixas', ...extra,
  };
}

function fechada(m, o) {
  const ar = new Map();
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    for (let k = 0; k < 3; k++) {
      const a = m.indices[t * 3 + k], b = m.indices[t * 3 + (k + 1) % 3];
      const ch = a < b ? `${a},${b}` : `${b},${a}`;
      const x = ar.get(ch) || [0, 0];
      x[0]++; x[1] += a < b ? 1 : -1;
      ar.set(ch, x);
    }
  }
  for (const [, x] of ar) if (x[0] !== 2 || x[1] !== 0) return false;
  return true;
}

/** Área de cada filamento (pela pintura e pelo filamento da parte) de um objeto. */
function areaPorFilamento(m, o) {
  const fil = o.extrusora, P = m.posicoes, I = m.indices, r = new Map();
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const k = corPrincipal(m.pinturaCor, t, fil);
    r.set(k, (r.get(k) || 0) + area);
  }
  return r;
}

test('fatiar nas faixas: 3 peças fechadas, cada uma no filamento da cor dela, com biscoitos', async () => {
  await carregarOperacoes(['cortar']);
  const op = operacaoPronta('cortar');
  const m = canoListrado();
  const r = acharFaixas(m, 0);
  const p = receitaFatiar(m, 0, r);
  assert.equal(p.planos.length, 2);
  const res = op.aplicar(m, p);
  const info = res.info;
  const pecas = m.objetos.filter((o) => !/Biscoito|Pino/.test(o.nome));
  assert.equal(pecas.length, 3, m.objetos.map((o) => o.nome).join(', '));
  assert.ok(pecas.every((o) => fechada(m, o)), 'todas fechadas');
  assert.ok(m.objetos.every((o) => fechada(m, o)), 'os conectores também');
  assert.deepEqual(info.pecas.map((x) => x.filamento).sort(), [1, 1, 2], JSON.stringify(info.pecas));
  assert.ok(info.biscoitos + info.pinos >= 2, `encaixes nas 2 emendas (${info.biscoitos} biscoitos, ${info.pinos} pinos)`);
  assert.equal(info.cores.length, 3);
  // cada fatia é (quase) só da cor dela: a ondinha da outra cor foi limpa no corte
  for (const o of pecas) {
    const areas = areaPorFilamento(m, o);
    let total = 0;
    for (const [, a] of areas) total += a;
    assert.ok((areas.get(o.extrusora) || 0) / total > 0.995, `"${o.nome}" na cor ${o.extrusora}: ${JSON.stringify([...areas])}`);
    assert.equal(o.partes[0].extrusora || o.extrusora, o.extrusora);
  }
  assert.ok(info.cores.some((c) => c.limpos > 0), 'a pintura ondulada perto do corte foi limpa');
  assert.ok(/3 faixas|faixas/.test(op.rotulo(p)), op.rotulo(p));
});

test('fatiar nas faixas: o 3MF regrava com o filamento de cada fatia', async () => {
  await carregarOperacoes(['cortar']);
  const op = operacaoPronta('cortar');
  const m = canoListrado();
  op.aplicar(m, receitaFatiar(m, 0, acharFaixas(m, 0)));
  const g = await gravar3mf(m);
  const lida = await ler3mf(Buffer.concat(g.pedacos.map((x) => Buffer.from(x.buffer, x.byteOffset, x.length))), JSZip);
  const fils = (mm) => mm.objetos.filter((o) => !/Biscoito|Pino/.test(o.nome)).map((o) => `${o.nome}:${o.partes[0].extrusora || o.extrusora}`).sort();
  assert.deepEqual(fils(lida), fils(m));
});

test('fatiar sem pintura: erro claro', async () => {
  await carregarOperacoes(['cortar']);
  const op = operacaoPronta('cortar');
  const m = canoListrado();
  const p = receitaFatiar(m, 0, acharFaixas(m, 0));
  m.pinturaCor = null;
  assert.throws(() => op.aplicar(m, p), /pintura/);
});

test('listra estreita (menos de 5 mm) não vira corte: fica pintada', () => {
  const geo = cilindro(15, 40, 120, 100);
  const m = pintada(geo, (x, y, z) => (z > 12 && z < 15 ? 2 : z > 25 ? 2 : 0));
  const r = acharFaixas(m, 0);
  const marcadas = new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id));
  const { cortar, finas } = bordasDoFatiar(r, { marcadas });
  const altura = (id) => plano(r.bordas.find((b) => b.id === id)).altura;
  assert.equal(finas.size, 2, `as duas bordas da listra de 3 mm (${[...finas].map(altura)})`);
  assert.equal(cortar.size, 1);
  assert.ok(Math.abs(altura([...cortar][0]) - 25) < 1);
});

test('o automático avisa das listras e oferece fatiar', async () => {
  const { analisarAutomatico } = await import('../../js/oficina/nucleo/automatico.js');
  const r = analisarAutomatico(canoListrado(), {});
  assert.equal(r.listras.length, 1);
  assert.equal(r.listras[0].cortes, 2);
});
