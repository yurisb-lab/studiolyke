// Mesa vazia (aba Criar, C1a): o "arquivo" de um projeto que começa do zero. É um arquivo de
// verdade, pequeno, para o histórico, o salvar, o continuar e o .lyke funcionarem como nos
// projetos que vieram de um modelo.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

export const EXTENSAO_VAZIA = 'mesa';

/** O arquivo para abrir. */
export function arquivoDaMesaVazia(nome = 'Nova peça') {
  return new File([JSON.stringify({ formato: 'fatiador-lyke-mesa', versao: 1 })], `${nome}.${EXTENSAO_VAZIA}`, { type: 'application/json' });
}

export const ehMesaVazia = (nome) => new RegExp(`\\.${EXTENSAO_VAZIA}$`, 'i').test(String(nome || ''));

/** A malha sem nenhuma peça, com uma placa. */
export function mesaVazia() {
  return {
    posicoes: new Float64Array(0), indices: new Uint32Array(0), objetos: [], avisos: [], filamentos: [],
    placas: [{ id: 1, nome: '', bloqueada: false, objetos: [], config: [] }],
  };
}
