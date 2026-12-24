// Painel "Deixar oco" (7.6): a parede, as nervuras, o furo e o botão de ver por dentro.
// Mora no lugar do painel do Corte, como o Texto e as Cabeças.

import { icone } from '../../base/ui/icones.js';
import { OCO } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const chip = (nome, v, atual, texto, dica) => `<button type="button" class="chip-sel${v === atual ? ' ativo' : ''}" role="radio" aria-checked="${v === atual}" data-oco-${nome}="${v}" title="${dica}">${texto}</button>`;

/** "Vão de 29 cm³ (41 % da peça), 1 furo embaixo". */
export const textoDoVao = (r) => `Vão de ${n1(r.volume / 1000)} cm³ (${Math.round((100 * r.volume) / Math.max(1, r.peca))} % da peça)${r.furos ? `, ${r.furos === 1 ? '1 furo' : `${r.furos} furos`} embaixo` : ''}`;

/** @param {{ oco: object (estado.oco), pecas: string[] }} d */
export function htmlOco({ oco: s, pecas }) {
  const editando = s.editando != null, r = s.previa, uma = s.objetos.length === 1 ? s.objetos[0] : -1;
  const qual = !editando && pecas.length > 1 ? `<label class="campo-linha"><span>Peça</span><select data-oco-peca class="seletor-filamento">
      <option value="todas"${uma < 0 ? ' selected' : ''}>Todas (${pecas.length})</option>${pecas.map((n, i) => `<option value="${i}"${i === uma ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : '';
  return `
    <p class="dica">${editando ? 'Mude as medidas e guarde. O app refaz a peça.' : 'O miolo sai e fica só a parede. O teto de dentro sobe em 45°, então não precisa de suporte.'}</p>
    ${qual}
    <label class="campo-linha"><span>Parede</span><span class="campo-mm"><input type="number" data-oco-parede min="${OCO.paredes[0]}" max="${OCO.paredes[1]}" step="0.2" value="${s.parede}" inputmode="decimal" aria-label="Parede, em mm"> mm</span></label>
    <label class="interruptor"><input type="checkbox" data-oco-nervuras${s.nervuras ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Nervuras por dentro, a cada ${OCO.espaco} mm</span></label>
    <div class="campo-linha"><span>Furo embaixo</span></div>
    <div class="colocar-jeito" role="radiogroup" aria-label="Furo embaixo">
      ${chip('furo', 0, s.furo, 'Sem', 'O vão fica fechado')}
      ${chip('furo', 3, s.furo, '3 mm', 'Só para sair o ar')}
      ${chip('furo', 5, s.furo, '5 mm', 'Para sair o ar ou passar um fio')}
      ${chip('furo', 12, s.furo, '12 mm', 'Para pôr areia, peso ou uma luz de LED')}</div>
    <p class="aviso-corte" role="status"${s.aviso ? '' : ' hidden'}>${esc(s.aviso || '')}</p>
    ${r ? `<p class="oco-resumo" id="oco-resumo" role="status"><strong>${textoDoVao(r)}</strong></p>${r.avisos.map((a) => `<p class="dica">${esc(a)}</p>`).join('')}` : ''}
    <details class="mais-opcoes"><summary>Quando vale a pena</summary>
    <p class="dica">O Bambu já imprime o miolo ralo (15 %). Oco compensa em peça grande, com preenchimento alto, ou para pôr luz ou peso dentro. Em peça pequena, a parede de dentro pode gastar mais do que o miolo.</p></details>
    <div class="pe-painel">
    ${!r && !editando ? `<button type="button" class="botao principal" data-oco-ver>${icone('oco')}Ver por dentro</button>` : ''}
    <button type="button" class="botao${r || editando ? ' principal' : ''}" data-oco-fazer>${r || editando ? icone('oco') : ''}${editando ? 'Guardar as mudanças' : 'Deixar oco'}</button>
    <button type="button" class="botao discreto" data-oco-sair>${editando ? 'Cancelar' : 'Fechar'}</button>
    </div>`;
}

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraOco(s) {
  return `<span class="conta-sel${s.previa ? '' : ' vazia'}">parede ${n1(s.parede)} mm</span>
    ${s.previa || s.editando != null ? '' : '<button type="button" class="chip-sel" data-oco-ver>Ver</button>'}
    <button type="button" class="chip-sel" data-oco-opcoes>Opções</button>
    <button type="button" class="chip-sel ativo" data-oco-fazer>${s.editando != null ? 'Guardar' : 'Deixar oco'}</button>
    <button type="button" class="chip-sel" data-oco-sair aria-label="Sair">✕</button>`;
}
