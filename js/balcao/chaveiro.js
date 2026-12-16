// Chaveiro com nome (Balcão, etapa 4.1a).
//
// Receita (só números e textos; o mesmo chaveiro sai igual de novo):
//   { texto, fonte, medida: 'altura'|'largura', altura, largura, espacamento,
//     borda, base, relevo, furo: 'esquerda'|'direita'|'cima'|'cordao'|'nenhum',
//     diametroFuro, anel, filBase, filLetras }
//
// Como sai:
//   1. o nome vira contornos (a fonte escolhida), com as letras que se tocam unidas;
//   2. a base é o contorno em volta das letras (borda), cheia por dentro (o miolo do
//      "o" fica na base); pingos e acentos ficam presos nela. Se o nome tem espaço e a
//      base ficaria em dois pedaços, entra uma barrinha por trás das letras;
//   3. a argola é uma aba redonda com furo, colada na ponta da base (ou um furo para
//      cordão dentro da base), com parede de pelo menos 1,2 mm;
//   4. a base sobe de 0 até "base" mm e as letras, de "base" até "base + relevo" mm:
//      duas partes do mesmo objeto, cada uma com o seu filamento (na A1, uma troca de
//      cor só, quando começam as letras).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import {
  textoEmForma, inflar, semFuros, unir, subtrair, intersecao, retangulo, circulo, capsula,
  caixa, mover, poligonos, pecasSoltas, area, tocaCirculo,
} from '../base/formas2d.js';
import { novaMontagem, extrudar } from '../base/extrudar.js';
import { criarMalha } from '../base/malha.js';
import { IDENTIDADE } from '../base/projeto.js';
import { CHAVEIRO_PADRAO, LIMITES, MAX_LETRAS, PAREDE, SLOTS } from './padroes.js';
import { fichaDaFonte } from '../base/fontes.js';

/** Erro com texto para o Yuri. */
export class ErroChaveiro extends Error {}

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const FUROS = ['esquerda', 'direita', 'cima', 'cordao', 'nenhum'];

/** Receita completa e dentro dos limites (campos que faltam = padrão). */
export function normalizar(p = {}) {
  const r = { ...CHAVEIRO_PADRAO };
  if (typeof p.texto === 'string') r.texto = p.texto.replace(/[\r\n\t]+/g, ' ').slice(0, MAX_LETRAS);
  if (p.fonte) r.fonte = fichaDaFonte(p.fonte).id;
  if (p.medida === 'largura' || p.medida === 'altura') r.medida = p.medida;
  for (const [k, [lo, hi]] of Object.entries(LIMITES)) {
    const v = Number(p[k]);
    if (p[k] != null && p[k] !== '' && Number.isFinite(v)) r[k] = Math.min(hi, Math.max(lo, v));
  }
  if (FUROS.includes(p.furo)) r.furo = p.furo;
  for (const k of ['filBase', 'filLetras']) {
    const v = Math.round(Number(p[k]));
    if (v >= 1 && v <= SLOTS.length) r[k] = v;
  }
  return r;
}

/**
 * O desenho plano do chaveiro (mm, sem a altura): { letras, base, furo, avisos }.
 * fonte: a fonte já lida (opentype.js).
 */
export function desenhar(p, fonte) {
  p = normalizar(p);
  if (!p.texto.trim()) throw new ErroChaveiro('Digite o nome do chaveiro.');
  let alturaLetra = p.altura;
  let d = desenharComAltura(p, fonte, alturaLetra);
  if (p.medida === 'largura') {
    // a borda e a argola não crescem com o nome: acerta a altura das letras em duas voltas
    for (let i = 0; i < 3; i++) {
      const cl = caixa(d.letras), cb = caixa(d.base);
      const extras = cb.largura - cl.largura;
      const alvo = p.largura - extras;
      if (alvo <= 1) { d.avisos.push(`Com essa borda e essa argola o chaveiro não fica com menos de ${fmt(extras + 5)} mm.`); break; }
      const nova = Math.min(LIMITES.altura[1], Math.max(LIMITES.altura[0], (alturaLetra * alvo) / cl.largura));
      if (Math.abs(nova - alturaLetra) < 0.005) break;
      alturaLetra = nova;
      d = desenharComAltura(p, fonte, alturaLetra);
    }
  }
  d.alturaLetra = alturaLetra;
  return d;
}

function desenharComAltura(p, fonte, alturaLetra) {
  const avisos = [];
  const { forma: letras, glifos } = textoEmForma(fonte, p.texto.trim(), { altura: alturaLetra, espacamento: p.espacamento });
  if (!letras.length) throw new ErroChaveiro(`A fonte ${fichaDaFonte(p.fonte).nome} não tem essas letras.`);
  const cl = caixa(letras);

  // base: contorno em volta das letras, cheio por dentro
  let base = semFuros(inflar(letras, p.borda));
  if (pecasSoltas(base) > 1) {
    // nome com espaço (ou letras longe): uma barrinha por trás das letras segura tudo junto
    const meio = alturaLetra / 2;
    const meia = Math.max(1.5, alturaLetra * 0.18);
    base = semFuros(unir(base, retangulo(cl.x0, meio - meia, cl.x1, meio + meia)));
    if (pecasSoltas(base) > 1) avisos.push('A base ficou em mais de um pedaço: aproxime as letras ou aumente a borda.');
  }

  // argola ou furo
  let furo = null;
  if (p.furo !== 'nenhum') {
    const rf = p.diametroFuro / 2;
    const R = rf + p.anel;
    const cb = caixa(base);
    const meio = (Math.max(0, cl.y0) + Math.min(alturaLetra, cl.y1)) / 2; // meio das letras (sem as pernas)
    if (p.furo === 'esquerda' || p.furo === 'direita') {
      const esq = p.furo === 'esquerda';
      const faixa = caixa(intersecao(base, retangulo(cb.x0 - 1, meio - R, cb.x1 + 1, meio + R))) || cb;
      const borda = esq ? faixa.x0 : faixa.x1;
      const s = esq ? -1 : 1;
      const c = [borda + s * rf, meio];
      base = unir(base, capsula(c[0], c[1], borda - s * (R + 1), c[1], R));
      furo = { x: c[0], y: c[1], r: rf };
    } else if (p.furo === 'cima') {
      const g = glifos.find((x) => x.tinhaDesenho) || glifos[0];
      const xc = Math.max(cl.x0 + R * 0.5, Math.min(cl.x1 - R * 0.5, (g.x0 + g.x1) / 2));
      const faixa = caixa(intersecao(base, retangulo(xc - R, cb.y0 - 1, xc + R, cb.y1 + 1))) || cb;
      const c = [xc, faixa.y1 + rf];
      base = unir(base, capsula(c[0], c[1], c[0], faixa.y1 - (R + 1), R));
      furo = { x: c[0], y: c[1], r: rf };
    } else if (p.furo === 'cordao') {
      // furo dentro da base, antes da primeira letra: a base cresce em volta dele
      const faixa = caixa(intersecao(letras, retangulo(cl.x0 - 1, meio - rf - PAREDE, cl.x1 + 1, meio + rf + PAREDE))) || cl;
      const c = [faixa.x0 - PAREDE - rf, meio];
      base = unir(base, circulo(c[0], c[1], rf + p.anel));
      furo = { x: c[0], y: c[1], r: rf };
    }
    if (furo) {
      base = subtrair(base, circulo(furo.x, furo.y, furo.r));
      if (tocaCirculo(letras, furo.x, furo.y, furo.r + PAREDE - 0.05)) avisos.push(`O furo ficou a menos de ${fmt(PAREDE)} mm das letras.`);
    }
  }

  // centro do chaveiro no (0, 0)
  const cb = caixa(base);
  const dx = -(cb.x0 + cb.x1) / 2, dy = -(cb.y0 + cb.y1) / 2;
  return {
    letras: mover(letras, dx, dy),
    base: mover(base, dx, dy),
    furo: furo ? { x: furo.x + dx, y: furo.y + dy, r: furo.r } : null,
    avisos,
  };
}

/**
 * Gera o chaveiro: { malha, medidas: { largura, altura, espessura, alturaLetra }, avisos }.
 * A malha tem um objeto com duas partes (Base e Letras), já com os 4 filamentos do AMS.
 */
export function gerarChaveiro(p, fonte) {
  p = normalizar(p);
  const d = desenhar(p, fonte);
  const m = novaMontagem();
  const nBase = extrudar(m, poligonos(d.base), 0, p.base);
  const nLetras = extrudar(m, poligonos(d.letras), p.base, p.base + p.relevo);
  const posicoes = Float32Array.from(m.pos.final());
  const indices = m.tri.final();
  const nome = `Chaveiro ${p.texto.trim()}`;
  const parte = (nomeParte, t0, n, fil) => ({
    nome: nomeParte, subtipo: 'normal_part', primeiroTriangulo: t0, numTriangulos: n, matriz: IDENTIDADE, extrusora: fil, config: [],
  });
  const malha = criarMalha({
    posicoes,
    indices,
    objetos: [{
      nome, primeiroTriangulo: 0, numTriangulos: nBase + nLetras, extrusora: p.filBase, matriz: null, imprimivel: true, config: [],
      partes: [parte('Base', 0, nBase, p.filBase), parte('Letras', nBase, nLetras, p.filLetras)],
    }],
  });
  malha.nome = nome;
  malha.filamentos = SLOTS.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  const cb = caixa(d.base);
  return {
    malha,
    receita: p,
    medidas: { largura: cb.largura, altura: cb.altura, espessura: p.base + p.relevo, alturaLetra: d.alturaLetra, areaBase: area(d.base), areaLetras: area(d.letras) },
    furo: d.furo,
    avisos: d.avisos,
  };
}
