// Seção: proporções (7.2a) e pose (7.2b) do boneco. Usa as partes achadas pelo Dividir boneco. A prévia
// deforma só a malha da tela; "Aplicar" faz a peça de verdade no worker, num passo só.

import { avisar } from '../../base/ui/paineis.js';
import { prepararJuntas, criarMudanca, conferirMudanca, receitaDasProporcoes, resumoDasPartes, temAjuste, PCT_MIN, PCT_MAX, GIRO_MAX } from '../nucleo/proporcoes.js';
import { htmlProporcoes, htmlAvisosDasProporcoes, linhasDasPartes } from '../ui/painel-proporcoes.js';
import { partesNoAr, semApoio } from '../nucleo/noar.js';
import { $, estado, visualizador } from '../estado.js';
import { renderizarPainelCorte } from './corte.js';
import { mostrarFerramenta } from './abas.js';
import { executarPesada, segundos } from './recortar.js';
import { faixasDaTela } from './pecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import { abrirBoneco, fecharBoneco, bonecoValido, mostrarPreviaBoneco, usarMarcacao, corDaParte } from './boneco.js';

/** As ferramentas que dividem as partes achadas. */
export const MODOS_DO_BONECO = new Set(['boneco', 'proporcoes', 'pose']);
const VERMELHO = 0xe11d48;
const NOVO = () => ({ pct: 100, jeito: 'tudo', giro: [0, 0, 0] });

/** Abre a ferramenta: acha as partes (ou usa as que já estão achadas). */
export async function abrirProporcoes(modo = 'proporcoes') {
  if (!estado.malha || estado.ocupado) return null;
  if (bonecoValido() && !estado.boneco.emPecas) { mudarModoDoBoneco(modo); return estado.boneco.analise; }
  const marcada = estado.sel.mascara ? estado.sel.mascara.slice() : null;
  const r = await abrirBoneco(null, { modo });
  // a parte marcada na Seleção entra na lista
  if (r && marcada) {
    estado.sel.mascara = marcada;
    estado.boneco.marcando = 'nova';
    const c = await usarMarcacao();
    if (c && estado.boneco.prop) { estado.boneco.prop.aberta = `p${c.id}`; renderizarPainelCorte(); } else if (estado.boneco.ativo) { estado.boneco.marcando = null; mostrarPreviaBoneco(); renderizarPainelCorte(); }
  }
  return r;
}

/** O boneco veio em peças já montadas: junta num objeto só (um passo no histórico) e segue. */
export async function juntarEAchar() {
  const m = estado.malha, { modo, montadas: lista } = estado.boneco;
  if (!m || !lista || estado.ocupado || lista.some((i) => !m.objetos[i])) return null;
  const nome = (m.nome || 'Boneco').replace(/\.[^.]+$/, '');
  fecharBoneco({ redesenhar: false });
  const r = await executarPesada('organizar', { acao: 'juntar', objetos: lista, nome }, 'Juntando…');
  if (!r || r.erro) { if (r) avisar(`Não deu para juntar: ${r.erro}`, 'erro', 8000); renderizarPainelCorte(); return null; }
  return abrirBoneco(r.info.objeto, { forcar: true, modo });
}

/** Troca entre dividir e proporções sem procurar as partes de novo. */
export function mudarModoDoBoneco(modo) {
  const s = estado.boneco;
  if (!s.ativo || s.modo === modo) return;
  s.modo = modo;
  if (s.prop) s.prop.ar = null;
  if (modo === 'boneco') soltarPrevia();
  else { visualizador.limparCorte(); visualizador.limparDivisao(); if (s.analise) comecarProporcoes(); }
  mostrarPreviaBoneco();
  renderizarPainelCorte();
}

/** (Re)faz as juntas das partes: ao abrir, e quando uma parte marcada à mão entra na lista. */
export function comecarProporcoes() {
  const s = estado.boneco, antes = s.prop;
  const juntas = prepararJuntas(s.grade, s.analise.tronco, s.cortes, s.analise.lateral);
  const p = { ajustes: new Map(), juntas, juntos: antes ? antes.juntos : { proporcoes: true, pose: false }, noAr: antes ? antes.noAr : { proporcoes: false, pose: true }, ar: null, arAntes: antes ? antes.arAntes : null, aberta: antes ? antes.aberta : null, avisos: antes ? antes.avisos : [], sobe: antes ? antes.sobe : 0, espera: 0 };
  for (const c of s.cortes) p.ajustes.set(c.id, (antes && antes.ajustes.get(c.id)) || NOVO());
  s.prop = p;
  const l = linhas();
  if (!l.some((x) => x.chave === p.aberta) && (!antes || antes.aberta)) p.aberta = l[0] ? l[0].chave : null;
  conferirDepois();
}

const linhas = () => linhasDasPartes(estado.boneco.cortes, estado.boneco.prop.juntas, estado.boneco.prop.juntos[estado.boneco.modo]).linhas;
const mudancaAgora = () => { const s = estado.boneco; return criarMudanca(s.grade, s.prop.juntas, s.prop.ajustes, s.analise.lateral); };

export function htmlDoModo() {
  const s = estado.boneco;
  return htmlProporcoes({ boneco: s, corDaParte, nome: estado.malha.objetos[s.objeto].nome });
}

/** A peça mudada na tela, com o nome de cada parte. */
export function mostrarPreviaProporcoes() {
  const s = estado.boneco, m = estado.malha, p = s.prop;
  if (!p || !m) return;
  const mudanca = mudancaAgora(), partes = todasAsPartes(m), dele = (f, k) => { const x = partes[f.parte ?? k]; return x && x.indiceObjeto === s.objeto; };
  if (mudanca.ordem.length) {
    const faixas = (faixasDaTela() || [{ primeiroTriangulo: 0, numTriangulos: estado.tela.indices.length / 3, parte: 0 }]).filter(dele);
    visualizador.deformar(faixas, estado.tela && estado.tela.detalhe ? estado.tela.detalhe.faixas.filter(dele) : [], mudanca.mover, p.sobe);
  } else visualizador.voltarForma();
  mostrarNomes(mudanca);
}

/** O nome de cada parte, no lugar novo, e o que fica no ar (em vermelho). */
function mostrarNomes(mudanca) {
  const s = estado.boneco, p = s.prop, q = [0, 0, 0], rotulos = [];
  for (const l of linhas()) for (const id of l.ids) {
    const j = p.juntas.get(id);
    mudanca.mover(...j.centro.map((x, e) => (x + j.meio[e]) / 2), q);
    rotulos.push({ pos: [q[0], q[1], q[2] + p.sobe], texto: s.cortes.find((c) => c.id === id).nome, nome: true, fundo: corDaParte(id), borda: '#ffffff', cor: '#ffffff', tamanho: Math.max(4, Math.min(11, 0.035 * Math.hypot(s.grade.nx, s.grade.ny, s.grade.nz) * s.grade.h)) });
  }
  p.centros = rotulos.map((r) => r.pos);
  visualizador.mostrarDivisao({ rotulos, ...(p.ar ? { triangulos: [{ pos: p.ar.pos, cor: VERMELHO }], pontos: [{ pos: p.ar.soltas.flatMap((x) => x.pos), cor: VERMELHO }] } : {}) });
}

/** A conferência (mesa, espessura, partes que se encostam): um pouco depois da última mudança. */
function conferirDepois() {
  const p = estado.boneco.prop;
  clearTimeout(p.espera);
  p.espera = setTimeout(() => { const s = estado.boneco; if (s.prop === p && s.modo !== 'boneco' && s.marcando == null) conferir(); }, 180);
}

/** Cresceu para fora da vista: afasta a câmera, sem mudar de que lado se olha. */
function caberNaVista({ min, max }) {
  const c = $('area-3d') || visualizador.renderer.domElement, t = c.getBoundingClientRect();
  for (let k = 0; k < 8; k++) {
    const [x, y] = visualizador.pontoParaTela([0, 1, 2].map((e) => ((k >> e) & 1 ? max[e] : min[e])));
    if (x < t.left - 2 || x > t.right + 2 || y < t.top - 2 || y > t.bottom + 2) { visualizador.enquadrarCaixa(min, max, { animar: true }); return; }
  }
}

function conferir() {
  const s = estado.boneco, p = s.prop;
  const mudanca = mudancaAgora();
  const r = conferirMudanca(s.grade, p.juntas, mudanca, new Map(s.cortes.map((c) => [c.id, c.nome])));
  const mexeu = Math.abs(r.sobe - p.sobe) > 0.01;
  Object.assign(p, { sobe: r.sobe, avisos: r.avisos });
  if (mexeu) mostrarPreviaProporcoes();
  if (p.noAr[s.modo]) p.avisos = [...r.avisos, ...verNoAr(mudanca)]; else p.ar = null;
  mostrarNomes(mudanca);
  caberNaVista(r.caixa);
  const el = $('prop-avisos');
  if (el) el.innerHTML = htmlAvisosDasProporcoes(p.avisos);
}

const cm2 = (mm2) => (mm2 / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Mede o que fica no ar na prévia (p.ar) e devolve os textos. */
function verNoAr(mudanca) {
  const s = estado.boneco, p = s.prop, partes = todasAsPartes(estado.malha), dele = (f, k) => { const x = partes[f.parte ?? k]; return x && x.indiceObjeto === s.objeto; };
  const medir = (mover, sobe) => {
    // sem mover: as posições de verdade, mesmo com a prévia ligada
    const v = visualizador, d = !mover && v.deformada, listas = [{ pos: (d ? d.attr : v.peca.geometry.attributes.position).array, idx: v.peca.geometry.index.array, faixas: (faixasDaTela() || [{ primeiroTriangulo: 0, numTriangulos: v.peca.geometry.index.count / 3, parte: 0 }]).filter(dele) }];
    if (v.detalhe && estado.tela && estado.tela.detalhe) listas.push({ pos: (d ? d.attrD : v.detalhe.geometry.attributes.position).array, idx: null, faixas: estado.tela.detalhe.faixas.filter(dele) });
    return { ...semApoio(listas), soltas: partesNoAr(s.grade, mover).map((x) => ({ ...x, pos: [x.pos[0], x.pos[1], x.pos[2] + sobe] })) };
  };
  const mexeu = mudanca.ordem.length > 0;
  p.ar = medir(mexeu ? mudanca.mover : null, p.sobe);
  if (!p.arAntes) { const x = mexeu ? medir(null, 0) : p.ar; p.arAntes = { area: x.area, soltas: x.soltas.length }; }
  // em que parte está cada um: a menor que contém a célula
  const onde = (i) => { let m = null; for (const c of s.cortes) { const j = p.juntas.get(c.id); if (j.solta && c.tipo !== 'quadril' && j.peso[i] >= 0.5 && (!m || j.volume < m.j.volume)) m = { j, nome: c.nome }; } return m ? m.nome : 'corpo'; };
  const n = p.ar.soltas.length, a = p.arAntes, lista = p.ar.soltas.slice(0, 3).map((x) => `${onde(x.i)}, a ${Math.round(x.altura)} mm`).join('; ');
  return [
    n ? { tipo: 'solta', texto: `${n === 1 ? 'Um lugar nasce' : `${n} lugares nascem`} no ar e ${n === 1 ? 'precisa' : 'precisam'} de suporte (${lista}${n > 3 ? '…' : ''}).${a && a.soltas !== n ? ` Antes ${a.soltas === 1 ? 'era 1' : `eram ${a.soltas}`}.` : ''}` } : { tipo: 'livre', texto: 'Nada nasce solto no ar.' },
    { tipo: 'area', texto: `Virado para baixo, sem apoio: ${cm2(p.ar.area)} cm²${a && mexeu ? ` (antes ${cm2(a.area)})` : ''}, em vermelho.` },
  ];
}

export function mudarNoAr(sim) {
  const s = estado.boneco;
  s.prop.noAr[s.modo] = !!sim;
  conferir();
}

/** Muda a parte (chave da linha): { pct } ou { jeito } ou { graus: [qual giro, valor] }. */
export function ajustarParte(chave, novo, { redesenhar = true } = {}) {
  const s = estado.boneco, l = s.prop && linhas().find((x) => x.chave === chave);
  if (!l || estado.ocupado) return false;
  if (novo.pct !== undefined) {
    const n = Number(novo.pct);
    if (!Number.isFinite(n)) return false;
    novo = { ...novo, pct: Math.max(PCT_MIN, Math.min(PCT_MAX, n)) };
  }
  for (const id of l.ids) {
    const a = s.prop.ajustes.get(id);
    if (novo.graus) a.giro[novo.graus[0]] = Math.max(-GIRO_MAX, Math.min(GIRO_MAX, Number(novo.graus[1]) || 0));
    else Object.assign(a, novo);
  }
  s.prop.ar = null;
  mostrarPreviaProporcoes();
  conferirDepois();
  if (redesenhar) renderizarPainelCorte();
  return true;
}

export function abrirLinha(chave) {
  const p = estado.boneco.prop;
  if (!p) return;
  p.aberta = p.aberta === chave ? null : chave;
  renderizarPainelCorte();
}

/** Juntos: a segunda parte do par copia a primeira. */
export function mudarJuntos(sim) {
  const { prop: p, modo } = estado.boneco;
  p.juntos[modo] = !!sim;
  p.aberta = null;
  if (sim) for (const l of linhas()) for (const id of l.ids.slice(1)) { const a = p.ajustes.get(l.ids[0]); Object.assign(p.ajustes.get(id), modo === 'pose' ? { giro: [...a.giro] } : { pct: a.pct, jeito: a.jeito }); }
  mostrarPreviaProporcoes();
  conferirDepois();
  renderizarPainelCorte();
}

export function zerarProporcoes() {
  const p = estado.boneco.prop;
  for (const id of p.ajustes.keys()) p.ajustes.set(id, NOVO());
  Object.assign(p, { sobe: 0, avisos: [], ar: null });
  mostrarPreviaProporcoes();
  conferirDepois();
  renderizarPainelCorte();
}

/** Toque na peça: abre a parte do nome mais perto do dedo. */
export function tocarNaParte(t) {
  const p = estado.boneco.prop;
  if (!p || !p.centros) return;
  let melhor = null, d = 90;
  linhas().flatMap((l) => l.ids.map(() => l.chave)).forEach((chave, i) => {
    const [x, y] = visualizador.pontoParaTela(p.centros[i]), k = Math.hypot(x - t.x, y - t.y);
    if (k < d) { d = k; melhor = chave; }
  });
  if (melhor && p.aberta !== melhor) abrirLinha(melhor);
}

function soltarPrevia() {
  if (estado.boneco.prop) clearTimeout(estado.boneco.prop.espera);
  visualizador.voltarForma();
}
/** Ao fechar o painel: a tela volta à peça de verdade. */
export function soltarProporcoes() {
  soltarPrevia();
  estado.boneco.prop = null;
}

/** "Aplicar": um passo só do histórico. */
export async function aplicarProporcoes() {
  const s = estado.boneco, p = s.prop, m = estado.malha;
  if (!bonecoValido() || !p || estado.ocupado || s.aplicando || ![...p.ajustes.values()].some(temAjuste)) return null;
  const params = receitaDasProporcoes({ objeto: s.objeto, nome: m.objetos[s.objeto].nome, g: s.grade, tronco: s.analise.tronco, lateral: s.analise.lateral, cortes: s.cortes.filter((c) => p.juntas.get(c.id).solta), ajustes: p.ajustes });
  params.resumo = resumoDasPartes(params.partes);
  soltarPrevia();
  visualizador.limparDivisao();
  s.aplicando = true;
  let r;
  try {
    r = await executarPesada('proporcoes', params, s.modo === 'pose' ? 'Mudando a pose…' : 'Mudando as proporções…');
  } finally {
    s.aplicando = false;
  }
  if (!r || r.erro) {
    if (r) avisar(`Não consegui mudar: ${r.erro}`, 'erro', 0);
    if (bonecoValido()) { mostrarPreviaBoneco(); renderizarPainelCorte(); }
    return r || null;
  }
  fecharBoneco({ redesenhar: false });
  avisar(`Pronto em ${segundos(r.segundos)} s: ${params.resumo}. Ctrl+Z desfaz.`, 'ok', 8000);
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 10000);
  renderizarPainelCorte();
  return r;
}

/** Para os testes automáticos. */
export const proporcoesParaTeste = { abrir: abrirProporcoes, juntarTudo: juntarEAchar, ajustar: ajustarParte, juntos: mudarJuntos, linha: abrirLinha, zerar: zerarProporcoes, noAr: mudarNoAr, aplicar: aplicarProporcoes, linhas };

export function ligarProporcoes() {
  const el = $('conteudo-corte'), chaveDe = (x) => { const c = x.closest('[data-prop-chave]'); return c && c.dataset.propChave; };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-prop-abrir], [data-prop-juntar], [data-prop-ver], [data-prop-pct], [data-prop-jeito], [data-prop-zerar], [data-prop-dividir], [data-prop-aplicar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.propAbrir !== undefined) abrirProporcoes(d.propAbrir);
    else if (d.propJuntar !== undefined) juntarEAchar();
    else if (d.propVer !== undefined) abrirLinha(d.propVer);
    else if (d.propPct !== undefined) ajustarParte(chaveDe(b), { pct: Number(d.propPct) });
    else if (d.propJeito !== undefined) ajustarParte(chaveDe(b), { jeito: d.propJeito });
    else if (d.propZerar !== undefined) zerarProporcoes();
    else if (d.propDividir !== undefined) { mudarModoDoBoneco('boneco'); mostrarFerramenta('boneco'); }
    else aplicarProporcoes();
  });
  // a régua muda a peça enquanto arrasta, sem redesenhar o painel
  let quadro = 0;
  el.addEventListener('input', (e) => {
    const t = e.target, eixo = t.dataset.propGiro;
    if (t.dataset.propRegua === undefined && eixo === undefined) return;
    const chave = chaveDe(t), campo = t.parentElement.querySelector(eixo === undefined ? '[data-prop-valor]' : '[data-prop-graus]');
    if (campo) campo.value = t.value;
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(() => ajustarParte(chave, eixo === undefined ? { pct: Number(t.value) } : { graus: [Number(eixo), Number(t.value)] }, { redesenhar: false }));
  });
  el.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.propValor !== undefined || d.propRegua !== undefined) { cancelAnimationFrame(quadro); if (t.value !== '') ajustarParte(chaveDe(t), { pct: Number(t.value) }); else renderizarPainelCorte(); } else if (d.propGiro !== undefined || d.propGraus !== undefined) { cancelAnimationFrame(quadro); ajustarParte(chaveDe(t), { graus: [Number(d.propGiro ?? d.propGraus), Number(t.value)] }); } else if (d.propJuntos !== undefined) mudarJuntos(t.checked);
    else if (d.propNoar !== undefined) mudarNoAr(t.checked);
  });
}
