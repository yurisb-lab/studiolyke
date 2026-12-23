// Painel "Dividir automático" (etapa 2.6): a receita, os ajustes, a prévia de cada cor e
// de cada peça grande, os avisos e "Aplicar tudo". Mora no lugar do painel do Corte.

import { icone } from '../../base/ui/icones.js';
import { NOMES_ACAO, NOMES_CONECTOR, CONECTORES, ACOES, acoesPossiveis, todasAsReceitas, PROFUNDIDADE_MIN, PROFUNDIDADE_MAX } from '../nucleo/receitas-divisao.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const area = (a) => (a < 100 ? `${fmt(a, 0)} mm²` : `${fmt(a / 100, 1)} cm²`);
const interruptor = (id, ligado, texto, titulo = '') => `<label class="interruptor"${titulo ? ` title="${esc(titulo)}"` : ''}><input type="checkbox" id="${id}"${ligado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${texto}</span></label>`;
const opcoes = (lista, atual, nomes) => lista.map((v) => `<option value="${v}"${v === atual ? ' selected' : ''}>${esc(nomes[v] || v)}</option>`).join('');

export const NOMES_TIPO = { casquinha: 'casquinha pintada', macica: 'parte maciça' };

/** Quantos passos "Aplicar tudo" vai fazer (o tamanho conta 1 por peça grande). */
export function contarPassos(auto) {
  const r = auto.receita;
  const a = auto.acoes;
  let n = a.includes('incrustar') ? 1 : 0;
  n += a.filter((x) => x === 'separar' || x === 'recortar').length;
  if (r.corpo && auto.corpo) n++;
  if (r.caber) n += (auto.analise.tamanho || []).filter((t) => !t.cabe).length;
  if (r.arrumar && n) n++;
  return n;
}

/**
 * @param {{ auto, filamentos: {n, cor, rotulo}[], corDe: (n) => string }} s
 */
export function htmlAutomatico(s) {
  const a = s.auto;
  const r = a.receita;
  const an = a.analise;
  const receitas = todasAsReceitas(a.receitas);
  const minha = !r.pronta && (a.receitas && a.receitas.lista || []).some((x) => x.nome === r.nome);
  const itens = an.regioes.map((g, i) => {
    const acao = a.acoes[i];
    const extra = g.tipo === 'macica'
      ? `${fmt(g.espessura, 0)} mm de espessura${g.separar && !g.separar.bom ? ' · o corte reto não solta bem' : ''}`
      : '';
    return `<div class="auto-item${a.ver === i ? ' vendo' : ''}" data-auto-item="${i}">
      <span class="bolinha" style="background:${esc(s.corDe(g.cor))}"></span>
      <span class="auto-nome">${esc(g.nome)}</span>
      <button type="button" class="botao pequeno" data-auto-ver="${i}" aria-pressed="${a.ver === i}" title="Mostrar na peça">Ver</button>
      <span class="auto-info">${area(g.area)} · ${NOMES_TIPO[g.tipo]}${extra ? ` · ${extra}` : ''}</span>
      <select data-auto-acao="${i}" aria-label="O que fazer com ${esc(g.nome)}">${opcoes(acoesPossiveis(g), acao, NOMES_ACAO)}</select>
    </div>`;
  }).join('');
  const grandes = (an.tamanho || []).map((t) => `<div class="auto-item">
      <span class="bolinha" style="background:var(--destaque)"></span>
      <span class="auto-nome">${esc(t.nome)}</span><span></span>
      <span class="auto-info">${!r.caber ? 'não cabe na A1 (a receita não divide)' : t.cabe ? `cabe na A1 girando${t.jeito && t.jeito.diagonal ? ' (na diagonal)' : ''}` : `${t.partes} partes para caber na A1`}</span>
    </div>`).join('');
  const regras = s.filamentos.map((f) => `<span class="bolinha" style="background:${esc(f.cor)}" title="${esc(f.rotulo)}"></span>
      <select data-auto-regra="${f.n}" aria-label="Regra do filamento ${esc(f.rotulo)}">
        <option value=""${r.porFilamento[f.n] ? '' : ' selected'}>${esc(f.rotulo)}: pelo tipo da mancha</option>
        ${ACOES.map((v) => `<option value="${v}"${r.porFilamento[f.n] === v ? ' selected' : ''}>${esc(f.rotulo)}: ${esc(NOMES_ACAO[v])}</option>`).join('')}
      </select>`).join('');
  const passos = contarPassos(a);
  return `
    ${a.modificada ? '<p class="dica">Receita mudada (não salva): dê um nome em "Ajustes" para guardar.</p>' : ''}
    <label class="campo-linha"><span>Receita</span><select id="auto-receita" class="seletor-filamento">
      ${receitas.map((x) => `<option value="${esc(x.nome)}"${x.nome === r.nome ? ' selected' : ''}>${esc(x.nome)}${x.pronta ? '' : ' (minha)'}</option>`).join('')}
    </select></label>
    <details class="auto-ajustes"${a.ajustesAbertos ? ' open' : ''}>
      <summary>Ajustes da receita</summary>
      <h4>Cores</h4>
      ${interruptor('auto-cores', r.cores, 'Separar por cor')}
      <label class="campo-linha" title="Profundidade da camada de cada casquinha (olho, sorriso)"><span>Incrustar</span><input type="number" id="auto-profundidade" min="${PROFUNDIDADE_MIN}" max="${PROFUNDIDADE_MAX}" step="0.1" value="${r.profundidade}" inputmode="decimal"><span>mm</span></label>
      <label class="campo-linha"><span>Partes maciças</span><select id="auto-macicas" class="seletor-filamento">${opcoes(ACOES, r.macicas, NOMES_ACAO)}</select></label>
      <label class="campo-linha"><span>Conector delas</span><select id="auto-conector-macicas" class="seletor-filamento">${opcoes(CONECTORES, r.conectorMacicas, NOMES_CONECTOR)}</select></label>
      ${regras ? `<p class="rotulo-pequeno">Regra por filamento (opcional):</p><div class="auto-regras">${regras}</div>` : ''}
      <h4>Corpo</h4>
      ${interruptor('auto-corpo', r.corpo, 'Dividir o corpo do boneco', 'Se a peça for um boneco inteiro: separa cabeça, tronco, braços e pernas, com pinos')}
      <h4>Tamanho</h4>
      ${interruptor('auto-caber', r.caber, 'Dividir o que não cabe na A1')}
      <div class="segmentos" role="group" aria-label="Prioridade da divisão">
        <button type="button" class="segmento${r.prioridade === 'partes' ? ' ativo' : ''}" data-auto-prioridade="partes" aria-pressed="${r.prioridade === 'partes'}">Menos partes</button>
        <button type="button" class="segmento${r.prioridade === 'emendas' ? ' ativo' : ''}" data-auto-prioridade="emendas" aria-pressed="${r.prioridade === 'emendas'}">Emendas menores</button>
      </div>
      ${interruptor('auto-deitadas', r.deitadas, 'Só partes deitadas')}
      ${interruptor('auto-esconder', r.esconder, 'Esconder as emendas', 'Evita cortar no meio de um detalhe pintado ou incrustado (olho, boca) e na frente da peça')}
      <label class="campo-linha"><span>Conector das emendas</span><select id="auto-conector-tamanho" class="seletor-filamento">${opcoes(CONECTORES, r.conectorTamanho, NOMES_CONECTOR)}</select></label>
      ${interruptor('auto-numeros', r.numeros, 'Gravar o número nas emendas')}
      ${interruptor('auto-arrumar', r.arrumar, 'Arrumar as placas no fim')}
      <form class="salvar-selecao" id="form-auto-receita">
        <input type="text" id="auto-nome-receita" maxlength="40" autocomplete="off" placeholder="Nome da receita" aria-label="Nome da receita" value="${a.modificada || r.pronta ? '' : esc(r.nome)}">
        <button type="submit" class="botao">Salvar receita</button>
      </form>
      ${minha ? `<button type="button" class="botao discreto" data-auto-apagar>Apagar "${esc(r.nome)}"</button>` : ''}
    </details>
    ${(an.listras || []).map((l) => `<p class="dica">Listras em <strong>${esc(l.nome)}</strong>: ${l.cortes} borda${l.cortes === 1 ? '' : 's'} reta${l.cortes === 1 ? '' : 's'} entre cores. Dá para cortar nelas, cada faixa numa cor.</p>
    <button type="button" class="botao" data-faixas-abrir="${l.objeto}">${icone('faixas')}Fatiar nas faixas: ${esc(l.nome)}</button>`).join('')}
    <h4>Cores${an.regioes.length ? ` (${an.regioes.length})` : ''}</h4>
    ${an.regioes.length ? `<div class="auto-lista">${itens}</div>` : '<p class="dica">Nenhuma mancha de outra cor para separar.</p>'}
    ${r.corpo && a.corpo ? `<h4>Corpo (${a.corpo.partes.length + 1} partes)</h4>
    <div class="auto-lista"><div class="auto-item" data-auto-corpo><span class="bolinha" style="background:var(--destaque)"></span><span class="auto-nome">${esc(a.corpo.nome)}</span><span></span>
      <span class="auto-info">${esc([a.corpo.corpo, ...a.corpo.partes].join(', '))}: com pinos ou biscoito, o que couber</span></div></div>
    <p class="dica">Para mover um corte ou escolher o encaixe, use "Dividir boneco".</p>` : ''}
    <h4>Tamanho</h4>
    ${grandes ? `<div class="auto-lista">${grandes}</div><p class="dica">A divisão no tamanho é refeita na hora de aplicar, depois das cores (as peças separadas mudam o tamanho do que sobra).</p>` : '<p class="dica">Cada peça cabe na mesa da A1.</p>'}
    ${(an.avisos || []).map((x) => `<p class="aviso-corte">${esc(x)}</p>`).join('')}
    <p class="dica">Cada passo entra no histórico: dá para desfazer (Ctrl+Z) ou mudar um passo depois.</p>
    <div class="pe-painel">
    <button type="button" class="botao principal botao-cortar" data-auto-aplicar${passos ? '' : ' disabled'}>Aplicar tudo${passos ? ` (${passos} passo${passos === 1 ? '' : 's'})` : ''}</button>
    <button type="button" class="botao discreto" data-auto-sair>Cancelar</button>
    </div>`;
}
