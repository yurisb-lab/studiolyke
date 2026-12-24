// A tabela das abas e ferramentas da Oficina (bloco 1.15): ids sem repetir, ícones que
// existem, toda ferramenta com dica, e o que está ligado na peça achando a ferramenta certa.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ABAS, LADO, FERRAMENTAS, SO_SELECAO, ferramenta, daSecao, ferramentaLigada, combinam } from '../../js/oficina/ferramentas.js';
import { NOMES_ICONES } from '../../js/base/ui/icones.js';

const ler = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

const estado = (muda = {}) => ({
  conserto: { previa: null }, corte: { ativo: false, modo: 'plano' }, medida: { ativo: false }, tinta: { ativo: false, ferramenta: 'pincel' },
  pecas: { ativo: false }, encontros: { ativo: false }, boneco: { ativo: false }, faixas: { ativo: false }, detalhes: { ativo: false }, auto: { ativo: false },
  sel: { opcoes: { ferramenta: 'varinha' } }, ...muda,
});

test('as abas de cima e da direita são as combinadas com o Yuri', () => {
  assert.deepEqual(ABAS.map((a) => a.nome), ['Mesa', 'Criar', 'Consertar', 'Selecionar', 'Cor', 'Cortar', 'Encaixar']);
  assert.deepEqual(LADO.map((l) => l.nome), ['Ajustes', 'Peças', 'Filamentos', 'Histórico', 'Modelo', 'Ajuda']);
});

test('cada ferramenta tem id próprio, ícone que existe e dica escrita', () => {
  const ids = FERRAMENTAS.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const x of [...ABAS, ...LADO, ...FERRAMENTAS]) {
    assert.ok(NOMES_ICONES.includes(x.icone), `${x.id}: ícone ${x.icone}`);
    assert.ok(x.dica.length > 10 && x.dica.endsWith('.'), `${x.id}: dica "${x.dica}"`);
  }
  for (const x of FERRAMENTAS) {
    assert.ok(x.acao || x.secao, `${x.id}: tem opções no painel ou é uma ação`);
    assert.ok(x.acao || x.agora, `${x.id}: diz o que fazer agora`);
    assert.ok(['', 'modelo', 'selecao', 'peca', 'cor'].includes(x.precisa), `${x.id}: precisa "${x.precisa}"`);
    assert.equal(ferramenta(x.id).id, x.id);
  }
  assert.equal(ferramenta('nada'), null);
});

test('toda marca data-f dos painéis é de uma ferramenta que existe, e toda ferramenta tem bloco', async () => {
  const fontes = await Promise.all(['js/base/ui/painel-pecas.js', 'js/oficina/ui/painel-selecao.js', 'js/oficina/ui/painel-corte.js', 'js/oficina/ui/painel-consertar.js', 'js/oficina/ui/painel-folga.js', 'js/oficina/ui/painel-criar.js', 'oficina.html'].map(ler));
  const usadas = new Set();
  for (const f of fontes) {
    const achadas = [...f.matchAll(/data-f="([^"]*)"/g)].map((m) => m[1]);
    // as listas com nome (NO_PLANO, NO_CORTE…) e as chamadas comecar('x', …)
    achadas.push(...[...f.matchAll(/const (?:NO_\w+|SEM_\w+) = [`']([^`']*)[`']/g)].map((m) => m[1]), ...[...f.matchAll(/comecar\('([^']+)'/g)].map((m) => m[1]));
    for (const id of achadas.flatMap((a) => a.replace(/\$\{[^}]*\}?/g, ' ').split(/[\s'}`:?]+/)).filter((w) => /^[a-z]\w*$/.test(w))) {
      assert.ok(ferramenta(id), `data-f="${id}" não é ferramenta`);
      usadas.add(id);
    }
  }
  for (const x of FERRAMENTAS.filter((y) => !y.acao && !['tinta', 'medir', 'purga'].includes(y.secao))) assert.ok(usadas.has(x.id), `${x.id}: nenhum bloco do painel é dela`);
});

test('cada seção do painel pertence às ferramentas dela', () => {
  assert.ok(daSecao('corte').includes('pe') && daSecao('corte').includes('folga'));
  assert.deepEqual(daSecao('tinta'), ['pincel', 'balde', 'borracha', 'gotas', 'trocar']);
  assert.deepEqual(daSecao('medir'), ['medir']);
});

test('o que está ligado na peça diz qual ferramenta mostrar', () => {
  const casos = [
    [{}, 'varinha'],
    [{ sel: { opcoes: { ferramenta: 'pincel' } } }, 'marcador'],
    [{ pecas: { ativo: true } }, 'mover'],
    [{ pecas: { ativo: true, argolas: true } }, 'girar'],
    [{ pecas: { ativo: true, deitar: true } }, 'deitar'],
    [{ tinta: { ativo: true, ferramenta: 'balde' } }, 'balde'],
    [{ medida: { ativo: true } }, 'medir'],
    [{ corte: { ativo: true, modo: 'plano' } }, 'plano'],
    [{ corte: { ativo: true, modo: 'pe' } }, 'pe'],
    [{ corte: { ativo: true, modo: 'plano', divisao: {} } }, 'a1'],
    [{ corte: { ativo: true, modo: 'plano', sugestoes: [] } }, 'sugerir'],
    [{ boneco: { ativo: true } }, 'boneco'],
    [{ conserto: { previa: { receita: { tipo: 'alisar' } } }, corte: { ativo: true, modo: 'plano' } }, 'alisar'],
  ];
  for (const [muda, id] of casos) assert.equal(ferramentaLigada(estado(muda)), id, JSON.stringify(muda));
});

test('Tamanho combina com o modo de mover; Caber na A1 não se mistura com o plano', () => {
  assert.ok(combinam('mover', 'tamanho') && combinam('mover', 'arrumar'));
  assert.ok(!combinam('mover', 'varinha') && !combinam('plano', 'pincel'));
  assert.ok(combinam('plano', 'comando') && !combinam('a1', 'plano') && !combinam('plano', 'a1'));
  assert.ok(SO_SELECAO.has('varinha') && !SO_SELECAO.has('isto'));
});
