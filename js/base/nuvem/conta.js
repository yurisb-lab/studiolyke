// Nuvem: entrar com a conta do Google (Firebase Authentication). Só o login vem da biblioteca,
// carregada na hora; o banco é chamado direto, em firestore.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { CDN, FIREBASE } from '../../config.js';

const MENSAGENS = {
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Permita janelas neste site e toque de novo.',
  'auth/unauthorized-domain': 'Falta autorizar este endereço no Firebase (Authentication, Configurações, Domínios autorizados).',
  'auth/operation-not-allowed': 'Falta ativar o login com o Google no Firebase (Authentication).',
  'auth/network-request-failed': 'Sem internet para entrar. Tente de novo daqui a pouco.',
};
const DESISTIU = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

/** Carrega o login. aoMudar(email | null) é chamado já com quem estava, e a cada entrada ou saída. */
export async function abrirConta(aoMudar) {
  const [{ initializeApp }, a] = await Promise.all([import(CDN.firebaseApp), import(CDN.firebaseAuth)]);
  const auth = a.getAuth(initializeApp(FIREBASE));
  auth.languageCode = 'pt-BR';
  a.onAuthStateChanged(auth, (u) => aoMudar(u ? u.email : null));
  return {
    /** Abre a janela do Google. Devolve false se a pessoa fechou sem entrar. */
    async entrar() {
      const google = new a.GoogleAuthProvider();
      google.setCustomParameters({ prompt: 'select_account' });
      try {
        await a.signInWithPopup(auth, google);
        return true;
      } catch (e) {
        if (DESISTIU.includes(e.code)) return false;
        throw new Error(MENSAGENS[e.code] || `Não consegui entrar com o Google (${e.code || e.message}).`);
      }
    },
    sair: () => a.signOut(auth),
    /** O crachá de quem entrou, para o banco conferir. novo: pede outro (o de antes venceu). */
    async cracha(novo = false) {
      if (!auth.currentUser) throw new Error('Entre com o Google primeiro.');
      return auth.currentUser.getIdToken(novo);
    },
  };
}
