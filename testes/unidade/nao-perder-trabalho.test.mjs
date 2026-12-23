// Etapa 1.14a: não perder trabalho na Oficina. Cada aba com o próprio rascunho e os
// próprios pontos de restauração, limpeza que respeita as outras abas, número fixo das
// peças e histórico que volta quando uma mudança não dá certo.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as armazenamento from '../../js/base/armazenamento.js';
import * as abas from '../../js/base/abas.js';
import * as rascunhos from '../../js/base/rascunhos.js';
import * as projetos from '../../js/base/projetos.js';
import { Historico } from '../../js/base/historico.js';
import { aplicarReceitas, operacao, numerarDepoisDe } from '../../js/base/operacoes.js';
import { garantirEstrutura, numerarPecas } from '../../js/base/projeto.js';
import { cuboGrade, juntarObjetos } from '../modelos-reparo.mjs';

// --- navegador de mentira: banco na memória e travas (Web Locks) ----------------------

let dados;
const col = (c) => { if (!dados.has(c)) dados.set(c, new Map()); return dados.get(c); };
let presas; // travas presas por "outras abas": nome -> modo
function locks() {
  return {
    async request(nome, opcoes, fazer) {
      if (typeof opcoes === 'function') { fazer = opcoes; opcoes = {}; }
      const modo = opcoes.mode || 'exclusive';
      const presa = presas.get(nome);
      if (presa && !(presa === 'shared' && modo === 'shared')) {
        if (opcoes.ifAvailable) return fazer(null);
        if (opcoes.signal) {
          await new Promise((r) => opcoes.signal.addEventListener('abort', r, { once: true }));
          throw new Error('desistiu');
        }
        throw new Error(`o teste não espera a trava ${nome}`);
      }
      presas.set(nome, modo);
      try { return await fazer({ name: nome }); } finally { presas.delete(nome); }
    },
    query: async () => ({ held: [...presas].map(([name, mode]) => ({ name, mode })) }),
  };
}
function navegadorCom(extra) {
  Object.defineProperty(globalThis, 'navigator', { value: extra, configurable: true, writable: true });
}
const abrirAba = (aba) => presas.set(`fatiador-aba:${aba}`, 'exclusive');

beforeEach(() => {
  dados = new Map();
  presas = new Map();
  navegadorCom({ locks: locks() });
  armazenamento.usarAdaptador({
    nome: 'teste',
    ler: async (c, k) => col(c).get(k),
    gravar: async (c, k, v) => { col(c).set(k, v); },
    apagar: async (c, k) => { col(c).delete(k); },
    listar: async (c) => [...col(c).keys()],
  });
});

const registro = (nome, { alterado = 1, id = null, passos = 1, chave = `arq-${nome}`, anexo = null } = {}) => ({
  id, nome, alterado, base: { nome: `${nome}.stl`, chaveArquivo: chave }, posicao: passos, selecoes: [],
  passos: Array.from({ length: passos }, (_, i) => (anexo && i === 0 ? { tipo: 'adicionar', params: { chave: anexo } } : { tipo: 'filamento', params: {} })),
});

// --- rascunhos --------------------------------------------------------------------------

test('continuar de onde parou: só o trabalho de aba que fechou, o mais novo primeiro', async () => {
  col('projetos').set('__rascunho', registro('antigo', { alterado: 10 })); // das versões até a v0.1.54
  assert.equal((await rascunhos.rascunhoParaContinuar()).registro.nome, 'antigo', 'o rascunho da versão anterior não se perde');
  col('projetos').set('__rascunho:a', registro('A', { alterado: 30 }));
  col('projetos').set('__rascunho:b', registro('B', { alterado: 20 }));
  col('projetos').set('__rascunho:c', registro('só aberto', { alterado: 99, passos: 0 }));
  assert.equal((await rascunhos.rascunhoParaContinuar()).registro.nome, 'A');
  abrirAba('a');
  const r = await rascunhos.rascunhoParaContinuar();
  assert.deepEqual([r.chave, r.registro.nome], ['__rascunho:b', 'B'], 'o trabalho aberto em outra aba não é oferecido');
  // o rascunho desta aba é outro registro e não some com o das outras
  await rascunhos.gravarRascunho(registro('meu'));
  assert.ok(col('projetos').has(`__rascunho:${abas.idDaAba()}`));
  assert.equal(col('projetos').get('__rascunho:a').nome, 'A');
  assert.equal((await rascunhos.rascunhoParaContinuar()).registro.nome, 'B', 'nem o desta aba');
});

test('recarregar a página: cada aba volta ao próprio trabalho', async () => {
  const guardado = new Map([['fatiador-aba', 'b']]);
  globalThis.sessionStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) };
  try {
    const nova = await import('../../js/base/abas.js?recarregada');
    assert.equal(nova.idAnterior(), 'b');
  } finally { delete globalThis.sessionStorage; }
});

test('rascunhos de abas fechadas: ficam dois; o resto sem nome vira projeto "não salvo"', async () => {
  col('projetos').set('__rascunho:viva', registro('viva', { alterado: 1 }));
  abrirAba('viva');
  col('projetos').set('__rascunho:1', registro('um', { alterado: 40 }));
  col('projetos').set('__rascunho:2', registro('dois', { alterado: 30 }));
  col('projetos').set('__rascunho:3', registro('três', { alterado: 20 }));
  col('projetos').set('__rascunho:4', registro('com nome', { alterado: 10, id: 'proj-x' }));
  col('projetos').set('__rascunho:5', registro('vazio', { alterado: 50, passos: 0 }));
  await projetos.arrumarRascunhos();
  assert.deepEqual([...col('projetos').keys()].filter((k) => k.startsWith('__')).sort(), ['__rascunho:1', '__rascunho:2', '__rascunho:viva']);
  const lista = await projetos.listarProjetos();
  assert.deepEqual(lista.map((p) => [p.nome, p.auto]), [['três', true]], 'nenhum trabalho sem nome some calado');
  // sem saber quem está aberta: não mexe
  col('projetos').set('__rascunho:6', registro('seis', { alterado: 5 }));
  navegadorCom({});
  await projetos.arrumarRascunhos();
  assert.ok(col('projetos').has('__rascunho:6'));
});

test('projeto aberto em outra aba é reconhecido', async () => {
  col('projetos').set('__rascunho:a', registro('A', { id: 'proj-1' }));
  assert.equal(await projetos.abertoEmOutraAba('proj-1'), false, 'a aba já fechou');
  abrirAba('a');
  assert.equal(await projetos.abertoEmOutraAba('proj-1'), true);
  assert.equal(await projetos.abertoEmOutraAba('proj-2'), false);
  assert.equal(await projetos.abertoEmOutraAba(null), false);
});

// --- pontos de restauração e arquivos ----------------------------------------------------

test('pontos de restauração: a limpeza só leva os de abas fechadas', async () => {
  const agora = Date.now(), dia = 24 * 3600 * 1000;
  const id = (quando) => `${quando.toString(36)}-1-abc`;
  const meu = await projetos.gravarPonto({ meu: true });
  abrirAba('viva');
  for (const c of [`ponto:viva:${id(agora - 9 * dia)}`, `ponto:morta:${id(agora)}`, `ponto-${id(agora - 1000)}`, `ponto-${id(agora - 2 * dia)}`]) col('pontos-restauracao').set(c, {});
  assert.equal(await projetos.apagarPontosSemAba(agora), 2);
  assert.deepEqual([...col('pontos-restauracao').keys()], [meu, `ponto:viva:${id(agora - 9 * dia)}`, `ponto-${id(agora - 1000)}`]);
  // navegador sem travas: só o que tem mais de um dia
  navegadorCom({});
  col('pontos-restauracao').set(`ponto:outra:${id(agora - 1000)}`, {});
  assert.equal(await projetos.apagarPontosSemAba(agora), 1);
  assert.ok(col('pontos-restauracao').has(`ponto:outra:${id(agora - 1000)}`));
});

test('limpeza dos arquivos: não leva o original nem o modelo adicionado de outra aba', async () => {
  for (const k of ['arq-A', 'arq-peca', 'arq-meu', 'arq-sobra']) col('arquivos').set(k, new Blob([k]));
  col('projetos').set('__rascunho:a', registro('A', { anexo: 'arq-peca' }));
  await projetos.gravarRascunho(registro('meu'));
  assert.equal(await projetos.limparArquivos(), 1);
  assert.deepEqual([...col('arquivos').keys()], ['arq-A', 'arq-peca', 'arq-meu']);
});

test('arquivo guardado que ainda não tem dono: a limpeza espera', async () => {
  await projetos.usandoArquivos(async () => {
    const chave = await projetos.guardarArquivo(new Blob(['novo']));
    assert.equal(await projetos.limparArquivos(), 0, 'alguém está guardando: não limpa agora');
    assert.ok(await projetos.lerArquivo(chave));
    await projetos.gravarRascunho(registro('novo', { chave }));
  });
  assert.equal(await projetos.limparArquivos(), 0);
  assert.equal(col('arquivos').size, 1);
});

test('pede ao navegador para não apagar os projetos quando o disco encher', async () => {
  let pedidos = 0;
  navegadorCom({ storage: { persisted: async () => false, persist: async () => { pedidos++; return true; } } });
  assert.equal(await armazenamento.protegerGuardados(), true);
  await armazenamento.protegerGuardados();
  assert.equal(pedidos, 1, 'uma vez por visita');
});

// --- número fixo das peças ------------------------------------------------------------------

const tres = () => {
  const m = juntarObjetos(['A', 'B', 'C'].map((nome, i) => ({ geo: cuboGrade(20, 2, [40 * i, 0, 0]), nome })));
  return numerarPecas(garantirEstrutura(m));
};
const uids = (m) => Object.fromEntries(m.objetos.map((o) => [o.nome, o.uid]));
/** Aplica como o app faz (operar no worker). */
const fazer = (m, tipo, params) => { operacao(tipo).aplicar(m, params, {}); return numerarDepoisDe(tipo, m); };

test('uid: excluir muda o índice, não o número; refazer os passos dá os mesmos números', () => {
  const m = tres();
  const antes = uids(m);
  assert.equal(new Set(Object.values(antes)).size, 3);
  fazer(m, 'pecas', { acao: 'excluir', objetos: [0] });
  assert.deepEqual(uids(m), { B: antes.B, C: antes.C });
  fazer(m, 'pecas', { acao: 'duplicar', objetos: [0], copias: 2 });
  assert.equal(m.objetos[0].uid, antes.B, 'a original continua com o número dela');
  assert.equal(new Set(m.objetos.map((o) => o.uid)).size, 4, 'cada cópia ganha um');
  const refeito = tres();
  aplicarReceitas(refeito, [{ tipo: 'pecas', params: { acao: 'excluir', objetos: [0] } }, { tipo: 'pecas', params: { acao: 'duplicar', objetos: [0], copias: 2 } }]);
  assert.deepEqual(refeito.objetos.map((o) => o.uid), m.objetos.map((o) => o.uid));
  assert.equal(refeito.proximoUid, m.proximoUid);
});

test('uid: peça separada vira peças novas; o modelo adicionado também', () => {
  const m = tres();
  const antes = uids(m);
  fazer(m, 'organizar', { acao: 'juntar', objetos: [0, 1] });
  fazer(m, 'organizar', { acao: 'separar', objetos: [0] });
  const depois = m.objetos.map((o) => o.uid);
  assert.equal(new Set(depois).size, 3);
  assert.ok(!depois.includes(antes.A) && !depois.includes(antes.B) && depois.includes(antes.C));
  const n = tres();
  operacao('adicionar').aplicar(n, { chave: 'x', nome: 'x' }, { anexos: { x: tres() } });
  numerarDepoisDe('adicionar', n);
  assert.deepEqual(n.objetos.map((o) => o.uid), [1, 2, 3, 4, 5, 6]);
});

// --- histórico --------------------------------------------------------------------------------

test('histórico: volta à foto quando editar ou apagar um passo não dá certo', () => {
  const h = new Historico();
  const a = h.registrarFeito('renomear', { objeto: 0, nome: 'um' });
  const b = h.registrarFeito('renomear', { objeto: 0, nome: 'dois' });
  h.pontos.set(a.id, 'ponto-a').set(b.id, 'ponto-b');
  const foto = h.foto(), rotulo = a.rotulo;
  assert.deepEqual(h.editar(0, { nome: 'outro' }), ['ponto-a', 'ponto-b']);
  h.apagar(1);
  assert.equal(h.passos.length, 1);
  h.voltarFoto(foto);
  assert.deepEqual(h.passos, [a, b]);
  assert.equal(h.posicao, 2);
  assert.equal(a.params.nome, 'um');
  assert.equal(a.rotulo, rotulo);
  assert.deepEqual([...h.pontos.values()], ['ponto-a', 'ponto-b']);
});

test('histórico: ponto de restauração que sumiu não trava; usa o anterior ou o original', () => {
  const h = new Historico();
  const p = ['um', 'dois', 'três'].map((nome) => h.registrarFeito('renomear', { objeto: 0, nome }));
  h.pontos.set(p[0].id, 'k1').set(p[1].id, 'k2');
  assert.equal(h.receitasAte(3).ponto, 'k2');
  h.manterPontos(new Set(['k1']));
  assert.equal(h.receitasAte(3).ponto, 'k1');
  assert.equal(h.receitasAte(3).receitas.length, 2);
  const semPonto = h.receitasAte(3, { semPonto: true });
  assert.equal(semPonto.ponto, null);
  assert.equal(semPonto.receitas.length, 3);
});
