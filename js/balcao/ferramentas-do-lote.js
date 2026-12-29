// O que ajuda antes e depois de imprimir uma lista de nomes (Balcão, etapa 4.12e), no chaveiro e
// nos outros produtos: conferir os nomes, imprimir uma prova, refazer só alguns e baixar o mapa.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { avisar } from '../base/ui/paineis.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import { el } from './campos.js';
import { conferirNomes, porAcentos, porMaiusculas, tirarRepetidos, nomeDaProva } from './conferir-nomes.js';

const CHAVE = 'balcao-nomes-certos'; // em 'preferencias': o que o Yuri disse que está certo
const listar = (l, max = 3) => (l.length > max ? `${l.slice(0, max).join(', ')} e mais ${l.length - max}` : l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0]);
let certos = null; // (os mesmos em todos os produtos)
const lerCertos = async () => (certos ||= new Set(await armazenamento.ler('preferencias', CHAVE, []).catch(() => [])));

/** Marca nomes numa lista e diz quantos de cada: Map chave → quantos, ou null (cancelou). */
export function escolherNomes({ titulo, texto, rotulo, nomes }) {
  const dialogo = el('dialog', { class: 'dialogo escolher-nomes', 'aria-labelledby': 'escolher-titulo' });
  const linhas = nomes.map((x) => {
    const c = el('input', { type: 'checkbox', 'data-escolhe': x.chave }), n = el('input', { type: 'number', min: 1, max: 50, value: 1, inputmode: 'numeric', 'aria-label': `Quantos de ${x.nome}` });
    n.hidden = true;
    c.addEventListener('change', () => { n.hidden = !c.checked || x.qtd < 2; contar(); });
    return { x, c, n, li: el('li', {}, el('label', { class: 'caixa-marcar' }, c, el('span', { class: 'marca', 'aria-hidden': 'true' }), el('span', {}, x.nome, x.qtd > 1 ? el('small', {}, ` (${x.qtd} na lista)`) : null)), n) };
  });
  const sim = el('button', { type: 'button', class: 'botao principal', 'data-resposta': 'sim' }), nao = el('button', { type: 'button', class: 'botao' }, 'Cancelar');
  const contar = () => { const q = linhas.filter((l) => l.c.checked).length; sim.textContent = `${rotulo}${q ? ` ${q}` : ''}`; sim.disabled = !q; };
  contar();
  dialogo.append(el('h2', { id: 'escolher-titulo' }, titulo), el('p', {}, texto), el('ul', {}, ...linhas.map((l) => l.li)), el('div', { class: 'dialogo-botoes' }, sim, nao));
  document.body.append(dialogo);
  return new Promise((resolver) => {
    const fim = (v) => { dialogo.close(); dialogo.remove(); resolver(v); };
    sim.addEventListener('click', () => fim(new Map(linhas.filter((l) => l.c.checked).map(({ x, n }) => [x.chave, Math.min(50, Math.max(1, Math.round(Number(n.value)) || 1))]))));
    nao.addEventListener('click', () => fim(null));
    dialogo.addEventListener('cancel', (e) => { e.preventDefault(); fim(null); });
    dialogo.showModal();
  });
}

/**
 * texto() e trocarTexto(novo): a lista escrita; nomes(): [{ chave, nome, qtd }] dela inteira;
 * mapa(): { malha, quem: [nome de cada objeto], titulo } do que está na tela, ou null;
 * aoMudar(): refaz a prévia. Devolve { elemento, atualizar, filtrar(itens), so }.
 */
export function criarFerramentasDoLote({ texto, trocarTexto, nomes, mapa, aoMudar }) {
  let so = null; // { motivo: 'prova' | 'refazer', quais: Map chave → quantos }
  const conferir = el('ul', { class: 'conferir-nomes', 'aria-label': 'Conferir os nomes', role: 'status' }), faixaTexto = el('span'), faixa = el('p', { class: 'so-alguns', role: 'status' }, faixaTexto, el('button', { type: 'button', class: 'botao', 'data-ferramenta': 'todos' }, 'Voltar para todos'));
  const botao = (acao, t) => el('button', { type: 'button', class: 'botao', 'data-ferramenta': acao }, el('span', {}, t));
  const prova = botao('prova', 'Imprimir uma prova'), refazer = botao('refazer', 'Refazer só alguns'), mapaB = botao('mapa', 'Baixar o mapa');
  const elemento = el('div', { class: 'ferramentas-do-lote' }, faixa, conferir, el('div', { class: 'botoes-ferramentas' }, prova, refazer, mapaB),
    el('p', { class: 'dica' }, 'A prova sai com o nome mais comprido: confira a letra, a cor e o tamanho antes de imprimir todos. O mapa mostra qual peça é de quem.'));
  let achados = { repetidos: [], acentos: [], minusculas: [] }, mostrados = '';

  function desenhar() {
    const lista = nomes(), linha = (id, t, ...botoes) => el('li', { 'data-conferir': id }, el('p', {}, t), el('div', { class: 'botoes-fontes' }, ...botoes));
    const b = (acao, t, valor = '', classe = 'botao') => el('button', { type: 'button', class: classe, 'data-conserta': acao, 'data-valor': valor }, t);
    achados = conferirNomes(texto(), certos || new Set());
    const { repetidos, acentos, minusculas } = achados;
    // (só refaz se mudou: sair do campo da lista também passa por aqui, e o toque no botão se perderia)
    const agora = JSON.stringify(achados);
    if (agora !== mostrados) conferir.replaceChildren(
      ...(repetidos.length ? [linha('repetidos', `${listar(repetidos.map((x) => `${x.nome} (${x.vezes} vezes)`))} ${repetidos.length > 1 ? 'aparecem' : 'aparece'} mais de uma vez na lista: vai sair peça repetida. São pessoas diferentes?`,
        b('repetidos', 'Deixar uma só'), b('repetidos-certo', 'São pessoas diferentes', '', 'botao discreto'))] : []),
      ...(acentos.length ? [linha('acentos', `Talvez falte acento em ${listar(acentos.map((x) => x.de))}. Depois de impresso não dá para corrigir.`,
        ...acentos.slice(0, 4).map((x) => b('acento', `${x.de} → ${x.para}`, x.de)), ...(acentos.length > 1 ? [b('acentos', `Corrigir ${acentos.length > 4 ? `os ${acentos.length}` : 'todos'}`)] : []), b('acentos-certo', 'É assim mesmo', '', 'botao discreto'))] : []),
      ...(minusculas.length ? [linha('minusculas', `${listar(minusculas)} ${minusculas.length > 1 ? 'estão todos' : 'está todo'} em letra minúscula.`, b('minusculas', 'Pôr a maiúscula'), b('minusculas-certo', 'É assim mesmo', '', 'botao discreto'))] : []));
    mostrados = agora;
    conferir.hidden = !conferir.children.length;
    // quem saiu da lista sai também da escolha
    if (so) { const vale = new Set(lista.map((x) => x.chave)); so.quais = new Map([...so.quais].filter(([k]) => vale.has(k))); if (!so.quais.size) so = null; }
    faixa.hidden = !so;
    if (so) {
      const quem = lista.filter((x) => so.quais.has(x.chave)).map((x) => x.nome);
      faixaTexto.textContent = so.motivo === 'prova' ? `Prova: só ${quem[0]}, dos ${lista.length} da lista.` : `Mostrando só ${quem.length} dos ${lista.length}: ${listar(quem)}.`;
    }
    prova.hidden = refazer.hidden = lista.length < 2;
    prova.disabled = !!so && so.motivo === 'prova';
  }

  const lembrar = (l) => { for (const x of l) certos.add(x); armazenamento.gravar('preferencias', CHAVE, [...certos].slice(-400)).catch(() => {}); desenhar(); };
  const escrever = (novo, aviso) => { const antes = texto(); trocarTexto(novo); avisar(aviso, 'ok', 7000, { rotulo: 'Desfazer', fazer: () => trocarTexto(antes) }); };
  const filtrar = (motivo, quais) => { so = quais ? { motivo, quais } : null; desenhar(); aoMudar(); };

  elemento.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    await lerCertos();
    const { conserta, valor, ferramenta } = b.dataset;
    if (conserta === 'repetidos') escrever(tirarRepetidos(texto(), achados.repetidos.map((x) => x.chave)), 'Pronto: cada nome uma vez só.');
    else if (conserta === 'repetidos-certo') lembrar(achados.repetidos.map((x) => x.chave));
    else if (conserta === 'acento') { const t = achados.acentos.filter((x) => x.de === valor); escrever(porAcentos(texto(), t), `Pronto: ${t[0].para}.`); } else if (conserta === 'acentos') escrever(porAcentos(texto(), achados.acentos), 'Pronto: acentos corrigidos.');
    else if (conserta === 'acentos-certo') lembrar(achados.acentos.map((x) => x.de.toLowerCase()));
    else if (conserta === 'minusculas') escrever(porMaiusculas(texto()), 'Pronto: nomes com maiúscula.');
    else if (conserta === 'minusculas-certo') lembrar(achados.minusculas.map((x) => `min:${x}`));
    else if (ferramenta === 'todos') filtrar('', null);
    else if (ferramenta === 'prova') filtrar('prova', new Map([[nomeDaProva(nomes()).chave, 1]]));
    else if (ferramenta === 'refazer') {
      const quais = await escolherNomes({ titulo: 'Refazer quais?', texto: 'Marque só os que falharam ou faltaram. A lista e o visual de cada nome continuam guardados.', rotulo: 'Refazer', nomes: nomes() });
      if (quais) filtrar('refazer', quais);
    } else if (ferramenta === 'mapa') {
      b.disabled = true;
      try {
        const m = mapa();
        if (!m) throw new Error('a lista ainda não está pronta.');
        const { desenharMapa, pngDoCanvas } = await import('./mapa.js');
        const nome = nomeSeguro(`Mapa_${m.titulo}.png`);
        baixar(await pngDoCanvas(desenharMapa(m.malha, m)), nome);
        avisar(`Pronto: ${nome}, com o nome em cima de cada peça.`, 'ok', 5000);
      } catch (x) { avisar(`Não consegui fazer o mapa: ${x.message}`, 'erro', 0); } finally { b.disabled = false; }
    }
  });
  lerCertos().then(() => { if (elemento.isConnected) desenhar(); });

  return {
    elemento,
    atualizar: desenhar,
    /** O motivo do recorte ('prova', 'refazer') ou ''. */
    get so() { return so ? so.motivo : ''; },
    /** Só os nomes escolhidos (itens com chave e qtd), ou todos. */
    filtrar: (itens) => (so ? itens.filter((x) => so.quais.has(x.chave)).map((x) => ({ ...x, qtd: so.quais.get(x.chave) })) : itens),
    largar() { so = null; },
  };
}
