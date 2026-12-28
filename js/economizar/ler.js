// Lê o arquivo dentro do worker, com o leitor do formato (os mesmos da Oficina, da base).

import { CDN } from '../config.js';
import { garantirEstrutura } from '../base/projeto.js';

export const FORMATOS = ['3mf', 'stl', 'obj', 'glb', 'gltf', 'ply'];
export const extensao = (nome) => ((/\.([a-z0-9]+)$/i.exec(nome || '') || [])[1] || '').toLowerCase();

async function obterJSZip() {
  await import(CDN.jszip); // só existe em UMD: carregado assim, ele se registra em self.JSZip
  if (!self.JSZip) throw new Error('Não consegui carregar o leitor de ZIP. Confira a internet e tente de novo.');
  return self.JSZip;
}

async function obterDraco() {
  const baixar = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('Não consegui baixar o descompressor deste GLB. Confira a internet.'); return r; };
  const [texto, wasm] = await Promise.all([baixar(CDN.dracoWrapper).then((r) => r.text()), baixar(CDN.dracoWasm).then((r) => r.arrayBuffer())]);
  return (await import('../base/io/gltf.js')).carregarDraco(texto, wasm);
}

async function obterMeshopt() {
  const { MeshoptDecoder } = await import(CDN.meshoptDecodificador);
  await MeshoptDecoder.ready;
  return MeshoptDecoder;
}

export async function lerModelo(arquivo, aoProgresso) {
  const ext = extensao(arquivo.name);
  if (/\.gcode(\.3mf)?$/i.test(arquivo.name || '')) throw new Error('Este arquivo já está fatiado e não dá para mudar os ajustes. No Bambu Studio, use Salvar projeto e abra aqui o 3MF do projeto.');
  if (!FORMATOS.includes(ext)) throw new Error(`O Economizar não abre .${ext || '?'}. Use 3MF (o melhor, porque traz os ajustes), STL, OBJ, GLB ou PLY.`);
  let malha;
  if (ext === '3mf') malha = await (await import('../base/io/3mf.js')).ler3mf(arquivo, await obterJSZip(), aoProgresso);
  else {
    const bytes = await arquivo.arrayBuffer();
    if (ext === 'stl') malha = (await import('../base/io/stl.js')).lerStl(bytes, aoProgresso);
    else if (ext === 'obj') malha = (await import('../base/io/obj.js')).lerObj(bytes, aoProgresso);
    else if (ext === 'ply') malha = await (await import('../base/io/ply.js')).lerPly(bytes, { aoProgresso });
    else malha = await (await import('../base/io/gltf.js')).lerGltf(bytes, { obterDraco, obterMeshopt, aoProgresso });
  }
  if (!malha.indices.length) throw new Error('O arquivo não tem nenhum triângulo.');
  garantirEstrutura(malha);
  malha.nome = arquivo.name;
  return malha;
}

/** A configuração da A1 do Yuri, para o arquivo que não traz a dele. */
export async function configDaA1() {
  const r = await fetch(new URL('../../assets/presets/projeto-a1.json', import.meta.url));
  if (!r.ok) throw new Error('Não achei o perfil da A1.');
  return r.json();
}
