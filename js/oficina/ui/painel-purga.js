// Painel "Purga" (3.4): quanto filamento vai para o lixo nas trocas de cor, em que altura e
// por causa de qual cor.

import { icone } from '../../base/ui/icones.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
export const gramas = (g) => `${fmt(g, g < 10 ? 1 : 0)} g`;
export const vezes = (n) => `${fmt(n, 0)} ${n === 1 ? 'troca' : 'trocas'} de cor`;
/** "45 min", "5 h 30 min". */
export function tempo(min) {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

const nomeDaPlaca = (p) => (p.placa < 0 ? 'Fora das placas' : `Placa ${p.placa + 1}`);

/** A placa mostrada: a escolhida, ou a que mais gasta. */
export function placaDaVez(s) {
  const l = s.analise.placas;
  return l.find((p) => p.placa === s.placa) || l.reduce((a, b) => (b.gramas > a.gramas ? b : a), l[0]);
}

/** Barras deitadas, da altura mais alta (em cima) para a mesa (embaixo), como a peça. */
function grafico(p) {
  const { faixas, cara } = p.alturas, maior = Math.max(...faixas.map((f) => f.gramas));
  const na = (f) => cara && f.z0 >= cara.z0 && f.z1 <= cara.z1;
  return `<ol class="purga-alturas" id="purga-alturas" aria-label="Purga em cada altura da peça">${[...faixas].reverse().map((f) => {
    const texto = `De ${fmt(f.z0)} a ${fmt(f.z1)} mm: ${f.trocas ? `${vezes(f.trocas)}, ${gramas(f.gramas)}` : 'nenhuma troca'}`;
    return `<li class="${na(f) ? 'cara' : ''}" title="${esc(texto)}" aria-label="${esc(texto)}"><span class="purga-z">${fmt(f.z0, 0)}</span><span class="purga-trilho"><span class="purga-barra" style="width:${maior ? (100 * f.gramas) / maior : 0}%"></span></span></li>`;
  }).join('')}</ol>
  <p class="dica purga-eixo">Altura em mm, com a mesa embaixo. Barra maior, mais purga.</p>`;
}

/** @param {{ purga: object (estado.purga), corDe, nomeDe }} s */
export function htmlPurga({ purga: s, corDe, nomeDe }) {
  const an = s.analise;
  const intro = '<p class="dica">A cada troca de cor, a A1 joga fora o resto da cor anterior. Aqui você vê quanto isso gasta antes de fatiar.</p>';
  if (!an) return `${intro}<div class="pe-painel"><button type="button" class="botao principal" data-purga-medir>${icone('purga')}Medir a purga</button></div>`;
  const pe = `<div class="pe-painel"><button type="button" class="botao discreto" data-purga-medir>Medir de novo</button></div>`;
  if (!an.trocas) {
    const uma = an.placas.some((p) => p.umaCor);
    return `${intro}<p class="purga-numero" id="purga-numero"><strong>0 g</strong> <span>nenhuma troca de cor</span></p>
      <p class="dica">${an.corSuave ? 'As cores deste modelo ainda são de textura. Use Consertar › Cores do AMS e meça de novo.' : uma ? 'Cada camada tem uma cor só.' : 'Cada placa usa uma cor só.'}</p>${pe}`;
  }
  const p = placaDaVez(s), bola = (c) => `<span class="bolinha" style="background:${esc(corDe(c))}"></span>`;
  const cores = p.cores.filter((c) => c.economia > 0.05), pecas = p.pecas.filter((x) => x.trocas);
  return `${intro}
    ${an.placas.length > 1 ? `<label class="campo-linha"><span>Placa</span><select id="purga-placa" class="seletor-filamento">${an.placas.map((x) => `<option value="${x.placa}"${x === p ? ' selected' : ''}>${nomeDaPlaca(x)}: ${x.trocas ? gramas(x.gramas) : 'sem troca'}</option>`).join('')}</select></label>` : ''}
    <p class="purga-numero" id="purga-numero"><strong>≈ ${gramas(p.gramas)}</strong> <span>de purga</span></p>
    <p class="dica" id="purga-resumo">${vezes(p.trocas)}${p.minutos >= 1 ? ` · cerca de ${tempo(p.minutos)} só trocando` : ''}${p.torre ? ` · torre: ≈ ${gramas(p.torre)}` : ''}</p>
    ${p.trocas ? `
    <h4>Onde gasta</h4>
    ${grafico(p)}
    <button type="button" class="botao" data-purga-faixa aria-pressed="${!!s.faixa}">${icone('camada')}${s.faixa ? 'Esconder na peça' : `Mostrar na peça: ${fmt(p.alturas.cara.z0, 0)} a ${fmt(p.alturas.cara.z1, 0)} mm`}</button>
    ${cores.length > 1 ? `<h4>O que cada cor custa</h4>
    <ul class="purga-lista" id="purga-cores">${cores.map((c) => `<li>${bola(c.cor)}<span>${esc(nomeDe(c.cor))}</span><strong>${gramas(c.economia)}</strong></li>`).join('')}</ul>
    <p class="dica">Quanto a placa deixaria de gastar sem aquela cor.</p>` : ''}
    ${pecas.length > 1 ? `<h4>Cada peça sozinha na placa</h4>
    <ul class="purga-lista" id="purga-pecas">${pecas.slice(0, 8).map((x) => `<li><span>${esc(x.nome)}</span><strong>${gramas(x.gramas)}</strong></li>`).join('')}</ul>` : ''}` : ''}
    <p class="dica" id="purga-nota">Estimativa, com camada de ${fmt(an.camada, 2)} mm${an.doArquivo ? ' e a tabela de purga deste arquivo' : ' e a tabela de purga da sua A1'}. O número certo aparece no Bambu Studio depois de fatiar.</p>
    ${pe}`;
}
