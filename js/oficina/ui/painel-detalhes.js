// Painel "Destacar detalhe" (2.12): os detalhes pintados que viram peça (olho, pupila,
// sobrancelha, brasão), quem está dentro de quem e quanto cada um entra na peça de baixo.
// Mora no lugar do painel do Corte, como as faixas e o encaixar peças.

import { icone } from '../../base/ui/icones.js';
import { DETALHE } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const FUNDOS = [1, 1.5, 2, 3, 4]; // mm
const GRANDE = 30; // mm: maior que isso não vem marcado (é roupa, não detalhe)

/** Os detalhes que dão para destacar, cada um seguido dos que estão dentro dele: [{ d, nivel }]. */
export function emOrdem(analise) {
  const bons = analise.detalhes.filter((d) => !d.motivo), ids = new Set(bons.map((d) => d.id)), saida = [];
  const por = (pai, nivel) => { for (const d of bons) if ((ids.has(d.dentro) ? d.dentro : null) === pai) { saida.push({ d, nivel }); por(d.id, nivel + 1); } };
  por(null, 0);
  return saida;
}

/** Os que vêm marcados: do tamanho de um detalhe. */
export function sugeridos(analise) {
  const s = new Set();
  for (const { d } of emOrdem(analise)) if (Math.max(...d.tamanho) <= GRANDE) marcar(analise, s, d.id, true);
  return s;
}

/** Marca ou desmarca. Quem está dentro vai junto (cada peça tem uma cor só); sem ele, o de fora também sai. */
export function marcar(analise, marcados, id, sim) {
  const lista = emOrdem(analise).map((x) => x.d), pai = (d) => analise.detalhes[d.dentro];
  const cerca = (a, b) => { for (let p = pai(b); p; p = pai(p)) if (p.id === a.id) return true; return false; };
  const este = analise.detalhes[id];
  for (const d of lista) {
    if (d.id !== id && !(sim ? cerca(este, d) : cerca(d, este))) continue;
    if (sim) marcados.add(d.id); else marcados.delete(d.id);
  }
}

/** @param {{ detalhes: object (estado.detalhes), corDe, nomeDe, perfil, grande }} s */
export function htmlDetalhes({ detalhes: s, corDe, nomeDe, perfil = null, grande = false }) {
  const an = s.analise, itens = emOrdem(an), nao = an.detalhes.filter((d) => d.motivo), n = s.marcados.size;
  const bola = (c) => `<span class="bolinha" style="background:${esc(corDe(c))}"></span>`;
  const item = ({ d, nivel }) => {
    const vendo = s.ver === d.id, nome = `${fmt(d.tamanho[0])} × ${fmt(d.tamanho[1])} mm`;
    return `<div class="auto-item detalhe-item${vendo ? ' vendo' : ''}" data-detalhe-item="${d.id}" style="--nivel:${Math.min(nivel, 3)}">
      <label class="detalhe-marca"><input type="checkbox" data-detalhe-marcar="${d.id}"${s.marcados.has(d.id) ? ' checked' : ''} aria-label="Destacar o detalhe de ${nome}, ${esc(nomeDe(d.cor))}"></label>
      <button type="button" class="encontro-ver" data-detalhe-ver="${d.id}" aria-pressed="${vendo}" title="Mostrar na peça">
        <span class="encontro-nome">${bola(d.cor)}<span class="auto-nome">${nome}</span></span>
        <span class="detalhe-onde">${nivel ? 'dentro do de cima' : `sobre ${esc(nomeDe(d.embaixo))}`}</span>
      </button>
    </div>`;
  };
  const motivos = new Map();
  for (const d of nao) motivos.set(d.motivo, (motivos.get(d.motivo) || 0) + 1);
  const fora = nao.length ? `<details class="detalhes-fora" id="detalhes-fora"><summary>${nao.length === 1 ? '1 detalhe não dá' : `${nao.length} detalhes não dão`} para destacar</summary>
    ${[...motivos].map(([m, k]) => `<p class="dica">${k}: ${esc(m)}.</p>`).join('')}</details>` : '';
  return `
    <p class="dica">Cada detalhe marcado vira uma peça solta de uma cor só, e a peça de baixo ganha o rebaixo dela. Toque num para ver onde está.</p>
    <h4>Detalhes${itens.length ? ` (${n} de ${itens.length})` : ''}</h4>
    ${itens.length ? `<div class="auto-lista" id="lista-detalhes">${itens.map(item).join('')}</div>` : `<p class="dica" id="detalhes-nenhum">${nao.length ? 'Nenhum detalhe desta peça dá para destacar.' : 'Não achei detalhe pintado: ele precisa ser uma mancha de uma cor só, cercada por outra cor, com pelo menos 1 mm de largura.'}</p>`}
    ${fora}
    ${(an.avisos || []).map((x) => `<p class="aviso-corte">${esc(x)}</p>`).join('')}
    ${itens.length ? `
    <label class="campo-linha"><span>Entra na peça</span><select id="detalhe-fundo" class="seletor-filamento">${FUNDOS.map((f) => `<option value="${f}"${f === (s.profundidade || DETALHE.profundidade) ? ' selected' : ''}>${fmt(f)} mm</option>`).join('')}</select></label>
    ${perfil ? `<p class="dica" id="detalhes-folga">Folga: <strong>${fmt(perfil.folga, 3)} mm</strong> por lado (${esc(perfil.nome)}). Para mudar, use Encaixar › Folgas.</p>` : ''}
    <p class="dica">Elas saem deitadas, em lugar livre da placa. Na hora de montar, a cola vai no fundo do rebaixo.</p>
    ${grande ? '<p class="aviso-corte" id="detalhes-grande">Modelo com mais de 1 milhão de triângulos: neste aparelho pode faltar memória. Use "Simplificar" antes.</p>' : ''}` : ''}
    <div class="pe-painel">
    ${itens.length ? `<button type="button" class="botao principal" data-detalhes-destacar${n ? '' : ' disabled'}>${icone('detalhe')}Destacar${n ? ` (${n})` : ''}</button>` : ''}
    <button type="button" class="botao discreto" data-detalhes-sair>Fechar</button>
    </div>`;
}
