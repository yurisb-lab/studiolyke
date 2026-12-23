// Operação: trocar uma cor da pintura do Bambu por outra (ou apagar a pintura).
// Receita: { de, para, parteIndice, nome }
//   de = 1…18 ou 'todas' (apaga toda a pintura do trecho); para = 0 tira a pintura dessa cor;
//   base = true: as partes feitas desse filamento também passam para o outro (juntar duas cores);
//   parteIndice = índice em todasAsPartes(), ou null = o modelo todo; nome só para o rótulo.
// Juntar duas cores não tem volta pela receita; por isso o desfazer rápido usa os
// códigos antigos SÓ dos triângulos que mudaram (com limite de memória no histórico).
// Sem eles, o histórico reabre o original e refaz as receitas.

import { trocarCorDaPintura, restaurarPintura, bytesDaVolta, trocarCorNaTela } from '../pintura.js';
import { trocarFilamento, filamentoDaParte } from '../projeto.js';

export const pinturaTrocar = {
  tipo: 'pintura-trocar',
  editavel: true,

  rotulo(p) {
    if (p.base) return `Cores ${p.de} e ${p.para} juntas (tudo na ${p.para})`;
    const onde = p.parteIndice == null ? 'no modelo todo' : `em ${p.nome || 'uma parte'}`;
    if (p.de === 'todas') return `Pintura apagada ${onde}`;
    return `Cor ${p.de} da pintura → ${p.para === 0 ? 'sem pintura' : p.para} ${onde}`;
  },

  aplicar(malha, p, { guardarVolta = false } = {}) {
    const coletor = guardarVolta ? {} : null;
    const pintados = trocarCorDaPintura(malha, { de: p.de, para: p.para, parteIndice: p.parteIndice ?? null }, coletor);
    const pintura = (coletor && coletor.volta) || null;
    if (!p.base) return { volta: pintura, voltaBytes: bytesDaVolta(pintura), mudaram: pintados, tela: 'pintura' };
    const volta = { pintura, objetos: malha.objetos.map((o) => o.extrusora), partes: malha.objetos.map((o) => o.partes.map((x) => x.extrusora)) };
    let mudaram = pintados;
    malha.objetos.forEach((o, io) => o.partes.forEach((x, ip) => { if (filamentoDaParte(x, o) === p.de) { trocarFilamento(malha, io, ip, p.para); mudaram++; } }));
    if (!mudaram) return { nada: true, mudaram };
    // sem a volta da pintura (grande demais), o histórico refaz a partir do original
    return { volta: !pintados || pintura ? volta : null, voltaBytes: bytesDaVolta(pintura) + 256, mudaram, tela: 'pintura' };
  },

  desfazer(malha, p, volta) {
    if (p.base) {
      malha.objetos.forEach((o, io) => { o.extrusora = volta.objetos[io]; o.partes.forEach((x, ip) => { x.extrusora = volta.partes[io][ip]; }); });
      if (volta.pintura) restaurarPintura(malha, volta.pintura);
    } else restaurarPintura(malha, volta);
    return { tela: 'pintura' };
  },

  /** A tela já montada acompanha a troca sem ser refeita. */
  naTela(tela, p) {
    trocarCorNaTela(tela, { de: p.de, para: p.para, parteIndice: p.parteIndice ?? null });
  },
};
