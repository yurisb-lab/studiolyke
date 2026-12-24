// Seção: cabeças trocáveis (7.3). Guarda a cabeça de um boneco dividido com a bola no pescoço
// e põe uma guardada em outro, com a prévia no boneco montado. "Pôr" é um passo do histórico;
// guardar não muda o modelo.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { caixaDosObjetos } from '../../base/pecas.js';
import { protegerGuardados } from '../../base/armazenamento.js';
import * as projetos from '../../base/projetos.js';
import { pescocosDeBola, paraOPescoco, tamanhoSugerido, transposta, aplicarGiro, TAMANHO_CABECA } from '../nucleo/cabecas.js';
import { listarCabecas, gravarCabeca, lerCabeca, renomearCabeca, tirarCabeca, MAX_NOME } from '../nucleo/cabecas-guardadas.js';
import { corDaParte } from '../nucleo/divisao.js';
import { htmlCabecas, htmlBarraCabecas, textoDoTamanho } from '../ui/painel-cabecas.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { perfilDosObjetos } from './folga.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { faixasNaTela } from './dividir.js';
import { atualizarMontagem, dadosDaMontada } from './montagem.js';
import { abrirBoneco, mudarEncaixe, verParte } from './boneco.js';
import { perguntarNome, salvarAgora } from './projetos.js';
import { usarFerramenta } from './abas.js';

const FRENTE = [0.45, -1, 0.3]; // de onde a miniatura é tirada, no lugar padrão da cabeça

/** O painel ainda vale? Se o modelo mudou, procura os pescoços de novo. */
export function cabecasValidas() {
  const s = estado.cabecas, m = estado.malha;
  if (!s.ativo) return false;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharCabecas({ redesenhar: false }); return false; }
  if (s.aplicando || (m.indices.length === s.nInd && ultimoPassoDoModelo() === s.ultimo)) return true;
  procurar();
  return true;
}

function procurar() {
  const s = estado.cabecas, m = estado.malha;
  Object.assign(s, { pescocos: pescocosDeBola(m), nInd: m.indices.length, ultimo: ultimoPassoDoModelo(), escolhida: null, dados: null, peca: null });
  s.qual = Math.min(s.qual, Math.max(0, s.pescocos.length - 1));
}

const escolhida = () => estado.cabecas.lista.find((c) => c.id === estado.cabecas.escolhida) || null;
const pescoco = () => estado.cabecas.pescocos[estado.cabecas.qual] || null;

export function renderizarCabecas(el) {
  el.innerHTML = htmlCabecas({ cabecas: estado.cabecas, objetos: estado.malha ? estado.malha.objetos.map((o) => o.nome) : [] });
}

export function renderizarBarraCabecas(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraCabecas(estado.cabecas);
}

export async function abrirCabecas() {
  const s = estado.cabecas;
  if (!estado.malha || estado.ocupado) return false;
  if (!s.ativo) { s.ativo = true; s.qual = 0; procurar(); }
  s.lista = await listarCabecas();
  if (!s.ativo) return false; // (fechou enquanto lia)
  renderizarPainelCorte();
  return true;
}

export function fecharCabecas({ redesenhar = true } = {}) {
  const s = estado.cabecas;
  if (!s.ativo) return;
  const via = !!s.escolhida;
  Object.assign(s, { ativo: false, escolhida: null, dados: null, pescocos: [], nInd: -1, ultimo: null });
  if (via) atualizarMontagem();
  if (redesenhar) renderizarPainelCorte();
}

/** Os triângulos da tela de um objeto, levados pela volta T (para a prévia). */
export function triangulosDaTela(io, { R, t }) {
  const m = estado.malha, tela = estado.tela, P = (tela && tela.posicoes) || m.posicoes, I = tela ? tela.indices : m.indices;
  const faixas = faixasNaTela(io), pos = new Float32Array(faixas.reduce((n, f) => n + f.t1 - f.t0, 0) * 9);
  let k = 0;
  for (const f of faixas) {
    for (let i = f.t0 * 3; i < f.t1 * 3; i++) {
      const v = I[i] * 3;
      for (let e = 0; e < 3; e++) pos[k++] = R[e][0] * P[v] + R[e][1] * P[v + 1] + R[e][2] * P[v + 2] + t[e];
    }
  }
  return pos;
}

/** A foto da cabeça, de frente, para a lista. Sem foto, a lista mostra o ícone. */
async function fotografar(io, T) {
  try {
    visualizador.limparMontagem(); // (com o boneco montado na tela, a peça fica escondida)
    const c = caixaDosObjetos(estado.malha, [io]), volta = transposta(T.R);
    const png = await visualizador.capturarMiniatura(128, { min: c.min, max: c.max, lado: aplicarGiro(volta, FRENTE), cima: aplicarGiro(volta, [0, 0, 1]) });
    let s = '';
    for (const b of png) s += String.fromCharCode(b);
    return `data:image/png;base64,${btoa(s)}`;
  } catch (e) {
    console.warn('Sem foto da cabeça:', e);
    return null;
  }
}

/** Guarda a cabeça do boneco (ou a peça solta escolhida). nome: sem ele, pergunta. */
export async function guardarCabeca(nome = null) {
  const s = estado.cabecas, m = estado.malha, p = pescoco();
  if (!cabecasValidas() || estado.ocupado || !m) return null;
  const io = p ? p.cabeca : Math.min(s.peca || 0, m.objetos.length - 1), sugestao = (p ? p.peca : m.objetos[io].nome).slice(0, MAX_NOME);
  const dado = nome || await perguntarNome(sugestao, { titulo: 'Guardar a cabeça', rotulo: 'Nome', botao: 'Guardar' });
  if (!dado || estado.malha !== m || estado.ocupado) return null;
  const r = await analisarNoWorker({ tipo: 'cabeca', objeto: io, texto: 'Guardando a cabeça…' }, 'Guardando a cabeça…', 'Não consegui guardar');
  if (!r) return null;
  const miniatura = await fotografar(io, r.T);
  let c;
  try {
    c = await gravarCabeca({ nome: dado, arquivo: r.arquivo, previa: triangulosDaTela(io, r.T), miniatura, ...r.dados });
  } catch (e) {
    avisar(`Não deu para guardar neste aparelho: ${e.message}`, 'erro', 8000);
    return null;
  }
  protegerGuardados();
  s.lista = await listarCabecas();
  atualizarMontagem();
  renderizarPainelCorte();
  avisar(`"${c.nome}" guardada. Abra outro boneco, divida com a Bola no pescoço e escolha ela aqui.`, 'ok', 8000);
  return c;
}

/** Mostra uma cabeça guardada no boneco montado (de novo na mesma: larga). */
export async function escolherCabeca(id) {
  const s = estado.cabecas, p = pescoco();
  if (!cabecasValidas() || estado.ocupado || !p) return false;
  if (!id || s.escolhida === id) { largar(); return false; }
  const c = s.lista.find((x) => x.id === id), dados = c && await lerCabeca(id);
  if (!dados || !dados.arquivo) { avisar('Esta cabeça não está mais guardada neste aparelho.', 'aviso', 6000); return false; }
  if (!s.ativo || pescoco() !== p) return false;
  const primeira = !s.escolhida;
  Object.assign(s, { escolhida: id, dados, fator: tamanhoSugerido(c.largura, p.largura), giro: 0 });
  atualizarMontagem();
  renderizarPainelCorte();
  if (primeira) enquadrar();
  if (modoGaveta()) paineis.fechar();
  return true;
}

function largar() {
  const s = estado.cabecas;
  if (!s.escolhida) return;
  Object.assign(s, { escolhida: null, dados: null });
  atualizarMontagem();
  visualizador.enquadrar(undefined, { animar: true });
  renderizarPainelCorte();
}

let caixaMontada = null;
const enquadrar = () => { if (caixaMontada) visualizador.enquadrarCaixa(caixaMontada.min, caixaMontada.max, { animar: true }); };

/** O boneco montado, com a cabeça escolhida no lugar da dele. Devolve se mostrou. */
export function mostrarNoBoneco() {
  const s = estado.cabecas, p = pescoco(), m = estado.malha;
  if (!m || !s.escolhida || !s.dados || !p) return false;
  const d = dadosDaMontada(m, p.cabeca), { R, t } = paraOPescoco(p, s.giro), v = s.dados.previa, pos = new Float32Array(v.length);
  const min = d.caixa ? [...d.caixa.min] : [Infinity, Infinity, Infinity], max = d.caixa ? [...d.caixa.max] : [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const q = (R[e][0] * v[i] + R[e][1] * v[i + 1] + R[e][2] * v[i + 2]) * s.fator + t[e];
      pos[i + e] = q;
      if (q < min[e]) min[e] = q;
      if (q > max[e]) max[e] = q;
    }
  }
  caixaMontada = { min, max };
  visualizador.mostrarMontagem({ solidos: [...d.solidos, { pos, cor: corDaParte(p.numeroDaCabeca) }] });
  return true;
}

/** Muda o tamanho, o giro ou "manter". redesenhar: false enquanto arrasta a régua. */
export function mudarCabeca(novo, { redesenhar = true } = {}) {
  const s = estado.cabecas;
  if (!escolhida()) return;
  Object.assign(s, novo);
  s.fator = Math.min(TAMANHO_CABECA[1], Math.max(TAMANHO_CABECA[0], s.fator));
  s.giro = ((s.giro + 180) % 360 + 360) % 360 - 180;
  if (!('manter' in novo)) atualizarMontagem();
  if (redesenhar) renderizarPainelCorte();
  else if ($('cabeca-medida')) $('cabeca-medida').textContent = textoDoTamanho(escolhida(), s.fator);
}

/** "Pôr no boneco": a cabeça antiga sai e a guardada entra, com o encaixe refeito. */
export async function porNoBoneco() {
  const s = estado.cabecas, c = escolhida(), p = pescoco();
  if (!cabecasValidas() || !c || !p || estado.ocupado || s.aplicando) return null;
  if (modoGaveta()) paineis.fechar();
  s.aplicando = true;
  let r;
  try {
    r = await projetos.usandoArquivos(async () => {
      const nomeArquivo = `${c.nome.replace(/[\\/:*?"<>|]/g, '_')}.3mf`, arquivo = new File([s.dados.arquivo], nomeArquivo), chave = await projetos.guardarArquivo(arquivo);
      const feito = await executarPesada('trocar-cabeca', {
        chave, arquivo: nomeArquivo, nome: c.nome, peca: p.peca, grupo: p.grupo, cabeca: p.numeroDaCabeca,
        fator: s.fator, giro: s.giro, folga: perfilDosObjetos([p.cabeca]).perfil.folga, manter: s.manter, padrao: c.padrao,
      }, `Pondo "${c.nome}"…`, { [chave]: arquivo });
      if (feito && !feito.erro) await salvarAgora();
      return feito;
    });
  } catch (e) {
    avisar(`Não deu para guardar a cabeça no projeto: ${e.message}`, 'erro', 8000);
    return null;
  } finally {
    s.aplicando = false;
  }
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    atualizarMontagem();
    renderizarPainelCorte();
    return r;
  }
  procurar();
  atualizarMontagem();
  visualizador.enquadrar(undefined, { animar: true });
  renderizarPainelCorte();
  avisar(`"${c.nome}" no lugar, em ${segundos(r.segundos)} s, com o encaixe da bola na medida certa. Confira em Ver montada. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of r.info.avisos || []) avisar(a, 'info', 6000);
  return r;
}

export async function apagarCabeca(id) {
  const s = estado.cabecas, c = s.lista.find((x) => x.id === id);
  if (!c) return;
  if (s.escolhida === id) largar();
  const voltar = await tirarCabeca(id), atualizar = async () => { s.lista = await listarCabecas(); renderizarPainelCorte(); };
  await atualizar();
  avisar(`"${c.nome}" apagada.`, 'info', 10000, { rotulo: 'Desfazer', fazer: async () => { await voltar(); await atualizar(); } });
}

async function mudarNome(id) {
  const s = estado.cabecas, c = s.lista.find((x) => x.id === id), nome = c && await perguntarNome(c.nome, { titulo: 'Nome da cabeça', rotulo: 'Nome', botao: 'Guardar' });
  if (!nome) return;
  await renomearCabeca(id, nome);
  s.lista = await listarCabecas();
  renderizarPainelCorte();
}

/** Leva para o "Boneco" já com a Bola na cabeça. */
async function dividirComBola() {
  fecharCabecas({ redesenhar: false });
  usarFerramenta('boneco');
  if (!estado.boneco.ativo) await abrirBoneco();
  const c = estado.boneco.ativo && estado.boneco.cortes.find((x) => x.tipo === 'cabeca');
  if (!c) { if (estado.boneco.ativo && !estado.boneco.emPecas) avisar('Não achei a cabeça deste boneco sozinho. Marque à mão e escolha a Bola no Encaixe.', 'aviso', 8000); return; }
  mudarEncaixe(c.id, 'bola');
  if (estado.boneco.ver !== c.id) verParte(c.id);
  avisar('A cabeça já está com a Bola. Confira as partes e toque em Dividir; depois volte em Encaixar › Cabeças.', 'info', 9000);
}

export function ligarCabecas() {
  const clicar = (e) => {
    const b = e.target.closest('button');
    if (b && b.dataset.cabecasAbrir !== undefined) { abrirCabecas(); return; }
    if (!b || b.disabled || !estado.cabecas.ativo) return;
    const d = b.dataset, s = estado.cabecas;
    if (d.cabecaEscolher) escolherCabeca(d.cabecaEscolher);
    else if (d.cabecaGuardar !== undefined) guardarCabeca();
    else if (d.cabecaPor !== undefined) porNoBoneco();
    else if (d.cabecaLargar !== undefined) largar();
    else if (d.cabecaGirar) mudarCabeca({ giro: s.giro + Number(d.cabecaGirar) });
    else if (d.cabecaPasso) mudarCabeca({ fator: s.fator + Number(d.cabecaPasso) / 100 });
    else if (d.cabecaNome) mudarNome(d.cabecaNome);
    else if (d.cabecaApagar) apagarCabeca(d.cabecaApagar);
    else if (d.cabecaDividir !== undefined) dividirComBola();
    else if (d.cabecaOpcoes !== undefined) paineis.abrir();
    else if (d.cabecaSair !== undefined) fecharCabecas();
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);
  $('conteudo-corte').addEventListener('input', (e) => {
    if (e.target.dataset.cabecaTamanho !== undefined) mudarCabeca({ fator: Number(e.target.value) / 100 }, { redesenhar: false });
  });
  $('conteudo-corte').addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.cabecaManter !== undefined) mudarCabeca({ manter: t.checked });
    else if (d.cabecaPeca !== undefined) estado.cabecas.peca = Number(t.value);
    else if (d.cabecaBoneco !== undefined) { largar(); estado.cabecas.qual = Number(t.value); renderizarPainelCorte(); }
  });
}
