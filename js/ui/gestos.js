// Gestos na área 3D (Pointer Events: mouse, dedo e caneta).
// Girar, zoom e arrastar ficam com os controles do three.js:
//   um dedo gira (em volta do ponto tocado, ver visualizador.js), pinça dá zoom, dois dedos arrastam.
// Aqui ficam os gestos do app:
//   toque rápido -> aoToque  (a varinha mágica)
//   toque duplo  -> aoToqueDuplo (centraliza a vista ali)
//   segurar      -> aoSegurar (abre o menu)
// Com o toque duplo ligado (esperarDuplo() = true), o toque rápido espera um
// instante para saber se vem o segundo toque.

const TEMPO_TOQUE = 300; // ms
const TEMPO_SEGURAR = 550; // ms
const FOLGA_MOVIMENTO = 10; // px
export const TEMPO_DUPLO = 280; // ms entre os dois toques
const FOLGA_DUPLO = 30; // px entre os dois toques

export function ligarGestos(elemento, { aoToque, aoSegurar, aoToqueDuplo, esperarDuplo = () => true } = {}) {
  const ativos = new Map();
  let inicio = null;
  let timer = 0;
  let esperando = null; // primeiro toque, esperando o segundo

  const tocou = (t) => {
    if (!aoToqueDuplo || !esperarDuplo()) {
      if (aoToque) aoToque(t);
      return;
    }
    if (esperando && Math.hypot(t.x - esperando.t.x, t.y - esperando.t.y) <= FOLGA_DUPLO) {
      clearTimeout(esperando.timer);
      esperando = null;
      aoToqueDuplo(t);
      return;
    }
    if (esperando) {
      // longe do primeiro: o primeiro vale sozinho
      clearTimeout(esperando.timer);
      const antes = esperando.t;
      esperando = null;
      if (aoToque) aoToque(antes);
    }
    const timerDuplo = setTimeout(() => {
      esperando = null;
      if (aoToque) aoToque(t);
    }, TEMPO_DUPLO);
    esperando = { t, timer: timerDuplo };
  };

  const cancelarSegurar = () => {
    clearTimeout(timer);
    timer = 0;
  };

  elemento.addEventListener('pointerdown', (e) => {
    ativos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ativos.size > 1 || e.button !== 0) {
      inicio = null;
      cancelarSegurar();
      return;
    }
    inicio = { x: e.clientX, y: e.clientY, t: performance.now(), tipo: e.pointerType, segurou: false };
    cancelarSegurar();
    timer = setTimeout(() => {
      if (!inicio) return;
      inicio.segurou = true;
      if (aoSegurar) aoSegurar({ x: inicio.x, y: inicio.y, tipo: inicio.tipo });
    }, TEMPO_SEGURAR);
  });

  elemento.addEventListener('pointermove', (e) => {
    if (!ativos.has(e.pointerId)) return;
    if (inicio && Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > FOLGA_MOVIMENTO) {
      inicio = null;
      cancelarSegurar();
    }
  });

  const soltar = (e) => {
    const eraUnico = ativos.size === 1;
    ativos.delete(e.pointerId);
    cancelarSegurar();
    if (e.type === 'pointerup' && eraUnico && inicio && !inicio.segurou) {
      if (performance.now() - inicio.t <= TEMPO_TOQUE) {
        tocou({ x: e.clientX, y: e.clientY, tipo: e.pointerType, shift: e.shiftKey, alt: e.altKey });
      }
    }
    if (ativos.size === 0) inicio = null;
  };
  elemento.addEventListener('pointerup', soltar);
  elemento.addEventListener('pointercancel', soltar);

  // O menu do navegador (botão direito / segurar) não aparece em cima da peça.
  elemento.addEventListener('contextmenu', (e) => e.preventDefault());
}
