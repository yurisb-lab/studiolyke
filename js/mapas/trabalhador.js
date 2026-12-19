// Worker dos Mapas (bloco M2a): monta o relevo e as cores fora da tela, para a página não
// travar (no PC de 4 GB a peça completa em cores leva alguns segundos). Fica aberto
// enquanto o app está aberto: as alturas da área chegam uma vez ('dados') e cada prévia ou
// exportação é um pedido ('montar'). O manifold-3d só é baixado quando a receita pede cores
// (M2b: o Clipper2 e a fonte do crédito, quando usa a água e o verde do OpenStreetMap).
// A malha volta por transferência (sem cópia).

import { montarRelevo, prepararMontagem } from './cores.js';
import { ErroRelevo } from './relevo.js';
import { transferiveis } from '../base/malha.js';

let dados = null;

self.onmessage = async (e) => {
  const m = e.data;
  if (m.tipo === 'dados') {
    dados = m.dados;
    return;
  }
  if (m.tipo !== 'montar') return;
  try {
    if (!dados || dados.chave !== m.chave) throw new ErroRelevo('Ainda não há alturas desta área.');
    const { fonte } = await prepararMontagem(m.receita, dados);
    const res = montarRelevo(m.receita, dados, { passo: m.passo, filamentos: m.filamentos, fonte });
    self.postMessage({ id: m.id, ok: true, res }, transferiveis(res.malha));
  } catch (erro) {
    if (!(erro instanceof ErroRelevo)) console.error(erro);
    self.postMessage({ id: m.id, ok: false, erro: erro.message, relevo: erro instanceof ErroRelevo });
  }
};
