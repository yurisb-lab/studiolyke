// Seção: pôr algo na superfície da peça (texto, argola, furo, carimbo). O toque escolhe o lugar, o desenho aparece
// na peça acompanhando a curva, e "Pôr" faz tudo num passo só do histórico. O lápis do passo
// abre o mesmo painel, para mudar depois.

import * as armazenamento from '../../base/armazenamento.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento, numFilamentos, todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import * as sel from '../nucleo/selecao.js';
import { eixosDaFace, normalEmVolta, normalDoTriangulo, retalho, pousar, raioDosContornos } from '../nucleo/superficie.js';
import { lugarDaArgola, linhasDaArgola, medirFuro, linhasDoFuro } from '../nucleo/argola.js';
import { faceDaMesa, lugarDoCarimbo, arrumacoes } from '../nucleo/carimbo.js';
import { htmlColocar, htmlFimColocar, htmlBarraColocar } from '../ui/painel-colocar.js';
import { TEXTO, CARIMBO } from '../padroes.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { renderizarPainelCorte, objetoDoTriangulo } from './corte.js';
import { renderizarPainelSelecao } from './selecao.js';
import { executarPesada, segundos } from './recortar.js';
import { ocultosNaMalha } from './organizar.js';
import { editarPasso } from './historico.js';
import { letrasProntas } from './letras.js';
import { mostrarFerramenta, soltarModos, fecharAnalises } from './abas.js';

const COBRE = 0.02; // parte das letras que pode cair fora da face

let vez = 0; // a última prévia pedida (as letras chegam depois)
let espera = 0;

/** O modelo mudou por fora (desfazer, outra ferramenta): o lugar tocado não vale mais. */
export function colocarValido() {
  const s = estado.colocar;
  if (!s.ativo) return false;
  const m = estado.malha;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharColocar({ redesenhar: false }); return false; }
  if (!s.aplicando && s.ponto && m.indices.length !== s.nInd) largarPonto();
  return true;
}

function largarPonto() {
  Object.assign(estado.colocar, { ponto: null, normal: null, triangulo: -1, contornos: null, situacao: 'sem-lugar', aviso: '', editando: null, objeto: -1, perto: null, lugar: null });
  visualizador.limparCorte();
}

const opcoes = () => estado.colocar.opcoes[estado.colocar.modo];

/** Os filamentos do AMS (os 4, mesmo que o modelo use menos). */
const filamentosDaTela = (m) => Array.from({ length: Math.min(16, numFilamentos(m)) }, (_, i) => ({ n: i + 1, rotulo: rotuloFilamento(m, i + 1) }));

export function renderizarColocar(el) {
  const m = estado.malha, s = estado.colocar;
  if (!m) return;
  const corDaPeca = () => { const p = s.triangulo >= 0 ? parteDoTriangulo(s.triangulo) : todasAsPartes(m)[0]; return p ? filamentoDaParte(p.parte, p.objeto) : 1; };
  if (!el.querySelector('#colocar-corpo') || el.dataset.colocar !== `${s.modo} ${s.editando}`) {
    el.innerHTML = `<div id="colocar-corpo"></div><div id="colocar-fim">${htmlFimColocar(s)}</div>`;
    el.dataset.colocar = `${s.modo} ${s.editando}`;
  }
  // quem está escrevendo não perde o cursor
  const corpo = $('colocar-corpo'), foco = document.activeElement;
  if (!(corpo.contains(foco) && foco.type === 'text')) {
    const html = htmlColocar({ colocar: s, filamentos: filamentosDaTela(m), corDe: (n) => corDoFilamento(m, n || corDaPeca()) });
    if (corpo._html !== html) { corpo.innerHTML = html; corpo._html = html; }
  }
  const fim = $('colocar-fim'), aviso = $('colocar-aviso');
  aviso.hidden = !s.aviso;
  if (aviso.textContent !== s.aviso) aviso.textContent = s.aviso;
  fim.querySelector('[data-colocar-caber]').hidden = s.modo !== 'texto' || s.situacao !== 'nao-cabe';
  fim.querySelector('[data-colocar-fazer]').disabled = s.situacao !== 'pronto';
}

export function renderizarBarraColocar(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraColocar(estado.colocar);
}

const parteDoTriangulo = (t) => todasAsPartes(estado.malha).find(({ parte: p }) => t >= p.primeiroTriangulo && t < p.primeiroTriangulo + p.numTriangulos);

/** Abre a ferramenta. O próximo toque na peça escolhe o lugar. */
export function abrirColocar(modo = 'texto') {
  const m = estado.malha, s = estado.colocar;
  if (!m || estado.ocupado) return false;
  if (s.ativo && s.modo === modo) return true;
  soltarModos();
  fecharAnalises('', { redesenhar: false });
  Object.assign(s, { ativo: true, modo, aplicando: false });
  largarPonto();
  const o = opcoes();
  if (o.filamento === null) {
    // uma cor que ainda não está na peça; se todas estão, uma que não seja a do corpo
    const corpo = new Set(todasAsPartes(m).map(({ parte, objeto }) => filamentoDaParte(parte, objeto)));
    const pintadas = new Set((m.pinturaCor && m.pinturaCor.resumo && m.pinturaCor.resumo.estados) || []), livre = [1, 2, 3, 4].filter((n) => !corpo.has(n));
    o.filamento = livre.find((n) => !pintadas.has(n)) || livre[0] || 0;
  }
  visualizador.modoLaco(false);
  renderizarPainelSelecao(); // (a barrinha dela sai da frente)
  renderizarPainelCorte();
  if (modo === 'carimbo') atualizarPrevia().then(verEmbaixo); // (não precisa de toque: o app acha o lugar)
  return true;
}

/** O fundo das letras gravadas tem a cor da face: o contorno fica à mostra um pouco, para conferir. */
function mostrarContorno(linhas, centro) {
  visualizador.mostrarCorte({ planos: [], segmentos: linhas, centro, tamanho: Math.hypot(...estado.caixa.tamanho), alca: false });
  const este = visualizador.corte;
  setTimeout(() => { if (este && visualizador.corte === este) visualizador.limparCorte(); }, 8000);
}

/** Leva a câmera para baixo da peça, de frente para o carimbo. */
function verEmbaixo() {
  const s = estado.colocar;
  if (!s.ativo || s.modo !== 'carimbo' || !s.lugar) return;
  const { caixa } = s.lugar;
  visualizador.enquadrarCaixa(caixa[0], caixa[1], { lado: [0, 0.06, -1], animar: true });
}

export function fecharColocar({ redesenhar = true } = {}) {
  const s = estado.colocar;
  if (!s.ativo) return;
  vez++;
  clearTimeout(espera);
  largarPonto();
  s.ativo = false;
  if (redesenhar) { renderizarPainelSelecao(); renderizarPainelCorte(); }
}

/** Toque na peça: o lugar do desenho. Devolve true quando o toque é desta ferramenta. */
export function tocarNoColocar({ x, y }) {
  const s = estado.colocar, m = estado.malha;
  if (!s.ativo || !m || estado.ocupado) return false;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (a) porNoPonto(a.ponto, a.triangulo);
  return true;
}

/** Põe o desenho num ponto da peça (mm) que está no triângulo t. */
export function porNoPonto(ponto, t) {
  const s = estado.colocar, m = estado.malha, { parte } = parteDoTriangulo(t), o = opcoes();
  if (s.modo === 'carimbo') {
    // a peça tocada; se o toque foi na face de baixo, o lugar também
    const io = objetoDoTriangulo(t), n = normalDoTriangulo(m, t), outra = io !== s.objeto;
    Object.assign(s, { objeto: io, perto: n[2] < -0.95 * Math.hypot(...n) ? ponto.slice(0, 2) : null, nInd: m.indices.length });
    return atualizarPrevia().then((ok) => { if (outra) verEmbaixo(); return ok; });
  }
  const faixa = [parte.primeiroTriangulo, parte.primeiroTriangulo + parte.numTriangulos];
  // para onde a face olha: a média de um pedaço do tamanho do desenho
  const normal = normalEmVolta(m, t, ponto, Math.max(1.5, Math.min(6, (o.altura || o.furo * 1.5) * 0.6)), faixa);
  Object.assign(s, { ponto, normal, triangulo: t, faixa, nInd: m.indices.length });
  if (s.modo === 'texto' && !o.texto.trim() && modoGaveta()) paineis.abrir();
  return atualizarPrevia();
}

/** Refaz o desenho na peça com as opções de agora. */
export async function atualizarPrevia() {
  const s = estado.colocar, minha = ++vez;
  let r;
  try {
    r = await MODOS[s.modo].previa(() => minha === vez && s.ativo && !!estado.malha);
  } catch (e) {
    if (minha !== vez) return false;
    r = { situacao: 'erro', aviso: `Não consegui preparar o desenho (${e.message}). Confira a internet e tente de novo.` };
  }
  if (minha !== vez || !s.ativo || !estado.malha) return false;
  Object.assign(s, { situacao: r.situacao, aviso: r.aviso || '' });
  if (r.linhas && r.linhas.length) {
    const cx = estado.caixa;
    visualizador.mostrarCorte({ planos: [], segmentos: r.linhas, centro: s.ponto, tamanho: Math.hypot(...cx.tamanho), alca: false });
  } else visualizador.limparCorte();
  renderizarPainelCorte();
  return s.situacao === 'pronto';
}

/**
 * O que muda de uma ferramenta para a outra. previa(vale): { situacao, aviso, linhas };
 * params(): a receita; deReceita(p): as opções do painel; fazendo e pronto(info): os textos.
 */
const MODOS = {
  texto: {
    tipo: 'texto', fazendo: 'Pondo o texto na peça…', pronto: () => 'Texto pronto',
    async previa(vale) {
      const s = estado.colocar, o = opcoes(), letras = await letrasProntas(o.texto, o.fonte, o.altura);
      if (!vale()) return {};
      const aviso = letras.faltam.length ? faltam(letras.faltam) : '';
      Object.assign(s, { contornos: letras.contornos, escrito: letras.texto });
      if (!s.ponto) return { situacao: 'sem-lugar', aviso };
      if (!letras.contornos.length) return { situacao: 'vazio', aviso };
      const { linhas, fora } = pousoEm(letras.contornos, eixosDaFace(s.normal, o.giro));
      if (fora > COBRE) return { situacao: 'nao-cabe', linhas, aviso: 'Um pedaço das letras cai fora desta face. Diminua a altura, gire ou toque em outro ponto.' };
      return { situacao: 'pronto', linhas, aviso: aviso || (letras.finas ? 'Tem traço fino demais para o bico de 0,4 mm: aumente a altura ou troque a letra.' : '') };
    },
    params() {
      const s = estado.colocar, o = opcoes(), gravado = o.jeito === 'gravado';
      return { giro: o.giro, contornos: s.contornos, modo: o.jeito, relevo: gravado ? o.fundo : o.relevo, filamento: o.filamento || 0, texto: s.escrito, fonte: o.fonte, altura: o.altura };
    },
    deReceita: (p) => ({ texto: p.texto, fonte: p.fonte || TEXTO.fonte, altura: p.altura || TEXTO.altura, giro: p.giro || 0, jeito: p.modo === 'gravado' ? 'gravado' : 'saltado', filamento: p.filamento || 0, [p.modo === 'gravado' ? 'fundo' : 'relevo']: p.relevo }),
  },
  argola: {
    tipo: 'argola', fazendo: 'Fazendo…', pronto: (i) => (i.modo === 'furo' ? 'Furo pronto' : 'Argola pronta'),
    async previa() {
      const s = estado.colocar, o = opcoes(), m = estado.malha;
      if (!s.ponto) return { situacao: 'sem-lugar' };
      const p = { ...o, ponto: s.ponto, normal: s.normal };
      if (o.jeito === 'furo') {
        const f = medirFuro(m, p, s.faixa), linhas = f.fundo > 0 ? linhasDoFuro(f, s.ponto) : null;
        if (f.fora && s.editando == null) return { situacao: 'nao-cabe', linhas, aviso: 'Precisa sobrar 1,2 mm de parede em volta do furo. Toque mais para dentro ou diminua o furo.' };
        return { situacao: 'pronto', linhas, aviso: f.espessura > FURO_LONGO ? `O furo atravessa ${Math.round(f.espessura)} mm da peça.` : '' };
      }
      const ob = m.objetos[objetoDoTriangulo(s.triangulo)], l = lugarDaArgola(m, p, [ob.primeiroTriangulo, ob.primeiroTriangulo + ob.numTriangulos]);
      return { situacao: 'pronto', linhas: linhasDaArgola(l), aviso: l.noAr ? 'Aqui a argola fica no ar e vai precisar de suporte. Ponha mais perto da mesa ou gire 90°.' : '' };
    },
    params() { const o = opcoes(); return { giro: o.giro, modo: o.jeito, furo: o.furo, parede: o.parede, espessura: o.espessura, filamento: o.filamento || 0 }; },
    deReceita: (p) => ({ giro: p.giro || 0, jeito: p.modo, furo: p.furo, parede: p.parede, espessura: p.espessura, filamento: p.filamento || 0 }),
  },
  carimbo: {
    tipo: 'texto', fazendo: 'Carimbando…', pronto: () => 'Carimbo pronto',
    async previa(vale) {
      const s = estado.colocar, o = opcoes(), m = estado.malha, jeitos = arrumacoes([o.nome, o.contato]);
      const letras = await Promise.all(jeitos.map((l) => letrasProntas(l, o.fonte, CARIMBO.alturaMax)));
      if (!vale()) return {};
      const semLugar = (aviso, situacao = 'sem-lugar') => { Object.assign(s, { ponto: null, lugar: null }); return { situacao, aviso }; };
      if (!letras.length || !letras[0].contornos.length) return semLugar('', 'vazio');
      // a peça tocada, ou a que tem mais área na mesa. Mudando um carimbo já feito, o sulco dele conta como face
      const fundo = s.editando != null ? s.fundoFeito + 0.05 : 0, faces = (s.objeto >= 0 ? [m.objetos[s.objeto]] : m.objetos).map((ob) => faceDaMesa(m, ob, fundo)).filter(Boolean);
      const face = faces.sort((a, b) => b.area - a.area)[0];
      const l = face && lugarDoCarimbo(m, face, letras.map((x) => x.contornos), { base: CARIMBO.alturaMax, maior: o.altura, menor: CARIMBO.alturaMin, perto: s.perto });
      if (!l) return semLugar(`Não cabe embaixo desta peça, nem com letra de ${CARIMBO.alturaMin} mm. ${o.contato.trim() ? 'Tire a 2ª linha' : 'Escreva menos'} ou toque em outra peça.`);
      const caixa = [[Infinity, Infinity, face.z - 0.5], [-Infinity, -Infinity, face.z + 0.5]], { posicoes: P, indices: I } = m;
      for (const t of face.tris) for (let k = 0; k < 3; k++) for (let e = 0; e < 2; e++) { const x = P[I[t * 3 + k] * 3 + e]; caixa[0][e] = Math.min(caixa[0][e], x); caixa[1][e] = Math.max(caixa[1][e], x); }
      Object.assign(s, { objeto: m.objetos.indexOf(face.objeto), ponto: l.ponto, normal: [0, 0, -1], contornos: l.contornos, escrito: letras[0].texto, triangulo: face.tris[0], nInd: I.length, lugar: { ...l, caixa } });
      const { linhas } = pousar(l.contornos, l.ponto, eixosDaFace(s.normal, l.giro), () => 0), faltaram = letras[0].faltam;
      return { situacao: 'pronto', linhas, aviso: faltaram.length ? faltam(faltaram) : `Letras de ${l.altura.toLocaleString('pt-BR')} mm.` };
    },
    params() {
      const s = estado.colocar, o = opcoes();
      return { giro: s.lugar.giro, contornos: s.contornos, modo: 'gravado', relevo: o.fundo, filamento: 0, texto: s.escrito, fonte: o.fonte, altura: o.altura, carimbo: true, linhas: [o.nome, o.contato] };
    },
    deReceita: (p) => ({ nome: p.linhas[0], contato: p.linhas[1] || '', fonte: p.fonte || CARIMBO.fonte, altura: p.altura || CARIMBO.altura, fundo: p.relevo }),
  },
};
const FURO_LONGO = 15; // mm

const faltam = (l) => `Esta letra não tem ${l.length > 1 ? 'os sinais' : 'o sinal'} ${l.join(' ')}. Troque a letra ou tire do texto.`;

/** As letras pousadas na superfície: { linhas, fora (parte que caiu fora da face, 0 a 1) }. */
function pousoEm(contornos, E) {
  const s = estado.colocar, ret = retalho(estado.malha, s.triangulo, s.ponto, E, raioDosContornos(contornos), s.faixa, 1, s.editando != null);
  return pousar(contornos, s.ponto, E, ret.altura);
}

/** "Diminuir até caber": a maior altura (de meio em meio mm) que cabe inteira ali. */
export async function fazerCaber() {
  const s = estado.colocar, o = opcoes();
  if (!s.ponto || !s.contornos || !s.contornos.length) return false;
  const E = eixosDaFace(s.normal, o.giro), base = s.contornos, h0 = o.altura;
  for (let h = Math.ceil(h0 * 2 - 1) / 2; h >= TEXTO.alturaMin; h -= 0.5) {
    const k = h / h0;
    if (pousoEm(base.map((l) => l.map((x) => x * k)), E).fora <= COBRE) { o.altura = h; return atualizarPrevia(); }
  }
  avisar(`Nem com ${TEXTO.alturaMin} mm de altura cabe ali. Toque num lugar maior ou use menos letras.`, 'aviso', 6000);
  return false;
}

/** Muda uma opção e refaz o desenho (junta as mudanças seguidas de quem está digitando). */
export function mudarColocar(novas, { agora = true } = {}) {
  const s = estado.colocar;
  if (!s.ativo) return null;
  Object.assign(opcoes(), novas);
  if (s.modo === 'carimbo' && s.editando == null) armazenamento.gravar('preferencias', 'opcoesCarimbo', { ...opcoes() }).catch(() => {});
  clearTimeout(espera);
  if (agora) return atualizarPrevia();
  espera = setTimeout(atualizarPrevia, 250);
  return null;
}

/** A receita do que está na tela. */
function receita() {
  const s = estado.colocar, d = MODOS[s.modo];
  return { tipo: d.tipo, params: { ponto: s.ponto, normal: s.normal, nome: parteDoTriangulo(s.triangulo).objeto.nome, ...d.params() } };
}

/** "Pôr o texto": um passo do histórico (ou o passo editado, refeito). */
export async function aplicarColocar() {
  const s = estado.colocar;
  if (!colocarValido() || estado.ocupado || s.aplicando) return null;
  if (!(await atualizarPrevia())) { if (s.aviso) avisar(s.aviso, 'aviso', 6000); return null; }
  const r = receita(), editando = s.editando, d = MODOS[s.modo], contorno = r.params.carimbo && [pousar(s.contornos, s.ponto, eixosDaFace(s.normal, s.lugar.giro), () => 0).linhas, s.ponto];
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  if (editando != null) {
    s.aplicando = true;
    const ok = await editarPasso(editando, r.params).finally(() => { s.aplicando = false; });
    if (ok) { fecharColocar(); if (contorno) mostrarContorno(...contorno); }
    return ok ? { info: r.params } : null;
  }
  s.aplicando = true;
  const f = await executarPesada(r.tipo, r.params, d.fazendo).finally(() => { s.aplicando = false; });
  if (!f) return null;
  if (f.erro) {
    avisar(f.erro, 'erro', 0);
    await atualizarPrevia();
    return f;
  }
  fecharColocar();
  if (contorno) mostrarContorno(...contorno);
  avisar(`${d.pronto(f.info)} em ${segundos(f.segundos)} s. Ctrl+Z desfaz, e o lápis do Histórico muda depois.`, 'ok', 7000);
  for (const a of f.info.avisos) avisar(a, 'aviso', 9000);
  return f;
}

/** O triângulo da face no lugar do passo, sem parar nas letras que o próprio passo pôs por cima (−1: não achei). */
function trianguloDoLugar(ponto, normal) {
  const m = estado.malha, ignorar = new Uint8Array(m.indices.length / 3), de = ponto.map((x, e) => x + 6 * normal[e]), para = normal.map((x) => -x);
  let melhor = 3, achou = -1;
  for (let i = 0; i < 8; i++) {
    const a = sel.raioNaMalha(m, de, para, ignorar);
    if (!a || a.distancia > 9) break;
    const d = Math.abs(a.distancia - 6), { parte: p } = parteDoTriangulo(a.triangulo);
    if (d < melhor) { melhor = d; achou = a.triangulo; }
    ignorar.fill(1, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos);
  }
  return achou;
}

/** O lápis do histórico: abre o painel com o que está no passo i. Devolve false se o passo não é daqui. */
export function editarNoColocar(i) {
  const passo = estado.historico.passos[i];
  const modo = passo && (passo.params.carimbo ? 'carimbo' : Object.keys(MODOS).find((k) => MODOS[k].tipo === passo.tipo));
  if (!modo || !estado.malha || estado.ocupado) return false;
  const p = passo.params, s = estado.colocar;
  fecharColocar({ redesenhar: false });
  if (!abrirColocar(modo)) return false;
  Object.assign(opcoes(), MODOS[modo].deReceita(p));
  // o triângulo do lugar, na peça de agora
  const t = trianguloDoLugar(p.ponto, p.normal);
  if (t < 0) { avisar('O lugar deste passo não está mais na peça.', 'aviso', 5000); fecharColocar(); return true; }
  const { parte } = parteDoTriangulo(t);
  Object.assign(s, { ponto: p.ponto, normal: p.normal, triangulo: t, faixa: [parte.primeiroTriangulo, parte.primeiroTriangulo + parte.numTriangulos], nInd: estado.malha.indices.length, editando: i });
  if (modo === 'carimbo') Object.assign(s, { objeto: objetoDoTriangulo(t), perto: p.ponto.slice(0, 2), fundoFeito: p.relevo });
  mostrarFerramenta(modo);
  atualizarPrevia().then(verEmbaixo);
  return true;
}

// --- ligar ------------------------------------------------------------------------

export function ligarColocar() {
  $('conteudo-corte').addEventListener('click', (e) => { const b = e.target.closest('[data-ferramenta-abrir]'); if (b) abrirColocar(b.dataset.ferramentaAbrir); });
  const clicar = (e) => {
    const b = e.target.closest('[data-colocar-fazer], [data-colocar-sair], [data-colocar-girar], [data-colocar-escolha], [data-colocar-caber], [data-colocar-opcoes]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.colocarFazer !== undefined) aplicarColocar();
    else if (d.colocarSair !== undefined) fecharColocar();
    else if (d.colocarOpcoes !== undefined) paineis.abrir();
    else if (d.colocarCaber !== undefined) fazerCaber();
    else if (d.colocarGirar) mudarColocar({ giro: ((opcoes().giro + Number(d.colocarGirar) + 540) % 360) - 180 });
    else mudarColocar({ [d.colocarEscolha]: d.valor });
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);
  $('conteudo-corte').addEventListener('input', (e) => { const t = e.target; if (t.type === 'text' && t.dataset.colocar) mudarColocar({ [t.dataset.colocar]: t.value }, { agora: false }); });
  $('conteudo-corte').addEventListener('change', (e) => {
    const t = e.target, k = t.dataset.colocar;
    if (!k) return;
    if (t.type === 'text' || k === 'fonte') { mudarColocar({ [k]: t.value }); return; }
    const v = Number(String(t.value).replace(',', '.'));
    if (!Number.isFinite(v) || (t.type === 'number' && t.value === '')) { renderizarPainelCorte(); return; }
    mudarColocar({ [k]: t.type === 'number' ? Math.min(Number(t.max), Math.max(Number(t.min), v)) : v });
  });
}
