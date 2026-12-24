// O texto como forma da aba Criar (C5a), também usado pelos modelos da casa no Balcão (C8d):
// fonte + texto → contornos em mm. As bibliotecas das fontes só são carregadas quando alguém escreve.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { CDN } from '../config.js';
import { registrarBiblioteca, temBiblioteca } from './bibliotecas.js';
import { carregarFonte, letrasDaFonte } from './fontes.js';
import { textoEmForma, deContornos, poligonos, mover, caixa, partesFinas, area, comMaisPontos } from './formas2d.js';

const TRACO = 0.5; // mm: traço mais fino que o bico de 0,4 faz bem

/** Só o Clipper2 (contornos): para SVG e vazados. */
export async function carregarClipper() {
  if (!temBiblioteca('clipper')) registrarBiblioteca('clipper', await import(CDN.clipper));
}

export async function carregarBibliotecasDeTexto() {
  if (temBiblioteca('opentype') && temBiblioteca('clipper')) return;
  const [opentype] = await Promise.all([import(CDN.opentype), carregarClipper()]);
  if (!temBiblioteca('opentype')) registrarBiblioteca('opentype', opentype.default || opentype);
}

/** Os contornos [[x, y…]…] dobrados num arco de "graus" (positivo = para cima, como arco-íris). */
export function emArco(contornos, graus) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const l of contornos) for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]); }
  const largura = x1 - x0, sinal = graus < 0 ? -1 : 1, a = (Math.abs(graus) * Math.PI) / 180;
  if (!(a > 0.01) || !(largura > 0)) return contornos;
  // o raio nunca é menor que a letra: senão ela passaria do centro
  const dentro = sinal > 0 ? -y0 : y1, R = Math.max(largura / a, dentro * 1.25), meio = (x0 + x1) / 2;
  return comMaisPontos(contornos, Math.max(0.3, R * 0.03)).map((l) => {
    const r = [];
    for (let i = 0; i < l.length; i += 2) { const t = (l[i] - meio) / R, q = R + sinal * l[i + 1]; r.push(q * Math.sin(t), sinal * (q * Math.cos(t) - R)); }
    return r;
  });
}

/**
 * O texto como forma da aba Criar (C5a): uma linha ou várias, com espaço entre as letras e em arco.
 * Devolve { contornos (com o meio em 0, 0), largura, alturaTotal, faltam, finas }.
 */
export async function letrasDaForma({ texto, fonte: id, letra, espaco = 0, arco = 0 }) {
  await carregarBibliotecasDeTexto();
  const fonte = await carregarFonte(id), faltam = new Set(), todas = [];
  let y = 0;
  for (const linha of String(texto).split('\n')) {
    const l = letrasDaFonte(fonte, linha);
    l.faltam.forEach((x) => faltam.add(x));
    if (l.texto.trim()) {
      const { forma } = textoEmForma(fonte, l.texto.trim(), { altura: letra, espacamento: espaco }), c = caixa(forma);
      if (c) todas.push(mover(forma, -(c.x0 + c.x1) / 2, y));
    }
    y -= letra * 1.45;
  }
  const lacos = (f) => poligonos(f).flatMap((p) => [p.fora, ...p.furos]);
  let f = todas.flat();
  if (arco && f.length) f = deContornos(emArco(lacos(f).map((l) => Array.from(l)), arco));
  const c = caixa(f);
  if (!c) return { contornos: [], largura: 0, alturaTotal: 0, faltam: [...faltam], finas: false };
  f = mover(f, -(c.x0 + c.x1) / 2, -(c.y0 + c.y1) / 2);
  return { contornos: lacos(f).map((l) => Array.from(l, (x) => Math.round(x * 1000) / 1000)), largura: c.largura, alturaTotal: c.altura, faltam: [...faltam], finas: area(partesFinas(f, TRACO)) > 0.02 * area(f) };
}
