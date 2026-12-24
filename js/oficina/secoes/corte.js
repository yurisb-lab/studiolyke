// Seção: corte com plano, pinos e pôr de pé.

import * as armazenamento from '../../base/armazenamento.js';
import * as sel from '../nucleo/selecao.js';
import * as corte from '../nucleo/corte.js';
import { analisarDesenhoDaSola, dadosDaSola, desenharSola, mudarSola, receitaDaSola } from './sola.js';
import { renderizarCorte, renderizarBarraCorte } from '../ui/painel-corte.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { contextoSelecao, renderizarPainelSelecao, desenhaNaPeca } from './selecao.js';
import { segundos, executarPesada } from './recortar.js';
import { ligarModoPecas } from './pecas.js';
import { ocultosNaMalha, ligarMedida } from './organizar.js';
import { BISCOITO_PADRAO, TALA_PADRAO } from '../padroes.js';
import { dadosDaFolga, perfilDoCorte, ligarFolga } from './folga.js';
import { transferiveis } from '../../base/malha.js';
import { executar } from '../tarefas.js';
import { mostrarProgresso, esconderProgresso } from './abrir.js';
import { mostrarModelo, telaParaMostrar, aparencia, atualizarBotoes } from './exportar.js';
import { recuperarModelo } from './historico.js';
import { mostrarDestaque } from './selecao.js';
import { ligarTinta } from './tinta.js';
import { corSimples } from '../../base/pintura.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';
import { dividirParaCaber, divisaoAtiva, mostrarPreviaDivisao, limparPreviaDivisao, paramsDaDivisao, girarParaCaber, replanejarSeAtiva } from './dividir.js';
import { automaticoValido, renderizarAutomatico } from './automatico.js';
import { encontrosValidos, renderizarEncontros } from './encontros.js';
import { detalhesValidos, renderizarDetalhes } from './detalhes.js';
import { marchetariaValida, renderizarMarchetaria } from './marchetaria.js';
import { riscarValido, renderizarRiscar, renderizarBarraRiscar } from './riscar.js';
import { colocarValido, renderizarColocar, renderizarBarraColocar } from './colocar.js';
import { faixasValidas, renderizarFaixas } from './faixas.js';
import { bonecoValido, renderizarBoneco, renderizarBarraBoneco, usarMarcacao } from './boneco.js';
import { gruposDeMontagem, atualizarMontagem, verMontada, montagemDepoisDeMudarModelo } from './montagem.js';
import { escolherFatia, mudarFatia, abrirFatiaDeTeste } from './fatia.js';
import { ESPESSURA_MIN, ESPESSURA_MAX } from '../nucleo/fatia.js';
import { preparoValido, renderizarPreparar } from './preparar.js';
import { sincronizar, fecharAnalises } from './abas.js';

// --- corte (etapa 1.7) ------------------------------------------------------------

export const EIXO_VETOR = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const emLista = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] || '');
export const numero = (v) => Number(String(v).replace(',', '.'));
export const limitar = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));

export function renderizarPainelCorte() {
  sincronizar();
  const dados = {
    corte: estado.corte,
    sola: dadosDaSola(),
    objetos: estado.malha ? estado.malha.objetos.map((o) => o.nome) : [],
    temModelo: !!estado.malha,
    folga: estado.folgas ? dadosDaFolga() : null,
    montagem: gruposDeMontagem(estado.malha),
    verMontada: estado.montagem.ver,
    fatia: estado.montagem.fatia,
  };
  const el = $('conteudo-corte');
  // não redesenha enquanto a pessoa digita o comando
  const foco = document.activeElement;
  const digitando = el.contains(foco) && foco.type === 'text';
  // uma análise aberta toma o lugar das opções do corte, e só aparece na ferramenta dela
  const analise = colocarValido() ? 'colocar' : riscarValido() ? 'curva' : encontrosValidos() ? 'encontros' : bonecoValido() ? 'boneco' : faixasValidas() ? 'faixas' : detalhesValidos() ? 'detalhe' : marchetariaValida() ? 'marchetaria' : automaticoValido() ? 'auto' : preparoValido() ? 'preparar' : '';
  if (analise) {
    el.dataset.f = analise === 'boneco' ? estado.boneco.modo : analise === 'colocar' ? estado.colocar.modo : analise;
    const desenhar = { colocar: renderizarColocar, curva: renderizarRiscar, encontros: renderizarEncontros, boneco: renderizarBoneco, faixas: renderizarFaixas, detalhe: renderizarDetalhes, marchetaria: renderizarMarchetaria, auto: renderizarAutomatico, preparar: renderizarPreparar }[analise];
    if ((!digitando || analise === 'colocar') && (analise !== 'boneco' || !estado.boneco.analise || estado.boneco.rep)) desenhar(el);
    if (analise === 'boneco') renderizarBarraBoneco($('barra-corte')); else if (analise === 'colocar') renderizarBarraColocar($('barra-corte')); else if (analise === 'curva') renderizarBarraRiscar($('barra-corte')); else renderizarBarraCorte($('barra-corte'), dados);
    return;
  }
  delete el.dataset.f;
  if (!digitando) {
    renderizarCorte(el, dados);
    desenharSola();
  }
  renderizarBarraCorte($('barra-corte'), dados);
  if (estado.corte.ativo) $('barra-selecao').hidden = true;
}

/** Caixa da peça a cortar (ou de todas). */
export function caixaAlvoCorte() {
  const c = estado.corte;
  return corte.caixaDeObjetos(estado.malha, c.objeto == null ? null : [c.objeto]);
}

export function objetoDoTriangulo(t) {
  const os = estado.malha.objetos;
  for (let i = 0; i < os.length; i++) if (t >= os[i].primeiroTriangulo && t < os[i].primeiroTriangulo + os[i].numTriangulos) return i;
  return null;
}

export function normalDoTriangulo(t) {
  const p = estado.malha.posicoes, idx = estado.malha.indices;
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
  try { return corte.normalizar([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); } catch { return [0, 0, 1]; }
}

export function ligarModoCorte(modo = 'plano') {
  const c = estado.corte;
  if (!estado.malha) return;
  if (estado.pecas.ativo) ligarModoPecas(false);
  if (estado.medida.ativo) ligarMedida(false);
  if (estado.tinta.ativo) ligarTinta(false);
  fecharAnalises('', { redesenhar: false });
  c.ativo = true;
  c.modo = modo;
  visualizador.modoLaco(false);
  if (modo === 'pe') prepararPe();
  atualizarPreviaCorte();
  renderizarPainelSelecao();
}

export function sairDoCorte() {
  const c = estado.corte;
  Object.assign(c, { ativo: false, plano: null, planos: null, apoio: null, sola: null, secao: null, avisos: [], faixa: null, textoComando: '', sugestoes: null, marcadas: [], limite: null, separar: null, divisao: null });
  visualizador.limparCorte();
  limparPreviaDivisao();
  atualizarMontagem();
  visualizador.modoLaco(desenhaNaPeca());
  renderizarPainelCorte();
  renderizarPainelSelecao();
}

/** O modelo mudou (corte, desfazer, abrir): o plano e o objeto não valem mais. */
export function corteDepoisDeMudarModelo(novo) {
  const c = estado.corte;
  Object.assign(c, { plano: null, planos: null, apoio: null, sola: null, secao: null, avisos: [], objeto: null, faixa: null, textoComando: '', sugestoes: null, marcadas: [], limite: null, separar: null, divisao: null });
  if (novo) c.ativo = false;
  visualizador.limparCorte();
  limparPreviaDivisao();
  montagemDepoisDeMudarModelo();
  atualizarMontagem();
  if (!c.ativo) visualizador.modoLaco(desenhaNaPeca());
}

/** Toque na peça no modo corte: põe o plano ali (ou escolhe a peça do pôr de pé). */
export function tocarNoCorte({ x, y }) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  const { origem, direcao } = visualizador.raio(x, y);
  const acerto = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!acerto) return false;
  const c = estado.corte;
  c.objeto = objetoDoTriangulo(acerto.triangulo);
  if (c.modo === 'pe') {
    analisarPe();
    return true;
  }
  c.normalFace = normalDoTriangulo(acerto.triangulo);
  let normal = EIXO_VETOR[c.eixo];
  if (c.eixo === 'face') normal = c.normalFace;
  else if (c.eixo === 'livre') normal = c.plano ? c.plano.normal : (c.eixo = 'z', EIXO_VETOR.z);
  c.plano = { origem: acerto.ponto, normal: [...normal] };
  c.planos = null;
  c.textoComando = '';
  c.limite = null;
  c.separar = null;
  c.deRecorte = null;
  c.marcadas = [];
  atualizarPreviaCorte();
  return true;
}

export function mudarEixoCorte(e) {
  const c = estado.corte;
  if (!c.ativo) ligarModoCorte('plano');
  if (e === 'face' && !c.normalFace) {
    avisar('Toque na peça: o plano se alinha com a face tocada.', 'info', 3500);
    c.eixo = 'face';
    renderizarPainelCorte();
    return;
  }
  c.eixo = e;
  if (c.plano) c.plano = { ...c.plano, normal: [...(e === 'face' ? c.normalFace : EIXO_VETOR[e])] };
  limiteNoPlano();
  atualizarPreviaCorte();
}

/** Gira o plano 90° (Z → X → Y → Z; inclinado: em volta do eixo de pé). */
export function girarCorte() {
  const c = estado.corte;
  if (!c.plano) return;
  const ordem = { z: 'x', x: 'y', y: 'z' };
  if (ordem[c.eixo]) { mudarEixoCorte(ordem[c.eixo]); return; }
  const n = c.plano.normal;
  const e = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const nova = corte.normalizar([n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]);
  c.plano = { ...c.plano, normal: nova };
  c.eixo = corte.eixoDaNormal(nova) || 'livre';
  limiteNoPlano();
  atualizarPreviaCorte();
}

export function moverPlano(mm, { painel = true, agendar = false } = {}) {
  const c = estado.corte;
  if (!c.plano || !Number.isFinite(mm)) return;
  const n = corte.normalizar(c.plano.normal);
  const o = c.plano.origem;
  c.plano = { ...c.plano, origem: [o[0] + n[0] * mm, o[1] + n[1] * mm, o[2] + n[2] * mm] };
  limiteNoPlano();
  if (agendar) agendarPreviaCorte(painel); else atualizarPreviaCorte({ painel });
}

export function definirValorCorte(v, opcoes = {}) {
  if (!Number.isFinite(v)) return;
  moverPlano(v - estado.corte.valor, opcoes);
}

export function mudarOpcaoCorte(novas) {
  Object.assign(estado.corte.opcoes, novas);
  const { corteManual, folga, ...guardar } = estado.corte.opcoes;
  armazenamento.gravar('preferencias', 'opcoesCorte', guardar).catch(() => {});
  renderizarPainelCorte();
}

export let previaPendente = 0, previaComPainel = false;
export function agendarPreviaCorte(painel = true) {
  previaComPainel = previaComPainel || painel;
  if (previaPendente) return;
  previaPendente = requestAnimationFrame(() => {
    previaPendente = 0;
    const p = previaComPainel;
    previaComPainel = false;
    atualizarPreviaCorte({ painel: p });
  });
}

/** Mostra o plano, o contorno do corte e os avisos (prévia ao vivo, na malha completa). */
export function atualizarPreviaCorte({ painel = true } = {}) {
  const c = estado.corte, m = estado.malha;
  if (!c.ativo || !m) {
    visualizador.limparCorte();
    limparPreviaDivisao();
    atualizarMontagem();
    if (painel) renderizarPainelCorte();
    return;
  }
  // caber na A1 (2.4a): a prévia da divisão, enquanto os planos na tela forem os dela
  const d = c.modo === 'plano' ? divisaoAtiva() : null;
  if (!d) {
    c.divisao = null;
    limparPreviaDivisao();
  } else if (!d.cabe) {
    c.secao = null;
    c.avisos = d.avisos;
    mostrarPreviaDivisao(d);
    atualizarMontagem();
    if (painel) renderizarPainelCorte();
    else renderizarBarraCorte($('barra-corte'), { corte: c, objetos: [], temModelo: true, montagem: gruposDeMontagem(estado.malha), verMontada: estado.montagem.ver });
    return;
  }
  const cx = caixaAlvoCorte() || corte.caixaDeObjetos(m, null);
  if (!cx) return;
  const tamanho = Math.hypot(...cx.tamanho) * 1.1;
  const objetos = c.objeto == null ? null : [c.objeto];
  if (c.modo === 'pe') {
    const a = c.apoio;
    if (a) visualizador.mostrarCorte({ planos: [{ origem: a.origem, normal: a.normal }], centro: cx.centro, tamanho, segmentos: a.contorno, face: a.face, alca: false });
    else visualizador.limparCorte();
  } else if (c.planos && c.planos.length) {
    let total = 0;
    const secoes = c.planos.map((pl) => { const s = corte.secao(m, pl, { objetos }); total += s.segmentos.length; return s; });
    const segs = new Float32Array(total);
    let k = 0;
    for (const s of secoes) { segs.set(s.segmentos, k); k += s.segmentos.length; }
    c.secao = null;
    c.avisos = [...new Set(secoes.flatMap((s) => corte.avisosDaSecao(s)))];
    visualizador.mostrarCorte({ planos: c.planos, centro: cx.centro, tamanho, segmentos: segs });
  } else if (c.plano) {
    const s = corte.secao(m, c.plano, { objetos, perto: c.limite && c.soContorno ? c.limite.ponto : null });
    c.secao = s;
    c.avisos = corte.avisosDaSecao(s);
    const n = corte.normalizar(c.plano.normal);
    const dot = (p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
    const base = dot(cx.min);
    c.valor = dot(c.plano.origem) - base;
    let lo = Infinity, hi = -Infinity;
    for (const x of [cx.min[0], cx.max[0]]) for (const y of [cx.min[1], cx.max[1]]) for (const z of [cx.min[2], cx.max[2]]) {
      const d = dot([x, y, z]) - base;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    c.faixa = [lo, hi];
    visualizador.mostrarCorte({ planos: [c.plano], centro: cx.centro, tamanho, segmentos: s.segmentos });
  } else {
    c.secao = null;
    c.avisos = [];
    visualizador.limparCorte();
  }
  atualizarMontagem();
  if (painel) renderizarPainelCorte();
  else {
    renderizarBarraCorte($('barra-corte'), { corte: c, objetos: [], temModelo: true, montagem: gruposDeMontagem(estado.malha), verMontada: estado.montagem.ver });
    const campo = $('corte-valor');
    if (campo && document.activeElement !== campo) campo.value = String(Math.round(c.valor * 100) / 100);
    const info = $('info-corte');
    if (info && c.secao) info.textContent = c.secao.cruzados.length ? `Seção: ${(c.secao.area / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} cm² · ${c.secao.contornos} contorno${c.secao.contornos === 1 ? '' : 's'}` : 'O plano está fora da peça.';
  }
}

/** Cortar com o plano (ou os planos do comando). Devolve o resumo ou null. */
export async function cortarAgora() {
  const c = estado.corte, m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!c.ativo || c.modo !== 'plano') {
    ligarModoCorte('plano');
    return null;
  }
  const planos = c.planos && c.planos.length ? c.planos : c.plano ? [c.plano] : null;
  if (!planos) {
    avisar('Toque na peça para pôr o plano de corte.', 'aviso');
    return null;
  }
  if (c.plano && c.secao && !c.secao.cruzados.length) {
    avisar('O plano está fora da peça: mova para dentro dela.', 'aviso');
    return null;
  }
  const o = c.opcoes;
  const cx = caixaAlvoCorte();
  // folga do perfil (2.2a): o escolhido, ou o do filamento das peças
  const pf = estado.folgas ? perfilDoCorte() : null;
  const folga = pf ? pf.perfil.folga : BISCOITO_PADRAO.folga;
  const onde = c.planos && c.planos.length ? c.textoComando : corte.nomeDoPlano(c.plano, cx);
  const divisao = divisaoAtiva();
  const emenda = ['degrau', 'andorinha'].includes(o.emenda) ? o.emenda : null;
  const conector = emenda ? 'nenhum' : o.conector;
  let params = {
    planos: planos.map((p) => ({ origem: [...p.origem], normal: [...p.normal] })),
    objetos: c.objeto == null ? null : [c.objeto],
    posicao: o.posicao === 'no-lugar' ? 'no-lugar' : 'deitada',
    biscoito: conector === 'biscoito' ? { comprimento: o.biscoitoComprimento === 'auto' ? 'auto' : Number(o.biscoitoComprimento), espessura: BISCOITO_PADRAO.espessura, quantos: o.biscoitoQuantos === 'auto' ? 'auto' : Number(o.biscoitoQuantos), folga } : null,
    pino: conector === 'pino' ? { diametro: o.pinoDiametro, comprimento: o.pinoComprimento, quantos: o.pinoQuantos === 'auto' ? 'auto' : Number(o.pinoQuantos), folga } : null,
    ...(conector === 'ima' ? { ima: { diametro: o.imaDiametro, altura: o.imaAltura, quantos: o.imaQuantos === 'auto' ? 'auto' : Number(o.imaQuantos), folga } } : {}),
    // emenda com perfil (2.5b): degrau ou rabo de andorinha, sem conector
    ...(emenda ? { emenda: { tipo: emenda, altura: o.emendaAltura === 'auto' ? 'auto' : Number(o.emendaAltura), giro: o.emendaGiro === 90 ? 90 : 0, folga } } : {}),
    // tala por fora (2.5c), com a emenda reta
    ...(!emenda && o.tala ? { tala: { espessura: TALA_PADRAO.espessura, folga } } : {}),
    ...(pf && (emenda || conector !== 'nenhum' || o.tala) ? { perfil: pf.perfil.id } : {}),
    // corte reto perto da cor (1.11c6): a cor troca exatamente no corte
    ...(c.deRecorte && planos.length === 1 && m.pinturaCor ? { faixas: true } : {}),
    // "separar isto" (2.3b): só o contorno da parte marcada
    ...(c.limite && c.soContorno && planos.length === 1 && c.objeto != null ? { limite: { ponto: [...c.limite.ponto], lado: c.limite.lado || 1 } } : {}),
    nome: c.objeto == null ? onde : `${m.objetos[c.objeto].nome} ${onde}`,
  };
  if (params.faixas) params.planos[0] = { ...params.planos[0], cores: [...c.deRecorte.cores], faixa: c.deRecorte.faixa };
  if (divisao && !divisao.cabe) params = paramsDaDivisao(divisao, params);
  const r = await executarPesada('cortar', params, divisao ? `Dividindo em ${divisao.partes.length} partes…` : planos.length > 1 ? `Cortando em ${planos.length} planos…` : 'Cortando…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não consegui cortar: ${r.erro}`, 'erro', 0);
    return null;
  }
  const info = r.info;
  const soltos = [];
  if (info.biscoitos) soltos.push(`${info.biscoitos} biscoito${info.biscoitos === 1 ? '' : 's'}`);
  if (info.pinos) soltos.push(`${info.pinos} pino${info.pinos === 1 ? '' : 's'}`);
  if (info.imas) soltos.push(`${info.imas} par${info.imas === 1 ? '' : 'es'} de furos de ímã`);
  if (info.fios) soltos.push(`${info.fios} furo${info.fios === 1 ? '' : 's'} de pino de filamento`);
  if (info.talas) soltos.push(`${info.talas} tala${info.talas === 1 ? '' : 's'}`);
  let pinos = soltos.length ? ` e ${soltos.join(' e ')}` : '';
  if (info.perfis) pinos = ` com ${params.emenda.tipo === 'andorinha' ? 'rabo de andorinha' : 'degrau'}${pinos}`;
  if (params.caber) {
    const placas = new Set(info.pecas.map((x) => x.placa).filter((x) => x != null)).size;
    avisar(`Dividido em ${segundos(r.segundos)} s: ${info.pecas.length} partes numeradas${pinos}, cada uma deitada no melhor jeito${placas > 1 ? `, em ${placas} placas` : ''}. Ctrl+Z desfaz.`, 'ok', 9000);
  } else avisar(`Cortado em ${segundos(r.segundos)} s: ${info.pecas.length} parte${info.pecas.length === 1 ? '' : 's'}${pinos}${params.posicao === 'deitada' ? (info.perfis ? ', deitadas no jeito mais firme' : ', deitadas pela face cortada') : ''}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 9000);
  renderizarPainelCorte();
  return info;
}

export function aplicarComandoCorte(texto) {
  const m = estado.malha;
  if (!m) return null;
  const c = estado.corte;
  c.comando = String(texto || '');
  // "caber na A1" (2.4a): a divisão planejada, não mais a grade de cortes iguais
  if (corte.ehComandoCaber(c.comando)) {
    dividirParaCaber();
    return { texto: 'caber na A1' };
  }
  if (c.objeto == null && m.objetos.length > 1) {
    if (!c.ativo) ligarModoCorte('plano');
    avisar('Escolha a peça (toque nela, ou em "Peça") e use o comando de novo.', 'aviso', 6000);
    renderizarPainelCorte();
    return null;
  }
  if (c.objeto == null) c.objeto = 0;
  const r = corte.interpretarComando(c.comando, caixaAlvoCorte());
  if (r.erro) {
    avisar(r.erro, 'aviso', 6000);
    renderizarPainelCorte();
    return null;
  }
  c.ativo = true;
  c.modo = 'plano';
  visualizador.modoLaco(false);
  if (r.planos.length === 1) {
    c.plano = r.planos[0];
    c.planos = null;
    c.eixo = corte.eixoDaNormal(c.plano.normal) || 'livre';
  } else {
    c.plano = null;
    c.planos = r.planos;
  }
  c.textoComando = r.texto;
  atualizarPreviaCorte();
  renderizarPainelSelecao();
  avisar(`${r.texto}: confira na tela e toque em Cortar.`, 'info', 5000);
  return r;
}

/** Recorte pela cor que não fechou: um plano reto perto da linha da cor. */
export function oferecerCorteReto(mascara) {
  const m = estado.malha;
  if (!m || !mascara) return;
  const pl = corte.planoDaSelecao(m, contextoSelecao().viz, mascara);
  if (!pl) return;
  let primeiro = 0;
  while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
  const c = estado.corte;
  // 1.11c6: o corte reto fica só no contorno da linha da cor, e a troca de cor fica
  // exatamente no corte (como no "Fatiar nas faixas"): perto dele, a cor que ondulava
  // para o outro lado vira a cor da peça de cada lado
  const ctx = contextoSelecao();
  const corDe = (t) => {
    const e = m.pinturaCor ? corSimples(m.pinturaCor, t) : 0;
    if (e > 0) return e;
    if (e < 0) return 0;
    const x = todasAsPartes(m)[ctx.parteDe[t]];
    return x ? filamentoDaParte(x.parte, x.objeto) : 0;
  };
  const linha = m.pinturaCor ? corte.coresDaLinha(m, ctx.viz, mascara, pl, corDe) : null;
  Object.assign(c, {
    plano: pl, planos: null, objeto: objetoDoTriangulo(primeiro), eixo: corte.eixoDaNormal(pl.normal) || 'livre', normalFace: pl.normal,
    limite: linha ? { ponto: linha.ponto, lado: linha.lado } : null, soContorno: !!linha, separar: null,
    deRecorte: linha ? { cores: linha.cores, faixa: linha.faixa } : null,
  });
  ligarModoCorte('plano');
  avisar(`Pus um plano de corte reto perto da linha da cor, só nesse contorno${linha ? '; a troca de cor fica exatamente no corte' : ''}. Ajuste (setas, rodinha ou arrastando a bolinha) e toque em Cortar.`, 'info', 10000);
}

// pôr de pé

export function prepararPe() {
  const c = estado.corte, m = estado.malha;
  if (c.objeto == null && m.objetos.length === 1) c.objeto = 0;
  if (c.objeto == null) {
    c.apoio = null;
    c.sola = null;
    avisar('Pôr de pé: toque na peça que vai ficar de pé.', 'info', 4000);
    return;
  }
  analisarPe({ redesenhar: false });
}

export function analisarPe({ redesenhar = true } = {}) {
  const c = estado.corte;
  if (!estado.malha || c.objeto == null) return null;
  try {
    c.apoio = corte.analisarApoio(estado.malha, c.objeto, { anguloAlvo: c.opcoes.anguloAlvo, corte: c.opcoes.corteManual });
  } catch (e) {
    console.error(e);
    c.apoio = null;
  }
  if (!c.apoio) avisar('Não consegui analisar o apoio desta peça.', 'aviso');
  analisarDesenhoDaSola();
  if (redesenhar) atualizarPreviaCorte();
  return c.apoio;
}

export async function aplicarPe() {
  const c = estado.corte, a = c.apoio;
  if (!estado.malha || !a || c.objeto == null) return null;
  const params = { objeto: c.objeto, normal: [...a.normal], corte: a.corte, nome: estado.malha.objetos[c.objeto].nome };
  const sola = receitaDaSola();
  if (sola) params.sola = sola;
  const r = await executarPesada('por-de-pe', params, 'Pondo de pé…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    return null;
  }
  sairDoCorte();
  const feito = [];
  if (r.info.inclinacao > 0.05) feito.push(`nivelou ${segundos(r.info.inclinacao)}°`);
  if (r.info.corte > 0.005) feito.push(`cortou ${segundos(r.info.corte)} mm embaixo`);
  if (r.info.areaSola > 0) feito.push('pintou o desenho da sola');
  const firme = a.angulo > 0 ? `aguenta inclinar ${segundos(a.angulo)}° sem tombar` : 'ainda tomba: use uma base';
  avisar(`De pé em ${segundos(r.segundos)} s: ${emLista(feito) || 'nada mudou'}; ${firme}. Ctrl+Z desfaz.`, 'ok', 9000);
  return r.info;
}

export function ligarCorte() {
  const el = $('conteudo-corte');
  const barra = $('barra-corte');
  const clique = (e) => {
    const b = e.target.closest('[data-fatia-emenda], [data-fatia-tamanho], [data-fatia-abrir], [data-fatia-fechar], [data-ver-montada], [data-corte-prioridade], [data-girar-caber], [data-corte-modo], [data-corte-eixo], [data-corte-mover], [data-corte-girar], [data-corte-aplicar], [data-corte-sair], [data-corte-posicao], [data-corte-pinos], [data-corte-conector], [data-corte-biscoitos], [data-corte-imas], [data-corte-ima-tamanho], [data-corte-emenda], [data-corte-emenda-girar], [data-corte-comando], [data-pe-aplicar], [data-sola-tipo], [data-sola-parte], [data-sola-filamento], [data-corte-sugerir], [data-sugestao-ajustar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.fatiaEmenda) { escolherFatia(d.fatiaEmenda); renderizarPainelCorte(); }
    else if (d.fatiaTamanho) { mudarFatia({ tamanho: d.fatiaTamanho }); renderizarPainelCorte(); }
    else if (d.fatiaFechar !== undefined) { estado.montagem.fatia = null; renderizarPainelCorte(); }
    else if (d.fatiaAbrir !== undefined) {
      if (modoGaveta()) paineis.fechar();
      abrirFatiaDeTeste();
    } else if (d.verMontada !== undefined) {
      const ligar = !estado.montagem.ver;
      if (ligar && modoGaveta()) paineis.fechar();
      const r = verMontada(ligar);
      if (ligar && !r.ligado) avisar('As partes mudaram de tamanho ou foram espelhadas depois da divisão: não dá para mostrar montada.', 'aviso', 6000);
      else if (r.ligado && r.semVolta) avisar(`${r.semVolta === 1 ? 'Uma parte mudou' : `${r.semVolta} partes mudaram`} de tamanho depois da divisão e ficou de fora da montagem.`, 'aviso', 6000);
      renderizarPainelCorte();
    } else if (d.cortePrioridade) { mudarOpcaoCorte({ prioridade: d.cortePrioridade }); replanejarSeAtiva(); }
    else if (d.girarCaber !== undefined) girarParaCaber();
    else if (d.corteSugerir !== undefined) sugerirCortesAgora();
    else if (d.sugestaoAjustar !== undefined) ajustarSugestao(Number(d.sugestaoAjustar));
    else if (d.corteModo) {
      if (estado.corte.ativo && estado.corte.modo === d.corteModo) sairDoCorte();
      else {
        if (modoGaveta()) paineis.fechar();
        ligarModoCorte(d.corteModo);
      }
    } else if (d.corteEixo) mudarEixoCorte(d.corteEixo);
    else if (d.corteMover) moverPlano(Number(d.corteMover) * (e.shiftKey ? 0.1 : 1));
    else if (d.corteGirar !== undefined) girarCorte();
    else if (d.corteAplicar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      cortarAgora();
    } else if (d.corteSair !== undefined) sairDoCorte();
    else if (d.cortePosicao) mudarOpcaoCorte({ posicao: d.cortePosicao });
    else if (d.cortePinos) mudarOpcaoCorte({ pinoQuantos: d.cortePinos });
    else if (d.corteConector) mudarOpcaoCorte({ conector: d.corteConector });
    else if (d.corteBiscoitos) mudarOpcaoCorte({ biscoitoQuantos: d.corteBiscoitos });
    else if (d.corteImas) mudarOpcaoCorte({ imaQuantos: d.corteImas });
    else if (d.corteEmenda) mudarOpcaoCorte({ emenda: d.corteEmenda });
    else if (b.hasAttribute('data-corte-emenda-girar')) mudarOpcaoCorte({ emendaGiro: estado.corte.opcoes.emendaGiro === 90 ? 0 : 90 });
    else if (d.corteImaTamanho) { const [D, H] = d.corteImaTamanho.split('x').map(Number); mudarOpcaoCorte({ imaDiametro: D, imaAltura: H }); }
    else if (d.corteComando) {
      if (modoGaveta()) paineis.fechar();
      aplicarComandoCorte(d.corteComando);
    } else if (d.solaTipo) mudarSola({ tipo: d.solaTipo, escolhido: true });
    else if (d.solaParte || d.solaFilamento) mudarSola(d.solaParte ? { parte: d.solaParte } : { filamento: Number(d.solaFilamento) });
    else if (d.peAplicar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      aplicarPe();
    }
  };
  el.addEventListener('click', clique);
  barra.addEventListener('click', clique);
  ligarFolga({ redesenhar: renderizarPainelCorte, mudarOpcao: mudarOpcaoCorte });
  el.addEventListener('change', (e) => {
    const id = e.target.id, v = e.target.value;
    const c = estado.corte;
    if (id === 'fatia-espessura') { mudarFatia({ espessura: limitar(numero(v), ESPESSURA_MIN, ESPESSURA_MAX) }); renderizarPainelCorte(); }
    else if (e.target.dataset.sugestaoMarcar !== undefined) marcarSugestao(Number(e.target.dataset.sugestaoMarcar), e.target.checked);
    else if (id === 'corte-so-contorno') mudarSoContorno(e.target.checked);
    else if (id === 'corte-so-deitadas') { mudarOpcaoCorte({ soDeitadas: e.target.checked }); replanejarSeAtiva(); }
    else if (id === 'corte-gravar-numeros') mudarOpcaoCorte({ gravarNumeros: e.target.checked });
    else if (id === 'corte-tala') mudarOpcaoCorte({ tala: e.target.checked });
    else if (id === 'corte-objeto') {
      c.objeto = v === '' ? null : Number(v);
      c.sugestoes = null; c.marcadas = []; c.limite = null; c.separar = null; c.divisao = null; c.deRecorte = null;
      if (c.modo === 'pe') analisarPe(); else atualizarPreviaCorte();
    } else if (id === 'corte-valor') definirValorCorte(numero(v));
    else if (id === 'corte-faixa') definirValorCorte(Number(v));
    else if (id === 'corte-biscoito-comprimento') mudarOpcaoCorte({ biscoitoComprimento: v.trim() === '' ? 'auto' : limitar(numero(v), 12, 40) });
    else if (id === 'corte-pino-diametro') mudarOpcaoCorte({ pinoDiametro: limitar(numero(v), 3, 12) });
    else if (id === 'corte-pino-comprimento') mudarOpcaoCorte({ pinoComprimento: limitar(numero(v), 6, 40) });
    else if (id === 'corte-ima-diametro') mudarOpcaoCorte({ imaDiametro: limitar(numero(v), 3, 20) });
    else if (id === 'corte-ima-altura') mudarOpcaoCorte({ imaAltura: limitar(numero(v), 1, 10) });
    else if (id === 'corte-emenda-altura') mudarOpcaoCorte({ emendaAltura: v.trim() === '' ? 'auto' : limitar(numero(v), 2, 12) });
    else if (id === 'corte-firmeza') { c.opcoes.anguloAlvo = limitar(Number(v), 3, 30); mudarOpcaoCorte({}); analisarPe(); }
    else if (id === 'corte-pe-mm') { c.opcoes.corteManual = v === '' ? null : limitar(numero(v), 0, 30); analisarPe(); }
  });
  el.addEventListener('input', (e) => {
    if (e.target.id === 'corte-faixa') definirValorCorte(Number(e.target.value), { painel: false, agendar: true });
    else if (e.target.id === 'corte-firmeza') $('corte-firmeza-valor').textContent = `${e.target.value}°`;
  });
  el.addEventListener('submit', (e) => {
    if (e.target.id !== 'form-comando-corte') return; // o do automático é dele (secoes/automatico.js)
    e.preventDefault();
    const campo = $('corte-comando');
    campo.blur();
    if (modoGaveta()) paineis.fechar();
    aplicarComandoCorte(campo.value);
  });

  // arrastar a alça do plano (mouse, dedo ou S Pen) e a rodinha
  const area = $('area-3d');
  const canvas = visualizador.renderer.domElement;
  let arrasto = null;
  area.addEventListener('pointerdown', (e) => {
    const c = estado.corte;
    if (!c.ativo || c.modo !== 'plano' || !c.plano || estado.ocupado || e.target !== canvas || e.button !== 0 || !e.isPrimary) return;
    const n = corte.normalizar(c.plano.normal);
    const { origem, direcao } = visualizador.raio(e.clientX, e.clientY);
    const pego = visualizador.pegarPlano(e.clientX, e.clientY, n, () => {
      const a = sel.raioNaMalha(estado.malha, origem, direcao);
      return a ? a.distancia : Infinity;
    });
    if (!pego) return;
    arrasto = { id: e.pointerId, x: e.clientX, y: e.clientY, porMm: pego.pixelsPorMm, feito: 0 };
    visualizador.controles.enabled = false;
    c.arrastou = performance.now();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  }, true);
  area.addEventListener('pointermove', (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const [px, py] = arrasto.porMm;
    const mm = ((e.clientX - arrasto.x) * px + (e.clientY - arrasto.y) * py) / (px * px + py * py);
    const passo = e.shiftKey ? 0.1 : 0.5;
    const alvo = Math.round(mm / passo) * passo;
    if (Math.abs(alvo - arrasto.feito) > 1e-9) {
      moverPlano(alvo - arrasto.feito, { painel: false, agendar: true });
      arrasto.feito = alvo;
    }
    estado.corte.arrastou = performance.now();
  }, true);
  const soltar = (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    arrasto = null;
    visualizador.controles.enabled = true;
    estado.corte.arrastou = performance.now();
    atualizarPreviaCorte();
  };
  area.addEventListener('pointerup', soltar, true);
  area.addEventListener('pointercancel', soltar, true);
  area.addEventListener('wheel', (e) => {
    const c = estado.corte;
    if (!c.ativo || c.modo !== 'plano' || !c.plano || e.ctrlKey || estado.ocupado) return;
    e.preventDefault();
    e.stopPropagation();
    const d = e.deltaY || e.deltaX;
    if (!d) return;
    moverPlano((d < 0 ? 1 : -1) * (e.shiftKey ? 0.1 : 1), { agendar: true });
  }, { capture: true, passive: false });
}

// --- sugestões de corte e "separar isto" (etapa 2.3) ------------------------------

/** O ponto do "só neste contorno" acompanha o plano (projetado nele). */
function limiteNoPlano() {
  const c = estado.corte;
  if (!c.limite || !c.plano) return;
  const n = corte.normalizar(c.plano.normal), q = c.limite.ponto, o = c.plano.origem;
  const d = (q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1] + (q[2] - o[2]) * n[2];
  c.limite = { ...c.limite, ponto: [q[0] - n[0] * d, q[1] - n[1] * d, q[2] - n[2] * d] };
}

/** Manda a malha (emprestada) ao worker para uma análise e devolve o resultado (ou null). */
export async function analisarNoWorker(dados, texto, textoErro = 'Não consegui analisar a peça', controle = null) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso(texto, 0);
  estado.malha = null;
  try {
    const extras = dados.mascara ? [dados.mascara.buffer] : [];
    const r = await executar('sugerir', { malha: m, ...dados }, [...transferiveis(m), ...extras], mostrarProgresso, controle);
    estado.malha = r.malha;
    if (!estado.tela || !estado.tela.posicoes) {
      mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
      mostrarDestaque();
    }
    if (controle && controle.cancelou) return null;
    if (r.erro) {
      avisar(`${textoErro}: ${r.erro}`, 'erro', 8000);
      return null;
    }
    return r.resultado;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) await recuperarModelo();
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Planos das sugestões marcadas → o plano (uma) ou os planos (várias) do corte. */
function aplicarMarcadas() {
  const c = estado.corte;
  const lista = (c.sugestoes || []).filter((_, i) => c.marcadas.includes(i));
  c.limite = null;
  c.separar = null;
  c.deRecorte = null;
  if (lista.length === 1) {
    c.plano = { origem: [...lista[0].plano.origem], normal: [...lista[0].plano.normal] };
    c.planos = null;
    c.eixo = corte.eixoDaNormal(c.plano.normal) || 'livre';
    c.textoComando = '';
  } else if (lista.length > 1) {
    c.plano = null;
    c.planos = lista.map((s) => ({ origem: [...s.plano.origem], normal: [...s.plano.normal] }));
    c.textoComando = `sugestões ${c.marcadas.map((i) => i + 1).join(', ')}`;
  } else {
    c.plano = null;
    c.planos = null;
    c.textoComando = '';
  }
  atualizarPreviaCorte();
}

/** Procura os pontos estreitos da peça (no worker) e mostra as sugestões. */
export async function sugerirCortesAgora() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const c = estado.corte;
  if (!c.ativo || c.modo !== 'plano') ligarModoCorte('plano');
  let objeto = c.objeto;
  if (objeto == null) {
    // sem peça escolhida: a maior
    objeto = 0;
    m.objetos.forEach((o, i) => { if (o.numTriangulos > m.objetos[objeto].numTriangulos) objeto = i; });
    if (m.objetos.length > 1) avisar(`Procurando em "${m.objetos[objeto].nome}" (a maior). Para outra, toque nela ou escolha em "Peça".`, 'info', 6000);
  }
  const r = await analisarNoWorker({ tipo: 'sugestoes', objeto }, 'Procurando os pontos estreitos…');
  if (!r) return null;
  c.objeto = objeto;
  c.sugestoes = r;
  c.marcadas = r.length ? [0] : [];
  aplicarMarcadas();
  if (!r.length) avisar('Não achei pontos estreitos nesta peça (pescoço, cintura…). Toque na peça para pôr o plano à mão, ou use "Caber na A1".', 'aviso', 8000);
  else avisar(`${r.length} sugest${r.length === 1 ? 'ão' : 'ões'}: a 1ª já está no plano. Marque outras para cortar junto, ou toque em "Ajustar".`, 'ok', 7000);
  return r;
}

/** Marca ou desmarca uma sugestão (as marcadas são cortadas juntas). */
export function marcarSugestao(i, marcada) {
  const c = estado.corte;
  if (!c.sugestoes || !c.sugestoes[i]) return;
  const s = new Set(c.marcadas);
  if (marcada) s.add(i); else s.delete(i);
  c.marcadas = [...s].sort((a, b) => a - b);
  aplicarMarcadas();
}

/** Só esta sugestão, no plano que se move (setas, rodinha, alça). */
export function ajustarSugestao(i) {
  const c = estado.corte;
  if (!c.sugestoes || !c.sugestoes[i]) return;
  c.marcadas = [i];
  aplicarMarcadas();
  avisar('Mova o plano (setas, rodinha, campo em mm ou arrastando) e toque em Cortar.', 'info', 5000);
}

/**
 * Separar isto: acha o melhor plano reto para soltar a parte marcada (pincel, varinha,
 * laço) e põe no corte, só no contorno dela. A pessoa confere, ajusta e corta.
 */
export async function separarIsto() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (estado.boneco.ativo && estado.boneco.marcando != null) return usarMarcacao(); // o corte do boneco (7.1a)
  const mascara = estado.sel.mascara;
  if (!mascara) {
    avisar('Separar isto: marque primeiro a parte que quer soltar (o pincel é o mais fácil: B).', 'aviso', 6000);
    return null;
  }
  const r = await analisarNoWorker({ tipo: 'separar', mascara: mascara.slice() }, 'Procurando o melhor corte…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'aviso', 8000);
    return null;
  }
  const c = estado.corte;
  if (!c.ativo || c.modo !== 'plano') ligarModoCorte('plano');
  Object.assign(c, {
    objeto: r.objeto,
    plano: r.plano,
    planos: null,
    eixo: corte.eixoDaNormal(r.plano.normal) || 'livre',
    limite: { ponto: r.limite.ponto, lado: 1 },
    soContorno: true,
    deRecorte: null,
    separar: { dentro: r.dentro, leva: r.leva, avisos: r.avisos, bom: r.bom },
    sugestoes: null,
    marcadas: [],
    textoComando: '',
  });
  atualizarPreviaCorte();
  renderizarPainelSelecao();
  if (!r.bom) avisar('Um corte reto não solta bem esta parte. Confira na tela; se não servir, use o "Recortar seleção" (segue a linha marcada).', 'aviso', 9000);
  else avisar('Achei o corte: confira o contorno na peça, ajuste se quiser e toque em Cortar.', 'ok', 6000);
  return r;
}

export function mudarSoContorno(sim) {
  estado.corte.soContorno = !!sim;
  atualizarPreviaCorte();
}
