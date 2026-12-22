// Painel "Pintar" (ferramentas da esquerda) e a barrinha do modo sobre a peça (blocos 3.1 e 3.2).

import { icone } from '../../base/ui/icones.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const FERRAMENTAS = [
  ['pincel', 'Pincel', 'Pincel', 'Pincel (B): pinta com o filamento escolhido'],
  ['balde', 'Balde', 'Balde', 'Balde (K): um toque enche a região'],
  ['borracha', 'Borracha', 'Borracha', 'Borracha (E): volta para a cor da peça'],
  ['gotas', 'Conta-gotas', 'Gotas', 'Conta-gotas (I): toque numa cor da peça para usar esse filamento'],
  ['trocar', 'Trocar uma cor por outra', 'Trocar', 'Trocar cor (R): toque numa cor e ela vira o filamento escolhido'],
];

/** O espelho vale para esta ferramenta? */
export const usaEspelho = (f) => f !== 'gotas' && f !== 'trocar';

const ALCANCES = [
  ['cor', 'Mesma cor', 'Cor', 'A região ligada, da cor tocada'],
  ['quina', 'Até a quina', 'Quina', 'Cresce até achar uma quina'],
  ['solta', 'Peça solta', 'Solta', 'A peça solta inteira, de todos os lados'],
];

const ONDE = [
  ['modelo', 'Modelo todo', 'Tudo', 'Todas as peças que aparecem na mesa'],
  ['peca', 'Só esta peça', 'Peça', 'Só a peça tocada'],
  ['selecao', 'Só a seleção', 'Seleção', 'Só dentro da seleção (faça a seleção antes de entrar no Pintar)'],
];

const onde = (o, classe, curto, temSelecao) => ONDE.map(([v, nome, nomeCurto, dica]) => `<button type="button" class="${classe}${o.trocarOnde === v ? ' ativo' : ''}" data-tinta-onde="${v}" aria-pressed="${o.trocarOnde === v}" title="${esc(dica)}"${v === 'selecao' && !temSelecao ? ' disabled' : ''}>${curto ? nomeCurto : nome}</button>`).join('');

const alcances = (o, classe, curto) => ALCANCES.map(([v, nome, nomeCurto, dica]) => `<button type="button" class="${classe}${o.alcance === v ? ' ativo' : ''}" data-tinta-alcance="${v}" aria-pressed="${o.alcance === v}" title="${esc(dica)}">${curto ? nomeCurto : nome}</button>`).join('');

const ferramentas = (o, classe, curto) => FERRAMENTAS.map(([v, nome, nomeCurto, dica]) => `<button type="button" class="${classe}${o.ferramenta === v ? ' ativo' : ''}" data-tinta-ferramenta="${v}" aria-pressed="${o.ferramenta === v}" title="${esc(dica)}">${curto ? nomeCurto : nome}</button>`).join('');

const chipsDeCor = (s, comNome) => s.filamentos.map((f) => `<button type="button" class="chip-cor chip-tinta${s.opcoes.filamento === f.n ? ' ativo' : ''}" data-tinta-filamento="${f.n}" aria-pressed="${s.opcoes.filamento === f.n}" aria-label="Filamento ${esc(f.rotulo)}" title="Filamento ${esc(f.rotulo)}"><span class="bolinha" style="background:${esc(f.cor)}"></span>${comNome ? esc(f.rotulo) : f.n}</button>`).join('');

const EIXOS = [['x', 'Lados', 'Esquerda e direita (X)'], ['y', 'Frente e trás', 'Frente e trás (Y)'], ['z', 'Cima e baixo', 'Cima e baixo (Z)']];
export const textoEspelho = (d) => (Math.abs(d) < 0.05 ? 'no meio' : `${d > 0 ? '+' : '−'}${mm(Math.abs(d))} mm`);

/** e = { max } (até onde o plano anda, mm) ou null */
function painelEspelho(o, e) {
  const max = e ? e.max : 50;
  return `<label class="interruptor" title="O que você pinta de um lado sai igual do outro (X)"><input type="checkbox" id="tinta-espelho"${o.espelho ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Espelho (pinta os dois lados)</span></label>
    ${o.espelho ? `<div class="segmentos" role="group" aria-label="Direção do espelho">${EIXOS.map(([v, nome, dica]) => `<button type="button" class="segmento${o.espelhoEixo === v ? ' ativo' : ''}" data-tinta-eixo="${v}" aria-pressed="${o.espelhoEixo === v}" title="${dica}">${nome}</button>`).join('')}</div>
    <label class="campo-faixa" title="Onde fica o plano do espelho, a partir do meio da peça"><span>Lugar do espelho: <strong id="tinta-desloca-valor">${textoEspelho(o.espelhoDesloca)}</strong></span>
      <input type="range" id="tinta-desloca" min="${-max}" max="${max}" step="0.1" value="${o.espelhoDesloca}"></label>
    <button type="button" class="botao" data-tinta-meio${Math.abs(o.espelhoDesloca) < 0.05 ? ' disabled' : ''}>Pôr no meio da peça</button>` : ''}`;
}

const DICAS = {
  pincel: 'Só pinta o que aparece na tela. Dois dedos (ou o botão direito) mexem na vista. Cada traço é um passo: Ctrl+Z desfaz.',
  balde: 'Toque na peça para encher a região. Com o mouse ou a S Pen, ela aparece antes de pintar. Cada toque é um passo: Ctrl+Z desfaz.',
  trocar: 'Escolha o filamento novo e toque na cor que vai sair: ela troca em todos os lugares, também no corpo da peça. Com o mouse ou a S Pen, aparece antes de trocar. Ctrl+Z desfaz.',
  gotas: 'Toque numa cor da peça: esse filamento fica escolhido e a ferramenta de antes volta sozinha.',
};

/** s = { opcoes (estado.tinta), temModelo, temSelecao, espelho: { max } | null, filamentos: [{ n, cor, rotulo }] } */
export function renderizarTinta(el, s) {
  const o = s.opcoes;
  if (!o.ativo) {
    el.innerHTML = `<p class="dica">Pinte direto na peça com o mouse, o dedo ou a S Pen. A pintura sai no 3MF e abre igual no Bambu Studio.</p>
      <button type="button" class="botao principal botao-recortar" data-tinta-ligar${s.temModelo ? '' : ' disabled'} title="Pintar (T)">${icone('pincel')}Pintar na peça</button>`;
    return;
  }
  const balde = o.ferramenta === 'balde', traco = o.ferramenta === 'pincel' || o.ferramenta === 'borracha';
  el.innerHTML = `
    <div class="segmentos ferramentas-tinta" role="group" aria-label="Ferramenta de pintura">${ferramentas(o, 'segmento', false)}</div>
    ${o.ferramenta === 'borracha' ? '' : `<p class="rotulo-pequeno">${o.ferramenta === 'trocar' ? 'Filamento novo' : 'Filamento'}</p><div class="chips-cores" role="group" aria-label="Filamento da pintura">${chipsDeCor(s, true)}</div>`}
    ${balde ? `<p class="rotulo-pequeno">O balde enche</p><div class="segmentos" role="group" aria-label="O balde enche">${alcances(o, 'segmento', false)}</div>` : ''}
    ${o.ferramenta === 'trocar' ? `<p class="rotulo-pequeno">Trocar em</p><div class="segmentos" role="group" aria-label="Trocar em">${onde(o, 'segmento', false, s.temSelecao)}</div>` : ''}
    ${traco ? `<label class="campo-faixa" title="Diâmetro ([ e ] mudam). Com a S Pen, a pressão afina o traço."><span>Tamanho <strong id="tinta-tamanho-valor">${mm(o.tamanho)} mm</strong></span>
      <input type="range" id="tinta-tamanho" min="0.5" max="60" step="0.5" value="${o.tamanho}"></label>
    <label class="interruptor" title="A tinta para na quina e não vaza para a face do lado"><input type="checkbox" id="tinta-quinas"${o.quinas ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Grudar nas quinas</span></label>` : ''}
    ${(balde ? o.alcance === 'quina' : traco && o.quinas) ? `<label class="campo-faixa" title="Dobra a partir deste ângulo conta como quina"><span>Quina a partir de <strong id="tinta-angulo-valor">${o.angulo}°</strong></span>
      <input type="range" id="tinta-angulo" min="5" max="90" step="1" value="${o.angulo}"></label>` : ''}
    ${balde && o.alcance !== 'solta' ? `<label class="interruptor" title="Desligado, enche a região inteira, também do lado de trás"><input type="checkbox" id="tinta-visivel"${o.soVisivel ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Só o que aparece na tela</span></label>` : ''}
    ${usaEspelho(o.ferramenta) ? painelEspelho(o, s.espelho) : ''}
    <p class="dica">${DICAS[o.ferramenta] || DICAS.pincel}</p>
    <button type="button" class="botao" data-tinta-sair title="Parar de pintar (T ou Esc)">Parar de pintar</button>`;
}

export function renderizarBarraTinta(el, s) {
  const o = s.opcoes;
  el.hidden = !o.ativo || !s.temModelo;
  if (el.hidden) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <span class="grupo-tinta">${ferramentas(o, 'chip-sel', true)}</span>
    ${o.ferramenta === 'borracha' ? '' : `<span class="grupo-tinta">${chipsDeCor(s, false)}</span>`}
    ${o.ferramenta === 'balde' ? `<span class="grupo-tinta">${alcances(o, 'chip-sel', true)}</span>` : ''}
    ${o.ferramenta === 'trocar' ? `<span class="grupo-tinta">${onde(o, 'chip-sel', true, s.temSelecao)}</span>` : ''}
    ${o.ferramenta === 'pincel' || o.ferramenta === 'borracha' ? `<span class="grupo-tinta"><button type="button" class="chip-sel" data-tinta-tamanho="-1" aria-label="Pincel menor" title="Menor ([)">−</button><span class="conta-sel">${mm(o.tamanho)} mm</span><button type="button" class="chip-sel" data-tinta-tamanho="1" aria-label="Pincel maior" title="Maior (])">＋</button></span>` : ''}
    ${usaEspelho(o.ferramenta) ? `<button type="button" class="chip-sel${o.espelho ? ' ativo' : ''}" data-tinta-espelho aria-pressed="${o.espelho}" title="Espelho: pinta os dois lados (X)">Espelho</button>` : ''}
    <button type="button" class="chip-sel" data-tinta-sair aria-label="Parar de pintar" title="Parar de pintar (T ou Esc)">✕</button>`;
}
