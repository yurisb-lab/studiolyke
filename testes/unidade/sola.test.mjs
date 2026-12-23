// Etapa 3.3c — desenho da sola em cor: no Pôr de pé, o que o corte apagaria embaixo (as cores
// ou o relevo) é pintado na face lisa. A forma da peça não muda por causa da pintura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { parteEspelhada } from '../../js/base/pintura.js';
import { pedacos } from '../../js/base/io/pintura-bambu.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { analisarApoio } from '../../js/oficina/nucleo/corte.js';
import { lerSola, analisarSola } from '../../js/oficina/nucleo/sola.js';
import { aplicarReceitas, operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { solado, listra, comSulcos } from '../modelos-sola.mjs';

registrarBiblioteca('earcut', earcut);
await carregarTodas();

/** A pintura da face de baixo: aoPedaco(cor, centro, área). */
function faceDeBaixo(m, aoPedaco) {
  const P = m.posicoes, I = m.indices, c = m.pinturaCor;
  for (const o of m.objetos) for (const pt of o.partes) {
    const [b, d] = parteEspelhada(o, pt) ? [2, 1] : [1, 2];
    for (let t = pt.primeiroTriangulo; t < pt.primeiroTriangulo + pt.numTriangulos; t++) {
      const q = [0, b, d].map((e) => Array.from(P.slice(I[t * 3 + e] * 3, I[t * 3 + e] * 3 + 3)));
      if (q.some((x) => x[2] > 1e-6)) continue;
      const um = (e, ax, ay, az, bx, by, bz, cx, cy) => aoPedaco(e, [(ax + bx + cx) / 3, (ay + by + cy) / 3], Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2);
      if (c && c.inicio[t + 1] > c.inicio[t]) pedacos(c.codigos, c.inicio[t], c.inicio[t + 1], ...q, um);
      else um(0, ...q[0], ...q[1], ...q[2]);
    }
  }
}
/** Área da face por cor e quanto dela está na cor errada (esperada(x, y) → cor). */
function conferirFace(m, esperada) {
  const areas = {}; let errada = 0, total = 0;
  faceDeBaixo(m, (e, [x, y], a) => { areas[e] = (areas[e] || 0) + a; total += a; if (esperada(x, y) !== e) errada += a; });
  return { areas, errada, total };
}
const pe = (extra) => ({ objeto: 0, normal: [0, 0, -1], corte: 1, nome: 'Tênis', ...extra });

test('sulcos: a face lisa ganha o filamento escolhido no lugar deles', () => {
  const m = solado(comSulcos());
  const a = analisarApoio(m, 0, { corte: 1 });
  const s = analisarSola(lerSola(m, 0, { normal: a.normal, nivel: a.s - 1 }), 1);
  assert.equal(s.relevo.parte, 'fundo', JSON.stringify(s.relevo));
  assert.ok(!s.temCores);
  const r = operacao('por-de-pe').aplicar(m, pe({ sola: { tipo: 'relevo', parte: 'fundo', filamento: 2 } }));
  const f = conferirFace(m, (x, y) => (listra(x) && y > 2 && y < 22 ? 2 : 0));
  assert.ok(Math.abs(f.total - 40 * 24) < 0.5, `a face é lisa e inteira (${f.total})`);
  assert.ok(Math.abs(f.areas[2] - 5 * 3 * 20) < 25, `área pintada ${f.areas[2]}`);
  assert.ok(f.errada < 40, `fora do lugar: ${f.errada} mm²`); // (a parede do sulco cai num passo de 0,25 mm)
  assert.ok(Math.abs(r.info.areaSola - f.areas[2]) < 0.01);
  assert.deepEqual(r.info.avisos, []);
});

test('a pintura não muda a forma: mesmos triângulos com e sem o desenho', () => {
  const a = solado(comSulcos()), b = solado(comSulcos());
  operacao('por-de-pe').aplicar(a, pe());
  operacao('por-de-pe').aplicar(b, pe({ sola: { tipo: 'relevo', parte: 'fundo', filamento: 2 } }));
  assert.equal(a.pinturaCor, null, 'receita antiga: face lisa, sem pintura');
  assert.deepEqual(a.indices, b.indices);
  assert.deepEqual(a.posicoes, b.posicoes);
});

test('letra que salta: a parte "alto" pinta a letra, e não a sola em volta', () => {
  const letra = (x, y) => (x > 15 && x < 18 && y > 5 && y < 19) || (x > 15 && x < 25 && y > 16 && y < 19); // um "L"
  const m = solado((x, y) => (letra(x, y) ? 0 : 0.5));
  const s = analisarSola(lerSola(m, 0, { normal: [0, 0, -1], nivel: -1 }), 1);
  assert.equal(s.relevo.parte, 'alto', JSON.stringify(s.relevo));
  operacao('por-de-pe').aplicar(m, pe({ sola: { tipo: 'relevo', parte: 'alto', filamento: 3 } }));
  const f = conferirFace(m, (x, y) => (letra(x, y) ? 3 : 0));
  assert.ok(f.areas[3] > 50 && f.areas[3] < 85 && f.errada < 15, JSON.stringify(f));
});

test('cores: a face lisa fica com as cores que a sola tinha, também com a peça inclinada', () => {
  const pinta = (x, y) => (Math.hypot(x - 20, y - 12) < 6 ? 2 : x < 8 ? 3 : 0);
  const m = solado(() => 0, { cor: pinta });
  assert.ok(analisarSola(lerSola(m, 0, { normal: [0, 0, -1], nivel: -1 }), 1).temCores);
  operacao('por-de-pe').aplicar(m, pe({ sola: { tipo: 'cores' } }));
  const f = conferirFace(m, pinta);
  assert.ok(Math.abs(f.areas[2] - Math.PI * 36) < 6 && Math.abs(f.areas[3] - 8 * 24) < 4 && f.errada < 12, JSON.stringify(f));
  // inclinada 10°: nivela, corta e o desenho continua do mesmo tamanho
  const g = solado(() => 0, { cor: pinta }), c = Math.cos(Math.PI / 18), sn = Math.sin(Math.PI / 18);
  for (let k = 0; k < g.posicoes.length; k += 3) { const x = g.posicoes[k], z = g.posicoes[k + 2]; g.posicoes[k] = c * x + sn * z; g.posicoes[k + 2] = -sn * x + c * z; }
  operacao('por-de-pe').aplicar(g, pe({ normal: [-sn, 0, -c], sola: { tipo: 'cores' } }));
  const h = conferirFace(g, () => 0);
  assert.ok(Math.abs(h.areas[2] - f.areas[2]) < 3 && Math.abs(h.areas[3] - f.areas[3]) < 3, JSON.stringify([f.areas, h.areas]));
});

test('sulco pintado quase da fundura do corte: o fundo dele não perde a cor', () => {
  const m = solado(comSulcos(0.6), { cor: (x, y) => (listra(x) && y > 2 && y < 22 ? 2 : 3) });
  operacao('por-de-pe').aplicar(m, pe({ corte: 0.58, sola: { tipo: 'relevo', parte: 'alto', filamento: 1 } }));
  // o fundo do sulco (z = 0,02) não foi cortado: continua vermelho
  let vermelho = 0, outro = 0;
  const P = m.posicoes, I = m.indices, c = m.pinturaCor;
  for (let t = 0; t < I.length / 3; t++) {
    const k = [0, 1, 2].map((e) => I[t * 3 + e] * 3);
    if (k.some((q) => Math.abs(P[q + 2] - 0.02) > 1e-6)) continue;
    if (c.inicio[t + 1] - c.inicio[t] === 1 && c.codigos[c.inicio[t]] >> 2 === 2) vermelho++; else outro++;
  }
  assert.ok(vermelho > 1000 && outro < vermelho * 0.03, `${vermelho} vermelhos, ${outro} trocados`); // (a borda do sulco era azul)
});

test('peça espelhada: o desenho sai no lugar certo', () => {
  const pinta = (x) => (x < 8 ? 3 : 0);
  const m = solado(() => 0, { cor: pinta });
  operacao('transformar').aplicar(m, { objetos: [0], matriz: [-1, 0, 0, 0, 1, 0, 0, 0, 1, 40, 0, 0] });
  assert.ok(parteEspelhada(m.objetos[0], m.objetos[0].partes[0]));
  operacao('por-de-pe').aplicar(m, pe({ sola: { tipo: 'cores' } }));
  let maior = -Infinity; // (a peça foi para o centro da mesa)
  for (let k = 0; k < m.posicoes.length; k += 3) maior = Math.max(maior, m.posicoes[k]);
  const f = conferirFace(m, (x) => (x > maior - 8 ? 3 : 0));
  assert.ok(Math.abs(f.areas[3] - 192) < 4 && f.errada < 6, JSON.stringify(f));
});

test('sola arredondada, pé estreito e sulco mais fundo que o corte não viram desenho', () => {
  const ver = (altura, op) => { const m = solado(altura, op); return analisarSola(lerSola(m, 0, { normal: [0, 0, -1], nivel: -1 }), 1).relevo; };
  const vazio = { fundo: 0, alto: 0, parte: null };
  assert.deepEqual(ver((x, y) => ((x - 20) ** 2 + (y - 12) ** 2) / 150), vazio, 'bola');
  const beirada = (r) => (x, y) => { const d = Math.min(x, 40 - x, y, 6 - y); return d < r ? r - Math.sqrt(r * r - (r - d) ** 2) : 0; };
  for (const r of [0.8, 2]) assert.deepEqual(ver(beirada(r), { A: 6 }), vazio, `pé de 6 mm com a beirada de ${r} mm`);
  assert.deepEqual(ver(comSulcos(3)), vazio, 'sulco de 3 mm com corte de 1 mm: continua sulco');
});

test('sem desenho para pintar: avisa e a face fica lisa', () => {
  const m = solado(() => 0);
  const r = operacao('por-de-pe').aplicar(m, pe({ sola: { tipo: 'relevo', parte: 'fundo', filamento: 2 } }));
  assert.equal(m.pinturaCor, null);
  assert.match(r.info.avisos.join(' '), /Não achei desenho/);
});

test('refazer dá igual, e o 3MF guarda o desenho', async () => {
  const receita = { tipo: 'por-de-pe', params: pe({ sola: { tipo: 'relevo', parte: 'fundo', filamento: 2 } }) };
  const a = solado(comSulcos()), b = solado(comSulcos());
  aplicarReceitas(a, [receita]);
  aplicarReceitas(b, [JSON.parse(JSON.stringify(receita))]);
  assert.deepEqual(a.pinturaCor.codigos, b.pinturaCor.codigos);
  const modeloProjeto = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url), 'utf8'));
  const g = await gravar3mf(a, { modeloProjeto });
  const volta = await ler3mf(new Blob(g.pedacos), JSZip);
  assert.deepEqual(volta.pinturaCor.codigos, a.pinturaCor.codigos);
});
