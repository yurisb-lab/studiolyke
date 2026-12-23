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

const seta = (g) => `<strong class="purga-poupa">−${gramas(g)}</strong>`;

/** Cada opção de como gastar menos: título, explicação e o botão. */
function textoDaOpcao(o, { corDe, nomeDe }) {
  const bola = (c) => `<span class="bolinha" style="background:${esc(corDe(c))}"></span>`;
  switch (o.tipo) {
    case 'girar': return { titulo: `Girar "${esc(o.nome)}"`, texto: `${o.jeito.charAt(0).toUpperCase()}${o.jeito.slice(1)}. Assim ela apoia na mesa e as cores se misturam em menos camadas.`, botao: 'Girar' };
    case 'juntar': return { titulo: `Juntar duas cores parecidas ${bola(o.de)}${bola(o.para)}`, texto: `Tudo que é ${esc(nomeDe(o.de))} passa para ${esc(nomeDe(o.para))}, no modelo todo.`, botao: 'Juntar as cores' };
    case 'detalhes': return { titulo: 'Destacar os detalhes', texto: `${o.quantos === 1 ? 'Um detalhe pintado vira uma peça' : `${o.quantos} detalhes pintados viram peças`} de uma cor só, impressas deitadas e encaixadas depois.`, botao: 'Ver os detalhes' };
    case 'marchetaria': return { titulo: `Marchetaria em "${esc(o.nome)}"`, texto: `As ${o.cores} cores da face plana viram um quebra-cabeça: a base e as peças, cada cor na placa dela. Depois você encaixa e cola.`, botao: 'Ver as cores' };
    case 'faixas': return { titulo: `Faixas maciças em "${esc(o.nome)}"`, texto: `${o.quantas} faixas retas: cada altura com uma cor só. A listra pode sair da marca em relevo.`, botao: 'Ver as faixas' };
    case 'placas': return { titulo: 'Uma placa para cada cor', texto: `As peças vão para ${o.grupos.length} placas, separadas por cor.`, botao: 'Separar em placas' };
    default: return { titulo: `Imprimir ${o.vezes} de uma vez`, texto: `A purga é quase a mesma para uma ou ${o.vezes} cópias: sai ≈ ${gramas(o.porPeca)} por cópia em vez de ${gramas(o.agora)}.`, botao: 'Fazer cópias' };
  }
}

/** "Como gastar menos" (3.4b): o botão que procura, ou a lista já pronta. */
function htmlDicas(p, d, nomes) {
  if (!d || d.placa !== p.placa) return `<button type="button" class="botao principal" data-purga-dicas>${icone('sugerir')}Como gastar menos</button>`;
  const notas = d.notas.map((n) => `<p class="dica">Girar "${esc(n.nome)}" (${n.jeito}) pouparia ≈ ${gramas(n.economia)}, mas ela ficaria mal apoiada ou pediria muito suporte.</p>`).join('');
  return `<h4>Como gastar menos</h4>
    ${d.opcoes.length ? `<ul class="purga-opcoes" id="purga-opcoes">${d.opcoes.map((o, i) => {
    const t = textoDaOpcao(o, nomes);
    return `<li data-tipo="${o.tipo}"><div class="purga-opcao"><span>${t.titulo}</span>${o.economia > 0 ? seta(o.economia) : ''}</div><p class="dica">${t.texto}</p><button type="button" class="botao" data-purga-usar="${i}">${t.botao}</button></li>`;
  }).join('')}</ul>${d.opcoes.length > 1 ? '<p class="dica">Cada economia é daquela opção sozinha: elas não se somam.</p>' : ''}` : '<p class="dica" id="purga-sem-opcao">Não achei nada que poupe bem nesta placa.</p>'}
    ${notas}`;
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
    ${p.umaCor && p.torre ? `<p class="dica" id="purga-torre">Cada camada usa uma cor só: no Bambu Studio dá para desligar a torre de limpeza (Prime tower, na aba Outros).</p>` : ''}
    ${p.trocas ? `${htmlDicas(p, s.dicas, { corDe, nomeDe })}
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
