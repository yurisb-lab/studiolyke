// O formulário da Personalização (bloco 4.9): os modelos que o Yuri comprou, com o nome trocado a cada pedido.
//
//   lista      os arquivos guardados no aparelho, e o botão de enviar
//   preparar   uma vez por arquivo: conferir as letras achadas, escrever o que está lá, escolher
//              a fonte mais parecida e guardar
//   usar       a cada pedido: digitar o nome novo (ou colar a lista), ver a prévia e exportar
//
// Quem mostra a peça no 3D e exporta é o app.js. O trabalho pesado fica no trabalhador (trabalhador.js).

import { avisar } from '../base/ui/paineis.js';
import { baixar } from '../base/ui/baixar.js';
import { protegerGuardados } from '../base/armazenamento.js';
import { FONTES } from '../base/fontes.js';
import { unir } from '../base/formas2d.js';
import { SLOTS_AMS, filamentosDaMalha } from '../base/filamentos-ams.js';
import { el, montarSlots, seletorDeFonte } from '../base/ui/campos.js';
import { TAMANHO } from './medidas.js';
import { nomesDoLote, MAX_NOMES } from '../base/lote.js';
import { listarFontes, guardarFonte, tirarFonte, verFonte, mostrarFontesNaTela, MAX_MB_DA_FONTE } from './fontes-proprias.js';
import { listarArquivos, guardarArquivo, trazerArquivo, lerArquivo, mudarArquivo, tirarArquivo, MAX_NOME_DO_ARQUIVO } from './guardar.js';
import { criarNuvem } from './nuvem.js';
import { desenharAchado, marcarNoDesenho } from './desenho.js';

const ESPERA_MS = 450;
const SUGESTOES = 6;
const MAX_TEXTO = 40;
const fmt = (x, casas = 0) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const DE_USAR = ['quantos', 'lista', 'novo', 'maiusculas', 'fonteNova', 'tamanho', 'cores', 'corBase', 'corLetras', 'base']; // os campos do passo "usar"
const COMO = { solta: 'letras soltas', saltada: 'letras saltadas', afundada: 'letras afundadas' };

/** Fala com o trabalhador: um pedido por vez na fila dele, cada um com a própria resposta. */
function criarTrabalhador(progresso, fontes) {
  let w = null, n = 0;
  const esperando = new Map();
  const cair = (mensagem) => { for (const e of esperando.values()) e.falha(new Error(mensagem)); esperando.clear(); if (w) w.terminate(); w = null; };
  const ligar = () => {
    w = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: m }) => {
      const e = esperando.get(m.pedido);
      if (!e) return;
      if (m.tipo === 'progresso') { progresso(m.fase, m.fracao); return; }
      esperando.delete(m.pedido);
      if (m.tipo === 'pronto') e.ok(m.resultado); else e.falha(new Error(m.mensagem));
    };
    w.onerror = (e) => { e.preventDefault(); cair('O processamento parou. Pode ter faltado memória: feche outras abas e tente de novo.'); };
    w.postMessage({ pedido: 0, tipo: 'fontesProprias', dados: { fontes: fontes() } });
  };
  return {
    pedir(tipo, dados) {
      if (!w) ligar();
      const pedido = ++n;
      return new Promise((ok, falha) => { esperando.set(pedido, { ok, falha }); w.postMessage({ pedido, tipo, dados }); });
    },
    /** As fontes enviadas mudaram. */
    fontesMudaram() { if (w) w.postMessage({ pedido: 0, tipo: 'fontesProprias', dados: { fontes: fontes() } }); },
    /** Fecha e devolve a memória (voltou para a lista, ou abriu outro arquivo no meio de uma conta). */
    fechar() { cair('Cancelado.'); },
  };
}

export function criarTelaArquivos({ caixa, mostrar, vazio, progresso, limite, fotografar }) {
  const estado = {
    passo: 'lista', lista: [], proprias: [], calculando: false, resultado: null, pedido: 0,
    aberto: null, // o que está sendo preparado ou usado: { id?, nome, arquivo, nomeDoArquivo, achados, qual, texto, fontes, fonte, tela }
  };
  let form = null, espera = 0;
  const trabalhador = criarTrabalhador((fase, f) => progresso(`${fase}${f > 0 ? ` ${Math.round(f * 100)}%` : ''}`), () => estado.proprias.map(({ id, nome, arquivo }) => ({ id, nome, arquivo })));
  const nuvem = criarNuvem({
    // chegou alguma coisa: refaz a lista (e as fontes); quem está no meio de um pedido não perde nada
    aoMudar: async () => { await carregarFontes(); await carregarLista(); },
  });
  estado.nuvem = nuvem.estado;
  const $ = (s) => form.querySelector(s);
  const achado = () => estado.aberto && estado.aberto.achados && estado.aberto.achados[estado.aberto.qual];
  const ocupar = (sim) => { estado.calculando = sim; form.classList.toggle('ocupado', sim); };

  // --- montar -------------------------------------------------------------------------

  function montar() {
    const enviarArquivo = (name, texto, accept, rotulo) => el('label', { class: 'botao enviar-arquivo' }, el('span', {}, texto), el('input', { type: 'file', name, accept, 'aria-label': rotulo }));
    const voltar = () => el('button', { type: 'button', class: 'botao discreto voltar', 'data-arq': 'voltar' }, '‹ Meus arquivos');
    form = el('form', { id: 'form-arquivos', class: 'form-arquivos', autocomplete: 'off', novalidate: true },
      el('section', { 'data-passo': 'lista' },
        el('h2', {}, 'Meus arquivos'),
        el('label', { class: 'botao principal enviar-arquivo' }, el('span', {}, 'Enviar arquivo'), el('input', { type: 'file', name: 'arquivo', accept: '.3mf,.stl,.obj,model/3mf,model/stl', 'aria-label': 'Enviar arquivo 3MF, STL ou OBJ' })),
        el('p', { class: 'dica' }, 'Envie o modelo que você comprou (3MF, STL ou OBJ). O app acha o nome que está nele, e depois é só digitar outro.'),
        el('ul', { class: 'cartoes-arquivos' })),
      nuvem.secao,
      el('section', { 'data-passo': 'lista', 'data-minhas-fontes': true },
        el('h2', {}, 'Minhas fontes'), el('ul', { class: 'cartoes-arquivos lista-fontes' })),
      el('section', { 'data-passo': 'lista' },
        el('h2', {}, 'Cópia de segurança'),
        el('p', { class: 'dica' }, 'Um arquivo com tudo o que está guardado aqui. Serve para levar do computador ao celular, ou para não perder nada.'),
        el('div', { class: 'dois-botoes' },
          el('button', { type: 'button', class: 'botao', 'data-arq': 'copiar' }, el('span', {}, 'Baixar cópia')),
          enviarArquivo('copia', 'Trazer cópia', '.zip,application/zip', 'Trazer uma cópia de segurança (ZIP)'))),
      el('section', { 'data-passo': 'preparar', hidden: true },
        voltar(),
        el('h2', {}, 'Onde está o nome'),
        el('div', { class: 'lugar-desenho' }),
        el('p', { class: 'dica', 'data-onde': true }),
        el('button', { type: 'button', class: 'botao', 'data-arq': 'outro' }, el('span', {}, 'Não é aqui: procurar em outro lugar'))),
      el('section', { 'data-passo': 'preparar', hidden: true },
        el('h2', {}, 'O que está escrito'),
        el('input', { type: 'text', name: 'atual', class: 'campo-nome', maxlength: MAX_TEXTO, spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Maria', 'aria-label': 'O que está escrito no arquivo' }),
        el('p', { class: 'dica' }, 'Escreva igual ao arquivo, com as mesmas maiúsculas e acentos. É assim que o app acha a fonte.')),
      el('section', { 'data-passo': 'preparar', 'data-fontes': true, hidden: true },
        el('h2', {}, 'Fonte mais parecida'),
        el('div', { class: 'fontes parecidas', role: 'radiogroup', 'aria-label': 'Fonte mais parecida' }),
        el('label', { class: 'linha-fonte2' }, el('span', {}, 'Outra fonte'), el('select', { name: 'outraFonte' })),
        enviarArquivo('fonteDoArquivo', 'Enviar a fonte (TTF ou OTF)', '.ttf,.otf,font/ttf,font/otf', 'Enviar a fonte do arquivo, TTF ou OTF')),
      el('section', { 'data-passo': 'preparar', hidden: true },
        el('h2', {}, 'Guardar'),
        el('input', { type: 'text', name: 'nome', class: 'campo-nome campo-linha2', maxlength: MAX_NOME_DO_ARQUIVO, enterkeyhint: 'done', 'aria-label': 'Nome para achar este arquivo depois' }),
        el('button', { type: 'button', class: 'botao principal', 'data-arq': 'guardar', disabled: true }, el('span', {}, 'Guardar arquivo'))),
      el('section', { 'data-passo': 'usar', hidden: true },
        voltar(), el('h2', { 'data-titulo': true }),
        el('div', { class: 'segmentos escolha-lote', role: 'radiogroup', 'aria-label': 'Quantos' },
          ...[['um', 'Um nome'], ['lote', 'Lista de nomes']].map(([v, t]) => el('label', { class: 'segmento' }, el('input', { type: 'radio', name: 'quantos', value: v, checked: v === 'um' }), el('span', {}, t)))),
        el('div', { class: 'linha-lista', 'data-lista': true, hidden: true },
          el('textarea', { name: 'lista', class: 'campo-palavras', rows: 7, spellcheck: 'false', autocapitalize: 'words', 'aria-label': 'Lista de nomes, um por linha' }),
          el('p', { class: 'dica', 'data-conta': true })),
        el('input', { type: 'text', name: 'novo', class: 'campo-nome', maxlength: MAX_TEXTO, spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Nome novo' }),
        el('label', { class: 'caixa-marcar' }, el('input', { type: 'checkbox', name: 'maiusculas' }), el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, 'Tudo em maiúsculas')),
        el('p', { class: 'dica', 'data-resumo': true })),
      el('section', { 'data-passo': 'usar', hidden: true },
        el('h2', {}, 'Letras'),
        el('label', { class: 'linha-fonte2', 'data-lugar-fonte': true }, el('span', {}, 'Fonte')),
        enviarArquivo('fonteNova2', 'Enviar outra fonte (TTF ou OTF)', '.ttf,.otf,font/ttf,font/otf', 'Enviar uma fonte, TTF ou OTF'),
        el('label', { class: 'campo-mm' }, el('span', {}, 'Tamanho', el('small', {}, ' (100 = igual ao arquivo)')), el('input', { type: 'number', name: 'tamanho', min: TAMANHO.min, max: TAMANHO.max, step: 5, inputmode: 'numeric' }), el('span', { class: 'un' }, '%'))),
      el('section', { 'data-passo': 'usar', 'data-so-se-segue': true, hidden: true },
        el('h2', {}, 'Base'),
        el('div', { class: 'segmentos', role: 'radiogroup', 'aria-label': 'Base' },
          ...[['acompanha', 'Acompanha o nome'], ['fica', 'Fica igual']].map(([v, t]) => el('label', { class: 'segmento' }, el('input', { type: 'radio', name: 'base', value: v }), el('span', {}, t))))),
      el('section', { 'data-passo': 'usar', hidden: true },
        el('h2', {}, 'Cores'),
        el('div', { class: 'segmentos', role: 'radiogroup', 'aria-label': 'Cores', 'data-de-onde': true },
          ...[['arquivo', 'Do arquivo'], ['ams', 'Do meu AMS']].map(([v, t]) => el('label', { class: 'segmento' }, el('input', { type: 'radio', name: 'cores', value: v }), el('span', {}, t)))),
        el('div', { 'data-ams': true },
          el('div', { class: 'linha-cor' }, el('span', {}, 'Base'), el('div', { class: 'slots', role: 'radiogroup', 'aria-label': 'Filamento: Base', 'data-slots': 'corBase' })),
          el('div', { class: 'linha-cor' }, el('span', { 'data-rotulo-letras': true }, 'Letras'), el('div', { class: 'slots', role: 'radiogroup', 'aria-label': 'Filamento: Letras', 'data-slots': 'corLetras' })))),
      el('section', { 'data-passo': 'usar', hidden: true },
        el('button', { type: 'button', class: 'botao', 'data-arq': 'refazer' }, el('span', {}, 'Escolher as letras de novo'))),
      el('ul', { class: 'avisos-chaveiro', id: 'avisos-arquivos', hidden: true }));
    const fonte = seletorDeFonte('Fonte do nome novo', '', 'A mesma do arquivo');
    fonte.name = 'fonteNova';
    $('[data-lugar-fonte]').append(fonte);
    caixa.append(form);
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'text') e.target.blur(); });
    form.addEventListener('click', (e) => { const b = e.target.closest('[data-arq], [data-abrir], [data-apagar], [data-apagar-fonte]'); if (b && !b.disabled) clicou(b).catch(falhou); });
    const aoEnviar = (nome, fazer) => form.elements[nome].addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) fazer(f).catch(falhou); });
    aoEnviar('arquivo', (f) => enviar(f));
    aoEnviar('copia', trazerCopia);
    aoEnviar('fonteDoArquivo', enviarFonte);
    aoEnviar('fonteNova2', enviarFonte);
    form.elements.atual.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => compararFontes().catch(falhou), ESPERA_MS); atualizarBotao(); });
    form.addEventListener('input', (e) => { if (DE_USAR.includes(e.target.name)) mudouReceita(); });
    form.addEventListener('change', (e) => {
      if (DE_USAR.includes(e.target.name)) mudouReceita(true);
      if (e.target.name === 'parecida' || e.target.name === 'outraFonte') { if (e.target.value) escolherFonte(e.target.value); }
    });
  }

  function irPara(passo) {
    estado.passo = passo;
    clearTimeout(espera);
    form.querySelectorAll('[data-passo]').forEach((s) => { s.hidden = s.dataset.passo !== passo || ('soSeSegue' in s.dataset && !estado.aberto?.info?.segue); });
    limparAvisos();
    if (caixa.parentElement) caixa.parentElement.scrollTop = 0;
  }

  function limparAvisos(lista = [], ruim = false) {
    const ul = $('#avisos-arquivos');
    ul.replaceChildren(...lista.map((t) => el('li', { class: ruim ? 'erro' : null }, t)));
    ul.hidden = !lista.length;
  }

  function falhou(e) {
    if (e && e.message === 'Cancelado.') return;
    console.warn(e);
    ocupar(false);
    limparAvisos([e.message], true);
    $('#avisos-arquivos').scrollIntoView({ block: 'nearest' });
  }

  async function clicou(b) {
    if (b.dataset.abrir) return abrir(b.dataset.abrir);
    if (b.dataset.apagar) return apagar(b.dataset.apagar);
    if (b.dataset.apagarFonte) return apagarFonte(b.dataset.apagarFonte);
    const fazer = { voltar: voltarParaLista, outro: outroLugar, guardar, refazer, copiar };
    return fazer[b.dataset.arq] ? fazer[b.dataset.arq]() : null;
  }

  // --- lista --------------------------------------------------------------------------

  async function carregarLista() {
    estado.lista = await listarArquivos();
    $('[data-arq="copiar"]').disabled = !estado.lista.length && !estado.proprias.length;
    $('.cartoes-arquivos').replaceChildren(...estado.lista.map((f) => el('li', {},
      el('button', { type: 'button', class: 'abrir-guardado cartao-arquivo', 'data-abrir': f.id },
        f.miniatura ? el('img', { src: f.miniatura, alt: '', width: 64, height: 64, loading: 'lazy' }) : el('span', { class: 'sem-foto', 'aria-hidden': 'true' }),
        el('span', { class: 'textos' }, el('strong', {}, f.nome), el('small', {}, `Nome no arquivo: ${f.texto}`), f.semDados ? el('small', { class: 'na-nuvem' }, 'Na nuvem: baixa ao abrir') : null)),
      el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-apagar': f.id, title: `Apagar "${f.nome}"`, 'aria-label': `Apagar ${f.nome}` }, '×'))));
  }

  // --- fontes enviadas e cópia de segurança ---------------------------------------------

  /** Lê as fontes guardadas e atualiza a lista, o seletor e o trabalhador. */
  async function carregarFontes() {
    estado.proprias = await listarFontes();
    trabalhador.fontesMudaram();
    mostrarFontesNaTela(estado.proprias);
    $('[data-minhas-fontes]').classList.toggle('sem-nada', !estado.proprias.length);
    $('.lista-fontes').replaceChildren(...estado.proprias.map((f) => el('li', {},
      el('span', { class: 'nome-fonte-minha' }, f.nome),
      el('button', { type: 'button', class: 'botao-icone apagar-guardado', 'data-apagar-fonte': f.id, title: `Apagar a fonte "${f.nome}"`, 'aria-label': `Apagar a fonte ${f.nome}` }, '×'))));
    const s = form.elements.fonteNova, valor = s.value;
    s.querySelectorAll('[data-minhas]').forEach((g) => g.remove());
    if (estado.proprias.length) {
      const g = el('optgroup', { label: 'Minhas fontes', 'data-minhas': true }, ...estado.proprias.map((f) => el('option', { value: f.id }, f.nome)));
      s.options[0].after(g);
    }
    s.value = valor;
    if (s.selectedIndex < 0) s.value = '';
  }

  async function enviarFonte(arquivo) {
    if (arquivo.size > MAX_MB_DA_FONTE * 1048576) throw new Error(`A fonte tem mais de ${MAX_MB_DA_FONTE} MB.`);
    const passo = estado.passo, pedido = estado.pedido;
    ocupar(true);
    const { nome } = await trabalhador.pedir('conferirFonte', { arquivo, nome: arquivo.name });
    const f = await guardarFonte({ nome, arquivo: new Blob([await arquivo.arrayBuffer()], { type: 'font/ttf' }) }); // (cópia: o do aparelho pode sumir)
    await carregarFontes();
    protegerGuardados();
    if (pedido !== estado.pedido || passo !== estado.passo) return; // saiu dali no meio: a fonte já está guardada
    ocupar(false);
    nuvem.mudou();
    avisar(`Fonte "${f.nome}" guardada.`, 'ok', 3000);
    if (passo === 'preparar') {
      await compararFontes();
      if (estado.aberto && estado.aberto.fontes.some((x) => x.id === f.id)) escolherFonte(f.id); // ele mandou a certa
    } else { form.elements.fonteNova.value = f.id; mudouReceita(true); }
  }

  async function apagarFonte(id) {
    const f = estado.proprias.find((x) => x.id === id);
    if (!f) return;
    const voltar = await tirarFonte(id);
    await carregarFontes();
    nuvem.mudou();
    avisar(`Fonte "${f.nome}" apagada.`, 'ok', 10000, {
      rotulo: 'Desfazer',
      fazer: () => voltar().then(carregarFontes).then(() => { nuvem.mudou(); avisar(`"${f.nome}" voltou.`, 'ok', 2500); }, (e) => avisar(`Não consegui desfazer: ${e.message}`, 'erro', 0)),
    });
  }

  async function copiar() {
    limparAvisos();
    ocupar(true);
    const itens = [];
    let faltou = 0;
    for (const { nuvem: la, mandar, semDados, ...ficha } of await listarArquivos()) {
      if (semDados) await nuvem.baixar(ficha.id, (f) => progresso(`Baixando "${ficha.nome}"… ${Math.round(f * 100)}%`)).catch((e) => console.warn(ficha.nome, e));
      const dados = await lerArquivo(ficha.id);
      if (dados) itens.push({ ficha, dados }); else faltou++;
    }
    const zip = await trabalhador.pedir('copiar', { itens, fontes: estado.proprias.map(({ nuvem: la, mandar, ...f }) => f) });
    ocupar(false);
    vazio();
    const d = new Date(), dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    baixar(zip, `Copia_Meus_Arquivos_${dia}.zip`);
    avisar(`Cópia pronta, com ${itens.length} ${itens.length === 1 ? 'arquivo' : 'arquivos'}. No outro aparelho, abra a Personalização e toque em "Trazer cópia".${faltou ? ` Faltou baixar da nuvem: ${faltou}. Tente de novo com internet.` : ''}`, faltou ? 'aviso' : 'ok', 9000);
  }

  async function trazerCopia(arquivo) {
    limparAvisos();
    ocupar(true);
    const { itens, fontes, ruins } = await trabalhador.pedir('lerCopia', { arquivo });
    let novos = 0;
    for (const f of fontes) await guardarFonte(f);
    for (const { ficha, dados } of itens) if (await trazerArquivo(ficha, dados)) novos++;
    protegerGuardados();
    ocupar(false);
    vazio();
    await carregarFontes();
    await carregarLista();
    nuvem.mudou();
    const havia = itens.length - novos;
    avisar([`${novos} ${novos === 1 ? 'arquivo veio' : 'arquivos vieram'} da cópia.`, havia ? `${havia} já ${havia === 1 ? 'estava' : 'estavam'} aqui e não ${havia === 1 ? 'mudou' : 'mudaram'}.` : '', ruins ? `${ruins} ${ruins === 1 ? 'veio estragado' : 'vieram estragados'} e ficou de fora.` : ''].filter(Boolean).join(' '), ruins ? 'aviso' : 'ok', 8000);
  }

  async function voltarParaLista() {
    trabalhador.fechar(); // devolve a memória do arquivo
    ocupar(false);
    estado.aberto = null;
    estado.resultado = null;
    estado.pedido++;
    irPara('lista');
    await carregarLista();
    vazio();
    nuvem.mudou();
  }

  async function apagar(id) {
    const f = estado.lista.find((x) => x.id === id);
    if (!f) return;
    const voltar = await tirarArquivo(id);
    await carregarLista();
    nuvem.mudou();
    avisar(`"${f.nome}" apagado dos seus arquivos.`, 'ok', 10000, {
      rotulo: 'Desfazer',
      fazer: () => voltar().then(carregarLista).then(() => { nuvem.mudou(); avisar(`"${f.nome}" voltou.`, 'ok', 2500); }, (e) => avisar(`Não consegui desfazer: ${e.message}`, 'erro', 0)),
    });
  }

  // --- preparar -----------------------------------------------------------------------

  /** Lê o arquivo e procura o texto. */
  async function enviar(arquivo, daFicha = null) {
    trabalhador.fechar();
    const pedido = ++estado.pedido;
    limparAvisos();
    ocupar(true);
    estado.resultado = null;
    vazio();
    const nomeDoArquivo = daFicha ? daFicha.nomeDoArquivo : arquivo.name;
    const r = await trabalhador.pedir('abrir', { arquivo, nome: nomeDoArquivo, procurar: true, limite: limite() });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    if (!r.achados.length) throw new Error('Não achei um nome que dê para trocar neste arquivo. O app reconhece letras soltas, saltadas ou afundadas, com o topo reto. Texto em curva ou misturado com o desenho ainda não dá.');
    estado.aberto = {
      id: daFicha ? daFicha.id : null, arquivo, nomeDoArquivo, achados: r.achados, qual: 0, fontes: [], fonte: null, tela: r.tela,
      nome: daFicha ? daFicha.nome : nomeDoArquivo.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim(),
    };
    form.elements.atual.value = daFicha ? daFicha.texto : '';
    form.elements.nome.value = estado.aberto.nome;
    irPara('preparar');
    verOriginal();
    mostrarAchado();
    if (daFicha) await compararFontes();
  }

  function verOriginal() {
    const { tela } = estado.aberto, t = tela.caixa.max.map((x, i) => x - tela.caixa.min[i]);
    estado.resultado = { tela, avisos: [], medidas: { largura: t[0], altura: t[1], espessura: t[2] }, detalhe: 'arquivo original', original: true, quem: estado.aberto.id || estado.pedido };
    mostrar(estado.resultado);
  }

  function mostrarAchado() {
    const a = achado(), topo = estado.aberto.fontes[0];
    desenharAchado($('.lugar-desenho'), a, topo ? topo.giro : a.angulo, tocar);
    const n = estado.aberto.achados.length;
    $('[data-onde]').textContent = `Em azul está o que vai ser trocado (${COMO[a.tipo]}). Toque num pedaço para tirar ou pôr.`;
    $('[data-arq="outro"]').hidden = n < 2;
    atualizarBotao();
  }

  function tocar(i) {
    const a = achado();
    a.pedacos[i].marcado = !a.pedacos[i].marcado;
    estado.aberto.textoComparado = null; // a conta das fontes é outra: não guarda com a de antes
    marcarNoDesenho($('.lugar-desenho'), a);
    clearTimeout(espera);
    espera = setTimeout(() => compararFontes().catch(falhou), ESPERA_MS);
    atualizarBotao();
  }

  function outroLugar() {
    const b = estado.aberto;
    b.qual = (b.qual + 1) % b.achados.length;
    b.fontes = [];
    b.fonte = null;
    mostrarAchado();
    return compararFontes();
  }

  const textoAtual = () => form.elements.atual.value.replace(/\s+/g, ' ').trim();
  const marcados = () => achado().pedacos.filter((p) => p.marcado);

  /** Escreve o que está lá com cada fonte e mostra as mais parecidas. */
  async function compararFontes() {
    clearTimeout(espera);
    const b = estado.aberto, texto = textoAtual();
    const nada = !texto || !marcados().length;
    $('[data-fontes]').hidden = nada;
    if (nada) { b.fontes = []; b.fonte = null; atualizarBotao(); return; }
    const pedido = ++estado.pedido;
    ocupar(true);
    const lista = await trabalhador.pedir('fontes', { forma: unir(...marcados().map((p) => p.forma)), angulo: achado().angulo, texto });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    const giroAntes = (b.fontes[0] || { giro: achado().angulo }).giro;
    b.fontes = lista;
    b.textoComparado = texto;
    if (lista.length && lista[0].giro !== giroAntes) mostrarAchado(); // estava de cabeça para baixo
    mostrarFontes();
    escolherFonte(lista.length ? lista[0].id : null);
    verOriginal();
    limparAvisos(!lista.length ? ['Nenhuma fonte do catálogo tem todas essas letras.']
      : lista[0].nota < 0.45 ? ['Nenhuma fonte ficou parecida. Confira se escreveu igual ao arquivo e se só o nome está em azul.'] : []);
  }

  function mostrarFontes() {
    const b = estado.aberto, texto = b.textoComparado;
    $('.parecidas').replaceChildren(...b.fontes.slice(0, SUGESTOES).map((f) => {
      const ficha = verFonte(f.id, estado.proprias), amostra = el('span', { class: 'amostra' }, texto);
      amostra.style.fontFamily = `${ficha.familia}, system-ui, sans-serif`;
      return el('label', { class: 'fonte' }, el('input', { type: 'radio', name: 'parecida', value: f.id }), amostra, el('span', { class: 'nome-fonte' }, `${ficha.nome} · ${fmt(f.nota * 100)}% igual`));
    }));
    const resto = new Set(b.fontes.slice(SUGESTOES).map((f) => f.id));
    form.elements.outraFonte.replaceChildren(el('option', { value: '' }, 'Escolher…'), ...[...estado.proprias, ...FONTES].filter((f) => resto.has(f.id)).map((f) => el('option', { value: f.id }, f.nome)));
  }

  function escolherFonte(id) {
    estado.aberto.fonte = id;
    form.querySelectorAll('[name="parecida"]').forEach((r) => { r.checked = r.value === id; });
    form.elements.outraFonte.value = estado.aberto.fontes.slice(SUGESTOES).some((f) => f.id === id) ? id : '';
    atualizarBotao();
  }

  function atualizarBotao() {
    const b = estado.aberto;
    $('[data-arq="guardar"]').disabled = !(b && b.fonte && textoAtual() && b.textoComparado === textoAtual() && b.achados && marcados().length);
  }

  /** A foto pequena do cartão. */
  async function miniatura() {
    try {
      const png = await fotografar(160);
      return png ? await new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = falha; r.readAsDataURL(new Blob([png], { type: 'image/png' })); }) : null;
    } catch { return null; }
  }

  async function guardar() {
    const b = estado.aberto, a = achado(), texto = textoAtual();
    const { id: fonte, nota, ...medida } = b.fontes.find((f) => f.id === b.fonte);
    const t = b.tela.caixa.max.map((x, i) => x - b.tela.caixa.min[i]);
    const dados = { arquivo: b.arquivo, nomeDoArquivo: b.nomeDoArquivo, achado: { ...a, pedacos: marcados() }, texto, fonte, nota, medida };
    const ficha = { nome: form.elements.nome.value, texto, tamanho: t, miniatura: await miniatura() };
    ocupar(true);
    const f = b.id ? await mudarArquivo(b.id, ficha, dados) : await guardarArquivo({ ...ficha, dados });
    ocupar(false);
    if (!f) throw new Error('Este arquivo foi apagado em outra aba. Envie de novo.');
    protegerGuardados();
    nuvem.mudou();
    avisar(`"${f.nome}" guardado.`, 'ok', 3000);
    await abrir(f.id);
  }

  // --- usar ---------------------------------------------------------------------------

  async function abrir(id) {
    const ficha = (await listarArquivos()).find((f) => f.id === id);
    trabalhador.fechar();
    const pedido = ++estado.pedido;
    limparAvisos();
    ocupar(true);
    if (ficha && ficha.semDados) {
      try {
        await nuvem.baixar(id, (f) => { if (pedido === estado.pedido) progresso(`Baixando da nuvem… ${Math.round(f * 100)}%`); });
      } catch (e) {
        if (pedido !== estado.pedido) return;
        vazio();
        throw e;
      }
      if (pedido !== estado.pedido) return;
    }
    const dados = await lerArquivo(id);
    if (!ficha || !dados) { await carregarLista(); throw new Error('Não achei este arquivo guardado.'); }
    const r = await trabalhador.pedir('abrir', { arquivo: dados.arquivo, nome: dados.nomeDoArquivo, procurar: false, limite: limite() });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    estado.aberto = { ...dados, id, nome: ficha.nome, tela: r.tela, receita: ficha.receita || {}, info: null };
    irPara('usar');
    $('[data-titulo]').textContent = ficha.nome;
    form.elements.novo.value = '';
    form.elements.novo.placeholder = dados.texto;
    verOriginal();
    mudarArquivo(id, { usado: Date.now() }).catch(() => {});
    ocupar(true);
    const { achado: a, texto, fonte, medida } = dados;
    const info = await trabalhador.pedir('preparar', { ficha: { achado: a, texto, fonte, medida } });
    if (pedido !== estado.pedido) return;
    ocupar(false);
    estado.aberto.info = info;
    preencherReceita();
    verOriginal();
    if (form.elements.novo.value.trim() || marcado('quantos') === 'lote') await gerar(); // (digitou enquanto abria)
  }

  /** Os campos com o que ele usou da última vez neste arquivo (menos o nome). */
  function preencherReceita() {
    const { receita: r, texto, fonte, info } = estado.aberto, f = form.elements;
    f.maiusculas.checked = r.maiusculas ?? (texto === texto.toLocaleUpperCase('pt-BR') && texto !== texto.toLocaleLowerCase('pt-BR'));
    f.fonteNova.options[0].textContent = `Do arquivo (${verFonte(fonte, estado.proprias).nome})`;
    f.fonteNova.value = r.fonte || '';
    if (f.fonteNova.selectedIndex < 0) f.fonteNova.value = ''; // (fonte enviada que ele apagou)
    f.tamanho.value = r.tamanho || 100;
    form.querySelectorAll('[data-slots]').forEach((e) => montarSlots(e, e.dataset.slots));
    $('[data-de-onde]').hidden = !info.filamentos;
    $('[data-rotulo-letras]').textContent = info.afundada ? 'Fundo das letras' : 'Letras';
    const marcar = (nome, v) => { const e = form.querySelector(`[name="${nome}"][value="${v}"]`); if (e) e.checked = true; };
    marcar('cores', !info.filamentos || r.cores === 'ams' ? 'ams' : 'arquivo');
    marcar('corBase', r.corBase || 4);
    marcar('corLetras', r.corLetras || (info.afundada ? r.corBase || 4 : 1)); // afundada: sem troca de cor, a não ser que ele peça
    marcar('base', r.base || 'acompanha');
    marcar('quantos', r.quantos === 'lote' ? 'lote' : 'um');
    f.lista.value = r.lista || '';
    mostrarQuantos();
    $('[data-so-se-segue]').hidden = !info.segue;
    mostrarCores();
    $('[data-resumo]').textContent = `No arquivo está escrito "${texto}".`;
  }

  const marcado = (nome) => { const e = form.querySelector(`[name="${nome}"]:checked`); return e ? e.value : ''; };
  const mostrarCores = () => { $('[data-ams]').hidden = marcado('cores') !== 'ams'; };

  /** Um nome ou a lista: mostra o campo certo e quantos nomes há. */
  function mostrarQuantos() {
    const lote = marcado('quantos') === 'lote';
    $('[data-lista]').hidden = !lote;
    form.elements.novo.hidden = lote;
    if (!lote) return;
    const { nomes, cortados } = nomesDaLista();
    $('[data-conta]').textContent = !nomes.length ? `Um nome por linha (até ${MAX_NOMES}). Pode colar a lista do WhatsApp.`
      : `${nomes.length} ${nomes.length === 1 ? 'nome' : 'nomes'}${cortados ? `. A lista passou de ${MAX_NOMES}: ${cortados} ${cortados === 1 ? 'ficou' : 'ficaram'} de fora` : ''}.`;
  }

  const nomesDaLista = () => { const l = nomesDoLote(form.elements.lista.value); return { ...l, nomes: l.nomes.map((n) => n.replace(/\s*;\s*/g, ' ').trim()) }; };

  /** O que está nos campos (sem o nome). */
  function lerReceita() {
    const f = form.elements, t = Math.round(Number(f.tamanho.value));
    return {
      maiusculas: f.maiusculas.checked, fonte: f.fonteNova.value, tamanho: t ? Math.min(TAMANHO.max, Math.max(TAMANHO.min, t)) : 100,
      cores: marcado('cores') || 'arquivo', corBase: Number(marcado('corBase')) || 4, corLetras: Number(marcado('corLetras')) || 1, base: marcado('base') || 'acompanha',
      quantos: marcado('quantos') || 'um', lista: f.lista.value,
    };
  }

  const comoSai = (texto, r) => { const t = String(texto).replace(/\s+/g, ' ').trim(); return r.maiusculas ? t.toLocaleUpperCase('pt-BR') : t; };

  function mudouReceita(ja = false) {
    const b = estado.aberto;
    mostrarQuantos();
    if (estado.passo !== 'usar' || !b.info) return;
    b.receita = lerReceita();
    mostrarCores();
    clearTimeout(espera);
    espera = setTimeout(() => {
      gerar().catch(falhou);
      mudarArquivo(b.id, { receita: b.receita }).catch(() => {});
    }, ja ? 0 : ESPERA_MS);
  }

  /** A receita do trabalhador: o nome como sai e os filamentos de verdade. */
  const receitaCheia = (texto, r) => ({
    texto: comoSai(texto, r), fonte: r.fonte, tamanho: r.tamanho, base: r.base,
    ams: r.cores === 'ams' ? { filamentos: filamentosDaMalha(), corBase: r.corBase, corLetras: r.corLetras } : null,
  });

  let gerando = null, deNovo = false;
  /** Faz a prévia com o que está nos campos. Mudou no meio da conta: refaz só a última. */
  function gerar() {
    clearTimeout(espera);
    if (gerando) { deNovo = true; return gerando; }
    gerando = (async () => {
      do {
        deNovo = false;
        const b = estado.aberto;
        if (estado.passo !== 'usar' || !b || !b.info) return;
        const r = lerReceita(), lote = r.quantos === 'lote', pedido = estado.pedido;
        const nomes = lote ? nomesDaLista().nomes.map((n) => comoSai(n, r)) : null, texto = lote ? nomes[0] : comoSai(form.elements.novo.value, r);
        if (!texto) { limparAvisos(); verOriginal(); continue; }
        ocupar(true);
        try {
          const g = await trabalhador.pedir('gerar', { receita: receitaCheia(texto, r), nomes, limite: limite() });
          if (pedido !== estado.pedido) return;
          ocupar(false);
          if (deNovo) continue;
          estado.resultado = { ...g, texto, slots: r.cores === 'ams' ? SLOTS_AMS : null, quem: b.id };
          limparAvisos(g.avisos);
          mostrar(estado.resultado);
        } catch (e) {
          if (pedido !== estado.pedido) return;
          estado.resultado = null;
          vazio('Sem prévia');
          throw e;
        }
      } while (deNovo);
    })().finally(() => { gerando = null; });
    return gerando;
  }

  /** "Chaveiro Maria.3mf" vira "Chaveiro João"; sem o nome antigo no arquivo, o novo vai no fim. */
  function nomeDoNovo(b, texto) {
    const n = b.nome, i = n.toLocaleLowerCase('pt-BR').indexOf(b.texto.toLocaleLowerCase('pt-BR'));
    return (i >= 0 && b.texto.length > 1 ? n.slice(0, i) + texto + n.slice(i + b.texto.length) : `${n} ${texto}`).replace(/\s+/g, '_');
  }

  /** O 3MF da prévia: { blob, nome }. */
  async function gravar(miniatura) {
    const r = estado.resultado, sai = r && (r.quantos ? `lista ${r.quantos} ${r.quantos === 1 ? 'nome' : 'nomes'}` : r.texto);
    if (!r || r.original) throw new Error('digite o nome novo primeiro.');
    ocupar(true);
    try {
      return { blob: await trabalhador.pedir('gravar', { miniatura }), nome: `${nomeDoNovo(estado.aberto, sai)}.3mf` };
    } finally { ocupar(false); mostrar(r); }
  }

  const refazer = () => enviar(estado.aberto.arquivo, { ...estado.aberto });

  // --- vida da tela -------------------------------------------------------------------

  async function iniciar() {
    montar();
    await carregarFontes();
    await carregarLista();
    vazio();
    nuvem.iniciar();
  }

  return {
    estado,
    iniciar,
    pedirPrevia: () => (estado.passo === 'usar' ? gerar() : null),
    prontaParaExportar: () => !!(estado.passo === 'usar' && estado.resultado && !estado.resultado.original),
    gravar,
  };
}
