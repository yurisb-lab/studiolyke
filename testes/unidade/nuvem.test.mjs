// Personalização, bloco 4.10: os modelos iguais em todos os aparelhos (nuvem).
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as armazenamento from '../../js/base/armazenamento.js';
import { criarBanco } from '../../js/base/nuvem/firestore.js';
import { emFila } from '../../js/base/fila.js';
import { nuvemFalsa } from '../ajuda/nuvem.mjs';
import { fazerPacote, abrirPacote } from '../../js/personalizacao/pacote.js';
import { sincronizar, baixarModelo, esperando, TAMANHO_DO_PEDACO, ESPERA_DO_DESFAZER } from '../../js/personalizacao/sincronizar.js';
import { guardarArquivo, listarArquivos, lerArquivo, mudarArquivo, mudarProjeto, tirarArquivo, trazerArquivo } from '../../js/personalizacao/guardar.js';
import { guardarFonte, listarFontes, tirarFonte } from '../../js/personalizacao/fontes-proprias.js';

// Dois aparelhos num teste só: troca o que está guardado.
const guardados = new Map();
let aqui = 'pc';
async function irPara(aparelho) {
  const tudo = new Map();
  for (const k of await armazenamento.listar('perfis')) { tudo.set(k, await armazenamento.ler('perfis', k)); await armazenamento.apagar('perfis', k); }
  guardados.set(aqui, tudo);
  for (const [k, v] of guardados.get(aparelho) || []) await armazenamento.gravar('perfis', k, v);
  aqui = aparelho;
}
const quadrado = [[{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]];
const achado = { z0: 0, z1: 1, parte: 0, lado: 'topo', tipo: 'solta', angulo: 0, fundo: quadrado, pedacos: [{ forma: quadrado, marcado: true }] };
const FOTO = 'data:image/png;base64,iVBORw0KGgo=';
const bytes = (n, semente = 7) => Uint8Array.from({ length: n }, (_, i) => (i * semente + (i >> 8)) & 255);
const dadosDe = (b, nome = 'a.3mf') => ({ arquivo: new Blob([b]), nomeDoArquivo: nome, achado, texto: 'Maria', fonte: 'fredoka', medida: { giro: 0, altura: 9, espacamento: 0, engrossar: 0, x: 0, y: 0 } });
const novo = (nome, b = bytes(300), arq) => guardarArquivo({ nome, texto: 'Maria', tamanho: [1, 2, 3], miniatura: FOTO, dados: dadosDe(b, arq) });
const ver = async (blob) => new Uint8Array(await blob.arrayBuffer());
const nomes = async () => (await listarArquivos()).map((f) => f.nome).sort().join();
let nuvem, banco;
const bancoDe = (cracha) => criarBanco({ projeto: 'p', cracha, buscar: nuvem.buscar, esperar: async () => {} });

beforeEach(async () => {
  for (const k of await armazenamento.listar('perfis')) await armazenamento.apagar('perfis', k);
  guardados.clear();
  aqui = 'pc';
  mock.timers.reset();
  nuvem = nuvemFalsa();
  banco = bancoDe(async () => 'yuri');
});
/** Passa o tempo do "Desfazer". */
const depois = () => { mock.timers.enable({ apis: ['Date'], now: Date.now() + ESPERA_DO_DESFAZER + 1 }); };

test('pacote: 3MF vai como é, STL vai comprimido, e os dois voltam iguais; estragado explica', async () => {
  const b = new Uint8Array(200000).fill(9);
  for (const comprimido of [true, false]) {
    const p = await fazerPacote({ texto: 'João', n: 1 }, new Blob([b]), comprimido);
    assert.equal(p.gzip, !comprimido);
    assert.ok(comprimido ? p.blob.size > 200000 : p.blob.size < 5000);
    const v = await abrirPacote(p.blob, p.gzip);
    assert.deepEqual(v.saber, { texto: 'João', n: 1 });
    assert.deepEqual(await ver(v.arquivo), b);
  }
  await assert.rejects(abrirPacote(new Blob([bytes(50)]), false), /estragado/);
  await assert.rejects(abrirPacote(new Blob([bytes(50)]), true), /estragado/);
});

test('o que entra no PC aparece no celular com foto, e o arquivo só baixa quando abre, igual byte a byte', async () => {
  const grande = bytes(TAMANHO_DO_PEDACO * 2 + 12345), f = await novo('Chaveiro Maria', grande);
  await mudarArquivo(f.id, { receita: { lista: 'Cliente Fulano' } });
  await novo('Placa', bytes(5000), 'placa.stl');
  assert.equal(await esperando(), 2);
  const vistos = [];
  assert.deepEqual(await sincronizar(banco, { aoProgresso: (p) => vistos.push(p.fracao) }), { recebidos: 0, mandados: 2 });
  assert.equal(await esperando(), 0);
  assert.equal(nuvem.pedacos().length, 4);
  assert.ok(vistos.includes(1));
  assert.ok(!JSON.stringify([...nuvem.docs]).includes('Fulano'), 'a lista de clientes não sobe');
  await irPara('celular');
  assert.equal((await sincronizar(banco)).recebidos, 2);
  const [c] = (await listarArquivos()).filter((x) => x.nome === 'Chaveiro Maria');
  assert.ok(c.semDados && c.miniatura === FOTO && c.id === f.id && await lerArquivo(c.id) === null);
  nuvem.pedidos.length = 0;
  await baixarModelo(banco, c.id, () => {});
  assert.equal(nuvem.pedidos.length, 3);
  const d = await lerArquivo(c.id);
  assert.deepEqual(await ver(d.arquivo), grande);
  assert.deepEqual([d.texto, d.fonte, d.nomeDoArquivo, d.achado], ['Maria', 'fredoka', 'a.3mf', achado]);
  assert.ok(!(await listarArquivos()).find((x) => x.id === c.id).semDados);
  assert.deepEqual(await sincronizar(banco), { recebidos: 0, mandados: 0 }, 'nada para fazer de novo');
});

test('letras refeitas num aparelho: o outro recebe a versão nova e a velha sai da nuvem', async () => {
  const f = await novo('Tag');
  await sincronizar(banco);
  await irPara('celular');
  await sincronizar(banco);
  await baixarModelo(banco, f.id, () => {});
  await mudarArquivo(f.id, { receita: { corBase: 2 } }); // só usou: não sobe
  assert.equal(await esperando(), 0);
  await irPara('pc');
  await mudarArquivo(f.id, { nome: 'Tag nova' }, { ...dadosDe(bytes(400, 3)), texto: 'Ana' });
  await sincronizar(banco);
  assert.equal(nuvem.pedacos().length, 1);
  await irPara('celular');
  assert.equal((await sincronizar(banco)).recebidos, 1);
  const [c] = await listarArquivos();
  assert.ok(c.semDados && c.nome === 'Tag nova' && c.receita.corBase === 2);
  await baixarModelo(banco, f.id, () => {});
  assert.equal((await lerArquivo(f.id)).texto, 'Ana');
});

test('mudar o nome e o grupo do projeto: sobe só a ficha, até do celular que não baixou o arquivo', async () => {
  const f = await novo('Tag');
  await sincronizar(banco);
  await irPara('celular');
  await sincronizar(banco);
  const antes = nuvem.pedidos.length, pedacos = nuvem.pedacos().join();
  await mudarProjeto([f.id], { nome: 'Tag da escola', grupo: 'Escola' });
  assert.equal(await esperando(), 1);
  await sincronizar(banco);
  assert.deepEqual([await esperando(), nuvem.pedidos.slice(antes).join(), nuvem.pedacos().join() === pedacos], [0, 'runQuery,commit', true]);
  await irPara('pc');
  assert.equal((await sincronizar(banco)).recebidos, 1);
  let [c] = await listarArquivos();
  assert.deepEqual([c.nome, c.grupo, !!c.semDados], ['Tag da escola', 'Escola', false]);
  assert.ok(await lerArquivo(f.id));
  assert.equal((await sincronizar(banco)).recebidos, 0, 'não fica recebendo o mesmo');
  // mudou o nome aqui e as letras lá: ficam os dois
  await mudarProjeto([f.id], { nome: 'Do PC' });
  await irPara('celular');
  await baixarModelo(banco, f.id, () => {});
  await mudarArquivo(f.id, {}, { ...dadosDe(bytes(400, 3)), texto: 'Ana' });
  await sincronizar(banco);
  await irPara('pc');
  await sincronizar(banco);
  [c] = await listarArquivos();
  assert.deepEqual([c.nome, c.semDados], ['Do PC', true]);
  await baixarModelo(banco, f.id, () => {});
  assert.equal((await lerArquivo(f.id)).texto, 'Ana');
  await irPara('celular');
  await sincronizar(banco);
  assert.equal((await listarArquivos())[0].nome, 'Do PC');
});

test('os 16 cartões da primeira leva já na nuvem: o nome antigo não volta por cima', async () => {
  await trazerArquivo({ id: 'lyke-redondo1', nome: 'Redondo vazado, coração', texto: 'VERA', quando: 1, miniatura: FOTO }, dadosDe(bytes(300)));
  await sincronizar(banco);
  // como a versão de antes gravou: sem projeto, com o desenho no nome
  const d = nuvem.docs.get('casa/principal/itens/lyke-redondo1');
  d.ficha = { stringValue: JSON.stringify({ nome: 'Redondo vazado, coração', texto: 'VERA', quando: 1, bytes: 300, miniatura: FOTO }) };
  const certo = (f) => assert.deepEqual([f.nome, f.desenho, f.projeto, f.grupo], ['Redondo vazado', 'coração', 'lyke-redondo', 'Chaveiros']);
  await sincronizar(banco);
  certo((await listarArquivos())[0]);
  await irPara('celular');
  await sincronizar(banco);
  certo((await listarArquivos())[0]);
});

test('apagar some no outro aparelho, mas só depois do "Desfazer"', async () => {
  const f = await novo('Um'), g = await novo('Dois');
  await sincronizar(banco);
  const voltar = await tirarArquivo(f.id);
  await sincronizar(banco);
  assert.equal(nuvem.pedacos().length, 2, 'ainda dá para desfazer');
  assert.equal(await nomes(), 'Dois', 'e não volta sozinho');
  await voltar();
  assert.equal(await esperando(), 0);
  await tirarArquivo(g.id);
  depois();
  await sincronizar(banco);
  assert.equal(nuvem.pedacos().length, 1);
  await irPara('celular');
  await sincronizar(banco);
  assert.equal(await nomes(), 'Um');
});

test('desfazer depois que a nuvem já soube: sobe de novo; e um modelo não baixado, apagado e desfeito, continua podendo baixar', async () => {
  const f = await novo('Um');
  await sincronizar(banco);
  await irPara('celular');
  await sincronizar(banco);
  await (await tirarArquivo(f.id))();
  await baixarModelo(banco, f.id, () => {});
  const voltar = await tirarArquivo(f.id);
  depois();
  await sincronizar(banco);
  assert.equal(nuvem.pedacos().length, 0);
  await voltar();
  await sincronizar(banco);
  assert.equal(nuvem.pedacos().length, 1);
  await irPara('pc');
  await sincronizar(banco);
  assert.equal(await nomes(), 'Um');
});

test('apagou num e refez as letras no outro: o modelo não se perde. Mudou nos dois: fica o último, sem sobra na nuvem', async () => {
  const f = await novo('Um');
  await sincronizar(banco);
  await irPara('celular');
  await sincronizar(banco);
  await baixarModelo(banco, f.id, () => {});
  await mudarArquivo(f.id, { nome: 'Do celular' }, dadosDe(bytes(310)));
  await irPara('pc');
  await mudarArquivo(f.id, { nome: 'Do PC' }, dadosDe(bytes(320)));
  await sincronizar(banco);
  await irPara('celular');
  await sincronizar(banco);
  assert.equal(nuvem.pedacos().length, 1);
  await irPara('pc');
  await sincronizar(banco);
  assert.equal(await nomes(), 'Do celular');
  await tirarArquivo(f.id);
  depois();
  await sincronizar(banco);
  await irPara('celular');
  await mudarArquivo(f.id, { nome: 'Refeito' }, dadosDe(bytes(330)));
  await sincronizar(banco);
  await irPara('pc');
  await sincronizar(banco);
  assert.equal(await nomes(), 'Refeito');
});

test('a internet cai no meio: nada aparece pela metade, e depois continua sem sobrar nada', async () => {
  await novo('Grande', bytes(TAMANHO_DO_PEDACO * 3));
  let n = 0;
  nuvem.cair = (url, corpo) => corpo && corpo.includes('/pedacos/') && ++n > 2;
  await assert.rejects(sincronizar(banco), (e) => e.motivo === 'internet');
  assert.equal(nuvem.itens().length, 0);
  // a ficha chega lá, mas a resposta se perde
  const antes = nuvem.buscar;
  nuvem.cair = () => false;
  let perder = true;
  banco = criarBanco({ projeto: 'p', cracha: async () => 'yuri', esperar: async () => {}, buscar: async (u, o) => { const r = await antes(u, o); if (perder && o.body && o.body.includes('/itens/')) throw new TypeError('caiu'); return r; } });
  await assert.rejects(sincronizar(banco), (e) => e.motivo === 'internet');
  perder = false;
  assert.deepEqual(await sincronizar(banco), { recebidos: 1, mandados: 0 });
  assert.equal(nuvem.pedacos().length, 4);
  assert.equal(await esperando(), 0);
});

test('conta sem acesso explica; crachá vencido pede outro; limite do dia avisa', async () => {
  await assert.rejects(sincronizar(bancoDe(async () => 'estranho')), (e) => e.motivo === 'acesso');
  const pedidos = [];
  await sincronizar(bancoDe(async (de) => { pedidos.push(de); return de ? 'yuri' : 'vencido'; }));
  assert.deepEqual(pedidos.slice(0, 2), [false, true]);
  nuvem.buscar = async () => ({ ok: false, status: 429 });
  await assert.rejects(sincronizar(bancoDe(async () => 'yuri')), (e) => e.motivo === 'limite');
});

test('os mesmos modelos já nos dois aparelhos (pela cópia em ZIP): não duplica', async () => {
  const f = await novo('Um'), dados = await lerArquivo(f.id);
  await sincronizar(banco);
  const [ficha] = await listarArquivos();
  await irPara('celular');
  await trazerArquivo(ficha, dados);
  assert.ok(!(await listarArquivos())[0].nuvem, 'a marca da nuvem não vem na cópia');
  await sincronizar(banco);
  assert.equal(nuvem.itens().length, 1);
  assert.equal(await nomes(), 'Um');
  assert.ok(await lerArquivo(f.id));
});

test('fonte enviada vai junto, já baixada, e some quando apaga', async () => {
  const f = await guardarFonte({ nome: 'Minha', arquivo: new Blob([bytes(900)]) });
  await sincronizar(banco);
  await irPara('celular');
  assert.equal((await sincronizar(banco)).recebidos, 1);
  const [c] = await listarFontes();
  assert.deepEqual([c.id, c.nome, await ver(c.arquivo)], [f.id, 'Minha', bytes(900)]);
  await tirarFonte(c.id);
  depois();
  await sincronizar(banco);
  await irPara('pc');
  await sincronizar(banco);
  assert.equal((await listarFontes()).length, 0);
});

test('mais de 100 modelos vêm todos; item estranho na nuvem é ignorado', async () => {
  const s = (v) => ({ stringValue: v }), i = (v) => ({ integerValue: String(v) }), t = (n) => ({ timestampValue: new Date(Date.parse('2026-12-28T10:00:00Z') + n).toISOString() });
  for (let n = 0; n < 230; n++) nuvem.docs.set(`casa/principal/itens/m${n}`, { tipo: s('arquivo'), ficha: s(JSON.stringify({ nome: `M${n}`, texto: 'x', miniatura: 'javascript:alert(1)' })), geracao: s('g'), pedacos: i(1), bytes: i(9), alterado: t(Math.floor(n / 7)) });
  nuvem.docs.set('casa/principal/itens/ruim', { tipo: s('arquivo'), ficha: s('{'), alterado: t(5) });
  nuvem.docs.set('casa/principal/itens/propria:x', { tipo: s('fonte'), ficha: s('{"nome":"F"}'), geracao: s('g'), pedacos: i(1), bytes: i(9), alterado: t(6) });
  const w = console.warn;
  console.warn = () => {};
  try { assert.equal((await sincronizar(banco)).recebidos, 230); } finally { console.warn = w; }
  assert.ok((await listarArquivos()).every((f) => f.miniatura === null));
});

test('duas mudanças ao mesmo tempo na lista: nenhuma se perde', async () => {
  const f = await novo('Um');
  await Promise.all([novo('Dois'), mudarArquivo(f.id, { usado: 5 }), novo('Três'), mudarArquivo(f.id, { receita: { a: 1 } })]);
  assert.equal(await nomes(), 'Dois,Três,Um');
  const um = (await listarArquivos()).find((x) => x.id === f.id);
  assert.deepEqual([um.usado, um.receita], [5, { a: 1 }]);
  await assert.rejects(emFila('x', async () => { throw new Error('ops'); }), /ops/);
  assert.equal(await emFila('x', async () => 3), 3, 'um erro não trava a fila');
});

test('a regra de acesso exige login, e-mail conferido e estar na lista; nenhum e-mail de verdade no repositório', () => {
  const regra = readFileSync(new URL('../../docs/firebase-regras.txt', import.meta.url), 'utf8');
  assert.match(regra, /request\.auth != null\s+&& request\.auth\.token\.email_verified == true\s+&& request\.auth\.token\.email in \[/);
  assert.deepEqual([...regra.matchAll(/[\w.]+@[\w.]+/g)].map((m) => m[0]), ['primeiro@exemplo.com', 'segundo@exemplo.com']);
});
