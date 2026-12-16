// Etapa 2.2a — perfis de folga: Multifila e Voolt3D, perfil por filamento do AMS,
// mudanças, guardar/ler pela camada de armazenamento e a folga na receita do corte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import * as P from '../../js/base/perfis-folga.js';
import * as armazenamento from '../../js/base/armazenamento.js';
import * as E from '../../js/oficina/nucleo/encaixes.js';
import { cortarComPlanos } from '../../js/oficina/ops/cortar.js';
import { operacao, carregarTodas } from '../../js/oficina/operacoes.js';
import { criarMalha } from '../../js/base/malha.js';

await carregarTodas();
registrarBiblioteca('earcut', earcut);

test('perfis iniciais: Multifila (padrão) e Voolt3D, os dois com 0,15 mm', () => {
  const d = P.perfisIniciais();
  assert.deepEqual(d.perfis.map((p) => [p.id, p.nome, p.folga, p.testado]), [['multifila', 'Multifila', 0.15, null], ['voolt3d', 'Voolt3D', 0.15, null]]);
  assert.equal(P.perfilPadrao(d).nome, 'Multifila');
  assert.equal(P.nomeDoPerfil(d.perfis[1]), 'Voolt3D · 0,15 mm');
});

test('perfil de cada filamento: ligado no AMS, pelo nome no 3MF ou o padrão', () => {
  let d = P.perfisIniciais();
  assert.equal(P.perfilDoFilamento(d, 1).perfil.id, 'multifila');
  assert.equal(P.perfilDoFilamento(d, 3).por, 'padrao');
  // pelo nome do perfil do filamento no Bambu Studio
  assert.equal(P.perfilDoFilamento(d, 2, { marca: '', perfil: 'Voolt3D PLA @BBL A1' }).perfil.id, 'voolt3d');
  assert.equal(P.perfilDoFilamento(d, 2, { marca: 'Voolt 3D', perfil: 'PLA' }).perfil.id, 'voolt3d', 'espaços não atrapalham');
  assert.equal(P.perfilDoFilamento(d, 2, { marca: 'Generic', perfil: 'Generic PLA' }).perfil.id, 'multifila');
  // ligado na mão vale mais que o nome
  d = P.ligarFilamento(d, 3, 'voolt3d');
  assert.equal(P.perfilDoFilamento(d, 3).perfil.id, 'voolt3d');
  assert.equal(P.perfilDoFilamento(d, 3).por, 'filamento');
  d = P.ligarFilamento(d, 2, 'multifila');
  assert.equal(P.perfilDoFilamento(d, 2, { perfil: 'Voolt3D PLA' }).perfil.id, 'multifila');
  d = P.ligarFilamento(d, 2, null);
  assert.ok(!(2 in d.porFilamento));
  // várias peças: um perfil só, ou o padrão se misturar
  assert.equal(P.perfilDosFilamentos(d, [{ n: 3 }, { n: 3 }]).perfil.id, 'voolt3d');
  const mist = P.perfilDosFilamentos(d, [{ n: 1 }, { n: 3 }]);
  assert.equal(mist.perfil.id, 'multifila');
  assert.equal(mist.misturado, true);
  assert.deepEqual(P.perfilDosFilamentos(d, []), { perfil: P.perfilPadrao(d), misturado: false });
});

test('mudar perfis: criar, renomear, folga com limites, padrão, apagar', () => {
  let d = P.perfisIniciais();
  d = P.criarPerfil(d, 'Multifila PETG', 0.2);
  assert.equal(d.perfis[2].id, 'multifila-petg');
  assert.equal(d.perfis[2].folga, 0.2);
  d = P.criarPerfil(d);
  d = P.criarPerfil(d);
  assert.deepEqual(d.perfis.slice(3).map((p) => p.nome), ['Novo filamento', 'Novo filamento 2']);
  assert.throws(() => P.renomearPerfil(d, 'voolt3d', 'multifila'), /Já existe/);
  assert.throws(() => P.renomearPerfil(d, 'voolt3d', '   '), /nome/);
  d = P.renomearPerfil(d, 'voolt3d', '  Voolt3D   PLA ');
  assert.equal(P.perfilPorId(d, 'voolt3d').nome, 'Voolt3D PLA');
  d = P.mudarFolga(d, 'voolt3d', '0,18');
  assert.equal(P.perfilPorId(d, 'voolt3d').folga, 0.18);
  d = P.mudarFolga(d, 'voolt3d', 0.183);
  assert.equal(P.perfilPorId(d, 'voolt3d').folga, 0.185, 'arredonda a 0,005 mm');
  assert.equal(P.mudarFolga(d, 'voolt3d', 2).perfis[1].folga, P.FOLGA_MAX);
  assert.equal(P.mudarFolga(d, 'voolt3d', 0).perfis[1].folga, P.FOLGA_MIN);
  assert.throws(() => P.mudarFolga(d, 'voolt3d', 'abc'), /inválida/);
  d = P.mudarFolga(d, 'voolt3d', 0.2, 1765900000000);
  assert.equal(P.perfilPorId(d, 'voolt3d').testado, 1765900000000);
  d = P.definirPadrao(d, 'voolt3d');
  d = P.ligarFilamento(d, 1, 'voolt3d');
  // apagar o padrão: o primeiro vira padrão e o filamento ligado volta ao padrão
  d = P.apagarPerfil(d, 'voolt3d');
  assert.equal(d.padrao, 'multifila');
  assert.deepEqual(d.porFilamento, {});
  let so = P.perfisIniciais();
  so = P.apagarPerfil(so, 'voolt3d');
  assert.throws(() => P.apagarPerfil(so, 'multifila'), /pelo menos um/);
});

test('dados estragados voltam ao inicial; o que presta fica', () => {
  assert.deepEqual(P.normalizarPerfis(null), P.perfisIniciais());
  assert.deepEqual(P.normalizarPerfis({ perfis: [] }), P.perfisIniciais());
  const d = P.normalizarPerfis({
    perfis: [{ id: 'a', nome: 'A', folga: '0,2' }, { id: 'a', nome: 'Repetido', folga: 0.1 }, { id: 'b', nome: '', folga: 0.1 }, { id: 'c', nome: 'C', folga: 'x' }, { id: 'd', nome: 'D', folga: 9, testado: 5 }],
    padrao: 'zzz', porFilamento: { 1: 'd', 2: 'nao-existe', 99: 'a', x: 'a' },
  });
  assert.deepEqual(d.perfis.map((p) => [p.id, p.folga, p.testado]), [['a', 0.2, null], ['d', 0.5, 5]]);
  assert.equal(d.padrao, 'a');
  assert.deepEqual(d.porFilamento, { 1: 'd' });
});

test('guardar e ler pela camada de armazenamento (coleção "perfis")', async () => {
  const dados = new Map();
  const col = (c) => { if (!dados.has(c)) dados.set(c, new Map()); return dados.get(c); };
  armazenamento.usarAdaptador({
    nome: 'teste',
    ler: async (c, k) => col(c).get(k),
    gravar: async (c, k, v) => { col(c).set(k, v); },
    apagar: async (c, k) => { col(c).delete(k); },
    listar: async (c) => [...col(c).keys()],
  });
  assert.deepEqual(await P.lerPerfis(), P.perfisIniciais(), 'nada guardado: os iniciais');
  let d = P.mudarFolga(P.perfisIniciais(), 'voolt3d', 0.2);
  d = P.ligarFilamento(d, 2, 'voolt3d');
  await P.gravarPerfis(d);
  assert.ok(col('perfis').has('folga'));
  assert.deepEqual(await P.lerPerfis(), d);
});

// ---------- a folga na receita do corte ----------

function caixa(sx, sy, sz, canto) {
  const pos = [], idx = [], mapa = new Map();
  const v = (x, y, z) => {
    const k = `${x},${y},${z}`;
    if (!mapa.has(k)) { mapa.set(k, pos.length / 3); pos.push(canto[0] + x, canto[1] + y, canto[2] + z); }
    return mapa.get(k);
  };
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  quad(v(0, 0, 0), v(0, sy, 0), v(sx, sy, 0), v(sx, 0, 0));
  quad(v(0, 0, sz), v(sx, 0, sz), v(sx, sy, sz), v(0, sy, sz));
  quad(v(0, 0, 0), v(sx, 0, 0), v(sx, 0, sz), v(0, 0, sz));
  quad(v(0, sy, 0), v(0, sy, sz), v(sx, sy, sz), v(sx, sy, 0));
  quad(v(0, 0, 0), v(0, 0, sz), v(0, sy, sz), v(0, sy, 0));
  quad(v(sx, 0, 0), v(sx, sy, 0), v(sx, sy, sz), v(sx, 0, sz));
  const geo = { posicoes: new Float64Array(pos), indices: new Uint32Array(idx) };
  return criarMalha({ ...geo, objetos: [{ nome: 'Peça', primeiroTriangulo: 0, numTriangulos: idx.length / 3, extrusora: 1 }] });
}

test('receita do corte com a folga do perfil: rasgo maior, biscoito igual; trocar a folga depois', () => {
  const plano = { origem: [0, 0, 20], normal: [0, 0, 1] };
  const receita = { planos: [plano], posicao: 'no-lugar', biscoito: { folga: 0.15 }, perfil: 'multifila' };
  assert.equal(E.folgaDaReceita(receita), 0.15);
  assert.equal(E.folgaDaReceita({ planos: [] }), 0.15, 'sem conector: a de partida');
  const m1 = caixa(60, 20, 40, [-30, -10, 0]);
  const r1 = cortarComPlanos(m1, receita);
  // a mesma receita com a folga do Voolt3D (0,25)
  const mudanca = E.receitaComFolga(receita, 0.25, 'voolt3d');
  assert.deepEqual(mudanca, { biscoito: { folga: 0.25 }, perfil: 'voolt3d' });
  const m2 = caixa(60, 20, 40, [-30, -10, 0]);
  const r2 = cortarComPlanos(m2, { ...receita, ...mudanca });
  assert.equal(r1.biscoitos, 1);
  assert.equal(r2.biscoitos, 1);
  // o rasgo fica 0,1 mm mais largo de cada lado (3 + 2 × folga); o biscoito solto é o mesmo
  const larguraDoRasgo = (m) => {
    const o = m.objetos[0], p = m.posicoes;
    let y0 = Infinity, y1 = -Infinity;
    for (let t = o.primeiroTriangulo * 3; t < (o.primeiroTriangulo + o.numTriangulos) * 3; t++) {
      const k = m.indices[t] * 3;
      if (p[k + 2] > 19 || p[k + 2] < 1 || Math.abs(p[k]) > 5 || Math.abs(p[k + 1]) > 5) continue;
      y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]);
    }
    return y1 - y0;
  };
  assert.ok(Math.abs(larguraDoRasgo(m1) - 3.3) < 1e-6 && Math.abs(larguraDoRasgo(m2) - 3.5) < 1e-6, `${larguraDoRasgo(m1)} → ${larguraDoRasgo(m2)}`);
  const soltos = [m1, m2].map((m) => m.objetos.find((o) => /Biscoito/.test(o.nome)).numTriangulos);
  assert.equal(soltos[0], soltos[1]);
  // conectores postos à mão levam a folga nova também
  const comLista = { ...receita, conectores: [{ plano: 0, tipo: 'pino', x: 0, y: 0, D: 5, L: 12, folga: 0.15 }] };
  assert.deepEqual(E.receitaComFolga(comLista, 0.2).conectores.map((c) => c.folga), [0.2]);
  // o rótulo mostra a folga quando não é a de partida
  assert.doesNotMatch(operacao('cortar').rotulo(receita), /folga/);
  assert.match(operacao('cortar').rotulo({ ...receita, ...mudanca }), /com biscoito, folga 0,25 mm/);
});
