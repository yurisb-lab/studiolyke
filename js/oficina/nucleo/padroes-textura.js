// Os desenhos da textura (fase 5): madeira, pedra, couro, tecido, grip, hexágono, escamas,
// monograma L.Y.K.E e foto. Cada um vira um ladrilho pequeno (256 pontos de lado) que se repete
// sem emenda. O mesmo ladrilho vai para a placa de vídeo (a prévia) e para o relevo do arquivo,
// então o que aparece na tela é o que sai.
//
// Medida do desenho: 1 = um motivo (um hexágono, uma escama, a palavra inteira).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const PONTOS = 256;
const S3 = Math.sqrt(3);

const prender = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const macio = (a, b, x) => { const t = prender((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const resto = (x, p) => ((x % p) + p) % p;

/** Número "sorteado" que é sempre o mesmo para o mesmo lugar. */
function sorte(i, j, s = 0) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruído macio que se repete a cada nx × ny. */
function ruido(x, y, nx, ny, s) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const q = (p, r) => sorte(resto(p, nx), resto(r, ny), s);
  return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
}

/** Células soltas (couro, pedra): { borda (quanto falta para a vizinha), qual (0 a 1) }. */
function celulas(x, y, nx, ny, solto, s) {
  const i = Math.floor(x), j = Math.floor(y);
  let d1 = 9, d2 = 9, qual = 0, px = 0, py = 0;
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
    const p = resto(i + a, nx), r = resto(j + b, ny);
    const cx = i + a + 0.5 + solto * (sorte(p, r, s) - 0.5), cy = j + b + 0.5 + solto * (sorte(p, r, s + 7) - 0.5), d = Math.hypot(x - cx, y - cy);
    if (d < d1) { d2 = d1; d1 = d; qual = sorte(p, r, s + 3); px = cx; py = cy; } else if (d < d2) d2 = d;
  }
  return { borda: d2 - d1, qual, dx: x - px, dy: y - py };
}

/** Distância até o risco (a, b) – (c, d). */
function ateRisco(x, y, a, b, c, d) {
  const ux = c - a, uy = d - b, t = prender(((x - a) * ux + (y - b) * uy) / (ux * ux + uy * uy || 1));
  return Math.hypot(x - a - t * ux, y - b - t * uy);
}

// L.Y.K.E em riscos: a letra tem 0,6 de largura e 1 de altura; o ponto fica entre elas
const LETRAS = [
  [[0, 0, 0, 1], [0, 0, 0.55, 0]],
  [[0, 1, 0.33, 0.48], [0.66, 1, 0.33, 0.48], [0.33, 0.48, 0.33, 0]],
  [[0, 0, 0, 1], [0.58, 1, 0, 0.42], [0.2, 0.6, 0.6, 0]],
  [[0, 0, 0, 1], [0, 1, 0.55, 1], [0, 0.52, 0.45, 0.52], [0, 0, 0.55, 0]],
];
const PASSO = 1.1, LARGURA = PASSO * 3 + 0.6; // em alturas de letra
const RISCO = 0.105; // meia grossura, em alturas de letra

/** A palavra centrada em (0, 0), com largura 1. Devolve a altura (0 a 1). */
function palavra(x, y) {
  const k = LARGURA + 2 * RISCO, X = x * k + LARGURA / 2, Y = y * k + 0.5;
  if (Math.abs(Y - 0.5) > 0.75 || X < -0.3 || X > LARGURA + 0.3) return 0;
  let d = 9;
  LETRAS.forEach((l, i) => {
    for (const [a, b, c, e] of l) d = Math.min(d, ateRisco(X - i * PASSO, Y, a, b, c, e));
    if (i < 3) d = Math.min(d, Math.hypot(X - i * PASSO - 0.84, Y - 0.01) - 0.02);
  });
  return 1 - macio(RISCO * 0.75, RISCO * 1.25, d);
}

/**
 * nome, dica; tamanho: mm de um motivo, para começar; limites; fundo: profundidade para começar
 * (mm); fino: a parte mais fina do desenho, em motivos (o bico faz 0,42 mm); lados: quantos
 * motivos tem o ladrilho; altura(x, y): 0 (fundo) a 1 (topo).
 */
export const PADROES = {
  madeira: {
    nome: 'Madeira', dica: 'Veios compridos, em pé, com nós', tamanho: 12, limites: [6, 60], fundo: 0.5, fino: 0.07, lados: [3, 6],
    altura(x, y) {
      // os veios entortam devagar e dão a volta nos nós
      const no = (cx, cy, r) => { const dx = resto(x - cx + 1.5, 3) - 1.5, dy = (resto(y - cy + 3, 6) - 3) * 0.42; return r * Math.exp(-(dx * dx + dy * dy) / (r * r)); };
      const t = ruido(x, y * 0.5, 3, 3, 1) * 0.9 + ruido(x * 2, y, 6, 6, 2) * 0.3 + no(0.9, 1.6, 0.42) * 1.9 + no(2.3, 4.7, 0.3) * 2.1;
      const f = resto((x + t) * 4, 1), veio = Math.min(f, 1 - f) * 2;
      return prender(0.12 + 0.88 * macio(0.12, 0.62, veio) - 0.16 * ruido(x * 12, y * 1.5, 36, 9, 4));
    },
  },
  pedra: {
    nome: 'Pedra', dica: 'Pedras encaixadas, com a junta funda', tamanho: 10, limites: [4, 60], fundo: 0.8, fino: 0.12, lados: [4, 4],
    altura(x, y) {
      const wx = x + 0.28 * (ruido(x * 2, y * 2, 8, 8, 5) - 0.5), wy = y + 0.28 * (ruido(x * 2, y * 2, 8, 8, 6) - 0.5), c = celulas(wx, wy, 4, 4, 0.8, 11);
      const aspero = ruido(x * 5, y * 5, 20, 20, 8) * 0.6 + ruido(x * 11, y * 11, 44, 44, 9) * 0.4;
      return macio(0.05, 0.24, c.borda) * prender(0.62 + 0.2 * c.qual + 0.24 * (aspero - 0.35));
    },
  },
  couro: {
    nome: 'Couro', dica: 'Gomos pequenos e irregulares', tamanho: 3, limites: [1.5, 15], fundo: 0.35, fino: 0.16, lados: [8, 8],
    altura(x, y) {
      const c = celulas(x, y, 8, 8, 0.95, 21), r = Math.hypot(c.dx, c.dy);
      return macio(0.02, 0.34, c.borda) * prender(0.72 + 0.28 * c.qual - 0.25 * r * r);
    },
  },
  tecido: {
    nome: 'Tecido', dica: 'Fios trançados por cima e por baixo', tamanho: 3, limites: [1.6, 15], fundo: 0.5, fino: 0.2, lados: [2, 2],
    altura(x, y) {
      const i = Math.floor(x), j = Math.floor(y), u = x - i - 0.5, v = y - j - 0.5, deitado = resto(i + j, 2) === 0;
      const a = deitado ? u : v, b = deitado ? v : u; // a: ao longo do fio de cima; b: atravessado
      const redondo = (z) => Math.sqrt(Math.max(0, 1 - (z / 0.46) ** 2)), sobe = (z) => 0.5 + 0.5 * Math.cos(z * Math.PI);
      // o outro fio passa por baixo deste, e aparece mergulhando nas beiradas
      return prender(Math.max(redondo(b) * sobe(a), redondo(a) * sobe(1 - Math.abs(b))));
    },
  },
  grip: {
    nome: 'Grip', dica: 'Pontas em losango, para não escorregar', tamanho: 2.5, limites: [1.2, 12], fundo: 0.6, fino: 0.25, lados: [1, 1],
    altura(x, y) {
      const t = (z) => 1 - Math.abs(2 * resto(z, 1) - 1);
      return prender(Math.min(t(x + y), t(x - y)) * 1.35);
    },
  },
  hexagono: {
    nome: 'Hexágono', dica: 'Colmeia com o topo liso', tamanho: 6, limites: [2.5, 40], fundo: 0.6, fino: 0.14, lados: [1, S3],
    altura(x, y) {
      let d = -9;
      for (const [cx, cy] of [[0, 0], [1, 0], [0.5, S3 / 2], [0, S3], [1, S3]]) { const a = Math.abs(x - cx), b = Math.abs(y - cy); d = Math.max(d, 0.5 - Math.max(a, a * 0.5 + b * (S3 / 2))); }
      return macio(0.045, 0.1, d);
    },
  },
  escamas: {
    nome: 'Escamas', dica: 'Uma por cima da outra, com a ponta para baixo', tamanho: 6, limites: [2.5, 40], fundo: 0.8, fino: 0.12, lados: [1, 1],
    altura(x, y) {
      // a escama de cima cobre a de baixo: vale a primeira, de cima para baixo, que tem o ponto
      for (let j = 4; j >= 0; j--) for (let i = -1; i <= 2; i++) {
        const dx = x - i - (resto(j, 2) ? 0.5 : 0), dy = (y - j * 0.5) / 2, r = Math.hypot(dx, dy);
        if (dy > 0 || r > 0.56) continue;
        return prender(0.3 + 0.7 * (r / 0.56)) * (1 - macio(0.5, 0.56, r) * 0.25);
      }
      return 0;
    },
  },
  lyke: {
    nome: 'L.Y.K.E', dica: 'O nome da marca, repetido', tamanho: 22, limites: [14, 120], fundo: 0.5, fino: 0.05, lados: [1.12, 0.84], um: [1.04, 0.32],
    altura(x, y) {
      let h = 0;
      for (const [cx, cy] of [[0.56, 0.21], [0, 0.63], [1.12, 0.63]]) h = Math.max(h, palavra(x - cx, y - cy));
      return h;
    },
    so: (x, y) => palavra(x - 0.52, y - 0.16),
  },
  foto: { nome: 'Foto', dica: 'Uma imagem sua: o claro fica alto e o escuro fica fundo', tamanho: 40, limites: [5, 250], fundo: 0.8, fino: 0.03, lados: [1, 1] },
};

/** Jeitos de juntar a textura de cima com a de baixo. */
export const MISTURAS = [
  ['somar', 'Somar', 'Metade de cada uma'],
  ['multiplicar', 'Multiplicar', 'O fundo de uma cava a outra'],
  ['maior', 'O mais alto', 'Aparece a que for mais alta em cada ponto'],
  ['menor', 'O mais fundo', 'Aparece a que for mais funda em cada ponto'],
];

export const JEITOS = ['somar', 'multiplicar', 'maior', 'menor'];
export function misturar(a, b, jeito, forca) {
  const m = jeito === 'multiplicar' ? a * b : jeito === 'maior' ? Math.max(a, b) : jeito === 'menor' ? Math.min(a, b) : (a + b) / 2;
  return a + (m - a) * forca;
}

const guardados = new Map();

/** O ladrilho: { w, h, dados (Uint8, linha 0 embaixo), lados: [x, y] em motivos }. so: um motivo só (adesivo). */
export function ladrilho(camada, so = false) {
  if (camada.padrao === 'foto') {
    const f = camada.foto;
    if (!f) return null;
    return { w: f.w, h: f.h, dados: bytesDaFoto(f), lados: [1, f.h / f.w] };
  }
  const p = PADROES[camada.padrao], um = so && !!p.so, chave = `${camada.padrao}${um ? ' só' : ''}`;
  if (guardados.has(chave)) return guardados.get(chave);
  const lados = um ? p.um : p.lados, maior = Math.max(...lados), w = Math.max(16, Math.round((PONTOS * lados[0]) / maior)), h = Math.max(16, Math.round((PONTOS * lados[1]) / maior));
  const dados = new Uint8Array(w * h), altura = um ? p.so : p.altura;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    // média de 4 pontos: a beirada sai sem serrilhado
    let s = 0;
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) s += altura.call(p, ((i + a) / w) * lados[0], ((j + b) / h) * lados[1]);
    dados[j * w + i] = Math.round(prender(s / 4) * 255);
  }
  const r = { w, h, dados, lados };
  guardados.set(chave, r);
  return r;
}

/** Altura (0 a 1) no ponto (x, y), em voltas do ladrilho (1 = o ladrilho inteiro). */
export function amostra(l, x, y) {
  const a = (x - Math.floor(x)) * l.w - 0.5, b = (y - Math.floor(y)) * l.h - 0.5, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
  const i0 = i < 0 ? l.w - 1 : i, i1 = i + 1 >= l.w ? 0 : i + 1, j0 = (j < 0 ? l.h - 1 : j) * l.w, j1 = (j + 1 >= l.h ? 0 : j + 1) * l.w, d = l.dados;
  return ((d[j0 + i0] * (1 - u) + d[j0 + i1] * u) * (1 - v) + (d[j1 + i0] * (1 - u) + d[j1 + i1] * u) * v) / 255;
}

// --- foto -----------------------------------------------------------------------------

const fotos = new WeakMap();
function bytesDaFoto(f) {
  let b = fotos.get(f);
  if (!b) { b = Uint8Array.from(atob(f.dados), (c) => c.charCodeAt(0)); fotos.set(f, b); }
  return b;
}

/**
 * Uma imagem (RGBA, linha 0 em cima) vira relevo: cinza, sem granulado, do mais escuro ao mais
 * claro. Transparente conta como fundo. Devolve { w, h, dados (base64) }, que cabe na receita.
 */
export function fotoEmRelevo(rgba, w, h, { inverter = false } = {}) {
  const cinza = new Float32Array(w * h);
  for (let i = 0; i < cinza.length; i++) {
    const a = rgba[i * 4 + 3] / 255, c = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
    cinza[i] = a * (inverter ? 255 - c : c);
  }
  const liso = new Float32Array(cinza.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let s = 0, k = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (i + a < 0 || i + a >= w || j + b < 0 || j + b >= h) continue; const p = (2 - Math.abs(a)) * (2 - Math.abs(b)); s += p * cinza[(j + b) * w + i + a]; k += p; }
    liso[j * w + i] = s / k;
  }
  const ordem = Float32Array.from(liso).sort(), lo = ordem[Math.floor(ordem.length * 0.02)], hi = ordem[Math.floor(ordem.length * 0.98)], faixa = hi - lo > 4 ? hi - lo : 255;
  let txt = '';
  for (let j = h - 1; j >= 0; j--) for (let i = 0; i < w; i++) txt += String.fromCharCode(Math.round(prender((liso[j * w + i] - lo) / faixa) * 255));
  return { w, h, dados: btoa(txt) };
}
