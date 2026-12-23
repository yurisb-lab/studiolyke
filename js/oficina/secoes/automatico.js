// Seção: dividir automático (etapa 2.6). Analisa as cores e o tamanho (no worker), mostra
// a prévia com a ação de cada cor e "Aplicar tudo" faz os passos um por um, cada um como
// um passo normal do histórico (dá para desfazer ou mudar um só depois):
//   1. as casquinhas pintadas viram camada incrustada (um passo com todas);
//   2. as partes maciças que a receita manda recortar (um passo por parte);
//   3. as que ela manda separar com conector (um corte reto "só nesta parte" cada);
//   3b. se for um boneco inteiro, dividir o corpo (7.1b);
//   4. o que não cabe na A1 é dividido de novo, agora com as cores já separadas,
//      fugindo dos detalhes e da frente (2.6b), ou só girado se couber inteiro;
//   5. arrumar as placas.
// As receitas guardam a cor e um ponto de cada região (não a seleção pronta), então
// os passos continuam valendo depois de mudar um passo antes deles.
// Os passos 2 e 3 deixam as partes no lugar (montadas): assim o ponto de cada região
// continua certo para os passos seguintes; o "arrumar" no fim leva cada uma para a mesa.

import { fecharEncontros } from './encontros.js';
import { IMPRESSORA } from '../../config.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { rotuloFilamento, corDoFilamento, numFilamentos } from '../../base/projeto.js';
import * as sel from '../nucleo/selecao.js';
import * as corte from '../nucleo/corte.js';
import { ladoUtil } from '../nucleo/divisao.js';
import { htmlAutomatico, contarPassos } from '../ui/painel-automatico.js';
import {
  normalizarReceita, acaoDaRegiao, lerReceitas, gravarReceitas, todasAsReceitas, guardarReceita,
  apagarReceita, RECEITAS_PRONTAS, NOMES_ACAO,
} from '../nucleo/receitas-divisao.js';
import { BISCOITO_PADRAO } from '../padroes.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, sairDoCorte, numero } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { girarParaCaber } from './dividir.js';
import { perfilDosObjetos } from './folga.js';
import { aplicarPlacas } from './exportar.js';
import { contextoSelecao, definirSelecao, enquadrarAgora } from './selecao.js';
import { fecharFaixas } from './faixas.js';
import { fecharBoneco, acharCorpo } from './boneco.js';
import { fecharDetalhes } from './detalhes.js';
import { fecharMarchetaria } from './marchetaria.js';
import { mostrarFerramenta } from './abas.js';

const MAX_VOLTAS_TAMANHO = 12;

// --- estado ----------------------------------------------------------------------

/** O último passo de modelo do histórico (as seleções não contam). */
function ultimoPassoDoModelo() {
  const h = estado.historico;
  if (!h) return null;
  for (let i = h.posicao - 1; i >= 0; i--) if (h.passos[i].tipo !== 'selecao') return h.passos[i];
  return null;
}

/** A análise na tela ainda vale? (o modelo não mudou desde ela) */
export function automaticoValido() {
  const a = estado.auto;
  if (!a.ativo) return false;
  if (a.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== a.nTri || ultimoPassoDoModelo() !== a.ultimo) {
    fecharAutomatico({ redesenhar: false });
    return false;
  }
  return true;
}

/** Dados para o painel (ui/painel-automatico.js). */
export function dadosDoAutomatico() {
  const m = estado.malha;
  const n = Math.max(numFilamentos(m), ...estado.auto.analise.regioes.map((g) => g.cor));
  const filamentos = [];
  for (let k = 1; k <= n; k++) filamentos.push({ n: k, cor: corDoFilamento(m, k), rotulo: rotuloFilamento(m, k) });
  return { auto: estado.auto, filamentos, corDe: (k) => corDoFilamento(m, k) };
}

export function renderizarAutomatico(el) {
  // "Ajustes da receita" fica como está na tela (o aviso "toggle" pode chegar depois)
  const aberto = el.querySelector('.auto-ajustes');
  if (aberto) estado.auto.ajustesAbertos = aberto.open;
  el.innerHTML = htmlAutomatico(dadosDoAutomatico());
}

/** Ações de novo pela receita (as que a pessoa mudou à mão ficam). */
function recalcularAcoes() {
  const a = estado.auto;
  a.acoes = a.analise.regioes.map((g, i) => (a.manuais.has(i) ? a.acoes[i] : acaoDaRegiao(g, a.receita)));
}

function receitaPeloNome(nome) {
  const todas = todasAsReceitas(estado.auto.receitas);
  return todas.find((r) => r.nome === nome) || todas[0] || RECEITAS_PRONTAS[0];
}

// --- abrir, fechar, prévia ----------------------------------------------------------

/**
 * "Dividir automático": analisa (no worker) as cores e o tamanho e mostra a prévia.
 * Devolve a análise ou null.
 */
export async function abrirAutomatico() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const a = estado.auto;
  if (!a.receitas) {
    try { a.receitas = await lerReceitas(); } catch { a.receitas = { lista: [], escolhida: RECEITAS_PRONTAS[0].nome }; }
  }
  // a receita do projeto (se ele já foi dividido assim) ou a última escolhida
  const doProjeto = estado.projeto && estado.projeto.receitaDivisao;
  const receita = doProjeto ? normalizarReceita(doProjeto) : receitaPeloNome(a.receitas.escolhida);
  if (estado.corte.ativo) sairDoCorte();
  if (estado.faixas.ativo) fecharFaixas({ redesenhar: false });
  if (estado.boneco.ativo) fecharBoneco({ redesenhar: false });
  if (estado.encontros.ativo) fecharEncontros({ redesenhar: false });
  if (estado.detalhes.ativo) fecharDetalhes({ redesenhar: false });
  if (estado.marchetaria.ativo) fecharMarchetaria({ redesenhar: false });
  const t0 = performance.now();
  const r = await analisarNoWorker({
    tipo: 'automatico',
    tamanho: { prioridade: receita.prioridade, deitadas: receita.deitadas, esconder: receita.esconder },
  }, 'Analisando cores e tamanho…');
  if (!r) return null;
  const corpo = receita.corpo ? await acharCorpo() : undefined; // undefined: ainda não procurou
  Object.assign(a, {
    ativo: true, analise: r, corpo, receita, manuais: new Set(), ver: null, modificada: false,
    nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo(), cancelar: false,
  });
  recalcularAcoes();
  mostrarSecao();
  mostrarPreviaAuto();
  renderizarPainelCorte();
  const s = segundos((performance.now() - t0) / 1000);
  const grandes = r.tamanho.filter((t) => !t.cabe).length;
  if (!r.regioes.length && !r.tamanho.length) avisar(`Analisado em ${s} s: ${corpo ? `um boneco para dividir em ${corpo.partes.length + 1} partes` : 'nada para separar e tudo cabe na A1'}.`, 'info', 7000);
  else avisar(`Analisado em ${s} s: ${r.regioes.length} cor${r.regioes.length === 1 ? '' : 'es'} para separar${grandes ? ` e ${grandes} peça${grandes === 1 ? '' : 's'} grande${grandes === 1 ? '' : 's'} demais` : ''}. Confira a lista e toque em "Aplicar tudo".`, 'ok', 8000);
  return r;
}

/** Mostra as opções desta ferramenta (no tablet e no celular, abre o painel). */
function mostrarSecao() {
  mostrarFerramenta('auto');
}

export function fecharAutomatico({ redesenhar = true } = {}) {
  const a = estado.auto;
  if (!a.ativo) return;
  const via = a.ver != null;
  Object.assign(a, { ativo: false, analise: null, corpo: null, acoes: [], ver: null, manuais: new Set(), modificada: false, ultimo: null });
  if (!estado.corte.ativo) visualizador.limparCorte();
  if (via && estado.malha) definirSelecao(null);
  if (redesenhar) renderizarPainelCorte();
}

/** Prévia na peça: os cortes de "separar" e os da divisão no tamanho. */
export function mostrarPreviaAuto() {
  const a = estado.auto, m = estado.malha;
  if (!a.ativo || !m) return;
  const planos = [];
  a.analise.regioes.forEach((g, i) => {
    if (a.acoes[i] !== 'separar' || !g.separar) return;
    planos.push({ origem: g.separar.plano.origem, normal: g.separar.plano.normal, centro: g.separar.limite.ponto, lado: Math.max(10, Math.sqrt(g.area) * 1.6) });
  });
  if (a.receita.corpo && a.corpo) planos.push(...a.corpo.planos);
  if (a.receita.caber) {
    for (const t of a.analise.tamanho) {
      if (t.cabe) continue;
      for (const p of t.planos) {
        if (!p.caixa) continue;
        const tam = [0, 1, 2].map((e) => p.caixa.max[e] - p.caixa.min[e]);
        planos.push({ origem: p.origem, normal: p.normal, centro: [0, 1, 2].map((e) => (p.caixa.min[e] + p.caixa.max[e]) / 2), lado: Math.hypot(...tam) * 0.8 });
      }
    }
  }
  const cx = corte.caixaDeObjetos(m, null);
  if (!planos.length || !cx) visualizador.limparCorte();
  else visualizador.mostrarCorte({ planos, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
}

/** "Ver": marca a região na peça (como uma seleção, sem entrar no histórico). */
export function verRegiao(i) {
  const a = estado.auto, m = estado.malha;
  if (!a.ativo || !m) return;
  if (a.ver === i) {
    a.ver = null;
    definirSelecao(null);
  } else {
    const g = a.analise.regioes[i];
    const mascara = g && sel.mascaraDasRegioes(m, contextoSelecao(), [{ cor: g.cor, ponto: g.ponto }]);
    if (!mascara) {
      avisar('Não achei essa cor na peça.', 'aviso');
      return;
    }
    a.ver = i;
    definirSelecao(mascara);
    if (modoGaveta()) paineis.fechar();
    enquadrarAgora();
  }
  renderizarPainelCorte();
}

// --- receita ----------------------------------------------------------------------

/** Mudou um ajuste: a receita vira "mudada" (até ser salva com um nome). */
export function mudarReceita(novas) {
  const a = estado.auto;
  if (!a.ativo) return;
  a.receita = normalizarReceita({ ...a.receita, ...novas, pronta: false });
  a.modificada = true;
  if ('cores' in novas || 'macicas' in novas || 'porFilamento' in novas) recalcularAcoes();
  mostrarPreviaAuto();
  renderizarPainelCorte();
  procurarCorpo();
}

/** Ligou "Dividir o corpo" depois de abrir: procura as partes agora. */
async function procurarCorpo() {
  const a = estado.auto;
  if (!a.ativo || !a.receita.corpo || a.corpo !== undefined) return;
  a.corpo = null;
  const corpo = await acharCorpo();
  if (!a.ativo) return;
  a.corpo = corpo;
  mostrarPreviaAuto();
  renderizarPainelCorte();
}

export function escolherReceita(nome) {
  const a = estado.auto;
  if (!a.ativo) return;
  a.receita = receitaPeloNome(nome);
  a.modificada = false;
  a.manuais = new Set();
  recalcularAcoes();
  a.receitas = { ...a.receitas, escolhida: a.receita.nome };
  gravarReceitas(a.receitas).catch((e) => console.warn('Receita não gravada:', e));
  mostrarPreviaAuto();
  renderizarPainelCorte();
  procurarCorpo();
}

export async function salvarReceita(nome) {
  const a = estado.auto;
  const n = String(nome || '').trim();
  if (!a.ativo) return false;
  if (!n) {
    avisar('Dê um nome para a receita (ex.: "Boneco com ímã").', 'aviso');
    return false;
  }
  if (RECEITAS_PRONTAS.some((r) => r.nome.toLowerCase() === n.toLowerCase())) {
    avisar('Esse nome é de uma receita pronta do app: escolha outro.', 'aviso');
    return false;
  }
  try {
    a.receitas = await gravarReceitas(guardarReceita(a.receitas, { ...a.receita, nome: n }));
  } catch (e) {
    avisar(e.message, 'aviso', 6000);
    return false;
  }
  a.receita = receitaPeloNome(a.receitas.escolhida);
  a.modificada = false;
  renderizarPainelCorte();
  avisar(`Receita "${a.receita.nome}" salva. Ela aparece na lista das receitas.`, 'ok', 5000);
  return true;
}

export async function apagarReceitaAtual() {
  const a = estado.auto;
  if (!a.ativo || a.receita.pronta) return false;
  const nome = a.receita.nome;
  a.receitas = await gravarReceitas(apagarReceita(a.receitas, nome));
  escolherReceita(a.receitas.escolhida);
  avisar(`Receita "${nome}" apagada.`, 'ok', 4000);
  return true;
}

// --- aplicar ----------------------------------------------------------------------

/** Objeto com o triângulo mais perto do ponto (os índices mudam a cada passo). */
export function objetoPerto(m, q) {
  const p = m.posicoes, idx = m.indices;
  let melhor = -1, d2 = Infinity;
  for (let t = 0; t < idx.length / 3; t++) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 3; cx += p[v]; cy += p[v + 1]; cz += p[v + 2]; }
    const d = (cx / 3 - q[0]) ** 2 + (cy / 3 - q[1]) ** 2 + (cz / 3 - q[2]) ** 2;
    if (d < d2) { d2 = d; melhor = t; }
  }
  if (melhor < 0) return null;
  const os = m.objetos;
  for (let i = 0; i < os.length; i++) if (melhor >= os[i].primeiroTriangulo && melhor < os[i].primeiroTriangulo + os[i].numTriangulos) return i;
  return null;
}

/** Parâmetros do conector de um corte (os mesmos padrões do painel do corte). */
export function paramsDoConector(tipo, objetos) {
  if (tipo === 'nenhum') return {};
  const o = estado.corte.opcoes;
  const pf = estado.folgas ? perfilDosObjetos(objetos) : null;
  const folga = pf ? pf.perfil.folga : BISCOITO_PADRAO.folga;
  const r = pf ? { perfil: pf.perfil.id } : {};
  if (tipo === 'biscoito') r.biscoito = { comprimento: 'auto', espessura: BISCOITO_PADRAO.espessura, quantos: 'auto', folga };
  else if (tipo === 'pino') r.pino = { diametro: o.pinoDiametro, comprimento: o.pinoComprimento, quantos: 'auto', folga };
  else if (tipo === 'ima') r.ima = { diametro: o.imaDiametro, altura: o.imaAltura, quantos: 'auto', folga };
  return r;
}

const cabeNaA1 = (m, io) => {
  const cx = corte.caixaDeObjetos(m, [io]);
  const L = ladoUtil();
  return !cx || (cx.tamanho[0] <= L + 1e-6 && cx.tamanho[1] <= L + 1e-6 && cx.tamanho[2] <= IMPRESSORA.alturaMax + 1e-6);
};
const chaveDo = (o) => `${o.nome}#${o.numTriangulos}`;

export function mostrarCancelar(sim) {
  const b = $('progresso-cancelar');
  if (!b) return;
  b.hidden = !sim;
  b.disabled = false;
  b.textContent = 'Cancelar';
}

/** "Cancelar" no progresso: para no fim do passo que está rodando. */
export function cancelarAutomatico() {
  const a = estado.auto;
  if (!a.aplicando) return;
  a.cancelar = true;
  const b = $('progresso-cancelar');
  if (b) { b.disabled = true; b.textContent = 'Parando no fim deste passo…'; }
}

/**
 * "Aplicar tudo": os passos da prévia, um por um. Devolve o resumo
 * ({ feitos, falhas, cancelado }) ou null.
 */
export async function aplicarAutomatico() {
  const a = estado.auto;
  if (!a.ativo || !estado.malha || estado.ocupado || a.aplicando) return null;
  const r = a.receita;
  const regs = a.analise.regioes.map((g, i) => ({ g, acao: a.acoes[i] }));
  const incrustar = regs.filter((x) => x.acao === 'incrustar');
  const recortar = regs.filter((x) => x.acao === 'recortar');
  const separar = regs.filter((x) => x.acao === 'separar' && x.g.separar);
  const total = contarPassos(a), corpo = a.corpo;
  if (!total) return null;
  if (modoGaveta()) paineis.fechar();
  if (a.ver != null) { a.ver = null; definirSelecao(null); }
  visualizador.limparCorte();
  a.aplicando = true;
  a.cancelar = false;
  mostrarCancelar(true);
  // a receita usada vai junto no projeto
  if (estado.projeto) estado.projeto.receitaDivisao = { ...r };
  const t0 = performance.now();
  const feitos = [], falhas = [];
  let n = 0;
  const texto = (t) => `Passo ${++n} de ${Math.max(n, total)}: ${t}`;
  const rodar = async (tipo, params, t, oque) => {
    const res = await executarPesada(tipo, params, texto(t));
    if (!res) { falhas.push(`${oque}: o app estava ocupado`); return null; }
    if (res.erro) { falhas.push(`${oque}: ${res.erro}`); return null; }
    feitos.push(oque);
    for (const av of res.info.avisos || []) avisar(av, 'aviso', 9000);
    return res.info;
  };
  try {
    // 1. casquinhas: um passo com todas
    if (incrustar.length) {
      await rodar('incrustar', {
        regioes: incrustar.map((x) => ({ cor: x.g.cor, ponto: [...x.g.ponto] })),
        profundidade: r.profundidade, direcao: 'normais', borda: 0, suavizar: 0, juntar: [], completar: true,
        nome: `${incrustar.length === 1 ? incrustar[0].g.nome : `${incrustar.length} cores`} (automático)`,
      }, `Incrustando ${incrustar.length === 1 ? 'a casquinha' : `${incrustar.length} casquinhas`}…`, incrustar.length === 1 ? 'camada' : `${incrustar.length} camadas`);
    }
    // 2. recortar pela cor (só cola), no lugar
    for (const x of recortar) {
      if (a.cancelar) break;
      await rodar('recortar', {
        regioes: [{ cor: x.g.cor, ponto: [...x.g.ponto] }],
        completar: true, fecharBuracos: true, posicao: 'no-lugar', linha: 'alisar', faixa: 1.5,
        nome: `${x.g.nome} (automático)`,
      }, `Recortando ${x.g.nome}…`, `recorte de ${x.g.nome}`);
    }
    // 3. separar com conector: um corte reto só no contorno da parte, no lugar
    for (const x of separar) {
      if (a.cancelar) break;
      const s = x.g.separar;
      const io = objetoPerto(estado.malha, s.limite.ponto);
      if (io == null) { falhas.push(`${x.g.nome}: a peça sumiu`); continue; }
      await rodar('cortar', {
        planos: [{ origem: [...s.plano.origem], normal: [...s.plano.normal] }],
        objetos: [io],
        posicao: 'no-lugar',
        biscoito: null, pino: null,
        ...paramsDoConector(r.conectorMacicas, [io]),
        limite: { ponto: [...s.limite.ponto], lado: 1 },
        nome: `${x.g.nome} separada (automático)`,
      }, `Separando ${x.g.nome}…`, `${x.g.nome} separada`);
    }
    // 3b. o corpo do boneco: os cortes da prévia (nada saiu do lugar), na peça que ficou com o tronco
    if (r.corpo && corpo && !a.cancelar) {
      const m = estado.malha, volume = (io) => corte.caixaDeObjetos(m, [io]).tamanho.reduce((x, y) => x * y, 1);
      const quais = [...new Set(corpo.params.planos.map((p) => objetoPerto(m, p.ponto)))].filter((io) => io != null).sort((x, y) => volume(y) - volume(x));
      if (quais.length) await rodar('cortar', { ...corpo.params, objetos: [quais[0]], nome: `${corpo.params.nome}, automático` }, `Dividindo "${corpo.nome}" em ${corpo.partes.length + 1} partes…`, `corpo em ${corpo.partes.length + 1} partes`);
    }
    // 4. caber na A1: planeja de novo, agora com as cores separadas
    if (r.caber && !a.cancelar) await caberTudo(r, texto, feitos, falhas);
    // 5. arrumar as placas
    if (r.arrumar && feitos.length && !a.cancelar) {
      n++;
      if (aplicarPlacas({ acao: 'arrumar', placa: null })) feitos.push('placas arrumadas');
    }
  } finally {
    a.aplicando = false;
    mostrarCancelar(false);
    fecharAutomatico();
  }
  const s = segundos((performance.now() - t0) / 1000);
  if (a.cancelar) avisar(`Parei a pedido: ${feitos.length} passo${feitos.length === 1 ? '' : 's'} feito${feitos.length === 1 ? '' : 's'} em ${s} s. Ctrl+Z desfaz um por um.`, 'aviso', 10000);
  else if (feitos.length) avisar(`Dividido automático em ${s} s: ${feitos.join(', ')}. Cada passo está no histórico (Ctrl+Z desfaz um por um).`, 'ok', 12000);
  for (const f of falhas) avisar(`Não deu: ${f}`, 'erro', 0);
  const resumo = { feitos, falhas, cancelado: a.cancelar };
  a.cancelar = false;
  return resumo;
}

/** O que não cabe na A1: divide (ou gira), uma peça por vez, até tudo caber. */
async function caberTudo(r, texto, feitos, falhas) {
  const a = estado.auto;
  const tentados = new Set();
  for (let volta = 0; volta < MAX_VOLTAS_TAMANHO && !a.cancelar; volta++) {
    const m = estado.malha;
    if (!m) return;
    const io = m.objetos.findIndex((o, i) => !tentados.has(chaveDo(o)) && !cabeNaA1(m, i));
    if (io < 0) return;
    const nome = m.objetos[io].nome;
    tentados.add(chaveDo(m.objetos[io]));
    const d = await analisarNoWorker({ tipo: 'dividir', objeto: io, prioridade: r.prioridade, deitadas: r.deitadas, esconder: r.esconder }, texto(`Planejando a divisão de "${nome}"…`));
    if (!d) { falhas.push(`dividir "${nome}"`); continue; }
    if (d.cabe) {
      if (girarParaCaber({ objeto: io, cabe: true, jaCabe: false, jeito: d.jeito })) feitos.push(`"${nome}" girada para caber`);
      else falhas.push(`girar "${nome}"`);
      continue;
    }
    const antes = new Set(estado.malha.objetos.map(chaveDo));
    const res = await executarPesada('cortar', {
      planos: d.planos.map((p) => ({ origem: [...p.origem], normal: [...p.normal], ponto: [...p.ponto] })),
      objetos: [io],
      posicao: 'deitada',
      biscoito: null, pino: null,
      ...paramsDoConector(r.conectorTamanho, [io]),
      caber: { deitadas: r.deitadas, numeros: r.numeros, jeitos: d.partes.filter((p) => p.ponto && p.baixo).map((p) => ({ ponto: [...p.ponto], baixo: [...p.baixo] })) },
      nome: `${nome} em ${d.partes.length} partes para caber na A1 (automático)`,
    }, texto(`Dividindo "${nome}" em ${d.partes.length} partes…`));
    if (!res || res.erro) { falhas.push(`dividir "${nome}"${res && res.erro ? `: ${res.erro}` : ''}`); continue; }
    feitos.push(`"${nome}" em ${d.partes.length} partes`);
    for (const av of [...(d.avisos || []), ...(res.info.avisos || [])]) avisar(av, 'aviso', 9000);
    // as partes novas não são divididas de novo (o aviso já diz se alguma não cabe)
    for (const o of estado.malha.objetos) if (!antes.has(chaveDo(o))) tentados.add(chaveDo(o));
  }
}

// --- ligar ------------------------------------------------------------------------

export function ligarAutomatico() {
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-auto-abrir], [data-auto-ver], [data-auto-aplicar], [data-auto-sair], [data-auto-prioridade], [data-auto-apagar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.autoAbrir !== undefined) abrirAutomatico();
    else if (d.autoVer !== undefined) verRegiao(Number(d.autoVer));
    else if (d.autoAplicar !== undefined) aplicarAutomatico();
    else if (d.autoSair !== undefined) fecharAutomatico();
    else if (d.autoPrioridade) mudarReceita({ prioridade: d.autoPrioridade });
    else if (d.autoApagar !== undefined) apagarReceitaAtual();
  });
  // atalhos fora do painel (o botão do Corte também está na barra)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-auto-abrir]');
    if (b && !el.contains(b) && !b.disabled) abrirAutomatico();
  });
  el.addEventListener('change', (e) => {
    const t = e.target, id = t.id;
    if (!estado.auto.ativo) return;
    if (t.dataset.autoAcao !== undefined) {
      const i = Number(t.dataset.autoAcao);
      estado.auto.acoes[i] = t.value;
      estado.auto.manuais.add(i);
      mostrarPreviaAuto();
      renderizarPainelCorte();
    } else if (t.dataset.autoRegra !== undefined) {
      const pf = { ...estado.auto.receita.porFilamento };
      if (t.value) pf[t.dataset.autoRegra] = t.value; else delete pf[t.dataset.autoRegra];
      mudarReceita({ porFilamento: pf });
    } else if (id === 'auto-receita') escolherReceita(t.value);
    else if (id === 'auto-cores') mudarReceita({ cores: t.checked });
    else if (id === 'auto-profundidade') mudarReceita({ profundidade: numero(t.value) });
    else if (id === 'auto-macicas') mudarReceita({ macicas: t.value });
    else if (id === 'auto-conector-macicas') mudarReceita({ conectorMacicas: t.value });
    else if (id === 'auto-corpo') mudarReceita({ corpo: t.checked });
    else if (id === 'auto-caber') mudarReceita({ caber: t.checked });
    else if (id === 'auto-deitadas') mudarReceita({ deitadas: t.checked });
    else if (id === 'auto-esconder') mudarReceita({ esconder: t.checked });
    else if (id === 'auto-conector-tamanho') mudarReceita({ conectorTamanho: t.value });
    else if (id === 'auto-numeros') mudarReceita({ numeros: t.checked });
    else if (id === 'auto-arrumar') mudarReceita({ arrumar: t.checked });
  });
  el.addEventListener('submit', (e) => {
    if (e.target.id !== 'form-auto-receita') return;
    e.preventDefault();
    const campo = $('auto-nome-receita');
    campo.blur();
    salvarReceita(campo.value);
  });
  // "Ajustes da receita" continua aberto ao redesenhar
  el.addEventListener('toggle', (e) => {
    if (e.target.classList && e.target.classList.contains('auto-ajustes')) estado.auto.ajustesAbertos = e.target.open;
  }, true);
  const cancelar = $('progresso-cancelar');
  if (cancelar) cancelar.addEventListener('click', cancelarAutomatico);
}

export { NOMES_ACAO };
