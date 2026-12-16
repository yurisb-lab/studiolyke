// Operação: dar outro nome a uma peça (objeto) ou a uma parte dela.
// Receita: { objeto, parte (opcional: índice da parte), nome, antes }
// Numa peça de uma parte só, a parte acompanha o nome (como no Bambu Studio).

export const MAX_NOME = 80;

export const renomear = {
  tipo: 'renomear',
  editavel: false,

  rotulo(p) {
    return `Nome: ${p.antes ? `${p.antes} → ` : ''}${p.nome}`;
  },

  aplicar(malha, p) {
    const o = malha.objetos[p.objeto];
    if (!o) throw new Error('Essa peça não existe mais.');
    const nome = limparNome(p.nome);
    if (!nome) throw new Error('Escreva um nome.');
    const volta = { objeto: o.nome, partes: o.partes.map((pt) => pt.nome) };
    if (p.parte != null && o.partes.length > 1) {
      const pt = o.partes[p.parte];
      if (!pt) throw new Error('Essa parte não existe mais.');
      pt.nome = nome;
    } else {
      o.nome = nome;
      if (o.partes.length === 1) o.partes[0].nome = nome;
    }
    return { volta, voltaBytes: 256 };
  },

  desfazer(malha, p, volta) {
    const o = malha.objetos[p.objeto];
    if (!o) return {};
    o.nome = volta.objeto;
    o.partes.forEach((pt, i) => { if (volta.partes[i] != null) pt.nome = volta.partes[i]; });
    return {};
  },
};

/** Nome sem quebras de linha nem espaços sobrando, até MAX_NOME letras. */
export function limparNome(texto) {
  return String(texto || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME);
}
