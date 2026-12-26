// Balcão, bloco P, etapa P3a: a cúpula da luminária e o anel de teste da boca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { gerar, arestasRuins } from '../ajuda/planos.mjs';
import { caixaDaMalha } from '../../js/base/malha.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { comAjustes } from '../../js/base/io/projeto-bambu.js';
import { normalizarReceita } from '../../js/balcao/planos/comum.js';
import { LUMINARIA } from '../../js/balcao/planos/luminaria.js';
import { DESENHOS, CORPOS, PISO, medidasDaCupula } from '../../js/balcao/planos/luminaria-cupula.js';

const doDesenho = (desenho) => ({ desenho, ...(desenho === 'lisa' ? {} : { relevo: DESENHOS[desenho].relevo, tamanho: DESENHOS[desenho].tamanho }) });
const fechada = (malha, rotulo) => {
  for (const o of malha.objetos) for (const p of o.partes) {
    assert.equal(arestasRuins(malha, p), 0, `${rotulo}: fechada`);
    assert.ok(volumeDe(malha.posicoes, malha.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) > 0, `${rotulo}: virada para fora`);
  }
};
/** Onde uma reta do eixo para fora, no ângulo e na altura, fura a malha (mm do eixo). */
function raiosEm({ posicoes: p, indices: ix }, angulo, z) {
  const d = [Math.cos(angulo), Math.sin(angulo)], achados = [];
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = ix[t + k] * 3; return [p[i] * d[0] + p[i + 1] * d[1], p[i + 1] * d[0] - p[i] * d[1], p[i + 2] - z]; });
    const det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (Math.abs(det) < 1e-12) continue;
    const s = (-a[1] * (c[2] - a[2]) + (c[1] - a[1]) * a[2]) / det, u = (-(b[1] - a[1]) * a[2] + a[1] * (b[2] - a[2])) / det;
    if (s < 0 || u < 0 || s + u > 1) continue;
    const r = a[0] + s * (b[0] - a[0]) + u * (c[0] - a[0]);
    if (r > 0) achados.push(r);
  }
  return achados.sort((x, y) => x - y);
}

test('cúpula: todo desenho em todo formato sai fechado, do tamanho pedido e leve; sem suporte nos tamanhos comuns', () => {
  for (const desenho of Object.keys(DESENHOS)) for (const corpo of Object.keys(CORPOS)) for (const [altura, largura] of [[200, 150], [245, 200], [120, 110], [232, 149.6]]) {

    const rotulo = `${desenho} ${corpo} ${altura} × ${largura}`;
    const s = gerar(LUMINARIA, { ...doDesenho(desenho), corpo, altura, largura });
    fechada(s.malha, rotulo);
    const c = caixaDaMalha(s.malha);
    assert.ok(Math.abs(c.min[2]) < 1e-4 && Math.abs(c.max[2] - altura) < 1e-3, `${rotulo}: na mesa e na altura`);
    assert.ok(s.medidas.largura <= largura + 0.01 && s.medidas.largura > largura - 1, `${rotulo}: largura de ${s.medidas.largura.toFixed(2)}`);
    // tamanhos comuns: sem suporte sempre. Nos extremos pode passar um pouco dos 45°, e aí o app avisa
    if (altura === 200 || altura === 232) assert.deepEqual(s.avisos, [], `${rotulo}: inclinação ${s.inclinacao.toFixed(2)}`);
    assert.equal(s.avisos.length, s.inclinacao > 1 ? 1 : 0, `${rotulo}: avisa quando passa de 45°`);
    assert.ok(s.inclinacao < 1.15, `${rotulo}: inclinação ${s.inclinacao.toFixed(2)}`);
    assert.ok(s.malha.indices.length / 3 < 150000, `${rotulo}: ${s.malha.indices.length / 3} triângulos`);
  }
});

test('sem suporte, conferido na malha: fora do fundo, nada pende mais que 45°', () => {
  for (const desenho of Object.keys(DESENHOS)) for (const corpo of Object.keys(CORPOS)) {
    const { posicoes: p, indices: ix } = gerar(LUMINARIA, { ...doDesenho(desenho), corpo }).malha;
    for (let t = 0; t < ix.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => ix[t + k] * 3);
      if (Math.min(p[a + 2], p[b + 2], p[c + 2]) < PISO - 0.01) continue; // o fundo e a boca
      const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], tam = Math.hypot(...n);
      assert.ok(tam < 1e-9 || n[2] / tam > -0.72, `${desenho} ${corpo}: ${(n[2] / tam).toFixed(3)} em z = ${p[a + 2].toFixed(1)}`);
    }
  }
});

test('boca: 69 mm, aba de 1,8 mm, e pé redondo para assentar na base', () => {
  for (const boca of [69, 50, 80.4]) {
    const { malha } = gerar(LUMINARIA, { boca });
    for (const angulo of [0.1, 1.7, 4]) {
      const r = raiosEm(malha, angulo, PISO / 2);
      assert.equal(r.length, 2, 'aba cheia, da boca até fora');
      assert.ok(Math.abs(r[0] - boca / 2) < 0.03, `boca de ${(2 * r[0]).toFixed(2)}`);
      assert.ok(Math.abs(r[1] - boca / 2 - 16) < 0.2, `pé de ${(2 * r[1]).toFixed(2)}`);
      assert.ok(raiosEm(malha, angulo, PISO + 0.2)[0] > boca / 2 + 10, 'acima da aba, só a parede');
    }
  }
});

test('parede: nunca mais fina que a pedida, e o desenho aparece na espessura', () => {
  for (const desenho of Object.keys(DESENHOS)) for (const parede of [0.8, 1.6]) {
    const { malha } = gerar(LUMINARIA, { ...doDesenho(desenho), parede, corpo: 'reto' });
    const m = [];
    for (let i = 0; i < 90; i++) { const r = raiosEm(malha, 0.013 + i * 0.0137, 60 + ((i * 7.31) % 80)); assert.equal(r.length, 2); m.push(r[1] - r[0]); }
    assert.ok(Math.min(...m) > parede - 0.05, `${desenho}: ${Math.min(...m).toFixed(2)} mm`);
    if (desenho === 'losangos' || desenho === 'canelada') assert.ok(Math.max(...m) - Math.min(...m) > DESENHOS[desenho].relevo * 0.6, `${desenho}: claro e escuro`);
  }
});

test('desenho: muda a peça, fecha a volta e a torção gira', () => {
  const vol = new Set(Object.keys(DESENHOS).map((d) => { const { malha } = gerar(LUMINARIA, doDesenho(d)); return volumeDe(malha.posicoes, malha.indices).toFixed(0); }));
  assert.equal(vol.size, 4);
  const r = normalizarReceita(LUMINARIA, { tamanho: 13 });
  assert.ok(Number.isInteger(medidasDaCupula(r).quantos));
  const reta = gerar(LUMINARIA, { ...doDesenho('ondas'), torcao: 0, corpo: 'reto' }).malha, torta = gerar(LUMINARIA, { ...doDesenho('ondas'), torcao: 90, corpo: 'reto' }).malha;
  const fora = (malha, z) => raiosEm(malha, 0.001, z).at(-1);
  assert.ok(Math.abs(fora(reta, 60) - fora(reta, 103)) < 0.02);
  assert.ok(Math.max(...[60, 63, 66].map((z) => fora(torta, z))) - Math.min(...[60, 63, 66].map((z) => fora(torta, z))) > 0.3);
});

test('avisos: estreita, baixa demais e desenho inclinado', () => {
  assert.throws(() => gerar(LUMINARIA, { largura: 75 }), /Estreita demais.*84 mm/);
  assert.throws(() => gerar(LUMINARIA, { altura: 60, largura: 240 }), /Baixa demais/);
  assert.throws(() => gerar(LUMINARIA, { altura: 245, largura: 240, corpo: 'curvas' }), /Baixa demais/);
  assert.ok(gerar(LUMINARIA, { relevo: 5, tamanho: 10 }).avisos.some((a) => /inclinado demais/.test(a)));
});

test('trocar o desenho leva o relevo bom dele, sem apagar o que a pessoa mudou', () => {
  const antes = normalizarReceita(LUMINARIA, {});
  const ondas = LUMINARIA.aoMudar({ ...antes, desenho: 'ondas' }, antes);
  assert.deepEqual([ondas.relevo, ondas.tamanho], [3, 14]);
  const mexida = { ...antes, relevo: 2.2 };
  assert.equal(LUMINARIA.aoMudar({ ...mexida, desenho: 'canelada' }, mexida).relevo, 2.2);
  assert.equal(LUMINARIA.aoMudar(antes, antes), antes);
});

test('anel de teste: três bocas, com 1, 2 e 3 riscos, baixinhos e na mesa', () => {
  for (const boca of [30, 69, 120]) {
    const s = gerar(LUMINARIA, { fazer: 'teste', boca });
    fechada(s.malha, `teste ${boca}`);
    assert.deepEqual(s.bocas.map((b) => b.toFixed(1)), [0, 0.3, 0.6].map((d) => (boca + d).toFixed(1)));
    assert.equal(s.malha.objetos.length, 3);
    assert.ok(Math.abs(s.medidas.espessura - PISO) < 1e-4);
  }
  assert.match(gerar(LUMINARIA, { fazer: 'teste' }).avisos[0], /1 risco = 69 mm, 2 riscos = 69,3 mm, 3 riscos = 69,6 mm/);
});

test('3MF: sem suporte, volta igual e com o nome certo', async () => {
  const A1 = JSON.parse(readFileSync(new URL('../../assets/presets/projeto-a1.json', import.meta.url)));
  const s = gerar(LUMINARIA), g = await gravar3mf(s.malha, { modeloProjeto: comAjustes(A1, LUMINARIA.ajustes) });
  const bytes = new Uint8Array(await new Blob(g.pedacos).arrayBuffer()), zip = await JSZip.loadAsync(bytes);
  assert.equal(JSON.parse(await zip.file('Metadata/project_settings.config').async('string')).enable_support, '0');
  const m = await ler3mf(bytes, JSZip);
  assert.deepEqual(m.objetos.map((o) => o.partes.map((p) => `${p.nome},${p.extrusora}`)), [['Cúpula,4']]);
  assert.equal(m.indices.length, s.malha.indices.length);
  assert.equal(LUMINARIA.nomeDoArquivo(normalizarReceita(LUMINARIA, {})), 'Cupula_losangos_200x150mm');
});
