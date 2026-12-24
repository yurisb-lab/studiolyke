// Conteúdo do painel de propriedades: modelo, aparelho e memória.

import { IMPRESSORA } from '../../config.js';
import { formatarMB, formatarNumero, formatarTriangulos } from '../memoria.js';
import { corDoFilamento, filamentoDaParte, numFilamentos, rotuloFilamento, todasAsPartes, NOMES_SUBTIPO } from '../projeto.js';
import { ESTADO_MAXIMO } from '../io/pintura-bambu.js';
import { avisosDaExportacao } from '../pecas.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const mm = (v) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`;

export function renderizarModelo(el, estado) {
  const m = estado.malha;
  if (!m) {
    el.innerHTML = '<p class="vazio-texto">Nenhum modelo aberto.</p>';
    return;
  }
  const c = estado.caixa;
  const tri = m.indices.length / 3;
  const naTela = estado.tela ? estado.tela.indices.length / 3 : tri;
  const cabeNaMesa = (t) => t[0] <= IMPRESSORA.mesaX && t[1] <= IMPRESSORA.mesaY && t[2] <= IMPRESSORA.alturaMax;
  const cabe = cabeNaMesa(c.tamanho);
  const grandes = m.objetos.filter((o) => o.tamanho && !cabeNaMesa(o.tamanho));
  const avisos = m.avisos.length
    ? `<ul class="lista-avisos">${m.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
    : '';
  const a1 = IMPRESSORA.nome.replace('Bambu Lab ', '');
  let situacaoMesa;
  if (cabe) situacaoMesa = `<span class="selo ok">Cabe na mesa da ${a1}</span>`;
  else if (m.objetos.length > 1 && grandes.length === 0) {
    // cada um cabe; estão espalhados pelas placas ou passando da borda? (como vai para o Bambu)
    const fora = avisosDaExportacao(m).filter((a) => a.tipo === 'fora').length;
    situacaoMesa = fora
      ? `<span class="selo perigo" id="info-fora-da-placa">${fora === 1 ? 'Uma peça passa' : `${fora} peças passam`} da borda da placa</span> <span class="nota">(cada objeto cabe na mesa da ${a1}: use "Arrumar todas", nas placas)</span>`
      : `<span class="selo ok">Cada objeto cabe na mesa da ${a1}</span> <span class="nota">(estão espalhados em mais de uma placa)</span>`;
  } else if (m.objetos.length > 1) {
    situacaoMesa = `<span class="selo perigo">${grandes.length} objeto(s) maior(es) que a mesa: vai precisar dividir</span>`;
  } else situacaoMesa = '<span class="selo perigo">Maior que a mesa: vai precisar dividir</span>';

  // data-l: em quais abas da direita o bloco aparece (na Oficina, bloco 1.15)
  el.innerHTML = `
    <div data-l="modelo">
    <dl class="dados">
      <dt>Arquivo</dt><dd class="quebra" id="info-nome">${esc(String(m.nome).replace(/\.mesa$/, ""))}</dd>
      <dt>Medidas</dt><dd id="info-medidas">${mm(c.tamanho[0])} × ${mm(c.tamanho[1])} × ${mm(c.tamanho[2])} mm</dd>
      <dt>Triângulos</dt><dd id="info-triangulos" data-valor="${tri}">${formatarNumero(tri)}${estado.atalhos && estado.atalhos.has('simplificar') ? ' <button type="button" class="botao-ver" data-ir="simplificar" id="info-simplificar" title="Tirar triângulos sem mudar a forma (seção Consertar)">simplificar</button>' : ''}</dd>
      <dt>Na tela</dt><dd id="info-tela" data-valor="${naTela}">${textoNaTela(estado, naTela)}</dd>
      ${m.simplificadoAoAbrir && m.trianguloOriginal && m.trianguloOriginal !== tri ? `<dt>Original</dt><dd>${formatarNumero(m.trianguloOriginal)} <span class="nota">(simplificado ao abrir)</span></dd>` : ''}
    </dl>
    <p>${situacaoMesa}</p>
    ${avisos}
    </div>
    <div data-l="filamentos">
    ${htmlFilamentos(m)}
    ${htmlPintura(m, estado)}
    ${htmlCorSuave(m, estado)}
    </div>
    <div data-l="pecas">${htmlPlacas(m, estado.ocultos || new Set())}</div>
  `;
}

/**
 * O "carimbo" no canto da vista (como no desenho técnico): o nome e as medidas da peça.
 * Fica vazio sem modelo; o CSS mostra só no computador e no tablet.
 */
export function renderizarCarimbo(el, estado) {
  if (!el) return;
  const m = estado.malha;
  if (!m || !estado.caixa) {
    el.innerHTML = '';
    return;
  }
  const t = estado.caixa.tamanho;
  const nome = String(m.nome || 'Peça').replace(/\.(3mf|stl|obj|glb|gltf|ply|lyke|zip|mesa)$/i, '');
  el.innerHTML = `
    <dt>peça</dt><dd title="${esc(m.nome || '')}">${esc(nome)}</dd>
    <dt>medidas</dt><dd>${m.objetos && !m.objetos.length ? 'mesa vazia' : `${mm(t[0])} × ${mm(t[1])} × ${mm(t[2])} mm`}</dd>
    ${m.objetos && m.objetos.length > 1 ? `<dt>objetos</dt><dd>${formatarNumero(m.objetos.length)} peças</dd>` : ''}`;
}

const MAX_OBJETOS = 200;

/** "malha completa", ou quantos triângulos a malha leve tem (+ pedaços da pintura fina). */
function textoNaTela(estado, naTela) {
  const t = estado.tela;
  const pedacos = t && t.detalhe ? t.detalhe.posicoes.length / 9 : 0;
  const mais = pedacos ? ` <span class="nota">+ ${formatarNumero(pedacos)} pedaços da pintura</span>` : '';
  if (!t || !t.posicoes) return `malha completa${mais}`;
  return `${formatarNumero(naTela)} <span class="nota">(malha leve)</span>${mais}`;
}

const cm2 = (mm2) => {
  const v = mm2 / 100;
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 2 : 1 })} cm²`;
};

/** Nome de cada parte para as listas ("Objeto › parte" quando o objeto tem várias). */
function nomesDasPartes(m) {
  return todasAsPartes(m).map(({ parte, objeto }) => (objeto.partes.length > 1 ? `${objeto.nome} › ${parte.nome}` : objeto.nome));
}

/** Índice de cada parte em todasAsPartes(), por objeto e parte. */
function indicesDasPartes(m) {
  const mapa = new Map();
  todasAsPartes(m).forEach(({ indiceObjeto, objeto, parte }, k) => mapa.set(`${indiceObjeto}:${objeto.partes.indexOf(parte)}`, k));
  return mapa;
}

/** Seção "Pintura": cores usadas, área, mostrar/esconder, trocar cor e apagar. */
function htmlPintura(m, estado) {
  const resumo = m.pinturaCor && m.pinturaCor.resumo;
  if (!resumo || !resumo.estados.length) {
    if (m.pinturaApagada) {
      return '<h3>Pintura</h3><p class="nota" id="info-pintura">A pintura foi toda apagada. O 3MF exportado sai sem pintura de cor.</p>';
    }
    return '';
  }
  const total = new Array(ESTADO_MAXIMO + 1).fill(0);
  for (const p of resumo.partes) for (let e = 1; e <= ESTADO_MAXIMO; e++) total[e] += p.areas[e];
  const nFil = m.filamentos.length || 4;
  const cores = resumo.estados.map((e) => `
    <li data-cor-pintura="${e}">${bolinha(corDoFilamento(m, e))}
      <span>Filamento ${esc(rotuloFilamento(m, e))}</span>
      <span class="num">${cm2(total[e])}</span>
    </li>`).join('');
  const avisos = [];
  if (resumo.maiorEstado > nFil) {
    avisos.push(`A pintura usa o filamento ${resumo.maiorEstado}, mas o projeto só tem ${nFil}. No Bambu Studio, essa cor fica sem filamento: troque-a abaixo.`);
  } else if (resumo.maiorEstado > 4) {
    avisos.push(`A pintura usa o filamento ${resumo.maiorEstado}: o AMS tem 4 slots.`);
  }
  if (resumo.quebrados) avisos.push(`${resumo.quebrados.toLocaleString('pt-BR')} triângulo(s) com pintura que o app não entendeu (voltam iguais ao exportar).`);
  const nomes = nomesDasPartes(m);
  const ondeOpcoes = ['<option value="">o modelo todo</option>',
    ...resumo.partes.map((p, k) => (p.pintada ? `<option value="${k}">${esc(nomes[k])}</option>` : '')).filter(Boolean)].join('');
  const deOpcoes = resumo.estados.map((e) => `<option value="${e}">${esc(rotuloFilamento(m, e))}</option>`).join('');
  let paraOpcoes = '<option value="0">sem pintura</option>';
  for (let k = 1; k <= Math.min(ESTADO_MAXIMO, numFilamentos(m)); k++) paraOpcoes += `<option value="${k}">${esc(rotuloFilamento(m, k))}</option>`;
  const fina = resumo.subdivididos ? ` · ${resumo.subdivididos.toLocaleString('pt-BR')} com pintura fina` : '';
  const telaFina = estado.tela && estado.tela.detalhe ? estado.tela.detalhe.posicoes.length / 9 : 0;
  return `
    <h3>Pintura</h3>
    <p class="nota" id="info-pintura" data-pintados="${resumo.pintados}" data-finos="${resumo.subdivididos}">${resumo.pintados.toLocaleString('pt-BR')} triângulos pintados${fina}.${telaFina ? ` Na tela: ${telaFina.toLocaleString('pt-BR')} pedaços da pintura fina.` : ''}</p>
    <label class="interruptor"><input type="checkbox" id="mostrar-pintura"${estado.mostrarPintura ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Mostrar pintura</span></label>
    <ul class="lista-cores-pintura" id="lista-cores-pintura">${cores}</ul>
    ${avisos.length ? `<ul class="lista-avisos">${avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
    <div class="trocar-pintura" id="trocar-pintura">
      <label><span class="rotulo">Trocar a cor</span><select id="pintura-de" class="seletor-filamento">${deOpcoes}</select></label>
      <label><span class="rotulo">por</span><select id="pintura-para" class="seletor-filamento">${paraOpcoes}</select></label>
      <label class="largo"><span class="rotulo">em</span><select id="pintura-onde" class="seletor-filamento">${ondeOpcoes}</select></label>
      <button type="button" class="botao" id="pintura-trocar">Trocar</button>
    </div>
  `;
}

/** Seção "Cor do modelo" (modelos coloridos: GLB, OBJ, PLY): as cores principais e mostrar/esconder. */
function htmlCorSuave(m, estado) {
  if (!m.corSuave) return '';
  const temPintura = m.pinturaCor && m.pinturaCor.resumo && m.pinturaCor.resumo.estados.length;
  const principais = coresPrincipais(m.corSuave, 8);
  const lista = principais.map((c) => `<li>${bolinha(c.hex)}<span>${c.hex}</span><span class="num">${c.fracao < 0.01 ? '< 1' : Math.round(c.fracao * 100)} %</span></li>`).join('');
  return `
    <h3>Cor do modelo</h3>
    <p class="nota" id="info-cor-suave" data-cores="${principais.length}">Este modelo tem cor própria (de cada ponto ou da textura), que não é pintura do Bambu. O Bambu Studio não lê essa cor: para imprimir em cores, ela precisa virar filamentos (pintura do Bambu).</p>
    ${estado.atalhos && estado.atalhos.has('cores-filamentos') ? '<button type="button" class="botao" data-ir="cores-filamentos" id="ir-cores-filamentos">Transformar em filamentos</button>' : ''}
    ${temPintura ? '' : `<label class="interruptor"><input type="checkbox" id="mostrar-pintura"${estado.mostrarPintura ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Mostrar a cor do modelo</span></label>`}
    <p class="nota">Cores principais (parte dos cantos dos triângulos):</p>
    <ul class="lista-cores-pintura" id="lista-cores-suaves">${lista}</ul>
  `;
}

/** As cores que mais aparecem (agrupadas em tons próximos), da mais para a menos usada. */
export function coresPrincipais(cor, quantas = 8) {
  const n = cor.length / 3;
  const conta = new Uint32Array(4096);
  const soma = new Float64Array(4096 * 3);
  const passo = Math.max(1, Math.floor(n / 300000)); // amostra em modelos enormes
  let total = 0;
  for (let i = 0; i < n; i += passo) {
    const r = cor[i * 3], g = cor[i * 3 + 1], b = cor[i * 3 + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    conta[k]++; soma[k * 3] += r; soma[k * 3 + 1] += g; soma[k * 3 + 2] += b;
    total++;
  }
  const grupos = [];
  for (let k = 0; k < 4096; k++) if (conta[k]) grupos.push(k);
  grupos.sort((a, b) => conta[b] - conta[a]);
  const hex = (x) => Math.round(x).toString(16).padStart(2, '0').toUpperCase();
  return grupos.slice(0, quantas).map((k) => ({
    hex: `#${hex(soma[k * 3] / conta[k])}${hex(soma[k * 3 + 1] / conta[k])}${hex(soma[k * 3 + 2] / conta[k])}`,
    fracao: conta[k] / total,
  }));
}

/** Linha da pintura de uma parte (cores e área) com o botão de apagar. */
function htmlPinturaDaParte(m, k) {
  const resumo = m.pinturaCor && m.pinturaCor.resumo;
  const p = resumo && resumo.partes[k];
  if (!p || !p.pintada) return '';
  const itens = [];
  for (let e = 1; e <= ESTADO_MAXIMO; e++) {
    if (p.areas[e] > 0) itens.push(`<span class="cor-area">${bolinha(corDoFilamento(m, e))}${e} · ${cm2(p.areas[e])}</span>`);
  }
  return `<div class="pintura-parte" data-pintura-parte="${k}"><span class="nota">Pintura:</span> ${itens.join(' ')}
    <button type="button" class="botao discreto pequeno" data-apagar-pintura="${k}">Apagar pintura</button></div>`;
}

function bolinha(cor) {
  return `<span class="bolinha" style="background:${esc(cor)}" aria-hidden="true"></span>`;
}

function htmlFilamentos(m) {
  if (!m.filamentos.length) {
    return '<p class="nota">Este arquivo não diz quais filamentos usar: as cores na tela são só de exemplo. No Bambu Studio vale o filamento de cada slot do AMS.</p>';
  }
  const itens = m.filamentos.map((f, i) => `
    <li data-filamento="${i + 1}">${bolinha(corDoFilamento(m, i + 1))}
      <span class="fil-num">${i + 1}</span>
      <span class="fil-nome">${esc(f.tipo || 'Filamento')} <span class="nota">${esc(f.cor.toUpperCase())}</span></span>
      ${f.perfil ? `<span class="nota fil-perfil">${esc(f.perfil.replace(/ @BBL.*$/, ''))}</span>` : ''}
    </li>`).join('');
  return `<ul class="lista-filamentos" id="lista-filamentos">${itens}</ul>`;
}

/** Seletor de filamento de uma parte. */
function seletor(m, io, ip, nomeParte) {
  const o = m.objetos[io];
  const p = o.partes[ip];
  const atual = filamentoDaParte(p, o);
  const n = numFilamentos(m);
  let opcoes = '';
  for (let k = 1; k <= n; k++) opcoes += `<option value="${k}"${k === atual ? ' selected' : ''}>${esc(rotuloFilamento(m, k))}</option>`;
  return `<label class="filamento-parte">${bolinha(corDoFilamento(m, atual))}
    <select class="seletor-filamento" data-objeto="${io}" data-parte="${ip}" aria-label="Filamento de ${esc(nomeParte)}">${opcoes}</select></label>`;
}

/** Em que placa a peça está (a última opção cria uma placa nova). */
function seletorPlaca(m, io, ip) {
  let opcoes = '';
  m.placas.forEach((pl, k) => { opcoes += `<option value="${k}"${k === ip ? ' selected' : ''}>Placa ${k + 1}</option>`; });
  opcoes += `<option value="${m.placas.length}">＋ Placa nova</option>`;
  return `<label class="placa-da-peca"><span class="nota">Placa</span>
    <select class="seletor-filamento seletor-placa" data-objeto="${io}" aria-label="Placa de ${esc(m.objetos[io].nome)}">${opcoes}</select></label>`;
}

function botaoOcultar(m, io, ocultos) {
  const oculto = ocultos.has(io);
  return `<button type="button" class="botao discreto pequeno botao-olho${oculto ? ' oculto' : ''}" data-ocultar="${io}" aria-pressed="${oculto}" title="${oculto ? 'Mostrar' : 'Esconder da tela (continua no 3MF)'}" aria-label="${oculto ? 'Mostrar' : 'Esconder'} ${esc(m.objetos[io].nome)}">${oculto ? 'Mostrar' : 'Esconder'}</button>`;
}

function htmlObjeto(m, io, indices, ip = -1, ocultos = new Set()) {
  const o = m.objetos[io];
  const medidas = o.tamanho ? `<span class="nota">${o.tamanho.map((v) => Math.round(v)).join(' × ')} mm</span>` : '';
  const fora = o.imprimivel === false ? ' <span class="nota">(não imprime)</span>' : '';
  const normais = o.partes.length;
  if (normais === 1) {
    return `<li class="objeto" data-objeto="${io}">
      <div class="linha"><span class="nome">${esc(o.nome)}${fora} ${medidas}</span>${seletor(m, io, 0, o.nome)}</div>
      <div class="linha linha-placa">${seletorPlaca(m, io, ip)}${botaoOcultar(m, io, ocultos)}</div>
      ${htmlPinturaDaParte(m, indices.get(`${io}:0`))}
    </li>`;
  }
  const partes = o.partes.map((p, ip) => {
    const tipo = p.subtipo && p.subtipo !== 'normal_part' ? ` <span class="nota">(${esc(NOMES_SUBTIPO[p.subtipo] || p.subtipo)})</span>` : '';
    return `<li class="parte"><div class="linha"><span class="nome">${esc(p.nome)}${tipo}</span>${seletor(m, io, ip, p.nome)}</div>${htmlPinturaDaParte(m, indices.get(`${io}:${ip}`))}</li>`;
  }).join('');
  return `<li class="objeto" data-objeto="${io}">
    <div class="linha"><span class="nome">${esc(o.nome)}${fora} ${medidas}</span><span class="num">${o.partes.length} partes</span></div>
    <div class="linha linha-placa">${seletorPlaca(m, io, ip)}${botaoOcultar(m, io, ocultos)}</div>
    <ul class="lista-partes">${partes}</ul>
  </li>`;
}

function htmlPlacas(m, ocultos = new Set()) {
  let mostrados = 0;
  const indicesPartes = indicesDasPartes(m);
  const lista = (indices, ip = -1) => {
    let html = '';
    for (const io of indices) {
      if (mostrados >= MAX_OBJETOS) break;
      html += htmlObjeto(m, io, indicesPartes, ip, ocultos);
      mostrados++;
    }
    return html;
  };
  const naPlaca = new Set(m.placas.flatMap((p) => p.objetos));
  const fora = m.objetos.map((_, i) => i).filter((i) => !naPlaca.has(i));
  let html = `<h3>${m.placas.length > 1 ? `Placas (${m.placas.length})` : 'Placa'} · ${m.objetos.length} objeto${m.objetos.length > 1 ? 's' : ''}</h3>`;
  for (const [ip, pl] of m.placas.entries()) {
    const titulo = `Placa ${ip + 1}${pl.nome ? ` · ${esc(pl.nome)}` : ''}${pl.bloqueada ? ' <span class="nota">(travada)</span>' : ''}`;
    const remover = ip > 0
      ? `<button type="button" class="botao discreto pequeno" data-placa-remover="${ip}" title="Remover a placa ${ip + 1} (as peças vão para a placa 1)" aria-label="Remover a placa ${ip + 1}">Remover</button>`
      : '';
    html += `<div class="placa" data-placa="${ip}"><h4><span>${titulo} <span class="nota">${pl.objetos.length} objeto${pl.objetos.length === 1 ? '' : 's'}</span></span>
      <span class="acoes-placa"><button type="button" class="botao discreto pequeno" data-placa-ver="${ip}" aria-label="Ver a placa ${ip + 1}">Ver</button>${remover}</span></h4>
      <div class="acoes-placa linha-acoes-placa">
        <button type="button" class="botao discreto pequeno" data-placa-subir="${ip}" aria-label="Placa ${ip + 1} para cima" title="Trocar com a placa de antes"${ip > 0 ? '' : ' disabled'}>↑</button>
        <button type="button" class="botao discreto pequeno" data-placa-descer="${ip}" aria-label="Placa ${ip + 1} para baixo" title="Trocar com a placa de depois"${ip < m.placas.length - 1 ? '' : ' disabled'}>↓</button>
        <button type="button" class="botao discreto pequeno" data-placa-nome="${ip}" aria-label="Nome da placa ${ip + 1}" title="Dar nome à placa (vai para o Bambu Studio)">Nome</button>
        <button type="button" class="botao discreto pequeno" data-placa-arrumar="${ip}" aria-label="Arrumar a placa ${ip + 1}" title="Arruma as peças da placa a partir do centro"${pl.objetos.length ? '' : ' disabled'}>Arrumar</button>
      </div>
      <ul class="lista-objetos">${lista(pl.objetos, ip)}</ul>${pl.objetos.length ? '' : '<p class="nota placa-vazia">Placa vazia: escolha "Placa" numa peça para trazê-la para cá.</p>'}</div>`;
  }
  if (fora.length) {
    html += `<div class="placa"><h4>Fora das placas <span class="nota">${fora.length}</span></h4><ul class="lista-objetos">${lista(fora)}</ul></div>`;
  }
  if (m.objetos.length > mostrados) html += `<p class="nota">e mais ${m.objetos.length - mostrados} objetos…</p>`;
  html += '<div class="botoes-placas"><button type="button" class="botao nova-placa" data-placa-nova>＋ Nova placa</button>';
  html += '<button type="button" class="botao nova-placa" data-placa-arrumar="todas" title="Arruma todas as placas (o que não couber vai para uma placa nova)">Arrumar todas</button>';
  if (ocultos.size) html += `<button type="button" class="botao nova-placa" data-mostrar-todas>Mostrar todas (${ocultos.size})</button>`;
  html += '</div>';
  return html;
}

const NOMES_NIVEL = { forte: 'Forte', medio: 'Médio', fraco: 'Fraco' };

export function renderizarAparelho(el, estado) {
  const cap = estado.capacidade;
  const p = estado.perfil;
  const pref = estado.preferenciaLeve;
  const autoTexto = cap.modoLeveAuto ? 'ligado' : 'desligado';
  const opcao = (valor, texto) => `<button type="button" class="segmento${pref === valor ? ' ativo' : ''}" data-modo-leve="${valor}" aria-pressed="${pref === valor}">${texto}</button>`;
  el.innerHTML = `
    <div class="campo">
      <span class="rotulo">Modo leve</span>
      <div class="segmentos" role="group" aria-label="Modo leve">
        ${opcao('auto', `Automático <small>(${autoTexto})</small>`)}
        ${opcao('ligado', 'Ligado')}
        ${opcao('desligado', 'Desligado')}
      </div>
    </div>
    <dl class="dados">
      <dt>Aparelho</dt><dd id="info-nivel" data-nivel="${cap.nivel}">${NOMES_NIVEL[cap.nivel]}${cap.motivos.length ? ` <span class="nota">(${esc(cap.motivos.join(', '))})</span>` : ''}</dd>
      <dt>Memória</dt><dd>${cap.memoriaGB ? `${cap.memoriaGB} GB${cap.memoriaGB >= 8 ? ' ou mais' : ''}` : '<span class="nota">o navegador não informa</span>'}</dd>
      <dt>Vídeo</dt><dd class="quebra">${esc(cap.gpu.renderizador || 'desconhecido')}</dd>
      <dt>Teste rápido</dt><dd>${cap.testeMs.toLocaleString('pt-BR')} ms <span class="nota">(menor é melhor)</span></dd>
      <dt>Núcleos</dt><dd>${cap.nucleos || '—'}</dd>
      <dt>Limite na tela</dt><dd id="info-limite" data-valor="${p.limiteTela}">${formatarTriangulos(p.limiteTela)} triângulos</dd>
      <dt>Sombras</dt><dd>${p.sombras ? 'sim' : 'não'}</dd>
      <dt>Salva em</dt><dd>${esc(estado.ondeSalva || 'navegador')}</dd>
    </dl>
  `;
}

export function renderizarMemoria(el, uso, perfil) {
  el.innerHTML = `
    <dl class="dados">
      <dt>Total</dt><dd>${formatarMB((uso.heapMB || 0) + uso.modeloMB + uso.telaMB)}</dd>
      <dt>JavaScript</dt><dd>${uso.heapMB != null ? formatarMB(uso.heapMB) : '<span class="nota">o navegador não informa</span>'}</dd>
      <dt>Modelo</dt><dd>${formatarMB(uso.modeloMB)}</dd>
      <dt>Malha da tela</dt><dd>${uso.telaMB ? formatarMB(uso.telaMB) : 'usa a do modelo'}</dd>
      <dt>Seguro até</dt><dd>${formatarMB(perfil.orcamentoMB)}</dd>
    </dl>
    <p class="dica">Dica: feche o Bambu Studio e deixe poucas abas abertas enquanto usa o app.</p>
  `;
}
