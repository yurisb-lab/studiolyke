// Opções das ferramentas de corte e de encaixe (painel Ajustes) e a barrinha do corte sobre a
// peça. data-f diz em quais ferramentas da fita cada bloco aparece (js/oficina/ferramentas.js).

import { htmlDaFolga, htmlDosPerfis, htmlDaPlaca } from './painel-folga.js';
import { corDaParte } from '../nucleo/divisao.js';
import { icone } from '../../base/ui/icones.js';
import { TAMANHOS_IMA } from '../padroes.js';
import { espessuraDaFatia, fundoDaEmenda, tamanhoDaEmenda, sugerirSoConector, temFatia, ESPESSURA_MIN, ESPESSURA_MAX } from '../nucleo/fatia.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const segmento = (grupo, valor, atual, texto, titulo = '') => `<button type="button" class="segmento${valor === atual ? ' ativo' : ''}" data-${grupo}="${valor}" aria-pressed="${valor === atual}"${titulo ? ` title="${esc(titulo)}"` : ''}>${texto}</button>`;

export const NOMES_EIXO = { x: 'X', y: 'Y', z: 'Z', face: 'Face', livre: 'Livre' };

/** Texto da posição do plano ("Z = 40,0 mm" ou "inclinado"). */
export function textoPosicao(c) {
  if (!c.plano) return '';
  if (c.eixo === 'x' || c.eixo === 'y' || c.eixo === 'z') return `${c.eixo.toUpperCase()} = ${fmt(c.valor)} mm`;
  return `inclinado · ${fmt(c.valor)} mm`;
}

function infoSecao(c) {
  if (c.planos && c.planos.length > 1) return `<p class="info-corte" id="info-corte" data-planos="${c.planos.length}">${c.planos.length} cortes: ${esc(c.textoComando || '')}</p>`;
  const s = c.secao;
  if (!c.plano || !s) return '<p class="info-corte" id="info-corte" data-planos="0">Toque na peça para pôr o plano.</p>';
  const area = s.area / 100;
  const txt = s.cruzados.length
    ? `Seção: ${fmt(area, area < 10 ? 2 : 1)} cm² · ${s.contornos} contorno${s.contornos === 1 ? '' : 's'}`
    : 'O plano está fora da peça.';
  const avisos = (c.avisos || []).map((a) => `<li>${esc(a)}</li>`).join('');
  return `<p class="info-corte" id="info-corte" data-planos="1" data-contornos="${s.contornos}">${txt}</p>${avisos ? `<ul class="avisos-corte" id="avisos-corte">${avisos}</ul>` : ''}`;
}

/** Sugestões de corte (2.3a) e o "separar isto" (2.3b). */
function htmlSugestoes(c) {
  const lista = c.sugestoes;
  const sep = c.separar && c.limite ? `
    <div class="caixa-separar" id="caixa-separar" data-dentro="${Math.round(c.separar.dentro * 100)}">
      <p class="info-corte">Separar isto: ${Math.round(c.separar.dentro * 100)} % da parte marcada fica do lado que sai.</p>
      ${c.separar.avisos.length ? `<ul class="avisos-corte">${c.separar.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
      <label class="interruptor" title="Corta só o contorno da parte marcada: o resto que o plano cruza (a outra perna, por exemplo) fica inteiro"><input type="checkbox" id="corte-so-contorno"${c.soContorno ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Só esta parte (o contorno marcado)</span></label>
    </div>` : '';
  const itens = lista && lista.length ? `<ul class="lista-sugestoes" id="lista-sugestoes">${lista.map((x, i) => `<li data-sugestao="${i}">
      <label><input type="checkbox" id="sugestao-${i}" data-sugestao-marcar="${i}"${c.marcadas.includes(i) ? ' checked' : ''}><span class="num">${i + 1}</span><span>${esc(x.texto)}${(x.avisos || []).map((a) => `<span class="aviso">${esc(a)}</span>`).join('')}</span></label>
      <button type="button" class="botao pequeno-largo" data-sugestao-ajustar="${i}" title="Só esta, para mover o plano">Ajustar</button>
    </li>`).join('')}</ul>
    <p class="dica">Marcadas são cortadas juntas. "Ajustar" deixa só uma no plano, para mover.</p>` : lista ? '<p class="nota" id="lista-sugestoes" data-vazia>Nenhum ponto estreito nesta peça.</p>' : '';
  return `${sep}
    <div class="grupo-f" data-f="sugerir">
    ${itens}
    <button type="button" class="botao" data-corte-sugerir title="Procura os pontos estreitos (pescoço, cintura, tornozelo) e sugere onde cortar">${lista ? 'Procurar de novo' : 'Sugerir cortes'}</button>
    </div>`;
}

const bola = (n) => `<span class="bola" style="background:${corDaParte(n)}" aria-hidden="true">${n}</span>`;

/** Texto dos conectores de uma emenda. */
function conectoresDaEmenda(e) {
  const p = [];
  if (e.biscoitos) p.push(`${e.biscoitos} biscoito${e.biscoitos === 1 ? '' : 's'}`);
  if (e.pinos) p.push(`${e.pinos} pino${e.pinos === 1 ? '' : 's'}`);
  if (e.imas) p.push(`${e.imas} par${e.imas === 1 ? '' : 'es'} de ímãs`);
  if (e.fios) p.push(`${e.fios} pino${e.fios === 1 ? '' : 's'} de filamento`);
  if (e.bolas) p.push((e.conectores || []).some((c) => c.membro) ? 'bola' : 'bola do pescoço');
  if (e.dobradicas) p.push('dobradiça');
  return p.length ? p.join(' e ') : 'sem encaixe (só cola)';
}

/** As opções da fatia de teste (2.7), debaixo da emenda escolhida. */
function htmlFatia(e, f) {
  const esp = espessuraDaFatia(e, f.espessura);
  const fundo = fundoDaEmenda(e);
  const t = tamanhoDaEmenda(e);
  const temConector = !!(e.conectores && e.conectores.length);
  const tamanho = f.tamanho === 'conector' && temConector ? 'conector' : 'emenda';
  const medidas = t ? `${fmt(t[0], 0)} × ${fmt(t[1], 0)} mm` : '';
  const conector = segmento('fatia-tamanho', 'conector', tamanho, 'Só em volta do conector', 'Um retângulo em volta do conector (e do número, se estiver perto): gasta pouco filamento');
  return `<li class="opcoes-fatia" id="opcoes-fatia" data-tamanho="${tamanho}" data-espessura="${esp}">
    <p class="nota">Duas pecinhas, uma de cada lado da emenda, com o mesmo encaixe e o número: imprime rápido e mostra se encaixa e se a cola deixa alinhado.</p>
    <label class="campo-linha" title="Quanto da peça vai em cada fatia, a partir da emenda"><span>Espessura</span>
      <span class="campo-mm"><input type="number" id="fatia-espessura" min="${ESPESSURA_MIN}" max="${ESPESSURA_MAX}" step="1" value="${fmt(esp)}" inputmode="decimal"><span>mm de cada lado</span></span></label>
    ${fundo > Number(f.espessura) && fundo > ESPESSURA_MIN ? `<p class="nota">O furo do conector é fundo: a fatia precisa de pelo menos ${fmt(fundo)} mm.</p>` : ''}
    <div class="segmentos" role="group" aria-label="Tamanho da fatia">
      ${segmento('fatia-tamanho', 'emenda', tamanho, 'Emenda inteira', `A face toda da emenda${medidas ? ` (${medidas})` : ''}`)}
      ${temConector ? conector : conector.replace('<button ', '<button disabled ')}
    </div>
    ${sugerirSoConector(e) && tamanho === 'emenda' ? `<p class="dica">A emenda tem ${medidas}: "Só em volta do conector" gasta bem menos filamento e cabe numa placa.</p>` : ''}
    ${!temConector ? '<p class="nota">Esta emenda não tem conector (só cola): a fatia pega a emenda inteira.</p>' : ''}
    ${e.imas ? '<p class="nota">Os ímãs não saem na fatia: teste com dois ímãs de verdade.</p>' : ''}
    ${e.fios ? '<p class="nota">O pino é um pedaço de filamento de 1,75 mm: não sai impresso.</p>' : ''}
    <button type="button" class="botao principal" data-fatia-abrir title="Abre a fatia como um modelo novo (o trabalho atual fica guardado)">Abrir a fatia</button>
    <button type="button" class="botao discreto" data-fatia-fechar>Cancelar</button>
    <p class="dica">Abre como modelo novo; o trabalho atual fica guardado. Exporte, imprima e cole as duas fatias.</p>
  </li>`;
}

/** Mapa de montagem (2.4b): que partes se colam, com quantos encaixes, e o "Ver montada". */
function htmlMontagem(grupos, ver, fatia = null) {
  if (!grupos || !grupos.length) return '<p class="dica" data-f="montada fatia">Depois que você dividir uma peça, as emendas aparecem aqui: quais partes se colam, com quantos encaixes e com qual número.</p>';
  const blocos = grupos.map((g) => {
    // nas partes do boneco (7.1b), o nome ao lado do número
    const parte = (n) => { const p = g.partes.find((x) => x.numero === n); return p && p.parte ? `<span class="parte-no-mapa">${bola(n)}<span class="nome-da-parte">${esc(p.parte)}</span></span>` : bola(n); };
    const itens = g.emendas.map((e) => {
      const numero = e.gravado ? `nº "${e.a}-${e.b}" gravado` : g.gravou ? '<span class="aviso-num">sem número (face pequena)</span>' : 'sem número';
      const aberta = !!fatia && fatia.grupo === g.id && fatia.a === e.a && fatia.b === e.b && temFatia(e);
      const botao = temFatia(e) ? `<button type="button" class="botao pequeno-largo${aberta ? ' ativo' : ''}" data-fatia-emenda="${g.id}:${e.a}-${e.b}" aria-expanded="${aberta}" title="Duas pecinhas desta emenda, para imprimir e testar o encaixe antes da peça inteira">Fatia de teste</button>` : '';
      return `<li data-emenda="${e.a}-${e.b}" data-gravado="${e.gravado ? 1 : 0}">${parte(e.a)}<span class="liga" aria-label="cola com">↔</span>${parte(e.b)}<span>${conectoresDaEmenda(e)} · ${numero}</span>${botao}</li>${aberta ? htmlFatia(e, fatia) : ''}`;
    }).join('');
    return `<p class="info-corte">${esc(g.peca)}: ${g.total} partes, ${g.emendas.length} emenda${g.emendas.length === 1 ? '' : 's'}</p>
      ${itens ? `<ul class="lista-emendas" data-grupo="${g.id}">${itens}</ul>` : '<p class="nota">As partes não se tocam (nenhuma emenda).</p>'}`;
  }).join('');
  return `<div class="caixa-montagem" id="caixa-montagem" data-f="montada fatia" data-grupos="${grupos.length}" data-ver="${ver ? 1 : 0}">
    ${blocos}
    <button type="button" class="botao${ver ? ' ativo' : ''}" data-ver-montada aria-pressed="${ver}" title="Mostra as partes juntas, como ficam depois de coladas (só na tela)">${ver ? '↩ <span>Voltar às placas</span>' : `${icone('blocos')}<span>Ver montada</span>`}</button>
    <p class="dica">Junte as faces com o mesmo número gravado. Os números na tela mostram qual parte é qual.</p>
  </div>`;
}

/** Caber na A1 (2.4a): opções, a lista das partes com as medidas e os avisos. */
function htmlDivisao(c) {
  const d = c.divisao;
  if (!d) return '';
  const o = c.opcoes;
  const prioridade = o.prioridade === 'emendas' ? 'emendas' : 'partes';
  const opcoes = `
    <div class="segmentos" role="group" aria-label="Prioridade da divisão">
      ${segmento('corte-prioridade', 'partes', prioridade, 'Menos partes', 'O menor número de partes que cabem na A1')}
      ${segmento('corte-prioridade', 'emendas', prioridade, 'Emendas menores', 'Aceita uma parte a mais para as emendas ficarem menores e nos pontos estreitos')}
    </div>
    <label class="interruptor" title="Só aceita partes que deitam na mesa (nada de placa fina em pé): pode dar mais partes"><input type="checkbox" id="corte-so-deitadas"${o.soDeitadas ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Só partes deitadas</span></label>
    <label class="interruptor" title='Grava o par "2-3" (0,4 mm de fundo) nas duas faces de cada emenda, longe dos encaixes: na hora de colar, junte as faces com o mesmo número'><input type="checkbox" id="corte-gravar-numeros"${o.gravarNumeros !== false ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Gravar o número nas emendas</span></label>`;
  const avisos = (d.avisos || []).length ? `<ul class="avisos-corte">${d.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
  if (d.cabe) {
    const md = d.jeito ? d.jeito.medidas.map((x) => fmt(x, 0)).join(' × ') : '';
    return `<div class="caixa-divisao" id="caixa-divisao" data-cabe="${d.jaCabe ? 'ja' : 'girando'}">
      <p class="info-corte">${d.jaCabe ? 'Já cabe na mesa da A1: não precisa dividir.' : `Cabe inteira se girar${d.jeito.diagonal ? ', na diagonal' : ''}: ${md} mm.`}</p>
      ${d.jaCabe ? '' : '<button type="button" class="botao principal" data-girar-caber title="Gira a peça do jeito que cabe e centraliza na placa">↻ Girar para caber</button>'}
      ${opcoes}${avisos}
    </div>`;
  }
  const itens = d.partes.map((p) => {
    const md = p.medidas ? p.medidas.map((x) => fmt(x, 0)).join(' × ') + ' mm' : '';
    const jeito = !p.cabe ? '<span class="nao-cabe">não cabe</span>' : `${p.deitada ? 'deitada' : '<span class="em-pe">em pé</span>'}${p.diagonal ? ' · na diagonal' : ''}`;
    return `<li data-parte="${p.numero}">${bola(p.numero)}<span>Parte ${p.numero}: ${md} · ${jeito}</span></li>`;
  }).join('');
  return `<div class="caixa-divisao" id="caixa-divisao" data-partes="${d.partes.length}">
    <p class="info-corte" id="info-corte" data-planos="${d.planos.length}">Caber na A1: <strong>${d.partes.length} partes</strong> (${d.planos.length} corte${d.planos.length === 1 ? '' : 's'}).</p>
    <ul class="lista-partes" id="lista-partes">${itens}</ul>
    ${avisos}${opcoes}
    <p class="dica">Medidas como vão na mesa (largura × fundo × altura). Cada parte sai numerada, deitada e na placa${o.gravarNumeros !== false ? ', com o número gravado nas emendas' : ''}.</p>
  </div>`;
}

function medidorPe(a, o) {
  if (!a) return '';
  const nivel = a.angulo >= o.anguloAlvo ? 'ok' : a.angulo > 0 ? 'atencao' : 'perigo';
  const largura = Math.max(0, Math.min(100, (a.angulo / 30) * 100));
  const firmeza = a.angulo > 0 ? `Aguenta inclinar <strong>${fmt(a.angulo)}°</strong> sem tombar` : '<strong>Tomba sozinha</strong> (o peso fica fora do apoio)';
  const acoes = [];
  if (a.inclinacao > 0.05) acoes.push(`nivelar ${fmt(a.inclinacao)}°`);
  if (a.corte > 0.005) acoes.push(`cortar ${fmt(a.corte)} mm embaixo`);
  const plano = acoes.length ? `Vai ${acoes.join(' e ')}.` : 'Já está de pé e firme: não precisa mexer.';
  return `<div class="medidor-pe" id="medidor-pe" data-nivel="${nivel}" data-angulo="${a.angulo.toFixed(1)}" data-corte="${a.corte}">
    <div class="barra-pe" aria-hidden="true"><span style="width:${largura.toFixed(0)}%"></span><i style="left:${Math.min(100, (o.anguloAlvo / 30) * 100).toFixed(0)}%"></i></div>
    <p>${firmeza} · apoio de ${fmt(a.area / 100, 2)} cm²</p>
    <p class="nota">${plano}${!a.firme && a.angulo < o.anguloAlvo ? ` Não deu para chegar a ${o.anguloAlvo}° cortando até ${fmt(a.limite)} mm: use uma base ou um peso.` : ''}</p>
  </div>`;
}

/** Pôr de pé: o desenho da sola que o corte apagaria (3.3c), com a miniatura vista de baixo. */
function htmlSola(s) {
  if (!s) return '';
  const dica = s.semFilamentos ? '<p class="dica" id="sola-sem-filamentos">Este modelo tem cor própria. Para as cores da sola continuarem na face lisa, transforme antes em filamentos (Consertar › Cores do AMS).</p>' : '';
  if (s.nada) return dica;
  const seg = (v, t, titulo) => segmento('sola-tipo', v, s.tipo, t, titulo).replace('>', s.tem[v] ? '>' : ' disabled>');
  const parte = (v, t, titulo) => segmento('sola-parte', v, s.parte, t, titulo).replace('>', s.relevo[v] ? '>' : ' disabled>');
  const chips = s.filamentos.map((f) => `<button type="button" class="chip-cor chip-tinta${s.filamento === f.n ? ' ativo' : ''}" data-sola-filamento="${f.n}" aria-pressed="${s.filamento === f.n}" aria-label="Filamento ${esc(f.rotulo)}" title="Filamento ${esc(f.rotulo)}"><span class="bolinha" style="background:${esc(f.cor)}"></span>${f.n}</button>`).join('');
  return `<div class="caixa-sola" id="caixa-sola" data-tipo="${s.tipo}" data-parte="${s.parte || ''}">
    <div class="campo-rotulo" id="rotulo-sola">Desenho da sola</div>
    <div class="segmentos" role="group" aria-labelledby="rotulo-sola">
      ${seg('lisa', 'Apagar', 'A face de baixo fica lisa, na cor da peça')}
      ${seg('cores', 'Cores', 'A face lisa fica com as cores que a sola tinha')}
      ${seg('relevo', 'Relevo', 'Os sulcos ou as letras da sola viram cor na face lisa')}
    </div>
    <canvas id="sola-desenho" class="sola-desenho" role="img" aria-label="A face que vai para a mesa, vista de baixo"></canvas>
    <p class="nota">${s.tipo === 'lisa' ? 'O corte apaga o desenho. Escolha acima para ele continuar em cor.' : 'Vista de baixo: assim fica a face que vai para a mesa.'}</p>
    ${s.tipo === 'relevo' ? `<div class="segmentos pequenos" role="group" aria-label="O que pintar">
      ${parte('fundo', 'Os sulcos', 'Pinta o que era mais fundo')}
      ${parte('alto', 'O que salta', 'Pinta o que era mais alto, como uma letra')}
    </div>
    <div class="chips-sola" role="group" aria-label="Filamento do desenho">${chips}</div>` : ''}
  </div>${dica}`;
}

const NO_PLANO = 'plano sugerir comando';
const NO_CORTE = `${NO_PLANO} a1`;
const SEM_FOLGA = `${NO_CORTE} pe auto faixas detalhe boneco proporcoes pose conectores encontros montada fatia`;

/** O botão que começa uma ferramenta, no pé do painel, com uma frase do que ela faz. */
const comecar = (f, dica, botao) => `<div class="grupo-f" data-f="${f}">
    <p class="dica">${dica}</p>
    <div class="pe-painel">${botao}</div>
    </div>`;

/**
 * @param {HTMLElement} el
 * @param {{corte, objetos: string[], temModelo: boolean}} s
 */
export function renderizarCorte(el, s) {
  const c = s.corte;
  const o = c.opcoes;
  // os perfis de folga e a placa de teste valem também sem peça aberta (2.2b)
  const folgas = s.folga ? `<div class="grupo-f" data-f="folga">${htmlDosPerfis(s.folga)}</div>
    <div class="grupo-f" data-f="teste">${htmlDaPlaca(s.folga)}</div>` : '';
  if (!s.temModelo) {
    el.innerHTML = `<p class="dica" data-f="${SEM_FOLGA}">Abra uma peça para usar esta ferramenta.</p>${folgas}`;
    return;
  }
  const pecas = `<label class="campo-linha" data-f="${NO_CORTE} pe"><span>Peça</span><select id="corte-objeto" class="seletor-filamento">
      <option value=""${c.objeto == null ? ' selected' : ''}>Todas que o plano cruza</option>
      ${s.objetos.map((n, i) => `<option value="${i}"${c.objeto === i ? ' selected' : ''}>${esc(n)}</option>`).join('')}
    </select></label>`;
  const temPlano = !!(c.plano || (c.planos && c.planos.length));
  const plano = c.ativo && c.modo === 'plano' ? `
    <div class="grupo-f" data-f="${NO_PLANO}">
    <div class="segmentos" role="group" aria-label="Direção do plano">
      ${segmento('corte-eixo', 'x', c.eixo, 'X', 'Plano de pé, de lado (X)')}
      ${segmento('corte-eixo', 'y', c.eixo, 'Y', 'Plano de pé, de frente (Y)')}
      ${segmento('corte-eixo', 'z', c.eixo, 'Z', 'Plano deitado (Z): corta na altura')}
      ${segmento('corte-eixo', 'face', c.eixo, 'Face', 'Alinha o plano com a face tocada')}
    </div>
    ${c.plano ? `<div class="mover-plano">
      <button type="button" class="botao" data-corte-mover="-1" aria-label="Plano 1 mm para trás" title="−1 mm (seta para baixo; Shift = 0,1 mm)">−</button>
      <label class="campo-mm" title="Posição do plano"><input type="number" id="corte-valor" step="0.1" value="${(Math.round(c.valor * 100) / 100)}" inputmode="decimal"><span>mm</span></label>
      <button type="button" class="botao" data-corte-mover="1" aria-label="Plano 1 mm para a frente" title="+1 mm (seta para cima; Shift = 0,1 mm)">＋</button>
      <button type="button" class="botao" data-corte-girar title="Girar 90° (R)">↻ 90°</button>
    </div>
    ${c.faixa ? `<input type="range" id="corte-faixa" class="faixa-corte" min="${c.faixa[0].toFixed(1)}" max="${c.faixa[1].toFixed(1)}" step="0.1" value="${Math.min(c.faixa[1], Math.max(c.faixa[0], c.valor)).toFixed(1)}" aria-label="Posição do plano">` : ''}` : ''}
    ${c.divisao ? '' : `${infoSecao(c)}
    ${htmlSugestoes(c)}`}
    </div>
    ${c.divisao ? `<div class="grupo-f" data-f="a1">${htmlDivisao(c)}</div>` : ''}` : '';
  const conector = ['pino', 'ima', 'nenhum'].includes(o.conector) ? o.conector : 'biscoito';
  const folgaAtual = s.folga ? (s.folga.escolha === 'filamento' ? s.folga.atual.perfil.folga : (s.folga.dados.perfis.find((p) => p.id === s.folga.escolha) || s.folga.atual.perfil).folga) : 0.15;
  const emenda = ['degrau', 'andorinha'].includes(o.emenda) ? o.emenda : 'reta';
  const htmlEmenda = `
    <div class="campo-rotulo" id="rotulo-emenda">Emenda</div>
    <div class="segmentos" role="group" aria-labelledby="rotulo-emenda">
      ${segmento('corte-emenda', 'reta', emenda, 'Reta', 'Corte reto, com conector (biscoito, pino ou ímã)')}
      ${segmento('corte-emenda', 'degrau', emenda, 'Degrau', 'O corte vira um degrau: metade da face no plano, metade mais alta. As partes não escorregam de lado e a cola ganha área.')}
      ${segmento('corte-emenda', 'andorinha', emenda, 'Andorinha', 'Rabo de andorinha: um dente que se alarga para a ponta. As partes entram deslizando e não se soltam puxando.')}
    </div>
    ${emenda !== 'reta' ? `<div class="ajustes-pino ajustes-emenda">
      <label class="campo-mm" title="Altura do ${emenda === 'degrau' ? 'degrau' : 'dente'} (vazio = automático, pelo tamanho da face)"><span class="pre">↕</span><input type="number" id="corte-emenda-altura" min="2" max="12" step="0.5" placeholder="auto" value="${o.emendaAltura === 'auto' ? '' : o.emendaAltura}" inputmode="decimal"><span>mm</span></label>
      <button type="button" class="botao" data-corte-emenda-girar aria-pressed="${o.emendaGiro === 90}" title="O ${emenda === 'degrau' ? 'degrau' : 'dente'} corre na direção comprida da face; aqui ele gira 90°">↻ Girar 90°</button>
      <p class="dica">${emenda === 'degrau' ? 'O degrau corre pela face inteira, no meio dela.' : 'O dente fica na parte de baixo; as partes entram deslizando.'} Sem conector: o formato trava. Face estreita ou peça fina: corta reto e avisa.</p>
    </div>` : ''}`;
  const temEncaixe = emenda !== 'reta' || conector !== 'nenhum' || !!o.tala;
  const pino = emenda !== 'reta' ? htmlEmenda : `${htmlEmenda}
    <div class="campo-rotulo" id="rotulo-conector">Conector</div>
    <div class="segmentos" role="group" aria-labelledby="rotulo-conector">
      ${segmento('corte-conector', 'biscoito', conector, 'Biscoito', `Biscoito em arco solto (impresso deitado), metade em cada peça: rasgo nas duas faces com folga de ${fmt(folgaAtual, 3)} mm por lado, chanfro e espaço para a cola`)}
      ${segmento('corte-conector', 'pino', conector, 'Pino', `Furos nas duas faces e pinos soltos, com folga de ${fmt(folgaAtual, 3)} mm por lado, chanfro e espaço para a cola`)}
      ${segmento('corte-conector', 'ima', conector, 'Ímã', `Furo para ímã de disco nas duas faces (diâmetro + ${fmt(folgaAtual, 3)} mm de folga, altura + 0,2 mm de cola): as partes encaixam e soltam`)}
      ${segmento('corte-conector', 'nenhum', conector, 'Nenhum', 'Só corta (sem encaixe)')}
    </div>
    ${conector === 'biscoito' ? `<div class="ajustes-pino">
      <label class="campo-mm" title="Comprimento do biscoito (vazio = automático, de 40 a 12 mm, o maior que couber)"><span class="pre">↔</span><input type="number" id="corte-biscoito-comprimento" min="12" max="40" step="1" placeholder="auto" value="${o.biscoitoComprimento === 'auto' ? '' : o.biscoitoComprimento}" inputmode="decimal"><span>mm</span></label>
      <div class="segmentos pequenos" role="group" aria-label="Quantos biscoitos">
        ${segmento('corte-biscoitos', 'auto', String(o.biscoitoQuantos), 'Auto', 'Dois nas faces compridas, um nas outras')}
        ${segmento('corte-biscoitos', '1', String(o.biscoitoQuantos), '1')}
        ${segmento('corte-biscoitos', '2', String(o.biscoitoQuantos), '2')}
      </div>
      <p class="dica">Onde o biscoito não couber, vai pino.</p>
    </div>` : ''}
    ${conector === 'pino' ? `<div class="ajustes-pino">
      <label class="campo-mm" title="Diâmetro do pino"><span class="pre">Ø</span><input type="number" id="corte-pino-diametro" min="3" max="12" step="0.5" value="${o.pinoDiametro}" inputmode="decimal"><span>mm</span></label>
      <label class="campo-mm" title="Comprimento do pino (metade em cada peça)"><span class="pre">×</span><input type="number" id="corte-pino-comprimento" min="6" max="40" step="1" value="${o.pinoComprimento}" inputmode="decimal"><span>mm</span></label>
      <div class="segmentos pequenos" role="group" aria-label="Quantos pinos">
        ${segmento('corte-pinos', 'auto', String(o.pinoQuantos), 'Auto', 'Um ou dois, pelo tamanho da seção')}
        ${segmento('corte-pinos', '1', String(o.pinoQuantos), '1')}
        ${segmento('corte-pinos', '2', String(o.pinoQuantos), '2')}
      </div>
    </div>` : ''}
    ${conector === 'ima' ? `<div class="ajustes-pino ajustes-ima">
      <div class="segmentos pequenos" role="group" aria-label="Tamanho do ímã">
        ${TAMANHOS_IMA.map((t) => segmento('corte-ima-tamanho', `${t.D}x${t.H}`, `${o.imaDiametro}x${o.imaAltura}`, `${fmt(t.D)} × ${fmt(t.H)}`, `Ímã de ${fmt(t.D)} mm de diâmetro e ${fmt(t.H)} mm de altura`)).join('')}
      </div>
      <label class="campo-mm" title="Diâmetro do ímã (outro tamanho: digite aqui)"><span class="pre">Ø</span><input type="number" id="corte-ima-diametro" min="3" max="20" step="0.5" value="${o.imaDiametro}" inputmode="decimal"><span>mm</span></label>
      <label class="campo-mm" title="Altura do ímã"><span class="pre">↕</span><input type="number" id="corte-ima-altura" min="1" max="10" step="0.5" value="${o.imaAltura}" inputmode="decimal"><span>mm</span></label>
      <div class="segmentos pequenos" role="group" aria-label="Quantos ímãs">
        ${segmento('corte-imas', 'auto', String(o.imaQuantos), 'Auto', 'Um ou dois pares, pelo tamanho da seção')}
        ${segmento('corte-imas', '1', String(o.imaQuantos), '1')}
        ${segmento('corte-imas', '2', String(o.imaQuantos), '2')}
      </div>
      <p class="dica">Um ímã em cada face. Para não errar o polo: junte os dois ímãs, marque as faces de fora e cole com a marca para dentro do furo.</p>
    </div>` : ''}
    <label class="interruptor campo-tala" title="Plaquinha solta colada por fora, num rebaixo nas duas partes (rente à peça). Para peças finas, onde o conector não cabe."><input type="checkbox" id="corte-tala"${o.tala ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Tala por fora</span></label>
    ${o.tala ? '<p class="dica">A tala vai num lado reto (de preferência o de trás), metade em cada parte, num rebaixo. Se a peça for fina para o rebaixo, ela fica por cima e o app avisa.</p>' : ''}`;
  const pe = c.ativo && c.modo === 'pe' ? `
    ${medidorPe(c.apoio, o)}
    ${c.apoio ? '<p class="dica" id="dica-face-mesa">A parte <strong>esbranquiçada</strong> embaixo da peça é a face que vai para a mesa.</p>' : ''}
    <label class="campo-faixa"><span>Firmeza pedida: <strong id="corte-firmeza-valor">${o.anguloAlvo}°</strong></span>
      <input type="range" id="corte-firmeza" min="3" max="30" step="1" value="${o.anguloAlvo}"></label>
    <label class="campo-linha" title="Quanto cortar embaixo (vazio = o mínimo para ficar firme)"><span>Cortar embaixo</span>
      <span class="campo-mm"><input type="number" id="corte-pe-mm" min="0" max="30" step="0.1" placeholder="auto" value="${o.corteManual == null ? '' : o.corteManual}" inputmode="decimal"><span>mm</span></span></label>
    ${htmlSola(s.sola)}
    <div class="pe-painel">
    <button type="button" class="botao principal botao-cortar" data-pe-aplicar${c.apoio && !(c.apoio.jaFirme && c.apoio.inclinacao <= 0.05 && c.apoio.corte <= 0.005) ? '' : ' disabled'}>Pôr de pé</button>
    <button type="button" class="botao discreto" data-corte-sair>Cancelar</button>
    </div>` : '';
  const cortando = c.ativo && c.modo === 'plano';
  const NAS_OPCOES = c.divisao ? 'a1' : NO_PLANO; // onde as opções do corte aparecem agora
  el.innerHTML = `
    <p class="dica" data-f="conectores">Os conectores do último corte aparecem aqui, num desenho da face, para mudar o tipo, o tamanho e o lugar. Corte uma peça primeiro, em Cortar › Plano.</p>
    ${htmlMontagem(s.montagem, s.verMontada, s.fatia)}
    ${c.ativo ? pecas : ''}
    ${cortando ? '' : comecar('plano', 'Toque na peça e o plano aparece ali. Arraste para mover; a peça pode ganhar biscoito, pino ou ímã na emenda.', '<button type="button" class="botao principal" data-corte-modo="plano" title="Cortar com um plano (C)">Pôr o plano de corte</button>')}
    ${c.ativo && c.modo === 'pe' ? '' : comecar('pe', 'Nivela a peça pelas solas e corta embaixo só o mínimo para ela ficar firme.', '<button type="button" class="botao principal" data-corte-modo="pe">Ver a firmeza</button>')}
    ${comecar('curva', 'Risque a linha por cima da peça, de um lado ao outro. O corte acompanha a curva e as partes se encaixam, com pinos por dentro.', '<button type="button" class="botao principal" data-riscar-abrir>Riscar na peça</button>')}
    ${cortando && c.sugestoes ? '' : `<p class="dica" data-f="sugerir">Procura os pontos estreitos da peça (pescoço, cintura, tornozelo): cortes pequenos, fáceis de colar e de esconder.</p>`}
    ${cortando ? '' : '<div class="pe-painel" data-f="sugerir"><button type="button" class="botao principal" data-corte-sugerir title="Procura os pontos estreitos (pescoço, cintura, tornozelo) e sugere onde cortar">Sugerir cortes</button></div>'}
    ${comecar('preparar', 'Olha o boneco e monta a lista do que falta para imprimir: malha, cores, ficar de pé, faixas, divisão com pinos, olhos e placas. Você confere antes, nada muda na peça.', '<button type="button" class="botao principal" data-preparo-abrir>Montar a lista</button>')}
    ${cortando && c.divisao ? '' : comecar('a1', 'Acha os cortes para cada parte caber na mesa de 256 × 256 mm, com as emendas nos lugares mais estreitos. Você confere antes de cortar.', '<button type="button" class="botao principal" data-corte-comando="caber na A1">Dividir para caber na A1</button>')}
    ${comecar('auto', 'Separa as cores e divide o que não cabe na A1, seguindo uma receita. Mostra a lista antes de fazer.', '<button type="button" class="botao principal" data-auto-abrir>Montar a lista</button>')}
    ${comecar('faixas', 'Acha as bordas retas entre as cores (listras), endireita a pintura nelas e corta a peça em faixas, cada uma da cor dela, ou deixa a peça inteira com as faixas maciças.', '<button type="button" class="botao principal" data-faixas-abrir>Achar as faixas</button>')}
    ${comecar('detalhe', 'Olho, pupila, sobrancelha ou brasão pintado vira uma peça solta de uma cor só, com o rebaixo na peça de baixo.', '<button type="button" class="botao principal" data-detalhes-abrir>Achar os detalhes</button>')}
    ${comecar('marchetaria', 'Placa, escudo ou logo pintado numa face plana: cada cor vira uma peça que se encaixa na base, como um quebra-cabeça. Impressas em separado, não há troca de cor.', '<button type="button" class="botao principal" data-marchetaria-abrir>Achar as faces</button>')}
    ${comecar('boneco', 'Para boneco inteiro numa peça só: acha cabeça, tronco, braços e pernas e mostra onde cortar cada um.', '<button type="button" class="botao principal" data-boneco-abrir>Achar as partes</button>')}
    ${comecar('proporcoes', 'Para boneco inteiro numa peça só: aumente ou diminua a cabeça, os braços, as pernas, as mãos ou os pés, de 25 a 300 %, sem cortar.', '<button type="button" class="botao principal" data-prop-abrir="proporcoes">Achar as partes</button>')}
    ${comecar('pose', 'Para boneco inteiro numa peça só: gire a cabeça, os braços ou as pernas na junta, sem cortar. O app mostra o que fica no ar.', '<button type="button" class="botao principal" data-prop-abrir="pose">Achar as partes</button>')}
    ${comecar('texto', 'Escreve na peça: nome no peito, na base ou na placa. O texto acompanha a curva e pode sair saltado ou gravado.', '<button type="button" class="botao principal" data-ferramenta-abrir="texto">Escrever na peça</button>')}
    ${comecar('argola', 'Uma argola que nasce da peça, ou um furo que atravessa, para passar o cordão.', '<button type="button" class="botao principal" data-ferramenta-abrir="argola">Pôr argola ou furo</button>')}
    ${comecar('carimbo', 'O seu nome gravado na face que fica na mesa. O app acha o lugar e o tamanho.', '<button type="button" class="botao principal" data-ferramenta-abrir="carimbo">Fazer o carimbo</button>')}
    ${comecar('cabecas', 'Guarde a cabeça de um boneco e ponha em outro. A bola do pescoço tem sempre a mesma medida.', '<button type="button" class="botao principal" data-cabecas-abrir>Ver as cabeças</button>')}
    ${comecar('oco', 'Tira o miolo da peça e deixa só a parede, com um furo embaixo. O teto de dentro sai sem suporte.', '<button type="button" class="botao principal" data-oco-abrir>Deixar oco</button>')}
    ${comecar('textura', 'Madeira, pedra, couro, hexágono, o seu nome ou uma foto em relevo, na peça toda ou só num pedaço.', '<button type="button" class="botao principal" data-textura-abrir>Pôr textura</button>')}
    ${comecar('lowpoly', 'A peça vira poucas faces planas. Dá para escolher o estilo, quantas facetas e as cores.', '<button type="button" class="botao principal" data-lowpoly-abrir>Fazer low poly</button>')}
    ${comecar('base', 'Para a peça que tomba: uma base com o rebaixo no formato do pé, no tamanho que segura, com nome se quiser.', '<button type="button" class="botao principal" data-base-abrir>Fazer uma base</button>')}
    ${comecar('encontros', 'Para modelo que já vem em peças: mostra onde elas se encontram, quem entra em quem e se dá para montar.', '<button type="button" class="botao principal" data-encontros-abrir>Achar os encontros</button>')}
    ${plano}
    <div class="grupo-f" data-f="comando">
    <form class="salvar-selecao" id="form-comando-corte">
      <input type="text" id="corte-comando" placeholder="Ex.: Z = 40 ou 3 partes" aria-label="Comando de corte" maxlength="60" autocomplete="off" value="${esc(c.comando || '')}">
      <button type="submit" class="botao">Ver</button>
    </form>
    <div class="atalhos-comando">
      <button type="button" class="botao pequeno-largo" data-corte-comando="metade">Metade</button>
      <button type="button" class="botao pequeno-largo" data-corte-comando="3 partes">3 partes</button>
      <button type="button" class="botao pequeno-largo" data-corte-comando="frente e trás">Frente e trás</button>
    </div>
    </div>
    ${cortando ? `<div class="grupo-f" data-f="${NAS_OPCOES}">
    ${c.divisao ? '' : `<div class="segmentos" role="group" aria-label="Depois do corte">
      ${segmento('corte-posicao', 'deitada', o.posicao, 'Deitadas', 'Cada parte deita pela face cortada, lado a lado, pronta para imprimir')}
      ${segmento('corte-posicao', 'no-lugar', o.posicao, 'No lugar', 'As partes ficam onde estavam (montadas)')}
    </div>`}
    ${pino}
    </div>` : ''}
    ${s.folga ? `<div class="grupo-f" data-f="${cortando && temEncaixe ? `${NAS_OPCOES} ` : ''}folga">${htmlDaFolga(s.folga)}</div>` : ''}
    ${folgas}
    ${s.montagem && s.montagem.length ? `<button type="button" class="botao" data-usar="montada" data-f="${NO_CORTE}">Ver as emendas e a montagem</button>` : ''}
    ${cortando ? `<div class="pe-painel" data-f="${NAS_OPCOES}">
    <button type="button" class="botao principal botao-cortar" data-corte-aplicar${temPlano ? '' : ' disabled'} title="Cortar (Enter)">${icone('tesoura')}${c.divisao && !c.divisao.cabe ? `Dividir em ${c.divisao.partes.length} partes` : 'Cortar'}</button>
    <button type="button" class="botao discreto" data-corte-sair title="Sair do corte (Esc)">Sair do corte</button>
    </div>` : ''}
    ${pe ? `<div class="grupo-f" data-f="pe">${pe}</div>` : ''}
  `;
}

/** Barrinha sobre a peça, no modo corte: direção, mover, cortar e sair. */
export function renderizarBarraCorte(el, s) {
  const c = s.corte;
  if (!s.temModelo || !c.ativo) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  if (c.modo === 'pe') {
    const a = c.apoio;
    el.innerHTML = `
      <span class="conta-sel">${a ? (a.angulo > 0 ? `firme até ${fmt(a.angulo)}°` : 'tomba') : 'pôr de pé'}</span>
      <button type="button" class="chip-sel ativo" data-pe-aplicar${a ? '' : ' disabled'}>Pôr de pé</button>
      <button type="button" class="chip-sel" data-corte-sair aria-label="Sair">✕</button>`;
    return;
  }
  const eixos = ['x', 'y', 'z'].map((e) => `<button type="button" class="chip-sel${c.eixo === e ? ' ativo' : ''}" data-corte-eixo="${e}" aria-pressed="${c.eixo === e}">${e.toUpperCase()}</button>`).join('');
  const temPlano = !!(c.plano || (c.planos && c.planos.length));
  el.innerHTML = `
    ${eixos}
    <button type="button" class="chip-sel" data-corte-mover="-1" aria-label="Mover o plano −1 mm"${c.plano ? '' : ' disabled'}>−</button>
    <span class="conta-sel${temPlano ? '' : ' vazia'}" id="barra-corte-valor">${c.divisao && !c.divisao.cabe ? `${c.divisao.partes.length} partes` : c.planos && c.planos.length > 1 ? `${c.planos.length} cortes` : c.plano ? textoPosicao(c) : 'toque na peça'}</span>
    <button type="button" class="chip-sel" data-corte-mover="1" aria-label="Mover o plano +1 mm"${c.plano ? '' : ' disabled'}>＋</button>
    <button type="button" class="chip-sel ativo" data-corte-aplicar${temPlano ? '' : ' disabled'} aria-label="Cortar" title="Cortar (Enter)">${icone('tesoura')}</button>
    ${s.montagem && s.montagem.length ? `<button type="button" class="chip-sel${s.verMontada ? ' ativo' : ''}" data-ver-montada aria-pressed="${!!s.verMontada}" aria-label="${s.verMontada ? 'Voltar às placas' : 'Ver montada'}" title="${s.verMontada ? 'Voltar às placas' : 'Ver montada'}">${icone('blocos')}</button>` : ''}
    <button type="button" class="chip-sel" data-corte-sair aria-label="Sair do corte" title="Sair (Esc)">✕</button>`;
}
