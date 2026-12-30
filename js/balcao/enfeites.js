// Enfeites (Balcão, etapa 4.3b): formas simples desenhadas aqui mesmo (nenhuma tirada de
// outro site), para prender no chaveiro ou imprimir soltas como pingentes (as flores
// brancas que a esposa do Yuri pendura na argola).
//
// Cada forma tem:
//   corpo  a peça (uma ou mais partes, o enfeite visto de cima)
//   miolo  um detalhe dentro do corpo que pode sair em outra cor (o meio da flor, o corpo
//          da borboleta, o nó do laço) ou null
//   furo   o ponto bom para um furo no meio (o meio da flor) ou null (a forma é fina lá)
// Tudo em mm, centrado em (0, 0), com o lado maior do corpo igual ao tamanho pedido.
//
// Pingente: o corpo deitado com a espessura pedida, o furo no meio ou numa aba em cima, e
// o miolo em alto-relevo de 0,6 mm (se tiver outra cor). Forma em pedaços soltos (a
// patinha) ganha um fundo em volta, e os pedaços ficam em relevo em cima dele.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import {
  circulo, retangulo, capsula, unir, subtrair, intersecao, inflar, semFuros,
  caixa, mover, area, pecasSoltas, pontoMaisAlto, poligonosParaExtrudar, caminhoSvgDaForma,
} from '../base/formas2d.js';
import { DESENHOS, desenhar } from '../base/desenhos.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { criarMalha } from '../base/malha.js';
import { IDENTIDADE } from '../base/projeto.js';
import {
  PINGENTE_PADRAO, LIMITES_PINGENTE, FUROS_PINGENTE, RELEVO_MIOLO, ANEL_PINGENTE, PAREDE, SLOTS,
} from './padroes.js';

/** As formas, na ordem dos botões. */
export const ENFEITES = Object.freeze([
  { id: 'flor', nome: 'Flor', miolo: true },
  { id: 'tulipa', nome: 'Tulipa', miolo: true, traco: true }, // (traco: numa cor só, sai desenhada no traço)
  { id: 'coracao', nome: 'Coração', miolo: false },
  { id: 'estrela', nome: 'Estrela', miolo: false },
  { id: 'borboleta', nome: 'Borboleta', miolo: true },
  { id: 'laco', nome: 'Laço', miolo: true },
  { id: 'coroa', nome: 'Coroa', miolo: true },
  { id: 'lua', nome: 'Lua', miolo: false },
  { id: 'nuvem', nome: 'Nuvem', miolo: false },
  { id: 'cruz', nome: 'Cruz', miolo: false },
  { id: 'joaninha', nome: 'Joaninha', miolo: true },
  { id: 'raio', nome: 'Raio', miolo: false },
  { id: 'casa', nome: 'Casa', miolo: true },
  { id: 'arvore', nome: 'Árvore', miolo: false },
  { id: 'gota', nome: 'Gota', miolo: false },
  { id: 'seta', nome: 'Seta', miolo: false },
  { id: 'losango', nome: 'Losango', miolo: false },
  { id: 'bola', nome: 'Bola', miolo: true },
  { id: 'capelo', nome: 'Capelo', miolo: true },
  { id: 'musica', nome: 'Nota musical', miolo: false },
  { id: 'dente', nome: 'Dente', miolo: false },
  { id: 'patinha', nome: 'Patinha', miolo: false, desenhoNoPingente: true }, // o pingente ganha um fundo e a pata em relevo
]);
const IDS = new Set(ENFEITES.map((e) => e.id));
export const ehEnfeite = (id) => IDS.has(id);
export const nomeDoEnfeite = (id) => (ENFEITES.find((e) => e.id === id) || { nome: id }).nome;
/** O enfeite tem um miolo que pode ter outra cor? (no pingente, a patinha também) */
export function temMiolo(id, pingente = false) {
  const e = ENFEITES.find((x) => x.id === id);
  return !!e && (e.miolo || (pingente && !!e.desenhoNoPingente));
}

/** Erro com texto para o Yuri. */
export class ErroEnfeite extends Error {}

/** Desenha o enfeite: { corpo, miolo, furo }, com o lado maior igual a "tamanho" (ver js/base/desenhos.js). */
export function desenharEnfeite(id, tamanho) {
  if (!DESENHOS[id]) throw new ErroEnfeite(`Não conheço o enfeite "${id}".`);
  return desenhar(id, tamanho);
}

/** O enfeite numa cor só, em relevo ao lado do nome: a tulipa sai no traço; os outros, cheios. */
export function enfeiteEmRelevo(id, tamanho) {
  const e = desenharEnfeite(id, tamanho), ficha = ENFEITES.find((x) => x.id === id);
  return ficha && ficha.traco ? subtrair(e.corpo, e.miolo) : e.corpo;
}

/** Ícone para o botão: { d (caminho SVG do corpo), miolo (caminho do miolo ou ''), caixa }. */
export function iconeDoEnfeite(id) {
  const e = desenharEnfeite(id, 20);
  return { d: caminhoSvgDaForma(e.corpo), miolo: e.miolo ? caminhoSvgDaForma(e.miolo) : '' };
}

// --- pingente ----------------------------------------------------------------------

/** Receita do pingente completa e dentro dos limites. */
export function normalizarPingente(p = {}) {
  const r = { ...PINGENTE_PADRAO };
  if (ehEnfeite(p.forma)) r.forma = p.forma;
  for (const [k, [lo, hi]] of Object.entries(LIMITES_PINGENTE)) {
    const v = Number(p[k]);
    if (p[k] != null && p[k] !== '' && Number.isFinite(v)) r[k] = Math.min(hi, Math.max(lo, v));
  }
  r.quantidade = Math.round(r.quantidade);
  if (FUROS_PINGENTE.includes(p.furo)) r.furo = p.furo;
  for (const k of ['filCorpo', 'filMiolo']) {
    const v = Math.round(Number(p[k]));
    if (v >= 1 && v <= SLOTS.length) r[k] = v;
  }
  return r;
}

/**
 * O desenho plano do pingente: { corpo, miolo, furo, avisos }.
 * corpo já tem o furo; miolo (ou null) é o que sobe em relevo em cima do corpo.
 */
export function desenharPingente(p) {
  p = normalizarPingente(p);
  const avisos = [];
  const e = desenharEnfeite(p.forma, p.tamanho);
  let corpo = e.corpo;
  let miolo = p.filMiolo !== p.filCorpo ? e.miolo : null;
  // pedaços soltos (a patinha): um fundo em volta segura tudo, e o desenho sobe em relevo
  if (pecasSoltas(corpo) > 1) {
    miolo = corpo;
    corpo = semFuros(inflar(corpo, Math.max(1.2, p.tamanho * 0.06)));
    if (pecasSoltas(corpo) > 1) corpo = semFuros(inflar(corpo, p.tamanho * 0.06));
  }
  const rf = p.diametroFuro / 2;
  let furo = null;
  let modo = p.furo;
  if (modo === 'meio') {
    const cabe = e.furo && area(subtrair(circulo(e.furo.x, e.furo.y, rf + PAREDE), corpo)) < 0.05;
    if (cabe) furo = { x: e.furo.x, y: e.furo.y, r: rf };
    else {
      modo = 'ponta';
      avisos.push(`${nomeDoEnfeite(p.forma)} nesse tamanho não tem lugar para o furo no meio (precisa de ${fmt(p.diametroFuro + 2 * PAREDE)} mm): o furo foi para uma aba em cima.`);
    }
  }
  if (modo === 'ponta') {
    // a aba fica no meio, em cima (na lua, que não tem nada no meio, vai para a ponta de cima)
    const R = rf + ANEL_PINGENTE;
    const cb = caixa(corpo);
    let xc = (cb.x0 + cb.x1) / 2;
    let coluna = intersecao(corpo, retangulo(xc - R * 0.6, cb.y0 - 1, xc + R * 0.6, cb.y1 + 1));
    if (!coluna.length || caixa(coluna).y1 < cb.y1 - p.tamanho * 0.25) {
      xc = Math.max(cb.x0 + R, Math.min(cb.x1 - R, pontoMaisAlto(corpo).x));
      coluna = intersecao(corpo, retangulo(xc - R * 0.6, cb.y0 - 1, xc + R * 0.6, cb.y1 + 1));
    }
    const faixa = caixa(coluna) || cb;
    const c = { x: xc, y: faixa.y1 + rf * 0.6 };
    corpo = unir(corpo, capsula(c.x, c.y, c.x, faixa.y1 - (R + 1), R));
    furo = { x: c.x, y: c.y, r: rf };
  }
  if (furo) {
    // miolo em volta do furo do meio (a flor): vira um anel de pelo menos 1,6 mm, para o bico conseguir fazer
    if (miolo && modo === 'meio' && area(intersecao(miolo, circulo(furo.x, furo.y, furo.r + 0.8))) > 0.01) {
      miolo = unir(miolo, intersecao(circulo(furo.x, furo.y, furo.r + 0.6 + 1.6), corpo));
    }
    corpo = subtrair(corpo, circulo(furo.x, furo.y, furo.r));
    if (miolo) miolo = subtrair(miolo, circulo(furo.x, furo.y, furo.r + 0.6));
  }
  if (miolo && !miolo.length) miolo = null;
  const cb = caixa(corpo);
  const dx = -(cb.x0 + cb.x1) / 2, dy = -(cb.y0 + cb.y1) / 2;
  return {
    corpo: mover(corpo, dx, dy),
    miolo: miolo ? mover(miolo, dx, dy) : null,
    furo: furo ? { x: furo.x + dx, y: furo.y + dy, r: furo.r } : null,
    avisos,
    receita: p,
  };
}

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Gera o pingente: { malha, medidas: { largura, altura, espessura }, avisos, receita }.
 * Um objeto com a parte "Pingente" (e "Miolo", se tiver).
 */
export function gerarPingente(p) {
  const d = desenharPingente(p);
  p = d.receita;
  const m = novaMontagem();
  const nCorpo = extrudar(m, poligonosParaExtrudar(d.corpo), 0, p.espessura);
  const nMiolo = d.miolo ? extrudar(m, poligonosParaExtrudar(d.miolo), p.espessura, p.espessura + RELEVO_MIOLO) : 0;
  const nome = `Pingente ${nomeDoEnfeite(p.forma).toLowerCase()}`;
  const parte = (nomeParte, t0, n, fil) => ({
    nome: nomeParte, subtipo: 'normal_part', primeiroTriangulo: t0, numTriangulos: n, matriz: IDENTIDADE, extrusora: fil, config: [],
  });
  const partes = [parte('Pingente', 0, nCorpo, p.filCorpo)];
  if (nMiolo) partes.push(parte('Miolo', nCorpo, nMiolo, p.filMiolo));
  const malha = criarMalha({
    posicoes: Float32Array.from(m.pos.final()),
    indices: m.tri.final(),
    objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: nCorpo + nMiolo, extrusora: p.filCorpo, matriz: null, imprimivel: true, config: [], partes }],
  });
  malha.nome = nome;
  malha.filamentos = SLOTS.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  const cb = caixa(d.corpo);
  return {
    malha,
    medidas: { largura: cb.largura, altura: cb.altura, espessura: p.espessura + (nMiolo ? RELEVO_MIOLO : 0) },
    avisos: d.avisos,
    furo: d.furo,
    receita: p,
  };
}
