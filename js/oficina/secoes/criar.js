// Seção: aba Criar. Pôr formas prontas na mesa e mudar as medidas (C1), somar e furar (C2),
// alinhar, distâncias, repetir e a outra metade (C3). Trabalha junto com o modo Peças: escolher,
// arrastar, girar, copiar e colar são os mesmos da Mesa.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { IMPRESSORA } from '../../config.js';
import { calcular } from '../../base/contas.js';
import { origemPlaca } from '../../base/placas.js';
import { compor, inversa, translacao } from '../../base/pecas.js';
import { corDoFilamento, filamentoDaParte, numFilamentos } from '../../base/projeto.js';
import { MAX_LUGARES } from '../../base/mesa/pecas.js';
import { arquivoDaMesaVazia } from '../../base/mesa-vazia.js';
import { formaDe, acertarMedidas } from '../../base/formas3d/tabela.js';
import { ehFuro, construcaoDe, medidasDaPeca } from '../../base/formas3d/objeto.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import * as sel from '../nucleo/selecao.js';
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

const c = estado.criar;
const pecas = () => (estado.malha ? estado.malha.objetos : []);
const nomeDe = (io) => pecas()[io].nome;

// --- começar -------------------------------------------------------------------------

/** Mesa vazia: um projeto novo, sem arquivo nenhum. O trabalho aberto fica guardado. */
export async function criarDoZero() {
  if (estado.ocupado) { avisar('Espere o app terminar.', 'aviso', 3000); return false; }
  await abrirArquivo(arquivoDaMesaVazia());
  if (!estado.malha) return false;
  usarFerramenta('formas');
  return true;
}

/** Sai do que estava pela metade (forma na mão, prévia, edição pelo lápis). */
export function sairDoCriar() {
  c.armada = false;
  c.editando = null;
  soltarPrevia();
}

// --- formas (C1) -----------------------------------------------------------------------

export const medidasDaVez = () => acertarMedidas(c.forma, c.medidas[c.forma]);

/** Escolhe a forma: o próximo toque na mesa ou numa face põe ela ali. */
export async function escolherForma(id) {
  if (!formaDe(id)) return;
  if (!estado.malha && !estado.ocupado && !(await criarDoZero())) return;
  if (!estado.malha || estado.ocupado) return;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  soltarPrevia();
  Object.assign(c, { forma: id, armada: true, editando: null });
  renderizarPainelPecas();
}

export function soltarForma() {
  c.armada = false;
  c.editando = null;
  renderizarPainelPecas();
}

/** Altura da forma, da base até em cima (mm). */
function alturaDaForma(forma, m) {
  if (forma === 'esfera') return m.diametro;
  if (forma === 'meia-esfera') return m.diametro / 2;
  if (forma === 'rosquinha') return m.grossura;
  return m.altura;
}

/** Põe a forma da vez: em T, ou no lugar livre mais perto do centro da mesa. */
export async function porForma(T = null) {
  if (!estado.malha || estado.ocupado) return null;
  const medidas = medidasDaVez();
  const r = await executarPesada('forma-por', { itens: [{ forma: c.forma, medidas, papel: c.papel, filamento: c.filamento, ...(T ? { T } : {}) }] }, 'Pondo a forma…');
  if (!deuCerto(r)) return r;
  c.armada = false;
  escolherPecas(r.info.novos);
  return r;
}

/** Toque com uma forma na mão: numa face, ela nasce encostada; na mesa, em pé ali. */
export function tocarNoCriar(t) {
  const m = estado.malha;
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
export async function mudarMedidaDaForma(id, valor) {
  if (typeof valor === 'number' && !Number.isFinite(valor)) { avisar('Digite um número ou uma conta, como 80/3.', 'aviso', 3500); renderizarPainelPecas(); return null; }
  if (c.armada || c.editando != null) {
    c.medidas[c.forma] = acertarMedidas(c.forma, { ...medidasDaVez(), [id]: valor });
    renderizarPainelPecas();
    return true;
  }
  const lista = escolhaValida();
  if (lista.length !== 1 || estado.ocupado || temTravada(lista)) { renderizarPainelPecas(); return null; }
  const io = lista[0], agora = medidasDaPeca(estado.malha, pecas()[io]);
  if (!agora) return null;
  const medidas = acertarMedidas(agora.forma, { ...agora.medidas, [id]: valor });
  if (Object.keys(medidas).every((k) => medidas[k] === agora.medidas[k])) { renderizarPainelPecas(); return null; }
  const r = await executarPesada('forma-medidas', { objeto: io, forma: agora.forma, medidas, nome: nomeDe(io) }, 'Mudando a medida…');
  if (deuCerto(r)) escolherPecas([r.info.objeto]);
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
  const passo = estado.historico.passos[i];
  if (!passo || !['forma-por', 'forma-medidas'].includes(passo.tipo) || !estado.malha || estado.ocupado) return false;
  const item = passo.tipo === 'forma-por' ? passo.params.itens[0] : passo.params;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  mostrarFerramenta('formas');
  Object.assign(c, { editando: i, armada: false, forma: item.forma, papel: item.papel || 'solido', filamento: item.filamento || 1 });
  c.medidas[item.forma] = { ...item.medidas };
  renderizarPainelPecas();
  return true;
}

async function guardarEdicao() {
  const i = c.editando, passo = estado.historico.passos[i];
  if (!passo) { soltarForma(); return false; }
  const medidas = medidasDaVez(), p = passo.params;
  const ok = await editarPasso(i, passo.tipo === 'forma-por' ? { ...p, itens: p.itens.map((x, k) => (k ? x : { ...x, medidas, papel: c.papel, filamento: c.filamento })) } : { ...p, medidas });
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
function deuCerto(r) {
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
    formas: { forma: c.forma, armada: c.armada, medidas: medidasDaVez(), papel: c.papel, filamento: c.filamento, filamentos, escolhida, editando: passo ? (passo.tipo === 'forma-por' ? 'por' : 'medidas') : '' },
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
  const foco = document.activeElement;
  if (el.contains(foco) && foco.tagName === 'INPUT' && foco.type === 'text') return; // não redesenha enquanto digita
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
    if (d.criarForma) escolherForma(d.criarForma);
    else if (d.criarPor !== undefined) { if (modoGaveta()) paineis.fechar(); porForma(); }
    else if (d.criarSoltar !== undefined) soltarForma();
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
    const texto = t.type === 'text';
    if (texto) t.blur();
    const v = calcular(t.value);
    if (d.criarMedida) mudarMedidaDaForma(d.criarMedida, v);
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
  // Enter num campo vale como sair dele
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'text') e.target.blur(); });
}
