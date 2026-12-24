// Pedaços que os painéis da aba Criar usam: campo com medida, lista de escolha, botões lado a
// lado e avisos. Só texto HTML.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const mm = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false });

/** nome: o fim do atributo data-criar-…; ou diga o atributo inteiro. */
export const segmentos = (nome, opcoes, atual, rotulo, atributo = `data-criar-${nome}`) => `<div class="segmentos pequenos" role="group" aria-label="${rotulo}">${opcoes.map(([v, t, dica]) => `<button type="button" class="segmento${String(v) === String(atual) ? ' ativo' : ''}" ${atributo}="${v}" aria-pressed="${String(v) === String(atual)}"${dica ? ` title="${esc(dica)}"` : ''}>${t}</button>`).join('')}</div>`;
export const campo = (atributo, nome, v, unidade = 'mm') => `<label class="campo-linha criar-campo"><span>${nome}</span><span class="campo-mm"><input type="text" inputmode="decimal" autocomplete="off" ${atributo} value="${mm(v)}" aria-label="${nome}${unidade ? `, em ${unidade}` : ''}">${unidade ? ` ${unidade}` : ''}</span></label>`;
export const lista = (atributo, nome, opcoes, atual) => `<label class="campo-linha"><span>${nome}</span><select class="seletor-filamento" ${atributo}>${opcoes.map(([v, t]) => `<option value="${v}"${String(v) === String(atual) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
export const avisos = (l) => (l && l.length ? `<ul class="avisos-corte">${l.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '');
