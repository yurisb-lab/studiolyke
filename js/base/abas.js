// Abas abertas: cada aba da Oficina tem um número próprio (id) e segura uma trava do
// navegador (Web Locks) enquanto está aberta. A trava some sozinha quando a aba fecha,
// recarrega ou trava, então as outras abas sabem quem ainda está viva. Serve para:
//   - cada aba ter o próprio rascunho e os próprios pontos de restauração;
//   - a limpeza de uma aba nunca apagar o que outra ainda usa.
// Sem Web Locks (navegador antigo, testes no Node) não dá para saber quem está aberta:
// abasVivas() devolve null e quem limpa só mexe no que é velho.

import { lerDaAba, gravarNaAba } from './armazenamento.js';

const PREFIXO = 'fatiador-aba:';
const TRAVA_ARQUIVOS = 'fatiador-arquivos';
const LEMBRADO = 'fatiador-aba'; // o id desta aba antes de recarregar

const travas = () => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);
const sorteio = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const id = sorteio();
let soltar = null;

/** O id desta aba (novo a cada vez que a página carrega). */
export const idDaAba = () => id;

/** O id que esta mesma aba tinha antes de recarregar (ou de ir à tela inicial), ou null. */
let anterior;
export function idAnterior() {
  if (anterior === undefined) anterior = lerDaAba(LEMBRADO);
  return anterior === id ? null : anterior;
}

/** Marca esta aba como aberta (a trava fica até a página sair). */
export async function entrarNaAba() {
  idAnterior();
  gravarNaAba(LEMBRADO, id);
  await segurar();
  // Solta ao sair, sem esperar o navegador fechar a página (que pode ficar guardada para o
  // botão Voltar), e segura de novo se ela voltar.
  addEventListener('pagehide', () => { if (soltar) soltar(); soltar = null; });
  addEventListener('pageshow', (e) => { if (e.persisted) segurar(); });
}

function segurar() {
  const l = travas();
  if (!l || soltar) return Promise.resolve();
  return new Promise((pronto) => {
    l.request(PREFIXO + id, () => new Promise((fim) => { soltar = fim; pronto(); }))
      .catch((e) => { console.warn('Sem a trava da aba:', e); pronto(); });
  });
}

/** Ids das abas abertas agora (com esta), ou null se o navegador não sabe dizer. */
export async function abasVivas() {
  const l = travas();
  if (!l) return null;
  try {
    const { held = [] } = await l.query();
    return new Set([id, ...held.map((x) => x.name).filter((n) => n.startsWith(PREFIXO)).map((n) => n.slice(PREFIXO.length))]);
  } catch {
    return null;
  }
}

/** Espera uma aba sair (a página que acabou de recarregar ainda pode estar fechando). */
export async function esperarSair(aba, ms = 1000) {
  const l = travas();
  if (!l || !aba) return;
  try {
    await l.request(PREFIXO + aba, { signal: AbortSignal.timeout(ms) }, () => {});
  } catch { /* continua aberta: é uma aba duplicada */ }
}

/**
 * Guardar um arquivo e só depois anotar quem usa: enquanto "fazer" roda, nenhuma aba
 * limpa os arquivos sem dono.
 */
export function usandoArquivos(fazer) {
  const l = travas();
  return l ? l.request(TRAVA_ARQUIVOS, { mode: 'shared' }, fazer) : fazer();
}

/** Roda "fazer" se nenhuma aba está guardando arquivos agora; senão devolve "ocupado". */
export function semNinguemUsando(fazer, ocupado = 0) {
  const l = travas();
  return l ? l.request(TRAVA_ARQUIVOS, { ifAvailable: true }, (trava) => (trava ? fazer() : ocupado)) : fazer();
}
