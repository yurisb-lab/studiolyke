// Painel "Histórico": a lista de passos, com voltar até um passo, editar e apagar.

import { ehModelo } from '../historico.js';
import { operacao } from '../operacoes.js';
import { numFilamentos, rotuloFilamento, todasAsPartes } from '../projeto.js';
import { ESTADO_MAXIMO } from '../io/pintura-bambu.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/**
 * @param {HTMLElement} el
 * @param {{historico, malha, editando:number|null, projeto, salvoEm:number|null, ocupado:boolean}} estado
 */
export function renderizarHistorico(el, estado) {
  const h = estado.historico;
  if (!estado.malha) {
    el.innerHTML = '<p class="vazio-texto">Abra um modelo: cada mudança aparece aqui e dá para voltar.</p>';
    return;
  }
  const itens = [`<li class="passo inicio${h.posicao === 0 ? ' atual' : ''}">
    <button type="button" class="ir" data-ir="0"${h.posicao === 0 ? ' aria-current="step"' : ''}>
      <span class="num">0</span><span class="rotulo">Modelo aberto</span></button></li>`];
  h.passos.forEach((p, i) => {
    const feito = i < h.posicao;
    const atual = i === h.posicao - 1;
    const classes = ['passo', feito ? 'feito' : 'futuro', atual ? 'atual' : '', p.erro ? 'com-erro' : '', p.tipo === 'selecao' ? 'de-selecao' : ''].filter(Boolean).join(' ');
    let editavel = false;
    try { editavel = ehModelo(p) && operacao(p.tipo).editavel; } catch { /* tipo desconhecido */ }
    itens.push(`<li class="${classes}" data-indice="${i}">
      <button type="button" class="ir" data-ir="${i + 1}"${atual ? ' aria-current="step"' : ''} title="${feito ? 'Voltar até aqui' : 'Refazer até aqui'}">
        <span class="num">${i + 1}</span><span class="rotulo">${esc(p.rotulo)}${p.erro ? ` <span class="erro-passo">(não deu certo: ${esc(p.erro)})</span>` : ''}</span>
        <span class="quando">${hora(p.quando)}</span></button>
      ${editavel ? `<button type="button" class="botao-icone pequeno" data-editar-passo="${i}" aria-label="Editar o passo ${i + 1}" title="Editar"><svg aria-hidden="true"><use href="#i-editar"/></svg></button>` : ''}
      <button type="button" class="botao-icone pequeno" data-apagar-passo="${i}" aria-label="Apagar o passo ${i + 1}" title="Apagar"><svg aria-hidden="true"><use href="#i-lixo"/></svg></button>
      ${estado.editando === i ? editor(estado.malha, p) : ''}
    </li>`);
  });
  const nModelo = h.numModelo;
  const salvo = estado.projeto && estado.projeto.id ? `Projeto "${esc(estado.projeto.nome)}"` : 'Não salvo como projeto';
  const quando = estado.salvoEm ? ` · guardado às ${hora(estado.salvoEm)}` : '';
  el.innerHTML = `
    <ol class="lista-historico" id="lista-historico">${itens.join('')}</ol>
    <p class="nota" id="info-historico" data-passos="${h.passos.length}" data-posicao="${h.posicao}">${h.passos.length} passo${h.passos.length === 1 ? '' : 's'} (${nModelo} no modelo) · ${salvo}${quando}</p>`;
  // rola só a lista (não o painel inteiro) até o passo atual
  const lista = el.querySelector('.lista-historico');
  const atual = el.querySelector('.passo.atual');
  if (lista && atual) {
    const topo = atual.offsetTop; // a lista é position: relative
    if (topo < lista.scrollTop || topo + atual.offsetHeight > lista.scrollTop + lista.clientHeight) {
      lista.scrollTop = Math.max(0, topo - lista.clientHeight + atual.offsetHeight + 4);
    }
  }
}

/** Formulário para editar a receita de um passo. */
function editor(malha, passo) {
  const p = passo.params;
  let campos = '';
  if (passo.tipo === 'filamento') {
    let ops = '';
    for (let k = 1; k <= numFilamentos(malha); k++) ops += `<option value="${k}"${k === p.filamento ? ' selected' : ''}>${esc(rotuloFilamento(malha, k))}</option>`;
    campos = `<label><span class="rotulo">Filamento</span><select class="seletor-filamento" data-campo="filamento">${ops}</select></label>`;
  } else if (passo.tipo === 'pintura-trocar') {
    let de = `<option value="todas"${p.de === 'todas' ? ' selected' : ''}>toda a pintura (apagar)</option>`;
    let para = `<option value="0"${p.para === 0 ? ' selected' : ''}>sem pintura</option>`;
    const n = Math.min(ESTADO_MAXIMO, Math.max(numFilamentos(malha), typeof p.de === 'number' ? p.de : 0, p.para || 0));
    for (let k = 1; k <= n; k++) {
      de += `<option value="${k}"${k === p.de ? ' selected' : ''}>${esc(rotuloFilamento(malha, k))}</option>`;
      para += `<option value="${k}"${k === p.para ? ' selected' : ''}>${esc(rotuloFilamento(malha, k))}</option>`;
    }
    let onde = `<option value=""${p.parteIndice == null ? ' selected' : ''}>o modelo todo</option>`;
    todasAsPartes(malha).forEach(({ objeto, parte }, k) => {
      const nome = objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome;
      onde += `<option value="${k}"${k === p.parteIndice ? ' selected' : ''}>${esc(nome)}</option>`;
    });
    campos = `<label><span class="rotulo">Cor</span><select class="seletor-filamento" data-campo="de">${de}</select></label>
      <label><span class="rotulo">por</span><select class="seletor-filamento" data-campo="para">${para}</select></label>
      <label class="largo"><span class="rotulo">em</span><select class="seletor-filamento" data-campo="parteIndice">${onde}</select></label>`;
  } else if (passo.tipo === 'recortar') {
    const opc = (v, t) => `<option value="${v}"${(p.posicao || 'deitada') === v ? ' selected' : ''}>${t}</option>`;
    // receitas de antes da 1.11c3 não têm "linha": seguem a pintura
    const linha = (v, t) => `<option value="${v}"${(p.linha || 'seguir') === v ? ' selected' : ''}>${t}</option>`;
    campos = `<label class="largo"><span class="rotulo">Peça</span><select class="seletor-filamento" data-campo="posicao">${opc('deitada', 'deitada ao lado')}${opc('no-lugar', 'no lugar (montada)')}</select></label>
      <label class="largo"><input type="checkbox" data-campo="completar"${p.completar !== false ? ' checked' : ''}> completar pela cor (lado de trás)</label>
      <label class="largo"><input type="checkbox" data-campo="fecharBuracos"${p.fecharBuracos !== false ? ' checked' : ''}> levar junto as manchas pequenas</label>
      <label class="largo"><span class="rotulo">Linha do corte</span><select class="seletor-filamento" data-campo="linha">${linha('alisar', 'alisar')}${linha('reto', 'reta (num plano)')}${linha('seguir', 'seguir a pintura')}</select></label>
      <label><span class="rotulo">Pode sair da cor (mm)</span><input type="number" class="campo-edicao" data-campo="faixa" min="0.3" max="5" step="0.1" value="${p.faixa ?? 1.5}" inputmode="decimal"></label>`;
  } else if (passo.tipo === 'incrustar') {
    const dir = (v, t) => `<option value="${v}"${(p.direcao || 'normais') === v ? ' selected' : ''}>${t}</option>`;
    const suav = (v, t) => `<option value="${v}"${(Number(p.suavizar) || 0) === v ? ' selected' : ''}>${t}</option>`;
    campos = `<label><span class="rotulo">Profundidade (mm)</span><input type="number" class="campo-edicao" data-campo="profundidade" min="0.4" max="3" step="0.1" value="${p.profundidade ?? 1}" inputmode="decimal"></label>
      <label><span class="rotulo">Borda (mm, + ou −)</span><input type="number" class="campo-edicao" data-campo="borda" min="-1" max="1" step="0.1" value="${p.borda || 0}" inputmode="decimal"></label>
      <label><span class="rotulo">Direção</span><select class="seletor-filamento" data-campo="direcao">${dir('normais', 'pela peça')}${dir('z', 'eixo Z')}${dir('x', 'eixo X')}${dir('y', 'eixo Y')}</select></label>
      <label><span class="rotulo">Suavizar borda</span><select class="seletor-filamento" data-campo="suavizar">${suav(0, 'não')}${suav(1, 'leve')}${suav(2, 'forte')}</select></label>`;
  } else if (passo.tipo === 'cortar') {
    const opc = (v, t) => `<option value="${v}"${(p.posicao || 'deitada') === v ? ' selected' : ''}>${t}</option>`;
    const pino = p.pino || {}, bisc = p.biscoito || {};
    const conector = p.biscoito ? 'biscoito' : p.pino ? 'pino' : 'nenhum';
    const con = (v, t) => `<option value="${v}"${conector === v ? ' selected' : ''}>${t}</option>`;
    campos = `<label class="largo"><span class="rotulo">Partes</span><select class="seletor-filamento" data-campo="posicao">${opc('deitada', 'deitadas pela face cortada')}${opc('no-lugar', 'no lugar (montadas)')}</select></label>
      <label class="largo"><span class="rotulo">Mover ${(p.planos || []).length > 1 ? 'os planos' : 'o plano'} (mm, + ou −)</span><input type="number" class="campo-edicao" data-campo="mover" step="0.1" value="0" inputmode="decimal"></label>
      <label class="largo"><span class="rotulo">Conector</span><select class="seletor-filamento" data-campo="conector">${con('biscoito', 'biscoito em arco')}${con('pino', 'pino')}${con('nenhum', 'nenhum')}</select></label>
      <label class="largo"><span class="rotulo">Comprimento do biscoito (mm, vazio = automático)</span><input type="number" class="campo-edicao" data-campo="biscoito" min="12" max="40" step="1" placeholder="auto" value="${bisc.comprimento > 0 ? bisc.comprimento : ''}" inputmode="decimal"></label>
      <label><span class="rotulo">Ø do pino (mm)</span><input type="number" class="campo-edicao" data-campo="diametro" min="3" max="12" step="0.5" value="${pino.diametro || 5}" inputmode="decimal"></label>
      <label><span class="rotulo">Comprimento (mm)</span><input type="number" class="campo-edicao" data-campo="comprimento" min="6" max="40" step="1" value="${pino.comprimento || 12}" inputmode="decimal"></label>`;
  } else if (passo.tipo === 'escalar') {
    campos = `<label class="largo"><span class="rotulo">Maior medida (mm)</span><input type="number" class="campo-edicao" data-campo="depois" min="1" max="2000" step="1" value="${p.depois || ''}" inputmode="decimal"></label>`;
  } else if (passo.tipo === 'por-de-pe') {
    campos = `<label class="largo"><span class="rotulo">Cortar embaixo (mm)</span><input type="number" class="campo-edicao" data-campo="corte" min="0" max="30" step="0.1" value="${p.corte || 0}" inputmode="decimal"></label>`;
  }
  return `<div class="editor-passo" data-editor="${passo.id}">${campos}
    <div class="editor-botoes"><button type="button" class="botao principal" data-aplicar-edicao>Aplicar</button>
    <button type="button" class="botao discreto" data-cancelar-edicao>Cancelar</button></div></div>`;
}

/** Lê o formulário do editor: os novos parâmetros do passo. */
export function lerEditor(el, passo) {
  const campo = (nome) => el.querySelector(`[data-campo="${nome}"]`);
  if (passo.tipo === 'filamento') return { filamento: Number(campo('filamento').value) };
  if (passo.tipo === 'pintura-trocar') {
    const de = campo('de').value;
    const onde = campo('parteIndice').value;
    return {
      de: de === 'todas' ? 'todas' : Number(de),
      para: Number(campo('para').value),
      parteIndice: onde === '' ? null : Number(onde),
      nome: onde === '' ? null : campo('parteIndice').selectedOptions[0].textContent,
    };
  }
  if (passo.tipo === 'escalar') {
    const v = Number(String(campo('depois').value).replace(',', '.'));
    return { depois: Number.isFinite(v) && v > 0 ? Math.min(2000, Math.max(1, v)) : passo.params.depois };
  }
  if (passo.tipo === 'recortar') {
    return {
      posicao: campo('posicao').value === 'no-lugar' ? 'no-lugar' : 'deitada',
      completar: campo('completar').checked,
      fecharBuracos: campo('fecharBuracos').checked,
      linha: ['alisar', 'reto', 'seguir'].includes(campo('linha').value) ? campo('linha').value : 'seguir',
      faixa: (() => { const v = Number(String(campo('faixa').value).replace(',', '.')); return Number.isFinite(v) ? Math.min(5, Math.max(0.3, v)) : 1.5; })(),
    };
  }
  if (passo.tipo === 'incrustar') {
    const num = (nome, padrao, lo, hi) => { const v = Number(String(campo(nome).value).replace(',', '.')); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : padrao; };
    return {
      profundidade: num('profundidade', passo.params.profundidade ?? 1, 0.4, 3),
      borda: num('borda', passo.params.borda || 0, -1, 1),
      direcao: campo('direcao').value,
      suavizar: Number(campo('suavizar').value) || 0,
    };
  }
  if (passo.tipo === 'cortar') {
    const num = (nome, padrao) => { const v = Number(String(campo(nome).value).replace(',', '.')); return Number.isFinite(v) ? v : padrao; };
    const d = num('mover', 0);
    const p = passo.params;
    const conector = campo('conector').value;
    const planos = (p.planos || []).map((pl) => {
      const l = Math.hypot(...pl.normal) || 1;
      return { origem: pl.origem.map((x, e) => x + (pl.normal[e] / l) * d), normal: [...pl.normal] };
    });
    // "em Z = 40 mm" acompanha o plano
    const nome = d && p.nome ? p.nome.replace(/([XYZ]) = (-?[\d.,]+) mm/, (_, e, v) => `${e} = ${(Number(v.replace(/\./g, '').replace(',', '.')) + d).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`) : p.nome;
    const antes = p.biscoito ? 'biscoito' : p.pino ? 'pino' : 'nenhum';
    return {
      planos,
      nome,
      // trocou o tipo de conector: os postos à mão (painel de conectores) saem
      ...(conector !== antes ? { conectores: undefined } : {}),
      posicao: campo('posicao').value === 'no-lugar' ? 'no-lugar' : 'deitada',
      biscoito: conector === 'biscoito' ? { ...(p.biscoito || {}), comprimento: String(campo('biscoito').value).trim() === '' ? 'auto' : Math.min(40, Math.max(12, num('biscoito', 30))) } : null,
      pino: conector === 'pino' ? { ...(p.pino || {}), diametro: Math.min(12, Math.max(3, num('diametro', 5))), comprimento: Math.min(40, Math.max(6, num('comprimento', 12))), quantos: (p.pino && p.pino.quantos) || 'auto' } : null,
    };
  }
  if (passo.tipo === 'por-de-pe') {
    const v = Number(String(campo('corte').value).replace(',', '.'));
    return { corte: Number.isFinite(v) ? Math.min(30, Math.max(0, v)) : passo.params.corte };
  }
  return {};
}
