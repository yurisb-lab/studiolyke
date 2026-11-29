// Painel "Peças" (ferramentas da esquerda) e a barrinha das peças sobre a área 3D:
// escolher uma, várias ou todas as peças, mover (arrastar, setas, campos em mm),
// centralizar, baixar até a mesa, duplicar, copiar/colar, excluir, renomear e os
// avisos da mesa.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const valor = (x) => String(Math.round(x * 100) / 100);
const segmento = (grupo, v, atual, texto, titulo = '') => `<button type="button" class="segmento${v === atual ? ' ativo' : ''}" data-${grupo}="${v}" aria-pressed="${v === atual}"${titulo ? ` title="${esc(titulo)}"` : ''}>${texto}</button>`;

export const PASSOS = [0.1, 1, 5, 10];

/** Texto curto do que está escolhido ("Smile · 40 × 30 × 80 mm", "3 peças · …"). */
export function textoEscolha(s) {
  const n = s.escolhidas.length;
  if (!n) return 'Nenhuma peça escolhida';
  const c = s.caixa;
  const medidas = c ? ` · ${fmt(c.max[0] - c.min[0])} × ${fmt(c.max[1] - c.min[1])} × ${fmt(c.max[2] - c.min[2])} mm` : '';
  return `${n === 1 ? esc(s.escolhidas[0].nome) : `${n} peças`}${medidas}`;
}

/**
 * @param {HTMLElement} el
 * @param {{temModelo, ativo, somar, escolhidas: {io, nome}[], total, caixa, posicao: {x,y,z, placa}|null,
 *          passo, copias, avisos: {tipo, texto}[], podeColar}} s
 */
export function renderizarPecas(el, s) {
  if (!s.temModelo) {
    el.innerHTML = '<p class="dica">Abra uma peça para mover.</p>';
    return;
  }
  const n = s.escolhidas.length;
  const tem = n > 0;
  const desl = tem ? '' : ' disabled';
  const p = s.posicao;
  const campo = (id, rotulo, v, titulo) => `<label class="campo-eixo" title="${esc(titulo)}"><span class="pre">${rotulo}</span><input type="number" id="${id}" step="0.1" value="${p ? valor(v) : ''}" inputmode="decimal"${desl}></label>`;
  const avisos = s.avisos.length
    ? `<ul class="avisos-corte" id="avisos-pecas">${s.avisos.map((a) => `<li data-tipo="${a.tipo}">${esc(a.texto)}</li>`).join('')}</ul>`
    : '';
  el.innerHTML = `
    <button type="button" class="ferramenta${s.ativo ? ' ativa' : ''}" data-pecas-modo aria-pressed="${s.ativo}" title="Mover peças (M): toque numa peça para escolher, arraste para mover">
      <span class="icone-texto" aria-hidden="true">✥</span><span>${s.ativo ? 'Mover peças · ligado' : 'Mover peças'}</span>
    </button>
    <p class="info-selecao" id="info-pecas" data-escolhidas="${n}">${textoEscolha(s)}</p>
    <div class="ajustes-selecao">
      <button type="button" class="botao" data-pecas-todas title="Escolher todas as peças (Ctrl+A no modo Peças)"${s.total ? '' : ' disabled'}>Todas</button>
      <button type="button" class="botao" data-pecas-nenhuma${desl}>Nenhuma</button>
    </div>
    ${s.ativo ? `<label class="interruptor so-toque" title="Cada toque soma (ou tira) uma peça da escolha"><input type="checkbox" id="pecas-somar"${s.somar ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Escolher várias (cada toque soma)</span></label>` : ''}
    <h3>Posição ${p && p.placa >= 0 ? `<span class="nota">na placa ${p.placa + 1}</span>` : ''}</h3>
    <div class="campos-eixo">
      ${campo('pecas-x', 'X', p ? p.x : 0, 'Centro da escolha, da borda esquerda da placa (mm)')}
      ${campo('pecas-y', 'Y', p ? p.y : 0, 'Centro da escolha, da borda da frente da placa (mm)')}
      ${campo('pecas-z', 'Z', p ? p.z : 0, 'Altura da parte de baixo, a partir da mesa (mm)')}
    </div>
    <div class="setas-pecas" role="group" aria-label="Mover a escolha">
      <button type="button" class="botao" data-pecas-mover="0,1" aria-label="Para trás (Y +)" title="Para trás (seta ↑)"${desl}>↑</button>
      <button type="button" class="botao" data-pecas-mover="-1,0" aria-label="Para a esquerda (X −)" title="Para a esquerda (seta ←)"${desl}>←</button>
      <button type="button" class="botao" data-pecas-mover="1,0" aria-label="Para a direita (X +)" title="Para a direita (seta →)"${desl}>→</button>
      <button type="button" class="botao" data-pecas-mover="0,-1" aria-label="Para a frente (Y −)" title="Para a frente (seta ↓)"${desl}>↓</button>
    </div>
    <div class="segmentos pequenos" role="group" aria-label="Passo das setas">
      ${PASSOS.map((v) => segmento('pecas-passo', String(v), String(s.passo), `${fmt(v)} mm`)).join('')}
    </div>
    <div class="ajustes-selecao">
      <button type="button" class="botao" data-pecas-centralizar title="Centro da escolha no centro da placa"${desl}>Centralizar na placa</button>
      <button type="button" class="botao" data-pecas-baixar title="Cada peça desce (ou sobe) até encostar na mesa"${desl}>Baixar até a mesa</button>
    </div>
    <h3>Peças</h3>
    <div class="linha-duplicar">
      <button type="button" class="botao" data-pecas-duplicar title="Duplicar (as cópias vão para um lugar livre da mesma placa)"${desl}>Duplicar</button>
      <label class="campo-mm" title="Quantas cópias"><span class="pre">×</span><input type="number" id="pecas-copias" min="1" max="50" step="1" value="${s.copias}" inputmode="numeric"${desl}></label>
    </div>
    <div class="ajustes-selecao">
      <button type="button" class="botao" data-pecas-copiar title="Copiar (Ctrl+C)"${desl}>Copiar</button>
      <button type="button" class="botao" data-pecas-colar title="Colar (Ctrl+V)"${s.podeColar ? '' : ' disabled'}>Colar</button>
    </div>
    <button type="button" class="botao botao-recortar botao-perigo" data-pecas-excluir title="Excluir (Delete)"${tem && n < s.total ? '' : ' disabled'}>Excluir ${n > 1 ? `${n} peças` : 'peça'}</button>
    ${n === 1 ? `<form class="salvar-selecao" id="form-renomear">
      <input type="text" id="pecas-nome" value="${esc(s.escolhidas[0].nome)}" maxlength="80" autocomplete="off" aria-label="Nome da peça">
      <button type="submit" class="botao">Renomear</button>
    </form>` : ''}
    ${avisos ? `<h3>Mesa</h3>${avisos}` : ''}
    <p class="dica so-computador">M liga o modo Peças. Clique numa peça para escolher (Shift soma), arraste para mover. Setas movem (Shift = 0,1 mm) · Ctrl+A todas · Ctrl+C / Ctrl+V copia e cola · Delete exclui · Esc solta.</p>
    <p class="dica so-toque">No modo Peças, toque numa peça para escolher e arraste com o dedo ou a S Pen para mover. Fora da peça, o dedo continua girando a vista.</p>
  `;
}

/** Barrinha sobre a peça, no modo Peças. */
export function renderizarBarraPecas(el, s) {
  if (!s.temModelo || !s.ativo) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const n = s.escolhidas.length;
  const desl = n ? '' : ' disabled';
  el.innerHTML = `
    <span class="conta-sel" id="barra-pecas-conta">${n ? (n === 1 ? esc(s.escolhidas[0].nome) : `${n} peças`) : 'toque numa peça'}</span>
    <button type="button" class="chip-sel${s.somar ? ' ativo' : ''}" data-pecas-somar aria-pressed="${s.somar}" aria-label="Escolher várias" title="Cada toque soma uma peça">＋</button>
    <button type="button" class="chip-sel" data-pecas-todas aria-label="Escolher todas" title="Todas (Ctrl+A)">Todas</button>
    <button type="button" class="chip-sel" data-pecas-centralizar aria-label="Centralizar na placa" title="Centralizar na placa"${desl}>⌖</button>
    <button type="button" class="chip-sel" data-pecas-duplicar aria-label="Duplicar" title="Duplicar"${desl}>⧉</button>
    <button type="button" class="chip-sel" data-pecas-excluir aria-label="Excluir" title="Excluir (Delete)"${n && n < s.total ? '' : ' disabled'}><svg aria-hidden="true"><use href="#i-lixo"/></svg></button>
    <button type="button" class="chip-sel" data-pecas-modo aria-label="Sair do modo Peças" title="Sair (Esc)">✕</button>`;
}
