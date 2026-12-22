// Painel "Encaixar peças" (etapa 2.10a): os encontros entre as peças separadas do modelo,
// quem entra em quem, quanto entra e os avisos. Nesta etapa ele só mostra; o encaixe em si
// chega na 2.10b. Mora no lugar do painel do Corte, como as faixas e o automático.

import { icone } from '../../base/ui/icones.js';

export const COR_ENTRA = '#F08A24'; // a peça que entra
export const COR_RECEBE = '#3B82C4'; // a que recebe

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });

/** Quem entra e quem recebe, com a troca feita à mão. */
export function papeis(e, trocados) {
  const outro = e.filho === e.a ? e.b : e.a;
  const troca = trocados && trocados.has(`${e.a}-${e.b}`) && !!e.medidas[outro];
  return troca ? { entra: outro, recebe: e.filho, trocado: true } : { entra: e.filho, recebe: outro, trocado: false };
}

const AREA_FINA = 5; // mm² de parede fina para avisar (menos que isso é só a beirada)

/** O que dizer de um encontro: { texto, avisos }. */
export function textoDoEncontro(e, m) {
  const c = m.conselho;
  const texto = {
    formato: e.tipo === 'encosta' ? `já assentada ${fmt(m.fundo)} mm, mas sem folga · encaixe no formato da peça` : `entra ${fmt(m.fundo)} mm · encaixe no formato da peça`,
    presa: `entra ${fmt(m.fundo)} mm`,
    pino: 'quase só encosta · encaixe com pino',
    colar: 'toca em pouca área · colar',
  }[c];
  const avisos = [];
  if (c === 'presa') avisos.push(`${fmt(m.prende * 100, 0)} % do encontro prende: talvez não dê para montar`);
  if (e.tipo === 'dentro') avisos.push('a peça está inteira por dentro da outra');
  if (c !== 'colar' && m.areaFina >= AREA_FINA) avisos.push(`parede fina na peça de fora (${fmt(m.areaFina, 0)} mm² com menos de 1,2 mm)`);
  return { texto, avisos };
}

/** @param {{ encontros: object }} s  estado.encontros */
export function htmlEncontros({ encontros: s }) {
  const an = s.analise, nomes = an.pecas.map((p) => p.nome);
  const itens = an.encontros.map((e, k) => {
    const p = papeis(e, s.trocados), { texto, avisos } = textoDoEncontro(e, e.medidas[p.entra]);
    const vendo = s.ver === k;
    return `<div class="auto-item encontro-item${vendo ? ' vendo' : ''}" data-encontro-item="${k}">
      <button type="button" class="encontro-ver" data-encontro-ver="${k}" aria-pressed="${vendo}" title="Mostrar só estas duas peças, afastadas">
        <span class="encontro-nome"><span class="bolinha" style="background:${COR_ENTRA}"></span>${esc(nomes[p.entra])}</span>
        <span class="encontro-nome"><span class="bolinha" style="background:${COR_RECEBE}"></span><span class="encontro-em">em</span> ${esc(nomes[p.recebe])}</span>
      </button>
      ${e.medidas[e.a] && e.medidas[e.b] ? `<button type="button" class="botao pequeno" data-encontro-trocar="${k}" aria-label="Trocar quem entra em quem" title="Trocar quem entra em quem">⇄</button>` : ''}
      <span class="auto-info">${esc(texto)}${avisos.map((a) => `<span class="encontro-aviso">${icone('aviso')} ${esc(a)}</span>`).join('')}</span>
    </div>`;
  }).join('');
  const n = an.encontros.length;
  const lista = (l) => l.map((i) => `<strong>${esc(nomes[i])}</strong>`).join(', ');
  const abertas = an.pecas.map((p, i) => (p.aberta ? i : -1)).filter((i) => i >= 0);
  const espalhadas = !n && nomes.length > 1;
  return `
    <h3>Encaixar peças</h3>
    <p class="dica">Onde as peças do modelo se encontram. Toque num encontro para ver as duas peças: a <strong style="color:${COR_ENTRA}">laranja</strong> entra na <strong style="color:${COR_RECEBE}">azul</strong>.</p>
    ${an.montagem ? '<p class="nota" id="encontros-montagem">As peças estão espalhadas nas placas: medi na posição montada, guardada no arquivo. As placas não mudam.</p>' : ''}
    <h4>Encontros${n ? ` (${n})` : ''}</h4>
    ${n ? `<div class="auto-lista" id="lista-encontros">${itens}</div>` : `<p class="dica" id="encontros-nenhum">${espalhadas ? 'Nenhuma peça toca em outra. Se elas estão espalhadas nas placas, abra o arquivo original, com o boneco montado.' : 'O modelo é uma peça só: separe antes com "✂ Plano" ou com "Recortar pela cor".'}</p>`}
    ${n && an.soltas.length ? `<p class="aviso-corte" id="encontros-soltas">Não encosta${an.soltas.length > 1 ? 'm' : ''} em nenhuma outra: ${lista(an.soltas)}. Impressa junto, cairia solta.</p>` : ''}
    ${n && abertas.length ? `<p class="aviso-corte" id="encontros-abertas">Com abertura na malha: ${lista(abertas)}. O encaixe precisa da peça fechada.</p>
    <button type="button" class="botao" data-encontros-tampar>Ir para Tampar as aberturas</button>` : ''}
    ${n ? '<p class="dica">Por enquanto o app só mostra os encontros e não muda o modelo. O botão de encaixar chega na próxima etapa.</p>' : ''}
    <button type="button" class="botao discreto" data-encontros-sair>Fechar</button>`;
}
