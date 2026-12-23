// Seção: purga (3.4a). Mede no worker quanto filamento as trocas de cor jogam fora e mostra
// no painel; a faixa de altura mais cara aparece na peça entre dois planos. Não muda o modelo.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { htmlPurga, placaDaVez, gramas } from '../ui/painel-purga.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, sairDoCorte } from './corte.js';
import { ultimoPassoDoModelo } from './faixas.js';

/** A medida na tela ainda vale? Se o modelo mudou, ela sai. */
function conferirValidade() {
  const s = estado.purga, m = estado.malha;
  if (!s.analise || estado.ocupado) return;
  if (m && m.indices.length / 3 === s.nTri && ultimoPassoDoModelo() === s.ultimo) return;
  esconderFaixa();
  Object.assign(s, { analise: null, placa: null, ultimo: null });
}

export function renderizarPainelPurga() {
  const el = $('conteudo-purga'), m = estado.malha;
  conferirValidade();
  if (!m) { el.innerHTML = '<p class="dica">Abra uma peça para medir a purga.</p>'; return; }
  el.innerHTML = htmlPurga({ purga: estado.purga, corDe: (k) => corDoFilamento(m, k), nomeDe: (k) => `Filamento ${rotuloFilamento(m, k)}` });
}

/** "Medir a purga" (no worker). Devolve a análise ou null. */
export async function medirPurga() {
  if (!estado.malha || estado.ocupado) return null;
  if (estado.corte.ativo) sairDoCorte();
  esconderFaixa();
  const r = await analisarNoWorker({ tipo: 'purga' }, 'Contando as trocas de cor…', 'Não consegui medir a purga');
  if (!r) return null;
  Object.assign(estado.purga, { analise: r, placa: null, nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo() });
  renderizarPainelPurga();
  return r;
}

/** Desenha na peça a faixa de altura que mais gasta (de novo: esconde). */
export function mostrarFaixaCara(sim = !estado.purga.faixa) {
  const s = estado.purga, m = estado.malha;
  if (!sim || !s.analise || !m) { esconderFaixa(); renderizarPainelPurga(); return; }
  const p = placaDaVez(s), cara = p.alturas.cara, cx = corte.caixaDeObjetos(m, p.objetos);
  if (!cara || !cx) return;
  s.faixa = true;
  const chao = cx.min[2], tamanho = 1.15 * Math.max(cx.max[0] - cx.min[0], cx.max[1] - cx.min[1]);
  visualizador.mostrarCorte({ planos: [cara.z0, cara.z1].map((z) => ({ normal: [0, 0, 1], origem: [cx.centro[0], cx.centro[1], chao + z] })), centro: cx.centro, tamanho, alca: false });
  renderizarPainelPurga();
  if (modoGaveta()) { paineis.fechar(); avisar(`Entre os dois planos vão ${gramas(cara.gramas)} de purga. Para voltar aos números, toque em Opções.`, 'info', 5000); }
}

export function esconderFaixa() {
  if (!estado.purga.faixa) return;
  estado.purga.faixa = false;
  if (!estado.corte.ativo) visualizador.limparCorte();
}

export function escolherPlacaDaPurga(placa) {
  estado.purga.placa = placa;
  if (estado.purga.faixa) mostrarFaixaCara(true); else renderizarPainelPurga();
}

export function ligarPurga() {
  const el = $('conteudo-purga');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-purga-medir], [data-purga-faixa]');
    if (!b || b.disabled) return;
    if (b.dataset.purgaMedir !== undefined) medirPurga(); else mostrarFaixaCara();
  });
  el.addEventListener('change', (e) => { if (e.target.id === 'purga-placa') escolherPlacaDaPurga(Number(e.target.value)); });
}
