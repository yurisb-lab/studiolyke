// Seção: recortar pela cor (com a linha do corte) e separar por cor (incrustação).

import { transferiveis } from '../../base/malha.js';
import { rotuloFilamento } from '../../base/projeto.js';
import * as projetos from '../../base/projetos.js';
import * as sel from '../nucleo/selecao.js';
import { profundidadeTexto } from '../ui/painel-selecao.js';
import { corSimples } from '../../base/pintura.js';
import { executar } from '../tarefas.js';
import { avisar } from '../../base/ui/paineis.js';
import { estado, visualizador } from '../estado.js';
import { mostrarProgresso, esconderProgresso } from './abrir.js';
import { aparencia, mostrarModelo, telaParaMostrar, temPintura, nomeDaParte, atualizarBotoes, escolherFilamento } from './exportar.js';
import { depoisDeMudar, recuperarModelo } from './historico.js';
import { contextoSelecao, mostrarDestaque } from './selecao.js';
import { OPS_DE_CONSERTO, limiteConferir, definirDiagnostico, invalidarConserto, mostrarMarcasDoConserto, sairDaPrevia } from './consertar.js';
import { corteDepoisDeMudarModelo, atualizarPreviaCorte, oferecerCorteReto } from './corte.js';
import { perfilDoCorte } from './folga.js';
import { FOLGA } from '../padroes.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';
import { lembrarPecas, reencontrarPecas } from './lembrar-pecas.js';

// --- recortar pela cor (etapa 1.6) ---------------------------------------------

/**
 * Recorta a seleção: a região sai como uma peça maciça, cortada na linha da cor.
 * Operação pesada: roda no worker (a malha vai emprestada e volta), entra no
 * histórico só como receita e grava um ponto de restauração.
 * Devolve o resumo ({ pecas, avisos }) ou null.
 */
/**
 * Modelo colorido: a seleção tem cor do modelo (pedaços cortados na linha da cor ou
 * triângulos sem pintura)? Então, antes de recortar/separar, a superfície é dividida na
 * linha da cor e a região vira pintura num filamento (receita "pintar" junto).
 */
export function precisaPintarAntes(m, mascara) {
  if (!m.corSuave || !mascara) return false;
  if (sel.temSuave(mascara)) return true;
  for (let t = 0; t < mascara.length; t++) if (mascara[t] === 255 && !(m.pinturaCor && corSimples(m.pinturaCor, t) !== 0)) return true;
  return false;
}

/** Nome curto da cor de uma seleção de cor suave (para o histórico). */
export function nomeDaCorSuave(mascara) {
  const r = mascara && mascara.regras && mascara.regras[mascara.regras.length - 1];
  return r ? `a cor ${r.hex}` : 'a seleção';
}

/** Pintar a seleção com um filamento (vira pintura do Bambu; no modelo colorido, divide na linha da cor). */
export async function pintarSelecao() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const mascara = estado.sel.mascara;
  if (!mascara) {
    avisar('Selecione primeiro a região que quer pintar: a varinha por cor pega uma cor do modelo.', 'aviso');
    return null;
  }
  const o = estado.sel.opcoes;
  const ctx = contextoSelecao();
  let primeiro = 0;
  while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
  const params = {
    selecao: sel.compactar(mascara),
    filamento: Number(o.pintFilamento) || 0,
    nome: `${nomeDaCorSuave(mascara)} de ${nomeDaParte(ctx.parteDe[primeiro])}`,
  };
  const r = await executarPesada('pintar', params, 'Pintando…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    return null;
  }
  const i = r.info;
  const area = i.area < 100 ? `${Math.round(i.area).toLocaleString('pt-BR')} mm²` : `${(i.area / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} cm²`;
  const dividido = i.divididos ? ` A superfície foi dividida na linha da cor (${i.divididos.toLocaleString('pt-BR')} triângulos).` : '';
  avisar(`Pintado com o filamento ${i.filamento}${i.novo ? ` (novo, ${i.cor})` : ''}: ${area}.${dividido} No Bambu Studio, ponha essa cor no slot ${i.filamento} do AMS. Ctrl+Z desfaz.`, 'ok', 10000);
  for (const a of i.avisos || []) avisar(a, 'aviso', 10000);
  return i;
}

/** Linha da cor (vermelha) e a do corte (verde) na tela, sem cortar (1.11c3). */
export async function verLinhaDoCorte() {
  const m = estado.malha;
  if (!m || estado.ocupado || !estado.sel.mascara) return null;
  const o = estado.sel.opcoes;
  if (precisaPintarAntes(m, estado.sel.mascara)) {
    avisar('Esta cor é do modelo (não é pintura): a linha aparece ao recortar.', 'aviso');
    return null;
  }
  const modo = o.recLinha === 'reto' ? 'reto' : 'alisar';
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso('Alisando a linha do corte…', 0);
  estado.malha = null;
  try {
    const r = await executar('linha-corte', { malha: m, mascara: estado.sel.mascara, completar: o.recCompletar !== false, modo, faixa: o.recFaixa ?? 1.5 }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) { avisar(`Não deu: ${r.erro}`, 'erro', 8000); return null; }
    estado.linhaDoCorte = r.linhas;
    visualizador.mostrarMarcas({
      linhas: [
        { pos: juntarLinhas(r.linhas.map((l) => l.antes)), cor: '#ff3b30' },
        { pos: juntarLinhas(r.linhas.map((l) => l.depois)), cor: '#34c759' },
      ],
    });
    if (!r.linhas.length) avisar('Nenhuma linha para alisar (a seleção não separa duas cores, ou é pequena).', 'aviso', 8000);
    else avisar(`Vermelho: a linha da cor. Verde: ${modo === 'reto' ? 'a linha reta' : 'a linha alisada'} do corte (${r.linhas.length === 1 ? '1 linha' : `${r.linhas.length} linhas`}).`, 'info', 9000);
    for (const a of r.avisos || []) avisar(a, 'aviso', 10000);
    return r;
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

export function juntarLinhas(lista) {
  let n = 0;
  for (const l of lista) n += l.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const l of lista) { out.set(l, o); o += l.length; }
  return out;
}

/** Tira a linha do corte da tela (a seleção ou as opções mudaram). */
export function limparLinhaDoCorte() {
  if (!estado.linhaDoCorte) return;
  estado.linhaDoCorte = null;
  mostrarMarcasDoConserto();
}

export async function recortarSelecao() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!estado.sel.mascara) {
    avisar('Selecione primeiro o que quer recortar: a varinha por cor pega a região de uma cor.', 'aviso');
    return null;
  }
  const o = estado.sel.opcoes;
  const ctx = contextoSelecao();
  const mascara = estado.sel.mascara;
  // nome para o histórico: a cor principal e onde ela está
  const areas = sel.areasPorCor(m, ctx, mascara);
  let F = 0;
  for (let e = 1; e < areas.length; e++) if (areas[e] > (areas[F] || 0)) F = e;
  let primeiro = 0;
  while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
  const pintarAntes = precisaPintarAntes(m, mascara);
  const nome = `${pintarAntes ? nomeDaCorSuave(mascara) : `a cor ${F || '?'}`} de ${nomeDaParte(ctx.parteDe[primeiro])}`;
  const params = {
    selecao: sel.compactar(mascara),
    completar: o.recCompletar !== false,
    fecharBuracos: o.recBuracos !== false,
    posicao: o.recPosicao === 'no-lugar' ? 'no-lugar' : 'deitada',
    nome,
    linha: ['alisar', 'reto', 'seguir'].includes(o.recLinha) ? o.recLinha : 'alisar',
  };
  if (params.linha !== 'seguir') params.faixa = o.recFaixa ?? 1.5;
  // 1.11c5: pino nas faces do recorte, com a folga do perfil (o escolhido ou o do filamento)
  params.encaixe = o.recEncaixe === 'nenhum' ? 'nenhum' : 'pino';
  if (params.encaixe === 'pino') {
    const pf = estado.folgas ? perfilDoCorte() : null;
    params.folga = pf ? pf.perfil.folga : FOLGA;
  }
  limparLinhaDoCorte();
  if (pintarAntes) params.pintar = { filamento: Number(o.pintFilamento) || 0 };
  const r = await executarPesada('recortar', params, 'Recortando pela cor…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    // linha da cor torta demais: um plano reto perto dela
    if (/torta demais/.test(r.erro)) oferecerCorteReto(mascara);
    return null;
  }
  const info = r.info;
  const lista = info.pecas.map((p) => `"${p.nome}" (filamento ${rotuloFilamento(estado.malha, p.filamento)})`).join(', ');
  avisar(`Recortado em ${segundos(r.segundos)} s: ${info.pecas.length === 1 ? 'nova peça' : `${info.pecas.length} peças novas`} ${lista}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 9000);
  return info;
}

// --- separar por cor = incrustação (etapa 1.8) -------------------------------------

/**
 * Separa por cor: a região vira uma camada (profundidade ajustável) e o corpo
 * ganha só o rebaixo; camada e corpo viram partes do mesmo objeto. Com todas =
 * true, cada cor pintada do modelo vira a sua camada (sem seleção).
 * Operação pesada: roda no worker e entra no histórico só como receita.
 * Devolve o resumo ({ camadas, avisos }) ou null.
 */
export async function incrustarSelecao(todas = false) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!todas && !estado.sel.mascara) {
    avisar('Selecione primeiro a cor que quer separar: a varinha por cor pega a região inteira. Ou use "Separar todas as cores".', 'aviso');
    return null;
  }
  if (todas && !temPintura()) {
    avisar('O modelo não tem pintura de outra cor. Selecione uma região para virar camada.', 'aviso');
    return null;
  }
  const o = estado.sel.opcoes;
  const params = {
    profundidade: o.incProfundidade,
    direcao: o.incDirecao || 'normais',
    borda: o.incBorda || 0,
    suavizar: o.incSuavizar || 0,
    juntar: [...(o.incJuntar || [])],
    completar: o.incCompletar !== false,
  };
  if (todas) params.todas = true;
  else {
    const ctx = contextoSelecao();
    const mascara = estado.sel.mascara;
    const areas = sel.areasPorCor(m, ctx, mascara);
    let F = 0;
    for (let e = 1; e < areas.length; e++) if (areas[e] > (areas[F] || 0)) F = e;
    let primeiro = 0;
    while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
    params.selecao = sel.compactar(mascara);
    const pintarAntes = precisaPintarAntes(m, mascara);
    params.nome = `${pintarAntes ? nomeDaCorSuave(mascara) : `a cor ${F || '?'}`} de ${nomeDaParte(ctx.parteDe[primeiro])}`;
    if (pintarAntes) params.pintar = { filamento: Number(o.pintFilamento) || 0 };
    else {
      // a cor marcada é a da própria peça (o sorriso branco no corpo branco): a camada
      // precisa de outro filamento, e quem escolhe é o Yuri (antes ia sozinha para o 1)
      const corpo = sel.soCorDoCorpo(m, ctx, mascara, areas);
      if (corpo) {
        const n = await perguntarFilamentoDaCamada(m, corpo, F);
        if (!n) return null;
        params.filamento = n;
        o.incFilamento = n;
      }
    }
  }
  const r = await executarPesada('incrustar', params, todas ? 'Separando todas as cores…' : 'Separando por cor…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    return null;
  }
  const info = r.info;
  const area = (a) => (a < 100 ? `${Math.round(a).toLocaleString('pt-BR')} mm²` : `${(a / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} cm²`);
  const lista = (info.camadas || []).map((c) => `"${c.nome}" (filamento ${rotuloFilamento(estado.malha, c.filamento)}, ${area(c.area)})`).join(', ');
  const n = (info.camadas || []).length;
  avisar(`Separado em ${segundos(r.segundos)} s: ${n === 1 ? 'camada' : `${n} camadas`} ${lista}, com ${profundidadeTexto(params.profundidade)} de profundidade. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 12000);
  return info;
}

async function perguntarFilamentoDaCamada(m, corpo, F) {
  const opcoes = sel.filamentosParaCamada(m, corpo);
  if (opcoes.length === 1) return opcoes[0].n;
  const anterior = Number(estado.sel.opcoes.incFilamento) || 0;
  return escolherFilamento(
    `A região marcada é da mesma cor da peça (filamento ${rotuloFilamento(m, F || [...corpo][0])}). Para virar camada, ela precisa de outra cor: em qual filamento a camada vai?`,
    opcoes,
    { titulo: 'Filamento da camada', marcado: opcoes.some((x) => x.n === anterior) ? anterior : 0 },
  );
}

export const segundos = (s) => s.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Operação pesada (recorte, corte, pôr de pé): roda no worker (a malha vai
 * emprestada e volta), entra no histórico só como receita e grava um ponto de
 * restauração. Devolve { info, segundos }, { erro } ou null (ocupado / sem modelo).
 */
export async function executarPesada(tipo, params, texto, anexos = null) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (estado.conserto.previa) sairDaPrevia();
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso(texto, 0);
  const t0 = performance.now();
  const lembradas = lembrarPecas();
  // A malha vai emprestada ao worker (transferida, sem cópia) e volta junto com a tela nova.
  estado.malha = null;
  try {
    const r = await executar('operar', {
      malha: m,
      receita: { tipo, params, texto },
      limiteTela: estado.perfil.limiteTela,
      anexos,
      arquivo: estado.arquivoBase, // (para ler a imagem original, 3.3a)
      // depois do conserto, confere de novo (mostra "Malha ok")
      conferir: OPS_DE_CONSERTO.has(tipo) ? limiteConferir() : 0,
    }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) {
      // não deu: o modelo volta como estava
      if (!estado.tela || !estado.tela.posicoes) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        mostrarDestaque();
        atualizarPreviaCorte();
      }
      return { erro: r.erro };
    }
    estado.tela = r.tela;
    estado.caixa = r.caixa;
    estado.limiteDaTela = estado.perfil.limiteTela;
    estado.versaoTela++;
    estado.sel.mascara = null;
    estado.sel.resumo = null;
    estado.sel.ctx = null;
    estado.editando = null;
    // os números das peças podem ter mudado: as escondidas voltam e nada fica escolhido
    // (nas formas e nas cópias os números continuam: o que estava escondido fica escondido)
    reencontrarPecas({ ...lembradas, ocultos: tipo === 'pecas' || tipo.startsWith('forma-') ? lembradas.ocultos : [], escolhidas: [] });
    visualizador.limparSelecao();
    mostrarModelo(telaParaMostrar(), r.caixa, aparencia());
    if (params.posicao === 'deitada' || tipo === 'por-de-pe') visualizador.enquadrar();
    corteDepoisDeMudarModelo(false);
    if (r.diagnostico) definirDiagnostico(r.diagnostico);
    else invalidarConserto();
    const passo = estado.historico.registrarFeito(tipo, (r.info && r.info.receita) || params, {}); // (o corte do boneco pode andar 1 ou 2 mm)
    passo.painel = (r.info && r.info.painel) || null; // ex.: os conectores do corte (painel 2.1b)
    // ponto de restauração (o modelo pronto, no IndexedDB): refazer/desfazer sem refazer a conta
    projetos.gravarPonto(estado.malha).then((chave) => {
      if (estado.historico.passos.includes(passo)) estado.historico.pontos.set(passo.id, chave);
      else projetos.apagarPontos([chave]).catch(() => {});
    }).catch((e) => console.warn('Sem ponto de restauração:', e));
    return { info: r.info || { pecas: [], avisos: [] }, segundos: (performance.now() - t0) / 1000 };
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) await recuperarModelo();
    return { erro: erro.message };
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    depoisDeMudar();
  }
}
