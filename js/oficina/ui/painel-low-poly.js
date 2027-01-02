// Painel "Low poly" (fase 4, item 5): o estilo, quantas facetas, as cores e o botão de ver.
// Mora no lugar do painel do Corte, como o Deixar oco.

import { icone } from '../../base/ui/icones.js';
import { LOW_POLY } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (x) => Math.round(x).toLocaleString('pt-BR');
const chips = (id, opcoes, valor, nome, jeito = '') => `<div class="colocar-jeito${jeito}" role="radiogroup" aria-label="${nome}">${opcoes.map(([v, t, dica]) => `<button type="button" class="chip-sel${v === valor ? ' ativo' : ''}" role="radio" aria-checked="${v === valor}" data-lowpoly-escolha="${id}" data-valor="${v}" title="${esc(dica)}">${t}</button>`).join('')}</div>`;

/** "600 facetas, antes eram 146.196 triângulos". */
export const textoDasFacetas = (r, estilo) => (estilo === 'aramado' ? `${n0(r.hastes)} hastes` : `${n0(r.facetas)} facetas, antes eram ${n0(r.antes)} triângulos`);

/** @param {{ lowpoly: object (estado.lowpoly), pecas: [[i, nome]], filamentos: [{ n, rotulo }], corDe }} d */
export function htmlLowPoly({ lowpoly: s, pecas, filamentos, corDe }) {
  const editando = s.editando != null, r = s.previa, arame = s.estilo === 'aramado';
  const escolher = (i, rotulo) => `<label class="campo-linha"><span>${rotulo}</span><span class="bolinha" style="background:${esc(corDe(s.filamentos[i]))}"></span><select class="seletor-filamento" data-lowpoly-filamento="${i}">${filamentos.map((f) => `<option value="${f.n}"${f.n === s.filamentos[i] ? ' selected' : ''}>Filamento ${esc(f.rotulo)}</option>`).join('')}</select></label>`;
  const varias = s.cores === 'degrade' || s.cores === 'mosaico', nomes = s.cores === 'degrade' ? ['Embaixo', ...Array.from({ length: s.quantas - 2 }, () => 'No meio'), 'Em cima'] : Array.from({ length: s.quantas }, (_, i) => `Cor ${i + 1}`);
  return `
    <p class="dica">${editando ? 'Mude o que quiser e guarde. O app refaz a peça.' : 'A peça vira poucas faces planas e fica do mesmo tamanho. Faça antes de dividir: furo e encaixe também viram facetas.'}</p>
    ${!editando && pecas.length > 1 ? `<label class="campo-linha"><span>Peça</span><select data-lowpoly-peca class="seletor-filamento"><option value="-1"${s.objeto < 0 ? ' selected' : ''}>Todas (${pecas.length})</option>${pecas.map(([i, n]) => `<option value="${i}"${i === s.objeto ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
    ${chips('estilo', [['classico', 'Clássico', 'Faces grandes no liso e pequenas no detalhe'], ['iguais', 'Triângulos iguais', 'Triângulos do mesmo tamanho na peça toda'], ['cristal', 'Cristal', 'Faces compridas em pé, como pedra lapidada'], ['aramado', 'Aramado', 'Só as quinas, em hastes redondas']], s.estilo, 'Estilo', ' em-dois')}
    <div class="campo-linha"><span>Facetas</span></div>
    ${chips('facetas', LOW_POLY.prontos.map(([, t, n]) => [n, t, `${n0(n)} facetas`]), s.facetas, 'Quantas facetas')}
    <label class="campo-linha"><span>Outro número</span><span class="campo-mm"><input type="number" data-lowpoly-facetas min="${LOW_POLY.limites[0]}" max="${arame ? LOW_POLY.arameMaximo : LOW_POLY.limites[1]}" step="50" value="${s.facetas}" inputmode="numeric" aria-label="Quantas facetas"></span></label>
    ${arame ? `<label class="campo-linha"><span>Haste</span><span class="campo-mm"><input type="number" data-lowpoly-haste min="${LOW_POLY.hastes[0]}" max="${LOW_POLY.hastes[1]}" step="0.2" value="${s.haste}" inputmode="decimal" aria-label="Grossura da haste, em mm"><span>mm</span></span></label>${escolher(0, 'Cor')}` : `
    <div class="campo-linha"><span>Cores</span></div>
    ${chips('cores', [['peca', 'Da peça', 'As cores que a peça já tem, trocando na quina'], ['degrade', 'Degradê', 'Uma cor embaixo, passando para outra em cima'], ['mosaico', 'Mosaico', 'Cores misturadas, sem repetir a da faceta vizinha'], ['uma', 'Uma só', 'A peça toda num filamento']], s.cores, 'Cores', ' em-dois')}
    ${varias ? `<div class="campo-linha"><span>Quantas cores</span></div>${chips('quantas', [2, 3, 4].map((n) => [n, String(n), `${n} cores`]), s.quantas, 'Quantas cores')}${nomes.map((n, i) => escolher(i, n)).join('')}` : s.cores === 'uma' ? escolher(0, 'Cor') : ''}
    ${s.marcados ? `<p class="dica" id="lowpoly-marcado">O que está marcado com a varinha fica como é (${n0(s.marcados)} triângulos).</p>` : editando ? '' : '<p class="dica">Quer guardar um detalhe, como o rosto? Marque com a varinha antes de abrir o Low poly.</p>'}`}
    <p class="aviso-corte" role="status"${s.aviso ? '' : ' hidden'}>${esc(s.aviso || '')}</p>
    ${r ? `<p class="oco-resumo" id="lowpoly-resumo" role="status"><strong>${textoDasFacetas(r, s.estilo)}</strong></p>${r.avisos.map((a) => `<p class="dica">${esc(a)}</p>`).join('')}` : ''}
    <div class="pe-painel">
    ${!r && !editando ? `<button type="button" class="botao principal" data-lowpoly-ver>${icone('lowpoly')}Ver como fica</button>` : ''}
    <button type="button" class="botao${r || editando ? ' principal' : ''}" data-lowpoly-fazer>${r || editando ? icone('lowpoly') : ''}${editando ? 'Guardar as mudanças' : 'Fazer low poly'}</button>
    <button type="button" class="botao discreto" data-lowpoly-sair>${editando ? 'Cancelar' : 'Fechar'}</button>
    </div>`;
}

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraLowPoly(s) {
  return `<span class="conta-sel${s.previa ? '' : ' vazia'}">${n0(s.facetas)} facetas</span>
    ${s.previa || s.editando != null ? '' : '<button type="button" class="chip-sel" data-lowpoly-ver>Ver</button>'}
    <button type="button" class="chip-sel" data-lowpoly-opcoes>Opções</button>
    <button type="button" class="chip-sel ativo" data-lowpoly-fazer>${s.editando != null ? 'Guardar' : 'Fazer'}</button>
    <button type="button" class="chip-sel" data-lowpoly-sair aria-label="Sair">✕</button>`;
}
