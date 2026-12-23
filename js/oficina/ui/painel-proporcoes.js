// Painéis "Proporções" (7.2a) e "Pose" (7.2b): cada parte do boneco com o tamanho dela. A escolhida abre os
// botões, o valor digitado e o jeito (tudo, só comprimento, só grossura).

import { icone } from '../../base/ui/icones.js';
import { JEITOS, PCT_MIN, PCT_MAX, GIRO_MAX, temAjuste } from '../nucleo/proporcoes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const PRONTOS = [50, 75, 125, 150, 200];
const PARES = { braco: 'Braços', mao: 'Mãos', perna: 'Pernas', pe: 'Pés' };
const ORDEM = ['cabeca', 'braco', 'mao', 'perna', 'pe', 'quadril', 'parte'];

/**
 * As linhas da lista: os dois lados numa linha só quando "juntos". Devolve { linhas: [{ chave,
 * nome, tipo, ids }], presas: [nomes] (coladas no corpo: não mudam sozinhas) }.
 */
export function linhasDasPartes(cortes, juntas, juntos) {
  const soltas = cortes.filter((c) => juntas.get(c.id) && juntas.get(c.id).solta), presas = cortes.filter((c) => c.tipo !== 'quadril' && !soltas.includes(c)).map((c) => c.nome);
  const temPerna = soltas.some((c) => c.tipo === 'perna'), linhas = [];
  for (const c of [...soltas].sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo))) {
    if (c.tipo === 'quadril' && temPerna) continue;
    const par = juntos && PARES[c.tipo] && c.lado ? linhas.find((l) => l.chave === c.tipo) : null;
    if (par) { par.ids.push(c.id); par.nome = PARES[c.tipo]; continue; }
    linhas.push({ chave: juntos && PARES[c.tipo] && c.lado ? c.tipo : `p${c.id}`, nome: c.nome, tipo: c.tipo, ids: [c.id] });
  }
  return { linhas, presas };
}

const valor = (a, modo) => {
  if (modo !== 'pose') return Math.abs(a.pct - 100) > 0.05 ? `${Math.round(a.pct)} %` : 'Mudar';
  const m = Math.max(...a.giro.map(Math.abs));
  return m > 0.05 ? `${Math.round(m)}°` : 'Girar';
};

/** O nome dos dois lados de cada giro: [para o lado −, para o lado +]. */
const GIROS = {
  cabeca: [['Olhar para cima', 'Para baixo'], ['Deitar à direita dele', 'À esquerda'], ['Virar à direita dele', 'À esquerda']],
  braco: [['Para trás', 'Para a frente'], ['Abaixar', 'Levantar'], ['Torcer para trás', 'Para a frente']],
  perna: [['Para trás', 'Para a frente'], ['Fechar', 'Abrir'], ['Ponta para fora', 'Para dentro']],
  outro: [['Para trás', 'Para a frente'], ['Para dentro', 'Para fora'], ['Torcer para um lado', 'Para o outro']],
};
GIROS.pe = [['Ponta para trás', 'Para a frente'], GIROS.outro[1], GIROS.perna[2]];

/** Os três giros da parte aberta. */
function htmlGiros(l, a) {
  return `<div class="boneco-ajustes" data-prop-chave="${l.chave}">
      ${(GIROS[l.tipo] || GIROS.outro).map(([menos, mais], e) => `<div class="prop-giro">
        <span class="prop-lados"><span>${menos}</span><span>${mais}</span></span>
        <input type="range" data-prop-giro="${e}" min="-${GIRO_MAX}" max="${GIRO_MAX}" step="1" value="${Math.round(a.giro[e])}" aria-label="${esc(l.nome)}: ${menos.toLowerCase()} ou ${mais.toLowerCase()}, em graus">
        <span class="campo-mm"><input type="number" data-prop-graus="${e}" min="-${GIRO_MAX}" max="${GIRO_MAX}" step="1" value="${Math.round(a.giro[e])}" aria-label="Graus"><span>°</span></span>
      </div>`).join('')}
    </div>`;
}

/** Os controles da parte aberta. */
function htmlTamanho(l, a) {
  const pct = Math.round(a.pct);
  return `<div class="boneco-ajustes" data-prop-chave="${l.chave}">
      <div class="prop-prontos" role="group" aria-label="Tamanho de ${esc(l.nome)}">${PRONTOS.map((n) => `<button type="button" class="botao${pct === n ? ' ativo' : ''}" data-prop-pct="${n}" aria-pressed="${pct === n}">${n} %</button>`).join('')}</div>
      <input type="range" data-prop-regua min="${PCT_MIN}" max="${PCT_MAX}" step="5" value="${pct}" aria-label="Tamanho de ${esc(l.nome)}, em %">
      <label class="campo-linha"><span>Tamanho</span><span class="campo-mm"><input type="number" data-prop-valor min="${PCT_MIN}" max="${PCT_MAX}" step="1" value="${pct}" inputmode="decimal"><span>%</span></span></label>
      <div class="segmentos pequenos" role="group" aria-label="O que muda">${Object.entries(JEITOS).map(([k, n]) => `<button type="button" class="segmento${a.jeito === k ? ' ativo' : ''}" data-prop-jeito="${k}" aria-pressed="${a.jeito === k}">${n}</button>`).join('')}</div>
      ${l.tipo === 'braco' || l.tipo === 'perna' ? `<p class="dica">${l.tipo === 'braco' ? 'A mão vai junto com o braço.' : 'O pé vai junto com a perna.'}</p>` : ''}
    </div>`;
}

/** @param {{ boneco, corDaParte, nome, modo }} s  O painel inteiro. */
export function htmlProporcoes({ boneco: s, corDaParte, nome }) {
  const pose = s.modo === 'pose';
  const fechar = '<button type="button" class="botao discreto" data-boneco-sair>Fechar</button>';
  if (s.emPecas) {
    return `<p class="aviso-corte">Este boneco já vem em ${s.emPecas} peças separadas.</p>
    ${s.montadas ? `<p class="dica">Junte num objeto só para mudar o boneco inteiro: cada peça vira uma parte dele, com a cor dela.</p>
    <button type="button" class="botao principal" data-prop-juntar>${icone('juntar')}Juntar as ${s.emPecas} e achar as partes</button>` : '<p class="dica">Elas estão espalhadas na mesa. Para mudar uma (a cabeça, por exemplo), escolha a peça e use Mesa › Tamanho.</p>'}
    <button type="button" class="botao" data-boneco-forcar>Mudar só "${esc(nome)}"</button>
    <div class="pe-painel">${fechar}</div>`;
  }
  const { ajustes, juntas, aberta, avisos } = s.prop, juntos = s.prop.juntos[s.modo], { linhas, presas } = linhasDasPartes(s.cortes, juntas, juntos);
  const muda = [...ajustes.values()].some(temAjuste);
  const itens = linhas.map((l) => {
    const a = ajustes.get(l.ids[0]), sim = aberta === l.chave;
    return `<div class="auto-item faixa-item${sim ? ' vendo' : ''}" data-prop-item="${l.chave}">
      <span class="faixa-marca">${l.ids.map((id) => `<span class="bolinha" style="background:${corDaParte(id)}"></span>`).join('')}<span class="auto-nome">${esc(l.nome)}</span></span>
      <button type="button" class="botao pequeno boneco-ver" data-prop-ver="${l.chave}" aria-expanded="${sim}" aria-label="${sim ? 'Fechar' : 'Mudar'} ${esc(l.nome)}">${sim ? 'Pronto' : valor(a, s.modo)}</button>
      ${sim ? (pose ? htmlGiros(l, a) : htmlTamanho(l, a)) : ''}
    </div>`;
  }).join('');
  return `${linhas.length ? `<div class="auto-lista" id="lista-proporcoes">${itens}</div>` : '<p class="aviso-corte">Não achei uma parte que mude sozinha. Marque à mão a parte que quer mudar.</p>'}
    ${s.cortes.some((c) => c.lado) ? `<label class="interruptor"><input type="checkbox" data-prop-juntos${juntos ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Mudar os dois lados juntos</span></label>` : ''}
    <label class="interruptor"><input type="checkbox" data-prop-noar${s.prop.noAr[s.modo] ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Mostrar o que fica no ar</span></label>
    <div id="prop-avisos" aria-live="polite">${htmlAvisosDasProporcoes(avisos)}</div>
    ${presas.length ? `<p class="aviso-corte">Coladas no corpo, não mudam sozinhas: ${esc(presas.join(', '))}.</p>` : ''}
    ${s.analise.avisos.filter((x) => x.tipo !== 'deitado').map((x) => `<p class="dica">${esc(TEXTOS[x.tipo] || x.texto)}</p>`).join('')}
    <button type="button" class="botao" data-boneco-marcar="nova">＋ Marcar outra parte à mão</button>
    <p class="dica">Peça: <strong>${esc(nome)}</strong>. Nada é cortado: a junta estica junto.</p>
    <p class="dica">${pose ? 'Giros até uns 45° ficam lisos. Pose' : 'Proporções'} antes de cortar com pinos: os encaixes saem no lugar certo.</p>
    <div class="pe-painel prop-pe">
    <button type="button" class="botao principal" data-prop-aplicar${muda ? '' : ' disabled'}>${icone(s.modo)}Aplicar</button>
    <button type="button" class="botao discreto" data-prop-zerar${muda ? '' : ' disabled'}>Voltar tudo</button>
    ${fechar}
    </div>`;
}

const TEXTOS = {
  bracos: 'Não achei todos os braços: braço colado no corpo (mão no bolso, na cintura) não muda sozinho.',
  pernas: 'Não achei duas pernas separadas: juntas, coladas ou presas numa base, elas não mudam sozinhas.',
};

export const htmlAvisosDasProporcoes = (l) => (l || []).map((a) => `<p class="${a.tipo === 'livre' || a.tipo === 'area' ? 'dica' : 'aviso-corte'}" data-tipo="${a.tipo}">${esc(a.texto)}</p>`).join('')
  + ((l || []).some((a) => a.cortar) ? '<button type="button" class="botao" data-prop-dividir>Dividir as partes</button>' : '');
