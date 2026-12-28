// Worker de "Meus arquivos": lê o arquivo comprado, acha o texto e compara as fontes. A malha
// inteira fica só aqui; para a tela vai a cópia leve (js/balcao/arquivos/para-tela.js).

import { CDN } from '../../config.js';
import { biblioteca, registrarBiblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import { garantirEstrutura } from '../../base/projeto.js';
import { FONTES, carregarFonte } from '../../base/fontes.js';
import { carregarBibliotecasDeTexto } from '../../base/letras-da-forma.js';
import { reconhecer } from './reconhecer.js';
import { fontesParecidas } from './fonte-parecida.js';
import { paraTela, buffersDaTela } from './para-tela.js';

const FORMATOS = ['3mf', 'stl', 'obj'];
const LIMITE_MB = 150;
let malha = null; // o arquivo aberto, como veio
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

async function ler(arquivo, nome, aoProgresso) {
  const ext = extensao(nome);
  if (/\.gcode(\.3mf)?$/i.test(nome)) throw new Error('Este arquivo já está fatiado: não dá para mudar o nome nele. Use o 3MF do projeto ou o STL que veio na compra.');
  if (['zip', 'rar', '7z'].includes(ext)) throw new Error('Este é um pacote compactado. Abra ele no aparelho e envie o 3MF ou o STL que está dentro.');
  if (!FORMATOS.includes(ext)) throw new Error(`Aqui não abre .${ext || '?'}. Use 3MF, STL ou OBJ.`);
  if (arquivo.size > LIMITE_MB * 1048576) throw new Error(`O arquivo tem mais de ${LIMITE_MB} MB. Simplifique na Oficina e envie de novo.`);
  let m;
  if (ext === '3mf') m = await (await import('../../base/io/3mf.js')).ler3mf(arquivo, await obterJSZip(), aoProgresso);
  else if (ext === 'stl') m = (await import('../../base/io/stl.js')).lerStl(await arquivo.arrayBuffer(), aoProgresso);
  else m = (await import('../../base/io/obj.js')).lerObj(await arquivo.arrayBuffer(), aoProgresso);
  if (!m.indices.length) throw new Error('O arquivo não tem nenhum triângulo.');
  garantirEstrutura(m);
  m.nome = nome;
  return m;
}

/** As fontes do catálogo, com quem não baixou de fora (sem internet, usa as que tem). */
async function todasAsFontes(avisar) {
  const prontas = new Map();
  let n = 0, erro = null;
  await Promise.all(FONTES.map((f) => carregarFonte(f.id).then((x) => prontas.set(f.id, x), (e) => { erro = e; }).finally(() => avisar('Baixando as fontes…', ++n / FONTES.length))));
  if (!prontas.size) throw erro;
  return new Map(FONTES.filter((f) => prontas.has(f.id)).map((f) => [f.id, prontas.get(f.id)]));
}

const TAREFAS = {
  /** Lê o arquivo, mostra e (se pedir) procura o texto. */
  async abrir({ arquivo, nome, procurar, limite }, avisar) {
    malha = null;
    avisar('Lendo o arquivo…', 0);
    const [m] = await Promise.all([ler(arquivo, nome, (f) => avisar('Lendo o arquivo…', f)), carregarBibliotecasDeTexto()]);
    malha = m;
    let achados = null;
    if (procurar) {
      avisar('Procurando o texto…', 0);
      achados = reconhecer(m, { aoProgresso: (f) => avisar('Procurando o texto…', f) }).achados;
    }
    const tela = await paraTela(m, limite, obterMeshopt);
    return { resultado: { tela, achados, triangulos: m.indices.length / 3 }, passar: buffersDaTela(tela) };
  },
  /** As fontes da mais parecida para a menos, com a medida de cada uma. */
  async fontes({ forma, angulo, texto }, avisar) {
    await carregarBibliotecasDeTexto();
    const fontes = await todasAsFontes(avisar);
    avisar('Comparando as letras…', 0);
    return { resultado: fontesParecidas(forma, angulo, texto, fontes, (f) => avisar('Comparando as letras…', f)) };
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
