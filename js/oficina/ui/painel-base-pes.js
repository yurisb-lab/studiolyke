// Painel "Base para os pés" (3.6): o formato, o tamanho, como o pé se prende, o nome e as cores.
// Mora no lugar do painel do Corte, como o Deixar oco.

import { icone } from '../../base/ui/icones.js';
import { FONTES, NOMES_ESTILO } from '../../base/fontes.js';
import { FORMATOS_DA_BASE } from '../nucleo/base-pes.js';
import { BASE_PES } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const chips = (id, opcoes, valor, nome) => `<div class="colocar-jeito${opcoes.length > 4 ? ' em-tres' : ''}" role="radiogroup" aria-label="${nome}">${opcoes.map(([v, t, dica]) => `<button type="button" class="chip-sel${v === valor ? ' ativo' : ''}" role="radio" aria-checked="${v === valor}" data-base-escolha="${id}" data-valor="${v}" title="${esc(dica)}">${t}</button>`).join('')}</div>`;
const lista = (id, itens, valor) => `<select data-base="${id}" class="seletor-filamento">${itens.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(valor) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const campo = (id, valor, [min, max], passo, nome, vazio = '') => `<span class="campo-mm"><input type="number" data-base="${id}" min="${min}" max="${max}" step="${passo}" value="${valor}"${vazio ? ` placeholder="${vazio}"` : ''} inputmode="decimal" aria-label="${nome}"><span>mm</span></span>`;

/** "Base redonda de 62 mm. Aguenta 18° sem tombar (sem ela, 3°)". */
export function resumoDaBase(r) {
  const nome = (FORMATOS_DA_BASE.find((f) => f.id === r.formato) || FORMATOS_DA_BASE[0]).nome.toLowerCase(), graus = (x) => `${Math.max(0, Math.round(x))}°`;
  const medida = Math.abs(r.largura - r.fundo) < 1 ? `${n1(r.largura)} mm` : `${n1(r.largura)} × ${n1(r.fundo)} mm`;
  return `Base ${nome === 'escudo' ? 'em escudo' : nome} de ${medida}. Inclina até ${graus(r.depois)} sem tombar${r.antes > 0 ? ` (sem a base, ${graus(r.antes)})` : ' (sem a base, tomba)'}.`;
}
export const comoPrende = (r) => (r.encaixe === 'pe' ? `O pé entra ${n1(r.entra)} mm num rebaixo do formato dele.` : r.encaixe === 'fio' ? `O pé é fino: prende com um pedaço de filamento de ${n1(r.comprimento)} mm${r.pinos > 1 ? ' em cada pé' : ''}.` : `Prende com ${r.pinos > 1 ? `${r.pinos} pinos` : 'um pino'} de ${n1(r.D)} mm, que ${r.pinos > 1 ? 'saem soltos' : 'sai solto'} na placa.`);

/** @param {{ base: object (estado.base), pecas: [[i, nome]], filamentos: [{ n, rotulo }], corDe }} d */
export function htmlBase({ base: s, pecas, filamentos, corDe }) {
  const editando = s.editando != null, r = s.previa, cor = (id, rotulo) => `<label class="campo-linha"><span>${rotulo}</span><span class="bolinha" style="background:${esc(corDe(s[id]))}"></span>${lista(id, filamentos.map((f) => [f.n, `Filamento ${f.rotulo}`]), s[id])}</label>`;
  return `
    <p class="dica">${editando ? 'Mude o que quiser e guarde. O app refaz a base.' : 'A base é uma peça à parte, com o rebaixo no formato do pé. Se não der tamanho, o app usa o menor que não deixa tombar.'}</p>
    ${!editando && pecas.length > 1 ? `<label class="campo-linha"><span>Peça</span>${lista('objeto', pecas, s.objeto)}</label>` : ''}
    ${chips('formato', FORMATOS_DA_BASE.map((f) => [f.id, f.nome, f.id === 'escudo' ? 'Reta atrás, com a ponta na frente' : `Base ${f.nome.toLowerCase()}`]), s.formato, 'Formato da base')}
    <label class="campo-linha"><span>Largura</span>${campo('largura', s.largura || '', [20, BASE_PES.maior], 1, 'Largura da base, em mm (vazio: o app escolhe)', r && !s.largura ? n1(r.largura) : 'auto')}</label>
    <label class="campo-linha"><span>Grossura</span>${campo('espessura', s.espessura, BASE_PES.espessuras, 0.5, 'Grossura da base, em mm')}</label>
    <div class="campo-linha"><span>Prende com</span></div>
    ${chips('encaixe', [['auto', 'Automático', 'O rebaixo do pé; se ele for pequeno demais, pino'], ['pe', 'Rebaixo', 'O pé entra num rebaixo do formato dele'], ['pino', 'Pino', 'Um pino solto entra no pé e na base']], s.encaixe, 'Como o pé se prende')}
    <label class="campo-linha"><span>Nome</span><input type="text" class="campo-escrever" data-base="texto" maxlength="40" value="${esc(s.texto)}" placeholder="Se quiser" autocomplete="off" enterkeyhint="done"></label>
    ${s.texto.trim() ? `<label class="campo-linha"><span>Letra</span><select data-base="fonte" class="seletor-filamento">${Object.entries(NOMES_ESTILO).map(([e, nome]) => `<optgroup label="${esc(nome)}">${FONTES.filter((f) => f.estilo === e).map((f) => `<option value="${f.id}"${f.id === s.fonte ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label class="campo-linha"><span>Altura</span>${campo('altura', s.altura, BASE_PES.alturas, 0.5, 'Altura da letra maiúscula, em mm')}</label>` : ''}
    ${cor('filamento', 'Cor')}
    ${s.texto.trim() ? cor('corNome', 'Cor do nome') : ''}
    <p class="aviso-corte" role="status"${s.aviso ? '' : ' hidden'}>${esc(s.aviso || '')}</p>
    ${r ? `<p class="oco-resumo" id="base-resumo" role="status"><strong>${resumoDaBase(r)}</strong></p><p class="dica">${comoPrende(r)}</p>${r.avisos.map((a) => `<p class="aviso-corte">${esc(a)}</p>`).join('')}` : ''}
    <div class="pe-painel">
    ${!r && !editando ? `<button type="button" class="botao principal" data-base-ver>${icone('base')}Ver a base</button>` : ''}
    <button type="button" class="botao${r || editando ? ' principal' : ''}" data-base-fazer>${r || editando ? icone('base') : ''}${editando ? 'Guardar as mudanças' : 'Fazer a base'}</button>
    <button type="button" class="botao discreto" data-base-sair>${editando ? 'Cancelar' : 'Fechar'}</button>
    </div>`;
}

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraBase(s) {
  return `<span class="conta-sel${s.previa ? '' : ' vazia'}">${s.previa ? `base de ${n1(s.previa.largura)} mm` : 'veja na peça'}</span>
    ${s.previa || s.editando != null ? '' : '<button type="button" class="chip-sel" data-base-ver>Ver</button>'}
    <button type="button" class="chip-sel" data-base-opcoes>Opções</button>
    <button type="button" class="chip-sel ativo" data-base-fazer>${s.editando != null ? 'Guardar' : 'Fazer'}</button>
    <button type="button" class="chip-sel" data-base-sair aria-label="Sair">✕</button>`;
}
