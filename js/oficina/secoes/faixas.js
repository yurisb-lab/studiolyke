// Seção: dividir por cor em faixas (bloco 2.8). A análise (no worker) acha as bordas
// retas entre cores da peça; o painel mostra cada uma com os planos desenhados na peça;
// "Endireitar a pintura" (2.8a) pinta cada cor até a linha reta; "Fatiar nas faixas"
// (2.8b) corta a peça nessas linhas, cada faixa na cor dela e com encaixe; "Faixas maciças"
// (2.11) deixa a peça inteira, com cada faixa de uma cor só por dentro e por fora.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import * as corte from '../nucleo/corte.js';
import { planoDaBorda, bordasParaReceita } from '../nucleo/faixas.js';
import { bordasMacicas, marcarMacicas } from '../nucleo/macicas.js';
import { superficies, linhasNaMalha } from '../nucleo/marcas.js';
import { htmlFaixas, bordasParaCortar, planoDasMacicas } from '../ui/painel-faixas.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, sairDoCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { fecharAutomatico, paramsDoConector } from './automatico.js';
import { fecharEncontros } from './encontros.js';
import { fecharBoneco } from './boneco.js';
import { fecharDetalhes } from './detalhes.js';
import { fecharMarchetaria } from './marchetaria.js';
import { mostrarFerramenta } from './abas.js';
import { faixasNaTela } from './dividir.js';

/** O último passo de modelo do histórico (as seleções não contam). */
export function ultimoPassoDoModelo() {
  const h = estado.historico;
  if (!h) return null;
  for (let i = h.posicao - 1; i >= 0; i--) if (h.passos[i].tipo !== 'selecao') return h.passos[i];
  return null;
}

/** A análise na tela ainda vale? (o modelo não mudou desde ela) */
export function faixasValidas() {
  const f = estado.faixas;
  if (!f.ativo) return false;
  if (f.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== f.nTri || ultimoPassoDoModelo() !== f.ultimo) {
    fecharFaixas({ redesenhar: false });
    return false;
  }
  return true;
}

export function renderizarFaixas(el) {
  const m = estado.malha;
  el.innerHTML = htmlFaixas({
    faixas: estado.faixas,
    corDe: (k) => corDoFilamento(m, k),
    nomeDe: (k) => `Filamento ${rotuloFilamento(m, k)}`,
    fatiar: FATIAR_PRONTO,
  });
}

/** O fatiar (2.8b). */
const FATIAR_PRONTO = true;
/** Borda que ondula mais que isso (mm) é endireitada antes de fatiar. */
const RETA_JA = 0.3;

/** A peça para analisar: a pedida, a tocada por último, a do corte ou a maior pintada. */
function pecaParaAnalisar(pedida) {
  const m = estado.malha;
  if (pedida != null && m.objetos[pedida]) return pedida;
  const c = estado.corte;
  if (c.objeto != null && m.objetos[c.objeto]) return c.objeto;
  if (estado.pecas.escolhidas.length === 1) return estado.pecas.escolhidas[0];
  let melhor = 0;
  m.objetos.forEach((o, i) => { if (o.numTriangulos > m.objetos[melhor].numTriangulos) melhor = i; });
  return melhor;
}

/**
 * "Dividir por cor (faixas)": analisa a peça (no worker) e mostra as bordas retas.
 * Devolve a análise ou null.
 */
export async function abrirFaixas(objeto = null, { manter = false } = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!m.pinturaCor) {
    avisar(m.corSuave
      ? 'Modelo colorido (cor suave): pinte as cores antes ("Pintar seleção"), para o app saber quais são as faixas.'
      : 'Essa peça não tem pintura: as faixas vêm da pintura do Bambu (cores pintadas na peça).', 'aviso', 7000);
    return null;
  }
  const io = pecaParaAnalisar(objeto);
  const f = estado.faixas;
  const antes = manter && f.analise ? { marcadas: f.marcadas, alinhar: f.alinhar, conector: f.conector, numeros: f.numeros } : null;
  if (estado.corte.ativo) sairDoCorte();
  if (estado.auto.ativo) fecharAutomatico({ redesenhar: false });
  if (estado.encontros.ativo) fecharEncontros({ redesenhar: false });
  if (estado.detalhes.ativo) fecharDetalhes({ redesenhar: false });
  if (estado.marchetaria.ativo) fecharMarchetaria({ redesenhar: false });
  if (estado.boneco.ativo) fecharBoneco({ redesenhar: false });
  const t0 = performance.now();
  const r = await analisarNoWorker({ tipo: 'faixas', objeto: io }, `Procurando as faixas de "${m.objetos[io].nome}"…`, 'Não consegui achar as faixas');
  if (!r) return null;
  Object.assign(f, {
    ativo: true, analise: r, objeto: io, deslocar: {}, ver: null, macicas: false,
    nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo(),
    marcadas: new Set(r.bordas.filter((b) => b.sugerida).map((b) => b.id)),
    alinhar: antes ? antes.alinhar : true,
  });
  if (antes) Object.assign(f, { conector: antes.conector, numeros: antes.numeros });
  mostrarSecao();
  mostrarPreviaFaixas();
  renderizarPainelCorte();
  const s = segundos((performance.now() - t0) / 1000);
  if (!r.bordas.length) avisar(`Analisado em ${s} s: nenhuma borda reta entre cores em "${r.nome}".`, 'info', 7000);
  else if (!manter) avisar(`Analisado em ${s} s: ${r.bordas.length} borda${r.bordas.length === 1 ? '' : 's'} reta${r.bordas.length === 1 ? '' : 's'} entre cores (${f.marcadas.size} marcada${f.marcadas.size === 1 ? '' : 's'}). Confira os planos na peça.`, 'ok', 8000);
  return r;
}

/** Mostra as opções desta ferramenta (no tablet e no celular, abre o painel). */
function mostrarSecao() {
  mostrarFerramenta('faixas');
}

export function fecharFaixas({ redesenhar = true } = {}) {
  const f = estado.faixas;
  if (!f.ativo) return;
  Object.assign(f, { ativo: false, analise: null, marcadas: new Set(), deslocar: {}, ver: null, ultimo: null, macicas: false });
  if (!estado.corte.ativo) visualizador.limparCorte();
  if (redesenhar) renderizarPainelCorte();
}

/** Os planos das bordas marcadas, desenhados na peça (cada um do tamanho da volta dela). */
export function mostrarPreviaFaixas() {
  const f = estado.faixas, m = estado.malha;
  if (!f.ativo || !m) return;
  const planos = [];
  let segmentos = null;
  const cx = corte.caixaDeObjetos(m, [f.objeto]);
  if (f.macicas) {
    // as trocas de cor: as linhas que seguem a marca, ou planos deitados que atravessam a peça
    const { cortes } = planoDasMacicas(f);
    if (!cortes.length) { f.macicas = false; f.marcadas = f.antes || f.marcadas; } // desmarcou tudo: volta para a lista
    else if (cx && !f.retas) {
      const [x, y] = cx.centro, [a, b] = cx.tamanho, t = estado.tela || m;
      segmentos = linhasNaMalha(t.posicoes || m.posicoes, t.indices, faixasNaTela(f.objeto), superficies(cortes, [x - a / 2, y - b / 2, x + a / 2, y + b / 2]));
    } else if (cx) for (const c of cortes) { const o = [cx.centro[0], cx.centro[1], c.z]; planos.push({ origem: o, normal: [0, 0, 1], centro: o, lado: Math.max(10, Math.hypot(cx.tamanho[0], cx.tamanho[1]) * 0.85) }); }
  }
  if (!f.macicas) for (const b of f.analise.bordas) {
    if (!f.marcadas.has(b.id)) continue;
    const pl = planoDaBorda(b, f.alinhar);
    const dz = Number(f.deslocar[b.id]) || 0;
    const mover = (q) => q.map((x, e) => x + pl.normal[e] * dz);
    planos.push({ origem: mover(pl.origem), normal: pl.normal, centro: mover(pl.origem), lado: Math.max(10, pl.raio * 2.4) });
  }
  if ((!planos.length && !segmentos) || !cx) visualizador.limparCorte();
  else visualizador.mostrarCorte({ planos, segmentos, centro: cx.centro, tamanho: Math.hypot(...cx.tamanho), alca: false });
}

/** Marca ou desmarca uma borda. */
export function marcarFaixa(id, sim) {
  const f = estado.faixas;
  if (!f.ativo) return;
  if (sim) f.marcadas.add(id); else f.marcadas.delete(id);
  mostrarPreviaFaixas();
  renderizarPainelCorte();
}

/** Sobe ou desce uma borda (mm ao longo da normal dela). */
export function moverFaixa(id, mm) {
  const f = estado.faixas;
  if (!f.ativo) return;
  const novo = Math.round(((Number(f.deslocar[id]) || 0) + mm) * 100) / 100;
  if (Math.abs(novo) < 1e-9) delete f.deslocar[id]; else f.deslocar[id] = Math.max(-20, Math.min(20, novo));
  f.marcadas.add(id);
  mostrarPreviaFaixas();
  renderizarPainelCorte();
}

export function mudarOpcaoFaixas(novas) {
  const f = estado.faixas;
  if (!f.ativo) return;
  Object.assign(f, novas);
  mostrarPreviaFaixas();
  renderizarPainelCorte();
}

/** As bordas marcadas, no formato da receita. */
export function bordasMarcadas() {
  const f = estado.faixas;
  return bordasParaReceita(f.analise, { marcadas: f.marcadas, alinhar: f.alinhar, deslocar: f.deslocar });
}

/** "Endireitar a pintura": um passo do histórico; depois analisa de novo (as bordas retas). */
export async function endireitarFaixas() {
  const f = estado.faixas;
  if (!f.ativo || !estado.malha || estado.ocupado || f.aplicando) return null;
  const bordas = bordasMarcadas();
  if (!bordas.length) {
    avisar('Marque pelo menos uma borda para endireitar.', 'aviso');
    return null;
  }
  const io = f.objeto;
  const nome = estado.malha.objetos[io].nome;
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  f.aplicando = true;
  let res;
  try {
    res = await executarPesada('endireitar', { objeto: io, bordas, nome }, `Endireitando ${bordas.length === 1 ? 'a borda' : `${bordas.length} bordas`} da cor…`);
  } finally {
    f.aplicando = false;
  }
  if (!res) return null;
  if (res.erro) {
    avisar(`Não deu para endireitar: ${res.erro}`, 'erro', 0);
    mostrarPreviaFaixas();
    return res;
  }
  for (const av of res.info.avisos || []) avisar(av, 'aviso', 8000);
  if (res.info.triangulos) avisar(`Pintura endireitada em ${segundos(res.segundos)} s: ${bordas.length} borda${bordas.length === 1 ? '' : 's'} agora ${bordas.length === 1 ? 'segue' : 'seguem'} a linha reta. Ctrl+Z desfaz.`, 'ok', 8000);
  // a análise de novo, com as mesmas escolhas
  await abrirFaixas(io, { manter: true });
  return res;
}

/** Prévia das faixas maciças: as trocas de cor desenhadas na peça e a lista das faixas. */
export function verMacicas(sim) {
  const f = estado.faixas;
  if (!f.ativo || f.aplicando) return;
  if (!!sim === f.macicas || (sim && !planoDasMacicas(f).cortes.length)) return;
  // na prévia, marca também as bordas curvas que dão a volta; "Voltar" devolve as de antes
  if (sim) { f.antes = f.marcadas; f.marcadas = marcarMacicas(f.analise, f.marcadas); }
  else { f.marcadas = f.antes || f.marcadas; f.antes = null; }
  f.macicas = !!sim;
  mostrarPreviaFaixas();
  renderizarPainelCorte();
  $('corpo-painel').scrollTop = 0;
}

/** "Fazer as faixas maciças": um passo do histórico; a peça continua uma só. */
export async function fazerMacicas() {
  const f = estado.faixas;
  if (!f.ativo || !estado.malha || estado.ocupado || f.aplicando) return null;
  const plano = planoDasMacicas(f);
  if (!plano.cortes.length) {
    avisar('Marque pelo menos uma borda que dê a volta deitada.', 'aviso');
    return null;
  }
  const io = f.objeto, nome = estado.malha.objetos[io].nome;
  const bordas = bordasMacicas(f.analise, { marcadas: f.marcadas, deslocar: f.deslocar, seguir: !f.retas });
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  f.aplicando = true;
  let res;
  try {
    res = await executarPesada('faixas-macicas', { objeto: io, bordas, nome }, `Fazendo ${plano.faixas.length} faixas maciças em "${nome}"…`);
  } finally {
    f.aplicando = false;
  }
  if (!res) return null;
  if (res.erro) {
    avisar(`Não consegui fazer as faixas maciças: ${res.erro}`, 'erro', 0);
    mostrarPreviaFaixas();
    renderizarPainelCorte();
    return res;
  }
  fecharFaixas({ redesenhar: false });
  const i = res.info;
  const mm = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  avisar(`Pronto em ${segundos(res.segundos)} s: ${i.faixas.length} faixas maciças, ${i.trocas} troca${i.trocas === 1 ? '' : 's'} de cor entre elas. ${i.misturadas
    ? `Em ${mm(i.misturadas)} dos ${mm(i.altura)} mm de altura ainda há mais de uma cor na camada (${f.retas ? 'desenhos pintados' : 'marcas que sobem e descem, e desenhos pintados'}).`
    : 'Cada camada tem uma cor só: se ela for sozinha na placa, dá para desligar a torre de purga no Bambu Studio.'} Ctrl+Z desfaz.`, 'ok', 12000);
  for (const a of i.avisos || []) avisar(a, 'aviso', 10000);
  renderizarPainelCorte();
  return res;
}

/** Peças pintadas para o menu (segurar ou botão direito sobre uma delas). */
export function temFaixasParaAbrir() {
  return !!(estado.malha && estado.malha.pinturaCor);
}

export { bordasParaCortar };

// --- ligar ------------------------------------------------------------------------

export function ligarFaixas() {
  const el = $('conteudo-corte');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-faixas-abrir], [data-faixas-endireitar], [data-faixas-fatiar], [data-faixas-sair], [data-faixa-mover], [data-faixas-macicas], [data-faixas-macicas-fazer], [data-faixas-macicas-voltar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.faixasAbrir !== undefined) abrirFaixas(d.faixasAbrir === '' ? null : Number(d.faixasAbrir));
    else if (d.faixasEndireitar !== undefined) endireitarFaixas();
    else if (d.faixasFatiar !== undefined && FATIAR_PRONTO) fatiarNasFaixas();
    else if (d.faixasMacicas !== undefined) verMacicas(true);
    else if (d.faixasMacicasVoltar !== undefined) verMacicas(false);
    else if (d.faixasMacicasFazer !== undefined) fazerMacicas();
    else if (d.faixasSair !== undefined) fecharFaixas();
    else if (d.faixaMover !== undefined) moverFaixa(Number(d.faixaMover), Number(d.passo));
  });
  // atalhos fora do painel (o automático mostra o botão quando acha listras)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-faixas-abrir]');
    if (b && !el.contains(b) && !b.disabled) abrirFaixas(b.dataset.faixasAbrir === '' ? null : Number(b.dataset.faixasAbrir));
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (!estado.faixas.ativo) return;
    if (t.dataset.faixaMarcar !== undefined) marcarFaixa(Number(t.dataset.faixaMarcar), t.checked);
    else if (t.id === 'faixas-retas') mudarOpcaoFaixas({ retas: !!t.value });
    else if (t.id === 'faixas-alinhar') mudarOpcaoFaixas({ alinhar: t.checked });
    else if (t.id === 'faixas-conector') mudarOpcaoFaixas({ conector: t.value });
    else if (t.id === 'faixas-numeros') mudarOpcaoFaixas({ numeros: t.checked });
  });
}

/**
 * "Fatiar nas faixas" (2.8b): endireita as bordas marcadas que ainda ondulam (um passo)
 * e corta a peça nelas (outro passo), cada fatia no filamento da cor dela, com encaixe,
 * numerada e deitada nas placas.
 */
export async function fatiarNasFaixas() {
  const f = estado.faixas;
  if (!f.ativo || !estado.malha || estado.ocupado || f.aplicando) return null;
  const cortaveis = new Set(bordasParaCortar(f).map((b) => b.id));
  if (!cortaveis.size) {
    avisar('Nenhuma borda marcada dá para cortar: marque uma borda que dá a volta na peça.', 'aviso');
    return null;
  }
  const io = f.objeto;
  const nome = estado.malha.objetos[io].nome;
  // os cortes: cada um só no contorno da borda (o plano não pega outro lugar da peça), com
  // as duas cores e a faixa da ondulação (o corte limpa a cor em volta dele)
  const planos = bordasParaReceita(f.analise, { marcadas: cortaveis, alinhar: f.alinhar, deslocar: f.deslocar }).map((b) => ({
    origem: b.origem, normal: b.normal, ponto: b.ponto, cores: b.cores, faixa: b.faixa,
    limite: { ponto: b.limite || b.ponto, lado: 1 },
  }));
  // as bordas marcadas que não viram corte (listra estreita, plano que pega outro lugar)
  // e ainda ondulam: a pintura delas é endireitada antes (um passo à parte)
  const soPintar = new Set([...f.marcadas].filter((id) => !cortaveis.has(id)));
  const pintar = soPintar.size ? bordasParaReceita(f.analise, { marcadas: soPintar, alinhar: f.alinhar, deslocar: f.deslocar }) : [];
  const ondulam = f.analise.bordas.some((b) => soPintar.has(b.id) && (planoDaBorda(b, f.alinhar).ondula > RETA_JA || Number(f.deslocar[b.id])));
  const conector = f.conector, numeros = f.numeros;
  if (modoGaveta()) paineis.fechar();
  visualizador.limparCorte();
  f.aplicando = true;
  let res;
  try {
    // 1. a pintura reta nas bordas que ficam só pintadas
    if (ondulam) {
      const r1 = await executarPesada('endireitar', { objeto: io, bordas: pintar, nome }, `Endireitando ${pintar.length === 1 ? 'a borda' : `${pintar.length} bordas`} da cor…`);
      if (!r1) return null;
      if (r1.erro) {
        avisar(`Não deu para endireitar: ${r1.erro}`, 'erro', 0);
        return r1;
      }
    }
    // 2. o corte, cada fatia na cor dela
    const n = planos.length;
    res = await executarPesada('cortar', {
      planos, objetos: [io], posicao: 'deitada',
      biscoito: null, pino: null,
      ...paramsDoConector(conector, [io]),
      caber: { deitadas: false, numeros, jeitos: [] },
      faixas: true,
      nome: `${nome} em ${n + 1} faixas de cor`,
    }, `Fatiando "${nome}" em ${n + 1} faixas…`);
  } finally {
    f.aplicando = false;
  }
  if (!res) return null;
  fecharFaixas({ redesenhar: false });
  if (res.erro) {
    avisar(`Não consegui fatiar: ${res.erro}`, 'erro', 0);
    renderizarPainelCorte();
    return res;
  }
  const info = res.info;
  const soltos = [];
  if (info.biscoitos) soltos.push(`${info.biscoitos} biscoito${info.biscoitos === 1 ? '' : 's'}`);
  if (info.pinos) soltos.push(`${info.pinos} pino${info.pinos === 1 ? '' : 's'}`);
  if (info.imas) soltos.push(`${info.imas} par${info.imas === 1 ? '' : 'es'} de furos de ímã`);
  const cores = new Set((info.cores || []).map((c) => c.filamento)).size;
  avisar(`Fatiado em ${segundos(res.segundos)} s: ${info.pecas.length} partes numeradas${cores ? `, ${cores} cor${cores === 1 ? '' : 'es'} (cada parte no filamento dela)` : ''}${soltos.length ? `, com ${soltos.join(' e ')}` : ''}. Ctrl+Z desfaz.`, 'ok', 10000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 10000);
  renderizarPainelCorte();
  return res;
}
