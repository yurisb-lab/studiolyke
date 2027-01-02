// Seção: as ferramentas que dividem o lugar do painel do Corte. Só uma fica aberta por vez; aqui
// está quem vale agora, quem desenha o painel e quem tem barrinha própria no celular.

import { automaticoValido, renderizarAutomatico } from './automatico.js';
import { encontrosValidos, renderizarEncontros } from './encontros.js';
import { detalhesValidos, renderizarDetalhes } from './detalhes.js';
import { marchetariaValida, renderizarMarchetaria } from './marchetaria.js';
import { cabecasValidas, renderizarCabecas, renderizarBarraCabecas } from './cabecas.js';
import { ocoValido, renderizarOco, renderizarBarraOco, abrirOco, fecharOco, verPorDentro, mudarOco, fazerOco, editarNoOco, ligarOco } from './oco.js';
import { baseValida, renderizarBase, renderizarBarraBase, abrirBase, fecharBase, verNaBase, mudarBase, fazerBase, editarNaBase, ligarBase } from './base-pes.js';
import { lowPolyValido, renderizarLowPoly, renderizarBarraLowPoly, abrirLowPoly, fecharLowPoly, verComoFica, mudarLowPoly, fazerOLowPoly, editarNoLowPoly, ligarLowPoly } from './low-poly.js';
import { riscarValido, renderizarRiscar, renderizarBarraRiscar } from './riscar.js';
import { colocarValido, renderizarColocar, renderizarBarraColocar } from './colocar.js';
import { faixasValidas, renderizarFaixas } from './faixas.js';
import { preparoValido, renderizarPreparar } from './preparar.js';
import { bonecoValido, renderizarBoneco, renderizarBarraBoneco } from './boneco.js';
import { estado } from '../estado.js';

// na ordem de quem manda: [id, ainda vale?, painel, barrinha do celular]
const ANALISES = () => [
  ['colocar', colocarValido, renderizarColocar, renderizarBarraColocar],
  ['curva', riscarValido, renderizarRiscar, renderizarBarraRiscar],
  ['encontros', encontrosValidos, renderizarEncontros],
  ['boneco', bonecoValido, renderizarBoneco, renderizarBarraBoneco],
  ['faixas', faixasValidas, renderizarFaixas],
  ['detalhe', detalhesValidos, renderizarDetalhes],
  ['marchetaria', marchetariaValida, renderizarMarchetaria],
  ['auto', automaticoValido, renderizarAutomatico],
  ['preparar', preparoValido, renderizarPreparar],
  ['cabecas', cabecasValidas, renderizarCabecas, renderizarBarraCabecas],
  ['oco', ocoValido, renderizarOco, renderizarBarraOco],
  ['lowpoly', lowPolyValido, renderizarLowPoly, renderizarBarraLowPoly],
  ['base', baseValida, renderizarBase, renderizarBarraBase],
];

/** Os botões das que moram só aqui (as outras se ligam no app.js). */
export function ligarAnalises() {
  ligarOco();
  ligarBase();
  ligarLowPoly();
}

/** O que os testes de navegador chamam direto, em window.__fatiador. */
export const analisesParaTeste = {
  oco: { abrir: abrirOco, fechar: fecharOco, ver: verPorDentro, mudar: mudarOco, fazer: fazerOco, editar: editarNoOco },
  lowpoly: { abrir: abrirLowPoly, fechar: fecharLowPoly, ver: verComoFica, mudar: mudarLowPoly, fazer: fazerOLowPoly, editar: editarNoLowPoly },
  base: { abrir: abrirBase, fechar: fecharBase, ver: verNaBase, mudar: mudarBase, fazer: fazerBase, editar: editarNaBase },
};

/** O id da ferramenta aberta no lugar do Corte, ou ''. */
export const analiseAberta = () => (ANALISES().find(([, vale]) => vale()) || [''])[0];

/** Desenha o painel dela e a barrinha. digitando: não troca o painel de quem está escrevendo. Devolve se ela tem barrinha própria. */
export function desenharAnalise(id, el, barra, digitando) {
  const [, , painel, barrinha] = ANALISES().find(([x]) => x === id);
  el.dataset.f = id === 'boneco' ? estado.boneco.modo : id === 'colocar' ? estado.colocar.modo : id;
  if ((!digitando || id === 'colocar') && (id !== 'boneco' || !estado.boneco.analise || estado.boneco.rep)) painel(el);
  if (barrinha) barrinha(barra);
  return !!barrinha;
}
