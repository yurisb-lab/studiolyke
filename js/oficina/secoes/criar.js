// Seção: aba Criar. Pôr formas prontas na mesa e mudar as medidas (C1), somar e furar (C2),
// alinhar, distâncias, repetir e a outra metade (C3). Trabalha junto com o modo Peças: escolher,
// arrastar, girar, copiar e colar são os mesmos da Mesa.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IMPRESSORA } from '../../config.js';
import { aplicarContas } from '../../base/nomes.js';
import { origemPlaca } from '../../base/placas.js';
import { compor, inversa, translacao } from '../../base/pecas.js';
import { corDoFilamento, filamentoDaParte, numFilamentos } from '../../base/projeto.js';
import { MAX_LUGARES } from '../../base/mesa/pecas.js';
import { arquivoDaMesaVazia } from '../../base/mesa-vazia.js';
import { formaDe, acertarMedidas, alturaDaForma, caixaDoDesenho, temAcabamento, ACABAMENTO } from '../../base/formas3d/tabela.js';
import { CAMINHOS, caixaDoTracado } from '../../base/tracado.js';
import { ehFuro, construcaoDe, medidasDaPeca } from '../../base/formas3d/objeto.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import * as sel from '../nucleo/selecao.js';
import { regiaoDaFace } from '../nucleo/face-plana.js';
import { escalarTracado } from '../nucleo/folha.js';
import { TEXTO } from '../padroes.js';
import { lugarNaFace, alinhar, distancias, andarAte, emLinha, emGrade, emCirculo, outraMetade, tamanhoDe, meioDe } from '../nucleo/arranjo.js';
import { htmlCriar } from '../ui/painel-criar.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { abrirArquivo } from './abrir.js';
import { aplicarOperacao, editarPasso } from './historico.js';
import { mudarFilamento } from './exportar.js';
import { analisarNoWorker, normalDoTriangulo, objetoDoTriangulo } from './corte.js';
import { executarPesada } from './recortar.js';
import { atualizarMontagem } from './montagem.js';
import { escolhaValida, escolherPecas, ligarModoPecas, caixaVirtual, deslocamentoVirtual, nomeDaEscolha, transformarEscolha, moverEscolha } from './pecas.js';
import { duplicarEscolha, espelharEscolha, girarEscolha, renderizarPainelPecas } from './girar-tamanho.js';
import { ocultosNaMalha, placaDaVista, temTravada } from './organizar.js';
import { mostrarFerramenta, usarFerramenta } from './abas.js';
import { abrirFolha } from './folha.js';
import { letrasDaForma } from './letras.js';
import { abrirSvg, fecharSvg, mudarSvg, porSvg } from './svg.js';
import { avisoDaFolga, dadosDaTampa, mudarTampa, parDaRosca, perfilDaVez, receitaDaTampa, receitaDoTeste, testeDaTampa } from './criar-encaixes.js';
import { clicarNoDeformar, dadosDaTrelica, dadosDeDeformar, editarDeformacao, entrarNoDeformar, mudarNoDeformar, sairDoDeformar } from './criar-deformar.js';
import { abrirGuardadas, calcularAqui, clicarNosNomes, contaDoCampo, contasVivas, dadosDasGuardadas, dadosDosNomes, mudarNosNomes, valoresDaVez } from './criar-nomes.js';
import { aplicarVazado, dadosDoVazado, escolherFace, faceVale, mudarVazado, soltarFace } from './vazar.js';

const c = estado.criar;
const pecas = () => (estado.malha ? estado.malha.objetos : []);
const nomeDe = (io) => pecas()[io].nome;

// --- começar -------------------------------------------------------------------------

/** Mesa vazia: um projeto novo, sem arquivo nenhum. O trabalho aberto fica guardado. */
export async function criarDoZero(depois = 'formas') {
  if (estado.ocupado) { avisar('Espere o app terminar.', 'aviso', 3000); return false; }
  await abrirArquivo(arquivoDaMesaVazia());
  if (!estado.malha) return false;
  if (depois) usarFerramenta(depois);
  return true;
}

/** Sai do que estava pela metade (forma na mão, prévia, edição pelo lápis). */
export function sairDoCriar() {
  c.armada = false;
  c.editando = null;
  c.tocar = '';
  soltarFace();
  soltarPrevia();
}

// --- formas (C1) -----------------------------------------------------------------------

export const medidasDaVez = () => aplicarContas(c.forma, acertarMedidas(c.forma, c.medidas[c.forma]), c.contas[c.forma], valoresDaVez()).medidas;
const contasDaVez = () => contasVivas(c.forma, medidasDaVez(), c.contas[c.forma]);
/** { contas } para a receita, ou nada. */
const comContas = (forma, medidas, contas) => { const x = contasVivas(forma, medidas, contas); return x ? { contas: x } : {}; };

/** Escolhe a forma: o próximo toque na mesa ou numa face põe ela ali. */
export async function escolherForma(id) {
  if (!formaDe(id)) return;
  if (!estado.malha && !estado.ocupado && !(await criarDoZero(formaDe(id).grupo === 'feita' ? '' : 'formas'))) return;
  if (!estado.malha || estado.ocupado) return;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  soltarPrevia();
  fecharSvg();
  Object.assign(c, { forma: id, armada: true, editando: null, tocar: '', lugar: null });
  prepararEncaixe(id);
  if (id === 'texto') await prepararTexto();
  renderizarPainelPecas();
}

/** As peças que encaixam nascem com a folga do filamento, e as de ferragem já como furo. */
let papelAntes = null;
function prepararEncaixe(id) {
  const f = formaDe(id), encaixe = f.grupo === 'encaixe' || f.grupo === 'ferragem';
  if (f.medidas.some((d) => d.id === 'folga')) c.medidas[id] = acertarMedidas(id, { ...c.medidas[id], folga: perfilDaVez().folga });
  if (encaixe) { papelAntes ??= c.papel; c.papel = f.papel || 'solido'; } else if (papelAntes != null) { c.papel = papelAntes; papelAntes = null; }
}

export function soltarForma() {
  c.tocar = '';
  c.lugar = null;
  c.armada = false;
  c.editando = null;
  renderizarPainelPecas();
}

/** Põe a forma da vez: em T, ou no lugar livre mais perto do centro da mesa. */
export async function porForma(T = null) {
  if (!estado.malha || estado.ocupado) return null;
  const medidas = medidasDaVez(), nome = c.forma === 'texto' ? medidas.texto.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
  if (c.forma === 'texto' && !(medidas.texto.trim() && c.escrito)) { avisar('Escreva o texto primeiro.', 'aviso', 3000); return null; }
  if (!T && c.lugar) T = lugarDoDesenho(medidas);
  const item = { forma: c.forma, medidas, papel: c.papel, filamento: c.filamento, ...comContas(c.forma, medidas, contasDaVez()), ...(nome ? { nome } : {}), ...(T ? { T } : {}) };
  const r = await executarPesada('forma-por', { itens: formaDe(c.forma).par ? asDuasMetades(item) : [item] }, 'Pondo a forma…');
  if (!deuCerto(r)) return r;
  c.armada = false;
  c.lugar = null;
  escolherPecas(r.info.novos);
  return r;
}

/** A dobradiça são duas peças, uma na frente da outra. */
function asDuasMetades(item) {
  const m = item.medidas, afasta = translacao([0, -(m.aba + 2 * m.espessura + 6), 0]);
  return ['a', 'b'].map((lado) => ({ ...item, medidas: { ...m, lado }, nome: `${formaDe(item.forma).nome}, lado ${lado.toUpperCase()}`, ...(item.T && lado === 'b' ? { T: compor(afasta, item.T) } : {}) }));
}

/** Receita pronta (tampa, par, teste) para a mesa. */
async function porReceita(p, texto) {
  if (!p || !estado.malha || estado.ocupado) return null;
  if (modoGaveta()) paineis.fechar();
  const r = await executarPesada('forma-por', p, texto);
  if (deuCerto(r)) { c.armada = false; escolherPecas(r.info.novos.slice(-1)); }
  return r;
}

export const fazerTampa = () => { const l = escolhaValida(); return l.length === 1 && !temTravada(l) ? porReceita(receitaDaTampa(l[0]), 'Fazendo a tampa…') : null; };
export const fazerPar = () => {
  const l = escolhaValida(), e = umaForma(), par = e && parDaRosca(e.forma, e.medidas, e.contas);
  return par ? porReceita({ itens: [{ ...par, papel: 'solido', filamento: filamentoDaParte(pecas()[l[0]].partes[0], pecas()[l[0]]) }] }, 'Fazendo o par…') : null;
};
/** Um pedacinho da peça, para conferir a folga antes de imprimir tudo. */
export const fazerTeste = () => {
  const l = escolhaValida(), naMao = c.armada || c.editando != null, e = naMao ? { forma: c.forma, medidas: medidasDaVez() } : umaForma();
  if (!e) return null;
  const f = naMao ? c.filamento : filamentoDaParte(pecas()[l[0]].partes[0], pecas()[l[0]]);
  return porReceita(receitaDoTeste(e.forma, e.medidas, f), 'Fazendo a peça de teste…');
};
export const fazerTesteDaTampa = () => { const l = escolhaValida(); return l.length === 1 ? porReceita(testeDaTampa(l[0]), 'Fazendo a peça de teste…') : null; };

/** Toque com uma forma na mão: numa face, ela nasce encostada; na mesa, em pé ali. */
export function tocarNoCriar(t) {
  const m = estado.malha;
  if (c.tocar && estado.pecas.ativo && m && !estado.ocupado) {
    if (c.tocar === 'vazar') escolherFace(t.x, t.y).then((ok) => { if (ok && modoGaveta()) paineis.abrir(); renderizarPainelPecas(); });
    else desenharNaFace(t.x, t.y);
    return true;
  }
  if (!c.armada || !estado.pecas.ativo || !m || estado.ocupado) return false;
  const { origem, direcao } = visualizador.raio(t.x, t.y);
  const a = m.indices.length ? sel.raioNaMalha(m, origem, direcao, ocultosNaMalha()) : null;
  const v = deslocamentoVirtual(), furo = c.papel === 'furo';
  if (a) {
    const d = v && v.sem.has(objetoDoTriangulo(a.triangulo)) ? v.d : [0, 0, 0];
    porForma(lugarNaFace(a.ponto.map((x, e) => x + d[e]), normalDoTriangulo(a.triangulo), { furo, altura: alturaDaForma(c.forma, medidasDaVez()) }));
    return true;
  }
  const p = visualizador.pontoNoChao(t.x, t.y, 0);
  if (!p) return true;
  const g = Math.max(0.1, c.grade), d = v ? v.d : [0, 0, 0];
  porForma(translacao([Math.round((p[0] + d[0]) / g) * g, Math.round((p[1] + d[1]) / g) * g, 0]));
  return true;
}

/** Uma medida mudou no painel: da forma na mão, ou da peça escolhida. */
/** conta: o texto do campo, quando ele usa uma medida com nome. */
export async function mudarMedidaDaForma(id, valor, conta = null) {
  if (typeof valor === 'number' && !Number.isFinite(valor)) { avisar('Digite um número, uma conta (80/3) ou uma medida com nome (Criar › Medidas).', 'aviso', 4500); renderizarPainelPecas(); return null; }
  if (c.armada || c.editando != null) {
    const novas = await comMudanca(c.forma, medidasDaVez(), { [id]: valor });
    c.contas[c.forma] = contasVivas(c.forma, novas, trocarConta(contasDaVez(), id, conta));
    c.medidas[c.forma] = novas;
    if (id === 'texto') c.escrito = !!String(valor).trim();
    renderizarPainelPecas();
    return true;
  }
  const lista = escolhaValida();
  if (lista.length !== 1 || estado.ocupado || temTravada(lista)) { renderizarPainelPecas(); return null; }
  const io = lista[0], agora = medidasDaPeca(estado.malha, pecas()[io]);
  if (!agora) return null;
  if (id === 'texto' && !String(valor).trim()) { avisar('O texto não pode ficar vazio.', 'aviso', 3000); renderizarPainelPecas(); return null; }
  const medidas = await comMudanca(agora.forma, agora.medidas, { [id]: valor });
  if (estado.ocupado || !estado.malha) return null;
  const contas = comContas(agora.forma, medidas, trocarConta(agora.contas, id, conta));
  if (JSON.stringify([medidas, contas.contas || {}]) === JSON.stringify([agora.medidas, agora.contas])) { renderizarPainelPecas(); return null; }
  const r = await executarPesada('forma-medidas', { objeto: io, forma: agora.forma, medidas, ...contas, nome: nomeDe(io) }, 'Mudando a medida…');
  if (deuCerto(r)) escolherPecas([r.info.objeto]);
  return r;
}

const trocarConta = (contas, id, conta) => { const { [id]: _, ...r } = contas || {}; return conta ? { ...r, [id]: conta } : r; };

// --- desenho, texto e vazado (C4 e C5) -------------------------------------------------------

/**
 * As medidas com a mudança. O desenho cresce por igual (a não ser no "separadas"), e o texto tem as
 * letras feitas de novo.
 */
async function comMudanca(forma, antes, mudou) {
  const m = { ...antes, ...mudou };
  if (forma === 'desenho' && !c.livre && !('tracado' in mudou)) {
    if (Number(mudou.largura) > 0) m.fundo = (antes.fundo * mudou.largura) / antes.largura;
    else if (Number(mudou.fundo) > 0) m.largura = (antes.largura * mudou.fundo) / antes.fundo;
  }
  if (temAcabamento(forma) && 'parede' in mudou && !('parede' in antes) && mudou.piso === undefined) m.piso = mudou.parede;
  if ('parede' in mudou && antes.divisoria && antes.divisoria === antes.parede) m.divisoria = mudou.parede; // a divisória acompanha a parede até alguém mudar
  return forma === 'texto' && ['texto', 'fonte', 'letra', 'espaco', 'arco'].some((k) => k in mudou) ? comLetras(acertarMedidas('texto', m)) : acertarMedidas(forma, m);
}

async function comLetras(m) {
  try {
    const r = await letrasDaForma(m);
    c.aviso = [r.faltam.length ? `Esta letra não tem: ${r.faltam.join(' ')}` : '', r.finas ? 'Há traço mais fino do que o bico faz. Aumente a letra ou escolha outra mais cheia.' : ''].filter(Boolean).join(' ');
    return acertarMedidas('texto', { ...m, contornos: r.contornos, letraBase: m.letra });
  } catch (erro) {
    console.warn('Letras:', erro);
    avisar('Não consegui carregar esta letra. Confira a internet e tente de novo.', 'erro', 6000);
    return m;
  }
}

/** O texto da vez com as letras prontas (a primeira vez carrega a fonte). */
async function prepararTexto() {
  const m = c.medidas.texto || { texto: 'L.Y.K.E', fonte: TEXTO.fonte };
  c.escrito = true;
  c.medidas.texto = m.contornos ? m : await comLetras(acertarMedidas('texto', m));
}

const GRUPOS_DA_FERRAMENTA = { formas: ['volume', 'contorno'], tampas: ['encaixe'], ferragem: ['ferragem'], livres: ['livre'] };
/** A ferramenta em que se mexe nesta forma. */
const ferramentaDaForma = (id) => { const g = formaDe(id).grupo; return id === 'texto' ? 'escrever' : id === 'desenho' || id === 'torno' ? 'desenhar' : Object.keys(GRUPOS_DA_FERRAMENTA).find((k) => GRUPOS_DA_FERRAMENTA[k].includes(g)) || 'formas'; };

/** Entrou numa ferramenta da aba: o que cada uma já deixa pronto. */
export function entrarNoCriar(id) {
  c.tocar = '';
  if (id !== 'vazar') soltarFace();
  if (id === 'minhas') abrirGuardadas();
  if (id === 'deformar') entrarNoDeformar(); else sairDoDeformar();
  if (id === 'nomes' || id === 'minhas' || id === 'deformar') c.armada = false;
  if (id === 'vazar') { if (estado.malha) { c.tocar = 'vazar'; c.armada = false; } }
  else if (id === 'escrever') { const e = umaForma(); if (!(e && e.forma === 'texto') && !(c.armada && c.forma === 'texto')) { escolherForma('texto'); return; } }
  else if (id === 'desenhar') { if (c.armada && !['desenho', 'torno'].includes(c.forma)) c.armada = false; }
  else if (GRUPOS_DA_FERRAMENTA[id] && c.armada && !GRUPOS_DA_FERRAMENTA[id].includes(formaDe(c.forma).grupo)) c.armada = false;
  if (estado.malha) renderizarPainelPecas();
}

/** A forma da peça escolhida, se é uma só: { forma, medidas }. */
function umaForma() {
  const lista = estado.malha ? escolhaValida() : [];
  return lista.length === 1 && !c.armada ? medidasDaPeca(estado.malha, pecas()[lista[0]]) : null;
}

/** Abre a folha para um desenho novo. onde: 'mesa' ou 'face' (o próximo toque escolhe a face). */
export async function desenharNovo(tipo = 'desenho', onde = 'mesa') {
  if (estado.ocupado) return null;
  if (!estado.malha && !(await criarDoZero(''))) return null;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  Object.assign(c, { armada: false, editando: null, lugar: null, tocar: '' });
  fecharSvg();
  if (onde === 'face') {
    if (!pecas().length) { avisar('Ainda não há peça na mesa. Desenhe na mesa primeiro.', 'aviso', 3500); return null; }
    c.tocar = 'folha';
    if (modoGaveta()) paineis.fechar();
    renderizarPainelPecas();
    return true;
  }
  return comecarFolha(tipo, null);
}

async function comecarFolha(tipo, face) {
  if (modoGaveta()) paineis.fechar();
  const tracado = await abrirFolha({ tipo, fundo: face && face.contornos });
  if (!tracado || !estado.malha) { renderizarPainelPecas(); return null; }
  const antes = c.medidas[tipo] || {};
  // numa folha nova, o tamanho é o do desenho; altura e acabamento ficam os da última vez
  const { largura, fundo, ...resto } = antes, x = caixaDoTracado(tracado);
  c.medidas[tipo] = acertarMedidas(tipo, tipo === 'torno' ? { ...resto, tracado, diametro: Math.round(x.x1 * 200) / 100, altura: Math.round(x.altura * 100) / 100 } : { ...resto, tracado });
  Object.assign(c, { forma: tipo, armada: true, editando: null, lugar: face ? { E: face.E, origem: face.origem, meio: meioDoDesenho(c.medidas[tipo]) } : null });
  mostrarFerramenta('desenhar');
  renderizarPainelPecas();
  return true;
}
const meioDoDesenho = (m) => { const b = caixaDoDesenho(m); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };

function desenharNaFace(x, y) {
  const m = estado.malha, { origem, direcao } = visualizador.raio(x, y), a = m.indices.length ? sel.raioNaMalha(m, origem, direcao, ocultosNaMalha()) : null;
  if (!a) { avisar('Toque numa face plana da peça.', 'info', 3000); return null; }
  const r = regiaoDaFace(m, a.triangulo);
  if (!r || Math.min(r.largura, r.altura) < 3) { avisar('Aqui a face é pequena ou curva. Escolha uma face plana.', 'aviso', 4000); return null; }
  c.tocar = '';
  return comecarFolha('desenho', r);
}

/** O lugar exato do que foi desenhado numa face (o furo entra na peça). */
function lugarDoDesenho(m) {
  const { E, origem, meio } = c.lugar;
  return lugarNaFace(origem.map((o, e) => o + meio[0] * E[0][e] + meio[1] * E[1][e]), E[2], { furo: c.papel === 'furo', altura: m.altura });
}

/** Volta à folha com o desenho da vez, ou o da peça escolhida, no tamanho em que ele está. */
export async function mudarODesenho() {
  if (estado.ocupado) return null;
  const naMao = c.armada || c.editando != null, lista = escolhaValida(), agora = naMao ? { forma: c.forma, medidas: medidasDaVez() } : umaForma();
  if (!agora || !['desenho', 'torno', 'caminho'].includes(agora.forma) || (!naMao && temTravada(lista))) return null;
  if (agora.forma === 'caminho') return desenharOCaminho(agora.medidas);
  const { forma, medidas: m } = agora, torno = forma === 'torno', b = torno ? caixaDoTracado(m.tracado) : caixaDoDesenho(m);
  const f = torno ? [m.diametro / 2 / b.x1, m.altura / b.altura] : [m.largura / b.largura, m.fundo / b.altura];
  const tracado = escalarTracado(m.tracado, f[0], f[1], torno ? [0, b.y0] : [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);
  if (modoGaveta()) paineis.fechar();
  const novo = await abrirFolha({ tipo: forma, tracado, titulo: 'Mude o desenho' });
  if (!novo || !estado.malha) { renderizarPainelPecas(); return null; }
  const traco = torno ? undefined : m.traco * Math.min(...f), x = caixaDoTracado(novo);
  const medidas = acertarMedidas(forma, torno ? { ...m, tracado: novo, diametro: x.x1 * 2, altura: x.altura } : { ...m, tracado: novo, traco, largura: null, fundo: null });
  if (naMao) {
    if (c.lugar) { const a = c.lugar.meio, d = meioDoDesenho(medidas); c.lugar.meio = [a[0] + d[0], a[1] + d[1]]; }
    c.medidas[forma] = medidas;
    renderizarPainelPecas();
    return true;
  }
  const io = lista[0], r = await executarPesada('forma-medidas', { objeto: io, forma, medidas, ...comContas(forma, medidas, agora.contas), nome: nomeDe(io), ...(torno ? {} : { desvio: meioDoDesenho(medidas) }) }, 'Mudando o desenho…');
  if (deuCerto(r)) escolherPecas([r.info.objeto]);
  return r;
}

/** O caminho na folha: vale o primeiro traço. A largura e o comprimento saem do desenho. */
async function desenharOCaminho(m) {
  if (modoGaveta()) paineis.fechar();
  const novo = await abrirFolha({ tipo: 'desenho', tracado: m.tracado, titulo: 'Desenhe o caminho' });
  if (!novo || !estado.malha) { renderizarPainelPecas(); return null; }
  if (novo.contornos.length > 1) avisar('O caminho é um traço só: usei o primeiro.', 'info', 4000);
  return trocarMedidas({ tracado: { contornos: novo.contornos.slice(0, 1) }, largura: null, altura: null }, 'Mudando o caminho…');
}

/** Um arquivo SVG: abre no painel, com uma mesa pronta para ele. */
export async function abrirSvgNaMesa(arquivo) {
  if (estado.ocupado) { avisar('Espere o app terminar.', 'aviso', 3000); return false; }
  if (!estado.malha && !(await criarDoZero(''))) return false;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  Object.assign(c, { armada: false, editando: null, tocar: '', lugar: null });
  const ok = await abrirSvg(arquivo);
  if (ok) mostrarFerramenta('desenhar');
  renderizarPainelPecas();
  return ok;
}

export async function porSvgNaMesa() {
  const r = await porSvg();
  if (!deuCerto(r)) return r;
  fecharSvg();
  escolherPecas(r.info.novos);
  renderizarPainelPecas();
  return r;
}

export async function fazerVazado() {
  const r = await aplicarVazado();
  if (!deuCerto(r)) return r;
  escolherPecas(r.info.novos);
  avisar(`${r.quantos === 1 ? 'Um furo pronto' : `${r.quantos} furos prontos`}. Ctrl+Z desfaz.`, 'ok', 3500);
  return r;
}

/** Sólido ou furo: a forma na mão, ou as peças (as escolhidas, se não disser quais). */
export function mudarPapel(papel, objetos = null) {
  if (!objetos && (c.armada || c.editando != null)) { c.papel = papel; renderizarPainelPecas(); return true; }
  const lista = (objetos || escolhaValida()).filter((io) => ehFuro(pecas()[io]) !== (papel === 'furo'));
  if (!lista.length || estado.ocupado || temTravada(lista)) return false;
  soltarPrevia();
  aplicarOperacao('papel', { objetos: lista, papel, nome: nomeDaEscolha(lista) });
  renderizarPainelPecas();
  return true;
}

function mudarFilamentoAqui(n) {
  if (c.armada || c.editando != null) { c.filamento = n; renderizarPainelPecas(); return; }
  const lista = [...escolhaValida()];
  if (temTravada(lista)) { renderizarPainelPecas(); return; }
  for (const io of lista) mudarFilamento(io, 0, n);
  renderizarPainelPecas();
}

/** O lápis do histórico: as medidas daquele passo no painel. */
export function editarNoCriar(i) {
  if (editarDeformacao(i)) return true;
  const passo = estado.historico.passos[i];
  if (!passo || !['forma-por', 'forma-medidas'].includes(passo.tipo) || !estado.malha || estado.ocupado) return false;
  if (passo.params.juntar) { avisar('Este passo tem várias formas juntas. Escolha a peça e use Separar formas para mudar uma delas.', 'info', 6000); return true; }
  const item = passo.tipo === 'forma-por' ? passo.params.itens[0] : passo.params;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  mostrarFerramenta(ferramentaDaForma(item.forma));
  c.escrito = true;
  Object.assign(c, { editando: i, armada: false, tocar: '', lugar: null, forma: item.forma, papel: item.papel || 'solido', filamento: item.filamento || 1 });
  c.medidas[item.forma] = { ...item.medidas };
  c.contas[item.forma] = { ...item.contas };
  renderizarPainelPecas();
  return true;
}

async function guardarEdicao() {
  const i = c.editando, passo = estado.historico.passos[i];
  if (!passo) { soltarForma(); return false; }
  const medidas = medidasDaVez(), p = passo.params, contas = contasDaVez() || undefined;
  const ok = await editarPasso(i, passo.tipo === 'forma-por' ? { ...p, itens: p.itens.map((x, k) => (k && !formaDe(x.forma).par ? x : { ...x, contas, medidas: x.medidas.lado ? { ...medidas, lado: x.medidas.lado } : medidas, papel: c.papel, filamento: c.filamento })) } : { ...p, medidas, contas });
  if (ok) soltarForma();
  return ok;
}

// --- juntar, tirar, cruzar e separar (C2) ------------------------------------------------

const receitaDeJuntar = () => {
  const objetos = [...escolhaValida()];
  return { objetos, modo: c.modo, alvo: c.modo === 'tirar' ? alvoDaVez(objetos) : null };
};
/** No "Tirar", quem fica: a escolhida no painel, ou a maior. */
const alvoDaVez = (lista) => (lista.includes(c.alvo) ? c.alvo : maior(lista));
const maior = (lista) => {
  let melhor = null, vol = -1;
  for (const io of lista) { const t = tamanhoDe(caixaVirtual([io])), v = t[0] * t[1] * t[2]; if (v > vol) { vol = v; melhor = io; } }
  return melhor;
};
const chaveDaPrevia = (p) => `${estado.historico.versao}|${estado.historico.posicao}|${p.modo}|${p.alvo}|${p.objetos.join()}`;

function soltarPrevia() {
  if (!c.previa) return;
  c.previa = null;
  atualizarMontagem();
}

/** Mostra como fica, sem mudar nada (de novo: volta às peças). */
export async function verJuntar() {
  if (c.previa) { soltarPrevia(); renderizarPainelPecas(); return null; }
  const p = receitaDeJuntar();
  if (p.objetos.length < 2 || estado.ocupado) return null;
  const r = await analisarNoWorker({ tipo: 'formas', formas: p, texto: 'Montando a prévia…' }, 'Montando a prévia…', 'Não deu para juntar');
  if (r) {
    c.previa = { ...r, chave: chaveDaPrevia(p) };
    atualizarMontagem();
  }
  renderizarPainelPecas();
  return r;
}

/** Chamada por atualizarMontagem: desenha a prévia de juntar, se houver. */
export function mostrarPreviaDeJuntar() {
  if (!c.previa) return false;
  const furo = c.modo === 'tirar' && ehFuro(pecas()[alvoDaVez(escolhaValida())]);
  visualizador.mostrarMontagem({ solidos: c.previa.cores.map((x) => ({ pos: x.pos, cor: corDoFilamento(estado.malha, x.filamento), fantasma: furo })) });
  return true;
}

export async function juntarFormas(modo = null, objetos = null) {
  if (modo) c.modo = modo;
  if (objetos) escolherPecas(objetos);
  const p = receitaDeJuntar();
  if (p.objetos.length < 2) { avisar('Escolha duas ou mais peças primeiro (Shift e clique).', 'aviso', 3500); return null; }
  if (estado.ocupado || temTravada(p.objetos)) return null;
  soltarPrevia();
  const nome = p.modo === 'tirar' ? nomeDe(p.alvo) : p.objetos.slice(0, 3).map(nomeDe).join(' + ') + (p.objetos.length > 3 ? '…' : '');
  const r = await executarPesada('forma-juntar', { ...p, nome }, 'Juntando as formas…');
  if (!deuCerto(r)) return r;
  escolherPecas([r.info.objeto]);
  avisar(`${{ somar: 'Formas juntas', tirar: 'Pedaço tirado', cruzar: 'Ficou o que elas têm em comum' }[p.modo]}. Ctrl+Z desfaz.`, 'ok', 3500);
  return r;
}

export async function separarFormas() {
  const lista = escolhaValida();
  if (lista.length !== 1 || estado.ocupado || temTravada(lista)) return null;
  const r = await executarPesada('forma-separar', { objeto: lista[0], nome: nomeDe(lista[0]) }, 'Separando as formas…');
  if (!deuCerto(r)) return r;
  escolherPecas(r.info.novos);
  avisar(`${r.info.pecas} formas separadas.`, 'ok', 2500);
  return r;
}

/** Erro e avisos de uma operação. Devolve se deu certo. */
export function deuCerto(r) {
  if (!r) return false;
  if (r.erro) { avisar(r.erro, 'erro', 8000); renderizarPainelPecas(); return false; }
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 9000);
  return true;
}

// --- alinhar e distâncias (C3a e C3b) ------------------------------------------------------

/** Quem fica parada: 'mesa' ou o número de uma peça. */
export function paradaDaVez(lista = escolhaValida()) {
  if (c.parada === 'mesa' && lista.length) return 'mesa';
  const io = c.parada == null ? -1 : pecas().findIndex((o) => o.uid === c.parada);
  if (io >= 0 && !(lista.length === 1 && lista[0] === io)) return io;
  return lista.length > 1 ? maior(lista) : 'mesa';
}
const queAndam = (lista, parada) => lista.filter((io) => io !== parada);

function caixaParada(parada) {
  if (parada !== 'mesa') return caixaVirtual([parada]);
  const o = origemPlaca(Math.max(0, placaDaVista()), estado.malha.placas.length);
  return { min: [o[0], o[1], 0], max: [o[0] + IMPRESSORA.mesaX, o[1] + IMPRESSORA.mesaY, IMPRESSORA.alturaMax] };
}

const andar = (objetos, ds, acao) => {
  if (!ds.some((d) => Math.hypot(...d) > 1e-6)) { avisar('Já está assim.', 'info', 1800); return false; }
  return transformarEscolha(acao, { matrizes: ds.map(translacao), objetos });
};

export function alinharEscolha(eixo, jeito) {
  const lista = escolhaValida(), parada = paradaDaVez(lista), quem = queAndam(lista, parada);
  if (!quem.length) return false;
  const ref = caixaParada(parada);
  return andar(quem, quem.map((io) => alinhar(caixaVirtual([io]), ref, eixo, jeito)), jeito === 'antes' || jeito === 'depois' ? 'encostar' : 'alinhar');
}

export function definirDistancia(lado, valor) {
  const lista = escolhaValida(), parada = paradaDaVez(lista), quem = queAndam(lista, parada);
  if (quem.length !== 1 || !Number.isFinite(valor)) { renderizarPainelPecas(); return false; }
  return andar(quem, [andarAte(caixaVirtual(quem), caixaParada(parada), lado, valor)], 'distancia');
}

export const subirEscolha = (sinal, fino = false) => moverEscolha([0, 0, sinal * (fino ? 0.1 : estado.pecas.passo)], 'subir');

// --- repetir e outra metade (C3c e C3d) -----------------------------------------------------

/** As medidas do repetir, com o que falta tirado do tamanho da escolha. */
export function repetirDaVez() {
  const lista = escolhaValida(), t = lista.length ? tamanhoDe(caixaVirtual(lista)) : [20, 20, 20], r = c.repetir;
  const folga = (e) => Math.round((t[e] + 2) * 10) / 10;
  return { ...r, passo: r.passo ?? folga({ x: 0, y: 1, z: 2 }[r.eixo]), passoX: r.passoX ?? folga(0), passoY: r.passoY ?? folga(1), raio: r.raio ?? Math.round(Math.max(t[0], t[1]) * 15) / 10 };
}

async function porCopias(lugares, jeito) {
  const lista = [...escolhaValida()];
  if (!lista.length || estado.ocupado) return null;
  if (!lugares.length) { avisar('Diga quantas cópias quer.', 'aviso', 3000); return null; }
  if (lugares.length * lista.length > MAX_LUGARES) { avisar(`São cópias demais de uma vez (o limite é ${MAX_LUGARES}).`, 'aviso', 4000); return null; }
  const r = await executarPesada('pecas', { acao: 'repetir', objetos: lista, lugares, jeito, nome: nomeDaEscolha(lista) }, 'Repetindo…');
  return deuCerto(r) ? { ...r, lista, novos: r.info.novos } : null;
}

export async function repetirEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return null;
  const r = repetirDaVez(), caixa = caixaVirtual(lista), meio = meioDe(caixa);
  let lugares;
  if (r.jeito === 'linha') lugares = emLinha(r.copias, r.eixo, r.passo);
  else if (r.jeito === 'grade') lugares = emGrade(r.colunas, r.linhas, r.passoX, r.passoY);
  else {
    let centro = [meio[0], meio[1] - r.raio];
    if (r.centro === 'mesa') centro = meioDe(caixaParada('mesa'));
    else if (r.centro !== 'raio') { const io = pecas().findIndex((o) => String(o.uid) === String(r.centro)); if (io >= 0) centro = meioDe(caixaVirtual([io])); }
    if (Math.hypot(centro[0] - meio[0], centro[1] - meio[1]) < 0.05) { avisar('A peça está bem no meio da volta. Afaste ela do centro primeiro.', 'aviso', 5000); return null; }
    lugares = emCirculo(r.voltas, centro);
  }
  const f = await porCopias(lugares, r.jeito);
  if (!f) return null;
  escolherPecas([...f.lista, ...f.novos]);
  avisar(`${f.novos.length === 1 ? 'Uma cópia pronta' : `${f.novos.length} cópias prontas`}.`, 'ok', 2500);
  return f;
}

/** Copia a escolha para outro lugar (Alt e arrastar). */
export async function copiarPara(T) {
  const f = await porCopias([T], 'linha');
  if (f) { lembrarIgual(f.lista, f.novos); escolherPecas(f.novos); }
  return f;
}

let igual = null; // { de: [uids], para: [uids] }: a última cópia e de onde ela veio

/** Uma cópia foi feita (duplicar, Alt e arrastar): o "Repetir igual" usa a distância e o giro dela. */
export function lembrarIgual(de, para) {
  igual = de.length === para.length ? { de: de.map((io) => pecas()[io].uid), para: para.map((io) => pecas()[io].uid) } : null;
}

/** A mudança da original até a cópia escolhida, ou null se a escolha não é a última cópia. */
function mudancaIgual() {
  const lista = escolhaValida();
  if (!igual || lista.length !== igual.para.length || lista.some((io) => !igual.para.includes(pecas()[io].uid))) return null;
  const a = pecas().find((o) => o.uid === igual.de[0]), b = pecas().find((o) => o.uid === igual.para[0]);
  return a && b && a.matriz && b.matriz ? compor(inversa(a.matriz), b.matriz) : null;
}

export async function repetirIgual() {
  const T = mudancaIgual();
  if (!T) { avisar('Duplique a peça, ponha a cópia no lugar e use de novo: a próxima sai igual.', 'info', 5000); return null; }
  return copiarPara(T);
}

/** Ctrl+D: duplica; se a última cópia já foi posta no lugar, faz a próxima com a mesma mudança. */
export function duplicarOuRepetir() {
  const h = estado.historico, passo = h.passos[h.posicao - 1];
  return passo && passo.tipo === 'transformar' && mudancaIgual() ? repetirIgual() : duplicarEscolha(1);
}

export async function criarMetade() {
  const lista = escolhaValida(), m = c.metade;
  if (!lista.length || estado.ocupado || (m.juntar && temTravada(lista))) return null;
  const f = await porCopias([outraMetade(caixaVirtual(lista), m.lado, m.vao)], 'metade');
  if (!f) return null;
  const todas = [...f.lista, ...f.novos];
  if (m.juntar) return juntarFormas('somar', todas);
  escolherPecas(todas);
  avisar('Outra metade pronta.', 'ok', 2500);
  return f;
}

// --- painel ---------------------------------------------------------------------------------

function dadosDoCriar() {
  const m = estado.malha, lista = escolhaValida(), n = lista.length, objetos = pecas();
  const filamentos = Array.from({ length: m ? numFilamentos(m) : 4 }, (_, i) => i + 1);
  const papelDe = (io) => (ehFuro(objetos[io]) ? 'furo' : 'solido');
  let escolhida = null;
  if (n && !c.armada) {
    const um = n === 1 ? objetos[lista[0]] : null, f = um && medidasDaPeca(m, um), item = um && construcaoDe(m, um);
    escolhida = {
      aviso: f && f.forma === 'texto' ? c.aviso : '', avisoDaFolga: um ? avisoDaFolga(filamentoDaParte(um.partes[0], um)) : '',
      nome: um ? um.nome : `${n} peças`, ...(f || {}), grupo: !!(item && item.grupo), filamentos,
      papel: lista.every((io) => ehFuro(objetos[io])) ? 'furo' : lista.some((io) => ehFuro(objetos[io])) ? '' : 'solido',
      filamento: lista.every((io) => objetos[io].partes.length === 1) ? filamentoDaParte(objetos[lista[0]].partes[0], objetos[lista[0]]) : 0,
    };
  }
  const parada = m ? paradaDaVez(lista) : 'mesa', quem = queAndam(lista, parada);
  const outras = objetos.map((o, io) => [io, o]).filter(([io]) => !(n === 1 && lista[0] === io)).slice(0, 60);
  const passo = c.editando != null ? estado.historico.passos[c.editando] : null;
  return {
    somar: estado.pecas.somar,
    formas: { forma: c.forma, armada: c.armada, medidas: medidasDaVez(), contas: contasDaVez() || {}, papel: c.papel, filamento: c.filamento, filamentos, escolhida, editando: passo ? (passo.tipo === 'forma-por' ? 'por' : 'medidas') : '', aviso: c.forma === 'texto' ? c.aviso : '', naFace: !!c.lugar, livre: c.livre, abertos: c.abertos, avisoDaFolga: avisoDaFolga() },
    tampa: dadosDaTampa(lista),
    deformar: dadosDeDeformar(), trelica: dadosDaTrelica(),
    nomes: dadosDosNomes(), guardadas: dadosDasGuardadas(),
    svg: c.svg, tocar: c.tocar, filamentos, temPeca: objetos.length > 0,
    vazar: dadosDoVazado(),
    juntar: { pecas: lista.map((io) => ({ io, nome: objetos[io].nome, papel: papelDe(io) })), modo: c.modo, alvo: c.modo === 'tirar' ? alvoDaVez(lista) : null, previa: !!c.previa, podeSeparar: !!(escolhida && escolhida.grupo), avisos: c.previa && c.previa.semEncostar.length ? [`Não encosta na peça: ${c.previa.semEncostar.slice(0, 3).join(', ')}.`] : [] },
    alinhar: {
      tem: quem.length > 0, parada, grade: c.grade, quemAnda: quem.length === 1 ? objetos[quem[0]].nome : `${quem.length} peças`,
      paradas: [['mesa', 'A mesa'], ...outras.map(([io, o]) => [io, o.nome])],
      dist: quem.length === 1 ? distancias(caixaVirtual(quem), caixaParada(parada)) : null,
    },
    repetir: { tem: n > 0, repetir: repetirDaVez(), podeIgual: !!mudancaIgual(), centros: [['mesa', 'Meio da mesa'], ['raio', 'Um raio que eu digo'], ...outras.map(([, o]) => [o.uid, o.nome])] },
    metade: { tem: n > 0, metade: c.metade },
  };
}

export function renderizarPainelCriar() {
  const el = $('conteudo-criar');
  if (c.previa && estado.malha && c.previa.chave !== chaveDaPrevia(receitaDeJuntar())) soltarPrevia();
  if (c.vazar.face && !faceVale()) soltarFace();
  const foco = document.activeElement;
  if (el.contains(foco) && (foco.tagName === 'TEXTAREA' || (foco.tagName === 'INPUT' && foco.type === 'text'))) return; // não redesenha enquanto digita
  el.innerHTML = htmlCriar(dadosDoCriar());
}

const LIMITES = { copias: [1, MAX_LUGARES], colunas: [1, 50], linhas: [1, 50], voltas: [2, 200], passo: [-1000, 1000], passoX: [-1000, 1000], passoY: [-1000, 1000], raio: [0.1, 1000] };

export function mudarRepetir(id, valor) {
  const [a, b] = LIMITES[id] || [0, 0];
  if (Number.isFinite(valor)) c.repetir[id] = Math.min(b, Math.max(a, ['copias', 'colunas', 'linhas', 'voltas'].includes(id) ? Math.round(valor) : valor));
  renderizarPainelPecas();
}

export function ligarCriar() {
  const el = $('conteudo-criar');
  const redesenhar = () => renderizarPainelPecas();
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (clicarNosNomes(d) || clicarNoDeformar(d)) return;
    if (d.criarForma) escolherForma(d.criarForma);
    else if (d.criarPor !== undefined) { if (modoGaveta()) paineis.fechar(); porForma(); }
    else if (d.criarSoltar !== undefined) soltarForma();
    else if (d.criarNovoTexto !== undefined) escolherForma('texto');
    else if (d.criarFolha) desenharNovo(...d.criarFolha.split(','));
    else if (d.criarMudarDesenho !== undefined) mudarODesenho();
    else if (d.criarAbrirSvg !== undefined) $('entrada-svg').click();
    else if (d.criarPe !== undefined) mudarAcabamento({ baixo: ACABAMENTO.pe, jeitoBaixo: 'chanfro' });
    else if (d.criarJeitoCima) mudarMedidaDaForma('jeitoCima', d.criarJeitoCima);
    else if (d.criarJeitoBaixo) mudarMedidaDaForma('jeitoBaixo', d.criarJeitoBaixo);
    else if (d.svgPor !== undefined) { if (modoGaveta()) paineis.fechar(); porSvgNaMesa(); }
    else if (d.svgFechar !== undefined) { fecharSvg(); redesenhar(); }
    else if (d.vazarPadrao) { mudarVazado('padrao', d.vazarPadrao); redesenhar(); }
    else if (d.vazarFundo) { mudarVazado('atravessa', d.vazarFundo === 'tudo'); redesenhar(); }
    else if (d.vazarFazer !== undefined) { if (modoGaveta()) paineis.fechar(); fazerVazado(); }
    else if (d.criarPronta) trocarMedidas(formaDe(formaNoPainel()).prontas[Number(d.criarPronta)].medidas, 'Mudando a medida…');
    else if (d.criarCaminho) { const x = CAMINHOS[Number(d.criarCaminho)]; trocarMedidas({ tracado: { contornos: [{ fechado: x.fechado, pts: x.pts }] }, largura: null, altura: null }, 'Mudando o caminho…'); }
    else if (d.criarPar !== undefined) fazerPar();
    else if (d.criarTeste !== undefined) fazerTeste();
    else if (d.criarCaixaOca !== undefined) { c.medidas.caixa = acertarMedidas('caixa', { largura: 60, fundo: 40, altura: 30, parede: 2, piso: 1.6, ...(c.medidas.caixa && c.medidas.caixa.parede ? c.medidas.caixa : {}) }); escolherForma('caixa').then(() => mostrarFerramenta('formas')); }
    else if (d.tampaFazer !== undefined) fazerTampa();
    else if (d.tampaTeste !== undefined) fazerTesteDaTampa();
    else if (d.criarPadrao) mudarMedidaDaForma('padrao', d.criarPadrao);
    else if (d.criarGuardar !== undefined) guardarEdicao();
    else if (d.criarJeito) mudarMedidaDaForma('jeito', d.criarJeito);
    else if (d.criarOnde) mudarMedidaDaForma('onde', d.criarOnde);
    else if (d.criarPapel) mudarPapel(d.criarPapel);
    else if (d.criarQual) mudarPapel(d.criarQual, [Number(d.criarPapelDe)]);
    else if (d.criarGirar !== undefined) girarEscolha('z', 90);
    else if (d.criarSubir) subirEscolha(Number(d.criarSubir), e.shiftKey);
    else if (d.criarModo) { c.modo = d.criarModo; soltarPrevia(); redesenhar(); }
    else if (d.criarVer !== undefined) { if (modoGaveta()) paineis.fechar(); verJuntar(); }
    else if (d.criarJuntar !== undefined) { if (modoGaveta()) paineis.fechar(); juntarFormas(); }
    else if (d.criarSeparar !== undefined) separarFormas();
    else if (d.criarAlinhar) { const [eixo, jeito] = d.criarAlinhar.split(','); alinharEscolha(Number(eixo), jeito); }
    else if (d.criarGrade) { c.grade = Number(d.criarGrade); redesenhar(); }
    else if (d.criarRepetirJeito) { c.repetir.jeito = d.criarRepetirJeito; redesenhar(); }
    else if (d.criarEixo) { Object.assign(c.repetir, { eixo: d.criarEixo, passo: null }); redesenhar(); }
    else if (d.criarRepetir !== undefined) repetirEscolha();
    else if (d.criarIgual !== undefined) repetirIgual();
    else if (d.criarVirar) espelharEscolha(d.criarVirar);
    else if (d.criarMetade !== undefined) criarMetade();
  });
  el.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.criarTexto !== undefined) { t.blur(); mudarMedidaDaForma('texto', t.value); return; }
    const texto = t.type === 'text';
    if (texto) t.blur();
    if (mudarNosNomes(d, t) || mudarNoDeformar(d, t)) return;
    const v = calcularAqui(t.value);
    if (d.criarEscolha) mudarMedidaDaForma(d.criarEscolha, t.value);
    else if (d.tampa) { mudarTampa(d.tampa, t.type === 'checkbox' ? t.checked : d.tampa === 'jeito' ? t.value : v); redesenhar(); }
    else if (d.criarVaos) mudarMedidaDaForma(d.criarVaos, lerVaos(t.value));
    else if (d.criarFonte !== undefined) mudarMedidaDaForma('fonte', t.value);
    else if (d.criarOca !== undefined) mudarMedidaDaForma('parede', t.checked ? ACABAMENTO.parede : 0);
    else if (d.criarLivre !== undefined) { c.livre = !t.checked; redesenhar(); }
    else if (d.svg) { mudarSvg(d.svg, t.type === 'checkbox' ? t.checked : v); redesenhar(); }
    else if (d.vazar) { mudarVazado(d.vazar, v); redesenhar(); }
    else if (d.criarMedida) mudarMedidaDaForma(d.criarMedida, v, contaDoCampo(t.value));
    else if (d.criarFilamento !== undefined) mudarFilamentoAqui(Number(t.value));
    else if (d.criarAlvo !== undefined) { c.alvo = Number(t.value); soltarPrevia(); redesenhar(); }
    else if (d.criarParada !== undefined) { c.parada = t.value === 'mesa' ? 'mesa' : pecas()[Number(t.value)].uid; redesenhar(); }
    else if (d.criarDist) definirDistancia(d.criarDist, v);
    else if (d.criarRep) mudarRepetir(d.criarRep, v);
    else if (d.criarCentro !== undefined) { c.repetir.centro = t.value; redesenhar(); }
    else if (d.criarLado !== undefined) c.metade.lado = t.value;
    else if (d.criarVao !== undefined) { if (Number.isFinite(v)) c.metade.vao = v; redesenhar(); }
    else if (d.criarMetadeJuntar !== undefined) c.metade.juntar = t.checked;
    else if (d.criarVarias !== undefined) { estado.pecas.somar = t.checked; redesenhar(); }
  });
  // as partes que abrem e fecham ficam como a pessoa deixou
  el.addEventListener('toggle', (e) => { const id = e.target.dataset.criarBloco; if (id) c.abertos[e.target.open ? 'add' : 'delete'](id); }, true);
  $('entrada-svg').addEventListener('change', (e) => { const a = e.target.files[0]; e.target.value = ''; if (a) abrirSvgNaMesa(a); });
  // Enter num campo vale como sair dele
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'text') e.target.blur(); });
}

/** "2" = dois vãos iguais; "30; 45" (ou com espaço) = a medida de cada um, e o resto fica com o último. */
export function lerVaos(texto) {
  const l = String(texto).split(/[;\s]+/).map((x) => Number(x.replace(',', '.'))).filter((x) => x > 0);
  if (!l.length) return 1;
  return l.length === 1 && Number.isInteger(l[0]) && l[0] <= ACABAMENTO.vaosMax ? l[0] : l;
}

const mudarAcabamento = (mudou) => trocarMedidas(mudou, 'Mudando a borda…');
const formaNoPainel = () => { const e = umaForma(); return c.armada || c.editando != null || !e ? c.forma : e.forma; };

/** Várias medidas de uma vez (tamanho pronto, caminho, pé de elefante): da forma na mão ou da peça. */
async function trocarMedidas(mudou, texto) {
  if (c.armada || c.editando != null) {
    const novas = acertarMedidas(c.forma, { ...medidasDaVez(), ...mudou });
    c.contas[c.forma] = contasVivas(c.forma, novas, contasDaVez());
    c.medidas[c.forma] = novas;
    renderizarPainelPecas();
    return true;
  }
  const lista = escolhaValida(), agora = umaForma();
  if (!agora || estado.ocupado || temTravada(lista)) return null;
  const medidas = acertarMedidas(agora.forma, { ...agora.medidas, ...mudou });
  const r = await executarPesada('forma-medidas', { objeto: lista[0], forma: agora.forma, medidas, ...comContas(agora.forma, medidas, agora.contas), nome: nomeDe(lista[0]) }, texto);
  if (deuCerto(r)) escolherPecas([r.info.objeto]);
  return r;
}
