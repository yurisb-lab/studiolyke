// Painéis "Texto", "Argola" e "Carimbo": o que pôr na peça, o tamanho e como fica. Mora no lugar do
// painel do Corte, como a Marchetaria.

import { icone } from '../../base/ui/icones.js';
import { FONTES, NOMES_ESTILO } from '../../base/fontes.js';
import { TEXTO, ARGOLA, CARIMBO, PAREDE } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmCampo = (id, valor, min, max, passo, titulo = '', unidade = 'mm') => `<span class="campo-mm"><input type="number" data-colocar="${id}" min="${min}" max="${max}" step="${passo}" value="${valor}" inputmode="decimal"${titulo ? ` aria-label="${titulo}"` : ''}><span>${unidade}</span></span>`;
const lista = (id, itens, valor) => `<select data-colocar="${id}" class="seletor-filamento">${itens.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(valor) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

const fontes = (valor) => `<select data-colocar="fonte" class="seletor-filamento">${Object.entries(NOMES_ESTILO).map(([e, nome]) => `<optgroup label="${esc(nome)}">${FONTES.filter((f) => f.estilo === e).map((f) => `<option value="${f.id}"${f.id === valor ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</optgroup>`).join('')}</select>`;

const duas = (id, opcoes, valor, nome) => `<div class="colocar-jeito" role="radiogroup" aria-label="${nome}">${opcoes.map(([v, t, dica]) => `<button type="button" class="chip-sel${v === valor ? ' ativo' : ''}" role="radio" aria-checked="${v === valor}" data-colocar-escolha="${id}" data-valor="${v}" title="${esc(dica)}">${t}</button>`).join('')}</div>`;

const giro = (valor) => `<div class="campo-linha"><span>Giro</span>
      <button type="button" class="chip-sel" data-colocar-girar="90" aria-label="Girar 90 graus para a esquerda">↺ 90°</button>
      <button type="button" class="chip-sel" data-colocar-girar="-90" aria-label="Girar 90 graus para a direita">↻ 90°</button>
      ${mmCampo('giro', valor, -180, 180, 1, 'Giro em graus', '°')}</div>`;

/** @param {{ colocar: object (estado.colocar), filamentos: [{ n, rotulo }], corDe }} s */
export function htmlColocar({ colocar: s, filamentos, corDe }) {
  const o = s.opcoes[s.modo];
  const cor = (rotulo, semCor) => `<label class="campo-linha"><span>${rotulo}</span><span class="bolinha" style="background:${esc(corDe(o.filamento))}"></span>${lista('filamento', [...(semCor ? [[0, semCor]] : []), ...filamentos.map((f) => [f.n, `Filamento ${f.rotulo}`])], o.filamento)}</label>`;
  const corpo = {
    texto: () => `
    <label class="campo-linha"><span>Texto</span><input type="text" class="campo-escrever" data-colocar="texto" maxlength="40" value="${esc(o.texto)}" placeholder="Ex.: Yuri" autocomplete="off" enterkeyhint="done"></label>
    <label class="campo-linha"><span>Letra</span>${fontes(o.fonte)}</label>
    <label class="campo-linha"><span>Altura</span>${mmCampo('altura', o.altura, TEXTO.alturaMin, TEXTO.alturaMax, 0.5, 'Altura da letra maiúscula')}</label>
    ${giro(o.giro)}
    ${duas('jeito', [['saltado', 'Saltado', 'As letras saem para fora da peça'], ['gravado', 'Gravado', 'As letras entram na peça']], o.jeito, 'Jeito do texto')}
    <label class="campo-linha"><span>${o.jeito === 'gravado' ? 'Entra' : 'Salta'}</span>${mmCampo(o.jeito === 'gravado' ? 'fundo' : 'relevo', o.jeito === 'gravado' ? o.fundo : o.relevo, TEXTO.relevoMin, TEXTO.relevoMax, 0.1)}</label>
    ${cor(o.jeito === 'gravado' ? 'Cor do fundo' : 'Cor', 'a da peça')}`,
    argola: () => `
    ${duas('jeito', [['argola', 'Argola', 'Nasce da peça, para pendurar'], ['furo', 'Furo', 'Fura a peça de um lado ao outro']], o.jeito, 'Argola ou furo')}
    <label class="campo-linha"><span>Furo de</span>${mmCampo('furo', o.furo, ARGOLA.furoMin, ARGOLA.furoMax, 0.5)}</label>
    ${o.jeito === 'furo' ? '' : `<label class="campo-linha"><span>Parede em volta</span>${mmCampo('parede', o.parede, PAREDE, ARGOLA.paredeMax, 0.2)}</label>
    <label class="campo-linha"><span>Grossura</span>${mmCampo('espessura', o.espessura, ARGOLA.espessuraMin, ARGOLA.espessuraMax, 0.5)}</label>
    ${giro(o.giro)}
    ${cor('Cor', 'a da peça')}`}`,
    carimbo: () => `
    <label class="campo-linha"><span>Nome</span><input type="text" class="campo-escrever" data-colocar="nome" maxlength="40" value="${esc(o.nome)}" autocomplete="off" enterkeyhint="done"></label>
    <label class="campo-linha"><span>2ª linha</span><input type="text" class="campo-escrever" data-colocar="contato" maxlength="40" value="${esc(o.contato)}" placeholder="WhatsApp (se quiser)" autocomplete="off" enterkeyhint="done"></label>
    <label class="campo-linha"><span>Letra</span>${fontes(o.fonte)}</label>
    <label class="campo-linha"><span>Altura até</span>${mmCampo('altura', o.altura, CARIMBO.alturaMin, CARIMBO.alturaMax, 0.5, 'Maior altura da letra')}</label>
    <label class="campo-linha"><span>Entra</span>${mmCampo('fundo', o.fundo, 0.2, 1, 0.1)}</label>`,
  }[s.modo]();
  return `
    <p class="dica">${comecos[s.modo]}</p>
    ${corpo}`;
}

const comecos = { texto: 'O texto sai colado na peça e acompanha a curva dela. Toque em outro ponto para mudar o lugar.', argola: 'Toque onde o cordão vai passar. A argola nasce da peça; o furo atravessa e deixa 1,2 mm de parede.', carimbo: 'O nome fica gravado embaixo da peça. O app acha o lugar e usa o maior tamanho que couber. O que você escrever fica guardado para as próximas peças.' };
const botoes = { texto: 'Pôr o texto', argola: 'Pôr na peça', carimbo: 'Carimbar' };

/** Aviso e botões: ficam no lugar enquanto as opções mudam (o clique não se perde). */
export const htmlFimColocar = (s) => `
    <p class="aviso-corte" id="colocar-aviso" role="status" hidden></p>
    <button type="button" class="botao" data-colocar-caber hidden>Diminuir até caber</button>
    <div class="pe-painel">
    <button type="button" class="botao principal" data-colocar-fazer disabled>${icone(s.modo)}${s.editando != null ? 'Guardar as mudanças' : botoes[s.modo]}</button>
    <button type="button" class="botao discreto" data-colocar-sair>${s.editando != null ? 'Cancelar' : 'Fechar'}</button>
    </div>`;

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraColocar(s) {
  const dica = !s.ponto ? (s.modo === 'carimbo' ? 'sem lugar' : 'toque na peça') : s.situacao === 'pronto' ? 'veja na peça' : s.situacao === 'vazio' ? 'escreva o texto' : 'não coube';
  return `<span class="conta-sel${s.situacao === 'pronto' ? '' : ' vazia'}">${dica}</span>
    ${s.modo === 'carimbo' ? '' : `<button type="button" class="chip-sel" data-colocar-girar="90" aria-label="Girar 90 graus"${s.ponto ? '' : ' disabled'}>↺</button>`}
    <button type="button" class="chip-sel" data-colocar-opcoes>Opções</button>
    <button type="button" class="chip-sel ativo" data-colocar-fazer${s.situacao === 'pronto' ? '' : ' disabled'}>Pôr</button>
    <button type="button" class="chip-sel" data-colocar-sair aria-label="Sair">✕</button>`;
}
