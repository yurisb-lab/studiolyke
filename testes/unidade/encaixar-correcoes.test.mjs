// Etapa 2.10d — correções do Encaixar peças: laço sem fim, fechar cada peça, vazio por dentro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from 'earcut';
import Manifold from 'manifold-3d';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { ITENS_PADRAO } from '../../js/oficina/padroes.js';
import { EncaixeNoFormato } from '../../js/oficina/nucleo/encaixe-formato.js';
import { acharEncontros } from '../../js/oficina/nucleo/encontros.js';
import { consertarMalha } from '../../js/oficina/ops/consertar.js';
import { semLascas } from '../../js/oficina/ops/encaixar-pecas.js';
import { htmlEncontros } from '../../js/oficina/ui/painel-encontros.js';
import { escolhaDe } from '../../js/oficina/nucleo/encontros-escolha.js';
import { caixa, modelo } from '../modelos-encontros.mjs';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
registrarBiblioteca('earcut', earcut);

test('a conta de distâncias termina com triângulos empatados', () => {
  // esta pirâmide travava até a v0.1.50: a distância guardada era arredondada para cima e
  // dois triângulos com uma quina em comum se trocavam para sempre
  const V = Float32Array.from([-1.67, -1.22, 0.94, 1.57, 1.57, -1.49, 1.34, -1.3, 1.95, 1.81, -0.74, -1.36]);
  const T = Uint32Array.from([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]);
  const e = new EncaixeNoFormato({ V, T }, { min: [-5, -5, -5], max: [5, 5, 5] }, { boca: 0, fundo: -1 });
  assert.ok(e.r.some((x) => x < 0) && e.r.every(Number.isFinite));
});

/** Boneco do Tripo em miniatura: duas cascas cortadas na mesma linha, abertas na emenda. */
function cascas() {
  const baixo = caixa([0, 0, 0], [30, 30, 20]), cima = caixa([0, 0, 20], [30, 30, 40]);
  baixo.indices = Uint32Array.from([...baixo.indices.slice(0, 6), ...baixo.indices.slice(12)]); // sem a tampa de cima
  cima.indices = cima.indices.slice(6); // sem o fundo
  return modelo([['Calça', baixo], ['Camisa', cima]]);
}

test('fechar cada peça: fecha sem costurar, e aí dá para encaixar', () => {
  const m = cascas(), antes = acharEncontros(m);
  assert.ok(antes.pecas.every((p) => p.aberta));
  const html = htmlEncontros({ encontros: { analise: antes, trocados: new Set(), escolhas: new Map(), resultado: null, ver: null }, perfil: null, grande: false });
  assert.match(html, /data-encontros-fechar-pecas/);
  assert.doesNotMatch(html, /Tampar as aberturas/);
  const info = consertarMalha(m, { ...ITENS_PADRAO, costurar: false, partes: false });
  assert.ok(info.fechada);
  assert.deepEqual(m.objetos.map((o) => o.nome), ['Calça', 'Camisa']);
  const r = acharEncontros(m);
  assert.ok(r.pecas.every((p) => !p.aberta));
  assert.equal(r.encontros.length, 1);
  assert.notEqual(escolhaDe({ analise: r, trocados: new Set(), escolhas: new Map() }, r.encontros[0]).modo, 'nenhum');
  // e o "Consertar tudo" continua juntando, como antes
  const tudo = cascas();
  consertarMalha(tudo, { ...ITENS_PADRAO });
  assert.equal(tudo.objetos.length, 1);
});

test('vazio fechado dentro da peça não é pedaço solto; pedaço de verdade é', () => {
  const cubo = (l, t) => wasm.Manifold.cube([l, l, l], true).translate(t);
  const oco = { m: cubo(20, [0, 0, 0]).subtract(cubo(4, [0, 0, 0])), volumes: [8000] };
  assert.deepEqual(semLascas(wasm, oco), { tiradas: 0, soltas: 0 });
  assert.ok(Math.abs(oco.m.volume() - 7936) < 1e-3);
  const solto = { m: cubo(20, [0, 0, 0]).add(cubo(4, [30, 0, 0])), volumes: [8000] };
  assert.deepEqual(semLascas(wasm, solto), { tiradas: 0, soltas: 1 });
  const lasca = { m: cubo(20, [0, 0, 0]).add(cubo(0.5, [30, 0, 0])), volumes: [8000] };
  assert.deepEqual(semLascas(wasm, lasca), { tiradas: 1, soltas: 0 });
});
