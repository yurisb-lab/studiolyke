// Etapa 2.10c — parede fina, pino solto, tamanho depois do encaixe e partes soltas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import Manifold from 'manifold-3d';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { escalar, tamanhoSuspeito } from '../../js/base/mesa/escalar.js';
import { organizar } from '../../js/base/mesa/organizar.js';
import { acharEncontros, posicoesDeMontagem, pecasDaMalha } from '../../js/oficina/nucleo/encontros.js';
import { acharSoltas } from '../../js/oficina/nucleo/soltas.js';
import { tamanhoNoEncaixe } from '../../js/oficina/nucleo/encaixe-tamanho.js';
import { diagnosticar } from '../../js/oficina/nucleo/diagnostico.js';
import { encaixarAsPecas } from '../../js/oficina/ops/encaixar-pecas.js';
import { paraManifold } from '../../js/oficina/ops/booleana.js';
import { htmlEncontros } from '../../js/oficina/ui/painel-encontros.js';
import { escolhaDe } from '../../js/oficina/nucleo/encontros-escolha.js';
import { itensDoDiagnostico } from '../../js/oficina/ui/painel-consertar.js';
import { carregarTodas, operacao, aplicarReceitas } from '../../js/oficina/operacoes.js';
import { caixa, cano, modelo } from '../modelos-encontros.mjs';

const wasm = await Manifold();
wasm.setup();
registrarBiblioteca('manifold', wasm);
await carregarTodas();
const FOLGA = 0.15;

function receita(r, muda = {}) {
  const s = { analise: r, trocados: new Set(), escolhas: new Map() }, de = (i) => [r.pecas[i].objeto, r.pecas[i].parte];
  return {
    folga: FOLGA, montagem: r.montagem,
    pares: r.encontros.flatMap((e) => {
      const c = escolhaDe(s, e);
      return c.modo === 'nenhum' ? [] : [{ entra: de(e.filho), recebe: de(e.filho === e.a ? e.b : e.a), modo: c.modo, direcao: e.medidas[e.filho].direcao, ...muda }];
    }),
  };
}
const solido = (m, o) => paraManifold(wasm, { P0: m.posicoes, nV0: m.posicoes.length / 3 }, m.indices.subarray(o.primeiroTriangulo * 3, (o.primeiroTriangulo + o.numTriangulos) * 3), o.numTriangulos).m;
const solidos = (m) => m.objetos.map((o) => solido(m, o)); // (recusa malha aberta)
const junto = (a, b) => a.intersect(b).volume();
const bloco = (a, b) => wasm.Manifold.cube([0, 1, 2].map((e) => b[e] - a[e])).translate(a);
const perto = (a, b, tol, texto) => assert.ok(Math.abs(a - b) <= tol, `${texto}: ${a} (esperado ${b} ± ${tol})`);
const medidas = (m, io) => { const b = solido(m, m.objetos[io]).boundingBox(); return [0, 1, 2].map((e) => b.max[e] - b.min[e]); };

test('parede fina: a raiz afina só daquele lado e sobra 1,2 mm', () => {
  const m = modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([5, 15], 4, 10, 40)]]); // 1 mm de parede
  const info = encaixarAsPecas(m, receita(acharEncontros(m))), e = info.encontros[0];
  assert.ok(e.feito && e.recuou, info.avisos.join(' '));
  assert.ok(e.fina < 1, `parede fina: ${e.fina} mm²`);
  const [corpo, braco] = solidos(m);
  assert.ok(junto(corpo, braco) < 1e-6);
  // (a emenda à vista, em cima, fica justa: a parede inteira começa logo abaixo dela)
  const parede = bloco([0, 0, 1], [1.2, 30, 17]);
  perto(junto(corpo, parede), parede.volume(), 0.05, 'a parede de 1,2 mm inteira');
  const fundo = braco.slice(12).bounds();
  assert.ok(fundo.min[0] > 1.3, 'recuou do lado fino');
  assert.ok(fundo.max[0] > 8.2, `do outro lado só afina o de sempre (${fundo.max[0]})`);
  for (const z of [1, 4, 8]) assert.ok(junto(corpo, braco.translate([0, 0, z])) < 1e-6, `sai reto (${z} mm)`);
});

test('parede fina sem jeito: a raiz não vira palito, e o app avisa', () => {
  const m = modelo([['Corpo', caixa([0, 0, 0], [3.6, 30, 20])], ['Braço', cano([1.8, 15], 1.5, 8, 40)]]);
  const info = encaixarAsPecas(m, receita(acharEncontros(m), { modo: 'formato' })), e = info.encontros[0];
  assert.ok(e.feito && !e.recuou);
  assert.ok(e.fina >= 5 && e.pontoFino);
  assert.match(info.avisos.join(' '), /menos de 1,2 mm.*afinar mais deixaria a raiz fraca.*para ver onde/);
});

const empilhadas = (sobe = 0) => modelo([['Base', caixa([0, 0, 0], [40, 40, 20])], ['Topo', caixa([8, 8, 20 - sobe], [32, 32, 45])]]);

test('pino: furo nas duas peças e os pinos soltos ao lado, no filamento de quem entra', async () => {
  const m = empilhadas();
  m.objetos[1].extrusora = m.objetos[1].partes[0].extrusora = 2;
  const antes = solidos(m).map((s) => s.volume()), r = acharEncontros(m);
  const s = { analise: r, trocados: new Set(), escolhas: new Map(), resultado: null, ver: null };
  assert.equal(escolhaDe(s, r.encontros[0]).modo, 'pino');
  assert.match(htmlEncontros({ encontros: s }), /<option value="pino" selected>Pino<\/option>/);
  const p = receita(r), info = encaixarAsPecas(m, p);
  assert.equal(info.encontros[0].pinos, 2);
  assert.deepEqual(info.avisos, []);
  assert.match(info.frase, /2 pinos soltos ao lado/);
  assert.equal(m.objetos.length, 4);
  assert.match(m.objetos[2].nome, /^Pino 1 Ø5/);
  const [base, topo, pino1, pino2] = solidos(m);
  const dirDoPino = (q) => { const b = q.boundingBox(); return b.max[0] - b.min[0]; };
  perto(dirDoPino(pino1), 12, 0.01, 'comprimento');
  // furo: 6,4 mm de fundo e raio 2,65, em cada peça
  const furo = 2 * Math.PI * 2.65 ** 2 * 6.4;
  for (const [q, a] of [[base, antes[0]], [topo, antes[1]]]) assert.ok(a - q.volume() > furo * 0.97 && a - q.volume() < furo * 1.12, `${a - q.volume()} ~ ${furo}`);
  // soltos: não encostam em nada e ficam apoiados na mesa
  for (const q of [pino1, pino2]) {
    for (const o of [base, topo]) assert.ok(q.minGap(o, 5) > 1);
    perto(q.boundingBox().min[2], 0, 1e-6, 'na mesa');
  }
  assert.ok(pino1.minGap(pino2, 5) > 1);
  assert.deepEqual(m.objetos.map((o) => o.partes[0].extrusora), [1, 2, 2, 2]);
  assert.deepEqual(m.placas[0].objetos, [0, 1, 2, 3]);
  // de novo: já tem pino, não aconselha outro; o pino não conta como peça
  const de = acharEncontros(m);
  assert.equal(de.pecas.length, 2);
  assert.equal(escolhaDe({ ...s, analise: de }, de.encontros[0]).modo, 'nenhum');
  // vai e volta no 3MF
  const lido = await ler3mf(new Uint8Array(await new Blob((await gravar3mf(m)).pedacos).arrayBuffer()), JSZip);
  assert.equal(lido.objetos.length, 4);
  assert.equal(lido.indices.length, m.indices.length);
});

test('pino: o furo tem parede de 1,2 mm; não cabendo, o motivo', () => {
  const m = modelo([['Base', caixa([0, 0, 0], [8, 30, 20])], ['Topo', caixa([0, 5, 20], [8, 25, 45])]]);
  const info = encaixarAsPecas(m, receita(acharEncontros(m)));
  assert.ok(info.encontros[0].pinos >= 1);
  for (const q of solidos(m).slice(0, 2)) for (const x of [0, 6.8]) { const b = bloco([x, 6, 1], [x + 1.2, 24, 44]); perto(junto(q, b) / (q.boundingBox().min[2] < 1 ? 1.2 * 18 * 19 : 1.2 * 18 * 24), 1, 0.005, 'parede'); }
  const fino = modelo([['Base', caixa([0, 0, 0], [4, 30, 20])], ['Topo', caixa([0, 5, 20], [4, 25, 45])]]);
  const guarda = fino.indices.slice();
  assert.throws(() => encaixarAsPecas(fino, receita(acharEncontros(fino))), /não cabe nem um pino de 3 mm/);
  assert.deepEqual(fino.indices, guarda);
});

test('pino em peças que se atravessam um pouco: abre a folga antes', () => {
  const m = empilhadas(0.8), r = acharEncontros(m);
  assert.equal(r.encontros[0].tipo, 'atravessa');
  const info = encaixarAsPecas(m, receita(r));
  assert.equal(info.encontros[0].pinos, 2);
  const [base, topo] = solidos(m);
  assert.ok(junto(base, topo) < 1e-6);
  perto(base.minGap(topo, 2), FOLGA, 0.06, 'folga');
});

test('sem lugar para pino, mas uma dentro da outra: abre a folga e manda colar', () => {
  const m = modelo([['Base', caixa([0, 0, 0], [4, 30, 20])], ['Topo', caixa([0, 5, 19.2], [4, 25, 45])]]), r = acharEncontros(m);
  assert.equal(escolhaDe({ analise: r, trocados: new Set(), escolhas: new Map() }, r.encontros[0]).modo, 'pino');
  const p = receita(r), info = encaixarAsPecas(m, p), e = info.encontros[0];
  assert.ok(e.feito && !e.pinos && e.semPino, JSON.stringify(e));
  assert.equal(m.objetos.length, 2, 'nenhum pino solto');
  const [base, topo] = solidos(m);
  assert.ok(junto(base, topo) < 1e-6, 'não se atravessam mais');
  perto(base.minGap(topo, 2), FOLGA, 0.06, 'folga');
  assert.match(info.avisos.join(' '), /não cabe nem um pino.*Abri a folga.*cole direto/);
  const s = { analise: r, trocados: new Set(), escolhas: new Map(), resultado: new Map([[0, e]]), ver: null };
  assert.match(htmlEncontros({ encontros: s }), /✓ com folga · sem lugar para pino: abri a folga, cole direto/);
});

test('tamanho 80 % e 120 %: as peças mudam, a folga e o pino não', () => {
  const braco = () => modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([15, 15], 4, 10, 40)]]);
  const p = receita(acharEncontros(braco())), q = receita(acharEncontros(empilhadas()));
  for (const fator of [0.8, 1.2]) {
    const m = braco(), info = encaixarAsPecas(m, { ...p, escala: { fator, objetos: [0, 1] } });
    assert.ok(info.encontros[0].feito);
    perto(info.encontros[0].folga, FOLGA, 0.02, `folga a ${fator}`);
    medidas(m, 0).forEach((x, e) => perto(x, [30, 30, 20][e] * fator, 1e-3, 'corpo'));
    const [corpo, b] = solidos(m);
    assert.ok(junto(corpo, b) < 1e-6);
    perto(corpo.minGap(b, 2), FOLGA, 0.06, 'a menor folga');
    perto(b.boundingBox().max[2] - corpo.boundingBox().min[2], 40 * fator, 1e-3, 'continuam montadas');
    const n = empilhadas();
    encaixarAsPecas(n, { ...q, escala: { fator, objetos: [0, 1] } });
    perto(medidas(n, 2)[0], 12, 0.01, 'o pino é o mesmo');
  }
  assert.match(operacao('encaixar-pecas').rotulo({ ...p, escala: { fator: 0.8, objetos: [0, 1] } }), /tamanho 80 %/);
  const m = braco(), res = aplicarReceitas(m, [{ tipo: 'encaixar-pecas', params: { ...p, escala: { fator: 1.2, objetos: [0, 1] } } }]);
  assert.equal(res.falhas.length, 0);
});

test('tamanho: peças espalhadas mudam no lugar e a montagem acompanha', () => {
  const m = modelo([['Corpo', caixa([0, 0, 0], [30, 30, 20])], ['Braço', cano([15, 15], 4, 10, 40)]]);
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  m.objetos.forEach((o, i) => { o.matriz = [...I, i * 80, 0, 0]; o.montagem = { transform: [...I, 0, 0, 0].join(' ') }; });
  for (let v = 8 * 3; v < m.posicoes.length; v += 3) m.posicoes[v] += 80;
  const r = acharEncontros(m);
  assert.equal(r.montagem, true);
  encaixarAsPecas(m, { ...receita(r), escala: { fator: 1.2, objetos: [0, 1] } });
  const V = posicoesDeMontagem(m), ps = pecasDaMalha(m, V);
  assert.ok(V, 'a montagem continua valendo');
  perto(ps[1].max[2] - ps[0].min[2], 48, 0.01, 'montado no tamanho novo');
  perto(ps[1].min[0] - ps[0].min[0], 11 * 1.2, 0.05, 'no lugar certo');
});

test('tamanho: quando refazer o encaixe, quando só avisar', () => {
  const objetos = [{}, {}, {}, { pino: { entre: [] } }];
  const passo = (tipo, params) => ({ tipo, params });
  const enc = (escala) => passo('encaixar-pecas', { pares: [{ entra: [1, 0], recebe: [0, 0] }], ...(escala ? { escala } : {}) });
  const f = [0.8, 0.8, 0.8];
  assert.deepEqual(tamanhoNoEncaixe([passo('consertar', {}), enc(), passo('placas', {})], objetos, [0, 1, 3], f).params.escala, { fator: 0.8, objetos: [0, 1] });
  const de = tamanhoNoEncaixe([enc({ fator: 0.8, objetos: [0, 1] })], objetos, [0, 1], [1.25, 1.25, 1.25]);
  assert.equal(de.params.escala, undefined);
  assert.equal(de.total, 1);
  assert.equal(tamanhoNoEncaixe([enc(), enc()], objetos, [0, 1], f).i, 0);
  assert.match(tamanhoNoEncaixe([enc()], objetos, [0], f).aviso, /todas as peças/);
  assert.match(tamanhoNoEncaixe([enc()], objetos, [0, 1], [1, 1, 2]).aviso, /proporção/);
  assert.equal(tamanhoNoEncaixe([enc()], objetos, [2], f), null);
  assert.equal(tamanhoNoEncaixe([enc(), passo('cortar', {})], objetos, [0, 1], f), null);
  assert.equal(tamanhoNoEncaixe([], objetos, [0, 1], f), null);
});

/** Várias cascas num objeto só. */
function numObjeto(...cascas) {
  const m = modelo(cascas.map((c, i) => [`c${i}`, c])), n = m.indices.length / 3;
  m.objetos = [{ ...m.objetos[0], nome: 'Boneco', primeiroTriangulo: 0, numTriangulos: n, partes: [{ ...m.objetos[0].partes[0], primeiroTriangulo: 0, numTriangulos: n }] }];
  m.placas[0].objetos = [0];
  return m;
}

test('partes soltas: a que flutua avisa; a que toca, atravessa, está dentro ou na mesa não', () => {
  const corpo = caixa([0, 0, 0], [30, 30, 40]);
  const quantas = (...c) => acharSoltas(numObjeto(corpo, ...c)).length;
  assert.equal(quantas(caixa([10, 10, 40.3], [16, 16, 43])), 1, 'a 0,3 mm');
  assert.equal(quantas(caixa([10, 10, 40], [16, 16, 43])), 0, 'encostada');
  assert.equal(quantas(caixa([10, 10, 38], [16, 16, 43])), 0, 'atravessa');
  assert.equal(quantas(caixa([10, 10, 10], [16, 16, 16])), 0, 'por dentro');
  assert.equal(quantas(caixa([40, 10, 0], [46, 16, 6])), 0, 'na mesa');
  assert.equal(quantas(caixa([10, 10, 40.3], [16, 16, 43]), caixa([12, 12, 42], [14, 14, 50])), 1, 'duas presas uma na outra');
  assert.equal(quantas(caixa([10, 10, 45], [16, 16, 48]), caixa([12, 12, 39], [14, 14, 46])), 0, 'presa por outra');
  // faces em cruz: nenhum canto de uma cai na outra
  const barra = caixa([-20, 10, 40], [50, 12, 42]);
  assert.equal(acharSoltas(numObjeto(barra, caixa([10, -20, 42], [12, 50, 44]))).length, 0, 'em cruz');
  assert.equal(acharSoltas(numObjeto(corpo)).length, 0);
  // as duas metades do cabelo, uma longe da outra, cada uma encostada na cabeça (outra peça)
  const m = numObjeto(caixa([0, 0, 0], [5, 30, 40]), caixa([25, 0, 10], [30, 30, 40]), caixa([5, 0, 0], [25, 30, 30]));
  assert.equal(acharSoltas(m).length, 0, 'uma peça só, tudo junto');
  const o = m.objetos[0], fatia = (nome, t0, n) => ({ ...o, nome, primeiroTriangulo: t0, numTriangulos: n, partes: [{ ...o.partes[0], primeiroTriangulo: t0, numTriangulos: n }] });
  m.objetos = [fatia('Cabelo', 0, 24), fatia('Cabeça', 24, 12)];
  assert.equal(acharSoltas(m).length, 0, 'presas pela outra peça');
  m.objetos.pop();
  assert.equal(acharSoltas(m).length, 1, 'sem a cabeça, uma metade fica solta');
});

test('partes soltas: Conferir a malha, Encaixar peças e Separar avisam', () => {
  // a folha fica dentro da caixa do corpo (um U), como no boneco do Tripo
  const u = () => numObjeto(caixa([0, 0, 0], [30, 30, 5]), caixa([0, 0, 4], [5, 30, 40]), caixa([25, 0, 4], [30, 30, 40]), caixa([12, 12, 12], [18, 18, 18]));
  const d = diagnosticar(u(), {});
  assert.equal(d.total.soltas, 1);
  assert.equal(d.marcas.soltas.length, 12 * 9);
  const item = itensDoDiagnostico(d).find((i) => i.chave === 'soltas');
  assert.ok(item.temMarca && !item.consertavel && /1 parte solta/.test(item.texto));
  const r = acharEncontros(u());
  assert.deepEqual(r.partesSoltas, [{ nome: 'Boneco', lado: 6 }]);
  assert.match(htmlEncontros({ encontros: { analise: r, trocados: new Set(), escolhas: new Map() } }), /1 parte solta<?[^]*Boneco[^]*cairia[^]*data-encontros-partes/);
  const oca = numObjeto(caixa([0, 0, 0], [30, 30, 30]), caixa([12, 12, 12], [18, 18, 18]));
  assert.throws(() => organizar.aplicar(oca, { acao: 'separar', objetos: [0] }), /pedaços soltos.*varinha/);
  assert.throws(() => organizar.aplicar(numObjeto(caixa([0, 0, 0], [9, 9, 9])), { acao: 'separar', objetos: [0] }), /uma casca só/);
});

test('tamanho ao abrir: 1 metro certinho pergunta, e o boneco em peças não desmonta', () => {
  assert.equal(tamanhoSuspeito(1000).motivo, 'grande');
  assert.equal(tamanhoSuspeito(999.99999).motivo, 'grande');
  assert.equal(tamanhoSuspeito(990), null);
  const novo = () => modelo([['Corpo', caixa([0, 0, 0], [300, 300, 200])], ['Braço', cano([150, 150], 40, 100, 1000)]]);
  const m = novo(), antes = acharEncontros(m).encontros[0].medidas[1].fundo;
  escalar.aplicar(m, { antes: 1000, depois: 150, juntas: true });
  const e = acharEncontros(m).encontros[0];
  perto(e.medidas[1].fundo, antes * 0.15, 0.3, 'entra o mesmo tanto, na proporção');
  // projeto antigo (receita sem "juntas"): continua como era
  const velho = novo();
  escalar.aplicar(velho, { antes: 1000, depois: 150 });
  perto(Math.min(...velho.posicoes.filter((_, i) => i % 3 === 2 && i >= 24)), 100, 1e-6, 'o braço fica na altura antiga');
});

test('Patrick espalhado nas placas, a 80 % e 120 %: braço na manga com a mesma folga', async () => {
  const dados = new Uint8Array(readFileSync(new URL('../modelos/tripo_convert_22b41b5c_fatiador.3mf', import.meta.url)));
  const m0 = await ler3mf(dados, JSZip), r = acharEncontros(m0), e = r.encontros.find((x) => x.filho === 1);
  const par = { entra: [r.pecas[1].objeto, 0], recebe: [r.pecas[10].objeto, 0], direcao: e.medidas[1].direcao };
  for (const fator of [0.8, 1.2]) {
    const m = fator === 0.8 ? m0 : await ler3mf(dados, JSZip), antes = medidas(m, par.recebe[0]);
    const info = encaixarAsPecas(m, { folga: FOLGA, montagem: r.montagem, pares: [par], escala: { fator, objetos: m.objetos.map((_, i) => i) } });
    assert.ok(info.encontros[0].feito, info.avisos.join(' '));
    perto(info.encontros[0].folga, FOLGA, 0.05, `folga a ${fator}`);
    assert.ok(info.encontros[0].fina < 5, `parede fina a ${fator}: ${info.encontros[0].fina} mm²`);
    perto(Math.max(...medidas(m, par.recebe[0])) / Math.max(...antes), fator, 0.02, 'tamanho da manga');
  }
});
