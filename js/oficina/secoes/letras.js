// As letras prontas para pôr na peça: fonte + texto → contornos em mm, com o meio em 0, 0.
// As bibliotecas das fontes só são carregadas aqui, quando alguém escreve.

import { CDN } from '../../config.js';
import { registrarBiblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { carregarFonte, letrasDaFonte } from '../../base/fontes.js';
import { textoEmForma, deContornos, poligonos, mover, caixa, partesFinas, area } from '../../base/formas2d.js';
import { comMaisPontos } from '../nucleo/superficie.js';
import { TEXTO } from '../padroes.js';

/** Só o Clipper2 (contornos): para SVG e vazados. */
export async function carregarClipper() {
  if (!temBiblioteca('clipper')) registrarBiblioteca('clipper', await import(CDN.clipper));
}

async function carregarBibliotecas() {
  if (temBiblioteca('opentype') && temBiblioteca('clipper')) return;
  const [opentype, clipper] = await Promise.all([import(CDN.opentype), import(CDN.clipper)]);
  if (!temBiblioteca('opentype')) registrarBiblioteca('opentype', opentype.default || opentype);
  if (!temBiblioteca('clipper')) registrarBiblioteca('clipper', clipper);
}

/**
 * linhas: um texto ou vários (um embaixo do outro, centralizados). altura: mm da maiúscula (as
 * linhas de baixo podem ter outra: { texto, altura }). Devolve { contornos, largura, alturaTotal,
 * texto, faltam (letras que a fonte não tem), finas (traço fino demais para o bico) }.
 */
export async function letrasProntas(linhas, fonteId, altura) {
  await carregarBibliotecas();
  const fonte = await carregarFonte(fonteId), formas = [], faltam = new Set(), escritas = [];
  let y = 0;
  for (const l of (Array.isArray(linhas) ? linhas : [linhas]).map((x) => (typeof x === 'string' ? { texto: x } : x))) {
    const h = l.altura || altura, { texto, faltam: f } = letrasDaFonte(fonte, l.texto);
    f.forEach((x) => faltam.add(x));
    if (!texto.trim()) continue;
    const { forma } = textoEmForma(fonte, texto.trim(), { altura: h }), c = caixa(forma);
    if (!c) continue;
    if (formas.length) y -= h * 1.45;
    formas.push(mover(forma, -(c.x0 + c.x1) / 2, y));
    escritas.push(texto.trim());
  }
  const tudo = formas.flat(), c = caixa(tudo);
  if (!c) return { contornos: [], largura: 0, alturaTotal: 0, texto: '', faltam: [...faltam], finas: false };
  const f = mover(tudo, 0, -(c.y0 + c.y1) / 2);
  const arredondar = (l) => Array.from(l, (x) => Math.round(x * 1000) / 1000);
  return {
    contornos: poligonos(f).flatMap((p) => [p.fora, ...p.furos]).map(arredondar), largura: c.largura, alturaTotal: c.altura, texto: escritas.join(' · '), faltam: [...faltam],
    finas: area(partesFinas(f, TEXTO.traco)) > 0.02 * area(f),
  };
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
  await carregarBibliotecas();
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
  return { contornos: lacos(f).map((l) => Array.from(l, (x) => Math.round(x * 1000) / 1000)), largura: c.largura, alturaTotal: c.altura, faltam: [...faltam], finas: area(partesFinas(f, TEXTO.traco)) > 0.02 * area(f) };
}
