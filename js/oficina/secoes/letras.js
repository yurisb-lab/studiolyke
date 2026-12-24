// As letras prontas para pôr na peça: fonte + texto → contornos em mm, com o meio em 0, 0.
// As bibliotecas das fontes só são carregadas aqui, quando alguém escreve.

import { CDN } from '../../config.js';
import { registrarBiblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { carregarFonte, letrasDaFonte } from '../../base/fontes.js';
import { textoEmForma, poligonos, mover, caixa, partesFinas, area } from '../../base/formas2d.js';
import { TEXTO } from '../padroes.js';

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
