// Seção: conferir e consertar a malha, mapa de espessura.

import { transferiveis } from '../../base/malha.js';
import { noEspacoDaPlaca } from '../../base/placas.js';
import { executar } from '../tarefas.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { CORES_MARCAS, MARCAS_DO_ITEM, resumoDaReceita, temProblemaImportante } from '../ui/painel-consertar.js';
import { ITENS_PADRAO } from '../padroes.js';
import { coresDoMapa } from '../nucleo/cores-espessura.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { mostrarProgresso, esconderProgresso } from './abrir.js';
import { aparencia, aparenciaDe, mostrarModelo, telaParaMostrar, atualizarBotoes } from './exportar.js';
import { mostrarDestaque } from './selecao.js';
import { segundos, executarPesada } from './recortar.js';
import { aplicarOperacaoDaPrevia, renderizarPainelConsertar } from './conserto-forte.js';
import { ligarMedida } from './organizar.js';
import { sairDoCorte } from './corte.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';

// --- consertar malha (etapa 1.11a) -------------------------------------------------

/** Operações depois das quais a malha é conferida de novo. */
export const OPS_DE_CONSERTO = new Set(['consertar', 'fundir', 'alisar']);

/** Até quantos triângulos a malha é conferida sozinha (ao abrir, depois do conserto). */
export function limiteConferir() {
  return estado.perfil.modoLeve ? 800_000 : 4_000_000;
}

/** Guarda o diagnóstico (do worker) e mostra o aviso e as marcas. */
export function definirDiagnostico(d) {
  const c = estado.conserto;
  Object.assign(c, { diag: d || null, valido: !!d, previa: null, ver: null, avisoFechado: false, fora: [] });
  mostrarMarcasDoConserto();
  renderizarPainelConsertar();
}

/** A peça mudou: a conferência não vale mais (as marcas saem). */
export function invalidarConserto() {
  const c = estado.conserto;
  if (c.previa) sairDaPrevia();
  if (c.diag) c.valido = false;
  c.ver = null;
  // o mapa de espessura era da peça de antes (quem mudou a peça redesenha a tela)
  c.mapa = null;
  visualizador.limparMarcas();
}

/** O mapa de espessura está na tela? */
export function mapaLigado() {
  const mp = estado.conserto.mapa;
  return !!(mp && mp.ligado && estado.malha && mp.valores.length === estado.malha.posicoes.length / 3);
}

/** Cores do mapa para os pontos da tela (guardadas enquanto a tela é a mesma). */
export function coresDoMapaNaTela() {
  const mp = estado.conserto.mapa;
  const m = estado.malha, t = estado.tela;
  const pos = t && t.posicoes ? t.posicoes : m.posicoes;
  if (mp.cores && mp.paraTela === t && mp.cores.length === pos.length) return mp.cores;
  const origem = t && t.posicoes ? t.origem : null;
  if (!origem && pos.length !== m.posicoes.length) return null;
  mp.cores = coresDoMapa(mp.valores, pos.length / 3, origem);
  mp.paraTela = t;
  return mp.cores;
}

/** Liga (calcula no worker, na malha completa) ou desliga o mapa de espessura. */
export async function alternarMapaDeEspessura(ligar = !mapaLigado()) {
  const c = estado.conserto;
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!ligar) {
    if (c.mapa) c.mapa.ligado = false;
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
    mostrarDestaque();
    renderizarPainelConsertar();
    return null;
  }
  if (c.previa) sairDaPrevia();
  if (!c.mapa || c.mapa.valores.length !== m.posicoes.length / 3) {
    estado.ocupado = true;
    atualizarBotoes();
    mostrarProgresso('Medindo a espessura…', 0);
    estado.malha = null;
    try {
      const r = await executar('espessura', { malha: m }, transferiveis(m), mostrarProgresso);
      estado.malha = r.malha;
      if (r.erro) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        avisar(`Não consegui medir a espessura: ${r.erro}`, 'erro', 8000);
        return null;
      }
      c.mapa = { ligado: false, valores: r.valores, resumo: r.resumo, cores: null, paraTela: null };
    } catch (erro) {
      console.error(erro);
      if (!estado.malha) {
        avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
        visualizador.limpar();
        estado.tela = null;
      }
      return null;
    } finally {
      estado.ocupado = false;
      esconderProgresso();
      atualizarPaineis();
      atualizarMedidor();
    }
  }
  c.mapa.ligado = true;
  if (!coresDoMapaNaTela()) {
    c.mapa.ligado = false;
    avisar('Não deu para mostrar o mapa nesta peça.', 'erro');
  }
  mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
  mostrarDestaque();
  renderizarPainelConsertar();
  return c.mapa.resumo;
}

/** Marcas na tela: os problemas (ou só os do item "ver"), ou o que o conserto mudou (prévia). */
export function mostrarMarcasDoConserto() {
  const c = estado.conserto;
  if (c.previa && c.vendo === 'depois') {
    const { novos, virados } = c.previa.mudou;
    visualizador.mostrarMarcas({
      triangulos: [{ pos: virados, cor: CORES_MARCAS.virados }, { pos: novos, cor: CORES_MARCAS.novos }],
    });
    return;
  }
  const d = c.diag;
  if (!d || !c.valido || (!c.marcas && !c.ver && !c.previa)) {
    visualizador.limparMarcas();
    return;
  }
  // sem "ver": todas as marcas dos itens marcados para consertar (os cruzamentos só no "ver")
  const tipos = new Set();
  if (c.ver) for (const t of MARCAS_DO_ITEM[c.ver] || []) tipos.add(t);
  else {
    for (const [item, lista] of Object.entries(MARCAS_DO_ITEM)) {
      if (item === 'cruzamentos' || item === 'soltas' || c.itens[item] === false) continue;
      for (const t of lista) tipos.add(t);
    }
  }
  const linhas = [], triangulos = [], pontos = [];
  for (const t of tipos) {
    const pos = d.marcas[t];
    if (!pos || !pos.length) continue;
    const x = { pos, cor: CORES_MARCAS[t] };
    if (t === 'furos' || t === 'furosGrandes' || t === 'leques') linhas.push(x);
    else if (t === 'cruzamentos') pontos.push(x);
    else triangulos.push(t === 'soltas' ? { ...x, porCima: true } : x);
  }
  visualizador.mostrarMarcas({ linhas, triangulos, pontos });
}

/** Caixa das marcas de um item (para enquadrar no "ver"). */
export function caixaDasMarcas(item) {
  const d = estado.conserto.diag;
  if (!d) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of MARCAS_DO_ITEM[item] || []) {
    const a = d.marcas[t];
    if (!a) continue;
    for (let i = 0; i + 2 < a.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        if (a[i + e] < min[e]) min[e] = a[i + e];
        if (a[i + e] > max[e]) max[e] = a[i + e];
      }
    }
  }
  if (!Number.isFinite(min[0])) return null;
  // um furo pequeno sozinho: enquadra com folga em volta
  const lado = Math.max(...max.map((x, e) => x - min[e]));
  // (a parte solta costuma ficar atrás de outra: mostra também um bom pedaço da peça em volta)
  const folga = item === 'soltas' && estado.caixa ? 0.3 * Math.max(...estado.caixa.tamanho) : Math.max(0, 8 - lado) / 2;
  return { min: min.map((x) => x - folga), max: max.map((x) => x + folga) };
}

/** "ver": só as marcas de um item, enquadradas (tocar de novo volta a mostrar todas). */
export function verItemDoConserto(item) {
  const c = estado.conserto;
  c.ver = c.ver === item ? null : item;
  mostrarMarcasDoConserto();
  renderizarPainelConsertar();
  if (c.ver) {
    const cx = caixaDasMarcas(item);
    if (cx) {
      if (modoGaveta()) paineis.fechar();
      visualizador.enquadrarCaixa(cx.min, cx.max, { animar: true });
    }
  }
}

/** Mostra a seção Consertar (abre a gaveta no tablet/celular). */
export function abrirSecaoConsertar() {
  const sec = $('sec-consertar');
  if (modoGaveta() && !$('painel-ferramentas').classList.contains('aberto')) paineis.abrir('painel-ferramentas');
  if (sec) sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/**
 * Leva a um bloco da seção Consertar (atalho do painel de propriedades): fecha a gaveta
 * da direita no tablet/celular, abre a das ferramentas e rola até o bloco, que pisca.
 */
export function irParaBloco(qual) {
  const id = { simplificar: 'conserto-simplificar', 'cores-filamentos': 'conserto-cores', aberturas: 'conserto-aberturas' }[qual];
  if (modoGaveta() && !$('painel-ferramentas').classList.contains('aberto')) paineis.abrir('painel-ferramentas');
  const el = id && document.getElementById(id);
  if (!el) { abrirSecaoConsertar(); return; }
  el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  el.classList.remove('piscar');
  void el.offsetWidth;
  el.classList.add('piscar');
}

/** Confere a malha agora (no worker; a malha vai e volta sem cópia). */
export async function conferirMalhaAgora() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (estado.conserto.previa) sairDaPrevia();
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso('Conferindo a malha…', 0);
  estado.malha = null;
  try {
    const r = await executar('diagnosticar', { malha: m, itens: { ...ITENS_PADRAO } }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (!estado.tela || !estado.tela.posicoes) {
      mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
      mostrarDestaque();
    }
    if (r.erro) {
      avisar(`Não consegui conferir a malha: ${r.erro}`, 'erro', 8000);
      return null;
    }
    definirDiagnostico(r.diagnostico);
    if (!temProblemaImportante(r.diagnostico)) avisar('Malha ok: fechada, sem furos nem faces viradas.', 'ok', 4000);
    const soltas = r.diagnostico.total.soltas;
    if (soltas) avisar(`${soltas === 1 ? '1 parte solta não encosta no resto da peça: impressa, cairia' : `${soltas} partes soltas não encostam no resto da peça: impressas, cairiam`}. Toque em "ver", na seção Consertar, para saber onde.`, 'aviso', 9000);
    return r.diagnostico;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Os parâmetros do conserto (os mesmos na prévia e na receita). */
export function paramsDoConserto() {
  const c = estado.conserto;
  return { itens: { ...c.itens }, espessura: c.espessura, lado: c.lado, fora: [...c.fora] };
}

/**
 * "Consertar tudo": faz o conserto numa cópia e mostra o antes e o depois. Nada muda ainda.
 * itens: só para esta prévia (as marcas do painel não mudam); aoAplicar: chamada depois de aplicar.
 */
export async function previaConserto({ itens = null, aoAplicar = null } = {}) {
  const c = estado.conserto;
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const params = { ...paramsDoConserto(), ...(itens ? { itens: { ...itens }, fora: [] } : {}) };
  if (!Object.values(params.itens).some(Boolean)) {
    avisar('Marque pelo menos um item para consertar.', 'aviso');
    return null;
  }
  if (c.previa) sairDaPrevia();
  if (estado.corte.ativo) sairDoCorte();
  if (estado.medida.ativo) ligarMedida(false);
  if (mapaLigado()) c.mapa.ligado = false; // o "antes" mostra a peça como ela é
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso('Consertando (prévia)…', 0);
  estado.malha = null;
  try {
    const r = await executar('previa-conserto', { malha: m, ...params, limiteTela: estado.perfil.limiteTela }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) {
      if (!estado.tela || !estado.tela.posicoes) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        mostrarDestaque();
      }
      avisar(`Não deu para consertar: ${r.erro}`, 'erro', 8000);
      return null;
    }
    c.previa = r.previa;
    Object.assign(c.previa, { params, aoAplicar });
    c.ver = null;
    if (modoGaveta()) paineis.fechar();
    mostrarLadoDoConserto('depois');
    return r.previa.info;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Na prévia: mostra a peça como está ('antes') ou consertada ('depois'). */
export function mostrarLadoDoConserto(lado) {
  const c = estado.conserto;
  if (!c.previa || !estado.malha) return;
  c.vendo = lado;
  if (lado === 'depois') {
    const p = c.previa;
    const mf = { ...estado.malha, ...p.estrutura };
    const t = p.tela;
    visualizador.limparSelecao();
    visualizador.limparCaixasPecas();
    visualizador.definirLayout({ placas: mf.placas ? mf.placas.length : 1, espacoDaPlaca: noEspacoDaPlaca(mf) });
    visualizador.mostrar({ posicoes: t.posicoes, indices: t.indices, detalhe: t.detalhe || null, cores: t.cores || null }, p.caixa, aparenciaDe(mf, t));
  } else {
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
  }
  mostrarMarcasDoConserto();
  renderizarPainelConsertar();
}

/** Sai da prévia sem mudar nada (a peça de antes volta para a tela). */
export function sairDaPrevia() {
  const c = estado.conserto;
  if (!c.previa) return;
  const estavaDepois = c.vendo === 'depois';
  c.previa = null;
  c.vendo = 'depois';
  if (estavaDepois && estado.malha) {
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
    mostrarDestaque();
  }
  mostrarMarcasDoConserto();
}

export function cancelarConserto() {
  sairDaPrevia();
  atualizarPaineis();
}

/** Aplica o conserto (o mesmo da prévia) de verdade: entra no histórico, com ponto de restauração. */
export async function aplicarConserto() {
  const c = estado.conserto;
  if (!c.previa || estado.ocupado) return null;
  if (c.previa.receita) return aplicarOperacaoDaPrevia();
  const { params, aoAplicar } = c.previa;
  const resumo = resumoDaReceita(c.diag, params.itens);
  sairDaPrevia();
  const r = await executarPesada('consertar', { ...params, resumo }, 'Consertando a malha…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para consertar: ${r.erro}`, 'erro', 8000);
    return r;
  }
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 10000);
  const ok = estado.conserto.diag && estado.conserto.valido && !temProblemaImportante(estado.conserto.diag);
  avisar(ok ? `Malha consertada (${segundos(r.segundos)} s). Desfazer volta como era.` : `Conserto aplicado (${segundos(r.segundos)} s). Ainda há pontos para ver.`, ok ? 'ok' : 'aviso', 6000);
  if (aoAplicar) await aoAplicar();
  return r;
}
