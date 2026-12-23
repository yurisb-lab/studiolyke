// Painel "Marchetaria" (3.5): as faces planas pintadas, a cor que fica na base e quanto as
// peças entram nela. Mora no lugar do painel do Corte, como o Destacar detalhe.

import { icone } from '../../base/ui/icones.js';
import { MARCHETARIA } from '../padroes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const FUNDOS = [1, 1.5, 2, 3, 4]; // mm

/** @param {{ marchetaria: object (estado.marchetaria), corDe, nomeDe, perfil, grande }} s */
export function htmlMarchetaria({ marchetaria: s, corDe, nomeDe, perfil = null, grande = false }) {
  const { faces } = s.analise, boas = faces.filter((f) => !f.motivo), nao = faces.filter((f) => f.motivo), f = faces[s.face];
  const bola = (c) => `<span class="bolinha" style="background:${esc(corDe(c))}"></span>`;
  const tamanho = (x) => `${fmt(Math.max(...x.tamanho), 0)} × ${fmt(Math.min(...x.tamanho), 0)} mm`;
  const face = (x) => `<div class="auto-item marchetaria-face${x.id === s.face ? ' vendo' : ''}">
      <button type="button" class="encontro-ver" data-marchetaria-face="${x.id}" aria-pressed="${x.id === s.face}" title="Mostrar na peça">
        <span class="encontro-nome"><span class="auto-nome">${tamanho(x)}</span>${x.cores.map((c) => bola(c.cor)).join('')}</span>
        <span class="detalhe-onde">${esc(x.nome)}</span>
      </button>
    </div>`;
  const cor = (c) => `<label class="auto-item detalhe-item marchetaria-cor">
      <span class="detalhe-marca"><input type="radio" name="marchetaria-base" value="${c.cor}"${c.cor === s.base ? ' checked' : ''}></span>
      <span class="encontro-ver"><span class="encontro-nome">${bola(c.cor)}<span class="auto-nome">${esc(nomeDe(c.cor))}</span></span>
      <span class="detalhe-onde">${c.cor === s.base ? 'fica na base' : 'vira peça solta'} · ${fmt(c.area / 100)} cm²</span></span>
    </label>`;
  const fora = nao.length ? `<details class="detalhes-fora" id="marchetaria-fora"><summary>${nao.length === 1 ? '1 face não dá' : `${nao.length} faces não dão`}</summary>
    ${nao.map((x) => `<p class="dica">${esc(x.nome)}, ${tamanho(x)}: ${esc(x.motivo)}.</p>`).join('')}</details>` : '';
  const fundos = f ? FUNDOS.filter((x) => x <= f.profundidade) : [];
  return `
    <p class="dica">Cada cor da face vira uma peça solta que se encaixa na base, como um quebra-cabeça. Impressas em separado, não há troca de cor.</p>
    ${f ? '' : `<p class="dica" id="marchetaria-nenhuma">${nao.length ? 'Nenhuma face desta peça dá marchetaria.' : 'Não achei face plana com duas cores ou mais (de 1,5 cm² para cima). Para olho e brasão em superfície curva, use Destacar detalhe.'}</p>`}
    ${boas.length > 1 ? `<h4>Faces (${boas.length})</h4><div class="auto-lista" id="lista-faces">${boas.map(face).join('')}</div>` : ''}
    ${f ? `
    <h4>Cor que fica na base</h4>
    <div class="auto-lista" id="lista-cores-marchetaria" role="radiogroup" aria-label="Cor que fica na base">${f.cores.map(cor).join('')}</div>
    <label class="campo-linha"><span>Entra na base</span><select id="marchetaria-fundo" class="seletor-filamento">${fundos.map((x) => `<option value="${x}"${x === s.profundidade ? ' selected' : ''}>${fmt(x)} mm</option>`).join('')}</select></label>
    <label class="interruptor" title="Pinta a base inteira (lados, fundo e traços finos) com a cor dela"><input type="checkbox" id="marchetaria-uma"${s.umaCor ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Base de uma cor só</span></label>
    <p class="dica">${s.umaCor ? 'Os lados, o fundo e os traços finos também ficam na cor da base.' : f.lados ? 'A peça tem outras cores fora desta face: elas ficam pintadas na base, com troca de cor.' : 'Traço com menos de 1 mm não vira peça: ele fica pintado na base.'}</p>
    <label class="interruptor" title="As peças de cada cor vão para uma placa nova; a base fica onde está"><input type="checkbox" id="marchetaria-placas"${s.placas ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Uma placa para cada cor</span></label>
    <p class="dica">${s.placas ? 'Cada placa imprime com uma cor só: é assim que a purga some.' : 'Tudo na mesma placa: as cores ainda se misturam nas primeiras camadas.'}</p>
    ${perfil ? `<p class="dica" id="marchetaria-folga">Folga: <strong>${fmt(perfil.folga, 3)} mm</strong> (${esc(perfil.nome)}). Para mudar, use Encaixar › Folgas.</p>` : ''}
    ${grande ? '<p class="aviso-corte" id="marchetaria-grande">Modelo com mais de 1 milhão de triângulos: neste aparelho pode faltar memória. Use "Simplificar" antes.</p>' : ''}` : ''}
    ${fora}
    <div class="pe-painel">
    ${f ? `<button type="button" class="botao principal" data-marchetaria-fazer>${icone('marchetaria')}Fazer as peças</button>` : ''}
    <button type="button" class="botao discreto" data-marchetaria-sair>Fechar</button>
    </div>`;
}

/** Quanto entra de saída: o padrão, ou o que couber na face. */
export const fundoDeSaida = (f) => FUNDOS.filter((x) => x <= Math.min(f.profundidade, MARCHETARIA.profundidade)).pop();
