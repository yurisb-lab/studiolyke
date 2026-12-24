// Seção: deixar oco (7.6). "Ver por dentro" mostra o vão com a peça transparente; "Deixar oco" é
// um passo do histórico. O lápis do histórico abre o mesmo painel.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { OCO } from '../padroes.js';
import { htmlOco, htmlBarraOco, textoDoVao } from '../ui/painel-oco.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { atualizarMontagem } from './montagem.js';
import { triangulosDaTela } from './cabecas.js';
import { escolhaValida } from './pecas.js';
import { editarPasso } from './historico.js';
import { mostrarFerramenta, soltarModos, fecharAnalises } from './abas.js';

const PARADO = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };
const COR_DO_VAO = '#ff8c1a', COR_DA_CASCA = '#9fb3c8';

/** O painel ainda vale? Se o modelo mudou, a prévia não serve mais. */
export function ocoValido() {
  const s = estado.oco, m = estado.malha;
  if (!s.ativo) return false;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharOco({ redesenhar: false }); return false; }
  if (s.aplicando || (m.indices.length === s.nInd && ultimoPassoDoModelo() === s.ultimo)) return true;
  if (s.editando != null) { fecharOco({ redesenhar: false }); return false; }
  comecar();
  return true;
}

function comecar() {
  const s = estado.oco, m = estado.malha, tinha = !!s.previa, escolha = escolhaValida();
  Object.assign(s, { objetos: escolha.length === 1 ? [...escolha] : m.objetos.map((_, i) => i), previa: null, aviso: '', nInd: m.indices.length, ultimo: ultimoPassoDoModelo() });
  if (tinha) atualizarMontagem();
}

export function renderizarOco(el) {
  el.innerHTML = htmlOco({ oco: estado.oco, pecas: estado.malha ? estado.malha.objetos.map((o) => o.nome) : [] });
}

export function renderizarBarraOco(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraOco(estado.oco);
}

export function abrirOco() {
  const s = estado.oco;
  if (!estado.malha || estado.ocupado) return false;
  if (s.ativo && s.editando == null) return true;
  soltarModos();
  fecharAnalises('oco', { redesenhar: false });
  Object.assign(s, { ativo: true, aplicando: false, editando: null });
  comecar();
  renderizarPainelCorte();
  return true;
}

export function fecharOco({ redesenhar = true } = {}) {
  const s = estado.oco;
  if (!s.ativo) return;
  const via = !!s.previa;
  Object.assign(s, { ativo: false, previa: null, editando: null, aviso: '', nInd: -1, ultimo: null });
  if (via) atualizarMontagem();
  if (redesenhar) renderizarPainelCorte();
}

const receita = () => { const s = estado.oco; return { parede: s.parede, nervuras: s.nervuras, furo: s.furo }; };

/** A peça transparente com o vão dentro. Devolve se mostrou. */
export function mostrarPorDentro() {
  const s = estado.oco;
  if (!s.previa || !estado.malha || !estado.tela) return false;
  visualizador.mostrarMontagem({ solidos: [{ pos: s.previa.pos, cor: COR_DO_VAO }, ...estado.malha.objetos.map((_, io) => ({ pos: triangulosDaTela(io, PARADO), cor: COR_DA_CASCA, fantasma: true }))] });
  return true;
}

export async function verPorDentro() {
  const s = estado.oco;
  if (!ocoValido() || estado.ocupado || s.editando != null) return null;
  const texto = 'Abrindo o vão de dentro…', r = await analisarNoWorker({ tipo: 'oco', oco: { ...receita(), objetos: s.objetos }, texto }, texto, 'Não deu para deixar oco');
  if (!s.ativo) return null;
  s.previa = r;
  atualizarMontagem();
  renderizarPainelCorte();
  if (r && modoGaveta()) paineis.fechar();
  return r;
}

/** Muda uma opção. Com a prévia na tela, ela é refeita. */
export async function mudarOco(novo) {
  const s = estado.oco, via = !!s.previa;
  if (!s.ativo || estado.ocupado) return;
  Object.assign(s, novo, { aviso: '' });
  s.parede = Math.round(Math.min(OCO.paredes[1], Math.max(OCO.paredes[0], Number(s.parede) || OCO.parede)) * 10) / 10;
  s.previa = null;
  if (via) await verPorDentro();
  if (!s.previa) { if (via) atualizarMontagem(); renderizarPainelCorte(); }
}

/** "Deixar oco": um passo do histórico (ou o passo editado, refeito). */
export async function fazerOco() {
  const s = estado.oco, m = estado.malha;
  if (!ocoValido() || estado.ocupado || s.aplicando) return null;
  if (modoGaveta()) paineis.fechar();
  s.aplicando = true;
  if (s.editando != null) {
    const ok = await editarPasso(s.editando, receita()).finally(() => { s.aplicando = false; });
    if (ok) fecharOco();
    return ok;
  }
  const nome = s.objetos.length === 1 ? m.objetos[s.objetos[0]].nome : m.objetos.length > 1 ? `${s.objetos.length} peças` : '';
  const r = await executarPesada('oco', { ...receita(), objetos: s.objetos, nome }, 'Tirando o miolo…').finally(() => { s.aplicando = false; });
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    s.aviso = r.erro;
    atualizarMontagem();
    renderizarPainelCorte();
    return r;
  }
  fecharOco();
  avisar(`Oco em ${segundos(r.segundos)} s. ${textoDoVao(r.info)}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of r.info.avisos || []) avisar(a, 'info', 8000);
  return r;
}

/** O lápis do histórico: o painel com as medidas daquele passo. */
export function editarNoOco(i) {
  const passo = estado.historico.passos[i], s = estado.oco;
  if (!passo || passo.tipo !== 'oco' || !estado.malha || estado.ocupado) return false;
  if (s.ativo) fecharOco({ redesenhar: false });
  if (!abrirOco()) return false;
  const { parede, nervuras, furo } = passo.params;
  Object.assign(s, { editando: i, parede, nervuras: !!nervuras, furo });
  mostrarFerramenta('oco');
  renderizarPainelCorte();
  return true;
}

export function ligarOco() {
  const clicar = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.ocoAbrir !== undefined) { abrirOco(); return; }
    if (!estado.oco.ativo) return;
    if (d.ocoVer !== undefined) verPorDentro();
    else if (d.ocoFazer !== undefined) fazerOco();
    else if (d.ocoFuro !== undefined) mudarOco({ furo: Number(d.ocoFuro) });
    else if (d.ocoOpcoes !== undefined) paineis.abrir();
    else if (d.ocoSair !== undefined) fecharOco();
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);
  $('conteudo-corte').addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.ocoParede !== undefined) mudarOco({ parede: Number(t.value) });
    else if (d.ocoNervuras !== undefined) mudarOco({ nervuras: t.checked });
    else if (d.ocoPeca !== undefined) mudarOco({ objetos: t.value === 'todas' ? estado.malha.objetos.map((_, i) => i) : [Number(t.value)] });
  });
}
