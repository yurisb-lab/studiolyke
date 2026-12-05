// Painel "Consertar" (ferramentas da esquerda) e o aviso sobre a peça (etapa 1.11a).
// Só monta o HTML: o app liga os cliques (data-conserto-*).

import { frasesDoResumo } from '../core/diagnostico.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });

/** Cores das marcas na tela (uma por tipo de problema). */
export const CORES_MARCAS = {
  furos: '#ff8a00', // borda de furo
  furosGrandes: '#ff3b30', // furo grande
  leques: '#b04dff', // aresta em leque
  viradas: '#2f7bff', // face virada
  sujeira: '#ffd400', // sujeira solta
  oca: '#00c2c7', // parede por dentro
  cruzamentos: '#ff2d95', // partes se atravessando
  novos: '#34c759', // depois: tampas e pedaços novos
  virados: '#2f7bff', // depois: faces desviradas
};

/** Itens que têm marca na tela, por chave do resumo. */
export const MARCAS_DO_ITEM = {
  furos: ['furos', 'furosGrandes'],
  virar: ['viradas'],
  leques: ['leques'],
  macica: ['oca'],
  sujeira: ['sujeira'],
  cruzamentos: ['cruzamentos'],
};

/** O que explica cada item (aparece ao passar o mouse e no "?"). */
const AJUDA = {
  costurar: 'O gerador cortou a peça em pedaços que se encostam pela borda. O conserto costura os pedaços numa peça só (a cor de cada um vira pintura).',
  furos: 'Buracos na casca. O conserto fecha acompanhando a curva em volta; os grandes ganham uma tampa (confira depois).',
  virar: 'Faces viradas para dentro (ou a peça inteira do avesso). O conserto desvira, sem mexer na pintura.',
  leques: 'Arestas com mais de duas faces (o fatiador se perde). O conserto separa as faces.',
  macica: 'Paredes por dentro da peça (peça oca). O conserto tira as de dentro e a peça fica maciça.',
  sujeira: 'Pedacinhos soltos, pequenos demais para imprimir. O conserto tira.',
  soldar: 'Pontos repetidos no mesmo lugar (a casca parece aberta). O conserto junta.',
  limpar: 'Triângulos sem área ou repetidos. O conserto tira.',
  cruzamentos: 'Partes que entram umas nas outras. Não é erro: a proposta de partes (próxima etapa) junta ou separa.',
};

/** Itens que o conserto leve resolve (com caixinha). */
const CONSERTAVEIS = new Set(['costurar', 'furos', 'virar', 'leques', 'macica', 'sujeira', 'soldar', 'limpar']);

/** Itens importantes: aparecem no aviso sobre a peça. */
const IMPORTANTES = new Set(['costurar', 'furos', 'virar', 'leques', 'macica', 'sujeira']);

/** Frases agrupadas por chave (as faces viradas e a peça do avesso ficam juntas). */
export function itensDoDiagnostico(d) {
  if (!d) return [];
  const porChave = new Map();
  for (const f of frasesDoResumo(d.total)) {
    const x = porChave.get(f.chave);
    if (x) { x.textos.push(f.texto); x.n += f.n; } else porChave.set(f.chave, { chave: f.chave, n: f.n, textos: [f.texto] });
  }
  return [...porChave.values()].map((x) => ({
    ...x,
    texto: x.textos.join(' e '),
    consertavel: CONSERTAVEIS.has(x.chave),
    importante: IMPORTANTES.has(x.chave),
    ajuda: AJUDA[x.chave] || '',
    temMarca: (MARCAS_DO_ITEM[x.chave] || []).some((m) => d.marcas[m] && d.marcas[m].length),
  }));
}

/** Tem algo importante a consertar? (é o que liga o aviso sobre a peça) */
export function temProblemaImportante(d) {
  return itensDoDiagnostico(d).some((i) => i.importante);
}

/** Resumo curto da receita para o histórico ("23 furos, 5 pedaços…"). */
export function resumoDaReceita(d, itens) {
  const lista = itensDoDiagnostico(d).filter((i) => i.consertavel && itens[i.chave] !== false);
  if (!lista.length) return '';
  const t = lista.slice(0, 2).map((i) => i.textos[0].replace(/ \(.*\)$/, '')).join(', ');
  return lista.length > 2 ? `${t}…` : t;
}

/**
 * Painel Consertar.
 * s = { temModelo, conserto: { diag, valido, previa, vendo, itens, marcas, ver }, ocupado, grande }
 */
export function renderizarConsertar(el, s) {
  if (!s.temModelo) {
    el.innerHTML = '<p class="dica">Abra uma peça para conferir a malha.</p>';
    return;
  }
  const c = s.conserto;
  const dis = s.ocupado ? ' disabled' : '';
  if (c.previa) {
    el.innerHTML = htmlPrevia(c, dis);
    return;
  }
  if (!c.diag || !c.valido) {
    const nota = c.diag && !c.valido
      ? 'A peça mudou depois da última conferência.'
      : s.grande ? 'Modelo grande: a conferência não roda sozinha neste aparelho.' : 'Confere furos, faces viradas, peça oca, pedaços soltos e partes se atravessando.';
    el.innerHTML = `<p class="dica">${esc(nota)}</p>
      <button type="button" class="ferramenta principal" data-conserto="conferir" id="conserto-conferir"${dis}>
        <span class="icone-texto" aria-hidden="true">🩺</span><span>Conferir a malha</span>
      </button>`;
    return;
  }
  const lista = itensDoDiagnostico(c.diag);
  const consertaveis = lista.filter((i) => i.consertavel);
  if (!consertaveis.length) {
    const extra = lista.length
      ? `<ul class="lista-conserto" id="lista-conserto">${lista.map((i) => htmlItem(i, c, dis)).join('')}</ul>`
      : '';
    el.innerHTML = `<p class="malha-ok" id="malha-ok" data-ok="sim">Malha ok ✓ <span>fechada, sem furos nem faces viradas</span></p>
      ${extra}
      ${lista.some((i) => i.temMarca) ? htmlMarcasLigadas(c, dis) : ''}
      <button type="button" class="ferramenta" data-conserto="conferir" id="conserto-conferir"${dis}><span>Conferir de novo</span></button>`;
    return;
  }
  const algum = consertaveis.some((i) => c.itens[i.chave] !== false);
  el.innerHTML = `
    <p class="dica" id="conserto-resumo" data-problemas="${consertaveis.length}">${c.diag.bambuPedeReparo ? 'O Bambu Studio pediria para consertar esta malha.' : 'Detalhes que valem consertar:'}</p>
    <ul class="lista-conserto" id="lista-conserto">${lista.map((i) => htmlItem(i, c, dis)).join('')}</ul>
    ${lista.some((i) => i.temMarca) ? htmlMarcasLigadas(c, dis) : ''}
    <button type="button" class="ferramenta principal" data-conserto="previa" id="conserto-previa"${algum ? dis : ' disabled'}>
      <span class="icone-texto" aria-hidden="true">🛠️</span><span>Consertar tudo</span>
    </button>
    <p class="dica">Mostra o antes e o depois; só muda a peça quando você tocar em Aplicar. A pintura e as cores vão junto.</p>
    <button type="button" class="ferramenta" data-conserto="conferir" id="conserto-conferir"${dis}><span>Conferir de novo</span></button>`;
}

function htmlMarcasLigadas(c, dis) {
  return `<label class="campo-check"><input type="checkbox" data-conserto="marcas" id="conserto-marcas"${c.marcas ? ' checked' : ''}${dis}> Marcas na tela</label>`;
}

function htmlItem(i, c, dis) {
  const caixa = i.consertavel
    ? `<input type="checkbox" data-conserto-item="${i.chave}"${c.itens[i.chave] !== false ? ' checked' : ''}${dis} aria-label="Consertar: ${esc(i.texto)}">`
    : '<span class="sem-caixa" aria-hidden="true">•</span>';
  const ver = i.temMarca
    ? `<button type="button" class="botao-ver${c.ver === i.chave ? ' ativo' : ''}" data-conserto-ver="${i.chave}" aria-pressed="${c.ver === i.chave}" title="Mostrar só isto na peça">ver</button>`
    : '';
  const cor = (MARCAS_DO_ITEM[i.chave] || [])[0];
  const bolinha = cor ? `<i class="cor-marca" style="background:${CORES_MARCAS[cor]}" aria-hidden="true"></i>` : '';
  return `<li data-chave="${i.chave}" title="${esc(i.ajuda)}"><label>${caixa}${bolinha}<span>${esc(i.texto)}</span></label>${ver}</li>`;
}

function htmlPrevia(c, dis) {
  const r = c.previa.info;
  const feito = [];
  if (r.costurados) feito.push(`${r.costurados} pedaços costurados`);
  if (r.furos) feito.push(`${r.furos} ${r.furos === 1 ? 'furo fechado' : 'furos fechados'}`);
  if (r.viradas || r.avesso) feito.push(`${fmt(r.viradas + r.avesso, 0)} ${r.viradas + r.avesso === 1 ? 'desvirada' : 'desviradas'}`);
  if (r.leques) feito.push(`${fmt(r.leques, 0)} ${r.leques === 1 ? 'leque desfeito' : 'leques desfeitos'}`);
  if (r.oca) feito.push(`${r.oca} ${r.oca === 1 ? 'parede de dentro tirada' : 'paredes de dentro tiradas'}`);
  if (r.sujeira) feito.push(`${r.sujeira} ${r.sujeira === 1 ? 'sujeira tirada' : 'sujeiras tiradas'}`);
  if (r.soldados) feito.push(`${fmt(r.soldados, 0)} pontos juntados`);
  if (r.achatados + r.repetidos) feito.push(`${fmt(r.achatados + r.repetidos, 0)} triângulos ruins tirados`);
  const seg = (v, t) => `<button type="button" class="segmento${c.vendo === v ? ' ativo' : ''}" data-conserto-vendo="${v}" aria-pressed="${c.vendo === v}">${t}</button>`;
  const avisos = (r.avisos || []).map((a) => `<li>${esc(a)}</li>`).join('');
  return `
    <div class="segmentos" role="group" aria-label="Antes ou depois" id="conserto-vendo">${seg('antes', 'Antes')}${seg('depois', 'Depois')}</div>
    <p class="dica" id="conserto-feito">${feito.length ? `${esc(feito.join(', '))}.` : 'Nada a mudar.'} ${r.fechada ? '<strong>Fica fechada.</strong>' : ''}</p>
    <p class="dica"><i class="cor-marca" style="background:${CORES_MARCAS.novos}" aria-hidden="true"></i> novo &nbsp; <i class="cor-marca" style="background:${CORES_MARCAS.virados}" aria-hidden="true"></i> desvirado</p>
    ${avisos ? `<ul class="avisos-corte" id="conserto-avisos">${avisos}</ul>` : ''}
    <div class="linha-botoes">
      <button type="button" class="ferramenta principal" data-conserto="aplicar" id="conserto-aplicar"${dis}><span>Aplicar</span></button>
      <button type="button" class="ferramenta" data-conserto="cancelar" id="conserto-cancelar"${dis}><span>Cancelar</span></button>
    </div>`;
}

/** O aviso sobre a peça, ao abrir: resumo simples e os botões. */
export function renderizarAvisoMalha(el, s) {
  const c = s.conserto;
  // prévia do conserto: Antes | Depois, Aplicar, Cancelar (à mão também no celular)
  if (s.temModelo && c.previa) {
    const seg = (v, t) => `<button type="button" class="segmento${c.vendo === v ? ' ativo' : ''}" data-conserto-vendo="${v}" aria-pressed="${c.vendo === v}">${t}</button>`;
    el.hidden = false;
    el.className = 'aviso-malha previa';
    el.innerHTML = `<p><strong>Prévia do conserto.</strong> Nada mudou ainda.</p>
      <div class="linha-botoes">
        <div class="segmentos" role="group" aria-label="Antes ou depois">${seg('antes', 'Antes')}${seg('depois', 'Depois')}</div>
        <button type="button" class="botao principal" data-conserto="aplicar"${s.ocupado ? ' disabled' : ''}>Aplicar</button>
        <button type="button" class="botao" data-conserto="cancelar"${s.ocupado ? ' disabled' : ''}>Cancelar</button>
      </div>`;
    return;
  }
  el.className = 'aviso-malha';
  const lista = c.diag && c.valido && !c.previa && !c.avisoFechado ? itensDoDiagnostico(c.diag).filter((i) => i.importante) : [];
  if (!s.temModelo || !lista.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const texto = lista.slice(0, 3).map((i) => i.texto).join(', ') + (lista.length > 3 ? '…' : '');
  el.hidden = false;
  el.innerHTML = `<p><strong>A malha precisa de conserto:</strong> ${esc(texto)}.</p>
    <div class="linha-botoes">
      <button type="button" class="botao" data-conserto="ver-tudo">Ver</button>
      <button type="button" class="botao principal" data-conserto="previa"${s.ocupado ? ' disabled' : ''}>Consertar tudo</button>
      <button type="button" class="botao-icone fechar-aviso-malha" data-conserto="fechar-aviso" aria-label="Fechar o aviso">×</button>
    </div>`;
}
