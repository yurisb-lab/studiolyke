// Service worker: deixa o app instalável e funcionando offline com o que já foi baixado.
// Arquivos do app: saem sempre da cópia guardada desta versão, inteira. Abre na hora com
// qualquer internet (ou um Wi-Fi que não responde) e nunca mistura arquivos de duas versões.
// Versão nova: o navegador vê que este arquivo mudou, baixa tudo para outra cópia e espera;
// a página oferece "Atualizar" (js/base/ui/atualizar.js), ou ela entra quando o app fecha.
// IMPORTANTE: mudou qualquer arquivo do app, mude a versão. Sem isso ninguém recebe a mudança.
// Bibliotecas do CDN: têm versão fixa, então a cópia guardada vale para sempre.

const VERSAO = 'v0.1.95'; // igual a js/config.js (um teste confere)
const VERSAO_BALCAO = 'v0.0.30'; // idem
const VERSAO_MAPAS = 'v0.0.8'; // idem
const TODAS = `${VERSAO}-balcao-${VERSAO_BALCAO}-mapas-${VERSAO_MAPAS}`;
const CACHE_APP = `fatiador-app-${TODAS}`;
const CACHE_CDN = 'fatiador-cdn';

const ARQUIVOS_APP = [
  './',
  'index.html',
  'oficina.html',
  'balcao.html',
  'mapas.html',
  'manifest.webmanifest',
  'css/base.css',
  'css/inicio.css',
  'css/oficina.css',
  'css/balcao.css',
  'css/mapas.css',
  'js/inicio.js',
  'js/balcao/acabamento.js',
  'js/balcao/app.js',
  'js/balcao/arvore.js',
  'js/balcao/arvore-tela.js',
  'js/balcao/campos.js',
  'js/balcao/chaveiro.js',
  'js/balcao/cores-dos-nomes-tela.js',
  'js/balcao/cores-dos-nomes.js',
  'js/balcao/cores-livres-tela.js',
  'js/balcao/cores-livres.js',
  'js/balcao/enfeites.js',
  'js/balcao/contornos.js',
  'js/balcao/fontes-dos-nomes.js',
  'js/balcao/lote.js',
  'js/balcao/padroes.js',
  'js/balcao/pingentes-tela.js',
  'js/balcao/pingos.js',
  'js/balcao/planos/alfabeto.js',
  'js/balcao/planos/comum.js',
  'js/balcao/planos/flor.js',
  'js/balcao/planos/formas-de-base.js',
  'js/balcao/planos/inicial.js',
  'js/balcao/planos/labirinto-caminho.js',
  'js/balcao/planos/labirinto-pecas.js',
  'js/balcao/planos/labirinto-solucao.js',
  'js/balcao/planos/labirinto.js',
  'js/balcao/planos/lapis.js',
  'js/balcao/planos/letra-em-pe.js',
  'js/balcao/planos/letras.js',
  'js/balcao/planos/letras-soltas.js',
  'js/balcao/planos/letreiro.js',
  'js/balcao/planos/lista.js',
  'js/balcao/planos/luminaria-cupula.js',
  'js/balcao/planos/luminaria.js',
  'js/balcao/planos/nome-na-letra.js',
  'js/balcao/planos/pecas-de-letra.js',
  'js/balcao/planos/placa-encaixe.js',
  'js/balcao/planos/casa.js',
  'js/balcao/planos/tag.js',
  'js/balcao/planos/tela.js',
  'js/balcao/planos/topo.js',
  'js/balcao/planos/varias-pecas.js',
  'js/mapas/app.js',
  'js/mapas/busca.js',
  'js/mapas/camadas.js',
  'js/mapas/cores.js',
  'js/mapas/geo.js',
  'js/mapas/mapa.js',
  'js/mapas/filamentos.js',
  'js/mapas/osm.js',
  'js/mapas/paleta.js',
  'js/mapas/padroes.js',
  'js/mapas/relevo.js',
  'js/mapas/terreno.js',
  'js/mapas/trabalhador.js',
  'js/base/filamentos-ams.js',
  'js/base/fontes.js',
  'js/base/rede.js',
  'js/base/ui/atualizar.js',
  'js/base/guardados.js',
  'js/base/ui/guardados.js',
  'js/base/ui/perguntar.js',
  'js/base/formas2d.js',
  'js/base/desenhos.js',
  'js/base/contas.js',
  'js/base/deformar.js',
  'js/base/nomes.js',
  'js/base/formas-guardadas.js',
  'js/base/letras-da-forma.js',
  'js/base/mesa-vazia.js',
  'js/base/mesa/papel.js',
  'js/base/formas3d/tabela.js',
  'js/base/formas3d/gerar.js',
  'js/base/formas3d/encaixes.js',
  'js/base/formas3d/livres.js',
  'js/base/formas3d/tabela-mais.js',
  'js/base/formas3d/teste.js',
  'js/base/formas3d/objeto.js',
  'js/base/formas3d/refazer.js',
  'js/base/formas3d/montar.js',
  'js/base/extrudar.js',
  'js/base/camadas.js',
  'js/base/malha-planos.js',
  'js/base/solidos.js',
  'js/base/tracado.js',
  'js/base/girar.js',
  'js/base/vazados.js',
  'js/base/ui/baixar.js',
  'js/base/ui/icones.js',
  'js/oficina/nucleo/arranjo.js',
  'js/oficina/nucleo/folha.js',
  'js/oficina/nucleo/face-plana.js',
  'js/oficina/nucleo/camadas-svg.js',
  'js/oficina/nucleo/paredes-finas.js',
  'js/oficina/ops/formas.js',
  'js/oficina/ops/formas-juntar.js',
  'js/oficina/ops/formas-nomes.js',
  'js/oficina/ops/deformar.js',
  'js/oficina/secoes/criar.js',
  'js/oficina/secoes/criar-encaixes.js',
  'js/oficina/secoes/criar-nomes.js',
  'js/oficina/secoes/criar-deformar.js',
  'js/oficina/secoes/folha.js',
  'js/oficina/secoes/svg.js',
  'js/oficina/secoes/vazar.js',
  'js/oficina/ui/painel-criar.js',
  'js/oficina/ui/painel-criar-feitas.js',
  'js/oficina/ui/painel-criar-encaixes.js',
  'js/oficina/ui/painel-criar-nomes.js',
  'js/oficina/ui/painel-criar-deformar.js',
  'js/oficina/ui/pecas-do-painel.js',
  'js/oficina/app.js',
  'js/oficina/estado.js',
  'js/oficina/ferramentas.js',
  'js/oficina/secoes/abas.js',
  'js/oficina/secoes/ajuda.js',
  'js/oficina/secoes/dicas.js',
  'js/oficina/secoes/busca.js',
  'js/oficina/nucleo/busca.js',
  'js/oficina/nucleo/frase.js',
  'js/oficina/nucleo/motivos.js',
  'js/base/ui/dica.js',
  'js/oficina/secoes/abrir.js',
  'js/oficina/secoes/consertar.js',
  'js/oficina/secoes/conserto-forte.js',
  'js/oficina/secoes/corte.js',
  'js/oficina/secoes/automatico.js',
  'js/oficina/secoes/faixas.js',
  'js/oficina/secoes/boneco.js',
  'js/oficina/secoes/encontros.js',
  'js/oficina/secoes/dividir.js',
  'js/oficina/secoes/montagem.js',
  'js/oficina/secoes/fatia.js',
  'js/oficina/secoes/encaixes.js',
  'js/oficina/secoes/folga.js',
  'js/oficina/ui/painel-folga.js',
  'js/base/perfis-folga.js',
  'js/oficina/ops/placa-folga.js',
  'js/oficina/secoes/exportar.js',
  'js/oficina/secoes/girar-tamanho.js',
  'js/oficina/secoes/historico.js',
  'js/oficina/secoes/organizar.js',
  'js/oficina/secoes/lembrar-pecas.js',
  'js/oficina/secoes/paineis.js',
  'js/oficina/secoes/pecas.js',
  'js/oficina/secoes/projetos.js',
  'js/oficina/secoes/recortar.js',
  'js/oficina/secoes/selecao.js',
  'js/config.js',
  'js/base/armazenamento.js',
  'js/base/tema.js',
  'js/base/tema-cedo.js',
  'js/base/caixa-entrada.js',
  'js/base/bibliotecas.js',
  'js/base/capacidade.js',
  'js/base/cor-suave.js',
  'js/oficina/nucleo/diagnostico.js',
  'js/oficina/nucleo/corte.js',
  'js/oficina/nucleo/sugestoes.js',
  'js/oficina/nucleo/divisao.js',
  'js/oficina/nucleo/automatico.js',
  'js/oficina/nucleo/faixas.js',
  'js/oficina/nucleo/esqueleto.js',
  'js/oficina/nucleo/boneco.js',
  'js/oficina/nucleo/boneco-cortes.js',
  'js/oficina/nucleo/boneco-junta.js',
  'js/oficina/nucleo/encontros.js',
  'js/oficina/nucleo/encaixe-formato.js',
  'js/oficina/nucleo/encaixe-tamanho.js',
  'js/oficina/nucleo/soltas.js',
  'js/oficina/nucleo/raios.js',
  'js/oficina/nucleo/receitas-divisao.js',
  'js/oficina/nucleo/algarismos.js',
  'js/oficina/nucleo/montagem.js',
  'js/oficina/nucleo/fatia.js',
  'js/oficina/nucleo/encaixes.js',
  'js/base/historico.js',
  'js/base/malha.js',
  'js/oficina/nucleo/detalhes.js',
  'js/oficina/nucleo/marchetaria.js',
  'js/oficina/nucleo/preparo-passos.js',
  'js/oficina/nucleo/preparo-conferencia.js',
  'js/oficina/nucleo/preparo-escolhas.js',
  'js/oficina/nucleo/preparo.js',
  'js/oficina/nucleo/encontros-escolha.js',
  'js/oficina/nucleo/detalhes-marcas.js',
  'js/oficina/nucleo/macicas.js',
  'js/oficina/nucleo/purga.js',
  'js/oficina/nucleo/proporcoes.js',
  'js/oficina/nucleo/noar.js',
  'js/oficina/ops/proporcoes.js',
  'js/oficina/secoes/proporcoes.js',
  'js/oficina/ui/painel-proporcoes.js',
  'js/oficina/nucleo/economia.js',
  'js/oficina/nucleo/marcas.js',
  'js/oficina/nucleo/membrana.js',
  'js/base/memoria.js',
  'js/base/pecas.js',
  'js/base/pacote.js',
  'js/base/pintura.js',
  'js/base/lugar-da-imagem.js',
  'js/base/placas.js',
  'js/base/projeto.js',
  'js/base/projetos.js',
  'js/base/rascunhos.js',
  'js/base/abas.js',
  'js/oficina/nucleo/reparo.js',
  'js/oficina/nucleo/folhas.js',
  'js/oficina/nucleo/fundir.js',
  'js/oficina/nucleo/alisar.js',
  'js/oficina/nucleo/partes.js',
  'js/oficina/nucleo/espessura.js',
  'js/oficina/nucleo/selecao.js',
  'js/oficina/nucleo/selecao-suave.js',
  'js/oficina/nucleo/sola.js',
  'js/base/simplificar.js',
  'js/oficina/tarefas.js',
  'js/base/textura.js',
  'js/base/io/3mf.js',
  'js/base/io/3mf-gravar.js',
  'js/base/io/gltf.js',
  'js/base/io/obj.js',
  'js/base/io/pintura-bambu.js',
  'js/base/io/ply.js',
  'js/base/io/projeto-bambu.js',
  'js/base/io/stl.js',
  'js/base/io/texto.js',
  'js/base/io/xml-simples.js',
  'js/base/io/zip-gravar.js',
  'js/base/io/zip-indice.js',
  'js/base/mesa/adicionar.js',
  'js/oficina/ops/consertar.js',
  'js/oficina/ops/cortar.js',
  'js/oficina/ops/cortar-boneco.js',
  'js/oficina/ops/numeros-emenda.js',
  'js/oficina/ops/fatia-teste.js',
  'js/oficina/ops/conectores.js',
  'js/oficina/ops/booleana.js',
  'js/oficina/ops/emenda-perfil.js',
  'js/oficina/ops/tala.js',
  'js/base/mesa/escalar.js',
  'js/base/mesa/filamento.js',
  'js/oficina/ops/fundir.js',
  'js/oficina/ops/alisar.js',
  'js/oficina/ops/simplificar.js',
  'js/oficina/ops/cores-da-imagem.js',
  'js/oficina/ops/cores-filamentos.js',
  'js/oficina/ops/tampar-aberturas.js',
  'js/oficina/ops/encaixar-pecas.js',
  'js/oficina/nucleo/aberturas.js',
  'js/oficina/ops/linha-corte.js',
  'js/oficina/ops/incrustar.js',
  'js/base/operacoes.js',
  'js/oficina/operacoes.js',
  'js/oficina/fichas.js',
  'js/oficina/padroes.js',
  'js/oficina/nucleo/cores-espessura.js',
  'js/oficina/nucleo/frases-conserto.js',
  'js/oficina/nucleo/estimativa-voxels.js',
  'js/base/mesa/organizar.js',
  'js/base/mesa/pintura-trocar.js',
  'js/oficina/ops/pintar.js',
  'js/oficina/ops/pincel-cor.js',
  'js/oficina/ops/balde-cor.js',
  'js/oficina/ops/trocar-cor.js',
  'js/oficina/nucleo/tinta.js',
  'js/oficina/secoes/sola.js',
  'js/oficina/secoes/tinta.js',
  'js/oficina/secoes/tela-pintada.js',
  'js/oficina/ui/painel-tinta.js',
  'js/oficina/ops/endireitar.js',
  'js/oficina/ops/faixas-macicas.js',
  'js/oficina/ops/destacar.js',
  'js/oficina/ops/marchetaria.js',
  'js/oficina/ui/painel-oco.js',
  'js/oficina/secoes/oco.js',
  'js/oficina/ops/oco.js',
  'js/oficina/nucleo/oco.js',
  'js/oficina/ops/dobradica.js',
  'js/oficina/secoes/analises.js',
  'js/oficina/ui/painel-cabecas.js',
  'js/oficina/secoes/cabecas.js',
  'js/oficina/nucleo/cabecas-guardadas.js',
  'js/oficina/nucleo/cabecas.js',
  'js/oficina/ops/trocar-cabeca.js',
  'js/oficina/ui/painel-riscar.js',
  'js/oficina/secoes/riscar.js',
  'js/oficina/ops/corte-curvo.js',
  'js/oficina/nucleo/risco.js',
  'js/oficina/nucleo/carimbo.js',
  'js/oficina/ops/argola.js',
  'js/oficina/nucleo/argola.js',
  'js/oficina/ui/painel-colocar.js',
  'js/oficina/secoes/letras.js',
  'js/oficina/secoes/colocar.js',
  'js/oficina/ops/texto.js',
  'js/oficina/ops/na-peca.js',
  'js/oficina/ops/acrescentar.js',
  'js/oficina/nucleo/superficie.js',
  'js/oficina/secoes/detalhes.js',
  'js/oficina/secoes/marchetaria.js',
  'js/oficina/secoes/preparar.js',
  'js/oficina/secoes/preparar-fazer.js',
  'js/oficina/ui/painel-detalhes.js',
  'js/oficina/ui/painel-marchetaria.js',
  'js/oficina/ui/painel-preparar.js',
  'js/oficina/secoes/purga.js',
  'js/oficina/ui/painel-purga.js',
  'js/oficina/ops/cores-faixas.js',
  'js/base/mesa/pecas.js',
  'js/base/mesa/placas.js',
  'js/oficina/ops/por-de-pe.js',
  'js/oficina/ops/recortar.js',
  'js/oficina/ops/recorte-dentro.js',
  'js/oficina/ops/pinos-recorte.js',
  'js/oficina/nucleo/face-dentro.js',
  'js/base/mesa/renomear.js',
  'js/base/mesa/transformar.js',
  'js/base/torno.js',
  'js/base/ui/atalhos.js',
  'js/base/ui/dialogo-projetos.js',
  'js/base/ui/gestos.js',
  'js/base/ui/painel-historico.js',
  'js/oficina/ui/painel-selecao.js',
  'js/oficina/ui/painel-corte.js',
  'js/oficina/ui/painel-automatico.js',
  'js/oficina/ui/painel-faixas.js',
  'js/oficina/ui/painel-boneco.js',
  'js/oficina/ui/painel-encontros.js',
  'js/oficina/ui/painel-encaixes.js',
  'js/oficina/ui/painel-consertar.js',
  'js/base/ui/painel-pecas.js',
  'js/base/ui/paineis.js',
  'js/base/ui/propriedades.js',
  'js/base/ui/visualizador.js',
  'js/oficina/workers/carregar.js',
  'assets/presets/projeto-a1.json',
  'assets/icones/icone.svg',
  'assets/fontes/app/Archivo.woff2',
  'assets/fontes/AlfaSlabOne-Regular.ttf',
  'assets/fontes/Anton-Regular.ttf',
  'assets/fontes/Baloo2-ExtraBold.ttf',
  'assets/fontes/Bangers-Regular.ttf',
  'assets/fontes/BebasNeue-Regular.ttf',
  'assets/fontes/BlackOpsOne-Regular.ttf',
  'assets/fontes/Boogaloo-Regular.ttf',
  'assets/fontes/BubblegumSans-Regular.ttf',
  'assets/fontes/Bungee-Regular.ttf',
  'assets/fontes/Chango-Regular.ttf',
  'assets/fontes/Chewy-Regular.ttf',
  'assets/fontes/CinzelDecorative-Black.ttf',
  'assets/fontes/Cookie-Regular.ttf',
  'assets/fontes/Creepster-Regular.ttf',
  'assets/fontes/Damion-Regular.ttf',
  'assets/fontes/DynaPuff-Bold.ttf',
  'assets/fontes/Fredoka-Bold.ttf',
  'assets/fontes/Galada-Regular.ttf',
  'assets/fontes/Graduate-Regular.ttf',
  'assets/fontes/GrandHotel-Regular.ttf',
  'assets/fontes/KaushanScript-Regular.ttf',
  'assets/fontes/LeckerliOne-Regular.ttf',
  'assets/fontes/LilitaOne-Regular.ttf',
  'assets/fontes/Lobster-Regular.ttf',
  'assets/fontes/LuckiestGuy-Regular.ttf',
  'assets/fontes/OleoScript-Bold.ttf',
  'assets/fontes/Oswald-Bold.ttf',
  'assets/fontes/Pacifico-Regular.ttf',
  'assets/fontes/PassionOne-Bold.ttf',
  'assets/fontes/PermanentMarker-Regular.ttf',
  'assets/fontes/PressStart2P-Regular.ttf',
  'assets/fontes/Righteous-Regular.ttf',
  'assets/fontes/SansitaSwashed-ExtraBold.ttf',
  'assets/fontes/Sniglet-ExtraBold.ttf',
  'assets/fontes/Modak-Regular.ttf',
  'assets/fontes/Bevan-Regular.ttf',
  'assets/fontes/TitanOne-Regular.ttf',
  'assets/fontes/Yellowtail-Regular.ttf',
  'assets/icones/icone-192.png',
  'assets/icones/icone-512.png',
  'assets/icones/icone-maskable-512.png',
];

const ARQUIVOS_CDN = [
  'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.core.js',
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/controls/OrbitControls.js',
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/loaders/SVGLoader.js',
  'https://cdn.jsdelivr.net/npm/meshoptimizer@1.3.0/meshopt_simplifier.js',
  'https://cdn.jsdelivr.net/npm/earcut@3.0.2/src/earcut.js',
  // GLB comprimido (os do Tripo e do Meshy costumam ser)
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/draco_decoder.wasm',
  'https://cdn.jsdelivr.net/npm/meshoptimizer@1.3.0/meshopt_decoder.mjs',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.js',
  'https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.wasm',
  'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.module.js',
  'https://cdn.jsdelivr.net/npm/clipper2-ts@3.0.0/dist/clipper2.min.mjs',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet-src.esm.js',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const app = await caches.open(CACHE_APP);
    // 'reload': direto do site, sem a cópia de 10 minutos que o navegador guarda
    await app.addAll(ARQUIVOS_APP.map((a) => new Request(a, { cache: 'reload' })));
    // o site pode estar no meio da troca: se os arquivos são de outra versão, tenta outra hora
    const config = await (await app.match('js/config.js')).text();
    if (![VERSAO, VERSAO_BALCAO, VERSAO_MAPAS].every((v) => config.includes(`'${v}'`))) {
      await caches.delete(CACHE_APP);
      throw new Error('Os arquivos do site ainda são de outra versão.');
    }
    const cdn = await caches.open(CACHE_CDN);
    // Se o CDN falhar agora, as bibliotecas são guardadas no primeiro uso.
    await Promise.all(ARQUIVOS_CDN.map(async (url) => {
      if (await cdn.match(url)) return;
      try {
        // No máximo 15 s por biblioteca: internet ruim não pode travar a instalação.
        const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (resp.ok) await cdn.put(url, resp);
      } catch { /* fica para depois */ }
    }));
  })());
});

// A página pergunta a versão e manda assumir. Com outra aba aberta na versão velha, não:
// ela ficaria com metade dos arquivos de cada uma.
self.addEventListener('message', (e) => {
  const porta = e.ports[0];
  if (!e.data || !porta) return;
  if (e.data.tipo === 'versao') porta.postMessage({ versao: TODAS });
  else if (e.data.tipo === 'assumir') {
    e.waitUntil((async () => {
      const abas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const pode = e.data.mesmoAssim || abas.length <= 1;
      porta.postMessage({ assumiu: pode });
      if (pode) await self.skipWaiting();
    })());
  }
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      if (nome.startsWith('fatiador-app-') && nome !== CACHE_APP) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith(doApp(req));
  } else if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(guardadoPrimeiro(req));
  }
});

async function doApp(req) {
  const cache = await caches.open(CACHE_APP);
  const guardado = await cache.match(req, { ignoreSearch: true });
  if (guardado) return guardado;
  try {
    return await fetch(req); // não é do app (ou não está na lista): vem da rede
  } catch (erro) {
    const inicio = req.mode === 'navigate' ? await cache.match('./') : null;
    if (inicio) return inicio;
    throw erro;
  }
}

async function guardadoPrimeiro(req) {
  const cache = await caches.open(CACHE_CDN);
  const guardado = await cache.match(req);
  if (guardado) return guardado;
  const resp = await fetch(req);
  if (resp.ok) cache.put(req, resp.clone());
  return resp;
}
