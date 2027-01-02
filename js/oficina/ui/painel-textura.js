// Painel "Textura" (fase 5): o desenho, o tamanho, onde ele vai e como enrola na peça.
// Mora no lugar do painel do Corte, como o Low poly.

import { icone } from '../../base/ui/icones.js';
import { PADROES, MISTURAS, ladrilho, amostra } from '../nucleo/padroes-textura.js';
import { PROJECOES, LADOS } from '../nucleo/textura.js';
import { LEGENDA_DAS_AMOSTRAS } from '../padroes-amostras.js';
import { TEXTURA } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const n0 = (x) => Math.round(x).toLocaleString('pt-BR');
const chips = (id, opcoes, valor, nome, jeito = ' em-dois', dado = 'escolha') => `<div class="colocar-jeito${jeito}" role="radiogroup" aria-label="${nome}">${opcoes.map(([v, t, dica]) => `<button type="button" class="chip-sel${v === valor ? ' ativo' : ''}" role="radio" aria-checked="${v === valor}" ${dado === 'escolha' ? `data-textura-escolha="${id}" data-valor="${v}"` : `data-textura-${dado}="${v}"`} title="${esc(dica)}">${esc(t)}</button>`).join('')}</div>`;
const numero = (rotulo, dado, valor, [min, max], passo, unidade, dica = '') => `<label class="campo-linha"${dica ? ` title="${esc(dica)}"` : ''}><span>${rotulo}</span><span class="campo-mm"><input type="number" ${dado} min="${min}" max="${max}" step="${passo}" value="${valor}" inputmode="decimal" aria-label="${rotulo}, em ${unidade === '°' ? 'graus' : unidade}"><span>${unidade}</span></span></label>`;

/** "Madeira", "Madeira com Couro". */
export const nomesDasCamadas = (camadas) => camadas.map((c) => PADROES[c.padrao].nome).join(' com ');

const fotos = new Map();
/** O desenho em miniatura, com luz de lado. */
function miniatura(padrao) {
  if (fotos.has(padrao)) return fotos.get(padrao);
  const L = 72, c = document.createElement('canvas'), l = ladrilho({ padrao }), q = c.getContext('2d'), img = q.createImageData(L, L), maior = Math.max(...l.lados), voltas = padrao === 'lyke' ? 0.9 : padrao === 'grip' || padrao === 'escamas' || padrao === 'hexagono' || padrao === 'tecido' ? 1.6 : 0.8;
  c.width = c.height = L;
  const em = (i, j) => amostra(l, ((i / L) * voltas * maior) / l.lados[0], ((1 - j / L) * voltas * maior) / l.lados[1]);
  for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) {
    const h = em(i, j), v = Math.max(0, Math.min(255, 105 + 90 * h + 300 * (em(i + 1, j + 1) - h) * -1));
    img.data.set([v, v, v, 255], (j * L + i) * 4);
  }
  q.putImageData(img, 0, 0);
  fotos.set(padrao, c.toDataURL());
  return fotos.get(padrao);
}

/**
 * @param {{ t: object (estado.textura), pecas: [[i, nome]], partes: [[i, nome]], tem: boolean, filamentos: [{ n, rotulo, cor }], finas: [{ nome, mm, minimo }] }} d
 */
export function htmlTextura({ t, pecas, partes, tem, filamentos, finas }) {
  const editando = t.editando != null, c = t.camadas[t.atual], d = PADROES[c.padrao], adesivo = t.projecao === 'adesivo', so = adesivo && (c.padrao === 'foto' || c.padrao === 'lyke');
  const cartoes = Object.entries(PADROES).map(([id, p]) => `<button type="button" class="textura-cartao${id === c.padrao ? ' ativo' : ''}" role="radio" aria-checked="${id === c.padrao}" data-textura-padrao="${id}" title="${esc(p.dica)}">${id === 'foto' ? `<span class="textura-foto">${icone('imagem')}</span>` : `<img src="${miniatura(id)}" alt="" width="72" height="72">`}<span>${esc(p.nome)}</span></button>`).join('');
  const onde = [['tudo', 'Peça toda', 'Em toda a peça. O pé na mesa fica liso'], ['parte', 'Uma parte', 'Só numa parte da peça: toque nela'], ['cor', 'Uma cor', 'Só onde a peça tem esta cor: toque nela'], ['angulo', 'Pelo lado', 'Só nas paredes, só em cima ou só embaixo'], ['marcado', 'O que marquei', 'O que está marcado com a varinha ou o pincel de selecionar']];
  return `
    <p class="dica">${editando ? 'Mude o que quiser e guarde. O app refaz a peça.' : 'O desenho aparece na peça na hora. O relevo de verdade sai no arquivo exportado.'}</p>
    ${!editando && pecas.length > 1 ? `<label class="campo-linha"><span>Peça</span><select data-textura-numero="objeto" class="seletor-filamento"><option value="-1"${t.objeto < 0 ? ' selected' : ''}>Todas (${pecas.length})</option>${pecas.map(([i, n]) => `<option value="${i}"${i === t.objeto ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
    ${t.camadas.length > 1 ? chips('atual', t.camadas.map((x, i) => [i, `${i + 1}. ${PADROES[x.padrao].nome}`, i ? 'Mudar o desenho de cima' : 'Mudar o desenho de baixo']), t.atual, 'Qual desenho mudar', '') : ''}
    <div class="textura-cartoes" role="radiogroup" aria-label="Desenho">${cartoes}</div>
    ${c.padrao === 'foto' ? `<label class="interruptor"><input type="checkbox" data-textura-inverter${c.inverter ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Inverter: o escuro fica alto</span></label>` : ''}
    ${t.atual ? `${chips('mistura', MISTURAS, c.mistura, 'Como junta com o desenho de baixo', ' em-dois', 'mistura')}
    <label class="campo-linha"><span>Força</span><input type="range" data-textura-camada="forca" min="0.1" max="1" step="0.1" value="${c.forca}" aria-label="Força deste desenho"></label>` : ''}
    ${so ? '' : numero('Tamanho do desenho', 'data-textura-camada="tamanho"', c.tamanho, d.limites, 0.5, 'mm', 'O tamanho de um motivo: um hexágono, uma escama')}
    ${numero('Profundidade', 'data-textura-numero="fundo"', t.fundo, TEXTURA.fundos, 0.1, 'mm')}
    ${finas.map((f) => `<p class="aviso-corte textura-fina" role="status">${esc(f.nome)}: o risco mais fino fica com ${mm(f.mm)} mm, e o bico de 0,4 não faz. Use ${adesivo ? 'um adesivo' : 'um desenho'} de ${mm(f.minimo)} mm ou mais.</p>`).join('')}
    ${t.fundo < TEXTURA.raso ? '<p class="dica">Com menos de 0,2 mm, o relevo quase não aparece na impressão.</p>' : ''}
    <div class="campo-linha"><span>Jeito de pôr</span></div>
    ${chips('projecao', PROJECOES, t.projecao, 'Jeito de pôr')}
    ${t.projecao === 'reta' ? `<div class="campo-linha"><span>Lado</span></div>${chips('lado', Object.entries(LADOS).map(([v, l]) => [v, l.nome, `Só no que olha para ${l.nome.toLowerCase()}`]), t.lado, 'Lado', ' em-tres-linhas')}` : ''}
    ${adesivo ? `<p class="dica" id="textura-toque">${t.adesivo ? 'Toque em outro ponto para mudar de lugar.' : '<strong>Toque na peça</strong>, no lugar do adesivo.'}</p>
    ${numero('Largura', 'data-textura-numero="largura"', t.largura, [5, 250], 1, 'mm')}${numero('Girar', 'data-textura-numero="giroDoAdesivo"', t.giroDoAdesivo, [-180, 180], 5, '°')}` : `
    <div class="campo-linha"><span>Onde</span></div>
    ${chips('onde', onde.filter(([v]) => (v !== 'parte' || partes.length > 1 || t.onde === 'parte')), t.onde, 'Onde')}
    ${t.onde === 'parte' && partes.length ? `<label class="campo-linha"><span>Parte</span><select data-textura-numero="parte" class="seletor-filamento">${partes.map(([i, n]) => `<option value="${i}"${i === t.parte ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
    ${t.onde === 'cor' ? `<label class="campo-linha"><span>Cor</span><span class="bolinha" style="background:${esc((filamentos.find((f) => f.n === t.filamento) || { cor: '#888' }).cor)}"></span><select data-textura-numero="filamento" class="seletor-filamento">${filamentos.map((f) => `<option value="${f.n}"${f.n === t.filamento ? ' selected' : ''}>Filamento ${esc(f.rotulo)}</option>`).join('')}</select></label>` : ''}
    ${t.onde === 'angulo' ? chips('olha', [['lados', 'Paredes', 'O que está em pé'], ['cima', 'Em cima', 'O que olha para cima'], ['baixo', 'Embaixo', 'O que olha para baixo']], t.olha, 'Que lado', '') : ''}
    ${t.onde === 'marcado' && !editando ? `<p class="dica" id="textura-marcado">${t.marcados ? `${n0(t.marcados)} triângulos marcados.` : 'Marque a parte com a varinha ou o pincel de selecionar, na aba Selecionar, e volte aqui.'}</p>` : ''}`}
    <details class="mais-opcoes" data-textura-mais-opcoes${t.maisOpcoes || t.camadas.length > 1 ? ' open' : ''}><summary>Mais opções</summary>
    ${so ? '' : numero('Girar o desenho', 'data-textura-camada="giro"', c.giro, [-180, 180], 15, '°', t.projecao === 'cilindro' || t.projecao === 'esfera' ? 'Em volta da peça, gira de 90 em 90 graus' : '')}
    ${chips('sentido', [['fora', 'Para fora', 'O relevo cresce para fora: a parede nunca fica mais fina'], ['dentro', 'Para dentro', 'O desenho é cavado. Sobra sempre 1,2 mm de parede']], t.sentido, 'Para fora ou para dentro')}
    <label class="interruptor" title="O relevo sobe em rampa, para não pedir suporte"><input type="checkbox" data-textura-suporte${t.semSuporte ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Sem suporte: os degraus sobem em rampa</span></label>
    <div class="textura-camadas">${t.camadas.length < TEXTURA.camadas ? `<button type="button" class="botao" data-textura-mais>${icone('mais')}Juntar outro desenho</button>` : ''}${t.camadas.length > 1 ? '<button type="button" class="botao discreto" data-textura-menos>Tirar este desenho</button>' : ''}</div>
    </details>
    <p class="aviso-corte" role="status"${t.aviso ? '' : ' hidden'}>${esc(t.aviso || '')}</p>
    ${editando ? '' : `<details class="mais-opcoes"><summary>Placa de amostras</summary><p class="dica">${LEGENDA_DAS_AMOSTRAS.length} plaquinhas numeradas, para mostrar na feira e escolher com o cliente. Abre como um modelo novo.</p><button type="button" class="botao" data-textura-amostras>${icone('textura')}Abrir a placa de amostras</button>
    <ol class="textura-legenda">${LEGENDA_DAS_AMOSTRAS.map((a) => `<li>${esc(a.nome)}, ${mm(a.tamanho)} mm</li>`).join('')}</ol></details>`}
    <div class="pe-painel">
    <button type="button" class="botao principal" data-textura-aplicar>${icone('textura')}${editando ? 'Guardar as mudanças' : 'Aplicar textura'}</button>
    ${tem && !editando ? '<button type="button" class="botao" data-textura-tirar>Tirar a textura</button>' : ''}
    <button type="button" class="botao discreto" data-textura-sair>${editando ? 'Cancelar' : 'Fechar'}</button>
    </div>`;
}

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraTextura(t) {
  return `<span class="conta-sel">${t.projecao === 'adesivo' && !t.adesivo ? 'Toque na peça' : esc(nomesDasCamadas(t.camadas))}</span>
    <button type="button" class="chip-sel" data-textura-opcoes>Opções</button>
    <button type="button" class="chip-sel ativo" data-textura-aplicar>${t.editando != null ? 'Guardar' : 'Aplicar'}</button>
    <button type="button" class="chip-sel" data-textura-sair aria-label="Sair">✕</button>`;
}
