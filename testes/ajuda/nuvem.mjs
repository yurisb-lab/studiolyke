// Um Firestore de mentira, só com o que o app usa (ler, commit, runQuery), para os testes não
// irem à internet. Confere o crachá, o limite de 1 MB por documento e dá a hora do servidor.
const RAIZ = 'https://firestore.googleapis.com/v1/', DOCS = /^projects\/[^/]+\/databases\/\(default\)\/documents\/?/;

export function nuvemFalsa({ crachas = ['yuri'] } = {}) {
  const docs = new Map(); // caminho → fields
  let hora = Date.parse('2026-12-28T12:00:00Z');
  const f = {
    docs, crachas, pedidos: [], cair: () => false, sozinha: null,
    itens: () => [...docs].filter(([k]) => k.includes('/itens/')), pedacos: () => [...docs.keys()].filter((k) => k.includes('/pedacos/')),
    passarTempo(ms) { hora += ms; },
    /** Devolve { status, corpo }. */
    responder(url, corpo, autorizacao) {
      const resto = decodeURIComponent(new URL(url).pathname).slice(4), acao = /:(commit|runQuery)$/.exec(resto)?.[1] || 'ler';
      f.pedidos.push(acao);
      if (!url.startsWith(RAIZ) || !DOCS.test(resto)) return { status: 400, corpo: {} };
      if (!f.crachas.includes(String(autorizacao).replace('Bearer ', ''))) return { status: autorizacao === 'Bearer vencido' ? 401 : 403, corpo: { error: { status: 'PERMISSION_DENIED' } } };
      const caminho = resto.replace(/:(commit|runQuery)$/, '').replace(DOCS, '');
      if (acao === 'ler') return docs.has(caminho) ? { status: 200, corpo: { name: resto, fields: docs.get(caminho) } } : { status: 404, corpo: {} };
      if (acao === 'commit') {
        for (const w of corpo.writes) {
          if (w.delete) { docs.delete(w.delete.replace(DOCS, '')); continue; }
          const fields = { ...(w.updateMask ? docs.get(w.update.name.replace(DOCS, '')) : {}), ...w.update.fields };
          if (Object.values(fields).some((v) => (v.bytesValue ? v.bytesValue.length * 0.75 : JSON.stringify(v).length) > 1048487)) return { status: 400, corpo: {} };
          for (const t of w.updateTransforms || []) fields[t.fieldPath] = { timestampValue: new Date(hora += 5).toISOString() };
          docs.set(w.update.name.replace(DOCS, ''), fields);
        }
        return { status: 200, corpo: {} };
      }
      const q = corpo.structuredQuery, campo = q.orderBy[0].field.fieldPath, pai = `${caminho}/${q.from[0].collectionId}/`, de = q.where?.fieldFilter.value.timestampValue || '';
      let l = [...docs].filter(([k, v]) => k.startsWith(pai) && v[campo] && v[campo].timestampValue > de).map(([k, fields]) => ({ name: resto.replace(/:runQuery$/, '').replace(caminho, k), fields }));
      l.sort((a, b) => (a.fields[campo].timestampValue + a.name < b.fields[campo].timestampValue + b.name ? -1 : 1));
      if (q.startAt) l = l.slice(l.findIndex((d) => d.name === q.startAt.values[1].referenceValue) + 1);
      return { status: 200, corpo: l.length ? l.slice(0, q.limit).map((document) => ({ document })) : [{ readTime: 'x' }] };
    },
    /** No lugar do fetch, nos testes de unidade. */
    async buscar(url, { body, headers }) {
      if (f.cair(url, body)) throw new TypeError('caiu');
      const r = f.responder(url, body ? JSON.parse(body) : null, headers.Authorization);
      return { ok: r.status === 200, status: r.status, json: async () => r.corpo };
    },
  };
  return f;
}

// O login do Google de mentira, no lugar da biblioteca (testes no navegador): a janela "devolve"
// o e-mail que o teste pôs em window.__contaDeTeste, ou "a pessoa fechou" se não houver.
export const LOGIN_FALSO = {
  app: 'export const initializeApp = (c) => { if (!c.apiKey || !c.projectId) throw new Error("config"); return c; };',
  auth: `
    const CHAVE = 'login-falso', ouvem = [];
    const auth = { get currentUser() { const email = localStorage.getItem(CHAVE); return email ? { email, getIdToken: async () => email } : null; } };
    const avisar = () => ouvem.forEach((f) => f(auth.currentUser));
    export const getAuth = () => auth;
    export const onAuthStateChanged = (a, f) => { ouvem.push(f); setTimeout(() => f(auth.currentUser)); };
    export class GoogleAuthProvider { setCustomParameters() {} }
    export async function signInWithPopup() {
      const c = window.__contaDeTeste;
      if (!c) throw Object.assign(new Error('fechou'), { code: 'auth/popup-closed-by-user' });
      if (c.startsWith('auth/')) throw Object.assign(new Error('x'), { code: c });
      localStorage.setItem(CHAVE, c); avisar();
    }
    export async function signOut() { localStorage.removeItem(CHAVE); avisar(); }`,
};

/** Liga uma página do Playwright a esta nuvem. */
export const rotaDaNuvem = (nuvem) => async (route) => {
  const q = route.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (nuvem.cair(q.url(), q.postData())) return route.abort();
  const r = nuvem.responder(q.url(), q.method() === 'POST' ? q.postDataJSON() : null, (await q.allHeaders()).authorization);
  return route.fulfill({ status: r.status, contentType: 'application/json', headers: cors, body: JSON.stringify(r.corpo) });
};
