// Etapa 1.11c3 — alisar a linha do corte no "Recortar pela cor": a escadinha da pintura
// vira uma linha lisa (ou reta, num plano) sem sair da faixa; a pintura acompanha; a face
// de encaixe sai lisa e as peças saem fechadas. Receitas antigas (sem "linha") seguem a
// pintura como antes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { corSimples } from '../../js/base/pintura.js';
import { compactar } from '../../js/oficina/nucleo/selecao.js';
import { diagnosticar } from '../../js/oficina/nucleo/diagnostico.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { recortarMalha } from '../../js/oficina/ops/recortar.js';
import { alisarLinhaDaSelecao } from '../../js/oficina/ops/linha-corte.js';
import { aplicarReceitas } from '../../js/oficina/operacoes.js';
import { cilindro, pintada } from '../modelos-recorte.mjs';
import { carregarTodas } from '../../js/oficina/operacoes.js';

// o código das operações da Oficina vem só quando é usado (etapa 1.12d): aqui, todas
await carregarTodas();

registrarBiblioteca('earcut', earcut);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// perna (cilindro de raio 6) com a cor 2 acima de um plano inclinado, pintada por
// triângulo inteiro: a linha da cor vira uma escadinha de 1 mm
const INCLINACAO = 0.3;
const plano = (x, y, z) => (z - (20 + INCLINACAO * x)) / Math.hypot(1, INCLINACAO);
const perna = (corDe = (x, y, z) => (plano(x, y, z) > 0 ? 2 : 0)) => pintada(cilindro(6, 40, 48, 40), corDe, 0);

/** Seleção da cor c (triângulo inteiro) e dos pedaços dela na pintura fina. */
function mascaraDaCor(m, c) {
  const n = m.indices.length / 3, mk = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const e = corSimples(m.pinturaCor, t);
    if (e === -1) mk[t] = c;
    else if (e === c) mk[t] = 255;
  }
  return mk;
}

/** Pontos da face de encaixe da peça de cima (triângulos virados para baixo). */
function faceDeEncaixe(m, io) {
  const o = m.objetos[io], P = m.posicoes, I = m.indices, pts = [];
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3);
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (l > 0 && n[2] / l < -0.5) for (const w of [a, b, c]) pts.push([P[w], P[w + 1], P[w + 2]]);
  }
  return pts;
}

const desvio = (pts) => {
  let max = 0, s = 0;
  for (const p of pts) { const d = Math.abs(plano(...p)); max = Math.max(max, d); s += d * d; }
  return { max, rms: Math.sqrt(s / pts.length) };
};

function volume(m, io) {
  const o = m.objetos[io], P = m.posicoes, I = m.indices;
  let v = 0;
  for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  return v;
}

function recortar(linha, extra = {}) {
  const m = perna();
  const r = recortarMalha(m, mascaraDaCor(m, 2), { linha, posicao: 'no-lugar', ...extra });
  return { m, r };
}

test('alisar: a escadinha vira uma linha lisa, dentro da faixa', () => {
  const m = perna();
  const r = alisarLinhaDaSelecao(m, mascaraDaCor(m, 2), { modo: 'alisar', faixa: 1.5 });
  assert.equal(r.linhas.length, 1);
  assert.equal(r.alisadas, 1);
  const pts = (L) => { const a = []; for (let i = 0; i < L.length; i += 6) a.push([L[i], L[i + 1], L[i + 2]]); return a; };
  const antes = pts(r.linhas[0].antes), depois = pts(r.linhas[0].depois);
  assert.ok(desvio(depois).rms < desvio(antes).rms * 0.4, `${desvio(antes).rms.toFixed(3)} → ${desvio(depois).rms.toFixed(3)} mm`);
  // nenhum ponto sai mais que a faixa da linha de antes
  for (const p of depois) {
    const d = Math.min(...antes.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
    assert.ok(d <= 1.5 + 0.3, `ponto a ${d.toFixed(2)} mm da linha da cor`);
  }
  assert.ok(r.repintados > 20, 'a pintura acompanha a linha nova');
});

test('recortar com a linha alisada: face de encaixe lisa, peças fechadas, volume igual', () => {
  const s = recortar('seguir'), a = recortar('alisar'), t = recortar('reto');
  const v0 = volume(perna(), 0);
  for (const [nome, { m }] of [['seguir', s], ['alisar', a], ['reto', t]]) {
    assert.equal(m.objetos.length, 2, nome);
    const d = diagnosticar(m, { earcut });
    assert.ok(!d.bambuPedeReparo, `${nome}: peças fechadas`);
    assert.ok(Math.abs(volume(m, 0) + volume(m, 1) - v0) / v0 < 0.005, `${nome}: o volume das duas soma o de antes`);
  }
  const ds = desvio(faceDeEncaixe(s.m, 1)), da = desvio(faceDeEncaixe(a.m, 1)), dt = desvio(faceDeEncaixe(t.m, 1));
  assert.ok(ds.rms > 0.25, `seguindo a pintura a face tem degraus (${ds.rms.toFixed(3)} mm)`);
  assert.ok(da.rms < ds.rms * 0.4 && da.max < 0.3, `alisada: ${da.rms.toFixed(3)} mm (máx ${da.max.toFixed(2)})`);
  assert.ok(dt.max < 0.15, `reta: a face fica num plano (máx ${dt.max.toFixed(3)} mm)`);
  assert.deepEqual(a.r.linha && a.r.linha.alisadas, 1);
  assert.deepEqual(t.r.linha && t.r.linha.retas, 1);
});

test('reta que não cabe na faixa: alisa e avisa', () => {
  // linha ondulada (±2,5 mm): não cabe num plano a 1,5 mm
  const onda = (x, y, z) => (z - 20 - 2.5 * Math.sin(3 * Math.atan2(y, x)) > 0 ? 2 : 0);
  const m = perna(onda);
  const r = alisarLinhaDaSelecao(m, mascaraDaCor(m, 2), { modo: 'reto', faixa: 1.5 });
  assert.equal(r.retas, 0);
  assert.equal(r.alisadas, 1);
  assert.ok(r.avisos.some((a) => /alisada em vez de reta/.test(a)), r.avisos.join(' | '));
});

test('seleção numa cor só (laço): a linha fica como está, com aviso', () => {
  const m = pintada(cilindro(6, 40, 48, 40), () => 0, 0);
  const n = m.indices.length / 3, mk = new Uint8Array(n);
  const P = m.posicoes, I = m.indices;
  for (let t = 0; t < n; t++) if ((P[I[t * 3] * 3 + 2] + P[I[t * 3 + 1] * 3 + 2] + P[I[t * 3 + 2] * 3 + 2]) / 3 > 20) mk[t] = 255;
  const r = alisarLinhaDaSelecao(m, mk, { modo: 'alisar' });
  assert.equal(r.linhas.length, 0);
  assert.equal(r.repintados, 0);
  assert.ok(r.avisos.some((a) => /não separa/.test(a)));
});

test('faixa fora de 0,3 a 5 mm é recusada', () => {
  const m = perna();
  assert.throws(() => alisarLinhaDaSelecao(m, mascaraDaCor(m, 2), { faixa: 0.1 }));
  assert.throws(() => alisarLinhaDaSelecao(m, mascaraDaCor(m, 2), { faixa: 8 }));
});

test('receita antiga (sem "linha") segue a pintura como antes; a nova refaz igual e vai no 3MF', async () => {
  const sel = (m) => compactar(mascaraDaCor(m, 2));
  const antiga = perna();
  aplicarReceitas(antiga, [{ tipo: 'recortar', params: { selecao: sel(antiga), posicao: 'no-lugar' } }]);
  const s = recortar('seguir').m;
  assert.deepEqual(antiga.indices, s.indices, 'sem "linha" = seguir a pintura');
  const nova = perna();
  const { falhas } = aplicarReceitas(nova, [{ tipo: 'recortar', params: { selecao: sel(nova), posicao: 'no-lugar', linha: 'alisar', faixa: 1.5 } }]);
  assert.deepEqual(falhas, []);
  const a = recortar('alisar').m;
  assert.deepEqual(nova.indices, a.indices);
  assert.deepEqual(nova.posicoes, a.posicoes);
  // 3MF ida e volta: as duas peças, fechadas, com a cor
  const modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json'), 'utf8'));
  const g = await gravar3mf(nova, { modeloProjeto });
  const volta = await ler3mf(Buffer.concat(g.pedacos.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length))), JSZip);
  assert.equal(volta.objetos.length, 2);
  assert.ok(!diagnosticar(volta, { earcut }).bambuPedeReparo);
  assert.deepEqual(volta.objetos.map((o) => o.extrusora), nova.objetos.map((o) => o.extrusora));
});
