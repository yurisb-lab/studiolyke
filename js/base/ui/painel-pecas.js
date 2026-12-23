// Opções das ferramentas de peças (painel Ajustes) e a barrinha das peças sobre a área 3D:
// escolher uma, várias ou todas as peças, mover (arrastar, setas, campos em mm),
// centralizar, baixar até a mesa, duplicar, copiar/colar, excluir, renomear e os
// avisos da mesa.
// data-f diz em quais ferramentas da fita cada bloco aparece (js/oficina/ferramentas.js).

import { icone } from './icones.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const valor = (x) => String(Math.round(x * 100) / 100);
const segmento = (grupo, v, atual, texto, titulo = '') => `<button type="button" class="segmento${v === atual ? ' ativo' : ''}" data-${grupo}="${v}" aria-pressed="${v === atual}"${titulo ? ` title="${esc(titulo)}"` : ''}>${texto}</button>`;

export const PASSOS = [0.1, 1, 5, 10];
export const ESCALAS_RAPIDAS = [50, 100, 150, 200];
const gramas = (g) => (g < 10 ? fmt(g, 1) : fmt(g, 0));

/** Texto dos gramas estimados (e o volume). */
export function textoGramas(gr) {
  if (!gr) return '';
  return `≈ ${gramas(gr.gramas)} g · ${fmt(gr.volume / 1000, gr.volume < 10000 ? 2 : 1)} cm³`;
}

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
    el.innerHTML = '<p class="dica">Abra uma peça para usar esta ferramenta.</p>';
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
    ${s.ativo ? '' : '<button type="button" class="botao" data-pecas-modo aria-pressed="false" title="Liga o modo Peças (M): clique numa peça para escolher, arraste para mover">Escolher peças na tela</button>'}
    <p class="info-selecao" id="info-pecas" data-escolhidas="${n}">${textoEscolha(s)}</p>
    <div class="ajustes-selecao">
      <button type="button" class="botao" data-pecas-todas title="Escolher todas as peças (Ctrl+A)"${s.total ? '' : ' disabled'}>Todas</button>
      <button type="button" class="botao" data-pecas-nenhuma${desl}>Nenhuma</button>
    </div>
    ${s.ativo ? `<label class="interruptor so-toque" title="Cada toque soma (ou tira) uma peça da escolha"><input type="checkbox" id="pecas-somar"${s.somar ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Escolher várias (cada toque soma)</span></label>` : ''}
    ${avisos}
    <div class="grupo-f" data-f="mover">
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
      <button type="button" class="botao" data-pecas-esconder title="Esconde da tela (continua no 3MF)"${tem && n < s.total ? '' : ' disabled'}>Esconder</button>
      <button type="button" class="botao" data-pecas-mostrar title="Mostra de novo as peças escondidas"${s.ocultos ? '' : ' disabled'}>Mostrar todas${s.ocultos ? ` (${s.ocultos})` : ''}</button>
    </div>
    ${n === 1 ? `<form class="salvar-selecao" id="form-renomear">
      <input type="text" id="pecas-nome" value="${esc(s.escolhidas[0].nome)}" maxlength="80" autocomplete="off" aria-label="Nome da peça">
      <button type="submit" class="botao">Renomear</button>
    </form>` : ''}
    <div class="pe-painel pe-dois">
      <button type="button" class="botao" data-pecas-centralizar title="Centro da escolha no centro da placa"${desl}>Centralizar na placa</button>
      <button type="button" class="botao" data-pecas-baixar title="Cada peça desce (ou sobe) até encostar na mesa"${desl}>Baixar até a mesa</button>
    </div>
    </div>
    <div class="grupo-f" data-f="girar">
    <div class="segmentos pequenos" role="group" aria-label="Eixo do giro">
      ${['x', 'y', 'z'].map((e) => segmento('pecas-giro-eixo', e, s.giroEixo, e.toUpperCase(), `Girar em volta do eixo ${e.toUpperCase()}`)).join('')}
    </div>
    <label class="campo-faixa"><span>Giro: <strong id="pecas-giro-valor">0°</strong> <span class="nota">(solte para aplicar)</span></span>
      <input type="range" id="pecas-giro" min="-180" max="180" step="1" value="0"${desl}></label>
    <div class="linha-giro">
      <button type="button" class="botao" data-pecas-girar="-90" title="−90°"${desl}>↺ 90°</button>
      <label class="campo-mm" title="Girar quantos graus"><input type="number" id="pecas-graus" step="1" value="${s.graus}" inputmode="decimal"${desl}><span>°</span></label>
      <button type="button" class="botao" data-pecas-girar="campo" title="Girar os graus do campo"${desl}>Girar</button>
      <button type="button" class="botao" data-pecas-girar="90" title="+90°"${desl}>↻ 90°</button>
    </div>
    <label class="interruptor" title="Argolas na tela para girar arrastando (R); de 15 em 15°, Shift gira livre"><input type="checkbox" id="pecas-argolas"${s.argolas ? ' checked' : ''}${desl}><span class="chave" aria-hidden="true"></span><span>Argolas na tela (R)</span></label>
    </div>
    <div class="grupo-f" data-f="tamanho">
    ${s.gramas ? `<p class="info-selecao" id="pecas-gramas" title="Estimativa: PLA, 2 paredes, 15 % de preenchimento. O valor certo vem do Bambu Studio.">${textoGramas(s.gramas)}</p>` : ''}
    <label class="campo-faixa"><span>Tamanho: <strong id="pecas-escala-valor">100 %</strong> <span class="nota" id="pecas-escala-gramas"></span></span>
      <input type="range" id="pecas-escala" min="10" max="300" step="1" value="100"${desl}></label>
    <div class="ajustes-pino">
      ${ESCALAS_RAPIDAS.map((v) => `<button type="button" class="botao pequeno-largo" data-pecas-escala="${v}" title="${v === 100 ? 'Volta ao tamanho do arquivo' : `${v} % do tamanho atual`}"${desl}>${v} %</button>`).join('')}
      <label class="campo-mm" title="Mudar para quantos por cento do tamanho atual"><input type="number" id="pecas-pct" min="1" max="10000" step="1" value="" placeholder="%" inputmode="decimal"${desl}><span>%</span></label>
    </div>
    <div class="campos-eixo">
      ${['x', 'y', 'z'].map((e, k) => `<label class="campo-eixo" title="${['Largura (X)', 'Profundidade (Y)', 'Altura (Z)'][k]} em mm"><span class="pre">${['L', 'P', 'A'][k]}</span><input type="number" id="pecas-mm-${e}" step="0.1" min="0.1" value="${s.caixa ? valor(s.caixa.max[k] - s.caixa.min[k]) : ''}" inputmode="decimal"${desl}></label>`).join('')}
    </div>
    <label class="interruptor" title="Mudar uma medida muda as outras na mesma proporção"><input type="checkbox" id="pecas-proporcao"${s.proporcao ? ' checked' : ''}${desl}><span class="chave" aria-hidden="true"></span><span>Manter a proporção</span>${icone('cadeado', 'icone icone-fim')}</label>
    ${n > 1 ? `<div class="segmentos pequenos" role="group" aria-label="Com várias peças">
      ${segmento('pecas-juntas', 'juntas', s.juntas ? 'juntas' : 'cada', 'Juntas', 'O conjunto muda de tamanho como um bloco (as peças se afastam)')}
      ${segmento('pecas-juntas', 'cada', s.juntas ? 'juntas' : 'cada', 'Cada uma', 'Cada peça muda de tamanho no lugar dela')}
    </div>` : ''}
    </div>
    ${s.grandeDemais ? `<p class="aviso-tamanho" id="aviso-tamanho" data-f="tamanho caber">${esc(s.grandeDemais)}</p>` : ''}
    <div class="grupo-f" data-f="caber">
    <p class="dica">Diminui a peça sem deformar até caber nos 256 × 256 × 256 mm da A1. Para manter o tamanho, use Cortar › Caber na A1, que divide a peça em partes.</p>
    <div class="pe-painel"><button type="button" class="botao principal" data-pecas-caber title="Diminui (sem deformar) até caber na mesa da A1"${desl}>Caber na mesa</button></div>
    </div>
    <div class="grupo-f" data-f="deitar">
    <p class="dica">Toque numa face da peça: a peça vira com essa face para baixo, apoiada na mesa.</p>
    <div class="pe-painel"><button type="button" class="botao${s.deitar ? ' ativo-borda' : ' principal'}" data-pecas-deitar aria-pressed="${s.deitar}" title="Deitar pela face (F)">${s.deitar ? 'Toque na face que vai para baixo…' : 'Deitar pela face'}</button></div>
    </div>
    <div class="ajustes-espelho" role="group" aria-label="Espelhar" data-f="espelhar">
      ${[['x', 'Esquerda e direita'], ['y', 'Frente e trás'], ['z', 'Cima e baixo']].map(([e, nome]) => `<button type="button" class="botao" data-pecas-espelhar="${e}" title="Espelhar em ${e.toUpperCase()}"${desl}>${nome} <span class="nota">${e.toUpperCase()}</span></button>`).join('')}
    </div>
    <div class="grupo-f" data-f="juntar">
    <p class="dica">As peças escolhidas viram um objeto só, com uma parte para cada, como o Montar do Bambu Studio.${n > 1 ? '' : ' Escolha duas ou mais (Shift e clique, ou "Todas").'}</p>
    <div class="pe-painel"><button type="button" class="botao principal" data-pecas-juntar title="As peças escolhidas viram um objeto só, com uma parte para cada (como montar no Bambu)"${n > 1 ? '' : ' disabled'}>Juntar</button></div>
    </div>
    <div class="grupo-f" data-f="separar">
    <p class="dica">Cada parte do objeto vira uma peça solta. Numa peça de uma parte só, cada casca solta vira uma peça.</p>
    <div class="pe-painel"><button type="button" class="botao principal" data-pecas-separar title="Cada parte vira uma peça; numa peça de uma parte só, cada casca solta vira uma peça"${desl}>Separar</button></div>
    </div>
    <div class="grupo-f" data-f="arrumar">
    <p class="dica">Arruma as peças da maior para a menor, a partir do centro. O que não couber vai para uma placa nova.</p>
    <div class="pe-painel">
      <button type="button" class="botao principal" data-pecas-arrumar="placa" title="Arruma as peças da placa, da maior para a menor, a partir do centro">Arrumar a placa</button>
      <button type="button" class="botao" data-pecas-arrumar="todas" title="Arruma todas as placas (o que não couber vai para uma placa nova)">Arrumar todas</button>
    </div>
    </div>
    <div class="grupo-f" data-f="duplicar">
    <label class="campo-mm" title="Quantas cópias"><span class="pre">Cópias</span><input type="number" id="pecas-copias" min="1" max="50" step="1" value="${s.copias}" inputmode="numeric"${desl}></label>
    <div class="ajustes-selecao">
      <button type="button" class="botao" data-pecas-copiar title="Copiar (Ctrl+C)"${desl}>Copiar</button>
      <button type="button" class="botao" data-pecas-colar title="Colar (Ctrl+V)"${s.podeColar ? '' : ' disabled'}>Colar</button>
    </div>
    <button type="button" class="botao botao-perigo" data-pecas-excluir title="Excluir (Delete)"${tem && n < s.total ? '' : ' disabled'}>Excluir ${n > 1 ? `${n} peças` : 'peça'}</button>
    <div class="pe-painel"><button type="button" class="botao principal" data-pecas-duplicar title="Duplicar (as cópias vão para um lugar livre da mesma placa)"${desl}>Duplicar</button></div>
    </div>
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
    <span class="conta-sel${n ? '' : ' vazia'}" id="barra-pecas-conta">${n ? (n === 1 ? esc(s.escolhidas[0].nome) : `${n} peças`) : 'toque numa peça'}</span>
    <button type="button" class="chip-sel${s.somar ? ' ativo' : ''}" data-pecas-somar aria-pressed="${s.somar}" aria-label="Escolher várias" title="Cada toque soma uma peça">＋</button>
    <button type="button" class="chip-sel" data-pecas-todas aria-label="Escolher todas" title="Todas (Ctrl+A)">Todas</button>
    <button type="button" class="chip-sel" data-pecas-centralizar aria-label="Centralizar na placa" title="Centralizar na placa"${desl}>⌖</button>
    <button type="button" class="chip-sel" data-pecas-girar="90" aria-label="Girar 90° em Z" title="Girar 90° em Z"${desl}>↻</button>
    <button type="button" class="chip-sel${s.deitar ? ' ativo' : ''}" data-pecas-deitar aria-pressed="${s.deitar}" aria-label="Deitar pela face" title="Deitar pela face (F)">⤓</button>
    <button type="button" class="chip-sel" data-pecas-duplicar aria-label="Duplicar" title="Duplicar"${desl}>⧉</button>
    <button type="button" class="chip-sel" data-pecas-excluir aria-label="Excluir" title="Excluir (Delete)"${n && n < s.total ? '' : ' disabled'}><svg aria-hidden="true"><use href="#i-lixo"/></svg></button>
    <button type="button" class="chip-sel" data-pecas-modo aria-label="Sair do modo Peças" title="Sair (Esc)">✕</button>`;
}
