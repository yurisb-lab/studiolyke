// Bloco 3.4a: medidor de purga (trocas de cor, gramas e altura).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { ajustesDaPurga, contarPurga, coresPorCamada, medirPurga, porAltura, PURGA_PADRAO } from '../../js/oficina/nucleo/purga.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

const MODELOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'modelos');
const aj = ajustesDaPurga({ layer_height: '0.2' });
const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≠ ${b} (± ${tol})`);

test('a ordem das cores é a mais barata: n cores em toda camada = n − 1 trocas por camada', () => {
  const duas = new Uint32Array(100).fill(0b110), tres = new Uint32Array(100).fill(0b1110);
  assert.equal(contarPurga(duas, aj).trocas, 100);
  assert.equal(contarPurga(tres, aj).trocas, 200);
  perto(contarPurga(duas, aj).volume, 100 * PURGA_PADRAO, 1e-6);
  assert.equal(contarPurga(new Uint32Array(50).fill(0b10), aj).trocas, 0);
  assert.equal(contarPurga(new Uint32Array(0), aj).trocas, 0);
  // uma cor em cada altura: troca só onde muda
  assert.equal(contarPurga(Uint32Array.from([2, 2, 4, 4, 0, 2]), aj).trocas, 2);
});

test('usa a tabela do projeto, nas duas direções, e o multiplicador', () => {
  // 1→2 custa 100, 2→1 custa 500
  const t = ajustesDaPurga({ flush_volumes_matrix: ['0', '100', '500', '0'], flush_multiplier: ['1'] });
  perto(contarPurga(Uint32Array.from([0b110]), t).volume, 100, 1e-9, 'uma camada: começa pela cor que troca barato');
  perto(contarPurga(Uint32Array.from([0b110, 0b110]), t).volume, 600, 1e-9);
  perto(contarPurga(Uint32Array.from([0b10, 0b100]), ajustesDaPurga({ flush_volumes_matrix: ['0', '100', '500', '0'], flush_multiplier: '0.5' })).volume, 50, 1e-9);
  assert.equal(t.volume(1, 3), PURGA_PADRAO, 'par fora da tabela');
  const torta = ajustesDaPurga({ flush_volumes_matrix: ['0', 'x', '1'] });
  assert.equal(torta.volume(1, 2), PURGA_PADRAO, 'tabela estragada não derruba a conta');
});

test('conferida contra a força bruta', () => {
  let semente = 7; const rnd = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  const M = Array.from({ length: 16 }, (_, i) => (i % 5 ? String(Math.round(100 + 500 * rnd())) : '0'));
  const t = ajustesDaPurga({ flush_volumes_matrix: M });
  const perm = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => perm([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])));
  for (let v = 0; v < 20; v++) {
    const usa = Uint32Array.from({ length: 4 }, () => (1 + Math.floor(rnd() * 15)) << 1);
    const cam = [...usa].map((m) => perm([1, 2, 3, 4].filter((f) => m & (1 << f))));
    let melhor = Infinity;
    const anda = (k, ult, s) => { if (s >= melhor) return; if (k === 4) { melhor = s; return; } for (const p of cam[k]) { let x = s, u = ult; for (const c of p) { if (u) x += t.volume(u, c); u = c; } anda(k + 1, u, x); } };
    anda(0, 0, 0);
    const r = contarPurga(usa, t);
    perto(r.volume, melhor, 1e-6);
    perto(r.camadas.reduce((s, c) => s + c.volume, 0), r.volume, 1e-6, 'soma das camadas');
    assert.equal(r.camadas.reduce((s, c) => s + c.trocas, 0), r.trocas);
  }
});

test('cano com listra: cores certas em cada altura; listra ondulada troca só na onda', () => {
  const reto = pintada(cilindro(15, 40, 96, 80), (x, y, z) => (z > 10 && z < 20 ? 2 : 0));
  const c = coresPorCamada(reto, 0, aj);
  assert.equal(c.usa.length, 200);
  assert.equal(c.usa[20], 0b10); assert.equal(c.usa[75], 0b100); assert.equal(c.usa[150], 0b10);
  const r = medirPurga(reto);
  assert.ok(r.trocas >= 2 && r.trocas <= 6, `${r.trocas}`);
  // metade da frente de outra cor: troca em toda camada
  const meio = medirPurga(pintada(cilindro(15, 40, 96, 80), (x, y) => (y < 0 ? 2 : 0)));
  perto(meio.trocas, 200, 3); assert.equal(meio.placas.length, 1);
  perto(meio.gramas, (200 * PURGA_PADRAO * 1.24) / 1000, 1.5);
  // de lado, a peça de 30 mm tem menos camadas
  const lado = coresPorCamada(pintada(cilindro(15, 40, 96, 80), (x, y) => (y < 0 ? 2 : 0)), 0, aj, [0, 1, 0]);
  assert.equal(lado.usa.length, 150);
  assert.ok(contarPurga(lado.usa, aj).trocas <= 4, 'deitado, cada cor fica na sua altura');
});

test('tampa pintada por cima ocupa algumas camadas; pingo de tinta não conta', () => {
  const tampa = pintada(cilindro(15, 40, 96, 80), (x, y, z) => (z > 39.99 ? 2 : 0)), c = coresPorCamada(tampa, 0, aj);
  assert.ok(c.usa[199] & 4 && c.usa[196] & 4); assert.equal(c.usa[190], 2);
  assert.ok(medirPurga(tampa).trocas <= 6);
});

test('por altura: a soma bate e a faixa mais cara é a da pintura', () => {
  const m = pintada(cilindro(15, 60, 96, 120), (x, y, z) => (y < 0 && z > 30 && z < 40 ? 2 : 0));
  const r = medirPurga(m), a = r.placas[0].alturas;
  perto(a.faixas.reduce((s, f) => s + f.gramas, 0), r.gramas, 1e-6);
  assert.ok(a.cara.z0 >= 29 && a.cara.z1 <= 41, JSON.stringify(a.cara));
  assert.equal(porAltura({ camadas: [] }, aj, 10).cara, null);
  assert.equal(r.placas[0].cores[0].economia > 0.95 * r.gramas, true, 'sem uma das duas cores a purga some');
});

test('duas peças na mesma placa dividem as trocas; em placas separadas, somam', () => {
  const uma = pintada(cilindro(15, 40, 48, 40), (x, y) => (y < 0 ? 2 : 0));
  const n = uma.objetos[0].numTriangulos, m = { ...uma, objetos: [uma.objetos[0], { ...uma.objetos[0], nome: 'cópia' }] };
  const junto = medirPurga({ ...m, placas: [{ objetos: [0, 1] }] }), separado = medirPurga({ ...m, placas: [{ objetos: [0] }, { objetos: [1] }] });
  assert.ok(n > 0);
  assert.equal(separado.trocas, 2 * junto.trocas);
  assert.equal(junto.placas[0].pecas.length, 2);
  assert.equal(medirPurga({ ...m, objetos: m.objetos.map((o) => ({ ...o, imprimivel: false })) }).trocas, 0);
});

test('smile de verdade: usa a tabela e a camada do arquivo', { skip: !existsSync(join(MODELOS, 'boneco_smile_azul_branco.3mf')) }, async () => {
  const m = await ler3mf(readFileSync(join(MODELOS, 'boneco_smile_azul_branco.3mf')), JSZip);
  const t0 = performance.now(), r = medirPurga(m);
  assert.equal(r.camada, 0.16); assert.equal(r.doArquivo, true);
  assert.ok(r.trocas > 250 && r.trocas < 420, `${r.trocas} trocas`);
  assert.ok(r.gramas > 100 && r.gramas < 180, `${r.gramas} g`);
  assert.ok(performance.now() - t0 < 20000);
});
