// Letra em pé (etapa 4.8a): a inicial grande e grossa, que fica em pé na mesa, com o nome
// colado na frente.
//
// A letra imprime deitada, sem suporte. O nome sai noutra peça (e noutra placa: a letra é alta e o
// AMS trocaria de filamento à toa); um rebaixo raso na frente da letra mostra onde ele vai colado.

import { inflar, semFuros, unir, subtrair, intersecao, retangulo, escalar, girar, mover, caixa, area, ESCALA } from '../../base/formas2d.js';
import { resultadoDasPecas } from './varias-pecas.js';
import { letraDo, linhaCentrada, numaPecaSo, centrar } from './pecas-de-letra.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, texto, numero, opcao, filamento, campoEngrossar, fmt } from './comum.js';

const REBAIXO = 0.6; // mm: só para mostrar o lugar do nome
const MESA = 246; // mm: o que cabe na A1 com margem
const FATIA_PE = 0.05; // mm: a fatia que diz onde a letra encosta na mesa

export const LETRA_EM_PE = {
  id: 'letraempe', nome: 'Letra em pé', arquivo: 'Letra_em_pe', plural: 'nomes', coresLivres: true,
  recheio: 0.12, // peça grossa: as gramas são da casca mais 12% por dentro
  ajustes: { enable_support: '0', wall_loops: '2', sparse_infill_density: '12%' },
  grupos: [
    { id: 'letra', rotulo: 'Fonte da letra', fonte: 'bevan', textos: ['letra'], soFonte: true },
    { id: 'nome', rotulo: 'Fonte do nome', fonte: 'pacifico', textos: ['texto'] },
  ],
  textoDe: (r, k) => (k === 'letra' ? letraDo(r) : r[k]),
  lote: { campos: ['texto', 'letra'], exemplo: 'Ana\nJoão\nMaria', dica: 'Um nome por linha: cada um com a própria inicial. Para outra letra: Maria; F' },
  secoes: [
    { titulo: 'Nome', id: 'texto', campos: [
      texto('texto', 'Nome', 'Natália'), texto('letra', 'Letra', '', { nota: 'vazio = a primeira do nome', max: 2, exemplo: 'Ex.: N' }),
    ] },
    { titulo: 'Letra', campos: [
      numero('altura', 'Altura da letra', 120, 60, 240, 5), numero('grossura', 'Espessura da letra', 25, 10, 60),
      { k: 'barra', tipo: 'marcar', rotulo: 'Barra embaixo', nota: 'apoia a letra que balança, como o P e o Y', padrao: false },
    ] },
    { titulo: 'Nome na frente', campos: [
      numero('larguraNome', 'Comprimento do nome', 120, 50, 200, 5, '%', { nota: 'da letra' }),
      numero('sobe', 'Nome para cima', 0, -45, 45, 2, '%', { nota: 'negativo desce' }), numero('giro', 'Inclinação do nome', 0, -30, 30, 1, '°'),
      { k: 'contorno', tipo: 'marcar', rotulo: 'Contorno em volta do nome', nota: 'junta as letras e dá leitura', padrao: true },
    ] },
    { titulo: 'Mostrar', mostrar: (r, lote) => !lote, campos: [opcao('ver', 'Mostrar', 'montada', [['montada', 'Montada'], ['mesa', 'Na mesa']], { dica: 'Cole o nome no rebaixo da frente, com a letra deitada.' })] },
    { titulo: 'Cores', id: 'cores', campos: [
      filamento('filLetra', 'Letra', 2), filamento('filContorno', 'Contorno', 4, { mostrar: (r) => r.contorno }), filamento('filNome', 'Nome', 1, { sobre: 'filContorno' }),
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('grossuraContorno', 'Espessura do contorno', 2, 1.2, 6, 0.2, 'mm', { mostrar: (r) => r.contorno }), numero('grossuraNome', 'Espessura do nome', 2, 1.2, 8, 0.2),
      numero('borda', 'Largura do contorno', 3, 1.2, 10, 0.2, 'mm', { mostrar: (r) => r.contorno }),
      numero('folga', 'Folga do rebaixo por lado', 0.15, 0.05, 0.5, 0.05), campoEngrossar,
    ] },
  ],
  rotulo: (r) => { const n = r.texto.trim(), l = r.letra.trim(); return n && l ? `${l} de ${n}` : n || l; },
  detalhe: (r) => `letra de ${fmt(r.altura)} mm`,
  gerar,
};

/** O meio (x) do peso da forma. */
function meioDoPeso(forma) {
  let A = 0, X = 0;
  for (const l of forma) for (let i = 0, k = l.length - 1; i < l.length; k = i++) {
    const c = l[k].x * l[i].y - l[i].x * l[k].y;
    A += c;
    X += (l[k].x + l[i].x) * c;
  }
  return X / (3 * A) / ESCALA;
}

/**
 * O pé da letra: corta embaixo o mínimo para ela parar em pé (o O, o C e o S encostam só num
 * ponto). Devolve { forma, corte, firme }: firme = o peso cai bem dentro do apoio.
 */
export function aplainarPe(letra) {
  const c = caixa(letra), x = meioDoPeso(letra), sobra = c.largura * 0.1;
  const pe = (y) => { const f = caixa(intersecao(letra, retangulo(c.x0 - 1, y, c.x1 + 1, y + FATIA_PE))); return f || { x0: x, x1: x }; };
  const firmeEm = (y) => { const p = pe(y); return p.x0 < x - sobra && p.x1 > x + sobra; };
  // até 6% da altura; mais que isso já muda o desenho da letra
  for (let corte = 0; corte <= c.altura * 0.06; corte += c.altura * 0.005) {
    if (!firmeEm(c.y0 + corte)) continue;
    // (a serifa reta já encosta inteira: não corta nada)
    const forma = corte ? intersecao(letra, retangulo(c.x0 - 1, c.y0 + corte, c.x1 + 1, c.y1 + 1)) : letra;
    return { forma, corte, firme: true };
  }
  return { forma: letra, corte: 0, firme: false };
}

function gerar(r, fontes) {
  const L = letraDo(r), avisos = [];
  if (!L) throw new ErroPlano('Digite o nome, ou a letra.');
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome que vai na frente.');
  let letra = numaPecaSo(linhaCentrada(fontes, r.grupos.letra, 'letra', L, r.altura, avisos), Math.max(8, r.altura * 0.1));
  if (r.barra) {
    const c = caixa(letra), alto = Math.max(6, r.altura * 0.06);
    letra = unir(letra, retangulo(c.x0, c.y0 - alto * 0.4, c.x1, c.y0 + alto * 0.6));
  }
  const pe = aplainarPe(letra);
  letra = centrar(pe.forma);
  if (!pe.firme) avisos.push(`A letra ${L} balança em pé nesta fonte: marque "Barra embaixo" ou escolha outra fonte.`);
  if (r.grossura < r.altura * 0.14) avisos.push(`Fina para a altura: pode tombar para a frente. Use ${fmt(Math.ceil(r.altura * 0.14))} mm ou mais de espessura.`);
  const cl = caixa(letra);
  if (cl.largura > MESA || cl.altura > MESA) throw new ErroPlano('A letra passou da mesa da A1 (256 mm): diminua a altura.');

  // o nome: do comprimento pedido, sem passar da mesa nem de 60% da altura da letra
  let nome = linhaCentrada(fontes, r.grupos.nome, 'texto', r.texto, 20, avisos);
  const cn = caixa(nome), volta = r.contorno ? r.borda : 0;
  const k = Math.min(Math.min((Math.max(cl.largura, cl.altura * 0.7) * r.larguraNome) / 100, MESA - 2 * volta) / cn.largura, (cl.altura * 0.6) / cn.altura);
  nome = centrar(conferirTraco(girar(escalar(nome, k), r.giro), r.engrossar, avisos));
  nome = mover(nome, 0, (cl.altura * r.sobe) / 100);
  let fundo;
  if (r.contorno) {
    fundo = semFuros(inflar(nome, r.borda));
    fundo = unir(fundo, ligar(fundo, { largura: 6 }));
  } else {
    nome = unir(nome, ligar(nome, { largura: Math.max(2, r.altura * 0.025) }));
    fundo = nome;
  }
  const cola = area(intersecao(fundo, letra));
  if (cola < area(fundo) * 0.2) avisos.push('O nome encosta pouco na letra: mude a altura dele ou diminua o comprimento, para ter onde colar.');
  if (r.contorno && r.filContorno === r.filNome) avisos.push('Nome e contorno no mesmo filamento: o nome não vai aparecer em outra cor.');

  const alto = r.contorno ? r.grossuraContorno : 0, T = r.grossura, chao = T - REBAIXO, rotulo = LETRA_EM_PE.rotulo(r);
  const pecaLetra = montarPeca(`Letra ${rotulo}`, [{ nome: 'Letra', fil: r.filLetra, fatias: [[letra, 0, chao], [subtrair(letra, inflar(fundo, r.folga)), chao, T]] }]);
  const pecaNome = montarPeca(`Nome ${rotulo}`, [
    ...(r.contorno ? [{ nome: 'Contorno', fil: r.filContorno, fatias: [[fundo, 0, alto]] }] : []),
    { nome: 'Nome', fil: r.filNome, fatias: [[nome, alto, alto + r.grossuraNome]] },
  ]);
  if (pecaNome.medidas.largura > MESA) throw new ErroPlano('O nome passou da mesa da A1 (256 mm): diminua o comprimento dele.');
  const saida = resultadoDasPecas([{ malha: pecaLetra.malha, no: { z: 0 } }, { malha: pecaNome.malha, no: { z: chao } }], r.ver !== 'mesa');
  if (saida.previa) levantar(saida.previa, -cl.y0);
  const junto = caixa(unir(letra, fundo));
  return {
    ...saida, avisos, base: letra, letra, fundo, nome, corte: pe.corte, firme: pe.firme, cola,
    medidas: { largura: junto.largura, altura: Math.max(T, chao + alto + r.grossuraNome), espessura: junto.y1 - cl.y0 },
  };
}

/** Põe a prévia em pé, com a frente para quem olha. */
function levantar(malha, sobe) {
  const p = malha.posicoes;
  for (let i = 0; i < p.length; i += 3) { const y = p[i + 1]; p[i + 1] = -p[i + 2]; p[i + 2] = y + sobe; }
}
