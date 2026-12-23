// Painel "Encaixar peças" (2.10a a 2.10c): os encontros entre as peças separadas do modelo,
// quem entra em quem, quanto entra, os avisos, o tipo de encaixe de cada um e, depois de
// encaixar, a folga medida. Mora no lugar do painel do Corte, como as faixas e o automático.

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

const JA_TEM_FOLGA = 0.08; // mm de vão medido: já foi encaixada

/** O tipo e a profundidade de um encontro: o que o Yuri escolheu, ou o aconselhado. */
export function escolhaDe(s, e) {
  const { entra } = papeis(e, s.trocados), m = e.medidas[entra], an = s.analise;
  if (an.pecas[e.a].aberta || an.pecas[e.b].aberta) return { modo: 'nenhum', profundidade: null, aberta: true };
  let modo = 'nenhum';
  if (e.tipo !== 'dentro' && !e.comPino && !(e.tipo === 'encosta' && m.vao >= JA_TEM_FOLGA)) {
    if (m.conselho === 'formato') modo = 'formato';
    else if (m.conselho === 'pino') modo = 'pino';
    else if (m.conselho !== 'presa' && e.tipo === 'atravessa') modo = 'folga'; // não deixa uma dentro da outra
  }
  return { modo, profundidade: null, ...(s.escolhas && s.escolhas.get(`${e.a}-${e.b}`)) };
}

const MODOS = [['formato', 'No formato da peça'], ['pino', 'Pino'], ['folga', 'Só abrir a folga'], ['nenhum', 'Não encaixar']];
const FUNDOS = [10, 6, 4]; // mm

const AREA_FINA = 5; // mm² de parede fina para avisar (menos que isso é só a beirada)

/** O que dizer de um encontro: { texto, avisos }. */
export function textoDoEncontro(e, m) {
  const c = m.conselho;
  const texto = {
    formato: e.tipo === 'encosta' && m.vao >= JA_TEM_FOLGA ? `já encaixada, com ${fmt(m.vao, 2)} mm de folga` : e.tipo === 'encosta' ? `já assentada ${fmt(m.fundo)} mm, mas sem folga · encaixe no formato da peça` : `entra ${fmt(m.fundo)} mm · encaixe no formato da peça`,
    presa: `entra ${fmt(m.fundo)} mm`,
    pino: e.comPino ? 'já encaixada com pino' : 'quase só encosta · encaixe com pino',
    colar: 'toca em pouca área · colar',
  }[c];
  const avisos = [];
  if (c === 'presa') avisos.push(`${fmt(m.prende * 100, 0)} % do encontro prende: talvez não dê para montar`);
  if (e.tipo === 'dentro') avisos.push('a peça está inteira por dentro da outra');
  if (c !== 'colar' && m.areaFina >= AREA_FINA) avisos.push(`parede fina na peça de fora (${fmt(m.areaFina, 0)} mm² com menos de 1,2 mm)`);
  return { texto, avisos };
}

/** As escolhas de um encontro (antes de encaixar) ou o resultado dele (depois). */
function htmlEscolha(s, e, k) {
  if (s.resultado) {
    const r = s.resultado.get(k);
    if (!r) return '<span class="auto-info">não encaixado</span>';
    return r.feito
      ? `<span class="auto-info encontro-feito">✓ ${r.semPino ? 'com folga' : 'encaixada'}${r.pinos ? ` com ${r.pinos === 1 ? '1 pino solto' : `${r.pinos} pinos soltos`}` : ''}${r.semPino ? ' · sem lugar para pino: abri a folga, cole direto' : ''}${r.recuou ? ' · raiz mais fina, para a parede ficar com 1,2 mm' : ''}${r.folga != null ? ` · folga medida: ${fmt(r.folga, 2)} mm por lado` : ''}${r.fina >= AREA_FINA ? `<span class="encontro-aviso">${icone('aviso')} parede fina na peça de fora (${fmt(r.fina, 0)} mm² com menos de 1,2 mm)</span>` : r.beirada >= AREA_FINA ? `<span class="encontro-aviso">${icone('aviso')} beirada fina junto da emenda (${fmt(r.beirada, 0)} mm²)</span>` : ''}</span>`
      : `<span class="auto-info"><span class="encontro-aviso">${icone('aviso')} ficou como estava: ${esc(r.motivo)}</span></span>`;
  }
  const c = escolhaDe(s, e);
  if (c.aberta) return '';
  const m = e.medidas[papeis(e, s.trocados).entra];
  const fundos = e.tipo === 'atravessa' && c.modo === 'formato' ? FUNDOS.filter((f) => f < m.fundo - 0.5) : [];
  const op = (v, t, x) => `<option value="${v}"${v === x ? ' selected' : ''}>${t}</option>`;
  return `<div class="encontro-escolha">
      <label>Encaixe <select data-encontro-modo="${k}">${MODOS.filter(([v]) => v !== 'pino' || c.modo === 'pino' || ['pino', 'colar'].includes(m.conselho)).map(([v, t]) => op(v, t, c.modo)).join('')}</select></label>
      ${fundos.length ? `<label>Entra <select data-encontro-fundo="${k}">${op(0, 'tudo', c.profundidade || 0)}${fundos.map((f) => op(f, `${f} mm`, c.profundidade)).join('')}</select></label>` : ''}
    </div>`;
}

/** @param {{ encontros: object, perfil?: object, grande?: boolean }} s  estado.encontros, o perfil de folga e se o modelo é grande demais para o aparelho */
export function htmlEncontros({ encontros: s, perfil = null, grande = false }) {
  const an = s.analise, nomes = an.pecas.map((p) => p.nome);
  const itens = an.encontros.map((e, k) => {
    const p = papeis(e, s.trocados), { texto, avisos } = textoDoEncontro(e, e.medidas[p.entra]);
    const vendo = s.ver === k;
    return `<div class="auto-item encontro-item${vendo ? ' vendo' : ''}" data-encontro-item="${k}">
      <button type="button" class="encontro-ver" data-encontro-ver="${k}" aria-pressed="${vendo}" title="Mostrar só estas duas peças, afastadas">
        <span class="encontro-nome"><span class="bolinha" style="background:${COR_ENTRA}"></span>${esc(nomes[p.entra])}</span>
        <span class="encontro-nome"><span class="bolinha" style="background:${COR_RECEBE}"></span><span class="encontro-em">em</span> ${esc(nomes[p.recebe])}</span>
      </button>
      ${!s.resultado && e.medidas[e.a] && e.medidas[e.b] ? `<button type="button" class="botao pequeno" data-encontro-trocar="${k}" aria-label="Trocar quem entra em quem" title="Trocar quem entra em quem">⇄</button>` : ''}
      ${s.resultado ? '' : `<span class="auto-info">${esc(texto)}${avisos.map((a) => `<span class="encontro-aviso">${icone('aviso')} ${esc(a)}</span>`).join('')}</span>`}
      ${htmlEscolha(s, e, k)}
    </div>`;
  }).join('');
  const n = an.encontros.length;
  const lista = (l) => l.map((i) => `<strong>${esc(nomes[i])}</strong>`).join(', ');
  const abertas = an.pecas.map((p, i) => (p.aberta ? i : -1)).filter((i) => i >= 0);
  const quantos = s.resultado ? 0 : an.encontros.filter((e) => escolhaDe(s, e).modo !== 'nenhum').length;
  const rodape = s.resultado
    ? `<p class="nota" id="encontros-feito">Encaixado. As peças continuam no lugar${[...s.resultado.values()].some((r) => r.pinos) ? ' e os pinos ficam deitados ao lado' : ''}: use "Arrumar todas", nas placas, para separar e exporte. Ctrl+Z desfaz.</p>`
    : `${perfil ? `<p class="dica" id="encontros-folga">Folga: <strong>${fmt(perfil.folga, 3)} mm</strong> por lado (${esc(perfil.nome)}). Para mudar, use Encaixar › Folgas.</p>` : ''}
    <label class="interruptor" title="Abre 0,4 mm a boca do encaixe: entra mais fácil, mas aparece como um risco em volta da emenda"><input type="checkbox" data-encontros-chanfro${s.chanfro === false ? '' : ' checked'}><span class="chave" aria-hidden="true"></span><span>Chanfro na entrada (deixa um risco fino na emenda)</span></label>
    ${grande ? '<p class="aviso-corte" id="encontros-grande">Modelo com mais de 1 milhão de triângulos: neste aparelho pode faltar memória. Use "Simplificar" antes.</p>' : ''}`;
  const ps = an.partesSoltas || [];
  const espalhadas = !n && nomes.length > 1;
  return `
    <p class="dica">Onde as peças do modelo se encontram. Toque num encontro para ver as duas peças: a <strong style="color:${COR_ENTRA}">laranja</strong> entra na <strong style="color:${COR_RECEBE}">azul</strong>.</p>
    ${an.montagem ? '<p class="nota" id="encontros-montagem">As peças estão espalhadas nas placas: medi na posição montada, guardada no arquivo. As placas não mudam.</p>' : ''}
    <h4>Encontros${n ? ` (${n})` : ''}</h4>
    ${n ? `<div class="auto-lista" id="lista-encontros">${itens}</div>` : `<p class="dica" id="encontros-nenhum">${espalhadas ? 'Nenhuma peça toca em outra. Se elas estão espalhadas nas placas, abra o arquivo original, com o boneco montado.' : 'O modelo é uma peça só: separe antes com "Plano" ou com "Recortar pela cor".'}</p>`}
    ${n && an.soltas.length ? `<p class="aviso-corte" id="encontros-soltas">Não encosta${an.soltas.length > 1 ? 'm' : ''} em nenhuma outra: ${lista(an.soltas)}. Impressa junto, cairia solta.</p>` : ''}
    ${ps.length ? `<p class="aviso-corte" id="encontros-partes-soltas">${ps.length === 1 ? '1 parte solta' : `${ps.length} partes soltas`} dentro de ${[...new Set(ps.map((x) => x.nome))].map((x) => `<strong>${esc(x)}</strong>`).join(', ')} (${ps.slice(0, 3).map((x) => `${fmt(x.lado, 0)} mm`).join(', ')}${ps.length > 3 ? '…' : ''}): não encosta${ps.length === 1 ? '' : 'm'} no resto. Impressa${ps.length === 1 ? ', cairia' : 's, cairiam'}.</p>
    <button type="button" class="botao" data-encontros-partes>Ver onde</button>` : ''}
    ${nomes.length > 1 && abertas.length ? `<p class="aviso-corte" id="encontros-abertas">Com abertura na malha: ${lista(abertas)}. O encaixe precisa da peça fechada; fechadas, podem aparecer mais encontros.</p>
    <button type="button" class="botao" data-encontros-fechar-pecas>Fechar cada peça</button>` : ''}
    ${n ? rodape : ''}
    <div class="pe-painel">
    ${s.resultado ? '' : `<button type="button" class="botao principal" data-encontros-encaixar${quantos ? '' : ' disabled'}>Encaixar${quantos ? ` (${quantos})` : ''}</button>`}
    <button type="button" class="botao discreto" data-encontros-sair>Fechar</button>
    </div>`;
}
