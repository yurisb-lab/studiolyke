// Um de cada vez: quem lê uma lista, muda e grava espera o outro acabar (inclusive em outra aba,
// onde o navegador deixa). Sem isso, duas gravações ao mesmo tempo perdem uma das mudanças.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

const filas = new Map();

/** Roda fazer() quando os anteriores da mesma fila acabarem. Não chame uma fila de dentro dela mesma. */
export function emFila(nome, fazer) {
  const travas = typeof navigator !== 'undefined' && navigator.locks;
  if (travas) return travas.request(`fatiador:${nome}`, fazer);
  const vez = (filas.get(nome) || Promise.resolve()).then(fazer);
  filas.set(nome, vez.catch(() => {}));
  return vez;
}
