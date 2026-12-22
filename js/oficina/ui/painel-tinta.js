// Painel "Pintar" (ferramentas da esquerda) e a barrinha do modo sobre a peça (bloco 3.1).

import { icone } from '../../base/ui/icones.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const FERRAMENTAS = [
  ['pincel', 'Pincel', 'Pincel (B): pinta com o filamento escolhido'],
  ['balde', 'Balde', 'Balde (K): um toque enche a região'],
  ['borracha', 'Borracha', 'Borracha (E): volta para a cor da peça'],
];

const ALCANCES = [
  ['cor', 'Mesma cor', 'Cor', 'A região ligada, da cor tocada'],
  ['quina', 'Até a quina', 'Quina', 'Cresce até achar uma quina'],
  ['solta', 'Peça solta', 'Solta', 'A peça solta inteira, de todos os lados'],
];

const alcances = (o, classe, curto) => ALCANCES.map(([v, nome, nomeCurto, dica]) => `<button type="button" class="${classe}${o.alcance === v ? ' ativo' : ''}" data-tinta-alcance="${v}" aria-pressed="${o.alcance === v}" title="${esc(dica)}">${curto ? nomeCurto : nome}</button>`).join('');

const ferramentas = (o, classe) => FERRAMENTAS.map(([v, nome, dica]) => `<button type="button" class="${classe}${o.ferramenta === v ? ' ativo' : ''}" data-tinta-ferramenta="${v}" aria-pressed="${o.ferramenta === v}" title="${esc(dica)}">${nome}</button>`).join('');

const chipsDeCor = (s, comNome) => s.filamentos.map((f) => `<button type="button" class="chip-cor chip-tinta${s.opcoes.filamento === f.n ? ' ativo' : ''}" data-tinta-filamento="${f.n}" aria-pressed="${s.opcoes.filamento === f.n}" aria-label="Filamento ${esc(f.rotulo)}" title="Filamento ${esc(f.rotulo)}"><span class="bolinha" style="background:${esc(f.cor)}"></span>${comNome ? esc(f.rotulo) : f.n}</button>`).join('');

/** s = { opcoes (estado.tinta), temModelo, filamentos: [{ n, cor, rotulo }] } */
export function renderizarTinta(el, s) {
  const o = s.opcoes;
  if (!o.ativo) {
    el.innerHTML = `<p class="dica">Pinte direto na peça com o mouse, o dedo ou a S Pen. A pintura sai no 3MF e abre igual no Bambu Studio.</p>
      <button type="button" class="botao principal botao-recortar" data-tinta-ligar${s.temModelo ? '' : ' disabled'} title="Pintar (T)">${icone('pincel')}Pintar na peça</button>`;
    return;
  }
  const balde = o.ferramenta === 'balde';
  el.innerHTML = `
    <div class="segmentos" role="group" aria-label="Ferramenta de pintura">${ferramentas(o, 'segmento')}</div>
    ${o.ferramenta === 'borracha' ? '' : `<p class="rotulo-pequeno">Filamento</p><div class="chips-cores" role="group" aria-label="Filamento da pintura">${chipsDeCor(s, true)}</div>`}
    ${balde ? `<p class="rotulo-pequeno">O balde enche</p><div class="segmentos" role="group" aria-label="O balde enche">${alcances(o, 'segmento', false)}</div>` : `<label class="campo-faixa" title="Diâmetro ([ e ] mudam). Com a S Pen, a pressão afina o traço."><span>Tamanho <strong id="tinta-tamanho-valor">${mm(o.tamanho)} mm</strong></span>
      <input type="range" id="tinta-tamanho" min="0.5" max="60" step="0.5" value="${o.tamanho}"></label>
    <label class="interruptor" title="A tinta para na quina e não vaza para a face do lado"><input type="checkbox" id="tinta-quinas"${o.quinas ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Grudar nas quinas</span></label>`}
    ${(balde ? o.alcance === 'quina' : o.quinas) ? `<label class="campo-faixa" title="Dobra a partir deste ângulo conta como quina"><span>Quina a partir de <strong id="tinta-angulo-valor">${o.angulo}°</strong></span>
      <input type="range" id="tinta-angulo" min="5" max="90" step="1" value="${o.angulo}"></label>` : ''}
    ${balde && o.alcance !== 'solta' ? `<label class="interruptor" title="Desligado, enche a região inteira, também do lado de trás"><input type="checkbox" id="tinta-visivel"${o.soVisivel ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Só o que aparece na tela</span></label>` : ''}
    <p class="dica">${balde ? 'Toque na peça para encher a região. Com o mouse ou a S Pen, ela aparece antes de pintar. Cada toque é um passo: Ctrl+Z desfaz.' : 'Só pinta o que aparece na tela. Dois dedos (ou o botão direito) mexem na vista. Cada traço é um passo: Ctrl+Z desfaz.'}</p>
    <button type="button" class="botao" data-tinta-sair title="Parar de pintar (T ou Esc)">Parar de pintar</button>`;
}

export function renderizarBarraTinta(el, s) {
  const o = s.opcoes;
  el.hidden = !o.ativo || !s.temModelo;
  if (el.hidden) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <span class="grupo-tinta">${ferramentas(o, 'chip-sel')}</span>
    ${o.ferramenta === 'borracha' ? '' : `<span class="grupo-tinta">${chipsDeCor(s, false)}</span>`}
    <span class="grupo-tinta">${o.ferramenta === 'balde' ? alcances(o, 'chip-sel', true) : `<button type="button" class="chip-sel" data-tinta-tamanho="-1" aria-label="Pincel menor" title="Menor ([)">−</button><span class="conta-sel">${mm(o.tamanho)} mm</span><button type="button" class="chip-sel" data-tinta-tamanho="1" aria-label="Pincel maior" title="Maior (])">＋</button>`}</span>
    <button type="button" class="chip-sel" data-tinta-sair aria-label="Parar de pintar" title="Parar de pintar (T ou Esc)">✕</button>`;
}
