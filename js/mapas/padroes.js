// Valores padrão dos Mapas (mm e metros), num arquivo leve. Um lugar só para cada número.

import { caixaDoContorno, tamanhoDoContorno } from './geo.js';

/** A área escolhida e a peça (bloco M1). */
export const RELEVO_PADRAO = Object.freeze({
  lugar: 'Serra de Maranguape',
  centro: Object.freeze([-3.872, -38.712]), // [lat, lon] graus
  larguraArea: 12000, // m no chão, de um lado ao outro da área
  formato: 'quadrado', // 'quadrado' | 'retangulo' | 'circulo' | 'municipio' (contorno da cidade)
  largura: 150, // mm da peça (lado do quadrado, diâmetro do círculo, largura do retângulo)
  profundidade: 100, // mm (só no retângulo)
  // M1b: o relevo
  exagero: 200, // % da altura real (100 % = mesma escala do chão)
  base: 3, // mm de base embaixo do ponto mais baixo
  nivelAgua: 0, // m: abaixo disso fica plano (o mar)
  // M2a: cores e superfície
  superficie: 'liso', // 'liso' (natural) | 'degraus' (curvas de nível, cada degrau de uma cor só)
  degraus: 12, // quantos degraus do ponto mais baixo ao mais alto (só em 'degraus')
  // o terreno em faixas de altura, de baixo para cima: a primeira não tem "desde" (m)
  faixas: Object.freeze([Object.freeze({ filamento: 4 })]), // 1 faixa no slot 4 = branco (regra da L.Y.K.E)
  mar: 2, // filamento do mar e dos lagos (o que fica abaixo do nível da água)
  funduraCor: 0.6, // mm: espessura da capa colorida do mar (4 camadas de 0,16 mm)
  // M1c: contorno do lugar buscado ({ nome, poligonos: [[[lon, lat], …], …] }), para o formato 'municipio'
  municipio: null,
});

/** Limites [mínimo, máximo]. */
export const LIMITES = Object.freeze({
  larguraArea: [200, 400000], // m
  largura: [30, 252], // mm (252 = mesa útil da A1, 2 mm de margem de cada lado)
  profundidade: [30, 252],
  exagero: [10, 500], // %
  base: [1.2, 20], // mm
  nivelAgua: [-500, 3000], // m
  degraus: [3, 40],
  funduraCor: [0.2, 3], // mm
});

export const SUPERFICIES = Object.freeze(['liso', 'degraus']);
export const MAX_FAIXAS = 4;

/** Filamentos que cada faixa ganha quando o Yuri escolhe quantas faixas (de baixo para cima). */
export const FILAMENTOS_DAS_FAIXAS = Object.freeze({ 1: [4], 2: [3, 4], 3: [2, 3, 4], 4: [1, 2, 3, 4] });

/** Impressão (A1 com o projeto padrão): para a estimativa de trocas. */
export const CAMADA = 0.16; // mm (layer_height do projeto da A1)
export const PRIMEIRA_CAMADA = 0.2; // mm
// Conta por alto de cada troca de filamento na A1 com o AMS lite (cortar, trocar e purgar).
// O número certo é o do Bambu Studio depois de fatiar; ajustar aqui depois da primeira impressão.
export const TROCA = Object.freeze({ segundos: 60, gramas: 0.3 });

/** Menor detalhe que o bico de 0,4 mm imprime (mm): mais fino que isso some das cores e dos degraus. */
export const DETALHE_MINIMO = 0.8;

export const FORMATOS = Object.freeze(['quadrado', 'retangulo', 'circulo', 'municipio']);

/** Proporção largura/profundidade da peça (e da moldura no mapa). */
export function proporcaoDe(r) {
  if (r.formato === 'municipio' && r.municipio) return caixaDoContorno(r.municipio.poligonos).proporcao;
  return r.formato === 'retangulo' ? r.largura / r.profundidade : 1;
}

/** Largura e profundidade da peça (mm). No contorno, "largura" é o maior lado. */
export function medidasDaPeca(r) {
  if (r.formato === 'municipio' && r.municipio) return tamanhoDoContorno(r.municipio.poligonos, r.largura);
  return [r.largura, r.formato === 'retangulo' ? r.profundidade : r.largura];
}

const contornoValido = (m) => !!(m && typeof m === 'object' && Array.isArray(m.poligonos) && m.poligonos.length
  && m.poligonos.every((pol) => Array.isArray(pol) && pol.length && Array.isArray(pol[0]) && pol[0].length >= 4));

const limitar = (v, [a, b]) => Math.min(b, Math.max(a, v));
const numero = (v, padrao) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : padrao);

/** Receita com todos os campos, dentro dos limites (campo faltando = padrão). */
export function normalizar(r = {}) {
  const p = RELEVO_PADRAO;
  const n = { ...p, ...r };
  n.lugar = String(n.lugar || '').slice(0, 120);
  const c = Array.isArray(n.centro) && n.centro.length === 2 ? n.centro.map(Number) : p.centro;
  n.centro = [limitar(numero(c[0], p.centro[0]), [-85, 85]), limitar(numero(c[1], p.centro[1]), [-180, 180])];
  if (!FORMATOS.includes(n.formato)) n.formato = p.formato;
  for (const k of Object.keys(LIMITES)) n[k] = limitar(numero(n[k], p[k]), LIMITES[k]);
  const slot = (v, padrao) => ([1, 2, 3, 4].includes(Number(v)) ? Number(v) : padrao);
  // receitas da v0.0.3 tinham uma cor só ("filamento"): vira a primeira faixa
  let faixas = Array.isArray(r.faixas) && r.faixas.length ? r.faixas : [{ filamento: r.filamento ?? 4 }];
  faixas = faixas.slice(0, MAX_FAIXAS).map((f, i) => ({
    filamento: slot(f && f.filamento, FILAMENTOS_DAS_FAIXAS[Math.min(faixas.length, MAX_FAIXAS)][i] || 4),
    ...(i > 0 ? { desde: limitar(numero(f && f.desde, 0), [-500, 9000]) } : {}),
  }));
  // as alturas de começo sobem de baixo para cima
  for (let i = 2; i < faixas.length; i++) if (faixas[i].desde < faixas[i - 1].desde) faixas[i].desde = faixas[i - 1].desde;
  n.faixas = faixas;
  delete n.filamento;
  n.mar = slot(n.mar, p.mar);
  if (!SUPERFICIES.includes(n.superficie)) n.superficie = p.superficie;
  n.degraus = Math.round(n.degraus);
  n.municipio = contornoValido(n.municipio) ? { nome: String(n.municipio.nome || '').slice(0, 120), poligonos: n.municipio.poligonos } : null;
  if (n.formato === 'municipio') {
    if (!n.municipio) n.formato = p.formato;
    else {
      // a área é a caixa do contorno: o mapa não escolhe nada
      const c = caixaDoContorno(n.municipio.poligonos);
      n.centro = c.centro;
      n.larguraArea = c.larguraM;
    }
  }
  return n;
}

/** Filamentos do AMS: a lista comum da base (slot 1 preto, slot 4 branco; 2 e 3 editáveis). */
export { SLOTS_AMS as SLOTS } from '../base/filamentos-ams.js';

/** Lado da malha (mm entre pontos): na exportação e na tela (a tela é mais leve). */
export const PASSO_EXPORTAR = 0.5; // mm: mais fino que o bico de 0,4 mm não aparece na impressão
export const CELULAS_TELA = 220; // células de um lado ao outro na prévia
export const CELULAS_TELA_LEVE = 150; // no modo leve (PC de 4 GB)
