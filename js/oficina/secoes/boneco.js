// Seção: dividir boneco (etapa 7.1a). A análise (no worker) acha cabeça, tronco, braços e
// pernas; aqui a pessoa confere na peça (cada parte de uma cor, com o nome), liga e desliga
// partes, move e inclina cada corte ou marca à mão. "Dividir boneco" (7.1b) corta tudo
// num passo só, com o encaixe que cabe em cada junta.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { trazer } from '../../base/rede.js';
import { corSimples } from '../../base/pintura.js';
import { todasAsPartes, filamentoDaParte } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { corDaParte } from '../nucleo/divisao.js';
import { prepararGrade, repartir, celulasDosTriangulos, triangulosDasPartes, planoAjustado, LARGURA_DOBRADICA, pinturaNoCorte, planoDaMarca, receitaDoBoneco } from '../nucleo/boneco-cortes.js';
import { celulaPerto } from '../nucleo/esqueleto.js';
import { htmlBoneco, htmlBarraBoneco, COR_DO_CORPO } from '../ui/painel-boneco.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, objetoDoTriangulo, renderizarPainelCorte, sairDoCorte } from './corte.js';
import { definirSelecao, mudarOpcaoSelecao, renderizarPainelSelecao, desenhaNaPeca } from './selecao.js';
import { executarPesada, segundos } from './recortar.js';
import { PINO_PADRAO } from '../padroes.js';
import { faixasNaTela } from './dividir.js';
import { objetoNoPonto, ligarModoPecas } from './pecas.js';
import { ligarMedida } from './organizar.js';
import { ligarTinta } from './tinta.js';
import { fecharAutomatico, mostrarCancelar, paramsDoConector } from './automatico.js';
import { fecharEncontros } from './encontros.js';
import { fecharFaixas, ultimoPassoDoModelo } from './faixas.js';
import { fecharDetalhes } from './detalhes.js';
import { fecharMarchetaria } from './marchetaria.js';
import { mostrarFerramenta } from './abas.js';
import { htmlDoModo, comecarProporcoes, mostrarPreviaProporcoes, soltarProporcoes, tocarNaParte } from './proporcoes.js';

/** A cor de cada parte (a mesma nas três ferramentas). */
export { corDaParte };
const LIMITE_MOVER = 30, LIMITE_GRAUS = 45;
const AJUSTE_ZERO = { mover: 0, frente: 0, lado: 0 };

/** As partes na tela ainda valem? (o modelo não mudou desde a análise) */
export function bonecoValido() {
  const s = estado.boneco;
  if (!s.ativo) return false;
  if (s.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== s.nTri || ultimoPassoDoModelo() !== s.ultimo) {
    fecharBoneco({ redesenhar: false });
    return false;
  }
  return true;
}

export function renderizarBoneco(el) {
  if (!estado.malha) return; // cortando: a malha está no worker
  if (estado.boneco.modo !== 'boneco' && estado.boneco.marcando == null) { el.innerHTML = htmlDoModo(); return; }
  el.innerHTML = htmlBoneco({ boneco: estado.boneco, corDaParte, nome: estado.malha.objetos[estado.boneco.objeto].nome, temMarca: !!estado.sel.mascara });
}

/** A barra por cima da peça (só onde o painel é gaveta). */
export function renderizarBarraBoneco(el) {
  const s = estado.boneco;
  el.hidden = !modoGaveta() || !s.rep || s.marcando != null || s.modo !== 'boneco';
  if (!el.hidden) el.innerHTML = htmlBarraBoneco(s, corDaParte);
}

function pecaDoBoneco(pedida) {
  const m = estado.malha;
  if (pedida != null && m.objetos[pedida]) return pedida;
  if (estado.corte.objeto != null && m.objetos[estado.corte.objeto]) return estado.corte.objeto;
  if (estado.pecas.escolhidas.length === 1) return estado.pecas.escolhidas[0];
  let melhor = 0;
  m.objetos.forEach((o, i) => { if (o.numTriangulos > m.objetos[melhor].numTriangulos) melhor = i; });
  return melhor;
}

/** As peças que se encontram e formam este boneco (nucleo/encontros.js). */
async function jaVemEmPecas(io) {
  const m = estado.malha;
  if (m.objetos.length < 2) return { n: 0 };
  return (await trazer(() => import('../nucleo/encontros.js'))).pecasJuntas(m, io); // código pesado: só aqui
}

function abrirPainel(dados) {
  Object.assign(estado.boneco, { ativo: true, emPecas: 0, analise: null, grade: null, cortes: [], rep: null, ver: null, marcando: null, tela: null, articulado: false, costas: false, nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo() }, dados);
  visualizador.modoLaco(desenhaNaPeca());
  if (estado.boneco.analise) refazer(); else renderizarPainelCorte();
  renderizarPainelSelecao();
  // no celular, com as partes achadas, a peça fica à vista (a lista abre pela barra)
  if (modoGaveta() && estado.boneco.analise && estado.boneco.modo === 'boneco') paineis.fechar();
  else mostrarSecao();
}

function mostrarSecao() {
  mostrarFerramenta(estado.boneco.modo);
}

/** "Dividir boneco": acha as partes (no worker) e mostra. Devolve a análise ou null. */
export async function abrirBoneco(objeto = null, { forcar = false, modo = 'boneco' } = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const io = pecaDoBoneco(objeto), s = estado.boneco;
  if (estado.corte.ativo) sairDoCorte();
  if (estado.pecas.ativo) ligarModoPecas(false);
  if (estado.medida.ativo) ligarMedida(false);
  if (estado.tinta.ativo) ligarTinta(false);
  if (estado.auto.ativo) fecharAutomatico({ redesenhar: false });
  if (estado.faixas.ativo) fecharFaixas({ redesenhar: false });
  if (estado.encontros.ativo) fecharEncontros({ redesenhar: false });
  if (estado.detalhes.ativo) fecharDetalhes({ redesenhar: false });
  if (estado.marchetaria.ativo) fecharMarchetaria({ redesenhar: false });
  if (s.ativo) fecharBoneco({ redesenhar: false });
  s.modo = modo;
  const { n, montadas } = forcar ? { n: 0 } : await jaVemEmPecas(io);
  if (estado.malha !== m || estado.ocupado) return null;
  if (n) {
    abrirPainel({ emPecas: n, montadas, objeto: io });
    return null;
  }
  const t0 = performance.now(), controle = { cancelar: null, cancelou: false };
  s.controle = controle;
  mostrarCancelar(true);
  let r;
  try {
    r = await analisarNoWorker({ tipo: 'boneco', objeto: io }, `Procurando as partes de "${m.objetos[io].nome}"…`, 'Não consegui achar as partes do boneco', controle);
  } finally {
    s.controle = null;
    mostrarCancelar(false);
  }
  if (!r) {
    if (controle.cancelou) avisar('Parei de procurar as partes. Nada mudou na peça.', 'info', 4000);
    renderizarPainelCorte();
    return null;
  }
  const cortes = r.cortes.map(comAjuste);
  abrirPainel({ analise: r, objeto: io, grade: prepararGrade(r.grade), cortes });
  const k = cortes.filter((c) => c.ligado).length;
  avisar(modo !== 'boneco' && k ? 'Partes achadas. Escolha uma na lista ou toque no nome dela na peça.' : k ? `Pronto em ${segundos((performance.now() - t0) / 1000)} s: achei ${k + 1} partes. Confira as cores na peça.` : 'Não achei onde dividir sozinho. Dá para marcar cada parte à mão.', k ? 'ok' : 'aviso', 8000);
  return r;
}

export function fecharBoneco({ redesenhar = true } = {}) {
  const s = estado.boneco;
  if (!s.ativo) return;
  soltarProporcoes();
  Object.assign(s, { ativo: false, modo: 'boneco', emPecas: 0, montadas: null, analise: null, objeto: null, grade: null, cortes: [], rep: null, ver: null, marcando: null, tela: null, ultimo: null });
  visualizador.limparDivisao();
  if (!estado.corte.ativo) visualizador.limparCorte();
  visualizador.modoLaco(desenhaNaPeca());
  renderizarPainelSelecao();
  if (redesenhar) renderizarPainelCorte();
}

const comAjuste = (c) => ({ ...c, base: { origem: c.origem, normal: c.normal }, ajuste: { ...AJUSTE_ZERO }, achado: { origem: c.origem, normal: c.normal, ponta: c.ponta } });
const corteDe = (id) => estado.boneco.cortes.find((c) => c.id === id);

/** Refaz as contas dos cortes e a prévia (na página: é rápido, usa a grade guardada). */
function refazer() {
  const s = estado.boneco, m = estado.malha;
  if (!s.analise || !m) return;
  for (const c of s.cortes) Object.assign(c, planoAjustado(c.base, c.ajuste, s.analise.lateral));
  s.rep = repartir(s.grade, s.analise.tronco, s.cortes);
  if (m.pinturaCor) avisarPintura(s, m);
  if (s.modo !== 'boneco') comecarProporcoes();
  mostrarPreviaBoneco();
  renderizarPainelCorte();
}

/** Folga do perfil e tamanhos dos encaixes do corte do boneco (cada junta escolhe entre eles). */
export const encaixesDoBoneco = (objetos) => {
  const pino = paramsDoConector('pino', objetos);
  return { ...paramsDoConector('biscoito', objetos), ...pino, pino: { ...pino.pino, diametro: PINO_PADRAO.diametro, comprimento: PINO_PADRAO.comprimento } };
};

/** Conta no aviso o que saiu: "6 partes, com 7 pinos e 1 biscoito". */
export function resumoDoBoneco(info) {
  const conta = (n, um, varios) => (n ? [`${n} ${n === 1 ? um : varios}`] : []);
  const e = [...conta(info.pinos, 'pino', 'pinos'), ...conta(info.biscoitos, 'biscoito', 'biscoitos'), ...conta(info.fios, 'pino de filamento', 'pinos de filamento'), ...(info.juntas.some((j) => j.membro) ? conta(info.bolas, 'bola', 'bolas') : conta(info.bolas, 'bola no pescoço', 'bolas no pescoço')), ...conta(info.dobradicas, 'dobradiça', 'dobradiças')];
  return `${info.juntas.filter((j) => j.cortou).length + 1} partes${e.length ? `, com ${e.join(' e ')}` : ''}`;
}

/** "Dividir boneco" (7.1b): corta todas as partes marcadas, num passo só do histórico. */
export async function dividirBoneco() {
  const s = estado.boneco, m = estado.malha;
  if (!bonecoValido() || !s.rep || s.marcando != null || estado.ocupado || s.aplicando) return null;
  const { params, fora } = receitaDoBoneco({ objeto: s.objeto, nome: m.objetos[s.objeto].nome, corpo: s.analise.corpo, cortes: s.cortes, rep: s.rep, reserva: s.reserva, numeros: s.numeros, lateral: s.analise.lateral, costas: s.costas });
  if (!params.planos.length) {
    avisar(fora.length ? `Nenhum corte solta a parte: ${fora.join(', ')}. Mova ou incline o corte.` : 'Marque pelo menos uma parte para separar.', 'aviso', 7000);
    return null;
  }
  if (modoGaveta()) paineis.fechar();
  visualizador.limparDivisao();
  visualizador.limparCorte();
  s.aplicando = true;
  let res;
  try {
    res = await executarPesada('cortar', { ...params, ...encaixesDoBoneco([s.objeto]) }, `Dividindo "${m.objetos[s.objeto].nome}" em ${params.planos.length + 1} partes…`);
  } finally {
    s.aplicando = false;
  }
  if (!res || res.erro) {
    // a peça não mudou: o painel continua, para mover o corte
    if (res) avisar(`Não consegui dividir: ${res.erro}`, 'erro', 0);
    if (bonecoValido()) refazer();
    return res || null;
  }
  fecharBoneco({ redesenhar: false });
  avisar(`Dividido em ${segundos(res.segundos)} s: ${resumoDoBoneco(res.info)}. O mapa de montagem está no painel do Corte. Ctrl+Z desfaz tudo.`, 'ok', 12000);
  if (fora.length) avisar(`Ficou junto do corpo: ${fora.join(', ')} (o corte reto não solta).`, 'aviso', 10000);
  for (const a of res.info.avisos || []) avisar(a, 'aviso', 12000);
  renderizarPainelCorte();
  return res;
}

/** Encaixe de uma parte: 'auto' | 'biscoito' | 'pinos' | 'pino' | 'fio' | 'bola' | 'ombro' | 'dobradica' | 'nenhum'. */
export function mudarEncaixe(id, conector) {
  const c = corteDe(id);
  if (c) c.conector = conector;
  renderizarPainelCorte();
}

/** Para onde a dobradiça de uma parte fecha: 'frente' | 'tras' | 'dois'. */
export function mudarDobra(id, dobra) {
  const c = corteDe(id);
  if (c) c.dobra = dobra;
  renderizarPainelCorte();
}

const JUNTA_QUE_MEXE = { cabeca: 'bola', braco: 'ombro', perna: 'dobradica', quadril: 'dobradica', antebraco: 'dobradica', canela: 'dobradica' };

/** "Deixar articulado" (7.5): liga cotovelos e joelhos e põe a junta que mexe em cada parte. */
export function articular(sim) {
  const s = estado.boneco;
  if (!s.analise || s.articulado === !!sim) return;
  s.articulado = !!sim;
  s.cortes = s.cortes.filter((c) => !c.daDobra);
  for (const c of s.cortes) {
    if (sim && JUNTA_QUE_MEXE[c.tipo]) { c.encaixeAntes = c.conector || 'auto'; c.conector = JUNTA_QUE_MEXE[c.tipo]; } else if (!sim && c.encaixeAntes) { c.conector = c.encaixeAntes; delete c.encaixeAntes; }
  }
  if (sim) {
    let id = Math.max(0, ...s.cortes.map((c) => c.id));
    for (const d of s.analise.dobras || []) {
      const novo = { ...comAjuste(d), id: ++id, conector: JUNTA_QUE_MEXE[d.tipo], daDobra: true };
      if (s.costas) Object.assign(novo, trocado(novo));
      // na lista, logo depois do braço ou da perna dela
      s.cortes.splice(s.cortes.findIndex((c) => c.id === d.dentroDe) + 1 || s.cortes.length, 0, novo);
    }
  }
  refazer();
  // onde a dobradiça não cabe, o cotovelo ou o joelho fica inteiro (dá para ligar na lista)
  const finas = s.cortes.filter((c) => c.daDobra && s.rep.cortes.get(c.id).largura < LARGURA_DOBRADICA);
  if (finas.length) {
    for (const c of finas) c.ligado = false;
    refazer();
    avisar(`Fino demais para dobradiça: ${finas.map((c) => c.nome).join(', ')}. Ficou inteiro. Num boneco maior ela cabe.`, 'aviso', 9000);
  }
}

/**
 * (Dividir automático) A maior peça é um boneco inteiro? Só com as duas pernas e mais
 * cabeça ou braço, para não cortar um chaveiro. Devolve { nome, corpo, partes: [nomes], params, planos (prévia) } ou null.
 */
export async function acharCorpo() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const io = pecaDoBoneco(null), nome = m.objetos[io].nome;
  if ((await jaVemEmPecas(io)).n) return null;
  if (estado.malha !== m || estado.ocupado) return null;
  const r = await analisarNoWorker({ tipo: 'boneco', objeto: io }, `Procurando as partes de "${nome}"…`, 'Não consegui achar as partes do boneco');
  if (!r) return null;
  const tem = (t) => r.cortes.filter((c) => c.ligado && c.tipo === t).length;
  if (tem('perna') < 2 || !(tem('cabeca') + tem('braco'))) return null;
  const rep = repartir(prepararGrade(r.grade), r.tronco, r.cortes);
  const { params } = receitaDoBoneco({ objeto: io, nome, corpo: r.corpo, cortes: r.cortes, rep });
  if (!params.planos.length) return null;
  const planos = r.cortes.filter((c) => c.ligado && rep.cortes.get(c.id).solta).map((c) => ({ origem: c.origem, normal: c.normal, centro: rep.cortes.get(c.id).centro, lado: rep.cortes.get(c.id).lado }));
  return { nome, corpo: r.corpo, partes: params.planos.map((p) => p.nome), params: { ...params, ...encaixesDoBoneco([io]) }, planos };
}

const partesDoBoneco = (m) => todasAsPartes(m).filter((x) => x.indiceObjeto === estado.boneco.objeto);
const faixasDoBoneco = (m) => partesDoBoneco(m).map(({ parte }) => ({ t0: parte.primeiroTriangulo, t1: parte.primeiroTriangulo + parte.numTriangulos }));

/** Marca os cortes que passam por mais de uma cor pintada (só refaz os que mudaram). */
function avisarPintura(s, m) {
  const partes = partesDoBoneco(m), faixas = faixasDoBoneco(m);
  const cores = (t) => {
    const c = corSimples(m.pinturaCor, t);
    if (c) return c;
    const p = partes.find(({ parte }) => t >= parte.primeiroTriangulo && t < parte.primeiroTriangulo + parte.numTriangulos);
    return p ? filamentoDaParte(p.parte, p.objeto) : 0;
  };
  for (const c of s.cortes) {
    const chave = JSON.stringify([c.origem, c.normal]);
    if (!c.ligado || c.chavePintura === chave) continue;
    const i = s.rep.cortes.get(c.id);
    c.chavePintura = chave;
    c.pintura = pinturaNoCorte(m, faixas, c, i.centro, i.lado, cores);
  }
}

/** Cada parte de uma cor, com o nome, e o lugar de cada corte. */
export function mostrarPreviaBoneco() {
  const s = estado.boneco, m = estado.malha;
  if (!s.analise || !m) return;
  if (s.modo !== 'boneco' && s.marcando == null) { mostrarPreviaProporcoes(); return; }
  const cx = corte.caixaDeObjetos(m, [s.objeto]);
  const planos = s.cortes.filter((c) => c.ligado || c.id === s.ver).map((c) => {
    const i = s.rep.cortes.get(c.id);
    return { origem: c.origem, normal: c.normal, centro: i.centro, lado: i.lado };
  });
  if (planos.length) visualizador.mostrarCorte({ planos, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
  else visualizador.limparCorte();
  if (s.marcando != null) { // marcando à mão: a peça de verdade, para ver o pincel
    visualizador.limparDivisao();
    return;
  }
  const t = estado.tela, tela = t ? { posicoes: t.posicoes || m.posicoes, indices: t.indices } : m;
  if (!s.tela || s.tela.versao !== estado.versaoTela) s.tela = { versao: estado.versaoTela, donos: celulasDosTriangulos(s.grade, tela.posicoes, tela.indices, faixasNaTela(s.objeto)) };
  const tamanho = Math.max(5, Math.min(14, Math.hypot(...cx.tamanho) * 0.045));
  visualizador.mostrarDivisao({
    triangulos: [...triangulosDasPartes(s.rep, s.tela.donos, tela.posicoes, tela.indices)].map(([n, pos]) => ({ pos, cor: corDaParteDoBoneco(n) })),
    rotulos: s.rep.partes.filter((p) => p.centro).map((p) => ({ pos: p.centro, texto: nomeDaParte(p), nome: true, fundo: corDaParteDoBoneco(p.numero), borda: '#ffffff', cor: textoSobre(corDaParteDoBoneco(p.numero)), tamanho })),
  });
}

/** Texto claro ou escuro, o que se lê melhor em cima da cor. */
function textoSobre(cor) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 165 ? '#14202e' : '#ffffff';
}

/** A cor fica com a parte (não muda quando outra é desligada). */
function corDaParteDoBoneco(numero) {
  const s = estado.boneco, p = s.rep.partes.find((x) => x.numero === numero);
  return p && p.corte != null ? corDaParte(p.corte) : COR_DO_CORPO;
}
const nomeDaParte = (p) => (p.corte == null ? estado.boneco.analise.corpo : corteDe(p.corte).nome);

/** Liga ou desliga uma parte (desligada, ela fica junto da vizinha). */
export function ligarParte(id, sim) {
  const s = estado.boneco, c = corteDe(id);
  if (!c) return;
  c.ligado = !!sim;
  // pernas juntas num corte só, ou uma de cada vez: um desliga o outro
  if (sim && c.tipo === 'quadril') for (const x of s.cortes) if (x.tipo === 'perna' || x.tipo === 'pe') x.ligado = false;
  if (sim && c.tipo === 'perna') for (const x of s.cortes) if (x.tipo === 'quadril') x.ligado = false;
  refazer();
}

/** Abre os ajustes de uma parte (de novo na mesma: fecha). */
export function verParte(id) {
  const s = estado.boneco;
  s.ver = s.ver === id ? null : id;
  if (s.rep) mostrarPreviaBoneco();
  renderizarPainelCorte();
}

/** Move (mm) ou inclina (graus) um corte. o quê: 'mover' | 'frente' | 'lado'. */
export function ajustarCorte(id, oque, passo) {
  const c = corteDe(id), lim = oque === 'mover' ? LIMITE_MOVER : LIMITE_GRAUS;
  if (!c || !(oque in AJUSTE_ZERO)) return;
  c.ajuste[oque] = Math.max(-lim, Math.min(lim, c.ajuste[oque] + passo));
  c.ligado = true;
  refazer();
}

export function voltarCorte(id) {
  const c = corteDe(id);
  if (!c) return;
  c.base = { origem: c.achado.origem, normal: c.achado.normal };
  c.ponta = c.achado.ponta;
  c.ajuste = { ...AJUSTE_ZERO };
  c.manual = c.manual === 'novo' ? 'novo' : false;
  refazer();
}

export function renomearParte(id, nome) {
  const c = corteDe(id), n = String(nome || '').trim().slice(0, 30);
  if (!c || !n) return;
  c.nome = n;
  mostrarPreviaBoneco();
}

const trocado = (c) => ({ lado: -c.lado, nome: c.nome.replace(/esquerd|direit/, (x) => (x === 'direit' ? 'esquerd' : 'direit')) });

/** O boneco está de costas: troca esquerda e direita nos nomes que o app deu. */
export function trocarLados() {
  estado.boneco.costas = !estado.boneco.costas; // (a dobradiça também muda de lado)
  for (const c of estado.boneco.cortes) if (c.lado) Object.assign(c, trocado(c));
  mostrarPreviaBoneco();
  renderizarPainelCorte();
}

// --- marcar à mão -----------------------------------------------------------------

/** Começa a marcar com o pincel a parte de um corte (id) ou uma parte nova ('nova'). */
export function marcarParte(id) {
  const s = estado.boneco;
  s.marcando = id;
  definirSelecao(null);
  mudarOpcaoSelecao({ ferramenta: 'pincel' });
  mostrarPreviaBoneco();
  renderizarPainelCorte();
  if (modoGaveta()) paineis.fechar();
  avisar(`Pinte ${id === 'nova' ? 'a parte que quer soltar' : `a parte "${corteDe(id).nome}"`} com o pincel, até onde deve ser o corte, e toque em "Separar isto".`, 'info', 9000);
}

export function pararDeMarcar() {
  estado.boneco.marcando = null;
  if (estado.boneco.modo !== 'boneco') mostrarSecao();
  definirSelecao(null);
  visualizador.modoLaco(desenhaNaPeca());
  refazer();
  renderizarPainelSelecao();
}

/** "Separar isto" com o painel do boneco aberto: o corte achado troca o desta parte. */
export async function usarMarcacao() {
  const s = estado.boneco, mascara = estado.sel.mascara;
  if (!mascara) {
    avisar('Pinte primeiro a parte com o pincel.', 'aviso', 5000);
    return null;
  }
  const r = await analisarNoWorker({ tipo: 'separar', mascara: mascara.slice() }, 'Procurando o melhor corte…');
  if (!r || !bonecoValido()) return null;
  // casca inteira pintada (sem borda na malha): o plano vem da beira dela na grade
  const m = estado.malha, p = m.posicoes, idx = m.indices;
  const plano = r.erro ? planoDaMarca(s.grade, p, idx, faixasDoBoneco(m), mascara) : r.plano;
  if (!plano || (!r.erro && r.objeto !== s.objeto)) {
    avisar(r.erro || 'A marca está em outra peça. Pinte no boneco.', 'aviso', 8000);
    return null;
  }
  // a ponta: o triângulo marcado mais longe do plano; ela diz para que lado a parte sai
  const o = plano.origem;
  let normal = [...plano.normal], longe = null, d = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    if (!mascara[t] || objetoDoTriangulo(t) !== s.objeto) continue;
    const v = idx[t * 3] * 3, k = (p[v] - o[0]) * normal[0] + (p[v + 1] - o[1]) * normal[1] + (p[v + 2] - o[2]) * normal[2];
    if (Math.abs(k) > Math.abs(d)) { d = k; longe = [p[v], p[v + 1], p[v + 2]]; }
  }
  if (!longe) return null;
  if (d < 0) normal = normal.map((x) => -x);
  const novo = { base: { origem: [...o], normal }, ponta: celulaPerto(s.grade, longe), ajuste: { ...AJUSTE_ZERO }, ligado: true };
  let c = corteDe(s.marcando);
  if (c) Object.assign(c, novo, { manual: true });
  else {
    const id = Math.max(0, ...s.cortes.map((x) => x.id)) + 1;
    c = { id, tipo: 'parte', nome: `Parte ${s.cortes.filter((x) => x.tipo === 'parte').length + 1}`, lado: 0, dentroDe: null, manual: 'novo', achado: { ...novo.base, ponta: novo.ponta }, ...novo };
    s.cortes.push(c);
  }
  s.ver = c.id;
  pararDeMarcar();
  if (s.modo !== 'boneco') avisar(s.rep.cortes.get(c.id).solta ? `"${c.nome}" está na lista.` : `"${c.nome}" encosta no corpo em outro lugar: assim ela não muda sozinha.`, 'info', 6000);
  else if (s.rep.cortes.get(c.id).solta) avisar(`Corte de "${c.nome}" no lugar marcado. Confira na peça.`, 'ok', 5000);
  else avisar(`Um corte reto ali não solta "${c.nome}": ela encosta no corpo em outro lugar. Fica junto por enquanto.`, 'aviso', 9000);
  return c;
}

/** Toque na peça com o painel aberto: escolhe a parte tocada. Devolve true se tratou o toque. */
export function tocarNoBoneco(t) {
  const s = estado.boneco;
  if (!s.ativo || s.emPecas || s.marcando != null || !bonecoValido()) return false;
  if (s.modo !== 'boneco') { tocarNaParte(t); return true; }
  const a = objetoNoPonto(t.x, t.y);
  if (a && a.objeto === s.objeto) {
    const p = s.rep.partes.find((x) => x.numero === s.rep.numero[celulaPerto(s.grade, a.ponto)]);
    if (p && p.corte != null && s.ver !== p.corte) {
      verParte(p.corte);
      if (!modoGaveta()) {
        const el = document.querySelector(`[data-boneco-item="${p.corte}"]`);
        if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    if (p && p.corte == null) avisar(`${nomeDaParte(p)}: é a parte que fica. Toque num braço, perna ou cabeça para ajustar o corte.`, 'info', 3500);
  }
  return true;
}

/** Para os testes automáticos. */
export const bonecoParaTeste = { ligar: ligarParte, ver: verParte, ajustar: ajustarCorte, voltar: voltarCorte, marcar: marcarParte, usarMarcacao, trocarLados, dividir: dividirBoneco, encaixe: mudarEncaixe, articular, dobra: mudarDobra };

// --- ligar ------------------------------------------------------------------------

export function ligarBoneco() {
  const el = $('conteudo-corte');
  const clique = (e) => {
    const b = e.target.closest('[data-boneco-abrir], [data-boneco-forcar], [data-boneco-sair], [data-boneco-ver], [data-boneco-ajuste], [data-boneco-voltar], [data-boneco-marcar], [data-boneco-usar], [data-boneco-lista], [data-boneco-parar], [data-boneco-lados], [data-boneco-dividir], [data-boneco-reserva]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.bonecoAbrir !== undefined) abrirBoneco();
    else if (d.bonecoForcar !== undefined) abrirBoneco(estado.boneco.objeto, { forcar: true, modo: estado.boneco.modo });
    else if (d.bonecoSair !== undefined) fecharBoneco();
    else if (d.bonecoVer !== undefined) verParte(Number(d.bonecoVer));
    else if (d.bonecoAjuste !== undefined) ajustarCorte(Number(d.id), d.bonecoAjuste, Number(d.passo));
    else if (d.bonecoVoltar !== undefined) voltarCorte(Number(d.bonecoVoltar));
    else if (d.bonecoMarcar !== undefined) marcarParte(d.bonecoMarcar === 'nova' ? 'nova' : Number(d.bonecoMarcar));
    else if (d.bonecoUsar !== undefined) usarMarcacao();
    else if (d.bonecoParar !== undefined) pararDeMarcar();
    else if (d.bonecoLados !== undefined) trocarLados();
    else if (d.bonecoLista !== undefined) mostrarSecao();
    else if (d.bonecoDividir !== undefined) dividirBoneco();
    else if (d.bonecoReserva !== undefined) { estado.boneco.reserva = Number(d.bonecoReserva); renderizarPainelCorte(); }
  };
  el.addEventListener('click', clique);
  $('barra-corte').addEventListener('click', clique);
  el.addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.bonecoLigar !== undefined) ligarParte(Number(d.bonecoLigar), e.target.checked);
    else if (d.bonecoEncaixe !== undefined) mudarEncaixe(Number(d.bonecoEncaixe), e.target.value);
    else if (d.bonecoArticulado !== undefined) articular(e.target.checked);
    else if (d.bonecoDobra !== undefined) mudarDobra(Number(d.bonecoDobra), e.target.value);
    else if (d.bonecoNumeros !== undefined) estado.boneco.numeros = e.target.checked;
    else if (d.bonecoNome !== undefined) {
      renomearParte(Number(d.bonecoNome), e.target.value);
      // redesenha a lista com o nome novo (o campo ainda pode estar com o cursor)
      e.target.blur();
      renderizarPainelCorte();
    }
  });
  $('progresso-cancelar').addEventListener('click', (e) => {
    const c = estado.boneco.controle;
    if (!c || !c.cancelar) return;
    c.cancelou = true;
    c.cancelar();
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Parando…';
  });
}
