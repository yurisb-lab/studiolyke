// Nuvem: o banco (Firestore) chamado direto pela internet, sem biblioteca: ler, gravar, apagar
// e perguntar o que mudou. Quem pode ou não pode é decidido lá, pela regra de acesso.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

/** motivo: 'internet' | 'acesso' | 'limite' | 'outro' */
export class ErroDaNuvem extends Error {
  constructor(motivo, mensagem) { super(mensagem); this.name = 'ErroDaNuvem'; this.motivo = motivo; }
}

const POR_PAGINA = 100;
const TENTATIVAS = 3;
const ESPERA_MS = 90000; // internet que não responde: desiste e tenta de novo

function paraBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function deBase64(texto) {
  const s = atob(texto), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

function paraValor(v) {
  if (v instanceof Uint8Array) return { bytesValue: paraBase64(v) };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
}
function deValor(v) {
  if ('bytesValue' in v) return deBase64(v.bytesValue);
  if ('integerValue' in v) return Number(v.integerValue);
  return Object.values(v)[0]; // texto, sim/não, número com vírgula e hora (como texto)
}
const deCampos = (campos = {}) => Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, deValor(v)]));

/** cracha(novo): o de quem entrou (conta.js). buscar e esperar: só os testes trocam. */
export function criarBanco({ projeto, cracha, buscar = (...a) => fetch(...a), esperar = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  const nome = `projects/${projeto}/databases/(default)/documents`, raiz = `https://firestore.googleapis.com/v1/${nome}`;

  async function chamar(caminho, corpo = null) {
    let novo = false;
    for (let vez = 1; ; vez++) {
      let r;
      try {
        r = await buscar(raiz + caminho, {
          method: corpo ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(ESPERA_MS), body: corpo ? JSON.stringify(corpo) : undefined,
          headers: { Authorization: `Bearer ${await cracha(novo)}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        });
        if (r.ok) return await r.json(); // (a resposta também pode cair no meio)
      } catch (e) {
        if (vez < TENTATIVAS) { await esperar(700 * vez); continue; }
        throw new ErroDaNuvem('internet', `Sem conexão com a nuvem (${e.message}).`);
      }
      if (r.status === 404 && !corpo) return null;
      if (r.status === 401 && !novo) { novo = true; continue; }
      if (r.status >= 500 && vez < TENTATIVAS) { await esperar(700 * vez); continue; }
      if (r.status === 401 || r.status === 403) throw new ErroDaNuvem('acesso', 'Esta conta não tem acesso aos modelos.');
      if (r.status === 429) throw new ErroDaNuvem('limite', 'O limite grátis da nuvem acabou por hoje. Amanhã volta sozinho.');
      throw new ErroDaNuvem('outro', `A nuvem respondeu com erro (${r.status}).`);
    }
  }

  return {
    async ler(caminho) {
      const d = await chamar(`/${caminho.split('/').map(encodeURIComponent).join('/')}`);
      return d && deCampos(d.fields);
    },
    /** Grava o documento inteiro (ou só estes campos). carimbo: o campo que recebe a hora do servidor. */
    async gravar(caminho, dados, carimbo = null, soEstes = false) {
      const fields = Object.fromEntries(Object.entries(dados).map(([k, v]) => [k, paraValor(v)]));
      await chamar(':commit', { writes: [{ update: { name: `${nome}/${caminho}`, fields }, ...(soEstes ? { updateMask: { fieldPaths: Object.keys(dados) } } : {}), ...(carimbo ? { updateTransforms: [{ fieldPath: carimbo, setToServerValue: 'REQUEST_TIME' }] } : {}) }] });
    },
    async apagar(caminhos) {
      for (let i = 0; i < caminhos.length; i += 200) await chamar(':commit', { writes: caminhos.slice(i, i + 200).map((c) => ({ delete: `${nome}/${c}` })) });
    },
    /** Os documentos com o carimbo depois de "desde" (hora em texto; vazio: todos), do mais antigo ao mais novo. */
    async mudados(pai, colecao, carimbo, desde = '') {
      const lista = [];
      for (let depois = null; ;) {
        const r = await chamar(`/${pai}:runQuery`, { structuredQuery: {
          from: [{ collectionId: colecao }], limit: POR_PAGINA,
          orderBy: [{ field: { fieldPath: carimbo } }, { field: { fieldPath: '__name__' } }],
          ...(desde ? { where: { fieldFilter: { field: { fieldPath: carimbo }, op: 'GREATER_THAN', value: { timestampValue: desde } } } } : {}),
          ...(depois ? { startAt: { before: false, values: [depois.fields[carimbo], { referenceValue: depois.name }] } } : {}),
        } });
        const docs = r.map((x) => x.document).filter(Boolean);
        for (const d of docs) lista.push({ id: d.name.slice(d.name.lastIndexOf('/') + 1), ...deCampos(d.fields) });
        if (docs.length < POR_PAGINA) return lista;
        depois = docs[docs.length - 1];
      }
    },
  };
}
