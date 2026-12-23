// Pedidos à internet com limite de tempo: um Wi-Fi conectado que não responde não pode
// deixar o app esperando para sempre.

/** O serviço não respondeu dentro do limite. */
export class ErroDemora extends Error {}

/**
 * Roda fazer(sinal) com no máximo "ms" milissegundos (até ler a resposta inteira).
 * Passou do limite: ErroDemora. "sinal" (AbortSignal) é o Cancelar de quem chamou:
 * cancelou, o erro é o AbortError de sempre, na hora.
 */
export async function comLimite(ms, sinal, fazer) {
  const c = new AbortController();
  let parar, relogio;
  const fim = new Promise((_, rejeitar) => {
    parar = () => { rejeitar(new DOMException('Cancelado', 'AbortError')); c.abort(); };
    relogio = setTimeout(() => { rejeitar(new ErroDemora('demorou demais para responder')); c.abort(); }, ms);
  });
  fim.catch(() => {});
  if (sinal && sinal.aborted) parar();
  else if (sinal) sinal.addEventListener('abort', parar, { once: true });
  try {
    return await Promise.race([fim, sinal && sinal.aborted ? fim : fazer(c.signal)]);
  } finally {
    clearTimeout(relogio);
    if (sinal) sinal.removeEventListener('abort', parar);
  }
}
