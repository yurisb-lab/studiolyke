// Conversa com os Web Workers. Cada tarefa abre um worker e o encerra no fim,
// devolvendo a memória de trabalho. Os dados grandes vão e voltam transferidos.

import { ErroNaoVeio, trazer } from '../base/rede.js';

let proximoId = 1;

/**
 * Abre um worker e espera ele dizer que chegou inteiro (são dezenas de arquivos). Se a
 * internet piscar, tenta de novo; não veio, sobe ErroNaoVeio.
 */
export function ligarWorker() {
  return trazer(() => new Promise((resolver, rejeitar) => {
    const worker = new Worker(new URL('./workers/carregar.js', import.meta.url), { type: 'module' });
    worker.onmessage = () => resolver(worker);
    worker.onerror = (e) => {
      worker.terminate();
      // arquivo que não chegou vem sem mensagem; com mensagem, é defeito no código
      rejeitar(e.message ? new Error(e.message) : new ErroNaoVeio());
    };
  }));
}

/**
 * A malha (dados.malha) só é emprestada depois que o worker está pronto: se ele não vier,
 * volta { malha, erro }, com a malha inteira, como numa operação que não deu certo.
 * @param {string} tipo  'abrir' | 'tela' | 'exportar'
 * @param {object} dados
 * @param {Transferable[]} transferir
 * @param {(fase:string, fracao:number)=>void} [aoProgresso]
 * @param {{ cancelar?: () => void }} [controle] recebe aqui o "cancelar" (só as tarefas que param no meio ouvem)
 * @param {Worker} [ligado] um worker já pronto (de ligarWorker)
 */
export async function executar(tipo, dados, transferir = [], aoProgresso, controle = null, ligado = null) {
  const id = proximoId++;
  let worker = null, cancelou = false;
  const cancelar = () => { cancelou = true; if (worker) worker.postMessage({ id, tipo: 'cancelar' }); };
  if (controle) controle.cancelar = cancelar;
  let pronto;
  try {
    pronto = ligado || await ligarWorker();
  } catch (erro) {
    if (dados.malha) return { malha: dados.malha, erro: erro.message };
    throw erro;
  }
  return new Promise((resolver, rejeitar) => {
    worker = pronto;
    const terminar = () => worker.terminate();
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.id !== id) return;
      if (m.tipo === 'progresso') {
        if (aoProgresso) aoProgresso(m.fase, m.fracao);
      } else if (m.tipo === 'pronto') {
        terminar();
        resolver(m);
      } else if (m.tipo === 'erro') {
        terminar();
        rejeitar(new Error(m.mensagem));
      }
    };
    worker.onerror = (e) => {
      terminar();
      rejeitar(new Error(e.message || 'o processamento parou no meio (pode ter faltado memória)'));
    };
    worker.postMessage({ id, tipo, dados }, transferir);
    if (cancelou) cancelar();
  });
}
