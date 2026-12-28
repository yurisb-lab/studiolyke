// Etapa 1.14c (Balcão): guardados com o mesmo nome, letras que a fonte não tem, lista
// colada do WhatsApp e o Desfazer de quem apagou um guardado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import * as clipper from '../../node_modules/clipper2-ts/dist/clipper2.min.mjs';
import earcut from 'earcut';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { FONTES, letrasDaFonte, semFigurinhas } from '../../js/base/fontes.js';
import { usarAdaptador } from '../../js/base/armazenamento.js';
import { iguais, chaveLivre, numeroLivre, comNumero, tirarGuardado } from '../../js/base/guardados.js';
import { nomesDoLote } from '../../js/balcao/lote.js';
import { listaDoLote } from '../../js/balcao/planos/comum.js';
import { linhaDeTexto, grupoPadrao } from '../../js/balcao/planos/letras.js';
import { gerarChaveiro } from '../../js/balcao/chaveiro.js';
import { desenharArvore } from '../../js/balcao/arvore.js';
import { CHAVEIRO_PADRAO } from '../../js/balcao/padroes.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
registrarBiblioteca('clipper', clipper);
registrarBiblioteca('earcut', earcut);
registrarBiblioteca('opentype', opentype);
const lerFonte = (f) => { const b = readFileSync(join(RAIZ, 'assets', 'fontes', f.arquivo)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const fontes = new Map(FONTES.map((f) => [f.id, lerFonte(f)]));
const pacifico = fontes.get('pacifico');

test('mesmo nome: chave e número próprios; atualizar acha o mais novo', () => {
  const id = (g) => g.nome.toLowerCase();
  const lista = [{ chave: 'ana', nome: 'Ana', alterado: 1 }, { chave: 'ana\n2', nome: 'ANA', copia: 2, alterado: 5 }, { chave: 'bia', nome: 'Bia', alterado: 9 }];
  const mesmos = iguais(lista, 'ana', id);
  assert.deepEqual(mesmos.map((g) => g.chave), ['ana\n2', 'ana']);
  assert.equal(chaveLivre('ana', lista.map((g) => g.chave)), 'ana\n3');
  assert.equal(chaveLivre('caio', lista.map((g) => g.chave)), 'caio');
  assert.equal(numeroLivre(mesmos), 3);
  assert.equal(numeroLivre([{ copia: 2 }]), 1, 'apagou o primeiro: o número 1 volta a valer');
  assert.equal(comNumero('Ana', lista[0]), 'Ana');
  assert.equal(comNumero('Ana', lista[1]), 'Ana (2)');
});

test('desfazer o apagar devolve o guardado e os dados que andam com ele', async () => {
  const m = new Map([['projetos|a', { nome: 'Ana' }], ['projetos|dados-a', new Uint8Array([1, 2])], ['projetos|b', 1]]);
  usarAdaptador({
    ler: async (c, k) => m.get(`${c}|${k}`), gravar: async (c, k, v) => { m.set(`${c}|${k}`, v); },
    apagar: async (c, k) => { m.delete(`${c}|${k}`); }, listar: async () => [...m.keys()],
  });
  const antes = new Map(m);
  const voltar = await tirarGuardado(['a', 'dados-a', 'nao-existe']);
  assert.deepEqual([...m.keys()], ['projetos|b']);
  await voltar();
  assert.deepEqual(new Map([...m].sort()), new Map([...antes].sort()));
});

test('emoji e coração: quem não tem tira do nome com aviso e a dica do enfeite', () => {
  // DynaPuff e Press Start 2P têm coração e estrela próprios: neles o desenho sai de verdade
  const tem = FONTES.filter((f) => !letrasDaFonte(fontes.get(f.id), '♥★').faltam.length).map((f) => f.id);
  assert.deepEqual(tem, ['dynapuff', 'pressstart2p']);
  for (const f of FONTES) {
    if (tem.includes(f.id)) continue;
    const r = letrasDaFonte(fontes.get(f.id), 'Ana ❤️ 👨‍👩‍👧♥');
    assert.deepEqual(r, { texto: 'Ana', faltam: ['❤️', '👨‍👩‍👧', '♥'], coracao: true }, f.id);
    assert.deepEqual(letrasDaFonte(fontes.get(f.id), 'João & Ângela 2026'), { texto: 'João & Ângela 2026', faltam: [], coracao: false }, f.id);
  }
  const limpo = gerarChaveiro({ ...CHAVEIRO_PADRAO, texto: 'Ana' }, pacifico);
  const com = gerarChaveiro({ ...CHAVEIRO_PADRAO, texto: 'Ana ♥' }, pacifico);
  assert.match(com.avisos[0], /Pacifico não tem: ♥\. Ficou fora do chaveiro\. .*enfeite "Coração"/);
  assert.equal(com.malha.indices.length, limpo.malha.indices.length, 'sai o mesmo chaveiro, sem buraco nem espaço');
  assert.equal(limpo.avisos.filter((a) => /não tem/.test(a)).length, 0);
  assert.doesNotMatch(gerarChaveiro({ ...CHAVEIRO_PADRAO, texto: 'Ana 😀' }, pacifico).avisos[0], /Coração/);
  assert.throws(() => gerarChaveiro({ ...CHAVEIRO_PADRAO, texto: '♥' }, pacifico), /não tem essa letra: ♥\. Escreva o nome com letras/);
  // segunda linha
  assert.match(gerarChaveiro({ ...CHAVEIRO_PADRAO, texto: 'Ana', texto2: '2026 ★' }, pacifico).avisos[0], /★/);
});

test('acento colado em dois pedaços (do Mac) e invisíveis do celular: o nome sai inteiro', () => {
  assert.deepEqual(letrasDaFonte(pacifico, 'Jose\u0301\u200e'), { texto: 'José', faltam: [], coracao: false });
});

test('produtos planos e árvore também avisam', () => {
  const l = linhaDeTexto(fontes, { ...grupoPadrao('pacifico'), fonte: 'pacifico' }, 'texto', 'Ana❤️ Bia', 10);
  assert.equal(l.avisos.filter((a) => /não tem: ❤️/.test(a)).length, 1);
  const a = desenharArvore({ palavras: 'Amor ♥\nFé\n😀', largura: 150 }, pacifico);
  assert.ok(a.avisos.some((x) => /não tem: ♥ 😀/.test(x)), a.avisos.join(' | '));
  assert.ok(a.palavras.every((p) => ['Amor', 'Fé'].includes(p.texto)));
});

test('a amostra da fonte não mostra o coração emprestado de outra fonte', () => {
  assert.equal(semFigurinhas('Ana ♥❤️ ★ 👍🏽 José 1º © 🇧🇷'), 'Ana José 1º ©');
  assert.equal(semFigurinhas('♥'), '');
});

test('lista do WhatsApp: sem data, hora, remetente, traço e número', () => {
  const casos = {
    '[10:32, 22/12/2026] Yuri: Bia': 'Bia',
    '\u200e[22/12/2026, 10:32:15] Maria da Silva: Bia': 'Bia',
    '22/12/2026 10:32 - +55 85 99999-0000: Bia': 'Bia',
    '22/12/26, 10:32 - Yuri: Ana; 2026': 'Ana; 2026',
    '[10:32, 22/12/2026] Yuri: 1. Bia': 'Bia',
    '- Pedro': 'Pedro', '• Pedro': 'Pedro', '* Pedro': 'Pedro', '– Pedro': 'Pedro',
    '1. Maria': 'Maria', '1) Maria': 'Maria', '12 - Maria': 'Maria', '3- Maria': 'Maria', '1.Maria': 'Maria',
  };
  for (const [entra, sai] of Object.entries(casos)) assert.deepEqual(nomesDoLote(entra).nomes, [sai], entra);
  assert.deepEqual(nomesDoLote('[10:32, 22/12/2026] Yuri: 1. Ana\n2. Bia\n[10:33, 22/12/2026] Yuri: <Mídia oculta>\n[10:34, 22/12/2026] Lu: Caio').nomes, ['Ana', 'Bia', 'Caio']);
  assert.deepEqual(nomesDoLote('[10:32, 22/12/2026] Yuri: Ana, João').nomes, ['Ana', 'João']);
  assert.deepEqual(listaDoLote('[10:32, 22/12/2026] Yuri: 1. Maria; 2º ano B\n- Zé; 3º ano', ['texto', 'texto2']).itens.map((i) => i.valores),
    [{ texto: 'Maria', texto2: '2º ano B' }, { texto: 'Zé', texto2: '3º ano' }]);
});

test('nomes que parecem numeração ou hora ficam como estão', () => {
  for (const n of ['2026', '15 anos', '1º ano', 'Ana-Clara', 'Jean - Luc', '10:32', '1.5', '3-B', 'Dr. Yuri', 'Sala 2: Artes', '22/12/2026', '-5']) {
    assert.deepEqual(nomesDoLote(n).nomes, [n], n);
  }
  assert.deepEqual(nomesDoLote('Ana; 2026, João; 2027').nomes, ['Ana; 2026', 'João; 2027']);
});
