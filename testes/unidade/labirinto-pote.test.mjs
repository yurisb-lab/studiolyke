// Balcão, bloco P, etapa P5a: o torno, o desenho do labirinto e o pote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arestasRuins } from '../ajuda/planos.mjs';
import { novaMontagem, volumeDe } from '../../js/base/extrudar.js';
import { angulosDaVolta, tornear } from '../../js/base/torno.js';
import { criarLabirinto, ligadas, DIFICULDADES } from '../../js/balcao/planos/labirinto-caminho.js';
import { medidasDaCaixa, pote, conferirCaminho, raioNaMalha, vaoDoPino, anguloDaColuna, alturaDaLinha, CANAL, MEIA_BOCA } from '../../js/balcao/planos/labirinto-pecas.js';

const caixa = (x = {}) => ({ diametro: 40, altura: 70, folgaGiro: 0.3, dificuldade: 'medio', numero: 1, fora: 'canelado', ...x });
const labirinto = (r, m) => criarLabirinto({ colunas: m.colunas, linhas: m.linhas, dificuldade: r.dificuldade, numero: r.numero });
const malhaDe = (por) => {
  const mt = novaMontagem(), n = por(mt);
  return { posicoes: Float32Array.from(mt.pos.final()), indices: mt.tri.final(), parte: { primeiroTriangulo: 0, numTriangulos: n } };
};
export const TAMANHOS = [[25, 35], [40, 70], [33, 100], [62, 45], [90, 150]];

test('torno: cilindro e aro fechados, para fora e com o volume certo', () => {
  const a = angulosDaVolta([], 0.02);
  const cheio = malhaDe((m) => tornear(m, a, [{ centro: true, z: 0 }, { r: 10, z: 0 }, { r: 10, z: 5 }, { centro: true, z: 5 }]));
  assert.equal(arestasRuins(cheio, cheio.parte), 0);
  assert.ok(Math.abs(volumeDe(cheio.posicoes, cheio.indices) - Math.PI * 500) < 1);
  const aro = malhaDe((m) => tornear(m, a, [{ r: 8, z: 0 }, { r: 10, z: 0 }, { r: 10, z: 5 }, { r: 8, z: 5 }]));
  assert.equal(arestasRuins(aro, aro.parte), 0);
  assert.ok(Math.abs(volumeDe(aro.posicoes, aro.indices) - Math.PI * 36 * 5) < 1);
});

test('labirinto: toda casa tem um caminho só, e o mesmo número repete o desenho', () => {
  for (const dificuldade of Object.keys(DIFICULDADES)) for (const [colunas, linhas] of [[6, 2], [12, 5], [18, 7], [38, 17]]) for (const numero of [1, 2, 77, 9999]) {
    const lab = criarLabirinto({ colunas, linhas, dificuldade, numero });
    const passagens = [...lab.direita, ...lab.cima].reduce((s, x) => s + x, 0);
    assert.equal(passagens, colunas * linhas - 1, 'sem voltas e sem casas soltas');
    assert.equal(lab.cima[0], 0, 'fechada, puxar a capa direto não abre');
    assert.equal(lab.caminho[0], 0);
    assert.equal(lab.caminho.at(-1), lab.saida);
    assert.ok(lab.saida >= (linhas - 1) * colunas, 'a saída é em cima');
    for (let i = 1; i < lab.caminho.length; i++) assert.ok(ligadas(lab, lab.caminho[i - 1]).includes(lab.caminho[i]));
    assert.deepEqual(criarLabirinto({ colunas, linhas, dificuldade, numero }), lab);
  }
  const de = (numero) => JSON.stringify([...criarLabirinto({ colunas: 15, linhas: 6, dificuldade: 'medio', numero }).direita]);
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => de(i + 1))).size, 60, 'números diferentes, desenhos diferentes');
});

test('dificuldade: do fácil ao difícil o caminho cresce', () => {
  const media = (dificuldade) => {
    let s = 0;
    for (let numero = 1; numero <= 30; numero++) { const r = caixa({ dificuldade, numero }); s += labirinto(r, medidasDaCaixa(r)).caminho.length; }
    return s / 30;
  };
  const [f, m, d] = ['facil', 'medio', 'dificil'].map(media);
  assert.ok(f * 1.2 < m && m * 1.2 < d, `${f.toFixed(1)}, ${m.toFixed(1)}, ${d.toFixed(1)}`);
});

test('pote: malha fechada, na altura certa, com 1,2 mm atrás de todo canal', () => {
  for (const [diametro, altura] of TAMANHOS) for (const dificuldade of Object.keys(DIFICULDADES)) for (const fora of ['canelado', 'facetado', 'liso']) {
    const r = caixa({ diametro, altura, dificuldade, fora }), m = medidasDaCaixa(r), p = pote(m, labirinto(r, m)), q = malhaDe(p.por);
    const rotulo = `${diametro} × ${altura} ${dificuldade} ${fora}`;
    assert.equal(arestasRuins(q, q.parte), 0, rotulo);
    assert.ok(volumeDe(q.posicoes, q.indices) > 0, `${rotulo}: virado para fora`);
    assert.ok(q.parte.numTriangulos < 120000, `${rotulo}: leve (${q.parte.numTriangulos})`);
    let z1 = 0, fino = Infinity;
    for (let i = 0; i < q.posicoes.length; i += 3) {
      const z = q.posicoes[i + 2], raio = Math.hypot(q.posicoes[i], q.posicoes[i + 1]);
      z1 = Math.max(z1, z);
      if (z > m.pe + 0.01 && raio > m.dentro + 0.01) fino = Math.min(fino, raio - m.dentro);
    }
    assert.ok(Math.abs(z1 - altura - 2) < 1e-4, `${rotulo}: altura por dentro`);
    assert.ok(fino > CANAL.parede - 0.02, `${rotulo}: parede de ${fino.toFixed(2)} mm`);
    assert.ok(m.linhas >= 2 && m.colunas >= 6);
    // entre dois canais fica pelo menos a crista
    if (m.linhas > 1) assert.ok(m.subida - 2 * MEIA_BOCA > CANAL.crista - 1e-6, `${rotulo}: entre linhas`);
    assert.ok((2 * Math.PI * m.labirinto) / m.colunas - 2 * MEIA_BOCA > CANAL.crista - 1e-6, `${rotulo}: entre colunas`);
  }
});

test('pote sem suporte: nada na malha pende mais que 45° (fora o fundo)', () => {
  for (const dificuldade of ['facil', 'dificil']) {
    const r = caixa({ dificuldade }), m = medidasDaCaixa(r), { posicoes: p, indices: ix } = malhaDe(pote(m, labirinto(r, m)).por);
    for (let t = 0; t < ix.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => ix[t + k] * 3);
      const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], tam = Math.hypot(...n);
      if (tam < 1e-9 || Math.max(p[a + 2], p[b + 2], p[c + 2]) < 1e-6) continue;
      assert.ok(n[2] / tam > -0.72, `inclinação ${(n[2] / tam).toFixed(3)} em z = ${p[a + 2].toFixed(1)}`);
    }
  }
});

test('o pino percorre o caminho sem bater, e as paredes seguram', () => {
  for (const [diametro, altura] of TAMANHOS) for (const dificuldade of Object.keys(DIFICULDADES)) for (const folgaGiro of [0.2, 0.3, 0.6]) {
    const r = caixa({ diametro, altura, dificuldade, folgaGiro, numero: 5 }), m = medidasDaCaixa(r), lab = labirinto(r, m), p = pote(m, lab);
    const folga = conferirCaminho(m, lab, p);
    assert.ok(folga > 0.25, `${diametro} × ${altura} ${dificuldade} ${folgaGiro}: ${folga.toFixed(3)}`);
    // onde não há passagem o pino não atravessa, nem com a capa toda empurrada para fora
    const raio = raioNaMalha(m, p);
    let segura = -Infinity;
    for (let casa = 0; casa < m.colunas * m.linhas; casa++) {
      const c = casa % m.colunas, l = (casa - c) / m.colunas;
      if (!lab.direita[casa]) segura = Math.max(segura, vaoDoPino(m, raio, anguloDaColuna(m, c + 0.5), alturaDaLinha(m, l)) + folgaGiro);
      if (l + 1 < m.linhas && !lab.cima[casa]) segura = Math.max(segura, vaoDoPino(m, raio, anguloDaColuna(m, c), alturaDaLinha(m, l + 0.5)) + folgaGiro);
      if (l + 1 === m.linhas && casa !== lab.saida) segura = Math.max(segura, vaoDoPino(m, raio, anguloDaColuna(m, c), m.topo - 1.2) + folgaGiro);
    }
    assert.ok(segura < -1, `${diametro} × ${altura} ${dificuldade} ${folgaGiro}: a parede segura só ${(-segura).toFixed(2)} mm`);
  }
});
