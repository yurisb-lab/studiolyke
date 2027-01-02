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

/** Uma parte do app (um arquivo de código) não chegou, nem tentando de novo. */
export class ErroNaoVeio extends Error {
  constructor() { super('a internet falhou ao buscar uma parte do app. Confira a conexão e tente de novo'); }
}

// Como cada navegador diz que um arquivo não chegou (Chrome, Firefox e Safari)
const NAO_CHEGOU = /dynamically imported module|importing a module script failed|failed to fetch|load failed|networkerror/i;
const ESPERAS = [400, 1500]; // ms antes da 2ª e da 3ª tentativa

/**
 * Busca uma parte do app, com mais duas tentativas se a internet piscar:
 *   await trazer(() => import('./parte.js'))
 * Não veio: ErroNaoVeio. Qualquer outro erro sobe na hora, como está.
 */
export async function trazer(fazer, esperas = ESPERAS) {
  for (let vez = 0; ; vez++) {
    try {
      return await fazer();
    } catch (erro) {
      if (!(erro instanceof ErroNaoVeio) && !NAO_CHEGOU.test(String(erro && erro.message))) throw erro;
      console.warn(`Uma parte do app não chegou (tentativa ${vez + 1}):`, erro);
      if (vez >= esperas.length) throw new ErroNaoVeio();
      await new Promise((ok) => setTimeout(ok, esperas[vez]));
    }
  }
}
