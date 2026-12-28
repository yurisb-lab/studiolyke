// Nuvem (4.10), a parte da tela: entrar com o Google, sincronizar sozinho e baixar um modelo.
// Sem entrar, a Personalização funciona como antes, só neste aparelho.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { avisar } from '../base/ui/paineis.js';
import { el } from '../base/ui/campos.js';
import { FIREBASE } from '../config.js';
import { abrirConta } from '../base/nuvem/conta.js';
import { criarBanco } from '../base/nuvem/firestore.js';
import { sincronizar, baixarModelo, esperando, ESPERA_DO_DESFAZER } from './sincronizar.js';

const DE_NOVO_MS = 60000; // voltou para o app: só procura novidade se faz mais de um minuto

export function criarNuvem({ aoMudar }) {
  const estado = { email: null, pronta: false, sincronizando: false, erro: null, ultima: 0 };
  let conta = null, abrindo = null, banco = null, rodando = null, deNovo = false, relogio = 0;

  const frase = el('p', { class: 'dica', role: 'status', 'data-nuvem': true });
  const botao = (acao, texto, classe) => { const b = el('button', { type: 'button', class: classe }, el('span', {}, texto)); b.addEventListener('click', () => acao().catch(mostrarErro)); return b; };
  const bEntrar = botao(entrar, 'Entrar com o Google', 'botao'), bAgora = botao(agora, 'Sincronizar agora', 'botao'), bSair = botao(sair, 'Sair', 'botao discreto');
  const secao = el('section', { 'data-passo': 'lista', class: 'nuvem' }, el('h2', {}, 'Em todos os aparelhos'), frase, bEntrar, el('div', { class: 'dois-botoes' }, bAgora, bSair));

  function mostrar(texto = null) {
    const dentro = !!estado.email;
    bEntrar.hidden = dentro;
    bAgora.parentElement.hidden = !dentro;
    bAgora.disabled = estado.sincronizando;
    frase.classList.toggle('erro', !!estado.erro);
    frase.textContent = texto || estado.erro || (!dentro ? 'Entre com a sua conta e os modelos aparecem no computador e no celular. Sem entrar, eles ficam só neste aparelho.'
      : estado.sincronizando ? 'Procurando novidades…' : `Tudo igual nos aparelhos. Conta: ${estado.email}.`);
  }

  function mostrarErro(e) {
    console.warn('Nuvem:', e);
    estado.erro = e.motivo === 'acesso' ? `A conta ${estado.email} não tem acesso aos modelos. Entre com outra, ou confira os e-mails na regra do Firebase.`
      : e.motivo === 'internet' ? 'Sem internet agora. O que mudou aqui sobe sozinho quando ela voltar.' : e.message;
    mostrar();
  }

  function abrir() {
    abrindo ||= abrirConta((email) => {
      estado.email = email;
      estado.erro = null;
      estado.pronta = true;
      mostrar();
      if (email) mudou(0);
    }).then((c) => { conta = c; banco = criarBanco({ projeto: FIREBASE.projectId, cracha: c.cracha }); }, (e) => {
      abrindo = null; // tenta de novo no próximo toque
      throw new Error(`Não consegui abrir o login do Google. Confira a internet. (${e.message})`);
    });
    return abrindo;
  }

  async function entrar() {
    estado.erro = null;
    mostrar();
    await abrir();
    await conta.entrar();
  }

  async function sair() {
    const faltam = await esperando();
    await conta.sair();
    avisar(faltam ? `Saiu. ${faltam} ${faltam === 1 ? 'mudança ainda não subiu' : 'mudanças ainda não subiram'}: ${faltam === 1 ? 'vai' : 'vão'} quando entrar de novo.` : 'Saiu. Os modelos que já estão neste aparelho continuam aqui.', 'ok', 6000);
  }

  function agora() { estado.erro = null; return rodar(); }

  /** Uma sincronização por vez; mudou no meio, faz outra no fim. */
  function rodar() {
    clearTimeout(relogio);
    if (!estado.email || !banco) return Promise.resolve();
    if (rodando) { deNovo = true; return rodando; }
    rodando = (async () => {
      estado.sincronizando = true;
      mostrar();
      do {
        deNovo = false;
        await sincronizar(banco, {
          aoReceber: (n) => (n ? aoMudar() : null),
          aoProgresso: ({ nome, n, total, fracao }) => mostrar(`Enviando "${nome}"${total > 1 ? ` (${n} de ${total})` : ''}… ${Math.round(fracao * 100)}%`),
        });
      } while (deNovo && estado.email);
      estado.erro = null;
      estado.ultima = Date.now();
      if (await esperando()) relogio = setTimeout(semParar, ESPERA_DO_DESFAZER + 1000); // apagado há pouco: espera o "Desfazer"
    })().finally(() => { rodando = null; estado.sincronizando = false; mostrar(); });
    return rodando;
  }
  const semParar = () => rodar().catch((e) => { mostrarErro(e); if (e.motivo === 'internet') relogio = setTimeout(semParar, DE_NOVO_MS); });

  /** Alguma coisa mudou aqui: sincroniza daqui a pouco. */
  function mudou(espera = 1500) {
    if (!estado.email) return;
    clearTimeout(relogio);
    relogio = setTimeout(semParar, espera);
  }

  async function baixar(id, aoProgresso) {
    if (navigator.onLine === false) throw new Error('Este modelo ainda não foi baixado neste aparelho. Ligue a internet e abra de novo.');
    await abrir();
    if (!estado.email) throw new Error('Este modelo está na nuvem. Entre com o Google para baixar.');
    try {
      await baixarModelo(banco, id, aoProgresso);
    } catch (e) {
      if (e.motivo === 'internet') throw new Error('A internet caiu enquanto o modelo baixava. Abra de novo.');
      throw e;
    }
  }

  function iniciar() {
    mostrar();
    // o login carrega com a tela já pronta; sem internet, tenta quando ela voltar
    const ligar = () => abrir().catch((e) => console.warn(e.message));
    if (window.requestIdleCallback) requestIdleCallback(ligar, { timeout: 3000 }); else setTimeout(ligar, 500);
    window.addEventListener('online', () => ligar().then(() => mudou(0)));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - estado.ultima > DE_NOVO_MS) mudou(0); });
  }

  return { estado, secao, iniciar, mudou, baixar };
}
