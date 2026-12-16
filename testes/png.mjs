// PNG para os testes no Node (o app usa o decodificador do navegador).
// Grava e lê PNG de 8 bits RGB/RGBA, sem entrelaçar. Só para testes.

import { deflateSync, inflateSync } from 'node:zlib';
import { crc32 } from '../js/base/io/zip-gravar.js';

function pedaco(tipo, dados) {
  const t = new TextEncoder().encode(tipo);
  const b = new Uint8Array(12 + dados.length);
  const dv = new DataView(b.buffer);
  dv.setUint32(0, dados.length);
  b.set(t, 4);
  b.set(dados, 8);
  const c = new Uint8Array(4 + dados.length);
  c.set(t); c.set(dados, 4);
  dv.setUint32(8 + dados.length, crc32(c));
  return b;
}

/** RGBA (Uint8Array, largura × altura × 4) -> bytes do PNG. */
export function gravarPng(largura, altura, rgba) {
  const linhas = new Uint8Array(altura * (largura * 4 + 1));
  for (let y = 0; y < altura; y++) {
    linhas[y * (largura * 4 + 1)] = 0;
    linhas.set(rgba.subarray(y * largura * 4, (y + 1) * largura * 4), y * (largura * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, largura); dv.setUint32(4, altura);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const partes = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pedaco('IHDR', ihdr), pedaco('IDAT', new Uint8Array(deflateSync(linhas))), pedaco('IEND', new Uint8Array(0))];
  const total = partes.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

/** bytes do PNG -> { largura, altura, dados (RGBA) }, no formato do decodificador do app. */
export async function lerPng(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 8, w = 0, h = 0, tipo = 6;
  const idat = [];
  while (o < bytes.length) {
    const n = dv.getUint32(o);
    const t = String.fromCharCode(...bytes.subarray(o + 4, o + 8));
    const d = bytes.subarray(o + 8, o + 8 + n);
    if (t === 'IHDR') { w = dv.getUint32(o + 8); h = dv.getUint32(o + 12); tipo = bytes[o + 17]; if (bytes[o + 16] !== 8) throw new Error('PNG de teste: só 8 bits'); }
    if (t === 'IDAT') idat.push(d);
    o += 12 + n;
  }
  const comp = tipo === 6 ? 4 : tipo === 2 ? 3 : 0;
  if (!comp) throw new Error('PNG de teste: só RGB/RGBA');
  const cru = new Uint8Array(inflateSync(Buffer.concat(idat.map((x) => Buffer.from(x)))));
  const linha = w * comp;
  const px = new Uint8Array(h * linha);
  for (let y = 0; y < h; y++) {
    const f = cru[y * (linha + 1)];
    for (let x = 0; x < linha; x++) {
      const v = cru[y * (linha + 1) + 1 + x];
      const a = x >= comp ? px[y * linha + x - comp] : 0;
      const b = y > 0 ? px[(y - 1) * linha + x] : 0;
      const c = x >= comp && y > 0 ? px[(y - 1) * linha + x - comp] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * linha + x] = (v + p) & 255;
    }
  }
  const dados = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    dados[i * 4] = px[i * comp]; dados[i * 4 + 1] = px[i * comp + 1]; dados[i * 4 + 2] = px[i * comp + 2];
    dados[i * 4 + 3] = comp === 4 ? px[i * comp + 3] : 255;
  }
  return { largura: w, altura: h, dados };
}
