// App instalável e versão nova. O service worker (sw.js) abre o app sempre pela cópia
// guardada, inteira e da mesma versão. Quando sai uma versão nova, ele baixa tudo por trás
// e espera; aqui a página pergunta se é para trocar agora. Sem resposta, a troca acontece
// sozinha quando o app é fechado.

import { VERSAO, VERSAO_BALCAO, VERSAO_MAPAS, VERSAO_ECONOMIZAR, VERSAO_PERSONALIZACAO } from '../../config.js';
import { avisar } from './paineis.js';

const DESTA_PAGINA = `${VERSAO}-balcao-${VERSAO_BALCAO}-mapas-${VERSAO_MAPAS}-economizar-${VERSAO_ECONOMIZAR}-personalizacao-${VERSAO_PERSONALIZACAO}`;
const UMA_HORA = 3600000;

/** Manda uma mensagem ao service worker e espera a resposta (null se ele não responder). */
function falar(sw, mensagem) {
  return new Promise((ok) => {
    const canal = new MessageChannel();
    const relogio = setTimeout(() => ok(null), 4000);
    canal.port1.onmessage = (e) => { clearTimeout(relogio); ok(e.data); };
    sw.postMessage(mensagem, [canal.port2]);
  });
}

/**
 * Liga o service worker.
 *   direto  true na tela inicial (não há trabalho aberto): troca sem perguntar
 *   antes   o que gravar antes de recarregar (o rascunho da Oficina)
 */
export async function ligarAtualizacao({ direto = false, antes = async () => {} } = {}) {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const reg = await navigator.serviceWorker.register('./sw.js');
  const vistos = new Set();

  async function trocar(novo, recarregar = true) {
    if (recarregar) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    const r = await falar(novo, { tipo: 'assumir', mesmoAssim: !recarregar });
    return r && r.assumiu;
  }

  async function chegou(novo) {
    if (vistos.has(novo) || !navigator.serviceWorker.controller) return; // a primeira instalação assume sozinha
    vistos.add(novo);
    const r = await falar(novo, { tipo: 'versao' });
    if (!r) return;
    if (r.versao === DESTA_PAGINA) { await trocar(novo, false); return; } // a página já veio da versão nova
    if (direto) { await trocar(novo); return; }
    avisar('Chegou uma versão nova do app. Seu trabalho fica guardado.', 'info', 0, {
      rotulo: 'Atualizar',
      fazer: async () => {
        await antes();
        if (!(await trocar(novo))) avisar('O app está aberto em outra aba. Feche a outra aba: a versão nova entra na próxima vez que você abrir.', 'aviso', 9000);
      },
    });
  }

  const esperar = (novo) => {
    if (!novo) return;
    if (novo.state === 'installed') chegou(novo);
    else novo.addEventListener('statechange', () => { if (novo.state === 'installed') chegou(novo); });
  };
  esperar(reg.waiting);
  esperar(reg.installing);
  reg.addEventListener('updatefound', () => esperar(reg.installing));
  // app que fica aberto por dias (no celular): procura versão nova ao voltar para ele
  let procurou = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - procurou < UMA_HORA) return;
    procurou = Date.now();
    reg.update().catch(() => {});
  });
}
