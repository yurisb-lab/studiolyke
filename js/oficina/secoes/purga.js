// Seção: purga (3.4a). Mede no worker quanto filamento as trocas de cor jogam fora e mostra
// no painel (e, na 3.4b, como gastar menos); a faixa de altura mais cara aparece na peça entre dois planos. Não muda o modelo.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { htmlPurga, placaDaVez, gramas } from '../ui/painel-purga.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, sairDoCorte } from './corte.js';
import { abrirFaixas, verMacicas, mudarOpcaoFaixas, ultimoPassoDoModelo } from './faixas.js';
import { abrirDetalhes } from './detalhes.js';
import { abrirMarchetaria } from './marchetaria.js';
import { girarEscolha } from './girar-tamanho.js';
import { ligarModoPecas, escolherPecas } from './pecas.js';
import { aplicarOperacao } from './historico.js';
import { aplicarPlacas } from './exportar.js';
import { usarFerramenta, mostrarFerramenta } from './abas.js';

/** A medida na tela ainda vale? Se o modelo mudou, ela sai. */
function conferirValidade() {
  const s = estado.purga, m = estado.malha;
  if (!s.analise || estado.ocupado) return;
  if (m && m.indices.length / 3 === s.nTri && ultimoPassoDoModelo() === s.ultimo) return;
  esconderFaixa();
  Object.assign(s, { analise: null, dicas: null, placa: null, ultimo: null });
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
  Object.assign(estado.purga, { analise: r, dicas: null, placa: null, nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo() });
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

/** "Como gastar menos" (3.4b): simula as opções da placa mostrada, no worker. */
export async function procurarEconomia() {
  const s = estado.purga;
  if (!s.analise || estado.ocupado) return null;
  const { placa } = placaDaVez(s);
  const r = await analisarNoWorker({ tipo: 'economia', placa }, 'Procurando como gastar menos…', 'Não consegui procurar');
  if (!r) return null;
  s.dicas = r;
  renderizarPainelPurga();
  return r;
}

/** Usa uma opção da lista: faz na hora (girar, juntar, placas) ou leva à ferramenta. */
export async function usarEconomia(i) {
  const s = estado.purga, o = s.dicas && s.dicas.opcoes[i];
  if (!o || estado.ocupado) return false;
  const antes = s.analise.gramas, { objetos } = placaDaVez(s);
  esconderFaixa();
  if (o.tipo === 'detalhes') { await abrirDetalhes(); return true; }
  if (o.tipo === 'marchetaria') { await abrirMarchetaria(o.objeto); return true; }
  if (o.tipo === 'faixas') {
    if (!(await abrirFaixas(o.objeto))) return false;
    mudarOpcaoFaixas({ retas: true });
    verMacicas(true);
    return true;
  }
  if (o.tipo === 'copias') { usarFerramenta('duplicar'); escolherPecas(objetos); return true; }
  let ok = false;
  if (o.tipo === 'girar') {
    ligarModoPecas(true);
    escolherPecas([o.objeto]);
    ok = girarEscolha(o.eixo, o.graus);
    ligarModoPecas(false);
  } else if (o.tipo === 'placas') ok = aplicarPlacas({ acao: 'repartir', placa: s.dicas.placa, grupos: o.grupos });
  else {
    try { ok = !!aplicarOperacao('pintura-trocar', { de: o.de, para: o.para, parteIndice: null, base: true }).mudaram; } catch (erro) { avisar(erro.message, 'erro', 6000); }
  }
  if (!ok) return false;
  mostrarFerramenta('purga');
  const r = await medirPurga(); // mede de novo, para ver o resultado
  if (r) avisar(`Pronto: a purga foi de ≈ ${gramas(antes)} para ≈ ${gramas(r.gramas)}. O Desfazer volta.`, 'ok', 6000);
  return true;
}

export function ligarPurga() {
  const el = $('conteudo-purga');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-purga-medir], [data-purga-faixa], [data-purga-dicas], [data-purga-usar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.purgaMedir !== undefined) medirPurga();
    else if (d.purgaDicas !== undefined) procurarEconomia();
    else if (d.purgaUsar !== undefined) usarEconomia(Number(d.purgaUsar));
    else mostrarFaixaCara();
  });
  el.addEventListener('change', (e) => { if (e.target.id === 'purga-placa') escolherPlacaDaPurga(Number(e.target.value)); });
}
