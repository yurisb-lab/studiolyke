// Configurações gerais do Fatiador L.Y.K.E 3D.
// Nenhum segredo fica aqui (nem em lugar nenhum do código).

export const VERSAO = 'v0.1.96'; // a Oficina

// Cada app tem a própria versão (a Oficina segue a numeração de antes, em VERSAO).
export const VERSAO_BALCAO = 'v0.0.40';
export const VERSAO_MAPAS = 'v0.0.8';
export const VERSAO_ECONOMIZAR = 'v0.0.2';
export const VERSAO_PERSONALIZACAO = 'v0.0.12';

// Bibliotecas pelo CDN, sempre com versão fixa.
// O importmap do index.html usa os mesmos endereços; os Web Workers não enxergam
// o importmap, por isso importam direto daqui.
export const CDN = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js',
  threeAddons: 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/',
  meshoptSimplificador: 'https://cdn.jsdelivr.net/npm/meshoptimizer@1.3.0/meshopt_simplifier.js',
  jszip: 'https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js',
  earcut: 'https://cdn.jsdelivr.net/npm/earcut@3.0.2/src/earcut.js',
  // GLB comprimido: decodificador Draco (Apache 2.0, o que vem com o three.js) e o do meshopt (MIT)
  dracoWrapper: 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
  dracoWasm: 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/draco_decoder.wasm',
  meshoptDecodificador: 'https://cdn.jsdelivr.net/npm/meshoptimizer@1.3.0/meshopt_decoder.mjs',
  // conserto forte (1.11c): união das partes (Apache 2.0), carregada só quando é usada
  manifold: 'https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.js',
  manifoldWasm: 'https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.wasm',
  // textos em relevo (Balcão): ler as fontes (MIT) e unir/engordar contornos (Boost)
  opentype: 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.module.js',
  clipper: 'https://cdn.jsdelivr.net/npm/clipper2-ts@3.0.0/dist/clipper2.min.mjs',
  // Mapas: o mapa para escolher o lugar (BSD-2); o CSS vai no <link> do mapas.html
  leaflet: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet-src.esm.js',
  // nuvem (Personalização): só o login com o Google; o banco é chamado direto (js/base/nuvem/)
  firebaseApp: 'https://cdn.jsdelivr.net/npm/firebase@13.5.1/app/+esm',
  firebaseAuth: 'https://cdn.jsdelivr.net/npm/firebase@13.5.1/auth/+esm',
  leafletCss: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
};

// Serviços de fora usados pelos Mapas (grátis, sem chave e sem cadastro; com crédito na tela).
// Só são chamados quando o Yuri escolhe um lugar: o relevo já gerado abre sem internet.
export const SERVICOS_MAPA = {
  // ladrilhos do mapa (política de uso do OpenStreetMap: uso leve, com crédito)
  ladrilhos: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  // busca de lugares (Nominatim: no máximo 1 busca por segundo, só quando o Yuri pede)
  busca: 'https://nominatim.openstreetmap.org/search',
  // alturas do terreno (AWS Terrain Tiles, formato "terrarium")
  relevo: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  // água, verde e ruas (Overpass do OpenStreetMap: grátis e sem chave). Uma consulta por
  // área, só quando o Yuri gera o relevo; se o primeiro servidor não responder, tenta o outro.
  overpass: Object.freeze([
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ]),
};

// Google Drive (para depois): ID de cliente OAuth com escopo drive.file.
// Fica vazio até o Drive ser ligado. Não é segredo, mas também não é senha.
export const GOOGLE_CLIENT_ID = '';

// Versão do Bambu Studio gravada nos 3MF exportados (a mesma do PC do Yuri).
// Se o arquivo aberto já veio de um Bambu Studio, a versão dele é mantida.
export const BAMBU_APLICACAO = 'BambuStudio-02.08.02.61';

// Impressora padrão (mm).
export const IMPRESSORA = {
  nome: 'Bambu Lab A1',
  mesaX: 256,
  mesaY: 256,
  alturaMax: 256,
};

// O projeto do Yuri no Firebase (plano grátis): login com o Google e Firestore. Isto diz ao
// navegador QUAL é o projeto e não é segredo: quem deixa ver ou não é a regra de acesso, que
// fica no servidor do Google (docs/firebase-regras.txt).
export const FIREBASE = {
  apiKey: 'AIzaSyBFf679HQVRwseCDze8nLj1-QWVQmX620c',
  authDomain: 'fatiador-lyke.firebaseapp.com',
  projectId: 'fatiador-lyke',
  appId: '1:114966366920:web:8fed7e7d81d4534cd773fd',
};
