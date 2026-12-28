// Caixa-presente labirinto (bloco P do plano de produtos): um pote com um labirinto cavado
// por fora e uma capa com um pino por dentro. Para abrir, é preciso achar o caminho
// girando e puxando. O nome fica na tampa, em outra cor.
//
// O desenho do labirinto está em labirinto-caminho.js, as peças em labirinto-pecas.js e a
// imagem da solução em labirinto-solucao.js.

import { poligono, subtrair, unir, caixa, mover, escalar, espelharX } from '../../base/formas2d.js';
import { criarMalha } from '../../base/malha.js';
import { montarMesa } from '../../base/lote.js';
import { linhaDeTexto, palavrasDe } from './letras.js';
import { criarLabirinto, DIFICULDADES } from './labirinto-caminho.js';
import { medidasDaCaixa, pote, capa, conferirCaminho, labirintoDoTeste, raioMaximo, FOLGA_MINIMA, CHANFRO_TOPO } from './labirinto-pecas.js';
import { desenharSolucao } from './labirinto-solucao.js';
import { ErroPlano, conferirTraco, montarPeca, campoEngrossar, texto, numero, opcao, filamento, fmt } from './comum.js';

const FUNDO_NOME = 0.68; // mm: 4 camadas (0,2 + 3 × 0,16), viradas para a mesa
const RESPIRO = 1.5; // mm entre o nome e a borda da tampa
const MESA_ALTA = 250; // mm
export const PASSO_TESTE = 0.1; // mm entre os anéis do teste
const caixaInteira = (r) => r.fazer === 'caixa';
const temNome = (r) => !!(r.texto.trim() || r.texto2.trim());

/** Medidas e labirinto do pedido: o mesmo pedido dá sempre a mesma caixa. */
const medidas = (r, mais) => medidasDaCaixa(r, mais);
const labirintoDe = (r, m) => criarLabirinto({ colunas: m.colunas, linhas: m.linhas, dificuldade: r.dificuldade, numero: r.numero });

export const LABIRINTO = {
  id: 'labirinto', nome: 'Caixa labirinto', arquivo: 'Caixa_labirinto', plural: 'caixas',
  grupos: [{ id: 'letras', rotulo: 'Fonte e espaço', fonte: 'titanone', textos: ['texto', 'texto2'], mostrar: (r) => caixaInteira(r) && temNome(r) }],
  // em pé, com paredes a 45°: sem suporte, e três voltas de parede atrás do canal
  ajustes: { enable_support: '0', wall_loops: '3' },
  acoes: { sortear: (r) => ({ ...r, numero: 1 + Math.floor(Math.random() * 9999) }) },
  imagens: { solucao },
  secoes: [
    { titulo: 'O que fazer', campos: [
      opcao('fazer', 'O que fazer', 'caixa', [['caixa', 'Caixa'], ['teste', 'Anel de teste']], { dica: 'Imprima o anel de teste uma vez, antes da primeira caixa: um anel de dentro e três de fora, com 1, 2 e 3 riscos. Escolha o que gira solto sem balançar.' }),
      opcao('ver', 'Mostrar', 'aberta', [['aberta', 'Aberta'], ['fechada', 'Fechada'], ['mesa', 'Na mesa']], { mostrar: caixaInteira }),
    ] },
    { titulo: 'Nome na tampa', id: 'texto', mostrar: caixaInteira, campos: [
      texto('texto', 'Nome', 'Maria Clara', { nota: 'opcional' }), texto('texto2', 'Segunda linha', '', { nota: 'opcional: data', exemplo: 'Ex.: 25/12/2026' }),
      numero('tamanhoNome', 'Tamanho do nome', 100, 40, 100, 5, '%', { nota: 'da tampa', mostrar: temNome }),
    ] },
    { titulo: 'Labirinto', mostrar: caixaInteira, campos: [
      opcao('dificuldade', 'Dificuldade', 'medio', Object.entries(DIFICULDADES).map(([id, d]) => [id, d.nome])),
      numero('numero', 'Número do labirinto', 1, 1, 9999, 1, '', { inteiro: true, dica: 'O mesmo número, com o mesmo tamanho e a mesma dificuldade, dá sempre o mesmo labirinto. Anote para repetir o pedido.' }),
      { tipo: 'botao', acao: 'sortear', rotulo: 'Sortear outro labirinto' },
      { tipo: 'botao', acao: 'solucao', rotulo: 'Baixar a solução (imagem)' },
    ] },
    { titulo: 'Tamanho por dentro', campos: [
      numero('diametro', 'Diâmetro', 40, 25, 90), numero('altura', 'Altura', 70, 35, 150, 1, 'mm', { mostrar: caixaInteira }),
      numero('folgaGiro', 'Folga para girar, por lado', 0.3, 0.2, 0.6, 0.05, 'mm', { dica: 'Maior que a folga de encaixe, porque a capa precisa girar. O anel de teste mostra a medida boa para o seu filamento.' }),
    ] },
    { titulo: 'Lado de fora', mostrar: caixaInteira, campos: [
      opcao('fora', 'Lado de fora', 'canelado', [['canelado', 'Canelado'], ['facetado', 'Facetado'], ['liso', 'Liso']], { dica: 'Canelado e facetado seguram melhor na mão.' }),
    ] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filPote', 'Pote', 4), filamento('filCapa', 'Capa', 2, { mostrar: caixaInteira }), filamento('filNome', 'Nome', 4, { mostrar: (r) => caixaInteira(r) && temNome(r) }),
      { ...campoEngrossar, mostrar: (r) => caixaInteira(r) && temNome(r) },
    ] },
  ],
  rotulo: (r) => `${r.texto.trim() || r.texto2.trim() || 'Sem nome'} · nº ${r.numero}`,
  nomeDoArquivo: (r) => (caixaInteira(r) ? '' : `Teste_caixa_labirinto_${r.diametro}mm`),
  gerar: (r, fontes) => (caixaInteira(r) ? gerarCaixa(r, fontes) : gerarTeste(r)),
};

// ---------------------------------------------------------------------------
// nome na tampa

/** As maneiras de repartir n palavras em até 3 linhas: [[início, fim], …]. */
function repartir(n) {
  const saida = [[[0, n]]];
  for (let i = 1; i < n; i++) {
    saida.push([[0, i], [i, n]]);
    for (let j = i + 1; j < n; j++) saida.push([[0, i], [i, j], [j, n]]);
  }
  return saida;
}

/** O nome do maior tamanho que cabe no círculo (raio), centrado em 0,0. */
function nomeNoCirculo(r, fontes, raio, avisos) {
  const g = r.grupos.letras, H = 10;
  /** Uma linha com as palavras i0..i1 do campo (os ajustes por palavra acompanham). */
  const linha = (campo, palavras, i0, i1, altura) => {
    const itens = {};
    for (let i = i0; i < i1; i++) if (g.itens[`${campo}:${i}`]) itens[`${campo}:${i - i0}`] = g.itens[`${campo}:${i}`];
    return linhaDeTexto(fontes, { ...g, itens }, campo, palavras.slice(i0, i1).join(' '), altura);
  };
  const p1 = palavrasDe(r.texto), p2 = palavrasDe(r.texto2);
  const segunda = p2.length ? linha('texto2', p2, 0, p2.length, p1.length ? H * 0.55 : H) : null;
  let melhor = null;
  for (const partes of p1.length ? repartir(Math.min(p1.length, 8)) : [[]]) {
    const linhas = partes.map(([a, b], k) => linha('texto', p1, a, k === partes.length - 1 ? p1.length : b, H));
    if (segunda) linhas.push(segunda);
    let y = 0;
    const formas = [];
    for (const l of linhas) {
      if (!l.forma.length) continue;
      const c = caixa(l.forma);
      formas.push(mover(l.forma, -(c.x0 + c.x1) / 2, y - c.y1));
      y -= c.altura + H * 0.3;
    }
    if (!formas.length) continue;
    const c = caixa(unir(...formas));
    const forma = mover(unir(...formas), 0, -(c.y0 + c.y1) / 2);
    const longe = Math.max(...forma.flat().map((v) => Math.hypot(v.x, v.y))) / 1000;
    if (!melhor || longe < melhor.longe) melhor = { forma, longe, avisos: linhas.flatMap((l) => l.avisos) };
  }
  if (!melhor) throw new ErroPlano('A fonte escolhida não tem essas letras.');
  avisos.push(...new Set(melhor.avisos));
  return conferirTraco(escalar(melhor.forma, (raio / melhor.longe) * (r.tamanhoNome / 100)), r.engrossar, avisos);
}

// ---------------------------------------------------------------------------
// peças

function gerarCaixa(r, fontes) {
  const m = medidas(r), lab = labirintoDe(r, m), avisos = [];
  const p = pote(m, lab);
  const folga = conferirCaminho(m, lab, p);
  if (!(folga >= FOLGA_MINIMA)) throw new ErroPlano('Nesse tamanho o pino não passa pelo labirinto. Mude um pouco o diâmetro ou a altura.');
  const nome = temNome(r) ? nomeNoCirculo(r, fontes, m.fora - CHANFRO_TOPO - RESPIRO, avisos) : null;
  const c = capa(m, { desde: nome ? FUNDO_NOME : 0 });
  const rotulo = LABIRINTO.rotulo(r);
  const pecaPote = montarPeca(`Pote ${rotulo}`, [{ nome: 'Pote', fil: r.filPote, solidos: [p.por] }]);
  // a tampa imprime virada para a mesa: o nome vai espelhado
  const espelhado = nome && espelharX(nome);
  const pecaCapa = montarPeca(`Capa ${rotulo}`, [
    { nome: 'Capa', fil: r.filCapa, solidos: [c.por], fatias: nome ? [[subtrair(poligono(c.contorno()), espelhado), 0, FUNDO_NOME]] : [] },
    { nome: 'Nome', fil: r.filNome, fatias: [[espelhado, 0, FUNDO_NOME]] },
  ]);
  if (nome && r.filNome === r.filCapa) avisos.push('O nome está na mesma cor da capa: não vai aparecer.');
  const separadas = r.filPote !== r.filCapa;
  const mesa = montarMesa([{ malha: pecaPote.malha }, { malha: pecaCapa.malha }], { separadas });
  const fechada = m.pe + m.alturaCapa, largura = 2 * raioMaximo(m);
  if (separadas) avisos.push('Pote e capa em placas separadas, porque as cores são diferentes: na mesma placa o AMS trocaria de filamento em toda camada.');
  if (m.alturaCapa > MESA_ALTA || m.topo > MESA_ALTA) throw new ErroPlano('A caixa ficou mais alta que a impressora: diminua a altura.');
  const saida = {
    malha: mesa.malha, placas: mesa.placas, avisos, folga, labirinto: lab, medidasDaCaixa: m, nome,
    medidas: { largura, altura: largura, espessura: fechada },
    detalhe: `labirinto de ${m.colunas} × ${m.linhas}, caminho de ${lab.caminho.length} casas`,
    pecas: { pote: pecaPote.malha, capa: pecaCapa.malha },
  };
  if (r.ver === 'fechada') saida.previa = juntar(pecaPote.malha, virar(pecaCapa.malha, fechada));
  // aberta: a capa em pé ao lado (em cima do pote ela sumiria atrás das medidas no celular)
  if (r.ver === 'aberta') saida.previa = juntar(pecaPote.malha, virar(pecaCapa.malha, m.alturaCapa, largura + 10));
  return saida;
}

/** O anel de dentro e três de fora, com a folga escolhida no meio. */
function gerarTeste(r) {
  const m = medidas(r, { teste: true }), lab = labirintoDoTeste(m);
  const folgas = [-1, 0, 1].map((i) => Math.round((r.folgaGiro + i * PASSO_TESTE) * 100) / 100);
  const p = pote(m, lab);
  for (const folga of folgas) if (!(conferirCaminho(medidas(r, { teste: true, folga }), lab, p) >= FOLGA_MINIMA)) throw new ErroPlano('Nesse tamanho o pino não passa pelo anel de teste. Mude um pouco o diâmetro.');
  const anel = (nome, por) => ({ malha: montarPeca(nome, [{ nome: 'Anel', fil: r.filPote, solidos: [por] }]).malha });
  const mesa = montarMesa([anel('Anel de dentro', p.por),
    ...folgas.map((folga, i) => anel(`Anel de fora ${i + 1} (${fmt(folga, 2)} mm)`, capa(medidas(r, { teste: true, folga }), { riscos: i + 1 }).por))]);
  return {
    malha: mesa.malha, placas: mesa.placas, folgas, medidasDaCaixa: m,
    medidas: { largura: 2 * m.fora, altura: 2 * m.fora, espessura: m.topo },
    avisos: [`Encaixe cada anel de fora no de dentro, com o pino na abertura, e gire: ${folgas.map((f, i) => `${i + 1} risco${i ? 's' : ''} = ${fmt(f, 2)} mm`).join(', ')}. Ponha a melhor em "Folga para girar".`],
  };
}

// ---------------------------------------------------------------------------
// prévia montada

/** A capa como fica na caixa: virada de boca para baixo, com o topo na altura pedida e andando em x. */
function virar(malha, topo, anda = 0) {
  const p = Float32Array.from(malha.posicoes);
  for (let i = 0; i < p.length; i += 3) { p[i] = anda - p[i]; p[i + 2] = topo - p[i + 2]; }
  return { ...malha, posicoes: p };
}

/** Duas malhas numa só, cada uma onde está (só para a tela). */
function juntar(a, b) {
  const nv = a.posicoes.length / 3, nt = a.indices.length / 3;
  const posicoes = new Float32Array(a.posicoes.length + b.posicoes.length);
  posicoes.set(a.posicoes);
  posicoes.set(b.posicoes, a.posicoes.length);
  const indices = new Uint32Array(a.indices.length + b.indices.length);
  indices.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = b.indices[i] + nv;
  const depois = b.objetos.map((o) => ({ ...o, primeiroTriangulo: o.primeiroTriangulo + nt, partes: o.partes.map((x) => ({ ...x, primeiroTriangulo: x.primeiroTriangulo + nt })) }));
  const malha = criarMalha({ posicoes, indices, objetos: [...a.objetos, ...depois] });
  malha.filamentos = a.filamentos;
  return malha;
}

// ---------------------------------------------------------------------------
// solução

/** A imagem da solução: { svg, largura, altura, arquivo }. */
function solucao(r) {
  const m = medidas(r), lab = labirintoDe(r, m);
  const nome = r.texto.trim() || r.texto2.trim();
  return {
    ...desenharSolucao(lab, {
      titulo: `Solução do labirinto nº ${r.numero}${nome ? ` · ${nome}` : ''}`,
      detalhe: `${DIFICULDADES[r.dificuldade].nome} · por dentro ${fmt(r.diametro)} × ${fmt(r.altura)} mm · caminho de ${lab.caminho.length} casas`,
    }),
    arquivo: `Solucao_labirinto_${r.numero}${nome ? `_${nome}` : ''}`,
  };
}
