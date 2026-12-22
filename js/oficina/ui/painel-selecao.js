// Painel "Seleção" (ferramentas da esquerda) e a barrinha da seleção sobre a peça.

import { icone } from '../../base/ui/icones.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const NOMES_MODO = { cor: 'Cor', angulo: 'Ângulo', casca: 'Casca' };
export const NOMES_COMBINAR = { nova: 'Nova', somar: '＋ Somar', tirar: '− Tirar' };

const segmento = (grupo, valor, atual, texto, titulo = '') => `<button type="button" class="segmento${valor === atual ? ' ativo' : ''}" data-${grupo}="${valor}" aria-pressed="${valor === atual}"${titulo ? ` title="${esc(titulo)}"` : ''}>${texto}</button>`;

const cm2 = (mm2) => {
  const v = mm2 / 100;
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 2 : 1 })} cm²`;
};

const mm = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const bordaTexto = (v) => (Number(v) ? `${v > 0 ? '+' : '−'}${mm(Math.abs(v))} mm` : 'igual à pintura');
export const profundidadeTexto = (v) => `${mm(v)} mm`;

/** Texto curto do que está selecionado. */
export function textoResumo(resumo) {
  if (!resumo || !resumo.triangulos) return 'Nada selecionado';
  const pedacos = resumo.pedacos ? ` (${resumo.pedacos.toLocaleString('pt-BR')} ${resumo.suaves === resumo.pedacos ? 'cortados na linha da cor' : 'na borda da pintura'})` : '';
  return `${resumo.triangulos.toLocaleString('pt-BR')} triângulos${pedacos} · ${cm2(resumo.area)}`;
}

/**
 * @param {HTMLElement} el
 * @param {{opcoes, resumo, salvas: {nome}[], temModelo:boolean, temPintura:boolean, temCorSuave:boolean, corTocada:string|null, filamentos: {n, cor, rotulo}[]}} s
 */
export function renderizarSelecao(el, s) {
  const o = s.opcoes;
  const filamentos = s.filamentos || [];
  const juntar = new Set(o.incJuntar || []);
  const tem = !!(s.resumo && s.resumo.triangulos);
  const desl = s.temModelo ? '' : ' disabled';
  const salvas = (s.salvas || []).map((x, i) => `
    <li data-salva="${i}"><span class="nome-salva">${esc(x.nome)}</span>
      <span class="botoes-salva">
        <button type="button" class="botao pequeno-largo" data-usar-salva="${i}" title="Usar esta seleção">Usar</button>
        <button type="button" class="botao pequeno-largo" data-somar-salva="${i}" title="Somar à seleção atual" aria-label="Somar ${esc(x.nome)}">＋</button>
        <button type="button" class="botao discreto pequeno-largo" data-apagar-salva="${i}" aria-label="Apagar ${esc(x.nome)}">×</button>
      </span></li>`).join('');
  el.innerHTML = `
    <div class="segmentos" role="group" aria-label="Ferramenta de seleção">
      ${segmento('sel-ferramenta', 'varinha', o.ferramenta, 'Varinha', 'Varinha mágica (W): toque na peça')}
      ${segmento('sel-ferramenta', 'laco', o.ferramenta, 'Laço', 'Laço (L): desenhe um contorno na peça')}
      ${segmento('sel-ferramenta', 'pincel', o.ferramenta, 'Pincel', 'Pincel (B): pinte a região na peça')}
    </div>
    ${o.ferramenta === 'varinha' ? `
    <div class="segmentos" role="group" aria-label="A varinha pega pela">
      ${segmento('sel-modo', 'cor', o.modo, 'Cor', 'A região da mesma cor (pintura ou filamento)')}
      ${segmento('sel-modo', 'angulo', o.modo, 'Ângulo', 'Cresce até achar uma quina mais forte que o limite')}
      ${segmento('sel-modo', 'casca', o.modo, 'Casca', 'A peça solta inteira')}
    </div>
    ${o.modo === 'angulo' ? `<label class="campo-faixa"><span>Quina até <strong id="sel-angulo-valor">${o.angulo}°</strong></span>
      <input type="range" id="sel-angulo" min="5" max="180" step="1" value="${o.angulo}"></label>` : ''}
    ${o.modo === 'cor' && s.temCorSuave ? `<label class="campo-faixa" title="Quanto mais alta, mais tons parecidos com a cor tocada a varinha pega"><span>Tolerância <strong id="sel-tolerancia-valor">${Math.round(o.tolerancia)} %</strong></span>
      <input type="range" id="sel-tolerancia" min="0" max="100" step="1" value="${Math.round(o.tolerancia)}"></label>
      <p class="nota amostra-cor" id="sel-cor-tocada">${s.corTocada ? `<span class="bolinha" style="background:${esc(s.corTocada)}"></span> Cor tocada: ${esc(s.corTocada)}. Mexa na tolerância para refazer.` : 'Modelo colorido: toque na cor que quer pegar.'}</p>` : ''}
    ${o.modo === 'cor' ? `<label class="interruptor"><input type="checkbox" id="sel-contiguo"${o.contiguo ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Só a região tocada</span></label>` : ''}
    ` : o.ferramenta === 'pincel' ? `
    <label class="campo-faixa" title="Diâmetro do pincel ([ e ] mudam). Com a S Pen, a pressão afina o traço."><span>Pincel <strong id="sel-pincel-valor">${mm(o.pincel)} mm</strong></span>
      <input type="range" id="sel-pincel" min="0.5" max="60" step="0.5" value="${o.pincel}"></label>
    <p class="dica">Pinte o que quer pegar: cada traço soma ao que já está marcado (Alt ou "− Tirar" apaga). Cresce pela superfície, sem atravessar a peça. Dois dedos (ou o botão direito) mexem na vista.</p>` : '<p class="dica">Desenhe um contorno em volta do que quer pegar. Dois dedos (ou o botão direito) ainda mexem na vista.</p>'}
    ${o.ferramenta === 'varinha' && o.modo === 'casca' ? '' : `<label class="interruptor"><input type="checkbox" id="sel-visivel"${o.soVisivel ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Só faces visíveis</span></label>`}
    <div class="segmentos" role="group" aria-label="Juntar com a seleção atual">
      ${segmento('sel-combinar', 'nova', o.combinar, 'Nova')}
      ${segmento('sel-combinar', 'somar', o.combinar, '＋ Somar', 'Somar à seleção (Shift)')}
      ${segmento('sel-combinar', 'tirar', o.combinar, '− Tirar', 'Tirar da seleção (Alt)')}
    </div>
    <p class="info-selecao" id="info-selecao" data-triangulos="${s.resumo ? s.resumo.triangulos : 0}">${textoResumo(s.resumo)}</p>
    <div class="ajustes-selecao">
      <label class="campo-mm" title="Quanto crescer ou encolher"><input type="number" id="sel-mm" min="0.1" max="50" step="0.1" value="${o.mm}" inputmode="decimal"><span>mm</span></label>
      <button type="button" class="botao" data-sel-ajuste="crescer"${tem ? '' : ' disabled'}>Crescer</button>
      <button type="button" class="botao" data-sel-ajuste="encolher"${tem ? '' : ' disabled'}>Encolher</button>
      <button type="button" class="botao" data-sel-ajuste="inverter"${desl} title="Inverter (Ctrl+I)">Inverter</button>
      <button type="button" class="botao" data-sel-ajuste="tudo"${desl} title="Selecionar tudo (Ctrl+A)">Tudo</button>
      <button type="button" class="botao discreto" data-sel-ajuste="limpar"${tem ? '' : ' disabled'} title="Limpar (Ctrl+D)">Limpar</button>
    </div>
    <h3>Pintar</h3>
    <p class="dica">${s.temCorSuave ? 'A cor selecionada vira pintura do Bambu num filamento (a superfície é dividida na linha da cor). Recortar e Separar, abaixo, fazem isso sozinhos antes.' : 'A seleção vira pintura do Bambu no filamento escolhido.'}</p>
    <label class="campo-select"><span class="rotulo">Filamento</span><select id="pint-filamento" class="seletor-filamento">
      <option value="0"${!(o.pintFilamento > 0) ? ' selected' : ''}>${s.temCorSuave ? 'Novo (cor média da região)' : 'Novo'}</option>
      ${filamentos.map((f) => `<option value="${f.n}"${o.pintFilamento === f.n ? ' selected' : ''}>${esc(f.rotulo)}</option>`).join('')}
    </select></label>
    <button type="button" class="botao principal botao-recortar" data-pintar${tem ? '' : ' disabled'} title="Pintar a seleção (G)">${icone('pincel')}Pintar seleção</button>
    <h3>Separar isto</h3>
    <p class="dica">O app acha o melhor corte reto que solta a parte marcada (um braço, um tênis), passando pelo lugar mais estreito perto da borda, e corta só esse contorno. Depois você ajusta e corta, com conectores.</p>
    <button type="button" class="botao principal botao-recortar" data-separar-isto${tem ? '' : ' disabled'} title="Achar o corte reto que solta a parte marcada">⊘ Separar isto</button>
    <h3>Recortar</h3>
    <p class="dica">A seleção sai como uma peça maciça, cortada na linha onde a cor muda. O corpo fecha o corte na cor dele.</p>
    <label class="interruptor" title="Pega a região inteira da cor, inclusive o lado de trás que não aparece na tela"><input type="checkbox" id="rec-completar"${o.recCompletar !== false ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Completar pela cor (pega o lado de trás)</span></label>
    <label class="interruptor" title="Manchas pequenas de outra cor dentro da seleção (um logo, um cadarço) vão junto com a peça"><input type="checkbox" id="rec-buracos"${o.recBuracos !== false ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Levar junto as manchas pequenas</span></label>
    <div class="segmentos" role="group" aria-label="Onde fica a peça recortada">
      ${segmento('rec-posicao', 'deitada', o.recPosicao || 'deitada', 'Deitada ao lado', 'A peça vai para o lado do corpo, apoiada no corte, pronta para imprimir')}
      ${segmento('rec-posicao', 'no-lugar', o.recPosicao || 'deitada', 'No lugar', 'A peça fica onde estava (montada)')}
    </div>
    <label class="campo-select" title="A linha onde a cor muda segue cada pontinho da pintura. Alisada (ou reta), a face de encaixe sai lisa e igual nas duas peças."><span class="rotulo">Linha do corte</span><select id="rec-linha" class="seletor-filamento">
      <option value="alisar"${(o.recLinha || 'alisar') === 'alisar' ? ' selected' : ''}>Alisar (encaixe liso)</option>
      <option value="reto"${o.recLinha === 'reto' ? ' selected' : ''}>Reta (num plano)</option>
      <option value="seguir"${o.recLinha === 'seguir' ? ' selected' : ''}>Seguir a pintura</option>
    </select></label>
    ${o.recLinha === 'seguir' ? '' : `<label class="campo-faixa"><span>Pode sair da cor até <strong id="rec-faixa-valor">${mm(o.recFaixa ?? 1.5)} mm</strong></span>
      <input type="range" id="rec-faixa" min="0.3" max="5" step="0.1" value="${o.recFaixa ?? 1.5}"></label>
    <button type="button" class="botao" data-ver-linha${tem ? '' : ' disabled'} title="Mostra na peça a linha da cor (vermelha) e a linha do corte (verde), sem cortar">${icone('olho')}Ver a linha do corte</button>`}
    <div class="segmentos" role="group" aria-label="Encaixe nas faces do recorte">
      ${segmento('rec-encaixe', 'pino', o.recEncaixe || 'pino', 'Com pino', 'Um pino solto em cada face do recorte (plana ou curva), com furo nas duas peças, folga do perfil, chanfro e espaço para a cola')}
      ${segmento('rec-encaixe', 'nenhum', o.recEncaixe || 'pino', 'Sem pino', 'As peças só encostam na face do recorte (para colar direto)')}
    </div>
    <button type="button" class="botao principal botao-recortar" data-recortar${tem ? '' : ' disabled'} title="Recortar a seleção (Ctrl+X)">✂ Recortar seleção</button>
    <h3>Separar por cor (incrustação)</h3>
    <p class="dica">A cor vira uma camada que segue a superfície; o corpo ganha só o rebaixo. As duas viram partes do mesmo objeto, cada uma no seu filamento, prontas para o AMS.</p>
    <label class="campo-faixa"><span>Profundidade <strong id="inc-prof-valor">${mm(o.incProfundidade)} mm</strong></span>
      <input type="range" id="inc-prof" min="0.4" max="3" step="0.1" value="${o.incProfundidade}"></label>
    <div class="segmentos" role="group" aria-label="Direção da camada">
      ${segmento('inc-direcao', 'normais', o.incDirecao, 'Pela peça', 'Segue a curva da peça (bonecos, peças redondas)')}
      ${segmento('inc-direcao', 'z', o.incDirecao, 'Z', 'Reto para baixo (placas e chaveiros deitados)')}
      ${segmento('inc-direcao', 'x', o.incDirecao, 'X', 'Reto no eixo X')}
      ${segmento('inc-direcao', 'y', o.incDirecao, 'Y', 'Reto no eixo Y')}
    </div>
    <label class="campo-faixa" title="Engorda (+) ou afina (−) a camada pela superfície, sem mexer na pintura"><span>Borda <strong id="inc-borda-valor">${bordaTexto(o.incBorda)}</strong></span>
      <input type="range" id="inc-borda" min="-1" max="1" step="0.1" value="${o.incBorda}"></label>
    <div class="segmentos" role="group" aria-label="Suavizar a borda">
      ${segmento('inc-suavizar', '0', String(o.incSuavizar), 'Borda fiel', 'Segue o contorno exato da pintura')}
      ${segmento('inc-suavizar', '1', String(o.incSuavizar), 'Suave', 'Tira o serrilhado do contorno')}
      ${segmento('inc-suavizar', '2', String(o.incSuavizar), 'Bem suave', 'Arredonda mais (some com detalhes muito finos)')}
    </div>
    ${filamentos.length ? `<p class="rotulo-pequeno">Juntar com a cor selecionada (vira uma camada só):</p>
    <div class="chips-cores" role="group" aria-label="Cores para juntar">${filamentos.map((f) => `<button type="button" class="chip-cor${juntar.has(f.n) ? ' ativo' : ''}" data-inc-juntar="${f.n}" aria-pressed="${juntar.has(f.n)}" title="${esc(f.rotulo)}"><span class="bolinha" style="background:${esc(f.cor)}"></span>${f.n}</button>`).join('')}</div>` : ''}
    <label class="interruptor" title="Pega a região inteira da cor, inclusive o lado de trás que não aparece na tela"><input type="checkbox" id="inc-completar"${o.incCompletar !== false ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Completar pela cor (pega o lado de trás)</span></label>
    <button type="button" class="botao principal botao-recortar" data-incrustar${tem ? '' : ' disabled'} title="Separar a seleção por cor (Ctrl+Shift+X)">◧ Separar seleção</button>
    <button type="button" class="botao botao-recortar" data-incrustar-todas${s.temPintura ? '' : ' disabled'} title="Cada cor pintada do modelo vira a sua camada">Separar todas as cores</button>
    <h3>Seleções salvas</h3>
    <form class="salvar-selecao" id="form-salvar-selecao">
      <input type="text" id="sel-nome" placeholder="Nome (ex.: olho esquerdo)" maxlength="60" autocomplete="off"${tem ? '' : ' disabled'}>
      <button type="submit" class="botao"${tem ? '' : ' disabled'}>Salvar</button>
    </form>
    ${salvas ? `<ul class="lista-salvas" id="lista-salvas">${salvas}</ul>` : '<p class="nota">Nenhuma ainda. Elas vão junto com o projeto.</p>'}
    <p class="dica so-computador">Clique na peça para usar a varinha. Shift soma, Alt tira. W varinha · L laço · B pincel ([ ] tamanho) · G pinta · Ctrl+D limpa · Ctrl+X recorta · Ctrl+Shift+X separa por cor.</p>
    <p class="dica so-toque">Toque rápido na peça = varinha (no pincel, pinta). Use ＋ e − para somar ou tirar.</p>
  `;
}

const NOMES_FERRAMENTA = { varinha: 'Varinha', laco: 'Laço', pincel: 'Pincel' };
const PROXIMA = { varinha: 'laco', laco: 'pincel', pincel: 'varinha' };

/** Barrinha sobre a peça: ferramenta, quanto está selecionado, somar/tirar e limpar. */
export function renderizarBarraSelecao(el, s) {
  if (!s.temModelo) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const o = s.opcoes;
  const n = s.resumo ? s.resumo.triangulos : 0;
  el.innerHTML = `
    <button type="button" class="chip-sel" data-sel-ferramenta="${PROXIMA[o.ferramenta] || 'varinha'}" title="Trocar a ferramenta (varinha, laço, pincel)">${NOMES_FERRAMENTA[o.ferramenta] || 'Varinha'}</button>
    <span class="conta-sel">${n ? `${n.toLocaleString('pt-BR')} sel.` : 'nada sel.'}</span>
    <button type="button" class="chip-sel${o.combinar === 'somar' ? ' ativo' : ''}" data-sel-combinar="${o.combinar === 'somar' ? 'nova' : 'somar'}" aria-pressed="${o.combinar === 'somar'}" aria-label="Somar à seleção">＋</button>
    <button type="button" class="chip-sel${o.combinar === 'tirar' ? ' ativo' : ''}" data-sel-combinar="${o.combinar === 'tirar' ? 'nova' : 'tirar'}" aria-pressed="${o.combinar === 'tirar'}" aria-label="Tirar da seleção">−</button>
    <button type="button" class="chip-sel" data-separar-isto${n ? '' : ' disabled'} aria-label="Separar isto: achar o corte reto" title="Separar isto (corte reto)">⊘</button>
    <button type="button" class="chip-sel" data-recortar${n ? '' : ' disabled'} aria-label="Recortar a seleção" title="Recortar (Ctrl+X)">✂</button>
    <button type="button" class="chip-sel" data-incrustar${n ? '' : ' disabled'} aria-label="Separar por cor (incrustação)" title="Separar por cor (Ctrl+Shift+X)">◧</button>
    <button type="button" class="chip-sel" data-sel-ajuste="limpar"${n ? '' : ' disabled'} aria-label="Limpar a seleção">✕</button>`;
}
