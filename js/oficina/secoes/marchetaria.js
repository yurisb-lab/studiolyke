// Seção: marchetaria (bloco 3.5). A análise (no worker) acha as faces planas pintadas com duas
// cores ou mais; o painel mostra as cores e qual fica na base, com as bordas desenhadas na
// peça; "Fazer as peças" corta tudo num passo só do histórico.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { htmlMarchetaria, fundoDeSaida } from '../ui/painel-marchetaria.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, sairDoCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { perfilDosObjetos } from './folga.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { mostrarFerramenta, fecharAnalises } from './abas.js';

const GRANDE = 1_000_000; // triângulos: no modo leve, pede para simplificar antes

/** A análise na tela ainda vale? (o modelo não mudou desde ela) */
export function marchetariaValida() {
  const s = estado.marchetaria;
  if (!s.ativo) return false;
  if (s.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== s.nTri || ultimoPassoDoModelo() !== s.ultimo) {
    fecharMarchetaria({ redesenhar: false });
    return false;
  }
  return true;
}

const faceDaVez = () => estado.marchetaria.analise.faces[estado.marchetaria.face] || null;

export function renderizarMarchetaria(el) {
  const m = estado.malha, s = estado.marchetaria, aberto = !!el.querySelector('#marchetaria-fora[open]'), f = faceDaVez();
  el.innerHTML = htmlMarchetaria({
    marchetaria: s, corDe: (k) => corDoFilamento(m, k), nomeDe: (k) => `Filamento ${rotuloFilamento(m, k)}`,
    perfil: f ? perfilDosObjetos([f.objeto]).perfil : null,
    grande: !!estado.perfil.modoLeve && m.indices.length / 3 > GRANDE,
  });
  if (aberto && $('marchetaria-fora')) $('marchetaria-fora').open = true;
}

/** "Marchetaria": acha as faces (no worker) e mostra as cores, já na face do objeto pedido. Devolve a análise ou null. */
export async function abrirMarchetaria(objeto = null) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!m.pinturaCor) {
    avisar(m.corSuave
      ? 'As cores deste modelo ainda são de textura. Use Consertar › Cores do AMS antes: depois dá para fazer a marchetaria.'
      : 'Esta peça não tem pintura. Pinte a face (Cor › Pincel ou Balde) e volte aqui.', 'aviso', 8000);
    return null;
  }
  if (estado.corte.ativo) sairDoCorte();
  fecharAnalises('', { redesenhar: false });
  const t0 = performance.now();
  const r = await analisarNoWorker({ tipo: 'marchetaria' }, 'Procurando faces planas pintadas…', 'Não consegui procurar as faces');
  if (!r) return null;
  Object.assign(estado.marchetaria, { ativo: true, analise: r, umaCor: false, nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo() });
  const n = r.faces.filter((f) => !f.motivo).length;
  escolher(n ? Math.max(0, r.faces.findIndex((f) => !f.motivo && f.objeto === objeto)) : null); // (as que dão vêm primeiro, da maior para a menor)
  mostrarFerramenta('marchetaria');
  mostrarBordas();
  renderizarPainelCorte();
  avisar(n ? `Analisado em ${segundos((performance.now() - t0) / 1000)} s: ${n === 1 ? '1 face dá' : `${n} faces dão`} marchetaria.` : 'Nenhuma face desta peça dá marchetaria.', n ? 'ok' : 'info', 6000);
  return r;
}

export function fecharMarchetaria({ redesenhar = true } = {}) {
  const s = estado.marchetaria;
  if (!s.ativo) return;
  Object.assign(s, { ativo: false, analise: null, face: null, ultimo: null });
  if (!estado.corte.ativo) visualizador.limparCorte();
  if (redesenhar) renderizarPainelCorte();
}

function escolher(id) {
  const s = estado.marchetaria, f = id == null ? null : s.analise.faces[id];
  s.face = f ? id : null;
  if (f) { s.base = f.base; s.profundidade = fundoDeSaida(f); }
}

/** As bordas entre as cores da face, desenhadas na peça. */
function mostrarBordas() {
  const f = faceDaVez(), cx = f && corte.caixaDeObjetos(estado.malha, null);
  if (!cx || !f.linhas.length) visualizador.limparCorte();
  else visualizador.mostrarCorte({ planos: [], segmentos: f.linhas, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
}

/** Escolhe outra face da lista e olha para ela de frente. */
export function verFace(id) {
  const s = estado.marchetaria;
  if (!s.ativo || !s.analise.faces[id] || s.analise.faces[id].motivo) return;
  if (s.face !== id) escolher(id);
  mostrarBordas();
  renderizarPainelCorte();
  // no celular a folha cobre a peça: fecha para mostrar (a lista continua lá)
  if (modoGaveta()) { paineis.fechar(); avisar('As bordas das cores estão desenhadas na peça. Para voltar à lista, toque em Opções.', 'info', 5000); }
  const f = s.analise.faces[id];
  visualizador.enquadrarCaixa(f.caixa.slice(0, 3), f.caixa.slice(3), { lado: f.normal, animar: true });
}

/** Muda a base, a profundidade ou a "base de uma cor só". */
export function mudarMarchetaria(o) {
  if (!estado.marchetaria.ativo) return;
  Object.assign(estado.marchetaria, o);
  renderizarPainelCorte();
}

/** "Fazer as peças": o rebaixo na base e uma peça por cor, um passo do histórico. */
export async function fazerMarchetaria() {
  const s = estado.marchetaria;
  if (!marchetariaValida() || estado.ocupado || s.aplicando) return null;
  const f = faceDaVez();
  if (!f) return null;
  const pf = perfilDosObjetos([f.objeto]).perfil;
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  s.aplicando = true;
  let r;
  try {
    r = await executarPesada('marchetaria', {
      ponto: f.ponto, normal: f.normal, altura: f.altura, base: s.base, profundidade: s.profundidade, umaCor: s.umaCor, placas: s.placas,
      folga: pf.folga, perfil: pf.id, nome: estado.malha.objetos[f.objeto].nome,
    }, 'Fazendo as peças da marchetaria…');
  } finally {
    s.aplicando = false;
  }
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    mostrarBordas();
    renderizarPainelCorte();
    return r;
  }
  fecharMarchetaria({ redesenhar: false });
  if (r.info.placas) visualizador.enquadrar('iso', { animar: true }); // as peças foram para outras placas: mostra todas
  const n = r.info.pecas.length;
  avisar(`Pronto em ${segundos(r.segundos)} s: a base com o rebaixo e ${n === 1 ? '1 peça' : `${n} peças`} para encaixar, ${r.info.placas ? `em ${r.info.placas === 1 ? 'uma placa nova' : `${r.info.placas} placas novas, uma cor em cada`}` : 'na mesma placa'}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of r.info.avisos) avisar(a, 'aviso', 10000);
  renderizarPainelCorte();
  return r;
}

// --- ligar ------------------------------------------------------------------------

export function ligarMarchetaria() {
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-marchetaria-abrir], [data-marchetaria-sair], [data-marchetaria-fazer], [data-marchetaria-face]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.marchetariaAbrir !== undefined) abrirMarchetaria();
    else if (d.marchetariaSair !== undefined) fecharMarchetaria();
    else if (d.marchetariaFazer !== undefined) fazerMarchetaria();
    else verFace(Number(d.marchetariaFace));
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'marchetaria-base') mudarMarchetaria({ base: Number(t.value) });
    else if (t.id === 'marchetaria-fundo') mudarMarchetaria({ profundidade: Number(t.value) });
    else if (t.id === 'marchetaria-placas') mudarMarchetaria({ placas: t.checked });
    else if (t.id === 'marchetaria-uma') mudarMarchetaria({ umaCor: t.checked });
  });
}
