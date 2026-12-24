// Painel "Corte curvo": riscar, conferir na peça e cortar. Mora no lugar do painel do Corte,
// como o Texto e a Argola.

import { icone } from '../../base/ui/icones.js';

const chip = (nome, v, atual, texto, dica) => `<button type="button" class="chip-sel${v === atual ? ' ativo' : ''}" role="radio" aria-checked="${v === atual}" data-riscar-${nome}="${v}" title="${dica}">${texto}</button>`;

/** @param {{ riscar: object (estado.riscar), podeRiscar: boolean }} d */
export function htmlRiscar({ riscar: s, podeRiscar }) {
  const editando = s.editando != null;
  const passo = editando ? 'Mude os pinos ou o jeito de sair e guarde.'
    : s.riscando ? '<strong>Risque por cima da peça</strong>, de um lado ao outro, começando e terminando fora dela. O corte segue reto para dentro da tela, então deixe a peça na vista certa antes.'
      : 'Gire a peça e confira a linha por trás. Se não ficou boa, risque de novo.';
  return `
    <p class="dica">${passo}</p>
    <div class="campo-linha"><span>Pinos</span></div>
    <div class="colocar-jeito" role="radiogroup" aria-label="Pinos">
      ${chip('pinos', 'auto', s.pinos, 'Automático', 'Dois pinos bem separados, ou um se só couber um')}
      ${chip('pinos', '1', s.pinos, '1 pino', 'Um pino no meio')}
      ${chip('pinos', 'nada', s.pinos, 'Só cola', 'Sem pino: a curva guia o encaixe')}</div>
    <div class="campo-linha"><span>Depois de cortar</span></div>
    <div class="colocar-jeito" role="radiogroup" aria-label="Depois de cortar">
      ${chip('posicao', 'deitada', s.posicao, 'Deitar', 'Cada parte deitada no jeito mais firme')}
      ${chip('posicao', 'no-lugar', s.posicao, 'No lugar', 'As partes ficam onde estão')}</div>
    <p class="aviso-corte" id="riscar-aviso" role="status"${s.aviso ? '' : ' hidden'}>${s.aviso}</p>
    <div class="pe-painel">
    <button type="button" class="botao principal" data-riscar-fazer${s.corte || editando ? '' : ' disabled'}>${icone('curva')}${editando ? 'Guardar as mudanças' : 'Cortar na linha'}</button>
    ${podeRiscar ? `<button type="button" class="botao" data-riscar-de-novo>${s.riscando ? 'Mexer na vista' : 'Riscar de novo'}</button>` : ''}
    <button type="button" class="botao discreto" data-riscar-sair>${editando ? 'Cancelar' : 'Fechar'}</button>
    </div>`;
}

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraRiscar(s) {
  const dica = s.riscando ? 'risque na peça' : s.corte ? 'confira a linha' : 'gire a peça';
  return `<span class="conta-sel${s.corte ? '' : ' vazia'}">${dica}</span>
    <button type="button" class="chip-sel" data-riscar-de-novo>${s.riscando ? 'Mexer na vista' : s.corte ? 'De novo' : 'Riscar'}</button>
    <button type="button" class="chip-sel" data-riscar-opcoes>Opções</button>
    <button type="button" class="chip-sel ativo" data-riscar-fazer${s.corte ? '' : ' disabled'}>Cortar</button>
    <button type="button" class="chip-sel" data-riscar-sair aria-label="Sair">✕</button>`;
}
