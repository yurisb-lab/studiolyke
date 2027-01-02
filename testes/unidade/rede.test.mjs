// Etapa 1.14d: pedidos com limite de tempo e Cancelar, e a borda do relevo sem degrau falso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comLimite, ErroDemora, trazer, ErroNaoVeio } from '../../js/base/rede.js';
import { baixarOsm } from '../../js/mapas/osm.js';
import { montarGrade, ladrilhosDa, escolherZoom } from '../../js/mapas/terreno.js';
import { areaNoMundo } from '../../js/mapas/geo.js';

const nunca = () => new Promise(() => {}); // Wi-Fi conectado que não responde
const area = areaNoMundo([-3.872, -38.712], 12000, 1);

test('limite de tempo, Cancelar e resposta normal', async () => {
  assert.equal(await comLimite(1000, null, async () => 7), 7);
  await assert.rejects(comLimite(20, null, nunca), ErroDemora);
  const c = new AbortController();
  const p = comLimite(5000, c.signal, nunca);
  c.abort();
  await assert.rejects(p, { name: 'AbortError' });
  await assert.rejects(comLimite(5000, c.signal, async () => 1), { name: 'AbortError' }, 'já cancelado: nem começa');
  await assert.rejects(comLimite(1000, null, async () => { throw new Error('x'); }), /x/);
});

test('OpenStreetMap que não responde: tenta o outro servidor e depois desiste com o motivo', async () => {
  const tentativas = [];
  const ok = await baixarOsm(area, { limite: 20, enderecos: ['a', 'b'], aoTentar: (n, t) => tentativas.push(`${n}/${t}`),
    buscar: (u) => (u === 'a' ? nunca() : Promise.resolve({ ok: true, json: async () => ({ elements: [] }) })) });
  assert.deepEqual(tentativas, ['1/2', '2/2']);
  assert.deepEqual(ok.agua, []);
  await assert.rejects(baixarOsm(area, { limite: 20, enderecos: ['a', 'b'], buscar: nunca }), /demorou demais/);
  // a resposta começou e parou no meio
  await assert.rejects(baixarOsm(area, { limite: 20, enderecos: ['a'], buscar: async () => ({ ok: true, json: nunca }) }), /demorou demais/);
  const c = new AbortController();
  const visitados = [];
  const p = baixarOsm(area, { sinal: c.signal, enderecos: ['a', 'b'], buscar: (u) => { visitados.push(u); return nunca(); } });
  c.abort();
  await assert.rejects(p, { name: 'AbortError' });
  assert.deepEqual(visitados, ['a'], 'cancelou: não tenta o outro');
});

test('borda do relevo: terreno plano de 500 m fica plano em qualquer área (sem degrau falso)', () => {
  let s = 12345;
  const sorteio = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const plano = new Float32Array(256 * 256).fill(500);
  const conferir = (a, z, nome) => {
    const g = montarGrade(a, z, new Map(ladrilhosDa(a, z).map((t) => [`${t.i},${t.j}`, plano])));
    assert.ok(g.faltaram === 0 && g.min === 500 && g.max === 500, `${nome}: ${g.min} a ${g.max} m, faltaram ${g.faltaram}`);
  };
  for (let k = 0; k < 150; k++) {
    const a = areaNoMundo([-20 + sorteio() * 18, -60 + sorteio() * 22], 1500 + sorteio() * 40000, 1);
    conferir(a, escolherZoom(a), `área ${k}`);
  }
  // o caso ruim de propósito: as quatro bordas em cima da divisa dos ladrilhos
  const z = 12, n = 2 ** z;
  conferir({ x0: 1000 / n, x1: 1002.9999 / n, y0: 2000 / n, y1: 2002.9999 / n }, z, 'na divisa');
});

test('trazer: a internet pisca e a parte do app vem na tentativa seguinte', async () => {
  let n = 0;
  const r = await trazer(async () => { if (n++ < 2) throw new TypeError('Failed to fetch dynamically imported module: x.js'); return 'veio'; }, [1, 1]);
  assert.equal(r, 'veio');
  assert.equal(n, 3);
});

test('trazer: não veio de jeito nenhum, a mensagem é em português; outro erro sobe na hora', async () => {
  for (const m of ['Failed to fetch dynamically imported module: x.js', 'error loading dynamically imported module: x.js', 'Importing a module script failed.']) {
    await assert.rejects(trazer(async () => { throw new TypeError(m); }, [1]), (e) => e instanceof ErroNaoVeio && /internet/.test(e.message));
  }
  let n = 0;
  await assert.rejects(trazer(async () => { n++; throw new Error('O arquivo está estragado.'); }, [1, 1]), /estragado/);
  assert.equal(n, 1);
});

test('o worker da Oficina busca tudo com nova tentativa', () => {
  const codigo = readFileSync(new URL('../../js/oficina/workers/carregar.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.equal((codigo.match(/(?<![\w.])import\(/g) || []).length, (codigo.match(/trazer\(\(\) => import\(/g) || []).length);
});
