// Worker de processamento: lê o arquivo (ou o projeto .lyke), aplica as receitas do
// histórico, monta a malha compacta, gera a malha leve da tela e grava o 3MF. Roda fora da tela para a página não travar. Cada tarefa usa um worker novo, que é
// encerrado no fim: assim a memória de trabalho (inclusive a do WASM) é devolvida.

import { CDN } from '../../config.js';
import { comCoresSuaves } from '../../base/cor-suave.js';
import { garantirEstrutura, numerarPecas } from '../../base/projeto.js';
import { EXTENSAO_VAZIA, mesaVazia } from '../../base/mesa-vazia.js';
import { semFurosSoltos } from '../../base/formas3d/objeto.js';
import { usaClipper, usaManifold } from '../../base/formas3d/gerar.js';
import { marcarImagem } from '../../base/lugar-da-imagem.js';
import { caixaDaMalha, caixasDosObjetos, transferiveis } from '../../base/malha.js';
import { simplificarMalha } from '../../base/simplificar.js';
import { prepararTela, atualizarResumo } from '../../base/pintura.js';
import { aplicarReceitas, numerarDepoisDe, transferiveisDasVoltas, operacaoPronta, carregarOperacoes } from '../operacoes.js';
import { registrarBiblioteca, temBiblioteca } from '../../base/bibliotecas.js';
import * as armazenamento from '../../base/armazenamento.js';
import { biblioteca } from '../../base/bibliotecas.js';

// Carregar só quando usa (etapa 1.12d): cada tarefa abre um worker novo, então o worker
// começa pequeno e baixa só o leitor do formato aberto, as operações que estão nas
// receitas e as ferramentas da tarefa (conferir, consertar, alisar, espessura…).
let diagnosticoModulo = null;
async function moduloDiagnostico() {
  if (!diagnosticoModulo) diagnosticoModulo = await import('../nucleo/diagnostico.js');
  return diagnosticoModulo;
}
/** Buffers do diagnóstico (só existe diagnóstico depois que o módulo foi carregado). */
const transferiveisDoDiagnostico = (d) => (d && diagnosticoModulo ? diagnosticoModulo.transferiveisDoDiagnostico(d) : []);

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
    const { carregarDraco } = await import('../../base/io/gltf.js');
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

/**
 * Receitas que precisam do manifold-3d e do simplificador: o conserto forte (1.11c), o
 * recorte pela cor (face por dentro, 1.11c4, e pinos, 1.11c5), encaixar peças (2.10b), destacar detalhe (2.12) e o corte com degrau, rabo
 * de andorinha (2.5b), tala (2.5c), a linha riscada (7.4), deixar oco (7.6), a base para os pés (3.6) ou o corte do boneco (funde as peças que se atravessam, 7.1b).
 */
const DE_NOMES = new Set(['forma-nomes', 'forma-tamanhos', 'forma-guardada']); // (podem refazer qualquer forma)
const precisaDoManifold = (r) => !!r && (DE_NOMES.has(r.tipo) || r.tipo === 'fundir' || r.tipo === 'recortar' || r.tipo === 'encaixar-pecas' || r.tipo === 'destacar-detalhe' || r.tipo === 'marchetaria' || r.tipo === 'texto' || r.tipo === 'trocar-cabeca' || r.tipo === 'argola' || r.tipo === 'oco' || r.tipo === 'base-pes' || r.tipo === 'low-poly' || r.tipo === 'forma-juntar' || r.tipo === 'forma-separar' || (r.tipo === 'forma-por' && (!!r.params.juntar || (r.params.itens || []).some((i) => usaManifold(i.forma, i.medidas))))
  || (r.tipo === 'forma-medidas' && usaManifold(r.params.forma, r.params.medidas))
  || (r.tipo === 'cortar' && !!r.params && ((r.params.emenda && r.params.emenda.tipo && r.params.emenda.tipo !== 'reta') || !!r.params.tala || !!r.params.boneco || !!r.params.curva)));

/** Formas que saem de um desenho (coração, flor, nuvem…) e grupos, que podem ter uma: usam o Clipper2. */
const precisaDoClipper = (r) => !!r && (DE_NOMES.has(r.tipo) || r.tipo === 'forma-separar' || (r.tipo === 'forma-por' && (r.params.itens || []).some((i) => usaClipper(i.forma, i.medidas))) || (r.tipo === 'forma-medidas' && usaClipper(r.params.forma, r.params.medidas)));

/** Receitas que precisam só do simplificador (meshoptimizer): simplificar (2.9a). */
const precisaDoMeshopt = (r) => !!r && r.tipo === 'simplificar';

/**
 * Bibliotecas que as operações usam (o recorte usa o earcut). O manifold-3d (WASM,
 * ~0,5 MB) só é carregado quando alguma das receitas é o conserto forte.
 */
async function carregarBibliotecasDasOperacoes(receitas = []) {
  await carregarOperacoes(receitas.filter(Boolean).map((r) => r.tipo));
  if (!temBiblioteca('earcut')) {
    const m = await import(CDN.earcut);
    registrarBiblioteca('earcut', m.default);
  }
  if (receitas.some(precisaDoClipper) && !temBiblioteca('clipper')) registrarBiblioteca('clipper', await import(CDN.clipper));
  if (receitas.some(precisaDoMeshopt) && !temBiblioteca('meshopt')) registrarBiblioteca('meshopt', await obterMeshopt());
  if (receitas.some(precisaDoManifold)) {
    if (!temBiblioteca('meshopt')) registrarBiblioteca('meshopt', await obterMeshopt());
    if (!temBiblioteca('manifold')) {
      try {
        const m = await import(CDN.manifold);
        const wasm = await m.default({ locateFile: () => CDN.manifoldWasm });
        wasm.setup();
        registrarBiblioteca('manifold', wasm);
      } catch (erro) {
        // sem a união (sem internet na primeira vez): o conserto forte usa os voxels e o
        // corte faz a emenda reta (avisa)
        console.warn('Não consegui carregar o manifold-3d:', erro);
      }
    }
  }
}

const avisar = (id, fase, fracao) => postMessage({ id, tipo: 'progresso', fase, fracao });

/** Lê um modelo (STL, OBJ, 3MF, GLB, glTF, PLY ou .zip com eles) e devolve a malha compacta. */
async function lerModelo(id, arquivo, ext, { limiteTextura = 2_000_000, ladoTextura = 4096, soImagem = false } = {}) {
  if (ext === EXTENSAO_VAZIA) return soImagem ? null : mesaVazia(); // aba Criar: começa sem nada
  let malha = null;
  {
    let arquivos = null;
    if (ext === 'zip') {
      avisar(id, 'Abrindo o .zip…', 0);
      ({ arquivo, ext, arquivos } = await abrirZip(arquivo));
    }
    const cores = {
      arquivos,
      decodificarImagem: async (b, tipo) => (await import('../../base/textura.js')).decodificarImagemNavegador(b, tipo, ladoTextura),
      obterDraco,
      obterMeshopt: obterMeshoptDecodificador,
      orcamentoTextura: limiteTextura,
      soImagem,
    };
    if (soImagem && !['obj', 'glb', 'gltf', 'ply'].includes(ext)) return null;
    if (ext === '3mf') {
      const { ler3mf } = await import('../../base/io/3mf.js');
      malha = await ler3mf(arquivo, await obterJSZip(), (f) => avisar(id, 'Lendo o 3MF…', f));
    } else {
      let buffer = await arquivo.arrayBuffer();
      if (ext === 'stl') malha = (await import('../../base/io/stl.js')).lerStl(buffer, (f) => avisar(id, 'Lendo o STL…', f));
      else if (ext === 'obj') malha = await (await import('../../base/io/obj.js')).lerObjColorido(buffer, { ...cores, aoProgresso: (f) => avisar(id, f < 0.5 ? 'Lendo o OBJ…' : 'Lendo a cor da textura…', f) });
      else if (ext === 'glb' || ext === 'gltf') malha = await (await import('../../base/io/gltf.js')).lerGltf(buffer, { ...cores, aoProgresso: (f) => avisar(id, f < 0.6 ? 'Lendo o modelo…' : 'Lendo a cor da textura…', f) });
      else if (ext === 'ply') malha = await (await import('../../base/io/ply.js')).lerPly(buffer, { ...cores, aoProgresso: (f) => avisar(id, f < 0.6 ? 'Lendo o PLY…' : 'Lendo a cor da textura…', f) });
      else throw new Error(`Formato .${ext || '?'} não suportado. Use STL, OBJ, 3MF, GLB, glTF, PLY, um .zip com eles ou um projeto .lyke.`);
      buffer = null;
    }
  }
  return malha;
}

/**
 * Arquivos de outras peças que as receitas usam (adicionar modelo, trocar a cabeça): lê cada um que for
 * preciso. anexos: { chave: Blob/File }; devolve { chave: malha }.
 */
async function lerAnexos(id, receitas, anexos, opcoes) {
  const lidos = {};
  for (const r of receitas || []) {
    if (!r.params || !r.params.chave || lidos[r.params.chave]) continue;
    const blob = anexos && anexos[r.params.chave];
    if (!blob) continue; // a operação avisa que o arquivo sumiu
    avisar(id, `Lendo ${r.params.nome || 'o modelo adicionado'}…`, 0);
    const nome = blob.name || r.params.arquivo || r.params.nome || 'modelo';
    const ext = (/\.([a-z0-9]+)$/i.exec(nome) || [])[1]?.toLowerCase();
    // o detalhe da textura fica na receita: o modelo entra igual hoje e ao reabrir o projeto
    const t = r.params.textura;
    const m = await lerModelo(id, blob, ext, t ? { limiteTextura: t.limite, ladoTextura: t.lado } : opcoes);
    garantirEstrutura(m);
    marcar(m, r.params.chave, t ? t.lado : opcoes.ladoTextura, nome);
    if (m.pinturaCor) atualizarResumo(m);
    lidos[r.params.chave] = m;
  }
  return lidos;
}

/** O modelo lido tem imagem? Cada parte guarda de que arquivo veio (3.3a). */
function marcar(malha, fonte, lado, arquivo) {
  if (malha.temImagem) marcarImagem(malha, fonte, lado, arquivo);
  delete malha.temImagem;
}

/**
 * As imagens originais que a receita usa (3.3a), só na hora de transformar em filamentos:
 * { fonte: { posicoes, indices, cores, tex, uv, texturas } }. arquivo = o modelo aberto; os
 * adicionados vêm dos anexos ou do navegador. O que não der para ler fica de fora (a
 * operação avisa e usa a cor da malha).
 */
async function lerImagens(id, malha, receita, arquivo, anexos) {
  if (!receita || receita.tipo !== 'cores-filamentos' || !receita.params || receita.params.imagem !== true) return null;
  const imagens = {};
  for (const o of malha.objetos) {
    for (const { imagem } of o.partes) {
      if (!imagem || imagem.fonte in imagens) continue;
      imagens[imagem.fonte] = null;
      try {
        const blob = imagem.fonte === 'modelo' ? arquivo : (anexos && anexos[imagem.fonte]) || await armazenamento.ler('arquivos', imagem.fonte, null);
        if (!blob) continue;
        avisar(id, 'Lendo a imagem original…', 0);
        const ext = (/\.([a-z0-9]+)$/i.exec(blob.name || imagem.arquivo || '') || [])[1]?.toLowerCase();
        imagens[imagem.fonte] = await lerModelo(id, blob, ext, { ladoTextura: imagem.lado, soImagem: true });
      } catch (erro) {
        console.warn('Não consegui ler a imagem original:', erro);
      }
    }
  }
  return imagens;
}

/** aplicarReceitas, parando antes de cada passo que lê a imagem original para carregar ela. */
async function refazerReceitas(id, malha, receitas, arquivo, opcoes) {
  const total = { falhas: [], voltas: [], paineis: [] };
  for (let i = 0; i < receitas.length;) {
    const imagens = await lerImagens(id, malha, receitas[i], arquivo, opcoes.blobs);
    let fim = i + 1;
    while (fim < receitas.length && receitas[fim].tipo !== 'cores-filamentos') fim++;
    const r = aplicarReceitas(malha, receitas.slice(i, fim), {
      guardarVolta: opcoes.guardarVolta, anexos: opcoes.anexos, imagens,
      aoProgresso: (f) => avisar(id, 'Refazendo os passos…', (i + f * (fim - i)) / receitas.length),
    });
    for (const x of r.falhas) total.falhas.push({ ...x, indice: x.indice + i });
    total.voltas.push(...r.voltas);
    total.paineis.push(...r.paineis);
    i = fim;
  }
  return total;
}

/**
 * Abre um arquivo (STL, OBJ, 3MF ou projeto .lyke) e, se vierem receitas, aplica
 * em ordem (é assim que o histórico volta no tempo e que um projeto reabre).
 *   ponto: chave de um ponto de restauração (modelo já pronto, no IndexedDB)
 *   guardarVolta: as receitas devolvem a volta (para o desfazer rápido continuar valendo)
 */
async function abrir(id, { arquivo, limiteTela, simplificarPara, receitas = null, ponto = null, guardarVolta = false, limiteTextura = 2_000_000, ladoTextura = 4096, anexos = null, conferir = 0 }) {
  let nome = arquivo ? arquivo.name || 'modelo' : 'modelo';
  let ext = (/\.([a-z0-9]+)$/i.exec(nome) || [])[1]?.toLowerCase();
  let projeto = null;
  let modeloDoPacote = null;
  let anexosDoPacote = null;
  if (ext === 'lyke') {
    avisar(id, 'Lendo o projeto…', 0);
    const { lerPacote } = await import('../../base/pacote.js');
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
    if (malha.indices.length === 0 && ext !== EXTENSAO_VAZIA) throw new Error('O arquivo não tem nenhum triângulo.');
    garantirEstrutura(malha);
    marcar(malha, 'modelo', ladoTextura, nome);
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
  numerarPecas(malha);
  let resultado = { falhas: [], voltas: [], paineis: [] };
  if (receitas && receitas.length) {
    await carregarBibliotecasDasOperacoes(receitas);
    const lidos = await lerAnexos(id, receitas, anexos, { limiteTextura, ladoTextura });
    resultado = await refazerReceitas(id, malha, receitas, arquivo, { guardarVolta, anexos: lidos, blobs: anexos });
  }
  const tela = await gerarTela(id, malha, limiteTela);
  malha.nome = nome;
  malha.trianguloOriginal = trianguloOriginal;
  const caixa = caixaDaMalha(malha);
  caixasDosObjetos(malha).forEach((t, i) => { malha.objetos[i].tamanho = t; });
  // conferir a malha ao abrir (1.11a): até "conferir" triângulos (o PC fraco pula os enormes)
  const diagnostico = conferir && malha.indices.length / 3 <= conferir ? await conferirMalha(id, malha) : null;
  postMessage({
    id, tipo: 'pronto', malha, tela, caixa,
    falhas: resultado.falhas, voltas: resultado.voltas, paineis: resultado.paineis,
    projeto, modelo: modeloDoPacote, anexos: anexosDoPacote, diagnostico,
  }, [...new Set([...transferiveis(malha, tela), ...transferiveisDasVoltas(resultado.voltas), ...transferiveisDoDiagnostico(diagnostico)])]);
}

/** Confere a malha (furos, faces viradas, peça oca…). Um erro aqui não impede de abrir. */
async function conferirMalha(id, malha) {
  if (!malha.indices.length) return null; // mesa vazia
  try {
    await carregarBibliotecasDasOperacoes();
    const { diagnosticar } = await moduloDiagnostico();
    avisar(id, 'Conferindo a malha…', 0);
    return diagnosticar(malha, { earcut: biblioteca('earcut'), aoProgresso: (f) => avisar(id, 'Conferindo a malha…', f) });
  } catch (erro) {
    console.warn('Não consegui conferir a malha:', erro);
    return null;
  }
}

/** Recebe a malha emprestada, confere e devolve as duas coisas. */
async function tarefaDiagnosticar(id, { malha, itens }) {
  await carregarBibliotecasDasOperacoes();
  const { diagnosticar } = await moduloDiagnostico();
  avisar(id, 'Conferindo a malha…', 0);
  let diagnostico = null, erro = null;
  try {
    diagnostico = diagnosticar(malha, { earcut: biblioteca('earcut'), itens, aoProgresso: (f) => avisar(id, 'Conferindo a malha…', f) });
  } catch (e) {
    erro = e && e.message ? e.message : String(e);
  }
  postMessage({ id, tipo: 'pronto', malha, diagnostico, erro }, [...transferiveis(malha), ...transferiveisDoDiagnostico(diagnostico)]);
}

/**
 * Prévia do conserto (o "depois"): conserta uma cópia rasa da malha (as operações
 * montam arrays novos no fim; só as posições são copiadas, porque juntar pedaços de
 * objetos diferentes pode mexer nelas), gera a tela dela e devolve só o que a tela
 * precisa. A malha de verdade volta como estava.
 */
async function previaConserto(id, { malha, itens, espessura, lado, fora, limiteTela }) {
  await carregarBibliotecasDasOperacoes();
  const { consertarMalha } = await import('../ops/consertar.js');
  avisar(id, 'Consertando (prévia)…', 0.1);
  const copia = {
    ...malha,
    posicoes: malha.posicoes.slice(),
    objetos: malha.objetos.map((o) => ({ ...o, partes: o.partes.map((p) => ({ ...p })) })),
    placas: malha.placas.map((p) => ({ ...p, objetos: p.objetos.slice() })),
    pinturaCor: malha.pinturaCor ? { ...malha.pinturaCor } : null,
    arquivo3mf: malha.arquivo3mf ? { ...malha.arquivo3mf } : null,
  };
  let r;
  try {
    r = consertarMalha(copia, itens, { marcarMudancas: true, espessura, lado, fora: fora || [] });
  } catch (erro) {
    postMessage({ id, tipo: 'pronto', malha, erro: erro && erro.message ? erro.message : String(erro) }, transferiveis(malha));
    return;
  }
  avisar(id, 'Preparando a prévia…', 0.8);
  let tela = await gerarTela(id, copia, limiteTela);
  // sem tela própria (malha pequena, sem cor): a prévia usa a malha consertada inteira
  if (!tela) tela = { posicoes: copia.posicoes, indices: copia.indices };
  else if (!tela.posicoes) tela = { ...tela, posicoes: copia.posicoes };
  const caixa = caixaDaMalha(copia);
  // o que mudou, para marcar na tela: triângulos novos (tampas) e desvirados
  const triangulos = (lista) => {
    const out = new Float32Array(lista.length * 9);
    const P = copia.posicoes, I = copia.indices;
    lista.forEach((t, i) => {
      for (let c = 0; c < 3; c++) {
        const v = I[t * 3 + c] * 3;
        out[i * 9 + c * 3] = P[v]; out[i * 9 + c * 3 + 1] = P[v + 1]; out[i * 9 + c * 3 + 2] = P[v + 2];
      }
    });
    return out;
  };
  const LIMITE = 120000;
  const novos = triangulos(r.novos.length > LIMITE ? r.novos.subarray(0, LIMITE) : r.novos);
  const virados = triangulos(r.virados.length > LIMITE ? r.virados.subarray(0, LIMITE) : r.virados);
  delete r.novos;
  delete r.virados;
  const estrutura = {
    objetos: copia.objetos,
    placas: copia.placas,
    filamentos: copia.filamentos,
    arquivo3mf: copia.arquivo3mf ? { ordemPreservada: false } : null,
    pinturaCor: copia.pinturaCor ? { resumo: copia.pinturaCor.resumo } : null,
    corSuave: !!copia.corSuave,
    triangulos: copia.indices.length / 3,
  };
  const previa = { tela, caixa, estrutura, info: r, mudou: { novos, virados } };
  const listaT = [...new Set([...transferiveis(malha), ...transferiveis(null, tela), novos.buffer, virados.buffer])];
  postMessage({ id, tipo: 'pronto', malha, previa }, listaT);
}

/**
 * Prévia de uma operação do conserto forte (fundir, alisar): faz numa cópia rasa e
 * devolve só o que a tela precisa, como a prévia do conserto. A malha volta igual.
 */
async function previaOperacao(id, { malha, receita, limiteTela, arquivo = null }) {
  await carregarBibliotecasDasOperacoes([receita]);
  const { fundirMalha } = receita.tipo === 'fundir' ? await import('../ops/fundir.js') : {};
  const { alisarMalha } = receita.tipo === 'alisar' ? await import('../ops/alisar.js') : {};
  const { simplificarModelo } = receita.tipo === 'simplificar' ? await import('../ops/simplificar.js') : {};
  const { coresParaFilamentos } = receita.tipo === 'cores-filamentos' ? await import('../ops/cores-filamentos.js') : {};
  const { tamparAsAberturas } = receita.tipo === 'tampar-aberturas' ? await import('../ops/tampar-aberturas.js') : {};
  avisar(id, receita.texto || 'Preparando a prévia…', 0.05);
  const copia = copiaParaPrevia(malha);
  let r;
  try {
    const imagens = await lerImagens(id, copia, receita, arquivo);
    const progresso = (f) => avisar(id, receita.texto || 'Preparando a prévia…', 0.05 + f * 0.75);
    if (receita.tipo === 'fundir') r = fundirMalha(copia, receita.params, { marcarMudancas: true, aoProgresso: progresso });
    else if (receita.tipo === 'alisar') r = alisarMalha(copia, receita.params, { marcarMudancas: true, aoProgresso: progresso });
    else if (receita.tipo === 'simplificar') r = simplificarModelo(copia, receita.params, { aoProgresso: progresso });
    else if (receita.tipo === 'cores-filamentos') r = coresParaFilamentos(copia, receita.params, { aoProgresso: progresso, imagens });
    else if (receita.tipo === 'tampar-aberturas') r = tamparAsAberturas(copia, receita.params, { aoProgresso: progresso });
    else throw new Error(`Sem prévia para "${receita.tipo}".`);
  } catch (erro) {
    postMessage({ id, tipo: 'pronto', malha, erro: erro && erro.message ? erro.message : String(erro) }, transferiveis(malha));
    return;
  }
  await enviarPrevia(id, malha, copia, r, limiteTela, receita);
}

/** Cópia rasa para a prévia (as operações montam arrays novos; posições e listas são copiadas). */
function copiaParaPrevia(malha) {
  return {
    ...malha,
    posicoes: malha.posicoes.slice(),
    objetos: malha.objetos.map((o) => ({ ...o, partes: o.partes.map((p) => ({ ...p })) })),
    placas: malha.placas.map((p) => ({ ...p, objetos: p.objetos.slice() })),
    filamentos: (malha.filamentos || []).map((f) => ({ ...f })),
    pinturaCor: malha.pinturaCor ? { ...malha.pinturaCor } : null,
    arquivo3mf: malha.arquivo3mf ? { ...malha.arquivo3mf } : null,
  };
}

/** Gera a tela da cópia e devolve a prévia (com o que mudou marcado). */
async function enviarPrevia(id, malha, copia, r, limiteTela, receita = null) {
  avisar(id, 'Preparando a prévia…', 0.85);
  let tela = await gerarTela(id, copia, limiteTela);
  if (!tela) tela = { posicoes: copia.posicoes, indices: copia.indices };
  else if (!tela.posicoes) tela = { ...tela, posicoes: copia.posicoes };
  const caixa = caixaDaMalha(copia);
  const triangulos = (lista) => {
    const out = new Float32Array(lista.length * 9);
    const P = copia.posicoes, I = copia.indices;
    lista.forEach((t, i) => {
      for (let c = 0; c < 3; c++) {
        const v = I[t * 3 + c] * 3;
        out[i * 9 + c * 3] = P[v]; out[i * 9 + c * 3 + 1] = P[v + 1]; out[i * 9 + c * 3 + 2] = P[v + 2];
      }
    });
    return out;
  };
  const LIMITE = 120000;
  const corta = (a) => (a && a.length > LIMITE ? a.subarray(0, LIMITE) : a || new Uint32Array(0));
  const novos = triangulos(corta(r.novos));
  const virados = triangulos(corta(r.virados));
  delete r.novos;
  delete r.virados;
  const estrutura = {
    objetos: copia.objetos,
    placas: copia.placas,
    filamentos: copia.filamentos,
    arquivo3mf: copia.arquivo3mf ? { ordemPreservada: false } : null,
    pinturaCor: copia.pinturaCor ? { resumo: copia.pinturaCor.resumo } : null,
    corSuave: !!copia.corSuave,
    triangulos: copia.indices.length / 3,
  };
  const previa = { tela, caixa, estrutura, info: r, mudou: { novos, virados }, receita };
  const listaT = [...new Set([...transferiveis(malha), ...transferiveis(null, tela), novos.buffer, virados.buffer])];
  postMessage({ id, tipo: 'pronto', malha, previa }, listaT);
}

/**
 * Prévia da linha do corte (1.11c3): a linha da cor e a alisada (ou reta), sem cortar.
 * A pintura nova fica numa cópia rasa (a função troca malha.pinturaCor por outra).
 */
async function tarefaLinhaCorte(id, { malha, mascara, completar, modo, faixa }) {
  avisar(id, 'Alisando a linha do corte…', 0.1);
  const [{ alisarLinhaDaSelecao }, { completarSemEngolir, criarContexto }] = await Promise.all([
    import('../ops/linha-corte.js'), import('../nucleo/selecao.js'),
  ]);
  let r = null, erro = null;
  try {
    const copia = { ...malha };
    const m = completar ? completarSemEngolir(copia, criarContexto(copia), mascara).mascara : mascara;
    r = alisarLinhaDaSelecao(copia, m, { modo, faixa });
  } catch (e) {
    erro = e && e.message ? e.message : String(e);
  }
  if (!r) {
    postMessage({ id, tipo: 'pronto', malha, erro }, transferiveis(malha));
    return;
  }
  const linhas = r.linhas;
  const lista = [...transferiveis(malha), ...linhas.flatMap((l) => [l.antes.buffer, l.depois.buffer])];
  postMessage({ id, tipo: 'pronto', malha, linhas, avisos: r.avisos, alisadas: r.alisadas, retas: r.retas }, lista);
}

/** Mapa de espessura: recebe a malha emprestada e devolve junto a espessura de cada ponto. */
async function tarefaEspessura(id, { malha }) {
  avisar(id, 'Medindo a espessura…', 0);
  const { mapaDeEspessura } = await import('../nucleo/espessura.js');
  let r = null, erro = null;
  try {
    r = mapaDeEspessura(malha, { aoProgresso: (f) => avisar(id, 'Medindo a espessura…', f) });
  } catch (e) {
    erro = e && e.message ? e.message : String(e);
  }
  if (!r) {
    postMessage({ id, tipo: 'pronto', malha, erro }, transferiveis(malha));
    return;
  }
  const { valores, ...resumo } = r;
  postMessage({ id, tipo: 'pronto', malha, valores, resumo }, [...transferiveis(malha), valores.buffer]);
}

/**
 * Sugestões de corte (2.3a) e "separar isto" (2.3b): a malha vem emprestada e volta
 * junto com o resultado. Para o "separar", vem também a máscara da região marcada.
 */
async function tarefaSugerir(id, { malha, tipo, objeto, mascara, prioridade, deitadas, esconder, tamanho, fatia, placa, passo, oco, base, lowpoly, formas, texto: pedido }) {
  const texto = pedido ? pedido : tipo === 'fatia' ? 'Montando a fatia de teste…' : tipo === 'separar' ? 'Procurando o melhor corte…' : tipo === 'dividir' ? 'Procurando a divisão com menos partes…' : tipo === 'automatico' ? 'Analisando cores e tamanho…' : tipo === 'faixas' ? 'Procurando as faixas de cor…' : tipo === 'detalhes' ? 'Procurando os detalhes pintados…' : tipo === 'economia' ? 'Procurando como gastar menos…' : tipo === 'purga' ? 'Contando as trocas de cor…' : tipo === 'encontros' ? 'Procurando onde as peças se encontram…' : tipo === 'boneco' ? 'Procurando as partes do boneco…' : 'Procurando os pontos estreitos…';
  avisar(id, texto, 0);
  const { sugerirCortes, planoParaSeparar } = await import('../nucleo/sugestoes.js');
  let resultado = null, erro = null;
  try {
    const aoProgresso = (f) => avisar(id, texto, f);
    if (tipo === 'fatia') {
      // fatia de teste da emenda (2.7)
      resultado = await montarFatia(id, malha, fatia);
    } else if (tipo === 'dividir') {
      // caber na A1 (2.4a): a divisão planejada na grade da peça (esconder: 2.6b)
      const { planejarDivisao } = await import('../nucleo/divisao.js');
      resultado = planejarDivisao(malha, objeto, { prioridade, deitadas, esconder, aoProgresso });
    } else if (tipo === 'automatico') {
      // dividir automático (2.6): cores e tamanho
      const { analisarAutomatico } = await import('../nucleo/automatico.js');
      resultado = analisarAutomatico(malha, { tamanho: tamanho || {}, aoProgresso });
    } else if (tipo === 'faixas') {
      // dividir por cor em faixas (2.8): as bordas retas entre cores da peça
      const { acharFaixas } = await import('../nucleo/faixas.js');
      resultado = acharFaixas(malha, objeto, { aoProgresso });
    } else if (tipo === 'purga') {
      // medidor de purga (3.4a): com a configuração do arquivo ou, sem ela, a da A1
      const { medirPurga } = await import('../../base/purga.js');
      resultado = medirPurga(malha, { cfg: await configSeFaltar(malha), aoProgresso });
    } else if (tipo === 'economia') {
      // como gastar menos (3.4b): simula as opções na placa
      const { comoGastarMenos } = await import('../nucleo/economia.js');
      resultado = comoGastarMenos(malha, placa, { cfg: await configSeFaltar(malha), aoProgresso });
    } else if (tipo === 'detalhes') {
      // destacar detalhe (2.12): olho, pupila, sobrancelha, brasão
      const { acharDetalhes } = await import('../nucleo/detalhes.js');
      resultado = acharDetalhes(malha, { aoProgresso });
    } else if (tipo === 'marchetaria') {
      // marchetaria (3.5): as faces planas pintadas
      const { acharFaces } = await import('../nucleo/marchetaria.js');
      resultado = acharFaces(malha, { aoProgresso });
    } else if (tipo === 'cabeca') {
      // cabeças trocáveis (7.3): a cabeça no lugar padrão, num 3MF, para guardar
      const { separarCabeca } = await import('../ops/trocar-cabeca.js');
      const c = separarCabeca(malha, objeto), { pedacos } = await gravarArquivo(id, c.malha, null);
      resultado = { dados: c.dados, T: c.T, arquivo: new Blob(pedacos, { type: 'model/3mf' }) };
    } else if (tipo === 'formas') {
      // juntar formas (C2): a prévia, sem mexer na malha
      await carregarBibliotecasDasOperacoes([{ tipo: 'forma-juntar' }]);
      resultado = (await import('../ops/formas-juntar.js')).verFormas(malha, formas);
    } else if (tipo === 'oco') {
      // deixar oco (7.6): o vão de dentro, só para ver
      await carregarBibliotecasDasOperacoes([{ tipo: 'oco' }]);
      const { verOco } = await import('../ops/oco.js');
      resultado = verOco(malha, oco, aoProgresso);
    } else if (tipo === 'low-poly') {
      // low poly (fase 4): a peça facetada, só para ver
      await carregarBibliotecasDasOperacoes([{ tipo: 'low-poly' }]);
      resultado = (await import('../ops/low-poly.js')).verLowPoly(malha, lowpoly, aoProgresso);
    } else if (tipo === 'base-pes') {
      // base para os pés (3.6): a base pronta, só para ver
      await carregarBibliotecasDasOperacoes([{ tipo: 'base-pes' }]);
      resultado = (await import('../ops/base-pes.js')).verBase(malha, base);
    } else if (tipo === 'preparo') {
      // preparar boneco (2.13): o que um passo faria. O resultado leva só o que a lista usa
      const { planejarPasso } = await import('../nucleo/preparo.js');
      const { diagnosticar } = await moduloDiagnostico();
      if (passo === 'malha' || passo === 'base') await carregarBibliotecasDasOperacoes(passo === 'base' ? [{ tipo: 'base-pes' }] : []);
      resultado = await planejarPasso(malha, passo, { aoProgresso, respirar: () => respirar(id), diagnostico: (m) => diagnosticar(m, { earcut: biblioteca('earcut'), aoProgresso }) });
    } else if (tipo === 'conferencia') {
      // preparar boneco (2.13c): o que saiu depois do "Fazer tudo"
      const { conferirPronto } = await import('../nucleo/preparo-conferencia.js');
      resultado = await conferirPronto(malha, { cfg: await configSeFaltar(malha), aoProgresso, respirar: () => respirar(id) });
    } else if (tipo === 'encontros') {
      // encaixar peças (2.10a): os encontros entre as peças separadas
      const { acharEncontros } = await import('../nucleo/encontros.js');
      resultado = acharEncontros(malha, { aoProgresso });
    } else if (tipo === 'boneco') {
      // dividir boneco (7.1a): cabeça, tronco, braços e pernas. Entre um passo e outro ouve o Cancelar
      const { acharBoneco } = await import('../nucleo/boneco.js');
      resultado = await acharBoneco(malha, objeto, { aoProgresso, respirar: () => respirar(id) });
    } else if (tipo === 'separar') {
      const { vizinhanca } = await import('../nucleo/selecao.js');
      resultado = planoParaSeparar(malha, mascara, vizinhanca(malha), { aoProgresso });
    } else {
      resultado = sugerirCortes(malha, objeto, { aoProgresso });
    }
  } catch (e) {
    erro = e && e.message ? e.message : String(e);
  }
  postMessage({ id, tipo: 'pronto', malha, resultado, erro }, transferiveis(malha));
}

const cancelados = new Set();
/** Deixa o worker ler o recado de Cancelar no meio de uma conta (a malha volta inteira). */
async function respirar(id) {
  await new Promise((r) => setTimeout(r, 0));
  if (cancelados.has(id)) throw new Error('cancelado');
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
/** A configuração do Bambu da A1 do Yuri (null se não abrir). */
async function configDaA1() {
  const resp = await fetch(new URL('../../../assets/presets/projeto-a1.json', import.meta.url));
  return resp.ok ? resp.json() : null;
}

/** Para a conta da purga: a configuração da A1 quando o arquivo não traz a dele. */
async function configSeFaltar(malha) {
  const { configDoArquivo } = await import('../../base/purga.js');
  return configDoArquivo(malha) ? null : configDaA1();
}

/** Quanto a torre de limpeza gasta à toa (g): só quando toda camada tem uma cor só (3.4b). */
async function torreAToa(malha) {
  try {
    const { medirPurga, torreDispensavel } = await import('../../base/purga.js');
    return torreDispensavel(medirPurga(malha, { cfg: await configSeFaltar(malha) }));
  } catch (erro) {
    console.warn('Sem a conta da torre:', erro);
    return 0;
  }
}

/** Grava o 3MF da malha (com a configuração da A1 quando precisa). Devolve o de gravar3mf. */
async function gravarArquivo(id, malha, miniatura = null) {
  let relevo = null;
  if (malha.texturas) {
    // textura em relevo (fase 5): o relevo de verdade nasce agora, numa cópia, parte por parte
    const { malhaComRelevo } = await import('../ops/textura.js');
    const r = malhaComRelevo(malha, { aoProgresso: (f) => avisar(id, 'Fazendo o relevo da textura…', f) });
    malha = r.malha;
    relevo = r.info;
  }
  const { gravar3mf, precisaConfiguracaoDaA1 } = await import('../../base/io/3mf-gravar.js');
  let modeloProjeto = null;
  if (precisaConfiguracaoDaA1(malha)) {
    // a configuração do projeto do Yuri (A1): para modelos que não vieram de um 3MF do
    // Bambu (STL, OBJ, GLB, placa de teste…) e para os pintados com filamentos novos
    modeloProjeto = await configDaA1();
  }
  return { ...(await gravar3mf(malha, { miniatura, modeloProjeto, aoProgresso: (fase, f) => avisar(id, fase, f) })), relevo };
}

/**
 * Fatia de teste da emenda (2.7): a malha vem emprestada e volta igual; a fatia sai
 * como um 3MF pronto (Blob), que a página abre como modelo novo.
 */
async function montarFatia(id, malha, fatia) {
  avisar(id, 'Montando a fatia de teste…', 0.1);
  await carregarBibliotecasDasOperacoes([{ tipo: 'cortar' }]);
  const { criarFatiaDeTeste } = await import('../ops/fatia-teste.js');
  const r = criarFatiaDeTeste(malha, fatia);
  avisar(id, 'Gravando a fatia…', 0.6);
  const g = await gravarArquivo(id, r.malha);
  const arquivo = new Blob(g.pedacos, { type: 'model/3mf' });
  return { arquivo, info: r.info, avisos: r.avisos };
}

async function exportar(id, { malha, miniatura, conferir = 0, semFuros = false }) {
  avisar(id, 'Gravando o 3MF…', 0);
  let r;
  try {
    r = await gravarArquivo(id, semFuros ? semFurosSoltos(malha) : malha, miniatura);
  } catch (erro) {
    // devolve a malha mesmo com erro, para o app não perder o modelo
    postMessage({ id, tipo: 'pronto', malha, erro: erro && erro.message ? erro.message : String(erro) }, transferiveis(malha));
    return;
  }
  avisar(id, 'Terminando o arquivo…', 1);
  const arquivo = new Blob(r.pedacos, { type: 'model/3mf' });
  r.pedacos.length = 0;
  // o Bambu vai pedir conserto? (só quando o app não tem uma conferência válida)
  const diagnostico = conferir && malha.indices.length / 3 <= conferir ? await conferirMalha(id, malha) : null;
  const torre = await torreAToa(malha);
  postMessage({ id, tipo: 'pronto', malha, arquivo, info: r.info, relevo: r.relevo, diagnostico, torre }, [...transferiveis(malha), ...transferiveisDoDiagnostico(diagnostico)]);
}

/**
 * Recebe a malha emprestada (transferida), aplica UMA operação pesada (ex.: o
 * recorte), refaz a tela e devolve tudo. Se a operação falhar, a malha volta
 * como estava (as operações só mexem nela no fim), com o erro.
 */
async function operar(id, { malha, receita, limiteTela, anexos = null, conferir = 0, arquivo = null }) {
  avisar(id, 'Preparando…', 0);
  await carregarBibliotecasDasOperacoes([receita]);
  let r;
  try {
    const lidos = await lerAnexos(id, [receita], anexos, {});
    const imagens = await lerImagens(id, malha, receita, arquivo, anexos);
    avisar(id, receita.texto || 'Processando…', 0.1);
    r = operacaoPronta(receita.tipo).aplicar(malha, receita.params, { guardarVolta: true, anexos: lidos, imagens, aoProgresso: (f) => avisar(id, receita.texto || 'Processando…', 0.1 + 0.8 * f) });
  } catch (erro) {
    postMessage({ id, tipo: 'pronto', malha, erro: erro && erro.message ? erro.message : String(erro) }, transferiveis(malha));
    return;
  }
  numerarDepoisDe(receita.tipo, malha);
  if (malha.pinturaCor) atualizarResumo(malha);
  const tela = await gerarTela(id, malha, limiteTela);
  const caixa = caixaDaMalha(malha);
  caixasDosObjetos(malha).forEach((t, i) => { malha.objetos[i].tamanho = t; });
  const diagnostico = conferir && malha.indices.length / 3 <= conferir ? await conferirMalha(id, malha) : null;
  postMessage({ id, tipo: 'pronto', malha, tela, caixa, info: r.info || null, diagnostico }, [...new Set([...transferiveis(malha, tela), ...transferiveisDoDiagnostico(diagnostico)])]);
}

self.onmessage = async (e) => {
  const { id, tipo, dados } = e.data;
  try {
    if (tipo === 'cancelar') cancelados.add(id);
    else if (tipo === 'abrir') await abrir(id, dados);
    else if (tipo === 'tela') await refazerTela(id, dados);
    else if (tipo === 'exportar') await exportar(id, dados);
    else if (tipo === 'operar') await operar(id, dados);
    else if (tipo === 'diagnosticar') await tarefaDiagnosticar(id, dados);
    else if (tipo === 'previa-conserto') await previaConserto(id, dados);
    else if (tipo === 'espessura') await tarefaEspessura(id, dados);
    else if (tipo === 'sugerir') await tarefaSugerir(id, dados);
    else if (tipo === 'linha-corte') await tarefaLinhaCorte(id, dados);
    else if (tipo === 'previa-operacao') await previaOperacao(id, dados);
    else throw new Error(`Tarefa desconhecida: ${tipo}`);
  } catch (erro) {
    postMessage({ id, tipo: 'erro', mensagem: erro && erro.message ? erro.message : String(erro) });
  }
};
