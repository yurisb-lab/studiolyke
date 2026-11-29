// Worker de processamento: lê o arquivo (ou o projeto .lyke), aplica as receitas do
// histórico, monta a malha compacta, gera a malha leve da tela e grava o 3MF. Roda fora da tela para a página não travar. Cada tarefa usa um worker novo, que é
// encerrado no fim: assim a memória de trabalho (inclusive a do WASM) é devolvida.

import { CDN } from '../config.js';
import { lerStl } from '../io/stl.js';
import { lerObjColorido } from '../io/obj.js';
import { ler3mf } from '../io/3mf.js';
import { lerGltf, carregarDraco } from '../io/gltf.js';
import { lerPly } from '../io/ply.js';
import { decodificarImagemNavegador } from '../core/textura.js';
import { comCoresSuaves } from '../core/cor-suave.js';
import { gravar3mf, precisaListaDeFilamentos } from '../io/3mf-gravar.js';
import { garantirEstrutura } from '../core/projeto.js';
import { caixaDaMalha, caixasDosObjetos, transferiveis } from '../core/malha.js';
import { simplificarMalha } from '../core/simplificar.js';
import { prepararTela, atualizarResumo } from '../core/pintura.js';
import { aplicarReceitas, transferiveisDasVoltas, operacao } from '../ops/index.js';
import { registrarBiblioteca, temBiblioteca } from '../core/bibliotecas.js';
import { lerPacote } from '../core/pacote.js';
import * as armazenamento from '../core/armazenamento.js';

let meshopt = null;
async function obterMeshopt() {
  if (!meshopt) {
    const m = await import(CDN.meshoptSimplificador);
    meshopt = m.MeshoptSimplifier;
    await meshopt.ready;
  }
  return meshopt;
}

let jszip = null;
async function obterJSZip() {
  if (!jszip) {
    // O JSZip só existe em formato UMD; carregado assim ele se registra em self.JSZip.
    await import(CDN.jszip);
    jszip = self.JSZip;
    if (!jszip) throw new Error('Não consegui carregar o leitor de ZIP (JSZip).');
  }
  return jszip;
}

let draco = null;
async function obterDraco() {
  if (!draco) {
    const [texto, wasm] = await Promise.all([
      fetch(CDN.dracoWrapper).then((r) => { if (!r.ok) throw new Error('sem internet?'); return r.text(); }),
      fetch(CDN.dracoWasm).then((r) => { if (!r.ok) throw new Error('sem internet?'); return r.arrayBuffer(); }),
    ]);
    draco = await carregarDraco(texto, wasm);
  }
  return draco;
}

let meshoptDec = null;
async function obterMeshoptDecodificador() {
  if (!meshoptDec) {
    const m = await import(CDN.meshoptDecodificador);
    meshoptDec = m.MeshoptDecoder;
    await meshoptDec.ready;
  }
  return meshoptDec;
}

// Formatos de modelo que podem vir dentro de um .zip (em ordem de preferência)
const MODELOS_NO_ZIP = ['glb', 'gltf', 'obj', 'ply', 'stl', '3mf'];

/**
 * .zip com o modelo e os arquivos dele (OBJ + MTL + imagens, glTF + .bin + imagens):
 * devolve { arquivo (o modelo, como File), ext, arquivos: Map nome -> bytes (o resto) }.
 */
async function abrirZip(arquivo) {
  const JSZip = await obterJSZip();
  const zip = await JSZip.loadAsync(arquivo);
  const nomes = Object.keys(zip.files).filter((n) => !zip.files[n].dir && !/(^|\/)(__MACOSX|\.)/.test(n));
  const extDe = (n) => ((/\.([a-z0-9]+)$/i.exec(n) || [])[1] || '').toLowerCase();
  let modelo = null;
  for (const e of MODELOS_NO_ZIP) {
    modelo = nomes.find((n) => extDe(n) === e);
    if (modelo) break;
  }
  if (!modelo) throw new Error('O .zip não tem nenhum modelo (GLB, glTF, OBJ, PLY, STL ou 3MF).');
  const arquivos = new Map();
  for (const n of nomes) {
    if (n === modelo) continue;
    // só o que o modelo pode usar: materiais, buffers e imagens
    if (!/\.(mtl|bin|png|jpe?g|webp|bmp|gif)$/i.test(n)) continue;
    arquivos.set(n, await zip.file(n).async('uint8array'));
  }
  const bytes = await zip.file(modelo).async('uint8array');
  return { arquivo: new File([bytes], modelo.split('/').pop()), ext: extDe(modelo), arquivos };
}

/** Bibliotecas que as operações usam (o recorte usa o earcut). */
async function carregarBibliotecasDasOperacoes() {
  if (!temBiblioteca('earcut')) {
    const m = await import(CDN.earcut);
    registrarBiblioteca('earcut', m.default);
  }
}

const avisar = (id, fase, fracao) => postMessage({ id, tipo: 'progresso', fase, fracao });

/** Lê um modelo (STL, OBJ, 3MF, GLB, glTF, PLY ou .zip com eles) e devolve a malha compacta. */
async function lerModelo(id, arquivo, ext, { limiteTextura = 2_000_000, ladoTextura = 4096 } = {}) {
  let malha = null;
  {
    let arquivos = null;
    if (ext === 'zip') {
      avisar(id, 'Abrindo o .zip…', 0);
      ({ arquivo, ext, arquivos } = await abrirZip(arquivo));
    }
    const cores = {
      arquivos,
      decodificarImagem: (b, tipo) => decodificarImagemNavegador(b, tipo, ladoTextura),
      obterDraco,
      obterMeshopt: obterMeshoptDecodificador,
      orcamentoTextura: limiteTextura,
    };
    if (ext === '3mf') {
      malha = await ler3mf(arquivo, await obterJSZip(), (f) => avisar(id, 'Lendo o 3MF…', f));
    } else {
      let buffer = await arquivo.arrayBuffer();
      if (ext === 'stl') malha = lerStl(buffer, (f) => avisar(id, 'Lendo o STL…', f));
      else if (ext === 'obj') malha = await lerObjColorido(buffer, { ...cores, aoProgresso: (f) => avisar(id, f < 0.5 ? 'Lendo o OBJ…' : 'Lendo a cor da textura…', f) });
      else if (ext === 'glb' || ext === 'gltf') malha = await lerGltf(buffer, { ...cores, aoProgresso: (f) => avisar(id, f < 0.6 ? 'Lendo o modelo…' : 'Lendo a cor da textura…', f) });
      else if (ext === 'ply') malha = await lerPly(buffer, { ...cores, aoProgresso: (f) => avisar(id, f < 0.6 ? 'Lendo o PLY…' : 'Lendo a cor da textura…', f) });
      else throw new Error(`Formato .${ext || '?'} não suportado. Use STL, OBJ, 3MF, GLB, glTF, PLY, um .zip com eles ou um projeto .lyke.`);
      buffer = null;
    }
  }
  return malha;
}

/**
 * Arquivos de outras peças que as receitas usam (adicionar modelo): lê cada um que for
 * preciso. anexos: { chave: Blob/File }; devolve { chave: malha }.
 */
async function lerAnexos(id, receitas, anexos, opcoes) {
  const lidos = {};
  for (const r of receitas || []) {
    if (r.tipo !== 'adicionar' || !r.params || lidos[r.params.chave]) continue;
    const blob = anexos && anexos[r.params.chave];
    if (!blob) continue; // a operação avisa que o arquivo sumiu
    avisar(id, `Lendo ${r.params.nome || 'o modelo adicionado'}…`, 0);
    const nome = blob.name || r.params.nome || 'modelo';
    const ext = (/\.([a-z0-9]+)$/i.exec(nome) || [])[1]?.toLowerCase();
    const m = await lerModelo(id, blob, ext, opcoes);
    garantirEstrutura(m);
    if (m.pinturaCor) atualizarResumo(m);
    lidos[r.params.chave] = m;
  }
  return lidos;
}

/**
 * Abre um arquivo (STL, OBJ, 3MF ou projeto .lyke) e, se vierem receitas, aplica
 * em ordem (é assim que o histórico volta no tempo e que um projeto reabre).
 *   ponto: chave de um ponto de restauração (modelo já pronto, no IndexedDB)
 *   guardarVolta: as receitas devolvem a volta (para o desfazer rápido continuar valendo)
 */
async function abrir(id, { arquivo, limiteTela, simplificarPara, receitas = null, ponto = null, guardarVolta = false, limiteTextura = 2_000_000, ladoTextura = 4096, anexos = null }) {
  let nome = arquivo ? arquivo.name || 'modelo' : 'modelo';
  let ext = (/\.([a-z0-9]+)$/i.exec(nome) || [])[1]?.toLowerCase();
  let projeto = null;
  let modeloDoPacote = null;
  let anexosDoPacote = null;
  if (ext === 'lyke') {
    avisar(id, 'Lendo o projeto…', 0);
    const pacote = await lerPacote(arquivo, await obterJSZip());
    projeto = pacote.projeto;
    modeloDoPacote = pacote.modelo;
    anexosDoPacote = pacote.anexos || null;
    anexos = { ...(anexos || {}), ...(anexosDoPacote || {}) };
    arquivo = pacote.modelo;
    nome = arquivo.name;
    ext = (/\.([a-z0-9]+)$/i.exec(nome) || [])[1]?.toLowerCase();
    simplificarPara = projeto.base && projeto.base.simplificarPara ? projeto.base.simplificarPara : simplificarPara;
    if (projeto.base && projeto.base.textura) ({ limite: limiteTextura, lado: ladoTextura } = projeto.base.textura);
    receitas = projeto.passos.slice(0, projeto.posicao).map((p) => ({ tipo: p.tipo, params: p.params }));
    guardarVolta = true;
  }

  let malha = null;
  let trianguloOriginal = 0;
  if (ponto) {
    avisar(id, 'Lendo o ponto de restauração…', 0);
    malha = await armazenamento.ler('pontos-restauracao', ponto, null);
    if (!malha) throw new Error('O ponto de restauração sumiu do navegador.');
    trianguloOriginal = malha.trianguloOriginal || malha.indices.length / 3;
  } else {
    avisar(id, 'Lendo o arquivo…', 0);
    malha = await lerModelo(id, arquivo, ext, { limiteTextura, ladoTextura });
    if (malha.indices.length === 0) throw new Error('O arquivo não tem nenhum triângulo.');
    garantirEstrutura(malha);
    trianguloOriginal = malha.indices.length / 3;
    if (simplificarPara && trianguloOriginal > simplificarPara) {
      avisar(id, 'Simplificando o modelo…', 0);
      malha = simplificarMalha(await obterMeshopt(), malha, simplificarPara);
      malha.simplificadoAoAbrir = true;
    }
    if (malha.pinturaCor) {
      avisar(id, 'Lendo a pintura…', 0);
      atualizarResumo(malha);
    }
  }
  let resultado = { falhas: [], voltas: [] };
  if (receitas && receitas.length) {
    await carregarBibliotecasDasOperacoes();
    const lidos = await lerAnexos(id, receitas, anexos, { limiteTextura, ladoTextura });
    resultado = aplicarReceitas(malha, receitas, {
      guardarVolta,
      anexos: lidos,
      aoProgresso: (f) => avisar(id, 'Refazendo os passos…', f),
    });
  }
  const tela = await gerarTela(id, malha, limiteTela);
  malha.nome = nome;
  malha.trianguloOriginal = trianguloOriginal;
  const caixa = caixaDaMalha(malha);
  caixasDosObjetos(malha).forEach((t, i) => { malha.objetos[i].tamanho = t; });
  postMessage({
    id, tipo: 'pronto', malha, tela, caixa,
    falhas: resultado.falhas, voltas: resultado.voltas,
    projeto, modelo: modeloDoPacote, anexos: anexosDoPacote,
  }, [...new Set([...transferiveis(malha, tela), ...transferiveisDasVoltas(resultado.voltas)])]);
}

async function gerarTela(id, malha, limiteTela) {
  const precisaSimplificar = malha.indices.length / 3 > limiteTela;
  // sem pintura, sem cor e abaixo do limite: a tela usa a própria malha
  if (!precisaSimplificar && !malha.pinturaCor && !malha.corSuave) return null;
  avisar(id, malha.pinturaCor ? 'Preparando a pintura na tela…' : malha.corSuave ? 'Preparando a cor na tela…' : 'Preparando a malha leve da tela…', 0);
  const tela = precisaSimplificar || malha.pinturaCor ? prepararTela(precisaSimplificar ? await obterMeshopt() : null, malha, limiteTela) : null;
  return malha.corSuave ? comCoresSuaves(malha, tela) : tela;
}

/** Recebe a malha emprestada (transferida), gera a tela e devolve as duas. */
async function refazerTela(id, { malha, limiteTela }) {
  const tela = await gerarTela(id, malha, limiteTela);
  postMessage({ id, tipo: 'pronto', malha, tela }, transferiveis(malha, tela));
}

/**
 * Recebe a malha emprestada (transferida), grava o 3MF aos pedaços e devolve
 * o arquivo pronto (Blob) junto com a malha.
 */
async function exportar(id, { malha, miniatura }) {
  avisar(id, 'Gravando o 3MF…', 0);
  let r;
  try {
    let modeloProjeto = null;
    if (precisaListaDeFilamentos(malha)) {
      // a configuração do projeto do Yuri (A1): para GLB/OBJ/STL pintados com filamentos novos
      const resp = await fetch(new URL('../../assets/presets/projeto-a1.json', import.meta.url));
      if (resp.ok) modeloProjeto = await resp.json();
    }
    r = await gravar3mf(malha, { miniatura, modeloProjeto, aoProgresso: (fase, f) => avisar(id, fase, f) });
  } catch (erro) {
    // devolve a malha mesmo com erro, para o app não perder o modelo
    postMessage({ id, tipo: 'pronto', malha, erro: erro && erro.message ? erro.message : String(erro) }, transferiveis(malha));
    return;
  }
  avisar(id, 'Terminando o arquivo…', 1);
  const arquivo = new Blob(r.pedacos, { type: 'model/3mf' });
  r.pedacos.length = 0;
  postMessage({ id, tipo: 'pronto', malha, arquivo, info: r.info }, transferiveis(malha));
}

/**
 * Recebe a malha emprestada (transferida), aplica UMA operação pesada (ex.: o
 * recorte), refaz a tela e devolve tudo. Se a operação falhar, a malha volta
 * como estava (as operações só mexem nela no fim), com o erro.
 */
async function operar(id, { malha, receita, limiteTela, anexos = null }) {
  avisar(id, 'Preparando…', 0);
  await carregarBibliotecasDasOperacoes();
  let r;
  try {
    const lidos = await lerAnexos(id, [receita], anexos, {});
    avisar(id, receita.texto || 'Processando…', 0.1);
    r = operacao(receita.tipo).aplicar(malha, receita.params, { guardarVolta: true, anexos: lidos });
  } catch (erro) {
    postMessage({ id, tipo: 'pronto', malha, erro: erro && erro.message ? erro.message : String(erro) }, transferiveis(malha));
    return;
  }
  if (malha.pinturaCor) atualizarResumo(malha);
  const tela = await gerarTela(id, malha, limiteTela);
  const caixa = caixaDaMalha(malha);
  caixasDosObjetos(malha).forEach((t, i) => { malha.objetos[i].tamanho = t; });
  postMessage({ id, tipo: 'pronto', malha, tela, caixa, info: r.info || null }, transferiveis(malha, tela));
}

self.onmessage = async (e) => {
  const { id, tipo, dados } = e.data;
  try {
    if (tipo === 'abrir') await abrir(id, dados);
    else if (tipo === 'tela') await refazerTela(id, dados);
    else if (tipo === 'exportar') await exportar(id, dados);
    else if (tipo === 'operar') await operar(id, dados);
    else throw new Error(`Tarefa desconhecida: ${tipo}`);
  } catch (erro) {
    postMessage({ id, tipo: 'erro', mensagem: erro && erro.message ? erro.message : String(erro) });
  }
};
