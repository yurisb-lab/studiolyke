// Seção: seleção (varinha, laço, ajustes, seleções salvas) e câmera (enquadrar, vistas).

import { corDoFilamento, rotuloFilamento, numFilamentos } from '../../base/projeto.js';
import * as armazenamento from '../../base/armazenamento.js';
import * as sel from '../nucleo/selecao.js';
import { renderizarSelecao, renderizarBarraSelecao, NOMES_COMBINAR, bordaTexto, profundidadeTexto } from '../ui/painel-selecao.js';
import { varinhaSuave } from '../nucleo/selecao-suave.js';
import { corNoPontoDoTriangulo, hexDe } from '../../base/cor-suave.js';
import { corSimples } from '../../base/pintura.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { temPintura } from './exportar.js';
import { depoisDeMudar } from './historico.js';
import { pintarSelecao, verLinhaDoCorte, limparLinhaDoCorte, recortarSelecao, incrustarSelecao } from './recortar.js';
import { renderizarPainelConsertar } from './conserto-forte.js';
import { ocultosNaMalha } from './organizar.js';

// --- seleção ------------------------------------------------------------------

/** Vizinhança e partes da malha (montadas uma vez por modelo, na primeira seleção). */
export function contextoSelecao() {
  const m = estado.malha;
  const c = estado.sel.ctx;
  if (c && c.nTri === m.indices.length / 3) return c;
  estado.sel.ctx = sel.criarContexto(m);
  return estado.sel.ctx;
}

/** Folga da "só faces visíveis": a malha leve da tela é um pouco diferente da completa. */
export function toleranciaVisivel() {
  const t = estado.caixa ? Math.hypot(...estado.caixa.tamanho) : 100;
  return estado.tela && estado.tela.posicoes ? Math.max(0.3, t * 0.004) : Math.max(0.05, t * 0.0005);
}

// --- câmera -------------------------------------------------------------------

/** Caixa (min/max, mm) dos triângulos selecionados, ou null. */
export function caixaDaSelecao() {
  const m = estado.malha, mask = estado.sel.mascara;
  if (!m || !mask) return null;
  const p = m.posicoes, idx = m.indices;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < mask.length; t++) {
    if (!mask[t]) continue;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      for (let e = 0; e < 3; e++) {
        const x = p[v + e];
        if (x < min[e]) min[e] = x;
        if (x > max[e]) max[e] = x;
      }
    }
  }
  return Number.isFinite(min[0]) ? { min, max } : null;
}

/** Enquadrar (F, botão, menu): a seleção, se houver; senão a peça inteira. Com transição. */
export function enquadrarAgora({ peca = false } = {}) {
  const c = peca ? null : caixaDaSelecao();
  if (c) visualizador.enquadrarCaixa(c.min, c.max, { animar: true });
  else visualizador.enquadrar(undefined, { animar: true });
}

/** Vistas prontas (de cima, de frente, de lado, 3D): sempre a peça inteira. */
export function mudarVista(v) {
  visualizador.enquadrar(v, { animar: true });
}

export function vistaSelecao() {
  const v = visualizador.vistaParaSelecao(estado.perfil.modoLeve ? 768 : 1280);
  v.tolerancia = toleranciaVisivel();
  return v;
}

export function modoCombinar(t = {}) {
  if (t.shift) return 'somar';
  if (t.alt) return 'tirar';
  return estado.sel.opcoes.combinar;
}

/** Varinha mágica no ponto (clientX, clientY) da tela. Devolve true se acertou a peça. */
export function usarVarinha({ x, y, shift = false, alt = false } = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  const o = estado.sel.opcoes;
  const { origem, direcao } = visualizador.raio(x, y);
  const acerto = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!acerto) return false;
  const ctx = contextoSelecao();
  const visivel = o.soVisivel && o.modo !== 'casca' ? sel.visiveis(m, ctx, vistaSelecao()) : null;
  // modelo colorido: a cor tocada (sem pintura do Bambu ali) com a tolerância
  if (o.modo === 'cor' && m.corSuave && !(m.pinturaCor && corSimples(m.pinturaCor, acerto.triangulo) !== 0)) {
    const [px, py, pz] = acerto.ponto;
    const rgb = corNoPontoDoTriangulo(m.corSuave, m.posicoes, m.indices, acerto.triangulo, px, py, pz, [0, 0, 0]);
    const modo = modoCombinar({ shift, alt });
    const base = estado.sel.mascara;
    const nova = varinhaSuave(m, ctx, acerto.triangulo, rgb, { tolerancia: o.tolerancia, contiguo: o.contiguo, visivel });
    aplicarSelecao(nova, modo, rotuloVarinhaSuave(nova.regras[0], o));
    // a régua de tolerância refaz esta varinha (enquanto ela for o último passo)
    estado.sel.ultimaVarinha = { triangulo: acerto.triangulo, rgb, visivel, contiguo: o.contiguo, modo, base, passo: estado.historico.passos[estado.historico.posicao - 1] };
    renderizarPainelSelecao();
    return true;
  }
  estado.sel.ultimaVarinha = null;
  const cor = o.modo === 'cor' ? sel.corNoPonto(m, ctx, acerto.triangulo, acerto.ponto) : undefined;
  const nova = sel.varinha(m, ctx, acerto.triangulo, { modo: o.modo, cor, contiguo: o.contiguo, angulo: o.angulo, visivel });
  const detalhe = o.modo === 'cor' ? `cor ${rotuloFilamento(m, cor)}${o.contiguo ? '' : ', tudo'}` : o.modo === 'angulo' ? `ângulo ${o.angulo}°` : 'casca';
  aplicarSelecao(nova, modoCombinar({ shift, alt }), `Varinha (${detalhe})`);
  return true;
}

export function rotuloVarinhaSuave(regra, o) {
  return `Varinha (cor ${regra.hex}, tolerância ${Math.round(o.tolerancia)} %${o.contiguo ? '' : ', tudo'})`;
}

/**
 * Mexeu na régua de tolerância logo depois de uma varinha num modelo colorido:
 * refaz aquela varinha com a tolerância nova, no lugar do passo dela no histórico.
 */
export function refazerVarinhaSuave() {
  const u = estado.sel.ultimaVarinha;
  const h = estado.historico;
  const m = estado.malha;
  if (!u || !m || estado.ocupado || h.passos[h.posicao - 1] !== u.passo || !u.passo) return false;
  const o = estado.sel.opcoes;
  const nova = varinhaSuave(m, contextoSelecao(), u.triangulo, u.rgb, { tolerancia: o.tolerancia, contiguo: u.contiguo, visivel: u.visivel });
  const r = sel.combinar(u.base, nova, u.modo, m);
  definirSelecao(sel.vazia(r) ? null : r);
  const depois = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  const prefixo = u.modo === 'somar' ? '＋ ' : u.modo === 'tirar' ? '− ' : '';
  u.passo.selecao = sel.compactar(estado.sel.mascara);
  u.passo.rotulo = `${prefixo}${rotuloVarinhaSuave(nova.regras[0], o)}: ${depois.toLocaleString('pt-BR')} triângulos`;
  h.versao++;
  depoisDeMudar();
  return true;
}

/** Laço: polígono em coordenadas da tela (clientX, clientY). */
export function usarLaco(pontos, t = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado || estado.conserto.previa || pontos.length < 3) return;
  const ctx = contextoSelecao();
  const vista = vistaSelecao();
  const poligono = pontos.map(([x, y]) => visualizador.pixelDoCanvas(x, y, vista.largura, vista.altura));
  const visivel = estado.sel.opcoes.soVisivel ? sel.visiveis(m, ctx, vista) : null;
  aplicarSelecao(sel.laco(m, poligono, vista, visivel), modoCombinar(t), 'Laço');
}

/** Junta a seleção nova com a atual, guarda no histórico e mostra. */
export function aplicarSelecao(nova, modo, rotulo) {
  const atual = estado.sel.mascara;
  const r = sel.combinar(atual, nova, modo, estado.malha);
  const antes = atual ? sel.resumir(estado.malha, contextoSelecao(), atual).triangulos : 0;
  definirSelecao(sel.vazia(r) ? null : r);
  const prefixo = modo === 'somar' ? '＋ ' : modo === 'tirar' ? '− ' : '';
  const depois = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  estado.historico.registrarSelecao(sel.compactar(estado.sel.mascara), `${prefixo}${rotulo}: ${depois.toLocaleString('pt-BR')} triângulos`);
  if (modo === 'tirar' && depois === antes && antes) avisar('Nada foi tirado: o lugar tocado não estava na seleção.', 'aviso');
  depoisDeMudar();
}

export function definirSelecao(mascara) {
  estado.sel.mascara = mascara;
  estado.sel.resumo = mascara ? sel.resumir(estado.malha, contextoSelecao(), mascara) : null;
  limparLinhaDoCorte();
  mostrarDestaque();
  renderizarPainelConsertar(); // "Só na seleção" do alisar liga/desliga
}

/** Seleção em vigor na posição atual do histórico (desfazer/refazer, projeto aberto). */
export function aplicarSelecaoDoHistorico() {
  if (!estado.malha) return;
  const c = estado.historico.selecaoEm();
  const m = c ? sel.expandir(c, estado.malha.indices.length / 3) : null;
  if (c && !m) avisar('A seleção guardada era de outra versão do modelo e foi descartada.', 'aviso');
  definirSelecao(m);
}

export function mostrarDestaque() {
  if (!estado.malha || !estado.sel.mascara) {
    visualizador.limparSelecao();
    return;
  }
  visualizador.mostrarSelecao(sel.destaque(estado.malha, contextoSelecao(), estado.sel.mascara, estado.tela));
}

/** Crescer, encolher, inverter, tudo, limpar. */
export function ajustarSelecao(acao) {
  const m = estado.malha;
  if (!m || estado.ocupado) return;
  const ctx = contextoSelecao();
  const atual = estado.sel.mascara;
  const mm = Math.max(0.1, Number(estado.sel.opcoes.mm) || 1);
  const fmt = mm.toLocaleString('pt-BR');
  let nova, rotulo;
  if (acao === 'limpar') {
    if (!atual) return;
    nova = null; rotulo = 'Seleção limpa';
  } else if (acao === 'tudo') {
    nova = sel.tudo(ctx.nTri); rotulo = 'Selecionar tudo';
  } else if (acao === 'inverter') {
    nova = atual ? sel.inverter(atual) : sel.tudo(ctx.nTri); rotulo = 'Inverter seleção';
  } else if (acao === 'crescer' && atual) {
    const visivel = estado.sel.opcoes.soVisivel ? sel.visiveis(m, ctx, vistaSelecao()) : null;
    nova = sel.crescer(m, ctx, atual, mm, visivel); rotulo = `Crescer ${fmt} mm`;
  } else if (acao === 'encolher' && atual) {
    nova = sel.encolher(m, ctx, atual, mm); rotulo = `Encolher ${fmt} mm`;
  } else return;
  definirSelecao(nova && !sel.vazia(nova) ? nova : null);
  const n = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  estado.historico.registrarSelecao(sel.compactar(estado.sel.mascara), nova ? `${rotulo}: ${n.toLocaleString('pt-BR')} triângulos` : rotulo);
  depoisDeMudar();
}

export function mudarOpcaoSelecao(novas) {
  Object.assign(estado.sel.opcoes, novas);
  visualizador.modoLaco(estado.sel.opcoes.ferramenta === 'laco' && !estado.corte.ativo);
  const { combinar, ...guardar } = estado.sel.opcoes;
  armazenamento.gravar('preferencias', 'opcoesSelecao', guardar).catch(() => {});
  renderizarPainelSelecao();
}

export function salvarSelecao(nome) {
  if (!estado.sel.mascara || !estado.projeto) return;
  nome = String(nome || '').trim() || `Seleção ${(estado.projeto.selecoes || []).length + 1}`;
  const lista = estado.projeto.selecoes || (estado.projeto.selecoes = []);
  const existente = lista.findIndex((x) => x.nome === nome);
  const item = { nome, selecao: sel.compactar(estado.sel.mascara) };
  if (existente >= 0) lista[existente] = item; else lista.push(item);
  avisar(`Seleção "${nome}" salva no projeto.`, 'ok');
  depoisDeMudar();
}

export function usarSelecaoSalva(i, modo = 'nova') {
  const item = (estado.projeto && estado.projeto.selecoes || [])[i];
  if (!item || !estado.malha) return;
  const m = sel.expandir(item.selecao, estado.malha.indices.length / 3);
  if (!m) {
    avisar(`A seleção "${item.nome}" é de outra versão do modelo.`, 'aviso');
    return;
  }
  aplicarSelecao(m, modo, `Seleção "${item.nome}"`);
}

export function renderizarPainelSelecao() {
  const dados = {
    opcoes: estado.sel.opcoes,
    resumo: estado.sel.resumo,
    salvas: estado.projeto ? estado.projeto.selecoes || [] : [],
    temModelo: !!estado.malha,
    temPintura: temPintura(),
    temCorSuave: !!(estado.malha && estado.malha.corSuave),
    numFilamentos: estado.malha ? numFilamentos(estado.malha) : 4,
    corTocada: estado.sel.ultimaVarinha ? hexDe(...estado.sel.ultimaVarinha.rgb) : null,
    filamentos: estado.malha ? Array.from({ length: Math.min(numFilamentos(estado.malha), 8) }, (_, i) => ({
      n: i + 1, cor: corDoFilamento(estado.malha, i + 1), rotulo: rotuloFilamento(estado.malha, i + 1),
    })) : [],
  };
  const el = $('conteudo-selecao');
  // não redesenha enquanto a pessoa digita o nome
  if (!el.contains(document.activeElement) || document.activeElement.type !== 'text') renderizarSelecao(el, dados);
  renderizarBarraSelecao($('barra-selecao'), dados);
  if (estado.corte.ativo || estado.pecas.ativo || estado.medida.ativo) $('barra-selecao').hidden = true;
}

export function ligarSelecao() {
  const clique = (e) => {
    const b = e.target.closest('[data-sel-ferramenta], [data-sel-modo], [data-sel-combinar], [data-sel-ajuste], [data-usar-salva], [data-somar-salva], [data-apagar-salva], [data-recortar], [data-pintar], [data-rec-posicao], [data-ver-linha], [data-incrustar], [data-incrustar-todas], [data-inc-direcao], [data-inc-suavizar], [data-inc-juntar]');
    if (!b) return;
    const d = b.dataset;
    if (d.recortar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      recortarSelecao();
    } else if (d.pintar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      pintarSelecao();
    } else if (d.incrustar !== undefined || d.incrustarTodas !== undefined) {
      if (modoGaveta()) paineis.fechar();
      incrustarSelecao(d.incrustarTodas !== undefined);
    } else if (d.incDirecao) mudarOpcaoSelecao({ incDirecao: d.incDirecao });
    else if (d.incSuavizar) mudarOpcaoSelecao({ incSuavizar: Number(d.incSuavizar) || 0 });
    else if (d.incJuntar) {
      const n = Number(d.incJuntar);
      const lista = new Set(estado.sel.opcoes.incJuntar || []);
      if (lista.has(n)) lista.delete(n); else lista.add(n);
      mudarOpcaoSelecao({ incJuntar: [...lista].sort((a, b2) => a - b2) });
    } else if (d.recPosicao) mudarOpcaoSelecao({ recPosicao: d.recPosicao });
    else if (d.verLinha !== undefined) {
      if (modoGaveta()) paineis.fechar();
      verLinhaDoCorte();
    }
    else if (d.selFerramenta) {
      mudarOpcaoSelecao({ ferramenta: d.selFerramenta });
      if (d.selFerramenta === 'laco' && modoGaveta()) paineis.fechar();
      avisar(d.selFerramenta === 'laco' ? 'Laço: desenhe um contorno na peça.' : 'Varinha: toque na peça.', 'info', 2500);
    } else if (d.selModo) mudarOpcaoSelecao({ modo: d.selModo });
    else if (d.selCombinar) {
      mudarOpcaoSelecao({ combinar: d.selCombinar });
      if (d.selCombinar !== 'nova') avisar(`Próximas seleções: ${NOMES_COMBINAR[d.selCombinar]}.`, 'info', 2500);
    } else if (d.selAjuste) ajustarSelecao(d.selAjuste);
    else if (d.usarSalva) usarSelecaoSalva(Number(d.usarSalva));
    else if (d.somarSalva) usarSelecaoSalva(Number(d.somarSalva), 'somar');
    else if (d.apagarSalva) {
      const lista = estado.projeto && estado.projeto.selecoes;
      if (lista) {
        const [fora] = lista.splice(Number(d.apagarSalva), 1);
        if (fora) avisar(`Seleção "${fora.nome}" apagada.`, 'ok');
        depoisDeMudar();
      }
    }
  };
  $('conteudo-selecao').addEventListener('click', clique);
  $('barra-selecao').addEventListener('click', clique);
  $('conteudo-selecao').addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'sel-visivel') mudarOpcaoSelecao({ soVisivel: e.target.checked });
    else if (id === 'sel-contiguo') mudarOpcaoSelecao({ contiguo: e.target.checked });
    else if (id === 'sel-angulo') mudarOpcaoSelecao({ angulo: Number(e.target.value) });
    else if (id === 'sel-tolerancia') {
      mudarOpcaoSelecao({ tolerancia: Math.min(100, Math.max(0, Number(e.target.value) || 0)) });
      refazerVarinhaSuave();
    }
    else if (id === 'sel-mm') mudarOpcaoSelecao({ mm: Math.min(50, Math.max(0.1, Number(e.target.value) || 1)) });
    else if (id === 'rec-completar') mudarOpcaoSelecao({ recCompletar: e.target.checked });
    else if (id === 'rec-buracos') mudarOpcaoSelecao({ recBuracos: e.target.checked });
    else if (id === 'rec-linha') { limparLinhaDoCorte(); mudarOpcaoSelecao({ recLinha: e.target.value }); }
    else if (id === 'rec-faixa') { limparLinhaDoCorte(); mudarOpcaoSelecao({ recFaixa: Math.min(5, Math.max(0.3, Math.round((Number(e.target.value) || 1.5) * 10) / 10)) }); }
    else if (id === 'inc-prof') mudarOpcaoSelecao({ incProfundidade: Math.min(3, Math.max(0.4, Number(e.target.value) || 1)) });
    else if (id === 'inc-borda') mudarOpcaoSelecao({ incBorda: Math.min(1, Math.max(-1, Math.round((Number(e.target.value) || 0) * 10) / 10)) });
    else if (id === 'inc-completar') mudarOpcaoSelecao({ incCompletar: e.target.checked });
    else if (id === 'pint-filamento') mudarOpcaoSelecao({ pintFilamento: Number(e.target.value) || 0 });
  });
  $('conteudo-selecao').addEventListener('input', (e) => {
    if (e.target.id === 'sel-angulo') $('sel-angulo-valor').textContent = `${e.target.value}°`;
    else if (e.target.id === 'sel-tolerancia') $('sel-tolerancia-valor').textContent = `${e.target.value} %`;
    else if (e.target.id === 'inc-prof') $('inc-prof-valor').textContent = profundidadeTexto(Number(e.target.value));
    else if (e.target.id === 'inc-borda') $('inc-borda-valor').textContent = bordaTexto(Number(e.target.value));
    else if (e.target.id === 'rec-faixa') $('rec-faixa-valor').textContent = `${Number(e.target.value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mm`;
  });
  $('conteudo-selecao').addEventListener('submit', (e) => {
    e.preventDefault();
    const campo = $('sel-nome');
    salvarSelecao(campo.value);
    campo.value = '';
    campo.blur();
    renderizarPainelSelecao();
  });
  ligarLaco();
  visualizador.modoLaco(estado.sel.opcoes.ferramenta === 'laco');
}

/** Laço: desenhar com o mouse, o dedo ou a S Pen (Pointer Events). */
export function ligarLaco() {
  const canvas = visualizador.renderer.domElement;
  const svg = $('laco');
  const poligono = svg.querySelector('polygon');
  let pontos = null;
  let ponteiro = null;
  const toques = new Set();
  const desenhar = () => {
    const r = $('area-3d').getBoundingClientRect();
    poligono.setAttribute('points', pontos.map(([x, y]) => `${(x - r.left).toFixed(1)},${(y - r.top).toFixed(1)}`).join(' '));
  };
  const cancelar = () => {
    pontos = null;
    ponteiro = null;
    svg.hidden = true;
  };
  canvas.addEventListener('pointerdown', (e) => {
    toques.add(e.pointerId);
    if (estado.sel.opcoes.ferramenta !== 'laco' || !estado.malha || estado.ocupado || estado.corte.ativo) return;
    if (toques.size > 1 || e.button !== 0) { cancelar(); return; } // pinça e dois dedos: mexem na vista
    pontos = [[e.clientX, e.clientY]];
    ponteiro = e.pointerId;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pontos || e.pointerId !== ponteiro) return;
    const [ux, uy] = pontos[pontos.length - 1];
    if (Math.hypot(e.clientX - ux, e.clientY - uy) < 3) return;
    pontos.push([e.clientX, e.clientY]);
    if (pontos.length === 3) svg.hidden = false;
    desenhar();
  });
  const soltar = (e) => {
    toques.delete(e.pointerId);
    if (!pontos || e.pointerId !== ponteiro) return;
    const lista = pontos;
    cancelar();
    if (e.type !== 'pointerup' || lista.length < 4) return; // toque rápido = varinha (ligarGestos)
    let area = 0;
    for (let i = 0, j = lista.length - 1; i < lista.length; j = i++) area += (lista[j][0] + lista[i][0]) * (lista[j][1] - lista[i][1]);
    if (Math.abs(area) / 2 < 64) return;
    usarLaco(lista, { shift: e.shiftKey, alt: e.altKey });
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
}
