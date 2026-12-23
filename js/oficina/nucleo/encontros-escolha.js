// Encaixar peças: quem entra em quem e o encaixe aconselhado de cada encontro (2.10). Num arquivo
// leve, sem tela: o painel, a operação e o "Preparar boneco" (2.13) usam a mesma escolha.

/** Quem entra e quem recebe, com a troca feita à mão. */
export function papeis(e, trocados) {
  const outro = e.filho === e.a ? e.b : e.a;
  const troca = trocados && trocados.has(`${e.a}-${e.b}`) && !!e.medidas[outro];
  return troca ? { entra: outro, recebe: e.filho, trocado: true } : { entra: e.filho, recebe: outro, trocado: false };
}

export const JA_TEM_FOLGA = 0.08; // mm de vão medido: já foi encaixada

/** O tipo e a profundidade de um encontro: o que o Yuri escolheu, ou o aconselhado. */
export function escolhaDe(s, e) {
  const { entra } = papeis(e, s.trocados), m = e.medidas[entra], an = s.analise;
  if (an.pecas[e.a].aberta || an.pecas[e.b].aberta) return { modo: 'nenhum', profundidade: null, aberta: true };
  let modo = 'nenhum';
  if (e.tipo !== 'dentro' && !e.comPino && !(e.tipo === 'encosta' && m.vao >= JA_TEM_FOLGA)) {
    if (m.conselho === 'formato') modo = 'formato';
    else if (m.conselho === 'pino') modo = 'pino';
    else if (m.conselho !== 'presa' && e.tipo === 'atravessa') modo = 'folga'; // não deixa uma dentro da outra
  }
  return { modo, profundidade: null, ...(s.escolhas && s.escolhas.get(`${e.a}-${e.b}`)) };
}

/** Os pares para a operação "encaixar-pecas": { quais: [índices dos encontros], pares }. */
export function paresDosEncontros(s) {
  const an = s.analise, de = (i) => [an.pecas[i].objeto, an.pecas[i].parte], quais = [], pares = [];
  an.encontros.forEach((e, k) => {
    const c = escolhaDe(s, e);
    if (c.modo === 'nenhum') return;
    const p = papeis(e, s.trocados);
    quais.push(k);
    pares.push({ entra: de(p.entra), recebe: de(p.recebe), modo: c.modo, direcao: e.medidas[p.entra].direcao, profundidade: c.modo === 'formato' ? c.profundidade : null });
  });
  return { quais, pares };
}
