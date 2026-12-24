// Operação: a peça é sólido ou furo (aba Criar, C2a). O furo não imprime: ele tira material das
// outras quando se juntam as formas. No 3MF ele é a "parte negativa" do Bambu Studio.
// Receita: { objetos: [índices], papel: 'solido' | 'furo', nome }. Leve, com volta exata.

const NEGATIVA = 'negative_part', NORMAL = 'normal_part';

export const papel = {
  tipo: 'papel',
  editavel: false,

  rotulo(p) {
    return `${p.papel === 'furo' ? 'Virar furo' : 'Virar sólido'}${p.nome ? `: ${p.nome}` : ''}`;
  },

  aplicar(malha, p) {
    const lista = [...new Set(p.objetos || [])].map((io) => malha.objetos[io]);
    if (!lista.length || lista.some((o) => !o)) throw new Error('Essa peça não existe mais.');
    const volta = lista.map((o) => o.partes.map((x) => [x.subtipo, x.subtipoAntes]));
    for (const o of lista) {
      for (const x of o.partes) {
        if (p.papel === 'furo') {
          if (x.subtipo !== NEGATIVA) x.subtipoAntes = x.subtipo || NORMAL; // modificador volta a ser modificador
          x.subtipo = NEGATIVA;
        } else {
          x.subtipo = x.subtipoAntes || NORMAL;
          delete x.subtipoAntes;
        }
      }
    }
    return { volta, voltaBytes: 64 * lista.length, tela: 'recolorir' };
  },

  desfazer(malha, p, volta) {
    [...new Set(p.objetos)].forEach((io, k) => malha.objetos[io].partes.forEach((x, i) => {
      const [agora, antes] = volta[k][i];
      x.subtipo = agora;
      if (antes) x.subtipoAntes = antes; else delete x.subtipoAntes;
    }));
    return { tela: 'recolorir' };
  },
};
