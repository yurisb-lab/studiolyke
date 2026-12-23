// Painel "Consertar" (ferramentas da esquerda) e o aviso sobre a peça (etapas 1.11a e 1.11b).
// Só monta o HTML: o app liga os cliques (data-conserto-*).

import { frasesDoResumo } from '../nucleo/frases-conserto.js';
import { icone } from '../../base/ui/icones.js';
import { FINO, ALERTA, MAXIMO_MAPA, gradienteDaLegenda } from '../nucleo/cores-espessura.js';
import {
  ALVOS_SIMPLIFICAR, DESVIO_SIMPLIFICAR_MIN, DESVIO_SIMPLIFICAR_MAX, CORES_POR_PECA_MAX, MAXIMO_FILAMENTOS, MANCHAS_MAX,
} from '../padroes.js';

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
  folhas: '#e8b04a', // superfície sem espessura
  soltas: '#ff5a1f', // parte que não encosta no resto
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
  folhas: ['folhas'],
  soltas: ['soltas'],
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
  cruzamentos: 'Partes que entram umas nas outras. Não é erro: o fatiador junta as partes de um objeto; peças separadas que se atravessam entram na proposta de partes.',
  soltas: 'Pedaços da peça que não encostam no resto: impressos, cairiam. O conserto não mexe neles. Para tirar um, selecione com a varinha no modo Casca e use "Recortar seleção"; ou cole depois de imprimir.',
  partes: 'Peças soltas que se encostam, se atravessam ou ficam uma dentro da outra viram partes de um objeto só (cada uma com o filamento dela). Pedacinhos abertos grudados numa peça viram parte dela (a cor deles vira pintura; os minúsculos saem como sujeira). Desmarque uma peça para ela ficar de fora.',
  folhas: 'Cabelo, roupa ou capa feitos como uma pele só, sem espessura: não imprime. O conserto dá espessura (a face que se vê fica no lugar com "para dentro").',
};

/** Lados da espessura das folhas (valor da receita -> texto). */
const LADOS = [['dentro', 'Para dentro'], ['centro', 'Centrado'], ['fora', 'Para fora']];

/** Itens que o conserto leve resolve (com caixinha). */
const CONSERTAVEIS = new Set(['partes', 'costurar', 'folhas', 'furos', 'virar', 'leques', 'macica', 'sujeira', 'soldar', 'limpar']);

/** Itens importantes: aparecem no aviso sobre a peça. */
const IMPORTANTES = new Set(['costurar', 'folhas', 'furos', 'virar', 'leques', 'macica', 'sujeira']);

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
  const outros = `${htmlMapa(c, dis)}
      ${htmlForte(c, dis, s)}
      ${htmlAlisar(c, dis, s)}
      ${htmlSimplificar(c, dis, s)}
      ${htmlCores(c, dis, s)}
      ${htmlTampar(c, dis, s)}`;
  const conferir = (texto, classe = '') => `<button type="button" class="ferramenta${classe}" data-conserto="conferir" id="conserto-conferir"${dis}>${icone('conferir')}<span>${texto}</span></button>`;
  if (!c.diag || !c.valido) {
    const nota = c.diag && !c.valido
      ? 'A peça mudou depois da última conferência.'
      : s.grande ? 'Modelo grande: a conferência não roda sozinha neste aparelho.' : 'Confere furos, faces viradas, peça oca, folhas sem espessura, pedaços soltos e partes se atravessando.';
    el.innerHTML = `<div class="grupo-f" data-f="conferir"><p class="dica">${esc(nota)}</p>
      <div class="pe-painel">${conferir('Conferir a malha', ' principal')}</div></div>
      ${outros}`;
    return;
  }
  const lista = itensDoDiagnostico(c.diag);
  const consertaveis = lista.filter((i) => i.consertavel);
  if (!consertaveis.length) {
    const extra = lista.length
      ? `<ul class="lista-conserto" id="lista-conserto">${lista.map((i) => htmlItem(i, c, dis)).join('')}</ul>`
      : '';
    el.innerHTML = `<div class="grupo-f" data-f="conferir"><p class="malha-ok" id="malha-ok" data-ok="sim">Malha ok ✓ <span>fechada, sem furos nem faces viradas</span></p>
      ${extra}
      ${lista.some((i) => i.temMarca) ? htmlMarcasLigadas(c, dis) : ''}
      <div class="pe-painel">${conferir('Conferir de novo')}</div></div>
      ${outros}`;
    return;
  }
  const algum = consertaveis.some((i) => c.itens[i.chave] !== false);
  el.innerHTML = `<div class="grupo-f" data-f="conferir">
    <p class="dica" id="conserto-resumo" data-problemas="${consertaveis.length}">${c.diag.bambuPedeReparo ? 'O Bambu Studio pediria para consertar esta malha.' : 'Detalhes que valem consertar:'}</p>
    <ul class="lista-conserto" id="lista-conserto">${lista.map((i) => htmlItem(i, c, dis)).join('')}</ul>
    ${lista.some((i) => i.temMarca) ? htmlMarcasLigadas(c, dis) : ''}
    <p class="dica">Mostra o antes e o depois; só muda a peça quando você tocar em Aplicar. A pintura e as cores vão junto.</p>
    <div class="pe-painel">
    <button type="button" class="ferramenta principal" data-conserto="previa" id="conserto-previa"${algum ? dis : ' disabled'}>
      ${icone('consertar')}<span>Consertar tudo</span>
    </button>
    ${conferir('Conferir de novo')}
    </div></div>
    ${outros}`;
}

/** Jeitos do conserto forte (valor da receita -> texto). */
const JEITOS_FORTE = [['auto', 'Fundir num corpo só'], ['voxels', 'Refazer a malha (voxels)']];

/**
 * Conserto forte (1.11c): fundir as partes num corpo só ou refazer a malha por voxels.
 * s.estimativa = { segundos, perda } (só para os voxels).
 */
function htmlForte(c, dis, s) {
  const f = c.forte;
  const op = JEITOS_FORTE.map(([v, t]) => `<option value="${v}"${f.modo === v ? ' selected' : ''}>${t}</option>`).join('');
  const voxels = f.modo === 'voxels';
  let estimativa = '';
  if (voxels && s.estimativa) {
    const seg = s.estimativa.segundos;
    const tempo = seg < 60 ? `uns ${Math.max(1, Math.round(seg))} s` : `uns ${Math.round(seg / 60)} min`;
    estimativa = `<p class="dica" id="forte-estimativa" data-segundos="${Math.round(seg)}">Deve levar ${tempo} neste aparelho. Detalhes menores que ${fmt(2 * f.resolucao, 2)} mm (fios, rachinhas, bordas finas) podem sumir ou engrossar.</p>`;
  }
  return `<div class="bloco-forte" id="conserto-forte" data-f="forte">
      <p class="dica">${voxels
    ? 'Refaz a casca da peça inteira: resolve malha muito quebrada e partes que entram umas nas outras.'
    : 'Junta as partes de cada objeto num corpo só, sem perder detalhe (partes que se atravessam, pedaços do gerador). Se a malha não deixar, refaz por voxels.'}</p>
      <label>Jeito <select data-forte-campo="modo" id="forte-modo"${dis}>${op}</select></label>
      ${voxels ? `<label>Resolução <input type="number" inputmode="decimal" min="0.1" max="0.3" step="0.05" value="${f.resolucao}" data-forte-campo="resolucao" id="forte-resolucao"${dis}> mm</label>` : ''}
      ${estimativa}
      <label class="campo-check" title="Antes de juntar, cada parte do gerador ganha um filamento (uma cor). A linha entre elas (camisa e manga) continua na peça como pintura, para recortar depois."><input type="checkbox" data-forte-campo="cores" id="forte-cores"${f.cores ? ' checked' : ''}${dis}> Cada parte vira uma cor (quando estão todas iguais)</label>
      <div class="pe-painel"><button type="button" class="ferramenta principal" data-conserto="previa-forte" id="forte-previa"${dis}>
        ${icone('blocos')}<span>Prévia do conserto forte</span>
      </button></div>
    </div>`;
}

/** Alisar a superfície (1.11c2): intensidade, quanto cada ponto pode andar, quinas, só na seleção. */
function htmlAlisar(c, dis, s) {
  const a = c.alisar;
  const temSel = !!s.temSelecao;
  return `<div class="bloco-forte" id="conserto-alisar" data-f="alisar">
      <p class="dica">Tira o ruído e as ondinhas do gerador sem encolher a peça. Cada ponto anda só um pouquinho, para dentro ou para fora; quinas ficam no lugar. A pintura vai junto.</p>
      <label>Intensidade <input type="range" min="1" max="10" step="1" value="${a.intensidade}" data-alisar-campo="intensidade" id="alisar-intensidade" aria-valuetext="${a.intensidade} de 10"${dis}> <output id="alisar-intensidade-valor">${a.intensidade}</output></label>
      <label title="Nenhum ponto anda mais que isso do lugar de antes.">Andar no máximo <input type="number" inputmode="decimal" min="0.02" max="0.5" step="0.01" value="${a.limite}" data-alisar-campo="limite" id="alisar-limite"${dis}> mm</label>
      <label title="Onde as faces se dobram mais que este ângulo é quina: fica no lugar.">Quina a partir de <input type="number" inputmode="numeric" min="10" max="90" step="5" value="${a.quina}" data-alisar-campo="quina" id="alisar-quina"${dis}> °</label>
      <label class="campo-check"><input type="checkbox" data-alisar-campo="selecao" id="alisar-selecao"${a.selecao && temSel ? ' checked' : ''}${temSel ? '' : ' disabled'}${dis}> Só na seleção${temSel ? '' : ' (selecione antes)'}</label>
      <div class="pe-painel"><button type="button" class="ferramenta principal" data-conserto="previa-alisar" id="alisar-previa"${dis}>
        ${icone('alisar')}<span>Prévia do alisar</span>
      </button></div>
    </div>`;
}

/** Quantos triângulos, em palavras ("1,5 milhão", "500 mil"). */
export function textoTriangulos(n) {
  if (n >= 1e6) return `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${n >= 2e6 ? 'milhões' : 'milhão'}`;
  if (n >= 1e4) return `${Math.round(n / 1000).toLocaleString('pt-BR')} mil`;
  return Math.round(n).toLocaleString('pt-BR');
}

/** O "deixar com" sugerido: perto de 1 milhão nos modelos enormes, metade nos outros. */
export function alvoSugerido(total) {
  const opcoes = ALVOS_SIMPLIFICAR.filter((a) => a < total);
  if (!opcoes.length) return 0;
  if (total > 2_000_000) return opcoes.find((a) => a <= 1_000_000) || opcoes[opcoes.length - 1];
  return opcoes.find((a) => a <= total / 2) || opcoes[opcoes.length - 1];
}

/**
 * Simplificar a qualquer hora (2.9a). s.simplificar = { total (triângulos das peças da
 * vez), escolhidas (quantas peças escolhidas), nome (da escolha) }.
 */
function htmlSimplificar(c, dis, s) {
  const x = c.simplificar;
  const info = s.simplificar || { total: 0, escolhidas: 0 };
  const total = info.total;
  const opcoes = ALVOS_SIMPLIFICAR.filter((a) => a < total);
  const alvo = opcoes.includes(x.alvo) ? x.alvo : alvoSugerido(total);
  const op = opcoes.map((a) => `<option value="${a}"${a === alvo ? ' selected' : ''}>${textoTriangulos(a)}</option>`).join('');
  const temEscolha = info.escolhidas > 0;
  const so = x.so && temEscolha;
  return `<div class="bloco-forte" id="conserto-simplificar" data-f="simplificar">
      <p class="dica">Tira triângulos sem mudar a forma (o modelo fica leve para o app e o Bambu Studio). As cores e a pintura vão junto; a linha entre as cores fica no lugar.</p>
      <p class="dica" id="simplificar-agora" data-total="${total}">${so ? esc(info.nome || 'As peças escolhidas') : 'O modelo'} tem <strong>${textoTriangulos(total)}</strong> triângulos.</p>
      ${opcoes.length ? `<label>Deixar com <select data-simplificar-campo="alvo" id="simplificar-alvo"${dis}>${op}</select> triângulos</label>
      <label title="Nenhum ponto da superfície sai mais que isso do lugar. Maior = tira mais triângulos.">Pode mudar até <input type="number" inputmode="decimal" min="${DESVIO_SIMPLIFICAR_MIN}" max="${DESVIO_SIMPLIFICAR_MAX}" step="0.01" value="${x.desvio}" data-simplificar-campo="desvio" id="simplificar-desvio"${dis}> mm</label>
      <label class="campo-check"><input type="checkbox" data-simplificar-campo="so" id="simplificar-so"${so ? ' checked' : ''}${temEscolha ? '' : ' disabled'}${dis}> Só as peças escolhidas${temEscolha ? ` (${info.escolhidas})` : ' (escolha com Mesa › Mover)'}</label>
      <div class="pe-painel"><button type="button" class="ferramenta principal" data-conserto="previa-simplificar" id="simplificar-previa"${dis}>
        ${icone('blocos')}<span>Prévia do simplificar</span>
      </button></div>` : '<p class="dica">Já está leve: nada a simplificar.</p>'}
    </div>`;
}

/**
 * Cores do modelo para filamentos (2.9b), só em modelos com cor própria (textura, cor
 * por ponto). s.cores = { temCor, pecas: [{ io, nome }] }.
 */
function htmlCores(c, dis, s) {
  const info = s.cores;
  if (!info || !info.temCor) return '';
  const x = c.cores;
  const opcoesCores = (valor, comIgual) => {
    const lista = [...(comIgual ? [['', 'Igual às outras']] : []), ['0', 'Automático']];
    for (let n = 1; n <= CORES_POR_PECA_MAX; n++) lista.push([String(n), `${n} ${n === 1 ? 'cor' : 'cores'}`]);
    return lista.map(([v, t]) => `<option value="${v}"${v === String(valor) ? ' selected' : ''}>${t}</option>`).join('');
  };
  const maximos = [];
  for (let n = 1; n <= MAXIMO_FILAMENTOS; n++) maximos.push(`<option value="${n}"${n === x.maximo ? ' selected' : ''}>${n}${n === 4 ? ' (o AMS)' : ''}</option>`);
  const pecas = info.pecas.length > 1
    ? `<details class="cores-por-peca" id="cores-por-peca"${Object.keys(x.porPeca).length ? ' open' : ''}><summary>Ajustar peça por peça</summary>
        <ul class="lista-simples">${info.pecas.map((p) => `<li><label>${esc(p.nome)} <select data-cores-peca="${p.io}"${dis}>${opcoesCores(p.io in x.porPeca ? x.porPeca[p.io] : '', true)}</select></label></li>`).join('')}</ul>
      </details>`
    : '';
  return `<div class="bloco-forte" id="conserto-cores" data-f="cores">
      <p class="dica">A cor do modelo (textura) vira pintura do Bambu: cada peça fica com poucas cores, e as cores parecidas de peças diferentes viram um filamento só.</p>
      <label>Cores por peça <select data-cores-campo="cores" id="cores-por-peca-todas"${dis}>${opcoesCores(x.cores, false)}</select></label>
      <label title="Somando todas as peças. Acima de 4, o Bambu Studio pede troca de carretel no meio da impressão.">No máximo <select data-cores-campo="maximo" id="cores-maximo"${dis}>${maximos.join('')}</select> no total</label>
      <label title="Pintinhas de outra cor menores que isso ficam com a cor de quem está em volta.">Limpar manchinhas menores que <input type="number" inputmode="decimal" min="0" max="${MANCHAS_MAX}" step="0.5" value="${x.manchas}" data-cores-campo="manchas" id="cores-manchas"${dis}> mm²</label>
      <label class="campo-check" title="Na borda entre duas cores o triângulo é dividido em pedaços de até 0,2 mm (pintura fina do Bambu): listras lisas, letras e desenhos pequenos ficam."><input type="checkbox" data-cores-campo="fino" id="cores-fino"${x.fino !== false ? ' checked' : ''}${dis}> Detalhe fino na borda das cores (letras, listras, escudos)</label>
      <label class="campo-check"><input type="checkbox" data-cores-campo="aberturas" id="cores-aberturas"${x.aberturas ? ' checked' : ''}${dis}> Pintar a parte de dentro das aberturas (pescoço, mangas, cintura) com a cor da borda</label>
      ${pecas}
      <div class="pe-painel"><button type="button" class="ferramenta principal" data-conserto="previa-cores" id="cores-previa"${dis}>
        ${icone('pincel')}<span>Prévia das cores</span>
      </button>
      <button type="button" class="ferramenta" data-conserto="quatro-cores" id="cores-quatro" title="Escolhe as 4 cores sozinho e mostra a prévia, sem mexer nas opções acima."${dis}>
        ${icone('filamento')}<span>4 cores (AMS)</span>
      </button></div>
    </div>`;
}

/** Tampar as aberturas (2.9c): a parte de dentro do pescoço, mangas, cintura vira tampa. */
function htmlTampar(c, dis, s) {
  if (!s.temModelo) return '';
  return `<div class="bloco-forte" id="conserto-aberturas" data-f="tampar">
      <p class="dica">Nos modelos em peças (Tripo e parecidos), onde uma peça encaixa na outra fica uma bacia (pescoço, mangas, cintura). Aqui a bacia vira uma tampa na cor da borda: a peça fica maciça e sem as cores sujas de dentro.</p>
      <div class="pe-painel"><button type="button" class="ferramenta principal" data-conserto="previa-aberturas" id="aberturas-previa"${dis}>
        ${icone('consertar')}<span>Prévia das aberturas tampadas</span>
      </button></div>
    </div>`;
}

/** Mapa de espessura: o botão e, ligado, a legenda e o resumo das áreas finas. */
function htmlMapa(c, dis) {
  const m = c.mapa;
  const ligado = !!(m && m.ligado);
  const botao = `<button type="button" class="ferramenta${ligado ? ' ativa' : ' principal'}" data-conserto="mapa" id="conserto-mapa" aria-pressed="${ligado}"${dis}>
      ${icone('espessura')}<span>${ligado ? 'Esconder o mapa de espessura' : 'Mapa de espessura'}</span>
    </button>`;
  const pe = `<div class="pe-painel" data-f="mapa">${botao}</div>`;
  if (!ligado) return `<p class="dica" data-f="mapa">Pinta a peça pela espessura da parede. O que ficar vermelho é fino demais para o bico de 0,4 mm e pode não sair na impressão.</p>${pe}`;
  const r = m.resumo;
  const cm2 = (mm2) => fmt(mm2 / 100, mm2 < 100 ? 2 : 1);
  let resumo;
  if (r.areaFina > 0.5) resumo = `<p class="aviso-espessura fino" id="mapa-resumo" data-nivel="fino">${cm2(r.areaFina)} cm² com menos de ${fmt(FINO)} mm: o bico não imprime.${r.areaAlerta > 0.5 ? ` E ${cm2(r.areaAlerta)} cm² entre ${fmt(FINO)} e ${fmt(ALERTA)} mm (fraco).` : ''}</p>`;
  else if (r.areaAlerta > 0.5) resumo = `<p class="aviso-espessura alerta" id="mapa-resumo" data-nivel="alerta">${cm2(r.areaAlerta)} cm² entre ${fmt(FINO)} e ${fmt(ALERTA)} mm: imprime, mas fica fraco (uma linha só).</p>`;
  else resumo = `<p class="aviso-espessura ok" id="mapa-resumo" data-nivel="ok">Nenhuma parede fina: tudo com ${fmt(ALERTA)} mm ou mais.</p>`;
  return `${pe}<div class="grupo-f" data-f="mapa">
    <div class="legenda-espessura" id="mapa-legenda">
      <div class="barra" style="background:${gradienteDaLegenda()}"></div>
      <div class="marcas-legenda"><span>0</span><span style="left:${(FINO / MAXIMO_MAPA) * 100}%">${fmt(FINO)}</span><span style="left:${(ALERTA / MAXIMO_MAPA) * 100}%">${fmt(ALERTA)}</span><span style="left:100%">${fmt(MAXIMO_MAPA)}+ mm</span></div>
    </div>
    ${resumo}</div>`;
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
  let extra = '';
  if (i.chave === 'folhas' && c.itens.folhas !== false) extra = htmlOpcoesFolhas(c, dis);
  if (i.chave === 'partes' && c.itens.partes !== false) extra = htmlGruposDePartes(c, dis);
  return `<li data-chave="${i.chave}" title="${esc(i.ajuda)}"><label>${caixa}${bolinha}<span>${esc(i.texto)}</span></label>${ver}${extra}</li>`;
}

/** Espessura das folhas (mm) e para que lado ela cresce. */
function htmlOpcoesFolhas(c, dis) {
  const op = LADOS.map(([v, t]) => `<option value="${v}"${c.lado === v ? ' selected' : ''}>${t}</option>`).join('');
  return `<div class="opcoes-item" id="opcoes-folhas">
      <label>Espessura <input type="number" inputmode="decimal" min="0.4" max="5" step="0.1" value="${c.espessura}" data-conserto-campo="espessura" id="conserto-espessura"${dis}> mm</label>
      <label>Lado <select data-conserto-campo="lado" id="conserto-lado"${dis}>${op}</select></label>
    </div>`;
}

/** A proposta de partes: um grupo por objeto novo, com caixinha em cada peça. */
function htmlGruposDePartes(c, dis) {
  const fora = new Set(c.fora || []);
  const grupos = (c.diag.partes || []).map((g, k) => {
    const dentro = g.objetos.filter((o) => !fora.has(o.io)).length;
    const itens = g.objetos.map((o) => `<li><label class="campo-check"><input type="checkbox" data-conserto-peca="${o.io}"${fora.has(o.io) ? '' : ' checked'}${dis}> ${esc(o.nome)}${o.fragmento ? ' <small>(pedacinho: junta com a peça vizinha)</small>' : ''}</label></li>`).join('');
    const nota = dentro < 2 ? '<small class="nota-grupo">fica como está</small>' : `<small class="nota-grupo">${dentro} partes num objeto</small>`;
    return `<li class="grupo-partes" data-grupo="${k}"><span>Objeto ${k + 1}</span> ${nota}<ul>${itens}</ul></li>`;
  }).join('');
  return `<ul class="grupos-partes" id="grupos-partes">${grupos}</ul>`;
}

function htmlPrevia(c, dis) {
  if (c.previa.receita) return htmlPreviaOperacao(c, dis);
  const r = c.previa.info;
  const feito = [];
  if (r.partes && r.partes.juntados) feito.push(`${r.partes.objetosAntes} objetos viram ${r.partes.objetosDepois}`);
  if (r.folhas) feito.push(`${r.folhas} ${r.folhas === 1 ? 'folha engrossada' : 'folhas engrossadas'}`);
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
    <div class="pe-painel">
      <button type="button" class="ferramenta principal" data-conserto="aplicar" id="conserto-aplicar"${dis}><span>Aplicar</span></button>
      <button type="button" class="ferramenta" data-conserto="cancelar" id="conserto-cancelar"${dis}><span>Cancelar</span></button>
    </div>`;
}

/**
 * O botão principal da prévia: Aplicar ou, com duas ou mais cores marcadas (3.3b), Juntar
 * (no mesmo lugar: no celular a lista enche a folha, e o rodapé fica sempre à vista).
 */
function htmlBotaoDaPrevia(c, dis) {
  const receita = c.previa.receita;
  const quais = receita && receita.tipo === 'cores-filamentos' ? ((c.previa.info || {}).cores || []).filter((x) => c.cores.marcadas.includes(x.cor)) : [];
  if (quais.length < 2) return `<button type="button" class="ferramenta principal" data-conserto="aplicar" id="conserto-aplicar"${dis}><span>Aplicar</span></button>`;
  const maior = quais.reduce((a, x) => (x.fracao > a.fracao ? x : a));
  return `<button type="button" class="ferramenta principal" data-conserto="juntar-cores" id="cores-juntar"${dis}><span>Juntar as ${quais.length} na cor ${maior.filamento}</span></button>`;
}

/** Prévia do conserto forte (e do alisar): o que muda, avisos, Aplicar e Cancelar. */
function htmlPreviaOperacao(c, dis) {
  const r = c.previa.info || {};
  const tipo = c.previa.receita.tipo;
  const feito = [];
  if (tipo === 'fundir') {
    for (const o of r.objetos || []) {
      const jeito = o.jeito === 'voxels' ? 'refeito por voxels' : `${o.partes} partes viram um corpo só`;
      feito.push(`"${o.nome}": ${jeito} (${fmt(o.antes, 0)} → ${fmt(o.depois, 0)} triângulos)`);
    }
    if (r.coresNovas) feito.push(`${r.coresNovas} ${r.coresNovas === 1 ? 'parte ganhou uma cor' : 'partes ganharam uma cor'} (filamento próprio)`);
    if (!feito.length) feito.push('Nada a fundir: cada objeto já é uma parte só');
  } else if (tipo === 'alisar') {
    feito.push(r.frase ? r.frase.replace(/\.$/, '') : 'Superfície alisada');
  } else if (tipo === 'simplificar') {
    feito.push(r.frase ? r.frase.replace(/\.$/, '') : 'Modelo simplificado');
    if ((r.pecas || []).length > 1) feito.push(r.pecas.map((p) => `"${p.nome}": ${fmt(p.antes, 0)} → ${fmt(p.depois, 0)}`).join(', '));
  } else if (tipo === 'cores-filamentos') {
    feito.push(r.frase ? r.frase.replace(/\.$/, '') : 'Cores transformadas em filamentos');
  } else if (tipo === 'tampar-aberturas') {
    feito.push(r.frase ? r.frase.replace(/\.$/, '') : 'Aberturas tampadas');
  }
  const seg = (v, t) => `<button type="button" class="segmento${c.vendo === v ? ' ativo' : ''}" data-conserto-vendo="${v}" aria-pressed="${c.vendo === v}">${t}</button>`;
  const avisos = (r.avisos || []).map((a) => `<li>${esc(a)}</li>`).join('');
  const legenda = tipo === 'fundir' && (r.objetos || []).some((o) => o.jeito === 'uniao')
    ? `<p class="dica"><i class="cor-marca" style="background:${CORES_MARCAS.novos}" aria-hidden="true"></i> onde as partes se encontram (triângulos novos)</p>`
    : tipo === 'alisar'
      ? `<p class="dica" id="alisar-legenda">Quanto andou: <i class="cor-marca" style="background:${CORES_MARCAS.novos}" aria-hidden="true"></i> perto do máximo · <i class="cor-marca" style="background:${CORES_MARCAS.virados}" aria-hidden="true"></i> um pouco · sem cor: quase nada</p>`
      : '';
  return `
    <div class="segmentos" role="group" aria-label="Antes ou depois" id="conserto-vendo">${seg('antes', 'Antes')}${seg('depois', 'Depois')}</div>
    <p class="dica" id="conserto-feito" data-tipo="${tipo}">${esc(feito.join('; '))}.</p>
    ${legenda}
    ${tipo === 'cores-filamentos' ? htmlResultadoCores(r, dis, c.cores.marcadas) : ''}
    ${tipo === 'tampar-aberturas' ? htmlListaAberturas(r.aberturas || [], dis) : ''}
    ${avisos ? `<ul class="avisos-corte" id="conserto-avisos">${avisos}</ul>` : ''}
    <div class="pe-painel">
      ${htmlBotaoDaPrevia(c, dis)}
      <button type="button" class="ferramenta" data-conserto="cancelar" id="conserto-cancelar"${dis}><span>Cancelar</span></button>
    </div>`;
}

/**
 * Prévia das cores (2.9b): os filamentos (marcar duas ou mais e juntar, 3.3b), as peças e as
 * aberturas (com caixinha).
 */
function htmlResultadoCores(r, dis, marcadas = []) {
  const lista = r.cores || [];
  const cores = lista.map((c) => {
    const juntou = c.juntou && c.juntou.length > 1 ? c.juntou : null;
    return `<li><label class="campo-check"><input type="checkbox" data-cor-marcada="${esc(c.cor)}"${marcadas.includes(c.cor) ? ' checked' : ''}${dis}${lista.length < 2 ? ' hidden' : ''}><span class="bolinha" style="background:${esc(c.cor)}" aria-hidden="true"></span><span>${c.filamento}</span><span>${esc(c.cor)}</span></label>${juntou ? `<button type="button" class="botao-ver" data-separar-cor="${esc(c.cor)}" title="Volta a ser ${juntou.length} filamentos"${dis}>Separar</button>` : ''}<span class="num">${c.fracao < 0.01 ? '< 1' : Math.round(c.fracao * 100)} %</span></li>`;
  }).join('');
  const juntar = lista.length < 2 ? '' : '<p class="dica" id="cores-juntar-dica">Duas cores são a mesma no carretel? Marque as duas (ou mais) para juntar.</p>';
  const pecas = (r.pecas || []).map((p) => `<li>${esc(p.nome)}: ${p.cores} ${p.cores === 1 ? 'cor' : 'cores'} (corpo no ${p.filamento})</li>`).join('');
  return `<ul class="lista-cores-pintura" id="cores-resultado" data-cores="${lista.length}">${cores}</ul>
    ${juntar}
    ${pecas ? `<details><summary>Cores de cada peça</summary><ul class="lista-simples">${pecas}</ul></details>` : ''}
    ${htmlListaAberturas(r.aberturas || [], dis)}`;
}

/** As aberturas achadas, com caixinha (desmarcar refaz a prévia sem ela). */
function htmlListaAberturas(ab, dis) {
  if (!ab.length) return '';
  const nota = (a) => (a.fora || a.tampada !== false ? '' : ' <small>(ficou como estava)</small>');
  return `<p class="dica">Aberturas achadas (desmarque o que não for abertura, como uma boca aberta):</p>
      <ul class="lista-simples" id="lista-aberturas" data-aberturas="${ab.length}">${ab.map((a) => `<li><label class="campo-check"><input type="checkbox" data-abertura="${a.numero}"${a.fora ? '' : ' checked'}${dis}> ${a.numero + 1}. ${esc(a.nome)} · ${fmt(a.area, 0)} mm²${a.tampada === undefined ? '' : nota(a)}</label></li>`).join('')}</ul>`;
}

/** O aviso sobre a peça, ao abrir: resumo simples e os botões. */
export function renderizarAvisoMalha(el, s) {
  const c = s.conserto;
  // prévia do conserto: Antes | Depois, Aplicar, Cancelar (à mão também no celular)
  if (s.temModelo && c.previa) {
    const seg = (v, t) => `<button type="button" class="segmento${c.vendo === v ? ' ativo' : ''}" data-conserto-vendo="${v}" aria-pressed="${c.vendo === v}">${t}</button>`;
    el.hidden = false;
    el.className = 'aviso-malha previa';
    const nomes = { simplificar: 'do simplificar', 'cores-filamentos': 'das cores', 'tampar-aberturas': 'das aberturas tampadas', alisar: 'do alisar' };
    const qual = (c.previa.receita && nomes[c.previa.receita.tipo]) || 'do conserto';
    el.innerHTML = `<p><strong>Prévia ${qual}.</strong> Nada mudou ainda.</p>
      <div class="linha-botoes">
        <div class="segmentos" role="group" aria-label="Antes ou depois">${seg('antes', 'Antes')}${seg('depois', 'Depois')}</div>
        <button type="button" class="botao principal" data-conserto="aplicar"${s.ocupado ? ' disabled' : ''}>Aplicar</button>
        <button type="button" class="botao" data-conserto="cancelar"${s.ocupado ? ' disabled' : ''}>Cancelar</button>
        ${qual === 'das cores' && ((c.previa.info || {}).cores || []).length > 1 ? '<button type="button" class="botao so-gaveta" data-conserto="ver-cores">Juntar cores</button>' : ''}
      </div>`;
    return;
  }
  el.className = 'aviso-malha';
  const lista = c.diag && c.valido && !c.previa && !c.avisoFechado ? itensDoDiagnostico(c.diag).filter((i) => i.importante) : [];
  const cor = s.temModelo && s.avisoCor;
  if (!s.temModelo || (!lista.length && !cor)) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const texto = lista.slice(0, 3).map((i) => i.texto).join(', ') + (lista.length > 3 ? '…' : '');
  const dis = s.ocupado ? ' disabled' : '';
  const fechar = '<button type="button" class="botao-icone fechar-aviso-malha" data-conserto="fechar-aviso" aria-label="Fechar o aviso">×</button>';
  el.hidden = false;
  el.innerHTML = `${lista.length ? `<p><strong>A malha precisa de conserto:</strong> ${esc(texto)}.</p>
    <div class="linha-botoes">
      <button type="button" class="botao" data-conserto="ver-tudo">Ver</button>
      <button type="button" class="botao principal" data-conserto="previa"${dis}>Consertar tudo</button>
      ${fechar}
    </div>` : ''}
    ${cor ? `<p id="aviso-cor"><strong>Este modelo tem cor própria.</strong> Para imprimir em cores, ela precisa virar filamentos.</p>
    <div class="linha-botoes">
      <button type="button" class="botao${lista.length ? '' : ' principal'}" data-conserto="previa-cores" id="aviso-cor-transformar"${dis}>Transformar em filamentos</button>
      <button type="button" class="botao" data-conserto="quatro-cores" id="aviso-cor-quatro"${dis}>4 cores (AMS)</button>
      ${lista.length ? '' : fechar}
    </div>` : ''}`;
}
