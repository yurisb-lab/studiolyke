// Worker de "Meus arquivos": lê o arquivo comprado, acha o texto e compara as fontes. A malha
// inteira fica só aqui; para a tela vai a cópia leve (para-tela.js).

import { CDN } from '../config.js';
import { biblioteca, registrarBiblioteca, temBiblioteca } from '../base/bibliotecas.js';
import { garantirEstrutura, todasAsPartes } from '../base/projeto.js';
import { FONTES, carregarFonte, lerFonte } from '../base/fontes.js';
import { carregarBibliotecasDeTexto } from '../base/letras-da-forma.js';
import { reconhecer } from './reconhecer.js';
import { fontesParecidas } from './fonte-parecida.js';
import { preparar, personalizar } from './modos.js';
import { avisosPorNome, gramasDaMalha } from '../base/lote.js';
import { juntarLista, MAX_TRIANGULOS } from './lista.js';
import { fazerCopia, lerCopia } from './copia.js';
import { nomeDaCorLivre } from '../base/nomes-das-cores.js';
import { carregarManifold } from '../base/solidos.js';
import { gravar3mf } from '../base/io/3mf-gravar.js';
import { paraTela, placasDaPeca, buffersDaTela } from './para-tela.js';

const FORMATOS = ['3mf', 'stl', 'obj'];
const LIMITE_MB = 150;
let malha = null; // o arquivo aberto, como veio
let pronto = null; // a peça sem o nome velho, pronta para receber outro (trocar.js)
let feita = null; // a última peça com o nome novo
const fontesAbertas = new Map();
let proprias = new Map(); // as fontes que ele enviou: id → { nome, arquivo (Blob), fonte? }
const extensao = (nome) => ((/\.([a-z0-9]+)$/i.exec(nome || '') || [])[1] || '').toLowerCase();

async function obterJSZip() {
  await import(CDN.jszip); // só existe em UMD: carregado assim, ele se registra em self.JSZip
  if (!self.JSZip) throw new Error('Não consegui carregar o leitor de ZIP. Confira a internet e tente de novo.');
  return self.JSZip;
}

async function obterMeshopt() {
  if (!temBiblioteca('meshopt')) {
    const { MeshoptSimplifier } = await import(CDN.meshoptSimplificador);
    await MeshoptSimplifier.ready;
    registrarBiblioteca('meshopt', MeshoptSimplifier);
  }
  return biblioteca('meshopt');
}

async function carregarEarcut() {
  if (!temBiblioteca('earcut')) registrarBiblioteca('earcut', (await import(CDN.earcut)).default);
}

async function ler(arquivo, nome, aoProgresso) {
  const ext = extensao(nome);
  if (/\.gcode(\.3mf)?$/i.test(nome)) throw new Error('Este arquivo já está fatiado: não dá para mudar o nome nele. Use o 3MF do projeto ou o STL que veio na compra.');
  if (['zip', 'rar', '7z'].includes(ext)) throw new Error('Este é um pacote compactado. Abra ele no aparelho e envie o 3MF ou o STL que está dentro.');
  if (!FORMATOS.includes(ext)) throw new Error(`Aqui não abre .${ext || '?'}. Use 3MF, STL ou OBJ.`);
  if (arquivo.size > LIMITE_MB * 1048576) throw new Error(`O arquivo tem mais de ${LIMITE_MB} MB. Simplifique na Oficina e envie de novo.`);
  let m;
  if (ext === '3mf') m = await (await import('../base/io/3mf.js')).ler3mf(arquivo, await obterJSZip(), aoProgresso);
  else if (ext === 'stl') m = (await import('../base/io/stl.js')).lerStl(await arquivo.arrayBuffer(), aoProgresso);
  else m = (await import('../base/io/obj.js')).lerObj(await arquivo.arrayBuffer(), aoProgresso);
  if (!m.indices.length) throw new Error('O arquivo não tem nenhum triângulo.');
  garantirEstrutura(m);
  m.nome = nome;
  return m;
}

/** Uma fonte enviada, lida uma vez só. */
async function abrirPropria(id) {
  const p = proprias.get(id);
  if (!p) throw new Error('A fonte deste arquivo foi apagada deste aparelho. Envie a fonte de novo ou escolha outra em "Letras".');
  if (!p.fonte) { p.fonte = lerFonte(await p.arquivo.arrayBuffer()); p.fonte.nomeNoApp = p.nome; }
  return p.fonte;
}

/** As fontes do catálogo e as enviadas, com quem não baixou de fora (sem internet, usa as que tem). */
async function todasAsFontes(avisar) {
  const prontas = new Map();
  let n = 0, erro = null;
  await Promise.all(FONTES.map((f) => carregarFonte(f.id).then((x) => prontas.set(f.id, x), (e) => { erro = e; }).finally(() => avisar('Baixando as fontes…', ++n / FONTES.length))));
  if (!prontas.size) throw erro;
  const todas = new Map(FONTES.filter((f) => prontas.has(f.id)).map((f) => [f.id, prontas.get(f.id)]));
  for (const id of proprias.keys()) { try { todas.set(id, await abrirPropria(id)); } catch (e) { console.warn(e); } }
  return todas;
}

/** Uma peça por nome, nas placas. O nome que não dá certo fica de fora, com o motivo. */
function gerarLista(receita, nomes, avisar) {
  const itens = [], pecas = [];
  let triangulos = 0, r0 = null;
  for (const [i, texto] of nomes.entries()) {
    avisar(`Fazendo ${texto}…`, i / nomes.length);
    let r;
    try { r = personalizar(pronto, { ...receita, texto }, fontesAbertas); } catch (e) { itens.push({ nome: texto, r: { erro: e.message } }); continue; }
    itens.push({ nome: texto, r });
    triangulos += r.malha.indices.length / 3;
    if (triangulos > MAX_TRIANGULOS) throw new Error(`Este arquivo é pesado: numa lista cabem até ${pecas.length} nomes. Divida o pedido em listas menores.`);
    pecas.push({ malha: r.malha, nome: texto });
    r0 ||= r;
  }
  if (!pecas.length) throw new Error(itens.length ? itens[0].r.erro : 'Cole a lista de nomes, um por linha.');
  const { malha: m, placas, grandes } = juntarLista(pecas, { folga: pronto.folgaNaLista });
  // o que vale para todos aparece uma vez só, sem os nomes
  const comuns = r0.avisos.filter((a) => itens.length > 1 && itens.every((x) => !x.r.erro && x.r.avisos.includes(a)));
  for (const x of itens) if (x.r.avisos) x.r = { avisos: x.r.avisos.filter((a) => !comuns.includes(a) && !(grandes.includes(x.nome) && /maior que a mesa/.test(a))) };
  const avisos = [...comuns, ...avisosPorNome(itens), ...(grandes.length ? [`Maior que a mesa da A1: ${grandes.join(', ')}.`] : [])];
  return { malha: m, avisos, medidas: r0.medidas, escala: r0.escala, quantos: pecas.length, placas };
}

const TAREFAS = {
  /** As fontes que ele enviou: [{ id, nome, arquivo }]. */
  async fontesProprias({ fontes }) {
    proprias = new Map(fontes.map((f) => [f.id, proprias.get(f.id) || { nome: f.nome, arquivo: f.arquivo }]));
    return {};
  },
  /** Confere uma fonte antes de guardar e devolve o nome dela. */
  async conferirFonte({ arquivo, nome }) {
    await carregarBibliotecasDeTexto();
    let f = null;
    try { f = lerFonte(await arquivo.arrayBuffer()); } catch (e) { console.warn(e); }
    if (!f || !f.unitsPerEm || !f.charToGlyphIndex('A')) throw new Error('Não consegui ler esta fonte. Envie um arquivo TTF ou OTF (não serve WOFF nem ZIP).');
    const nomes = [f.names, f.names && f.names.windows, f.names && f.names.macintosh].filter(Boolean).map((n) => n.fullName && (n.fullName.pt || n.fullName.en || Object.values(n.fullName)[0]));
    return { resultado: { nome: String(nomes.find((n) => typeof n === 'string' && n.trim()) || nome.replace(/\.[a-z0-9]+$/i, '')).trim() } };
  },
  /** O ZIP com tudo o que está guardado. */
  async copiar({ itens, fontes }, avisar) {
    return { resultado: await fazerCopia({ itens, fontes }, (f) => avisar('Fazendo a cópia…', f)) };
  },
  /** O que há num ZIP de cópia. */
  async lerCopia({ arquivo }, avisar) {
    avisar('Lendo a cópia…', 0);
    return { resultado: await lerCopia(arquivo, await obterJSZip(), (f) => avisar('Lendo a cópia…', f)) };
  },
  /** Lê o arquivo, mostra e (se pedir) procura o texto. semTela: só lê (as fotos da tela inicial).
   *  parte: a do nome, se já se sabe (deixa de fora as placas opcionais). */
  async abrir({ arquivo, nome, procurar, limite, semTela, parte = null }, avisar) {
    malha = pronto = feita = null;
    avisar('Lendo o arquivo…', 0);
    const [m] = await Promise.all([ler(arquivo, nome, (f) => avisar('Lendo o arquivo…', f)), carregarBibliotecasDeTexto()]);
    malha = m;
    if (semTela) return { resultado: {} };
    let achados = null;
    if (procurar) {
      avisar('Procurando o texto…', 0);
      achados = reconhecer(m, { aoProgresso: (f) => avisar('Procurando o texto…', f) }).achados;
    }
    const doNome = parte === null ? null : todasAsPartes(m)[parte];
    const tela = await paraTela(doNome ? placasDaPeca(m, doNome.indiceObjeto) : m, limite, obterMeshopt);
    return { resultado: { tela, achados, triangulos: m.indices.length / 3 }, passar: buffersDaTela(tela) };
  },
  /** As fontes da mais parecida para a menos, com a medida de cada uma. */
  async fontes({ forma, angulo, texto }, avisar) {
    await carregarBibliotecasDeTexto();
    const fontes = await todasAsFontes(avisar);
    avisar('Comparando as letras…', 0);
    return { resultado: fontesParecidas(forma, angulo, texto, fontes, (f) => avisar('Comparando as letras…', f)) };
  },
  /** Tira o nome velho da peça aberta. ficha: { achado, texto, fonte, medida, modo? }. */
  async preparar({ ficha }, avisar) {
    avisar('Preparando a peça…', 0);
    await Promise.all([carregarBibliotecasDeTexto(), carregarManifold(), carregarEarcut()]);
    pronto = preparar(malha, ficha);
    const cor = (f) => (f && malha.filamentos[f - 1] ? malha.filamentos[f - 1].cor.slice(0, 7) : null);
    return { resultado: { filamentos: malha.filamentos.length, corBase: cor(pronto.filBase), corLetras: cor(pronto.filLetras), afundada: !pronto.letras, segue: !!pronto.modelo, solto: pronto.solto, placas: malha.placas.length, modo: pronto.modo && pronto.modo.tipo, umaCor: !!pronto.umaCor, variantes: (pronto.variantes || []).map((v) => v.nome) } };
  },
  /** A peça com o nome da receita (ou uma por nome da lista, nas placas), para a tela. */
  async gerar({ receita, nomes = null, limite }, avisar) {
    for (const id of new Set([receita.fonte || pronto.fonte, ...(pronto.fontesFixas || [])])) if (id && !fontesAbertas.has(id)) { avisar('Baixando a fonte…', 0); fontesAbertas.set(id, proprias.has(id) || id.startsWith('propria:') ? await abrirPropria(id) : await carregarFonte(id)); }
    feita = null;
    const r = nomes ? gerarLista(receita, nomes, avisar) : personalizar(pronto, receita, fontesAbertas);
    const tela = await paraTela(nomes ? r.malha : placasDaPeca(r.malha, r.objeto), limite, obterMeshopt);
    feita = r.malha;
    const alto = Math.min(r.medidas.largura, r.medidas.altura, r.medidas.espessura);
    return { resultado: { tela, avisos: r.avisos, medidas: r.medidas, escala: r.escala, quantos: r.quantos || null, placas: r.placas || null, doArquivo: nomes ? 0 : r.malha.placas.length, gramas: gramasDaMalha(feita, { recheio: alto > 6 ? 0.15 : null }), cores: feita.filamentos.map((f, i) => ({ n: i + 1, cor: f.cor.slice(0, 7), nome: nomeDaCorLivre(f.cor.slice(0, 7)) })) }, passar: buffersDaTela(tela) };
  },
  /** O 3MF da última peça gerada. */
  async gravar({ miniatura }, avisar) {
    if (!feita) throw new Error('A peça ainda não está pronta.');
    const r = await fetch(new URL('../../assets/presets/projeto-a1.json', import.meta.url));
    if (!r.ok) throw new Error('Não achei a configuração da A1.');
    const g = await gravar3mf(feita, { miniatura, modeloProjeto: await r.json(), aoProgresso: (fase, f) => avisar(fase, f) });
    return { resultado: new Blob(g.pedacos, { type: 'model/3mf' }) };
  },
};

// uma tarefa por vez, na ordem dos pedidos (a malha aberta é uma só)
let fila = Promise.resolve();
self.onmessage = ({ data: { pedido, tipo, dados } }) => {
  fila = fila.then(async () => {
    try {
      const { resultado, passar = [] } = await TAREFAS[tipo](dados, (fase, fracao) => postMessage({ pedido, tipo: 'progresso', fase, fracao }));
      postMessage({ pedido, tipo: 'pronto', resultado }, passar);
    } catch (e) {
      console.warn(e);
      postMessage({ pedido, tipo: 'erro', mensagem: e && e.message ? e.message : String(e) });
    }
  });
};
