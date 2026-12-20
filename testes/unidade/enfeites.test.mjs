// Balcão, enfeites (etapa 4.3b): as formas, o enfeite preso no chaveiro (antes, depois e
// no pingo do "i"), o pingente solto (furo no meio ou na ponta, miolo em relevo) e o
// chaveiro com os pingentes juntos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { fichaDaFonte } from '../../js/base/fontes.js';
import { caixa, area, pecasSoltas, subtrair, intersecao, circulo, separar } from '../../js/base/formas2d.js';
import { volumeDe } from '../../js/base/extrudar.js';
import { caixaDaMalha } from '../../js/base/malha.js';
import { ENFEITES, desenharEnfeite, desenharPingente, gerarPingente, normalizarPingente, temMiolo } from '../../js/balcao/enfeites.js';
import { gerarChaveiro, desenhar, normalizar, receitaDoPingente } from '../../js/balcao/chaveiro.js';
import { juntarLadoALado } from '../../js/balcao/lote.js';
import { PAREDE } from '../../js/balcao/padroes.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('opentype', opentype);
const cache = new Map();
function fonte(id = 'pacifico') {
  if (!cache.has(id)) {
    const b = readFileSync(join(RAIZ, 'assets', 'fontes', fichaDaFonte(id).arquivo));
    cache.set(id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  return cache.get(id);
}

/** Arestas que não fecham numa faixa de triângulos. */
function arestasRuins(indices, t0, t1) {
  const vistas = new Map();
  for (let t = t0; t < t1; t++) {
    for (let k = 0; k < 3; k++) {
      const ch = `${indices[t * 3 + k]},${indices[t * 3 + (k + 1) % 3]}`;
      vistas.set(ch, (vistas.get(ch) || 0) + 1);
    }
  }
  let ruins = 0;
  for (const [ch, n] of vistas) {
    const [a, b] = ch.split(',');
    if (n !== 1 || vistas.get(`${b},${a}`) !== 1) ruins++;
  }
  return ruins;
}
const partesFechadas = (m) => m.objetos.every((o) => o.partes.every((p) => arestasRuins(m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) === 0
  && volumeDe(m.posicoes, m.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos) > 0));

test('as 10 formas: o lado maior é o pedido, uma peça só (menos a patinha) e o miolo fica dentro', () => {
  assert.equal(ENFEITES.length, 10);
  for (const e of ENFEITES) {
    const d = desenharEnfeite(e.id, 30);
    const c = caixa(d.corpo);
    assert.ok(Math.abs(Math.max(c.largura, c.altura) - 30) < 0.6, `${e.id}: ${c.largura} × ${c.altura}`);
    assert.ok(Math.abs((c.x0 + c.x1) / 2) < 0.6 && Math.abs((c.y0 + c.y1) / 2) < 0.6, `${e.id} centrado`);
    assert.equal(pecasSoltas(d.corpo), e.id === 'patinha' ? 5 : 1, e.id);
    assert.equal(!!d.miolo, temMiolo(e.id), `${e.id}: miolo`);
    if (d.miolo) assert.ok(area(subtrair(d.miolo, d.corpo)) < 0.01, `${e.id}: miolo fora do corpo`);
  }
});

test('pingente: toda forma sai fechada, com furo de parede mínima; furo no meio quando cabe', () => {
  for (const e of ENFEITES) {
    for (const furo of ['meio', 'ponta', 'nenhum']) {
      const r = gerarPingente({ forma: e.id, tamanho: 25, furo, filMiolo: 2 });
      assert.ok(partesFechadas(r.malha), `${e.id}/${furo}: partes fechadas`);
      if (furo === 'nenhum') { assert.equal(r.furo, null); continue; }
      assert.ok(r.furo, `${e.id}/${furo}: tem furo`);
      // parede em volta do furo: o anel de 1,2 mm está todo dentro da peça
      const d = desenharPingente({ forma: e.id, tamanho: 25, furo });
      const anel = subtrair(circulo(d.furo.x, d.furo.y, d.furo.r + PAREDE - 0.05), circulo(d.furo.x, d.furo.y, d.furo.r + 0.05));
      assert.ok(area(subtrair(anel, d.corpo)) < 0.05, `${e.id}/${furo}: parede do furo`);
    }
  }
  // a flor de 25 mm tem o furo no meio (como as da foto); a cruz não tem lugar e vai para a aba
  assert.equal(desenharPingente({ forma: 'flor', furo: 'meio' }).avisos.length, 0);
  const cruz = desenharPingente({ forma: 'cruz', furo: 'meio' });
  assert.equal(cruz.avisos.length, 1);
  assert.match(cruz.avisos[0], /aba em cima/);
});

test('pingente: miolo de outra cor em relevo; mesma cor = uma parte só; patinha com fundo', () => {
  const branca = gerarPingente({ forma: 'flor' });
  assert.deepEqual(branca.malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Pingente', 4]]);
  assert.equal(branca.medidas.espessura, 2.5);
  const comMiolo = gerarPingente({ forma: 'flor', filMiolo: 3 });
  assert.deepEqual(comMiolo.malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Pingente', 4], ['Miolo', 3]]);
  assert.ok(Math.abs(comMiolo.medidas.espessura - 3.1) < 1e-9);
  // o anel do miolo em volta do furo tem largura que o bico faz (pelo menos 1,2 mm)
  const d = desenharPingente({ forma: 'flor', filMiolo: 3 });
  const larguraAnel = Math.sqrt(area(d.miolo) / Math.PI + (d.furo.r + 0.6) ** 2) - (d.furo.r + 0.6);
  assert.ok(larguraAnel >= 1.2, `anel do miolo: ${larguraAnel.toFixed(2)} mm`);
  const pata = desenharPingente({ forma: 'patinha' });
  assert.equal(pecasSoltas(pata.corpo), 1, 'o fundo junta a patinha');
  assert.ok(pata.miolo && pecasSoltas(pata.miolo) === 5, 'a pata sobe em relevo, mesmo na mesma cor');
  const n = normalizarPingente({ forma: 'xis', tamanho: 999, quantidade: 3.6, furo: 'lado' });
  assert.equal(n.forma, 'flor');
  assert.equal(n.tamanho, 80);
  assert.equal(n.quantidade, 4);
  assert.equal(n.furo, 'meio');
});

test('enfeite no chaveiro: depois e antes do nome, com cor e miolo próprios', () => {
  const sem = desenhar({ texto: 'Ana' }, fonte());
  const depois = desenhar({ texto: 'Ana', enfeite: 'flor' }, fonte());
  const antes = desenhar({ texto: 'Ana', enfeite: 'flor', posEnfeite: 'antes', furo: 'direita' }, fonte());
  assert.ok(caixa(depois.base).largura > caixa(sem.base).largura + 10, 'a base cresce em volta do enfeite');
  assert.ok(caixa(depois.enfeite).x0 > caixa(depois.letras).x1, 'depois do nome');
  assert.ok(caixa(antes.enfeite).x1 < caixa(antes.letras).x0, 'antes do nome');
  assert.ok(Math.abs(caixa(depois.enfeite).largura - 14) < 0.5, 'do tamanho da altura das letras (100%)');
  assert.ok(area(subtrair(depois.enfeite, depois.base)) < 0.01, 'o enfeite fica todo em cima da base');
  const r = gerarChaveiro({ texto: 'Ana', enfeite: 'flor', filEnfeite: 2, filMiolo: 3 }, fonte());
  assert.deepEqual(r.malha.objetos[0].partes.map((p) => [p.nome, p.extrusora]), [['Base', 1], ['Letras', 4], ['Enfeite', 2], ['Miolo', 3]]);
  assert.ok(partesFechadas(r.malha));
  // miolo na mesma cor do enfeite: uma parte a menos
  const r2 = gerarChaveiro({ texto: 'Ana', enfeite: 'flor', filEnfeite: 2, filMiolo: 2 }, fonte());
  assert.deepEqual(r2.malha.objetos[0].partes.map((p) => p.nome), ['Base', 'Letras', 'Enfeite']);
  // embutido e nome de mesa
  const emb = gerarChaveiro({ texto: 'Bia', enfeite: 'borboleta', estilo: 'embutido', filMiolo: 1 }, fonte());
  assert.ok(partesFechadas(emb.malha));
  assert.equal(emb.medidas.espessura, 3);
  const mesa = gerarChaveiro({ texto: 'Rafa', enfeite: 'coroa', estilo: 'mesa' }, fonte('lilitaone'));
  assert.deepEqual(mesa.malha.objetos[0].partes.map((p) => p.nome), ['Base', 'Letras'], 'no nome de mesa o enfeite fica junto das letras');
  assert.ok(partesFechadas(mesa.malha));
});

test('enfeite no pingo do "i": o pingo sai e o enfeite fica acima da haste', () => {
  const sem = desenhar({ texto: 'Júlia' }, fonte());
  const d = desenhar({ texto: 'Júlia', enfeite: 'coracao', posEnfeite: 'pingo' }, fonte());
  assert.equal(d.avisos.length, 0, d.avisos.join());
  assert.equal(pecasSoltas(d.letras), pecasSoltas(sem.letras) - 1, 'um pedaço a menos nas letras (o pingo)');
  assert.ok(area(intersecao(d.enfeite, d.letras)) < 0.01, 'o coração não encosta nas letras');
  assert.equal(pecasSoltas(d.enfeite), 1);
  // dois "i": dois enfeites
  const dois = desenhar({ texto: 'Vitória Lis', enfeite: 'estrela', posEnfeite: 'pingo' }, fonte('titanone'));
  assert.equal(pecasSoltas(dois.enfeite), 3, 'Vitória Lis tem três pingos');
  // sem "i": vai para depois do nome, com aviso
  const ana = desenhar({ texto: 'Ana', enfeite: 'estrela', posEnfeite: 'pingo' }, fonte());
  assert.equal(ana.avisos.length, 1);
  assert.match(ana.avisos[0], /depois do nome/);
  assert.ok(caixa(ana.enfeite).x0 > caixa(ana.letras).x1);
  assert.ok(separar(ana.letras).length >= 1);
});

test('pingente junto do chaveiro: receita, fila embaixo e sem encostar', () => {
  const r = normalizar({ texto: 'Ana', pingente: 'flor', qtdPingente: 2.4, tamanhoPingente: 20 });
  assert.equal(r.qtdPingente, 2);
  const rp = receitaDoPingente(r);
  assert.deepEqual({ forma: rp.forma, tamanho: rp.tamanho, furo: rp.furo }, { forma: 'flor', tamanho: 20, furo: 'meio' });
  assert.equal(receitaDoPingente(normalizar({ texto: 'Ana' })), null);
  const ch = gerarChaveiro(r, fonte());
  const pg = gerarPingente(rp);
  const m = juntarLadoALado([{ malha: ch.malha }, { malha: pg.malha }, { malha: pg.malha }]);
  assert.equal(m.objetos.length, 3);
  assert.ok(m.objetos.every((o) => o.matriz === null));
  const cx = (io) => {
    const o = m.objetos[io];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos; t++) {
      for (let k = 0; k < 3; k++) {
        const v = m.indices[t * 3 + k] * 3;
        x0 = Math.min(x0, m.posicoes[v]); x1 = Math.max(x1, m.posicoes[v]); y0 = Math.min(y0, m.posicoes[v + 1]); y1 = Math.max(y1, m.posicoes[v + 1]);
      }
    }
    return { x0, x1, y0, y1 };
  };
  const [a, b, c] = [cx(0), cx(1), cx(2)];
  assert.ok(b.y1 < a.y0 - 3 && c.y1 < a.y0 - 3, 'os pingentes ficam embaixo do chaveiro');
  assert.ok(b.x1 < c.x0 - 3, 'um ao lado do outro, sem encostar');
  assert.ok(Math.abs(caixaDaMalha(m).min[2]) < 1e-4);
});
