// Painel da aba Criar, terceira parte: tampas e roscas, ferragem (C7) e formas livres (C9).
// Só desenha; quem faz é js/oficina/secoes/criar-encaixes.js e criar.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { formaDe, JEITOS_DA_TAMPA } from '../../base/formas3d/tabela.js';
import { CAMINHOS } from '../../base/tracado.js';
import { icone } from '../../base/ui/icones.js';
import { avisos, campo, esc, lista } from './pecas-do-painel.js';

/** O risco de cada forma, no mesmo traço das outras (painel-criar.js). */
export const RISCOS_DOS_ENCAIXES = {
  pote: 'M7 4h10v5H7zM7 6.5h10M5 9h14v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z',
  'tampa-rosca': 'M4 8c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 8v7c0 1.7 3.6 3 8 3s8-1.3 8-3V8M8 11v6.5M12 11.2V18M16 11v6.5',
  parafuso: 'M7 3h10v4H7zM9 7v12l3 2 3-2V7M9 10.5l6-1.5M9 14l6-1.5M9 17.5l6-1.5',
  porca: 'M8 4.5h8l4.5 7.5-4.5 7.5H8L3.5 12zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  'furo-rosca': 'M4 5h16v14H4zM9 5v11h6V5M9 8l6-1M9 11l6-1M9 14l6-1',
  dobradica: 'M4 5h6v14H4zM14 5h6v14h-6zM10 6.5h4v3h-4zM10 10.5h4v3h-4zM10 14.5h4v3h-4zM7 8.5v.1M7 15.5v.1M17 8.5v.1M17 15.5v.1',
  'furo-ima': 'M5 4v8a7 7 0 0 0 14 0V4h-4.5v8a2.5 2.5 0 0 1-5 0V4zM5 8h4.5M14.5 8H19',
  'furo-parafuso': 'M4 6h16v13H4zM8 6l2 3v10M16 6l-2 3v10',
  poste: 'M4 20h16M7 20V8c0-1.4 2.2-2.5 5-2.5S17 6.6 17 8v12M7 8c0 1.4 2.2 2.5 5 2.5S17 9.4 17 8M10.5 8h3',
  'furo-parede': 'M4 4h16v16H4zM12 17.5a3 3 0 0 1-1.5-5.6V8a1.5 1.5 0 0 1 3 0v3.9a3 3 0 0 1-1.5 5.6z',
  ligacao: 'M8 6c0-1.1 1.8-2 4-2s4 .9 4 2-1.8 2-4 2-4-.9-4-2zM8 6L4 17M16 6l4 11M4 17l8 3 8-3M4 17l8-2 8 2',
  caminho: 'M4 20V11a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v9h-4v-8.5a1.5 1.5 0 0 0-1.5-1.5h-5A1.5 1.5 0 0 0 8 11.5V20z',
  luminaria: 'M7 4h10l3 16H4zM9 8l2 2.5L9 13l-2-2.5zM15 8l2 2.5L15 13l-2-2.5zM12 12.5l2 2.5-2 2.5-2-2.5z',
  trelica: 'M4 4h16v16H4zM4 9c3-3 5 3 8 0s5-3 8 0M4 15c3-3 5 3 8 0s5-3 8 0M9 4c-3 3 3 5 0 8s-3 5 0 8M15 4c-3 3 3 5 0 8s-3 5 0 8',
};

const caixinha = (atributo, nome, marcado) => `<label class="interruptor"><input type="checkbox" ${atributo}${marcado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${nome}</span></label>`;

/** Listas de escolha e tamanhos prontos de uma forma: { antes, depois }. */
export function htmlDasEscolhas(forma, m) {
  const f = formaDe(forma);
  const prontas = f.prontas ? `<div class="criar-alinhar" role="group" aria-label="Tamanhos prontos">${f.prontas.map((p, i) => `<button type="button" class="botao" data-criar-pronta="${i}">${esc(p.nome)}</button>`).join('')}</div>` : '';
  const caminhos = forma === 'caminho' ? `<div class="criar-alinhar" role="group" aria-label="Caminhos prontos">${CAMINHOS.map((x, i) => `<button type="button" class="botao" data-criar-caminho="${i}">${x.nome}</button>`).join('')}</div>` : '';
  const antes = (f.escolhas || []).map((e) => lista(`data-criar-escolha="${e.id}"`, e.nome, e.opcoes, m[e.id])).join('');
  return { antes: prontas + caminhos + antes, depois: forma === 'caminho' ? '<button type="button" class="botao" data-criar-mudar-desenho>Desenhar o caminho</button>' : '' };
}

const PARES = { pote: 'Fazer a tampa dele', 'tampa-rosca': 'Fazer o pote dela', parafuso: 'Fazer a porca dele', porca: 'Fazer o parafuso dela', 'furo-rosca': 'Fazer o parafuso dele' };

/** O que vem embaixo das medidas: o par, a peça de teste e de onde veio a folga. */
export function htmlDoEncaixe(forma, d) {
  const f = formaDe(forma);
  if (f.grupo !== 'encaixe' && f.grupo !== 'ferragem') return '';
  return `${d.avisoDaFolga && f.medidas.some((x) => x.id === 'folga') ? `<p class="dica">${esc(d.avisoDaFolga)}</p>` : ''}
    ${forma === 'dobradica' ? '<p class="dica">São duas metades iguais. O eixo é um pedaço de filamento de 1,75 mm.</p>' : ''}
    <div class="ajustes-selecao">${PARES[forma] && !d.armada && !d.editando ? `<button type="button" class="botao" data-criar-par>${PARES[forma]}</button>` : ''}<button type="button" class="botao discreto" data-criar-teste>${icone('teste')}Peça de teste</button></div>`;
}

/** Tampa para a caixa escolhida (C7a e C7d). */
export function htmlTampa(d) {
  const t = d.tampa;
  if (!t.caixa) {
    return `<h3>Tampa para uma caixa</h3><p class="dica">${t.dica || 'Escolha na mesa uma caixa, um copo ou outra forma oca.'}</p><button type="button" class="botao" data-criar-caixa-oca>Nova caixa oca</button>`;
  }
  const deEncaixe = t.jeito === 'capa' || t.jeito === 'dentro', podeTrava = t.jeito === 'dentro' || t.jeito === 'dobradica';
  return `<section class="criar-nova"><h3>Tampa para ${esc(t.caixa)}</h3>
    ${lista('data-tampa="jeito"', 'Jeito', JEITOS_DA_TAMPA, t.jeito)}
    ${podeTrava ? caixinha('data-tampa="trava"', 'Trava de clique', t.trava) : ''}
    <div class="criar-medidas">${campo('data-tampa="topo"', 'Espessura', t.topo)}${deEncaixe ? campo('data-tampa="encaixe"', 'Quanto encaixa', t.encaixe) : ''}${deEncaixe ? campo('data-tampa="parede"', 'Parede da tampa', t.parede) : ''}${campo('data-tampa="folga"', 'Folga por lado', t.folga)}</div>
    ${t.avisoDaFolga ? `<p class="dica">${esc(t.avisoDaFolga)}</p>` : ''}
    ${t.jeito === 'dobradica' ? '<p class="dica">O eixo é um pedaço de filamento de 1,75 mm.</p>' : ''}
    ${avisos(t.motivo ? [t.motivo] : [])}
    <div class="ajustes-selecao"><button type="button" class="botao principal" data-tampa-fazer${t.motivo ? ' disabled' : ''}>${icone('mais')}Fazer a tampa</button><button type="button" class="botao" data-tampa-teste${t.motivo ? ' disabled' : ''}>Peça de teste</button></div></section>`;
}
