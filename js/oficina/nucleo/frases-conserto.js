// Frases do resumo da conferência da malha (etapa 1.11a), num arquivo leve: a página
// mostra o resumo sem baixar a conferência (js/oficina/nucleo/diagnostico.js, no worker).

/**
 * Frases do resumo, em português simples ("14 furos, 2 mil faces viradas…").
 * Devolve [{ chave, texto, n }] só dos itens que apareceram.
 */
export function frasesDoResumo(total) {
  const mil = (n) => (n >= 2000 ? `${Math.round(n / 1000).toLocaleString('pt-BR')} mil` : n.toLocaleString('pt-BR'));
  const s = (n, um, varios) => `${mil(n)} ${n === 1 ? um : varios}`;
  const l = [];
  if (total.emendas) l.push({ chave: 'costurar', n: total.pedacosCosturados, texto: `${total.pedacosCosturados} pedaços cortados no lugar errado (viram ${total.emendas === 1 ? 'uma peça' : `${total.emendas} peças`})` });
  if (total.partesGrupos) l.push({ chave: 'partes', n: total.partesPecas, texto: `${total.partesPecas} peças que se encostam ou se atravessam (viram ${total.partesGrupos === 1 ? 'um objeto' : `${total.partesGrupos} objetos`} com partes)` });
  if (total.folhas) l.push({ chave: 'folhas', n: total.folhas, texto: s(total.folhas, 'superfície sem espessura (folha)', 'superfícies sem espessura (folhas)') });
  if (total.furos) l.push({ chave: 'furos', n: total.furos, texto: s(total.furos, 'furo', 'furos') + (total.furosGrandes ? ` (${total.furosGrandes} ${total.furosGrandes === 1 ? 'grande' : 'grandes'})` : '') });
  if (total.viradas) l.push({ chave: 'virar', n: total.viradas, texto: s(total.viradas, 'face virada', 'faces viradas') });
  if (total.avesso) l.push({ chave: 'virar', n: total.avesso, texto: s(total.avesso, 'peça do avesso', 'peças do avesso') });
  if (total.leques) l.push({ chave: 'leques', n: total.leques, texto: s(total.leques, 'aresta em leque', 'arestas em leque') });
  if (total.oca) l.push({ chave: 'macica', n: total.oca, texto: total.oca === 1 ? 'peça oca (parede por dentro)' : `${total.oca} paredes por dentro (peça oca)` });
  if (total.sujeira) l.push({ chave: 'sujeira', n: total.sujeira, texto: s(total.sujeira, 'sujeira solta', 'sujeiras soltas') });
  if (total.soldados) l.push({ chave: 'soldar', n: total.soldados, texto: s(total.soldados, 'ponto repetido', 'pontos repetidos') });
  if (total.achatados + total.repetidos) l.push({ chave: 'limpar', n: total.achatados + total.repetidos, texto: s(total.achatados + total.repetidos, 'triângulo achatado ou repetido', 'triângulos achatados ou repetidos') });
  if (total.soltas) l.push({ chave: 'soltas', n: total.soltas, texto: s(total.soltas, 'parte solta, que não encosta no resto', 'partes soltas, que não encostam no resto') });
  if (total.cruzamentos) l.push({ chave: 'cruzamentos', n: total.cruzamentos, texto: s(total.cruzamentos, 'par de partes se atravessando', 'pares de partes se atravessando') });
  return l;
}
