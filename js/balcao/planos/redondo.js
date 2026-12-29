// Redondo vazado (4.11h, etapa 3): um disco com o desenho em cima e o nome embaixo, os dois
// atravessando a peça. Uma cor só, sem troca de filamento. As medidas são as do arquivo do Yuri
// (disco de 53,7 mm com 3,6 mm, letras de 10,3 mm); o desenho é o do Balcão.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { circulo, subtrair, unir, inflar, mover, escalar, caixa, area, separar } from '../../base/formas2d.js';
import { desenharEnfeite, nomeDoEnfeite } from '../enfeites.js';
import { linhaDeTexto } from './letras.js';
import { centrar, camadaMacia } from './pecas-de-letra.js';
import { vazar } from './vazado.js';
import { ErroPlano, montarPeca, campoEngrossar, texto, numero, opcao, filamento, fmt } from './comum.js';

const BEIRADA = 1.9; // do furo da argola até a beirada
const VAO = 2.6; // entre o furo, o desenho e o nome
const MARGEM = 3; // do nome até a beirada
const LETRA_MIUDA = 4.5; // vazada, a letra menor que isso fecha na impressão
const DUAS_LINHAS = 7.5; // nome composto com letras menores que isto tenta duas linhas
const comDesenho = (r) => r.enfeite !== 'nenhum';

export const REDONDO = {
  id: 'redondo', nome: 'Redondo vazado', arquivo: 'Redondo', plural: 'redondos',
  grupos: [{ id: 'letras', rotulo: 'Fonte', fonte: 'sairastencilone', padrao: { letras: 5 }, textos: ['texto'], soFonte: true }],
  lote: { campos: ['texto'], exemplo: 'Vera\nAstrid\nOlívia\nMaria Clara', dica: 'Um nome por linha. Dois iguais: Ana x2' },
  secoes: [
    { titulo: 'Nome', id: 'texto', campos: [
      texto('texto', 'Nome', 'Olívia'),
      { k: 'maiusculas', tipo: 'marcar', rotulo: 'Tudo em maiúsculas', padrao: true },
    ] },
    { titulo: 'Desenho', antesDaFonte: true, campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Desenho em cima do nome', padrao: 'coracao' }] },
    { titulo: 'Tamanho', campos: [
      numero('tamanho', 'Diâmetro', 54, 35, 120), numero('altura', 'Altura das letras, no máximo', 10.3, 4, 30, 0.1, 'mm', { dica: 'O nome comprido diminui sozinho, e o composto vai em duas linhas quando fica maior assim.' }),
      numero('desenho', 'Tamanho do desenho', 100, 50, 130, 5, '%', { mostrar: comDesenho }),
    ] },
    { titulo: 'Furo da argola', campos: [
      opcao('furo', 'Furo', 'sim', [['sim', 'Com furo'], ['nenhum', 'Sem furo']]), numero('diametroFuro', 'Diâmetro do furo', 4, 2, 10, 0.5, 'mm', { mostrar: (r) => r.furo !== 'nenhum' }),
    ] },
    { titulo: 'Cor (AMS)', campos: [filamento('filBase', 'Peça', 2)] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('base', 'Espessura', 3.6, 2, 8, 0.2), { k: 'macia', tipo: 'marcar', rotulo: 'Beirada macia', padrao: true }, campoEngrossar,
    ] },
  ],
  rotulo: (r) => r.texto.trim(),
  detalhe: (r) => (comDesenho(r) ? `vazado, ${nomeDoEnfeite(r.enfeite).toLowerCase()}` : 'vazado'),
  gerar,
};

/** O desenho que vaza, na maior medida que cabe em largura × altura. Na casa fica a porta; na bola, os gomos. */
const COM_DETALHE = { casa: 0, bola: 0.3 }; // quanto o detalhe engrossa, para não ser um fio
function desenhoEm(id, largura, altura) {
  const { corpo, miolo } = desenharEnfeite(id, 20), c = caixa(corpo), e = Math.min(largura / c.largura, altura / c.altura), f = escalar(corpo, e);
  return id in COM_DETALHE ? subtrair(f, inflar(escalar(miolo, e), COM_DETALHE[id])) : f;
}

function gerar(r, fontes) {
  const escrito = r.maiusculas ? r.texto.trim().toLocaleUpperCase('pt-BR') : r.texto.trim(), avisos = [], R = r.tamanho / 2, k = R / 27, rf = r.furo === 'nenhum' ? 0 : r.diametroFuro / 2;
  if (!escrito) throw new ErroPlano('Digite o nome.');
  const disco = circulo(0, 0, R), topo = rf ? R - BEIRADA - 2 * rf : R - 1;
  const furo = rf ? circulo(0, R - BEIRADA - rf, rf) : null;

  // o desenho, logo abaixo do furo
  let desenho = [], teto = null; // teto: onde o nome começa (sem desenho, ele fica no meio)
  if (comDesenho(r)) {
    const alto = (16.4 * k * r.desenho) / 100, f = desenhoEm(r.enfeite, (19 * k * r.desenho) / 100, alto), c = caixa(f);
    desenho = mover(f, -(c.x0 + c.x1) / 2, topo - VAO - alto / 2 - (c.y0 + c.y1) / 2);
    teto = topo - alto - 2 * VAO;
  }

  /** O bloco de linhas (maiúsculas de 10 mm, centrado) e a escala em que ele cabe no disco. */
  const bloco = (linhas) => {
    const l = linhas.map((t) => linhaDeTexto(fontes, r.grupos.letras, 'texto', t, 10));
    if (l.some((x) => !x.forma.length)) throw new ErroPlano('A fonte escolhida não tem essas letras.');
    let y = 0;
    const forma = centrar(unir(...l.map((x) => { const c = caixa(x.forma), f = mover(x.forma, -(c.x0 + c.x1) / 2, y - c.y1); y -= c.altura + 3; return f; }))), c = caixa(forma);
    const cabe = (e) => Math.hypot((c.largura * e) / 2, teto === null ? (c.altura * e) / 2 : Math.max(Math.abs(teto), Math.abs(teto - c.altura * e))) <= R - MARGEM * Math.min(1, k) && (teto !== null || (c.altura * e) / 2 <= topo - VAO);
    let lo = 0, hi = r.altura / 10;
    if (cabe(hi)) lo = hi; else for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (cabe(m)) lo = m; else hi = m; }
    return { forma: mover(escalar(forma, lo), 0, teto === null ? 0 : teto - (c.altura * lo) / 2), altura: lo * 10, avisos: l.flatMap((x) => x.avisos) };
  };
  let nome = bloco([escrito]);
  const palavras = escrito.split(/\s+/);
  if (palavras.length > 1 && nome.altura < Math.min(DUAS_LINHAS, r.altura)) {
    // o corte mais equilibrado
    const cortes = palavras.slice(1).map((_, i) => [palavras.slice(0, i + 1).join(' '), palavras.slice(i + 1).join(' ')]).sort((a, b) => Math.abs(a[0].length - a[1].length) - Math.abs(b[0].length - b[1].length));
    const duas = bloco(cortes[0]);
    if (duas.altura > nome.altura * 1.1) nome = duas;
  }
  avisos.push(...nome.avisos);
  if (nome.altura < 1) throw new ErroPlano('O nome não coube: aumente o diâmetro ou diminua o desenho.');
  if (nome.altura < LETRA_MIUDA) avisos.push(`O nome ficou com letras de ${fmt(nome.altura)} mm, pequenas para sair vazadas: aumente o diâmetro, tire o desenho ou use um nome mais curto.`);

  const inteira = furo ? subtrair(disco, furo) : disco;
  const v = vazar(inteira, nome.forma, { engrossar: r.engrossar, aumente: 'o diâmetro', solto: 'Um pedacinho entre as letras ficou solto e saiu: escolha outra fonte.' }, avisos);
  // (o que o desenho deixou solto, como a janela da casa, cai: vira parte do vão)
  const base = desenho.length ? separar(subtrair(v.base, desenho)).sort((a, b) => area(b) - area(a))[0] : v.base;
  const peca = montarPeca(`Redondo ${r.texto.trim()}`, [
    { nome: 'Peça', fil: r.filBase, solidos: [camadaMacia(inteira, 0, r.base, r.macia ? Math.min(1, r.base * 0.25) : 0, subtrair(inteira, base))] },
  ]);
  return { ...peca, avisos, base, nome: v.nome, desenho, alturaNome: nome.altura, detalhe: `nome com ${fmt(nome.altura)} mm` };
}
