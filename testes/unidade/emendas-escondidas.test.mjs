// Etapa 2.6b — dividir no tamanho escondendo as emendas: o corte foge dos detalhes
// pintados (olho, boca) e da frente da peça quando dá.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planejarDivisao } from '../../js/oficina/nucleo/divisao.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';

test('esconder as emendas: o corte foge da faixa pintada', () => {
  const geo = cilindro(30, 400, 48, 200);
  const m = pintada(geo, (x, y, z) => (z > 270 && z < 320 ? 2 : 0), 0, 1);
  const livre = planejarDivisao(m, 0, { esconder: false });
  const esc = planejarDivisao(m, 0, { esconder: true });
  assert.equal(esc.partes.length, livre.partes.length, 'o mesmo número de partes');
  const z = (d) => d.planos.map((p) => p.origem[2]);
  assert.ok(z(livre).some((x) => x > 270 && x < 320), `sem esconder corta na faixa (${z(livre)})`);
  assert.ok(z(esc).every((x) => x < 265 || x > 325), `escondendo, fora da faixa (${z(esc)})`);
});

