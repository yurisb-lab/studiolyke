// Mapa da bandeja (Balcão, etapa 4.12e): uma imagem com cada placa vista de cima e o nome em cima
// de cada peça, para separar e embalar depois de imprimir.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IMPRESSORA } from '../config.js';
import { origemPlaca } from '../base/placas.js';
import { pintarDeCima, caixaDeCima } from '../base/vista-de-cima.js';

const LADO = 900, MARGEM = 28, TITULO = 54, LINHA = 30, LETRA = 'Archivo, system-ui, sans-serif';

/** "Ana", "Ana ×2": quantos de cada nome. */
export function contarNomes(nomes) {
  const conta = new Map();
  for (const n of nomes) conta.set(n, (conta.get(n) || 0) + 1);
  return [...conta].map(([n, q]) => (q > 1 ? `${n} ×${q}` : n));
}

/** As palavras em linhas que cabem na largura. */
function emLinhas(ctx, partes, largura) {
  const linhas = [''];
  for (const p of partes) {
    const t = linhas[linhas.length - 1] ? `${linhas[linhas.length - 1]}, ${p}` : p;
    if (ctx.measureText(t).width <= largura || !linhas[linhas.length - 1]) linhas[linhas.length - 1] = t;
    else { linhas[linhas.length - 1] += ','; linhas.push(p); }
  }
  return linhas;
}

/**
 * malha: a da mesa (montarMesa); quem: o nome de cada objeto, na ordem; titulo: o do pedido.
 * Devolve o canvas.
 */
export function desenharMapa(malha, { quem = [], titulo = '' } = {}) {
  const placas = malha.placas.filter((p) => p.objetos.length), n = malha.placas.length, colunas = placas.length > 2 ? 2 : 1;
  const escala = LADO / IMPRESSORA.mesaX, nomeDe = (io) => quem[io] || malha.objetos[io].nome;
  const regua = document.createElement('canvas').getContext('2d');
  regua.font = `500 22px ${LETRA}`;
  const blocos = placas.map((p) => ({ p, linhas: emLinhas(regua, contarNomes(p.objetos.map(nomeDe)), LADO) }));
  const alturas = [];
  blocos.forEach((b, i) => { const l = Math.floor(i / colunas), h = TITULO + LADO + 18 + b.linhas.length * LINHA + MARGEM; alturas[l] = Math.max(alturas[l] || 0, h); });
  const cabeca = titulo ? 60 : 0, W = colunas * (LADO + MARGEM) + MARGEM, H = MARGEM + cabeca + alturas.reduce((a, b) => a + b, 0);
  const f = Math.min(1, 8000 / H), tela = document.createElement('canvas'); // (o celular não faz imagem maior)
  tela.width = Math.round(W * f);
  tela.height = Math.round(H * f);
  const ctx = tela.getContext('2d');
  ctx.scale(f, f);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  if (titulo) { ctx.fillStyle = '#0f1a2a'; ctx.font = `700 34px ${LETRA}`; ctx.fillText(titulo, MARGEM, MARGEM + 20, W - 2 * MARGEM); }
  blocos.forEach(({ p, linhas }, i) => {
    const x0 = MARGEM + (i % colunas) * (LADO + MARGEM), y0 = MARGEM + cabeca + alturas.slice(0, Math.floor(i / colunas)).reduce((a, b) => a + b, 0);
    const ip = malha.placas.indexOf(p), o = origemPlaca(ip, n), topo = y0 + TITULO;
    ctx.fillStyle = '#0f1a2a';
    ctx.font = `650 26px ${LETRA}`;
    ctx.fillText(`Placa ${ip + 1}${p.nome ? ` · ${p.nome}` : ''} · ${p.objetos.length} ${p.objetos.length === 1 ? 'peça' : 'peças'}`, x0, y0 + 26, LADO);
    ctx.fillStyle = '#dfe6ee';
    ctx.fillRect(x0, topo, LADO, LADO);
    const objetos = p.objetos.map((io) => malha.objetos[io]);
    pintarDeCima(ctx, malha, { escala, x: x0 - o[0] * escala, y: topo + LADO + o[1] * escala, objetos });
    ctx.textAlign = 'center';
    p.objetos.forEach((io) => {
      const c = caixaDeCima(malha, [malha.objetos[io]]), nome = nomeDe(io), larga = Math.max(70, (c.x1 - c.x0) * escala);
      let corpo = 22;
      do { ctx.font = `700 ${corpo}px ${LETRA}`; } while (ctx.measureText(nome).width > larga - 8 && --corpo > 13);
      const w = Math.min(ctx.measureText(nome).width, larga) + 12, h = corpo + 8;
      const x = x0 + ((c.x0 + c.x1) / 2 - o[0]) * escala, y = Math.min(topo + LADO - h / 2, topo + LADO - (c.y0 - o[1]) * escala + 1);
      ctx.fillStyle = 'rgba(255,255,255,.93)';
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = '#1f4fd1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - w / 2, y - h / 2, w, h);
      ctx.fillStyle = '#0f1a2a';
      ctx.fillText(nome, x, y + 1, larga);
    });
    ctx.textAlign = 'left';
    ctx.font = `500 22px ${LETRA}`;
    ctx.fillStyle = '#33415a';
    linhas.forEach((l, k) => ctx.fillText(l, x0, topo + LADO + 18 + LINHA * (k + 0.5), LADO));
  });
  return tela;
}

export const pngDoCanvas = (tela) => new Promise((ok, falha) => { tela.toBlob((b) => (b ? ok(b) : falha(new Error('faltou memória para fazer a imagem.'))), 'image/png'); });
