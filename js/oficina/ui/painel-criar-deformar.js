// Painel da aba Criar, quinta parte: torcer, afinar e dobrar (C9c) e treliça na peça (C9d). Só
// desenha; quem faz é js/oficina/secoes/criar-deformar.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { icone } from '../../base/ui/icones.js';
import { LADOS_DA_DOBRA } from '../../base/deformar.js';
import { avisos, campo, esc, lista } from './pecas-do-painel.js';

export function htmlDeformar(d) {
  return `
    <p class="dica">A base fica parada e a peça muda aos poucos até o topo. ${d.quem || d.editando ? '' : 'Escolha uma peça.'}</p>
    <div class="criar-medidas">${campo('data-deformar="torcer"', 'Torcer', d.torcer, 'graus')}${campo('data-deformar="afinar"', 'Tamanho do topo', d.afinar, '%')}${campo('data-deformar="dobrar"', 'Dobrar', d.dobrar, 'graus')}</div>
    ${d.dobrar ? lista('data-deformar="lado"', 'Dobrar para', LADOS_DA_DOBRA, d.lado) : ''}
    <p class="dica">${d.refaz ? 'Mudar os números refaz a última deformação, sem somar com ela.' : 'Depois de deformar, as medidas da forma não mudam mais. Para mudar, use o lápis no Histórico.'}</p>
    <div class="pe-painel"><button type="button" class="botao principal" data-deformar-fazer${d.quem || d.editando ? '' : ' disabled'}>${icone('deformar')}${d.refaz ? 'Refazer com estes números' : d.quem ? `Deformar ${esc(d.quem)}` : 'Deformar'}</button></div>`;
}

export function htmlTrelica(d) {
  return `
    <h3>Treliça na peça</h3>
    <p class="dica">Troca o miolo e a parede da peça escolhida por uma trama leve, que imprime sem suporte.</p>
    <div class="criar-medidas">${campo('data-trelica="celula"', 'Tamanho da célula', d.celula)}${campo('data-trelica="parede"', 'Parede', d.parede)}${campo('data-trelica="aro"', 'Base e topo maciços', d.aro)}</div>
    ${avisos(d.aviso ? [d.aviso] : [])}
    <button type="button" class="botao" data-trelica-fazer${d.quem && !d.aviso ? '' : ' disabled'}>${d.quem ? `Fazer treliça em ${esc(d.quem)}` : 'Escolha a peça da treliça'}</button>`;
}
