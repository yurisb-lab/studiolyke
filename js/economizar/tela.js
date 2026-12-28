// O HTML do resultado: a conta de hoje e a de depois, e um cartão por sugestão.

import { esc, gramas, tempo, textoDoGanho } from './textos.js';

const conta = (titulo, c, classe = '') => `<div class="conta ${classe}"><h3>${titulo}</h3><p class="numero">${gramas(c.gramas)}</p><p class="numero-tempo">${tempo(c.minutos)}</p></div>`;

export function htmlResumo({ nome, foto, hoje, depois, feitas }) {
  const partes = [['Peças', hoje.pecas], ['Purga', hoje.purga], ['Torre', hoje.torre]].filter(([, g]) => g >= 0.05);
  const ganho = { gramas: hoje.gramas - depois.gramas, minutos: hoje.minutos - depois.minutos };
  return `<div class="cabeca-arquivo">${foto ? `<img src="${foto}" alt="" width="72" height="72">` : ''}<div><h2 id="nome-arquivo">${esc(nome)}</h2>
    ${partes.length > 1 ? `<p class="dica" id="partes-gasto">${partes.map(([n, g]) => `${n}: ${gramas(g)}`).join(' · ')}${hoje.trocas ? ` · ${hoje.trocas} trocas de cor` : ''}</p>` : ''}</div></div>
    <div class="contas">${conta('Hoje', hoje)}${conta('Com as mudanças', depois, 'depois')}</div>
    <p class="ganho-total" id="ganho-total">${feitas.length ? `${feitas.length === 1 ? '1 mudança' : `${feitas.length} mudanças`}: ${textoDoGanho(ganho)}.` : 'Nenhuma mudança escolhida.'}</p>
    <p class="dica">Estimativa do app, para comparar. O número certo aparece no Bambu Studio depois de fatiar.</p>`;
}

const cartao = (s) => `<li class="mudanca ${s.tipo}" data-id="${s.id}">
  <label class="marcar"><input type="checkbox" value="${s.id}"${s.recomendada ? ' checked' : ''}${s.travada ? ' disabled' : ''}>
  <span class="mudanca-topo"><strong>${s.titulo}: ${esc(s.de)} <span aria-hidden="true">→</span><span class="so-leitor"> para </span> ${esc(s.para)}</strong>
  <span class="ganho">${textoDoGanho(s.ganho)}</span></span></label>
  <dl><dt>Por que é melhor</dt><dd>${esc(s.porque)}</dd><dt>O que pode acontecer</dt><dd>${esc(s.acontece)}</dd>
  <dt>Qualidade</dt><dd>${esc(s.qualidade)}</dd><dt>Resistência</dt><dd>${esc(s.resistencia)}</dd></dl></li>`;

const GRUPOS = [
  ['Regra da casa', '', (s) => s.tipo === 'regra'],
  ['Para aguentar força', 'Gasta mais filamento, mas é o que segura a peça.', (s) => s.tipo === 'reforco'],
  ['Vale a pena', '', (s) => s.tipo === 'economia' && s.recomendada],
  ['Você decide', 'Também poupa, mas mexe na aparência ou tem algum risco.', (s) => s.tipo === 'economia' && !s.recomendada],
];

export function htmlSugestoes(sugestoes) {
  const grupos = GRUPOS.map(([titulo, dica, serve]) => {
    const l = sugestoes.filter(serve);
    return l.length ? `<section class="grupo"><h2>${titulo}</h2>${dica ? `<p class="dica">${dica}</p>` : ''}<ul class="mudancas">${l.map(cartao).join('')}</ul></section>` : '';
  }).join('');
  const boas = sugestoes.some((s) => s.recomendada);
  return `${boas ? '' : '<p class="ja-bom" id="ja-bom"><strong>Este arquivo já está econômico para este uso.</strong> Não há mudança que valha a pena sem abrir mão de alguma coisa.</p>'}${grupos}`;
}

/** Depois de gravar: o que foi mudado, para conferir no Bambu. */
export const htmlPronto = (nome, feitas) => `<h2>Arquivo novo pronto</h2><p><strong>${esc(nome)}</strong> foi baixado. O original continua igual.</p>
  <ul>${feitas.map((s) => `<li>${s.titulo}: de ${esc(s.de)} para <strong>${esc(s.para)}</strong></li>`).join('')}</ul>
  <p>Abra no Bambu Studio e fatie para ver os gramas e o tempo de verdade.</p><button type="button" class="botao" data-acao="copiar">Copiar resumo</button>`;

export const htmlDicas = (l) => (l.length ? `<section class="grupo"><h2>Bom saber</h2><ul class="dicas">${l.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>` : '');
