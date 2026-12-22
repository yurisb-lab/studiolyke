// Mudar o tamanho de peças já encaixadas (etapa 2.10c): o encaixe é refeito no tamanho novo,
// a partir das peças como eram, e a folga, os pinos e a parede não esticam. Aqui só se decide
// o que fazer; quem refaz é a tela (js/oficina/secoes/encontros.js).

// passos que podem vir depois do encaixe sem mudar quais objetos são as peças
const DEPOIS = new Set(['selecao', 'transformar', 'renomear', 'filamento', 'placas']);
const mudaTamanho = (q) => q.tipo === 'transformar' && ['tamanho', 'caber'].includes(q.params.acao);

/**
 * passos: os do histórico até agora; objetos: os da malha; lista: as peças que mudam;
 * fatores: [fx, fy, fz]. Devolve null (não tem a ver com encaixe), { aviso } (escala como
 * sempre, mas avisa) ou { i, params, fator, total }: editar o passo i com esses params.
 */
export function tamanhoNoEncaixe(passos, objetos, lista, fatores) {
  let primeiro = -1;
  const usados = new Set();
  for (let i = passos.length - 1; i >= 0; i--) {
    const q = passos[i];
    if (q.tipo === 'encaixar-pecas') {
      primeiro = i;
      for (const par of q.params.pares) { usados.add(par.entra[0]); usados.add(par.recebe[0]); }
    } else if (!DEPOIS.has(q.tipo) || mudaTamanho(q)) break;
  }
  if (primeiro < 0) return null;
  const pecas = lista.filter((io) => objetos[io] && !objetos[io].pino).sort((a, b) => a - b);
  if (!pecas.some((io) => usados.has(io))) return null;
  const f = fatores[0], antes = passos[primeiro].params.escala;
  if (fatores.some((x) => Math.abs(x - f) > 1e-6)) return { aviso: 'O encaixe esticou junto com a peça e a folga mudou. Para refazer o encaixe no tamanho novo, mude o tamanho com a proporção travada.' };
  if ([...usados].some((io) => !pecas.includes(io)) || (antes && antes.objetos.join() !== pecas.join())) {
    return { aviso: 'A folga do encaixe mudou de tamanho junto. Para refazer o encaixe, escolha todas as peças e mude o tamanho de uma vez.' };
  }
  const total = f * (antes ? antes.fator : 1), igual = Math.abs(total - 1) < 1e-6;
  return { i: primeiro, params: { escala: igual ? undefined : { fator: total, objetos: pecas } }, fator: f, total: igual ? 1 : total };
}
