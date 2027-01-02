// App instalável e versão nova. O service worker (sw.js) abre o app sempre pela cópia
// guardada, inteira e da mesma versão. Quando sai uma versão nova, ele baixa tudo por trás
// e espera; aqui a página pergunta se é para trocar agora. Sem resposta, a troca acontece
// sozinha quando o app é fechado.
// Se a internet falhar no meio da instalação, a página tenta de novo enquanto está aberta. E
// toda vez que abre, pede ao service worker para completar a cópia guardada, se faltar algo.

import { VERSAO, VERSAO_BALCAO, VERSAO_MAPAS, VERSAO_ECONOMIZAR, VERSAO_PERSONALIZACAO } from '../../config.js';
import { avisar } from './paineis.js';

const DESTA_PAGINA = `${VERSAO}-balcao-${VERSAO_BALCAO}-mapas-${VERSAO_MAPAS}-economizar-${VERSAO_ECONOMIZAR}-personalizacao-${VERSAO_PERSONALIZACAO}`;
const UMA_HORA = 3600000;
const TENTAR_DE_NOVO = [15000, 60000, 300000]; // ms: a instalação que não chegou ao fim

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
  const vistos = new Set();
  let reg = null, tentativas = 0, relogio = 0;

  const completarCopia = () => { if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ tipo: 'completar' }); };

  /** A instalação caiu no meio: outra daqui a pouco, ou assim que a internet voltar. */
  function marcarOutra() {
    clearTimeout(relogio);
    relogio = setTimeout(instalar, TENTAR_DE_NOVO[Math.min(tentativas++, TENTAR_DE_NOVO.length - 1)]);
  }

  async function instalar() {
    clearTimeout(relogio);
    relogio = 0;
    try {
      const nova = await navigator.serviceWorker.register('./sw.js');
      if (nova !== reg) {
        reg = nova;
        reg.addEventListener('updatefound', () => esperar(nova.installing));
      } else if (reg.active) await reg.update();
      esperar(reg.waiting);
      esperar(reg.installing);
    } catch (e) {
      console.warn('Service worker não registrado:', e);
      marcarOutra();
    }
  }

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

  const olhados = new WeakSet();
  function esperar(novo) {
    if (!novo || olhados.has(novo)) return;
    olhados.add(novo);
    if (novo.state === 'installed') { chegou(novo); return; }
    let instalou = false;
    novo.addEventListener('statechange', () => {
      if (novo.state === 'installed') { instalou = true; tentativas = 0; chegou(novo); }
      else if (novo.state === 'redundant' && !instalou) marcarOutra();
    });
  }
  await instalar();
  completarCopia();
  window.addEventListener('online', () => { if (relogio) instalar(); completarCopia(); });
  // app que fica aberto por dias (no celular): procura versão nova ao voltar para ele
  let procurou = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - procurou < UMA_HORA) return;
    procurou = Date.now();
    instalar();
    completarCopia();
  });
}
