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
  filamento: 4, // slot 4 do AMS = branco (regra da L.Y.K.E)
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
});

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
  n.filamento = [1, 2, 3, 4].includes(Number(n.filamento)) ? Number(n.filamento) : p.filamento;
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

/** Filamentos do AMS da L.Y.K.E (os mesmos do Balcão: slot 1 preto, slot 4 branco). */
export const SLOTS = Object.freeze([
  { n: 1, nome: 'Preto', cor: '#1A1A1A' },
  { n: 2, nome: 'Azul-marinho', cor: '#1B2A6B' },
  { n: 3, nome: 'Bege', cor: '#D9C49A' },
  { n: 4, nome: 'Branco', cor: '#FFFFFF' },
]);

/** Lado da malha (mm entre pontos): na exportação e na tela (a tela é mais leve). */
export const PASSO_EXPORTAR = 0.5; // mm: mais fino que o bico de 0,4 mm não aparece na impressão
export const CELULAS_TELA = 220; // células de um lado ao outro na prévia
export const CELULAS_TELA_LEVE = 150; // no modo leve (PC de 4 GB)
