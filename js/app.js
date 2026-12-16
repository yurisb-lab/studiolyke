// Ponto de partida do Fatiador L.Y.K.E 3D.

import { VERSAO, IMPRESSORA } from './config.js';
import { medirCapacidade, perfilEmUso } from './base/capacidade.js';
import { estimarAbertura, usoAtual, formatarMB, formatarTriangulos, extensao, FORMATOS, MB } from './base/memoria.js';
import { bytesDaMalha, transferiveis, caixaDaMalha } from './base/malha.js';
import { noEspacoDaPlaca, planoParaPlaca, origemPlaca, caixaDoObjeto } from './base/placas.js';
import {
  avisosDasPecas, placaNoPonto, translacao, determinante, compor as compor3mf, caixaDosObjetos, rotacao, escala, espelho,
  deitarNaFace, caixaDepoisDe, volumeEArea, estimarGramas, semEscala,
} from './base/pecas.js';
import { limparNome } from './base/mesa/renomear.js';
import { MAX_COPIAS } from './base/mesa/pecas.js';
import { renderizarPecas, renderizarBarraPecas } from './base/ui/painel-pecas.js';
import { aparenciaDasPartes, faixasDasPartes, corDoFilamento, todasAsPartes, rotuloFilamento, filamentoDaParte, numFilamentos } from './base/projeto.js';
import * as armazenamento from './base/armazenamento.js';
import { Historico } from './base/historico.js';
import { operacao } from './oficina/operacoes.js';
import * as projetos from './base/projetos.js';
import { gravarPacote } from './base/pacote.js';
import { lerDaCaixa, tirarDaCaixa, idNoEndereco } from './base/caixa-entrada.js';
import { GravadorZip } from './base/io/zip-gravar.js';
import { renderizarHistorico, lerEditor } from './base/ui/painel-historico.js';
import { renderizarProjetos } from './base/ui/dialogo-projetos.js';
import * as sel from './oficina/nucleo/selecao.js';
import { renderizarSelecao, renderizarBarraSelecao, NOMES_COMBINAR, bordaTexto, profundidadeTexto } from './oficina/ui/painel-selecao.js';
import * as corte from './oficina/nucleo/corte.js';
import { nomeDoPlano, PINO_PADRAO, FOLGA } from './oficina/ops/cortar.js';
import { tamanhoSuspeito } from './base/mesa/escalar.js';
import { varinhaSuave, TOLERANCIA_PADRAO } from './oficina/nucleo/selecao-suave.js';
import { corNoPontoDoTriangulo, hexDe } from './base/cor-suave.js';
import { corSimples } from './base/pintura.js';
import { renderizarCorte, renderizarBarraCorte } from './oficina/ui/painel-corte.js';
import { executar } from './oficina/tarefas.js';
import { Visualizador } from './base/ui/visualizador.js';
import { ligarGestos } from './base/ui/gestos.js';
import { iniciarPaineis, criarMenuContexto, avisar, modoGaveta } from './base/ui/paineis.js';
import { ligarAtalhos } from './base/ui/atalhos.js';
import { renderizarModelo, renderizarAparelho, renderizarMemoria } from './base/ui/propriedades.js';
import { renderizarConsertar, renderizarAvisoMalha, CORES_MARCAS, MARCAS_DO_ITEM, itensDoDiagnostico, resumoDaReceita, temProblemaImportante } from './oficina/ui/painel-consertar.js';
import { ITENS_PADRAO } from './oficina/nucleo/reparo.js';
import { ESPESSURA_FOLHA } from './oficina/nucleo/folhas.js';
import { coresDoMapa } from './oficina/nucleo/espessura.js';
import { estimarFundir, RESOLUCAO_PADRAO, RESOLUCAO_MIN, RESOLUCAO_MAX } from './oficina/nucleo/fundir.js';
import { LIMITE_PADRAO as LIMITE_ALISAR, LIMITE_MIN as LIMITE_ALISAR_MIN, LIMITE_MAX as LIMITE_ALISAR_MAX, INTENSIDADE_PADRAO, QUINA_PADRAO } from './oficina/nucleo/alisar.js';

const $ = (id) => document.getElementById(id);

const estado = {
  capacidade: null,
  preferenciaLeve: 'auto',
  perfil: null,
  ondeSalva: '',
  malha: null, // malha completa (a única cópia)
  tela: null, // malha leve da tela, ou null quando a tela usa a própria malha
  caixa: null,
  ocupado: false,
  mostrarPintura: true,
  limiteDaTela: 0, // limite de triângulos usado para montar a tela atual
  versaoTela: 0, // muda sempre que a malha da tela é refeita
  historico: null, // receitas das operações (js/base/historico.js)
  arquivoBase: null, // o arquivo original (File/Blob, fica no disco, não na memória)
  projeto: null, // registro do projeto (js/base/projetos.js)
  guardandoBase: Promise.resolve(), // gravação do original no navegador
  editando: null, // passo do histórico sendo editado
  salvoEm: null,
  sel: {
    mascara: null, // Uint8Array por triângulo (js/oficina/nucleo/selecao.js) ou null
    ctx: null, // vizinhança e partes (montado na primeira seleção)
    resumo: null,
    opcoes: {
      ferramenta: 'varinha', modo: 'cor', angulo: 30, contiguo: true, soVisivel: true, combinar: 'nova', mm: 1,
      tolerancia: TOLERANCIA_PADRAO, // varinha por cor em modelos coloridos (%)
      pintFilamento: 0, // pintar a seleção: 0 = filamento novo (com a cor média da região)
      recCompletar: true, recBuracos: true, recPosicao: 'deitada', // recortar pela cor
      recLinha: 'alisar', recFaixa: 1.5, // linha do corte (1.11c3)
      // separar por cor (incrustação)
      incProfundidade: 1, incDirecao: 'normais', incBorda: 0, incSuavizar: 0, incJuntar: [], incCompletar: true,
    },
  },
  ocultos: new Set(), // peças escondidas (só na tela; continuam no 3MF)
  linhaDoCorte: null, // prévia da linha do corte (1.11c3): [{ antes, depois }]
  conserto: {
    diag: null, // diagnóstico da malha (js/oficina/nucleo/diagnostico.js)
    valido: false, // false: a peça mudou depois da conferência
    previa: null, // o "depois" do conserto (antes de aplicar)
    vendo: 'depois', // na prévia: 'antes' ou 'depois'
    itens: { ...ITENS_PADRAO }, // o que consertar (as caixinhas)
    marcas: true, // marcas dos problemas na tela
    ver: null, // só um item marcado ("ver")
    avisoFechado: false,
    espessura: ESPESSURA_FOLHA, // mm das folhas (1.11b)
    lado: 'dentro', // para que lado a folha engrossa
    fora: [], // peças (índices dos objetos) que ficam fora da proposta de partes
    mapa: null, // mapa de espessura: { ligado, valores (por ponto da malha), resumo, cores, paraTela }
    forte: { modo: 'auto', resolucao: RESOLUCAO_PADRAO, cores: true }, // conserto forte (1.11c1)
    alisar: { intensidade: INTENSIDADE_PADRAO, limite: LIMITE_ALISAR, quina: QUINA_PADRAO, selecao: false }, // alisar (1.11c2)
    estimativa: null, // { chave, segundos } do refazer por voxels
  },
  medida: { ativo: false, pontos: [] }, // régua de medir (1.10c)
  pecas: {
    ativo: false, // modo Peças: o toque escolhe a peça inteira e arrastar move
    somar: false, // cada toque soma (ou tira) uma peça (celular)
    escolhidas: [], // índices dos objetos escolhidos
    passo: 1, // mm das setas
    copias: 1,
    copiadas: null, // Ctrl+C: { objetos, n } (n = quantos objetos havia)
    pressionou: 0, // hora do último toque numa peça (o "toque" do gesto não desfaz a escolha)
    giroEixo: 'z', graus: 45, argolas: false, deitar: false, // girar e deitar (1.10b)
    proporcao: true, juntas: true, // tamanho (1.10b)
    gramas: null, // estimativa guardada { chave, gramas, volume, area }
    cache: null, // avisos da mesa (refeitos quando o modelo muda)
  },
  corte: {
    ativo: false,
    modo: 'plano', // 'plano' ou 'pe' (pôr de pé)
    plano: null, // { origem, normal } (mm, coordenadas da placa)
    planos: null, // vários planos (comando "3 partes", "caber na A1")
    eixo: 'z', // 'x', 'y', 'z', 'face' ou 'livre'
    normalFace: null, // normal da face tocada por último
    objeto: null, // índice do objeto a cortar (null = todos que o plano cruza)
    valor: 0, // posição do plano na normal, a partir do canto da peça (mm)
    faixa: null, // [de, até] da posição (mm)
    secao: null, avisos: [], apoio: null,
    comando: '', textoComando: '', arrastou: 0,
    opcoes: {
      posicao: 'deitada', pino: false, pinoDiametro: PINO_PADRAO.diametro, pinoComprimento: PINO_PADRAO.comprimento,
      pinoQuantos: 'auto', folga: FOLGA, anguloAlvo: 10, corteManual: null,
    },
  },
};

let visualizador;
let paineis;
let menu;

async function iniciar() {
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO; });

  estado.capacidade = medirCapacidade();
  estado.preferenciaLeve = await armazenamento.ler('preferencias', 'modoLeve', 'auto');
  estado.ondeSalva = await armazenamento.onde();
  estado.mostrarPintura = await armazenamento.ler('preferencias', 'mostrarPintura', true);
  Object.assign(estado.sel.opcoes, await armazenamento.ler('preferencias', 'opcoesSelecao', {}), { combinar: 'nova' });
  Object.assign(estado.corte.opcoes, await armazenamento.ler('preferencias', 'opcoesCorte', {}), { corteManual: null });
  estado.perfil = perfilEmUso(estado.capacidade, estado.preferenciaLeve);
  document.documentElement.dataset.modoLeve = estado.perfil.modoLeve ? 'ligado' : 'desligado';
  // Voltas rápidas do desfazer: limite de memória menor no modo leve.
  estado.historico = new Historico(estado.perfil.modoLeve
    ? { orcamentoVolta: 16 * MB, orcamentoSelecao: 16 * MB, maxSelecoes: 40 }
    : { orcamentoVolta: 96 * MB, orcamentoSelecao: 64 * MB, maxSelecoes: 100 });

  visualizador = new Visualizador($('area-3d'), estado.perfil, {
    aoPerderContexto: () => avisar('A placa de vídeo pediu uma pausa. Se a peça sumir, recarregue a página.', 'aviso', 0),
  });

  paineis = iniciarPaineis();
  menu = criarMenuContexto(() => [
    ...(caixaDaSelecao() ? [{ texto: 'Enquadrar a seleção', acao: () => enquadrarAgora() }] : []),
    { texto: 'Enquadrar a peça', acao: () => enquadrarAgora({ peca: true }) },
    { texto: 'Vista de cima', acao: () => mudarVista('cima') },
    { texto: 'Vista de frente', acao: () => mudarVista('frente') },
    { texto: 'Vista de lado', acao: () => mudarVista('lado') },
    { texto: 'Vista 3D', acao: () => mudarVista('iso') },
    '-',
    ...(estado.historico.podeDesfazer ? [{ texto: 'Desfazer', acao: desfazer }] : []),
    ...(estado.historico.podeRefazer ? [{ texto: 'Refazer', acao: refazer }] : []),
    { texto: estado.perfil.modoLeve ? 'Desligar o modo leve' : 'Ligar o modo leve', acao: () => mudarModoLeve(estado.perfil.modoLeve ? 'desligado' : 'ligado') },
    ...(temCorNaTela() ? [{ texto: estado.mostrarPintura ? (temPintura() ? 'Esconder a pintura' : 'Esconder a cor') : (temPintura() ? 'Mostrar a pintura' : 'Mostrar a cor'), acao: () => mudarMostrarPintura(!estado.mostrarPintura) }] : []),
    ...(estado.sel.mascara ? [{ texto: 'Pintar a seleção', acao: pintarSelecao }, { texto: 'Recortar a seleção', acao: recortarSelecao }, { texto: 'Separar por cor (incrustação)', acao: () => incrustarSelecao() }] : []),
    ...(temPintura() ? [{ texto: 'Separar todas as cores', acao: () => incrustarSelecao(true) }] : []),
    ...(estado.malha ? (estado.pecas.ativo ? [
      ...(estado.pecas.escolhidas.length ? [
        { texto: 'Centralizar na placa', acao: centralizarEscolha },
        { texto: 'Baixar até a mesa', acao: baixarEscolha },
        { texto: 'Girar 90° (na mesa)', acao: () => girarEscolha('z', 90) },
        { texto: 'Caber na mesa', acao: caberNaMesa },
        { texto: 'Duplicar', acao: () => duplicarEscolha() },
        { texto: 'Copiar', acao: copiarEscolha },
      ] : []),
      ...(podeColar() ? [{ texto: 'Colar', acao: colarPecas }] : []),
      ...(estado.pecas.escolhidas.length && estado.pecas.escolhidas.length < estado.malha.objetos.length ? [{ texto: 'Excluir', acao: excluirEscolha }] : []),
      { texto: estado.pecas.deitar ? 'Parar de deitar pela face' : 'Deitar pela face', acao: () => ligarDeitar() },
      ...(estado.pecas.escolhidas.length > 1 ? [{ texto: 'Juntar num objeto', acao: juntarEscolha }] : []),
      ...(estado.pecas.escolhidas.length ? [{ texto: 'Separar', acao: separarEscolha }, { texto: 'Esconder', acao: esconderEscolha }] : []),
      ...(estado.ocultos.size ? [{ texto: 'Mostrar todas as peças', acao: mostrarTodas }] : []),
      { texto: 'Arrumar a placa', acao: () => arrumarPlacas(placaDaVista()) },
      { texto: 'Escolher todas as peças', acao: escolherTodas },
      { texto: 'Sair do modo Peças', acao: () => ligarModoPecas(false) },
    ] : [{ texto: 'Mover peças', acao: () => ligarModoPecas(true) }]) : []),
    ...(estado.malha ? [estado.corte.ativo
      ? { texto: 'Sair do corte', acao: sairDoCorte }
      : { texto: 'Cortar com plano', acao: () => ligarModoCorte('plano') }] : []),
    ...(estado.corte.ativo && (estado.corte.plano || estado.corte.planos) ? [{ texto: 'Cortar agora', acao: cortarAgora }] : []),
    { texto: 'Abrir modelo…', acao: escolherArquivo },
    ...(estado.malha ? [{ texto: 'Adicionar modelo…', acao: escolherAdicionar }] : []),
    ...(estado.malha ? [{ texto: estado.medida.ativo ? 'Parar de medir' : 'Medir distância', acao: () => ligarMedida(!estado.medida.ativo) }] : []),
    ...(estado.conserto.previa ? [{ texto: 'Aplicar o conserto', acao: aplicarConserto }, { texto: 'Cancelar o conserto', acao: cancelarConserto }]
      : estado.malha ? [{ texto: estado.conserto.diag && estado.conserto.valido && temProblemaImportante(estado.conserto.diag) ? 'Consertar a malha' : 'Conferir a malha', acao: () => (estado.conserto.diag && estado.conserto.valido && temProblemaImportante(estado.conserto.diag) ? previaConserto() : conferirMalhaAgora()) }] : []),
    ...(estado.malha ? [{ texto: 'Exportar 3MF', acao: exportar3mf }, { texto: 'Salvar projeto', acao: salvarProjetoAgora }] : []),
  ]);

  ligarGestos(visualizador.renderer.domElement, {
    aoToque: (t) => {
      if (modoGaveta()) paineis.fechar();
      // prévia do conserto: a peça na tela ainda não é a de verdade
      if (estado.conserto.previa) {
        avisar('Aplique ou cancele o conserto antes de mexer na peça.', 'aviso', 3000);
        return;
      }
      // no corte, o toque põe o plano (menos logo depois de arrastar a alça)
      if (estado.corte.ativo) {
        if (performance.now() - estado.corte.arrastou > 400) tocarNoCorte(t);
        return;
      }
      // régua de medir: cada toque põe um ponto
      if (estado.medida.ativo) {
        medirNoPonto(t);
        return;
      }
      // modo Peças: o toque escolhe a peça (no "pointerdown"); fora da peça, solta a escolha
      if (estado.pecas.ativo) {
        tocarNasPecas(t);
        return;
      }
      // toque rápido = varinha mágica
      usarVarinha(t);
    },
    // toque duplo = centraliza a vista ali (no corte, cada toque põe o plano)
    esperarDuplo: () => !estado.corte.ativo && !!estado.malha,
    aoToqueDuplo: (t) => {
      if (modoGaveta()) paineis.fechar();
      const p = visualizador.pontoNaTela(t.x, t.y);
      if (p) visualizador.centralizarEm(p);
      else enquadrarAgora();
    },
    aoSegurar: ({ x, y }) => menu.abrir(x, y),
  });

  ligarAtalhos({
    abrir: escolherArquivo,
    exportar: exportar3mf,
    enquadrar: () => enquadrarAgora(),
    vista: (v) => mudarVista(v),
    pintura: () => { if (temCorNaTela()) mudarMostrarPintura(!estado.mostrarPintura); },
    desfazer,
    refazer,
    salvar: salvarProjetoAgora,
    selecao: {
      limpar: () => ajustarSelecao('limpar'),
      tudo: () => ajustarSelecao('tudo'),
      inverter: () => ajustarSelecao('inverter'),
      ferramenta: (f) => mudarOpcaoSelecao({ ferramenta: f }),
      recortar: () => recortarSelecao(),
      incrustar: () => incrustarSelecao(),
      pintar: () => pintarSelecao(),
    },
    pecas: {
      ativo: () => estado.pecas.ativo && !!estado.malha,
      alternar: () => ligarModoPecas(!estado.pecas.ativo),
      todas: escolherTodas,
      soltar: () => {
        if (estado.pecas.deitar) ligarDeitar(false);
        else if (estado.pecas.escolhidas.length) escolherPecas([]);
        else ligarModoPecas(false);
      },
      excluir: excluirEscolha,
      copiar: copiarEscolha,
      colar: colarPecas,
      mover: (dx, dy, fino) => moverEscolha([dx * (fino ? 0.1 : estado.pecas.passo), dy * (fino ? 0.1 : estado.pecas.passo), 0]),
      argolas: () => ligarArgolas(),
      deitar: () => ligarDeitar(),
    },
    medida: {
      ativo: () => estado.medida.ativo,
      sair: () => ligarMedida(false),
    },
    corte: {
      ativo: () => estado.corte.ativo && !!estado.malha,
      alternar: () => (estado.corte.ativo ? sairDoCorte() : ligarModoCorte('plano')),
      eixo: (e) => mudarEixoCorte(e),
      girar: () => girarCorte(),
      mover: (mm) => moverPlano(mm),
      confirmar: () => (estado.corte.modo === 'pe' ? aplicarPe() : cortarAgora()),
      sair: () => sairDoCorte(),
    },
  });

  ligarBotoes();
  ligarArrastarESoltar();
  atualizarPaineis();
  atualizarMedidor();
  setInterval(atualizarMedidor, 2000);

  if (estado.capacidade.avisarOutroAparelho) {
    const visto = await armazenamento.ler('preferencias', 'avisoAparelhoVisto', false);
    if (!visto) mostrarAvisoAparelho();
  }

  registrarServiceWorker();

  // Para os testes automáticos e para diagnóstico no console.
  window.__fatiador = {
    estado, visualizador, abrirArquivo, mudarModoLeve, exportar3mf, mudarMostrarPintura, trocarPintura,
    mudarFilamento, desfazer, refazer, irPara, salvarAgora, usarVarinha, usarLaco, ajustarSelecao,
    mudarOpcaoSelecao, salvarSelecao, usarSelecaoSalva, recortarSelecao, incrustarSelecao, versao: VERSAO,
    enquadrarAgora, caixaDaSelecao, aplicarPlacas,
    conserto: {
      conferir: conferirMalhaAgora, previa: previaConserto, aplicar: aplicarConserto, cancelar: cancelarConserto,
      lado: mostrarLadoDoConserto, ver: verItemDoConserto, itens: itensDoDiagnostico,
      mapa: alternarMapaDeEspessura, mapaLigado,
      forte: previaForte, alisar: previaAlisar, previaOperacao,
    },
    pecas: {
      ligar: ligarModoPecas, escolher: escolherPecas, todas: escolherTodas, mover: moverEscolha, posicao: definirPosicao,
      centralizar: centralizarEscolha, baixar: baixarEscolha, duplicar: duplicarEscolha, excluir: excluirEscolha,
      copiar: copiarEscolha, colar: colarPecas, renomear: renomearEscolha, transformar: transformarEscolha,
      girar: girarEscolha, escalar: escalarEscolha, medida: definirMedida, espelhar: espelharEscolha, caber: caberNaMesa,
      tamanhoDoArquivo, deitarNoPonto, deitar: ligarDeitar, argolas: ligarArgolas, gramas: gramasDaEscolha,
      juntar: juntarEscolha, separar: separarEscolha, esconder: esconderEscolha, mostrarTodas, ocultar: alternarOculto,
      adicionar: adicionarModelo, arrumar: arrumarPlacas, medir: ligarMedida, medirNoPonto,
      objetoNoPonto, posicaoDaEscolha, avisos: avisosDaMesa,
    },
    corte: {
      ligar: ligarModoCorte, sair: sairDoCorte, tocar: tocarNoCorte, mover: moverPlano, eixo: mudarEixoCorte,
      girar: girarCorte, cortar: cortarAgora, comando: aplicarComandoCorte, opcoes: mudarOpcaoCorte,
      aplicarPe, analisarPe, definirPlano: (plano, objeto = null) => {
        Object.assign(estado.corte, { plano, planos: null, objeto, eixo: corte.eixoDaNormal(plano.normal) || 'livre' });
        ligarModoCorte('plano');
      },
    },
  };
  document.documentElement.dataset.pronto = 'sim';

  // Pontos de restauração só valem enquanto o app está aberto.
  projetos.apagarTodosOsPontos().catch(() => {});
  await abrirDoEndereco();
}

function ligarBotoes() {
  // Voltar aos apps: grava o trabalho antes de sair (o salvamento automático espera 0,7 s).
  $('botao-apps').addEventListener('click', async (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return; // abrir em outra aba
    ev.preventDefault();
    const destino = ev.currentTarget.href;
    if (estado.ocupado) {
      avisar('Espere terminar antes de voltar aos apps.', 'aviso');
      return;
    }
    if (estado.projeto && estado.malha) await salvarAgora();
    location.href = destino;
  });
  window.addEventListener('pagehide', () => { if (timerSalvar) salvarAgora(); });

  const entrada = $('entrada-arquivo');
  // No celular o filtro por extensão às vezes esconde o .3mf; lá deixamos sem filtro.
  if (!window.matchMedia('(pointer: coarse)').matches) entrada.accept = '.stl,.obj,.3mf,.glb,.gltf,.ply,.zip,.mtl,.png,.jpg,.jpeg,.webp,.bin,.lyke';
  entrada.multiple = true;
  entrada.addEventListener('change', async () => {
    const lista = [...(entrada.files || [])];
    entrada.value = '';
    const arquivo = await juntarArquivos(lista);
    if (arquivo) abrirArquivo(arquivo);
  });
  document.querySelectorAll('[data-acao]').forEach((b) => {
    b.addEventListener('click', () => {
      const acao = b.dataset.acao;
      if (acao === 'abrir') escolherArquivo();
      else if (acao === 'exportar') exportar3mf();
      else if (acao === 'desfazer') desfazer();
      else if (acao === 'refazer') refazer();
      else if (acao === 'salvar-projeto') salvarProjetoAgora();
      else if (acao === 'projetos') abrirListaProjetos();
      else if (acao === 'baixar-projeto') baixarProjetoAtual();
      else if (acao === 'enquadrar') enquadrarAgora();
      else if (acao === 'achar-peca') enquadrarAgora({ peca: true });
      else if (acao === 'adicionar') escolherAdicionar();
      else if (acao === 'medir') ligarMedida(!estado.medida.ativo);
      else if (acao.startsWith('vista-')) mudarVista(acao.slice(6));
      if (modoGaveta() && b.closest('.painel')) paineis.fechar();
    });
  });
  $('painel-propriedades').addEventListener('click', (e) => {
    // só os botões: a própria página (<html data-modo-leve>) também tem esse atributo
    const b = e.target.closest('button[data-modo-leve]');
    if (b) mudarModoLeve(b.dataset.modoLeve);
  });
  $('painel-propriedades').addEventListener('change', (e) => {
    if (e.target.id === 'mostrar-pintura') {
      mudarMostrarPintura(e.target.checked);
      return;
    }
    const sel = e.target.closest('.seletor-filamento[data-objeto]');
    if (sel) mudarFilamento(Number(sel.dataset.objeto), Number(sel.dataset.parte), Number(sel.value));
    const placa = e.target.closest('.seletor-placa[data-objeto]');
    if (placa) {
      const io = Number(placa.dataset.objeto), ip = Number(placa.value);
      aplicarPlacas({ acao: 'mover', objeto: io, placa: ip, nome: estado.malha.objetos[io].nome, nova: ip === estado.malha.placas.length });
    }
  });
  $('painel-propriedades').addEventListener('click', (e) => {
    if (e.target.closest('#pintura-trocar')) {
      const onde = $('pintura-onde').value;
      trocarPintura({ de: Number($('pintura-de').value), para: Number($('pintura-para').value), parteIndice: onde === '' ? null : Number(onde) });
      return;
    }
    const apagar = e.target.closest('[data-apagar-pintura]');
    if (apagar) apagarPinturaDaParte(Number(apagar.dataset.apagarPintura));
    // placas
    if (e.target.closest('[data-placa-nova]')) aplicarPlacas({ acao: 'nova' });
    const remover = e.target.closest('[data-placa-remover]');
    if (remover) aplicarPlacas({ acao: 'remover', placa: Number(remover.dataset.placaRemover) });
    const subir = e.target.closest('[data-placa-subir]');
    if (subir) aplicarPlacas({ acao: 'ordem', placa: Number(subir.dataset.placaSubir), para: Number(subir.dataset.placaSubir) - 1 });
    const descer = e.target.closest('[data-placa-descer]');
    if (descer) aplicarPlacas({ acao: 'ordem', placa: Number(descer.dataset.placaDescer), para: Number(descer.dataset.placaDescer) + 1 });
    const nomePl = e.target.closest('[data-placa-nome]');
    if (nomePl) nomearPlaca(Number(nomePl.dataset.placaNome));
    const arrumar = e.target.closest('[data-placa-arrumar]');
    if (arrumar) arrumarPlacas(arrumar.dataset.placaArrumar === 'todas' ? null : Number(arrumar.dataset.placaArrumar));
    const ocultar = e.target.closest('[data-ocultar]');
    if (ocultar) alternarOculto(Number(ocultar.dataset.ocultar));
    if (e.target.closest('[data-mostrar-todas]')) mostrarTodas();
    const ver = e.target.closest('[data-placa-ver]');
    if (ver) {
      if (modoGaveta()) paineis.fechar();
      visualizador.enquadrarPlaca(Number(ver.dataset.placaVer), { animar: true });
    }
  });
  ligarHistorico();
  ligarProjetos();
  ligarSelecao();
  ligarCorte();
  ligarPecas();
  ligarConsertar();
  $('entrada-adicionar').addEventListener('change', async (e) => {
    const lista = [...(e.target.files || [])];
    e.target.value = '';
    const arquivo = await juntarArquivos(lista);
    if (arquivo) adicionarModelo(arquivo);
  });
  $('barra-medida').addEventListener('click', (e) => { if (e.target.closest('[data-medida-sair]')) ligarMedida(false); });
  $('chip-modo-leve').addEventListener('click', () => mudarModoLeve(estado.perfil.modoLeve ? 'desligado' : 'ligado'));
  $('medidor').addEventListener('click', () => {
    if (modoGaveta()) paineis.abrir('painel-propriedades');
    $('sec-memoria').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

function escolherArquivo() {
  if (estado.ocupado) return;
  $('entrada-arquivo').click();
}

function ligarArrastarESoltar() {
  const area = document.body;
  let contador = 0;
  area.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    contador++;
    document.body.classList.add('soltando');
  });
  area.addEventListener('dragover', (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
  });
  area.addEventListener('dragleave', () => {
    contador = Math.max(0, contador - 1);
    if (!contador) document.body.classList.remove('soltando');
  });
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    contador = 0;
    document.body.classList.remove('soltando');
    const lista = e.dataTransfer ? [...e.dataTransfer.files] : [];
    juntarArquivos(lista).then((arquivo) => { if (arquivo) abrirArquivo(arquivo); });
  });
}

/**
 * Vários arquivos de uma vez (OBJ + MTL + imagem, glTF + .bin + imagem): junta num .zip
 * (sem comprimir), para o projeto guardar um arquivo só e o histórico reabrir igual.
 * Um arquivo só: volta ele mesmo.
 */
async function juntarArquivos(lista) {
  if (!lista.length) return null;
  if (lista.length === 1) return lista[0];
  const modelos = ['glb', 'gltf', 'obj', 'ply', 'stl', '3mf', 'lyke', 'zip'];
  const principal = modelos.map((e) => lista.find((a) => extensao(a.name) === e)).find(Boolean);
  if (!principal) {
    avisar('Entre os arquivos escolhidos não há nenhum modelo (GLB, glTF, OBJ, PLY, STL ou 3MF).', 'erro');
    return null;
  }
  if (!['obj', 'gltf', 'ply'].includes(extensao(principal.name))) return principal;
  const zip = new GravadorZip();
  await zip.adicionar(principal.name, new Uint8Array(await principal.arrayBuffer()), { comprimir: false });
  for (const a of lista) if (a !== principal) await zip.adicionar(a.name, new Uint8Array(await a.arrayBuffer()), { comprimir: false });
  const pedacos = zip.finalizar();
  return new File([new Blob(pedacos)], principal.name.replace(/\.[a-z0-9]+$/i, '') + '.zip', { type: 'application/zip' });
}

// --- abrir modelo -------------------------------------------------------------

async function abrirArquivo(arquivo) {
  if (estado.ocupado) {
    avisar('Espere o modelo atual terminar de abrir.', 'aviso');
    return;
  }
  const ext = extensao(arquivo.name);
  if (!FORMATOS.includes(ext) && ext !== 'lyke') {
    avisar(`O arquivo "${arquivo.name}" não é um modelo que o app abre (STL, OBJ, 3MF, GLB, glTF, PLY, .zip com eles ou projeto .lyke).`, 'erro');
    return;
  }
  let simplificarPara = null;
  if (ext !== 'lyke') {
    const est = await estimarAbertura(arquivo);
    if (est.picoMB > estado.perfil.orcamentoMB) {
      const escolha = await perguntarModeloGrande(arquivo, est);
      if (escolha === 'cancelar') return;
      if (escolha === 'simplificar') simplificarPara = alvoSimplificacao();
    }
  }
  await guardarTrabalhoAnterior();
  const t0 = performance.now();
  const textura = texturaDoPerfil();
  const r = await carregar({ arquivo, simplificarPara, textura, novo: true, texto: ext === 'lyke' ? 'Abrindo o projeto…' : 'Abrindo…' });
  if (!r) return;
  const s = ((performance.now() - t0) / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  estado.historico.limpar();
  estado.ocultos.clear();
  estado.pecas.escolhidas = [];
  estado.pecas.copiadas = null;
  estado.editando = null;
  if (r.projeto) {
    // projeto .lyke: o worker já refez as receitas
    const modelo = r.modelo;
    estado.arquivoBase = modelo;
    estado.historico.carregar(r.projeto);
    estado.historico.depoisDeReabrir(estado.historico.receitasAte().passos, r);
    estado.historico.selecaoInicial = r.projeto.selecaoAtual || null;
    estado.projeto = {
      ...projetos.novoRegistro({ nome: r.projeto.nome, base: { nome: modelo.name, tamanho: modelo.size, simplificarPara: r.projeto.base && r.projeto.base.simplificarPara, textura: (r.projeto.base && r.projeto.base.textura) || null } }),
      selecoes: r.projeto.selecoes || [],
      selecaoAtual: r.projeto.selecaoAtual || null,
      criado: r.projeto.criado || Date.now(),
    };
    guardarBase(modelo); // (a vista do outro aparelho não serve aqui: a peça é enquadrada)
    aplicarSelecaoDoHistorico();
    avisarFalhas(r.falhas);
    avisar(`Projeto "${r.projeto.nome}" aberto em ${s} s (${estado.historico.passos.length} passos).`, 'ok');
    // um .lyke aberto aqui vira projeto salvo neste navegador
    estado.guardandoBase.then(() => salvarProjetoAgora({ silencioso: true }));
  } else {
    estado.arquivoBase = arquivo;
    estado.projeto = projetos.novoRegistro({
      nome: projetos.nomeDoArquivo(arquivo.name),
      base: { nome: arquivo.name, tamanho: arquivo.size, simplificarPara, textura },
      versaoApp: VERSAO,
    });
    guardarBase(arquivo);
    avisar(`${arquivo.name} aberto em ${s} s (${formatarTriangulos(r.malha.indices.length / 3)} triângulos).`);
    for (const a of r.malha.avisos) avisar(a, 'aviso', 8000);
    if (ext !== '3mf') await conferirTamanho();
  }
  document.body.classList.add('com-modelo');
  depoisDeMudar();
}

/**
 * Abre um arquivo no worker (com receitas, se vierem) e põe na tela.
 *   novo = modelo novo (limpa a tela e enquadra); senão é o histórico refazendo
 *   (a câmera fica onde está).
 * Devolve a resposta do worker, ou null se deu erro.
 */
/**
 * Quanto a textura de um modelo colorido pode dividir a superfície (triângulos) e o
 * maior lado da imagem, pelo aparelho. Fica guardado no projeto: o histórico reabre o
 * modelo sempre com os mesmos triângulos, mesmo trocando o modo leve.
 */
function texturaDoPerfil() {
  return { limite: estado.perfil.limiteTextura || 2_000_000, lado: estado.perfil.ladoTextura || 4096 };
}

async function carregar({ arquivo, simplificarPara = null, textura = null, receitas = null, ponto = null, guardarVolta = false, novo = true, texto = 'Abrindo…' }) {
  estado.ocupado = true;
  // Libera o modelo anterior ANTES de abrir o novo (no PC de 4 GB isso faz diferença).
  estado.malha = null;
  estado.tela = null;
  if (novo) {
    estado.caixa = null;
    Object.assign(estado.conserto, { diag: null, valido: false, previa: null, ver: null, avisoFechado: false });
    estado.sel.mascara = null;
    estado.sel.ctx = null;
    estado.sel.resumo = null;
    visualizador.limpar();
  }
  atualizarPaineis();
  mostrarProgresso(texto, 0);
  try {
    const r = await executar('abrir', {
      arquivo,
      limiteTela: estado.perfil.limiteTela,
      simplificarPara,
      limiteTextura: (textura || texturaDoPerfil()).limite,
      ladoTextura: (textura || texturaDoPerfil()).lado,
      receitas,
      ponto,
      guardarVolta,
      anexos: await anexosDasReceitas(receitas),
      conferir: novo ? limiteConferir() : 0,
    }, [], mostrarProgresso);
    // .lyke com modelos adicionados: os arquivos ficam guardados neste navegador, com a mesma chave
    if (r.anexos) for (const [chave, blob] of Object.entries(r.anexos)) await projetos.guardarArquivoComChave(chave, blob).catch(() => {});
    estado.malha = r.malha;
    estado.tela = r.tela;
    estado.caixa = r.caixa;
    estado.limiteDaTela = estado.perfil.limiteTela;
    estado.versaoTela++;
    mostrarModelo(telaParaMostrar(), r.caixa, aparencia());
    if (novo) visualizador.enquadrar('iso');
    else mostrarDestaque();
    corteDepoisDeMudarModelo(novo);
    if (novo) definirDiagnostico(r.diagnostico || null);
    else invalidarConserto();
    return r;
  } catch (erro) {
    console.error(erro);
    if (novo) avisar(`Não consegui abrir "${arquivo.name}": ${erro.message}`, 'erro', 0);
    else {
      avisar(`Não consegui refazer os passos: ${erro.message}. Abra o modelo ou o projeto de novo.`, 'erro', 0);
      visualizador.limpar();
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Os arquivos dos modelos adicionados (passos "Adicionar") que as receitas usam: { chave: Blob }. */
async function anexosDasReceitas(receitas) {
  const anexos = {};
  for (const r of receitas || []) {
    if (r.tipo !== 'adicionar' || !r.params || !r.params.chave || anexos[r.params.chave]) continue;
    const blob = await projetos.lerArquivo(r.params.chave).catch(() => null);
    if (blob) anexos[r.params.chave] = blob instanceof File ? blob : new File([blob], r.params.nome || 'modelo');
  }
  return Object.keys(anexos).length ? anexos : null;
}

/**
 * Modelo com tamanho estranho (GLB de IA com 1 a 2 metros, OBJ com 1 a 2 mm):
 * pergunta a maior medida certa e escala (vira o passo "Tamanho" do histórico).
 */
async function conferirTamanho() {
  const c = estado.caixa;
  if (!c) return;
  const maior = Math.max(...c.tamanho);
  const suspeito = tamanhoSuspeito(maior);
  if (!suspeito) return;
  const fmt = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: x < 10 ? 2 : 0 });
  const medidas = `${fmt(c.tamanho[0])} × ${fmt(c.tamanho[1])} × ${fmt(c.tamanho[2])} mm`;
  $('tam-texto').textContent = suspeito.motivo === 'grande'
    ? `A peça abriu com ${medidas}: grande demais para uma peça impressa (modelos GLB costumam vir em metros, sem a medida real). Qual é a maior medida que ela deve ter?`
    : `A peça abriu com ${medidas}: pequena demais (o arquivo não diz a unidade). Qual é a maior medida que ela deve ter?`;
  $('tam-medida').value = String(suspeito.sugestao);
  const dialogo = $('dialogo-tamanho');
  const medida = await new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    $('tam-usar').onclick = () => responder(Number(String($('tam-medida').value).replace(',', '.')));
    $('tam-manter').onclick = () => responder(null);
    $('tam-medida').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('tam-usar').click(); } };
    dialogo.oncancel = (e) => { e.preventDefault(); responder(null); };
    dialogo.showModal();
  });
  if (!(medida > 0)) return;
  await mudarTamanho(Math.min(2000, medida), maior);
}

/** Escala o modelo para a maior medida "depois" (mm). */
async function mudarTamanho(depois, antes) {
  const params = { antes, depois, fator: depois / antes };
  const r = await executarPesada('escalar', params, 'Mudando o tamanho…');
  if (!r) return;
  if (r.erro) { avisar(r.erro, 'erro', 0); return; }
  visualizador.enquadrar('iso', { animar: true });
  avisar(`Tamanho: maior medida ${depois.toLocaleString('pt-BR')} mm. Ctrl+Z desfaz; para mudar, edite o passo no Histórico.`, 'ok', 6000);
}

function avisarFalhas(falhas) {
  for (const f of falhas || []) avisar(`Um passo do histórico não deu certo e foi pulado: ${f.mensagem}`, 'aviso', 8000);
}

function alvoSimplificacao() {
  return estado.perfil.limiteTela * 2;
}

function perguntarModeloGrande(arquivo, est) {
  const dialogo = $('dialogo-grande');
  const alvo = alvoSimplificacao();
  $('dlg-texto').textContent = `"${arquivo.name}" tem cerca de ${formatarTriangulos(est.triangulos)} triângulos e deve usar uns ${formatarMB(est.picoMB)} para abrir. Neste aparelho o seguro é até ${formatarMB(estado.perfil.orcamentoMB)}.`;
  $('dlg-sugestao').textContent = est.triangulos > alvo
    ? `Sugestão: simplificar para ${formatarTriangulos(alvo)} triângulos ao abrir. A forma quase não muda e tudo fica mais rápido.`
    : 'Feche outros programas (como o Bambu Studio) e abas antes de abrir.';
  $('dlg-simplificar').hidden = est.triangulos <= alvo;
  $('dlg-outro-aparelho').hidden = !estado.capacidade.avisarOutroAparelho;
  return new Promise((resolver) => {
    const responder = (valor) => {
      dialogo.close();
      resolver(valor);
    };
    $('dlg-simplificar').onclick = () => responder('simplificar');
    $('dlg-completo').onclick = () => responder('completo');
    $('dlg-cancelar').onclick = () => responder('cancelar');
    dialogo.oncancel = (e) => { e.preventDefault(); responder('cancelar'); };
    dialogo.showModal();
  });
}

function mostrarProgresso(fase, fracao) {
  const el = $('progresso');
  el.hidden = false;
  $('progresso-texto').textContent = fase;
  $('progresso-barra').style.width = `${Math.round((fracao || 0) * 100)}%`;
}

function esconderProgresso() {
  $('progresso').hidden = true;
}

// --- modo leve ----------------------------------------------------------------

async function mudarModoLeve(preferencia) {
  if (estado.ocupado) return;
  estado.ocupado = true;
  try {
    estado.preferenciaLeve = preferencia;
    estado.perfil = perfilEmUso(estado.capacidade, preferencia);
    document.documentElement.dataset.modoLeve = estado.perfil.modoLeve ? 'ligado' : 'desligado';
    try {
      await armazenamento.gravar('preferencias', 'modoLeve', preferencia);
    } catch (e) {
      console.warn('Não salvou a preferência do modo leve', e);
    }
    visualizador.aplicarPerfil(estado.perfil);
    await refazerTelaSePreciso();
  } finally {
    estado.ocupado = false;
    atualizarPaineis();
    atualizarMedidor();
  }
}

/**
 * Com outro limite de triângulos, a malha leve da tela é refeita a partir da completa.
 * forcar: refaz de qualquer jeito (o desfazer da pintura sem os estados da tela guardados).
 */
async function refazerTelaSePreciso(forcar = false) {
  const m = estado.malha;
  if (!m) return;
  const tri = m.indices.length / 3;
  const limite = estado.perfil.limiteTela;
  const naTela = estado.tela ? estado.tela.indices.length / 3 : tri;
  // com pintura a tela é sempre montada no worker (por cor); refaz se o limite mudou
  const precisa = forcar || (m.pinturaCor || m.corSuave
    ? estado.limiteDaTela !== limite
    : (tri <= limite ? !!estado.tela : (naTela > limite * 1.15 || naTela < Math.min(tri, limite) * 0.6)));
  if (!precisa) return;
  if (tri <= limite && !m.pinturaCor && !m.corSuave) {
    estado.tela = null;
    estado.versaoTela++;
    mostrarModelo(m, estado.caixa, aparencia());
    mostrarDestaque();
    return;
  }
  mostrarProgresso('Refazendo a malha leve…', 0);
  try {
    // A malha vai emprestada ao worker (transferida, sem cópia) e volta junto com a tela.
    estado.malha = null;
    const r = await executar('tela', { malha: m, limiteTela: limite }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    estado.tela = r.tela;
    estado.limiteDaTela = limite;
    estado.versaoTela++;
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
    mostrarDestaque();
  } catch (erro) {
    avisar(`Não consegui refazer a malha da tela: ${erro.message}. Abra o modelo de novo.`, 'erro', 0);
    visualizador.limpar();
  } finally {
    esconderProgresso();
  }
}

// --- filamentos e exportação ----------------------------------------------------

/**
 * Cores na tela: cada faixa (da malha leve ou da completa) é uma parte, ou, com
 * pintura, uma parte numa cor da pintura (estado 0 = cor da parte).
 */
function aparencia() {
  const a = aparenciaDe(estado.malha, estado.tela, estado.ocultos);
  // mapa de espessura: as cores dos pontos no lugar das cores das partes (sem a pintura fina)
  if (a && mapaLigado()) return { faixas: a.faixas, partes: a.partes.map((p) => ({ ...p, cor: '#FFFFFF', cores: true, fantasma: false })), detalhe: null };
  return a;
}

/** A aparência de uma malha qualquer (a do app, ou a do "depois" da prévia do conserto). */
function aparenciaDe(m, tela, ocultos = new Set()) {
  if (!m) return null;
  let partes = aparenciaDasPartes(m);
  if (ocultos.size) {
    const objDaParte = todasAsPartes(m).map((x) => x.indiceObjeto);
    partes = partes.map((a, k) => (ocultos.has(objDaParte[k]) ? { ...a, oculto: true } : a));
  }
  const faixas = tela && tela.faixas ? tela.faixas : faixasDasPartes(m);
  const de = (f, k) => {
    const base = partes[f.parte ?? k] || partes[0];
    if (f.estado > 0 && estado.mostrarPintura) return { ...base, cor: corDoFilamento(m, f.estado) };
    return base;
  };
  // cor suave (modelo colorido): onde não há pintura do Bambu, mostra a cor do modelo
  const comCor = !!(m.corSuave && estado.mostrarPintura && tela && tela.cores);
  // partes num filamento já escolhido para uma cor (pintar/separar) aparecem na cor dele
  const filDaParte = comCor ? todasAsPartes(m).map(({ parte, objeto }) => filamentoDaParte(parte, objeto)) : [];
  const definido = (n) => !!(m.filamentos && m.filamentos[n - 1] && m.filamentos[n - 1].definido);
  const deMalha = (f, k) => {
    const a = de(f, k);
    return comCor && !(f.estado > 0) && !a.fantasma && !definido(filDaParte[f.parte ?? k]) ? { ...a, cores: true } : a;
  };
  const det = tela && tela.detalhe;
  return {
    faixas,
    partes: faixas.map(deMalha),
    detalhe: det ? { faixas: det.faixas, partes: det.faixas.map(de) } : null,
  };
}

/** O que vai para a tela: a malha leve, ou a completa (a tela com pintura pode usar as posições dela). */
/** Mostra o modelo na tela com as placas certas (quantas e se a peça já está no espaço da placa). */
function mostrarModelo(tela, caixa, ap) {
  const m = estado.malha;
  visualizador.definirLayout({ placas: m && m.placas ? m.placas.length : 1, espacoDaPlaca: !!m && noEspacoDaPlaca(m) });
  visualizador.mostrar(tela, caixa, ap);
  mostrarPecasNaTela();
}

/**
 * Peças que andaram (placas): desloca a malha leve da tela junto, sem refazê-la,
 * e mostra de novo. movimentos = [{ objeto, d: [dx, dy, dz] }].
 */
function moverNaTela(movimentos) {
  transformarNaTela((movimentos || []).map((x) => ({ objeto: x.objeto, matriz: translacao(x.d) })));
}

/**
 * Peças que andaram, giraram, mudaram de tamanho ou foram espelhadas: aplica a mesma
 * transformação na malha leve da tela (e nos pedaços da pintura fina), sem refazê-la,
 * e mostra de novo. transformacoes = [{ objeto, matriz }] (em ordem).
 */
function transformarNaTela(transformacoes) {
  const m = estado.malha, t = estado.tela;
  if (!m) return;
  if (transformacoes && transformacoes.length && t) {
    const partes = todasAsPartes(m);
    const porObjeto = new Map();
    for (const { objeto, matriz } of transformacoes) {
      const a = porObjeto.get(objeto);
      porObjeto.set(objeto, a ? compor3mf(a, matriz) : matriz);
    }
    const daFaixa = (f, k) => {
      const parte = partes[f.parte ?? k];
      return parte ? porObjeto.get(parte.indiceObjeto) : null;
    };
    const aplicar = (arr, i, T) => {
      const x = arr[i], y = arr[i + 1], z = arr[i + 2];
      arr[i] = x * T[0] + y * T[3] + z * T[6] + T[9];
      arr[i + 1] = x * T[1] + y * T[4] + z * T[7] + T[10];
      arr[i + 2] = x * T[2] + y * T[5] + z * T[8] + T[11];
    };
    const posPropria = t.posicoes && t.posicoes !== m.posicoes;
    const idxProprio = t.indices && t.indices !== m.indices;
    if (t.faixas && (posPropria || idxProprio)) {
      const marca = posPropria ? new Uint8Array(t.posicoes.length / 3) : null;
      t.faixas.forEach((f, k) => {
        const T = daFaixa(f, k);
        if (!T) return;
        const fim = (f.primeiroTriangulo + f.numTriangulos) * 3;
        if (posPropria) {
          for (let i = f.primeiroTriangulo * 3; i < fim; i++) {
            const v = t.indices[i];
            if (marca[v]) continue;
            marca[v] = 1;
            aplicar(t.posicoes, v * 3, T);
          }
        }
        // espelhada: os triângulos da tela também invertem a ordem
        if (idxProprio && determinante(T) < 0) {
          for (let i = f.primeiroTriangulo * 3; i < fim; i += 3) { const b = t.indices[i + 1]; t.indices[i + 1] = t.indices[i + 2]; t.indices[i + 2] = b; }
        }
      });
    }
    if (t.detalhe) {
      const pd = t.detalhe.posicoes;
      t.detalhe.faixas.forEach((f, k) => {
        const T = daFaixa(f, k);
        if (!T) return;
        const espelha = determinante(T) < 0;
        const fim = (f.primeiroTriangulo + f.numTriangulos) * 9;
        for (let i = f.primeiroTriangulo * 9; i < fim; i += 9) {
          aplicar(pd, i, T); aplicar(pd, i + 3, T); aplicar(pd, i + 6, T);
          if (espelha) for (let e = 0; e < 3; e++) { const b = pd[i + 3 + e]; pd[i + 3 + e] = pd[i + 6 + e]; pd[i + 6 + e] = b; }
        }
      });
    }
  }
  estado.caixa = caixaDaMalha(m);
  corteDepoisDeMudarModelo(false);
  mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
  mostrarDestaque();
}

/** Placas: nova, remover, mudar peça de placa (entra no histórico). */
function aplicarPlacas(params) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  try {
    aplicarOperacao('placas', params);
  } catch (erro) {
    avisar(erro.message, 'aviso', 6000);
    return false;
  }
  // mostra a placa que mudou
  if (params.acao === 'nome') return true;
  const alvo = params.acao === 'nova' ? m.placas.length - 1 : params.acao === 'remover' ? 0 : params.acao === 'ordem' ? params.para : params.placa == null ? 0 : params.placa;
  visualizador.enquadrarPlaca(Math.min(alvo, m.placas.length - 1), { animar: true });
  return true;
}

function telaParaMostrar() {
  const m = estado.malha, t = estado.tela;
  if (mapaLigado()) {
    const cores = coresDoMapaNaTela();
    if (cores) return { posicoes: t ? t.posicoes || m.posicoes : m.posicoes, indices: t ? t.indices : m.indices, detalhe: null, cores };
  }
  if (!t) return m;
  return { posicoes: t.posicoes || m.posicoes, indices: t.indices, detalhe: t.detalhe || null, cores: t.cores || null };
}

function temPintura() {
  return !!(estado.malha && estado.malha.pinturaCor && estado.malha.pinturaCor.resumo && estado.malha.pinturaCor.resumo.estados.length);
}

/** Tem alguma cor para mostrar/esconder (pintura do Bambu ou cor do modelo)? */
function temCorNaTela() {
  return temPintura() || !!(estado.malha && estado.malha.corSuave);
}

function recolorir() {
  const a = aparencia();
  if (a) visualizador.colorir(a.faixas, a.partes, a.detalhe);
}

async function mudarMostrarPintura(mostrar) {
  estado.mostrarPintura = !!mostrar;
  recolorir();
  atualizarPaineis();
  try {
    await armazenamento.gravar('preferencias', 'mostrarPintura', estado.mostrarPintura);
  } catch (e) {
    console.warn('Não salvou a preferência da pintura', e);
  }
}

/**
 * Troca uma cor da pintura por outra (para = 0 tira a pintura dessa cor), numa
 * parte ou no modelo todo. Entra no histórico (dá para desfazer e editar).
 */
function trocarPintura({ de, para, parteIndice = null }) {
  const m = estado.malha;
  if (!m || !m.pinturaCor || estado.ocupado) return 0;
  if (de !== 'todas' && de === para) {
    avisar('Escolha uma cor diferente para trocar.', 'aviso');
    return 0;
  }
  const onde = parteIndice == null ? 'no modelo todo' : `em ${nomeDaParte(parteIndice)}`;
  const resumo = m.pinturaCor.resumo;
  const partesR = parteIndice == null ? resumo.partes : [resumo.partes[parteIndice]];
  const tem = de === 'todas' ? partesR.some((p) => p && p.pintada) : partesR.some((p) => p && p.areas[de] > 0);
  if (!tem) {
    avisar(de === 'todas' ? `Não há pintura ${onde}.` : `A cor ${de} não aparece ${onde}.`, 'aviso');
    return 0;
  }
  let r;
  try {
    r = aplicarOperacao('pintura-trocar', { de, para, parteIndice, nome: parteIndice == null ? null : nomeDaParte(parteIndice).replace(/"/g, '') });
  } catch (erro) {
    avisar(erro.message, 'erro');
    return 0;
  }
  const n = r.mudaram;
  if (de === 'todas') avisar(`Pintura apagada ${onde} (${n.toLocaleString('pt-BR')} triângulos). Ctrl+Z desfaz.`, 'ok');
  else {
    const para2 = para === 0 ? 'sem pintura' : `filamento ${rotuloFilamento(m, para)}`;
    avisar(`Cor ${rotuloFilamento(m, de)} trocada por ${para2} ${onde} (${n.toLocaleString('pt-BR')} triângulos).`, 'ok');
  }
  return n;
}

function nomeDaParte(k) {
  const item = todasAsPartes(estado.malha)[k];
  if (!item) return 'parte';
  return item.objeto.partes.length > 1 ? `"${item.objeto.nome} › ${item.parte.nome}"` : `"${item.objeto.nome}"`;
}

async function apagarPinturaDaParte(k) {
  if (!estado.malha || estado.ocupado) return;
  const ok = await confirmar(`Apagar toda a pintura de ${nomeDaParte(k)}? Dá para desfazer depois (Ctrl+Z ou o Histórico).`, 'Apagar pintura');
  if (ok) trocarPintura({ de: 'todas', parteIndice: k });
}

function confirmar(texto, botao, { titulo = 'Confirmar', nao = 'Cancelar' } = {}) {
  const dialogo = $('dialogo-confirmar');
  $('confirmar-titulo').textContent = titulo;
  $('confirmar-texto').textContent = texto;
  $('confirmar-sim').textContent = botao;
  $('confirmar-nao').textContent = nao;
  return new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    $('confirmar-sim').onclick = () => responder(true);
    $('confirmar-nao').onclick = () => responder(false);
    dialogo.oncancel = (e) => { e.preventDefault(); responder(false); };
    dialogo.showModal();
  });
}

function mudarFilamento(io, ip, n) {
  const m = estado.malha;
  if (!m || estado.ocupado) return;
  const o = m.objetos[io];
  const p = o && o.partes[ip];
  if (!p) return;
  const de = filamentoDaParte(p, o);
  if (de === n) return;
  const nome = o.partes.length > 1 ? `${o.nome} › ${p.nome}` : o.nome;
  try {
    aplicarOperacao('filamento', { objeto: io, parte: ip, filamento: n, de, nome });
  } catch (erro) {
    avisar(erro.message, 'erro');
    atualizarPaineis();
  }
}

/** Nome do arquivo exportado: "boneco.3mf" vira "boneco_fatiador.3mf". */
export function nomeExportado(nome) {
  const base = String(nome || 'modelo').replace(/\.[a-z0-9]+$/i, '').replace(/_fatiador$/i, '');
  return `${base}_fatiador.3mf`;
}

async function exportar3mf(opcoes = {}) {
  if (!estado.malha) {
    avisar('Abra um modelo antes de exportar.', 'aviso');
    return;
  }
  if (estado.ocupado) {
    avisar('Espere terminar o que está em andamento.', 'aviso');
    return;
  }
  const cs = estado.conserto;
  if (cs.previa) {
    avisar('Aplique ou cancele o conserto antes de exportar.', 'aviso');
    return;
  }
  // o Bambu Studio pediria para consertar: avisa antes (pode consertar aqui, com a pintura)
  if (cs.diag && cs.valido && cs.diag.bambuPedeReparo && !opcoes.semPerguntar) {
    const lista = itensDoDiagnostico(cs.diag).filter((i) => i.importante).map((i) => i.texto).slice(0, 3).join(', ');
    const consertar = await confirmar(
      `O Bambu Studio vai pedir para consertar esta malha (${lista}). O conserto de lá pode estragar a pintura; o daqui leva a pintura junto.`,
      'Consertar antes', { titulo: 'A malha tem problemas', nao: 'Exportar assim' },
    );
    if (consertar) {
      abrirSecaoConsertar();
      previaConserto();
      return;
    }
  }
  estado.ocupado = true;
  atualizarBotoes();
  const m = estado.malha;
  const nome = nomeSeguro(nomeExportado(m.nome));
  mostrarProgresso('Preparando o 3MF…', 0);
  const t0 = performance.now();
  let miniatura = null;
  const temMiniatura = m.arquivo3mf && m.arquivo3mf.extras.some((e) => e.caminho === 'Metadata/plate_1.png');
  if (!temMiniatura) {
    try {
      miniatura = await visualizador.capturarMiniatura(512);
    } catch (e) {
      console.warn('Sem miniatura:', e);
    }
  }
  // A malha vai emprestada ao worker (transferida, sem cópia) e volta junto com o arquivo.
  estado.malha = null;
  try {
    // sem conferência válida, o worker confere junto (para avisar se o Bambu vai pedir conserto)
    const conferir = cs.diag && cs.valido ? 0 : limiteConferir();
    const r = await executar('exportar', { malha: m, miniatura, conferir }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    // Sem malha leve, a tela usava os próprios dados da malha: mostra de novo.
    if (!estado.tela || !estado.tela.posicoes) {
      mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
      mostrarDestaque();
    }
    if (r.erro) throw new Error(r.erro);
    baixar(r.arquivo, nome);
    estado.ultimaExportacao = { nome, bytes: r.arquivo.size, info: r.info };
    const seg = (performance.now() - t0) / 1000;
    const tamanho = r.arquivo.size < MB
      ? `${Math.max(1, Math.round(r.arquivo.size / 1024)).toLocaleString('pt-BR')} KB`
      : formatarMB(r.arquivo.size / MB);
    const tempo = seg >= 1 ? `, ${seg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s` : '';
    avisar(`Pronto: ${nome} (${tamanho}${tempo}). Abra no Bambu Studio.`, 'ok', 8000);
    if (r.diagnostico) {
      definirDiagnostico(r.diagnostico);
      if (r.diagnostico.bambuPedeReparo) avisar('Atenção: o Bambu Studio vai pedir para consertar esta malha. Use "Consertar" aqui (a pintura vai junto) e exporte de novo.', 'aviso', 12000);
    }
  } catch (erro) {
    console.error(erro);
    avisar(`Não consegui exportar: ${erro.message}`, 'erro', 0);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/**
 * Nome de arquivo sem acento nem caractere especial: alguns Chrome trocam um nome
 * com "ê" por "download" (e o arquivo perde a extensão).
 */
export function nomeSeguro(nome) {
  return String(nome || 'arquivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_(?=\.)/g, '') || 'arquivo';
}

function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeSeguro(nome);
  a.hidden = true;
  // com uma janela aberta, o resto da página fica "inerte": o link vai dentro dela
  (document.querySelector('dialog[open]') || document.body).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function atualizarBotoes() {
  const pode = !!estado.malha && !estado.ocupado;
  const h = estado.historico;
  const liga = (acao, sim) => document.querySelectorAll(`[data-acao="${acao}"]`).forEach((b) => { b.disabled = !sim; });
  liga('exportar', pode);
  liga('adicionar', pode);
  liga('medir', pode);
  liga('salvar-projeto', pode);
  liga('baixar-projeto', pode);
  liga('desfazer', pode && h.podeDesfazer);
  liga('refazer', pode && h.podeRefazer);
  const ultimo = h.passos[h.posicao - 1];
  const proximo = h.passos[h.posicao];
  document.querySelectorAll('[data-acao="desfazer"]').forEach((b) => { b.title = ultimo ? `Desfazer: ${ultimo.rotulo} (Ctrl+Z)` : 'Desfazer (Ctrl+Z)'; });
  document.querySelectorAll('[data-acao="refazer"]').forEach((b) => { b.title = proximo ? `Refazer: ${proximo.rotulo} (Ctrl+Y)` : 'Refazer (Ctrl+Y)'; });
}

// --- histórico ----------------------------------------------------------------

/** Aplica uma operação nova (entra no histórico) e atualiza a tela. */
function aplicarOperacao(tipo, params) {
  if (estado.conserto.previa) sairDaPrevia();
  const antes = fotoDaTela();
  const { passo, resultado } = estado.historico.aplicarNovo(estado.malha, tipo, params);
  passo.telaAntes = antes;
  const op = operacao(tipo);
  if (op.naTela && estado.tela) op.naTela(estado.tela, params);
  estado.editando = null;
  if (resultado && resultado.movimentos) moverNaTela(resultado.movimentos);
  if (resultado && resultado.transformacoes) transformarNaTela(resultado.transformacoes);
  if (!OPS_SEM_FORMA.has(tipo)) invalidarConserto();
  recolorir();
  depoisDeMudar();
  return resultado;
}

/** Operações que não mudam a forma da peça (a conferência da malha continua valendo). */
const OPS_SEM_FORMA = new Set(['filamento', 'pintura-trocar', 'renomear', 'pintar']);

/** Cores (estados) das faixas da tela: guardadas para o desfazer não refazer a tela. */
function fotoDaTela() {
  const t = estado.tela;
  if (!t || !t.faixas) return null;
  return {
    versao: estado.versaoTela,
    faixas: t.faixas.map((f) => f.estado),
    detalhe: t.detalhe ? t.detalhe.faixas.map((f) => f.estado) : null,
  };
}

function restaurarTela(foto) {
  const t = estado.tela;
  if (!foto || !t || foto.versao !== estado.versaoTela || !t.faixas || t.faixas.length !== foto.faixas.length) return false;
  t.faixas.forEach((f, i) => { f.estado = foto.faixas[i]; });
  if (t.detalhe && foto.detalhe && t.detalhe.faixas.length === foto.detalhe.length) {
    t.detalhe.faixas.forEach((f, i) => { f.estado = foto.detalhe[i]; });
  }
  return true;
}

function desfazer() {
  if (estado.historico.podeDesfazer) return irPara(estado.historico.posicao - 1);
  return null;
}

function refazer() {
  if (estado.historico.podeRefazer) return irPara(estado.historico.posicao + 1);
  return null;
}

/** Leva o modelo (e a seleção) até a posição "alvo" do histórico. */
async function irPara(alvo) {
  const h = estado.historico;
  if (!estado.malha || estado.ocupado || alvo === h.posicao) return;
  if (estado.conserto.previa) sairDaPrevia();
  const plano = h.plano(alvo);
  if (plano.reabrir) {
    if (!(await reabrirAte(plano.alvo))) return;
  } else {
    let refazerATela = false;
    for (const { passo, acao } of plano.passos) {
      const op = operacao(passo.tipo);
      try {
        if (acao === 'desfazer') {
          const r = op.desfazer(estado.malha, passo.params, passo.volta);
          if (r && r.movimentos) moverNaTela(r.movimentos);
          if (r && r.transformacoes) transformarNaTela(r.transformacoes);
          if (op.naTela && estado.tela && !restaurarTela(passo.telaAntes)) refazerATela = true;
          passo.volta = null; // no "refazer" a receita é aplicada de novo
          passo.voltaBytes = 0;
        } else {
          const antes = fotoDaTela();
          const r = op.aplicar(estado.malha, passo.params, { guardarVolta: true });
          passo.volta = r.volta || null;
          passo.voltaBytes = r.volta ? r.voltaBytes || 0 : 0;
          passo.telaAntes = antes;
          passo.erro = null;
          if (op.naTela && estado.tela) op.naTela(estado.tela, passo.params);
          if (r.movimentos) moverNaTela(r.movimentos);
          if (r.transformacoes) transformarNaTela(r.transformacoes);
        }
      } catch (erro) {
        passo.erro = erro.message;
        avisar(`O passo "${passo.rotulo}" não deu certo: ${erro.message}`, 'aviso', 8000);
      }
    }
    if (refazerATela) await refazerTelaSePreciso(true);
  }
  h.irPara(plano.alvo);
  if (plano.reabrir) corteDepoisDeMudarModelo(false);
  invalidarConserto();
  recolorir();
  aplicarSelecaoDoHistorico();
  depoisDeMudar();
}

/** Reabre o original (ou o ponto de restauração) e refaz as receitas até "alvo". */
async function reabrirAte(alvo) {
  estado.sel.ctx = null; // os triângulos podem ser outros (recorte)
  if (!estado.arquivoBase) {
    avisar('O arquivo original não está mais disponível. Abra o modelo de novo.', 'erro', 0);
    return false;
  }
  const h = estado.historico;
  const { ponto, receitas, passos } = h.receitasAte(alvo);
  const r = await carregar({
    arquivo: estado.arquivoBase,
    simplificarPara: estado.projeto && estado.projeto.base.simplificarPara,
    textura: estado.projeto && estado.projeto.base.textura,
    receitas,
    ponto,
    guardarVolta: true,
    novo: false,
    texto: 'Refazendo os passos…',
  });
  if (!r) return false;
  h.depoisDeReabrir(passos, r);
  avisarFalhas(r.falhas);
  return true;
}

function ligarHistorico() {
  const el = $('conteudo-historico');
  el.addEventListener('click', async (e) => {
    const editar = e.target.closest('[data-editar-passo]');
    if (editar) {
      const i = Number(editar.dataset.editarPasso);
      estado.editando = estado.editando === i ? null : i;
      renderizarHistorico(el, estado);
      return;
    }
    if (e.target.closest('[data-cancelar-edicao]')) {
      estado.editando = null;
      renderizarHistorico(el, estado);
      return;
    }
    if (e.target.closest('[data-aplicar-edicao]')) {
      await aplicarEdicao(e.target.closest('.editor-passo'));
      return;
    }
    const apagar = e.target.closest('[data-apagar-passo]');
    if (apagar) {
      await apagarPasso(Number(apagar.dataset.apagarPasso));
      return;
    }
    const ir = e.target.closest('[data-ir]');
    if (ir) {
      await irPara(Number(ir.dataset.ir));
      if (modoGaveta() && window.matchMedia('(max-width: 699px)').matches) paineis.fechar();
    }
  });
}

async function aplicarEdicao(form) {
  const h = estado.historico;
  const i = estado.editando;
  const passo = h.passos[i];
  if (!passo || estado.ocupado) return;
  const params = lerEditor(form, passo);
  const pontos = h.editar(i, params);
  projetos.apagarPontos(pontos).catch(() => {});
  estado.editando = null;
  if (i < h.posicao) {
    // o modelo é refeito pelas receitas, já com o passo editado
    if (await reabrirAte(h.posicao)) avisar(`Passo ${i + 1} editado: ${passo.rotulo}.`, 'ok');
  }
  depoisDeMudar();
}

async function apagarPasso(i) {
  const h = estado.historico;
  const passo = h.passos[i];
  if (!passo || estado.ocupado) return;
  const noModelo = passo.tipo !== 'selecao' && i < h.posicao;
  if (noModelo) {
    const ok = await confirmar(`Apagar o passo ${i + 1} ("${passo.rotulo}")? O app refaz os passos seguintes sem ele.`, 'Apagar passo');
    if (!ok) return;
  }
  const r = h.apagar(i);
  projetos.apagarPontos(r.pontos).catch(() => {});
  if (estado.editando != null) estado.editando = null;
  if (noModelo) await reabrirAte(h.posicao);
  depoisDeMudar();
}

/** Depois de qualquer mudança: painéis, botões e salvamento automático. */
function depoisDeMudar() {
  atualizarPaineis();
  atualizarMedidor();
  agendarSalvamento();
}

// --- seleção ------------------------------------------------------------------

/** Vizinhança e partes da malha (montadas uma vez por modelo, na primeira seleção). */
function contextoSelecao() {
  const m = estado.malha;
  const c = estado.sel.ctx;
  if (c && c.nTri === m.indices.length / 3) return c;
  estado.sel.ctx = sel.criarContexto(m);
  return estado.sel.ctx;
}

/** Folga da "só faces visíveis": a malha leve da tela é um pouco diferente da completa. */
function toleranciaVisivel() {
  const t = estado.caixa ? Math.hypot(...estado.caixa.tamanho) : 100;
  return estado.tela && estado.tela.posicoes ? Math.max(0.3, t * 0.004) : Math.max(0.05, t * 0.0005);
}

// --- câmera -------------------------------------------------------------------

/** Caixa (min/max, mm) dos triângulos selecionados, ou null. */
function caixaDaSelecao() {
  const m = estado.malha, mask = estado.sel.mascara;
  if (!m || !mask) return null;
  const p = m.posicoes, idx = m.indices;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < mask.length; t++) {
    if (!mask[t]) continue;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      for (let e = 0; e < 3; e++) {
        const x = p[v + e];
        if (x < min[e]) min[e] = x;
        if (x > max[e]) max[e] = x;
      }
    }
  }
  return Number.isFinite(min[0]) ? { min, max } : null;
}

/** Enquadrar (F, botão, menu): a seleção, se houver; senão a peça inteira. Com transição. */
function enquadrarAgora({ peca = false } = {}) {
  const c = peca ? null : caixaDaSelecao();
  if (c) visualizador.enquadrarCaixa(c.min, c.max, { animar: true });
  else visualizador.enquadrar(undefined, { animar: true });
}

/** Vistas prontas (de cima, de frente, de lado, 3D): sempre a peça inteira. */
function mudarVista(v) {
  visualizador.enquadrar(v, { animar: true });
}

function vistaSelecao() {
  const v = visualizador.vistaParaSelecao(estado.perfil.modoLeve ? 768 : 1280);
  v.tolerancia = toleranciaVisivel();
  return v;
}

function modoCombinar(t = {}) {
  if (t.shift) return 'somar';
  if (t.alt) return 'tirar';
  return estado.sel.opcoes.combinar;
}

/** Varinha mágica no ponto (clientX, clientY) da tela. Devolve true se acertou a peça. */
function usarVarinha({ x, y, shift = false, alt = false } = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  const o = estado.sel.opcoes;
  const { origem, direcao } = visualizador.raio(x, y);
  const acerto = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!acerto) return false;
  const ctx = contextoSelecao();
  const visivel = o.soVisivel && o.modo !== 'casca' ? sel.visiveis(m, ctx, vistaSelecao()) : null;
  // modelo colorido: a cor tocada (sem pintura do Bambu ali) com a tolerância
  if (o.modo === 'cor' && m.corSuave && !(m.pinturaCor && corSimples(m.pinturaCor, acerto.triangulo) !== 0)) {
    const [px, py, pz] = acerto.ponto;
    const rgb = corNoPontoDoTriangulo(m.corSuave, m.posicoes, m.indices, acerto.triangulo, px, py, pz, [0, 0, 0]);
    const modo = modoCombinar({ shift, alt });
    const base = estado.sel.mascara;
    const nova = varinhaSuave(m, ctx, acerto.triangulo, rgb, { tolerancia: o.tolerancia, contiguo: o.contiguo, visivel });
    aplicarSelecao(nova, modo, rotuloVarinhaSuave(nova.regras[0], o));
    // a régua de tolerância refaz esta varinha (enquanto ela for o último passo)
    estado.sel.ultimaVarinha = { triangulo: acerto.triangulo, rgb, visivel, contiguo: o.contiguo, modo, base, passo: estado.historico.passos[estado.historico.posicao - 1] };
    renderizarPainelSelecao();
    return true;
  }
  estado.sel.ultimaVarinha = null;
  const cor = o.modo === 'cor' ? sel.corNoPonto(m, ctx, acerto.triangulo, acerto.ponto) : undefined;
  const nova = sel.varinha(m, ctx, acerto.triangulo, { modo: o.modo, cor, contiguo: o.contiguo, angulo: o.angulo, visivel });
  const detalhe = o.modo === 'cor' ? `cor ${rotuloFilamento(m, cor)}${o.contiguo ? '' : ', tudo'}` : o.modo === 'angulo' ? `ângulo ${o.angulo}°` : 'casca';
  aplicarSelecao(nova, modoCombinar({ shift, alt }), `Varinha (${detalhe})`);
  return true;
}

function rotuloVarinhaSuave(regra, o) {
  return `Varinha (cor ${regra.hex}, tolerância ${Math.round(o.tolerancia)} %${o.contiguo ? '' : ', tudo'})`;
}

/**
 * Mexeu na régua de tolerância logo depois de uma varinha num modelo colorido:
 * refaz aquela varinha com a tolerância nova, no lugar do passo dela no histórico.
 */
function refazerVarinhaSuave() {
  const u = estado.sel.ultimaVarinha;
  const h = estado.historico;
  const m = estado.malha;
  if (!u || !m || estado.ocupado || h.passos[h.posicao - 1] !== u.passo || !u.passo) return false;
  const o = estado.sel.opcoes;
  const nova = varinhaSuave(m, contextoSelecao(), u.triangulo, u.rgb, { tolerancia: o.tolerancia, contiguo: u.contiguo, visivel: u.visivel });
  const r = sel.combinar(u.base, nova, u.modo, m);
  definirSelecao(sel.vazia(r) ? null : r);
  const depois = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  const prefixo = u.modo === 'somar' ? '＋ ' : u.modo === 'tirar' ? '− ' : '';
  u.passo.selecao = sel.compactar(estado.sel.mascara);
  u.passo.rotulo = `${prefixo}${rotuloVarinhaSuave(nova.regras[0], o)}: ${depois.toLocaleString('pt-BR')} triângulos`;
  h.versao++;
  depoisDeMudar();
  return true;
}

/** Laço: polígono em coordenadas da tela (clientX, clientY). */
function usarLaco(pontos, t = {}) {
  const m = estado.malha;
  if (!m || estado.ocupado || estado.conserto.previa || pontos.length < 3) return;
  const ctx = contextoSelecao();
  const vista = vistaSelecao();
  const poligono = pontos.map(([x, y]) => visualizador.pixelDoCanvas(x, y, vista.largura, vista.altura));
  const visivel = estado.sel.opcoes.soVisivel ? sel.visiveis(m, ctx, vista) : null;
  aplicarSelecao(sel.laco(m, poligono, vista, visivel), modoCombinar(t), 'Laço');
}

/** Junta a seleção nova com a atual, guarda no histórico e mostra. */
function aplicarSelecao(nova, modo, rotulo) {
  const atual = estado.sel.mascara;
  const r = sel.combinar(atual, nova, modo, estado.malha);
  const antes = atual ? sel.resumir(estado.malha, contextoSelecao(), atual).triangulos : 0;
  definirSelecao(sel.vazia(r) ? null : r);
  const prefixo = modo === 'somar' ? '＋ ' : modo === 'tirar' ? '− ' : '';
  const depois = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  estado.historico.registrarSelecao(sel.compactar(estado.sel.mascara), `${prefixo}${rotulo}: ${depois.toLocaleString('pt-BR')} triângulos`);
  if (modo === 'tirar' && depois === antes && antes) avisar('Nada foi tirado: o lugar tocado não estava na seleção.', 'aviso');
  depoisDeMudar();
}

function definirSelecao(mascara) {
  estado.sel.mascara = mascara;
  estado.sel.resumo = mascara ? sel.resumir(estado.malha, contextoSelecao(), mascara) : null;
  limparLinhaDoCorte();
  mostrarDestaque();
  renderizarPainelConsertar(); // "Só na seleção" do alisar liga/desliga
}

/** Seleção em vigor na posição atual do histórico (desfazer/refazer, projeto aberto). */
function aplicarSelecaoDoHistorico() {
  if (!estado.malha) return;
  const c = estado.historico.selecaoEm();
  const m = c ? sel.expandir(c, estado.malha.indices.length / 3) : null;
  if (c && !m) avisar('A seleção guardada era de outra versão do modelo e foi descartada.', 'aviso');
  definirSelecao(m);
}

function mostrarDestaque() {
  if (!estado.malha || !estado.sel.mascara) {
    visualizador.limparSelecao();
    return;
  }
  visualizador.mostrarSelecao(sel.destaque(estado.malha, contextoSelecao(), estado.sel.mascara, estado.tela));
}

/** Crescer, encolher, inverter, tudo, limpar. */
function ajustarSelecao(acao) {
  const m = estado.malha;
  if (!m || estado.ocupado) return;
  const ctx = contextoSelecao();
  const atual = estado.sel.mascara;
  const mm = Math.max(0.1, Number(estado.sel.opcoes.mm) || 1);
  const fmt = mm.toLocaleString('pt-BR');
  let nova, rotulo;
  if (acao === 'limpar') {
    if (!atual) return;
    nova = null; rotulo = 'Seleção limpa';
  } else if (acao === 'tudo') {
    nova = sel.tudo(ctx.nTri); rotulo = 'Selecionar tudo';
  } else if (acao === 'inverter') {
    nova = atual ? sel.inverter(atual) : sel.tudo(ctx.nTri); rotulo = 'Inverter seleção';
  } else if (acao === 'crescer' && atual) {
    const visivel = estado.sel.opcoes.soVisivel ? sel.visiveis(m, ctx, vistaSelecao()) : null;
    nova = sel.crescer(m, ctx, atual, mm, visivel); rotulo = `Crescer ${fmt} mm`;
  } else if (acao === 'encolher' && atual) {
    nova = sel.encolher(m, ctx, atual, mm); rotulo = `Encolher ${fmt} mm`;
  } else return;
  definirSelecao(nova && !sel.vazia(nova) ? nova : null);
  const n = estado.sel.resumo ? estado.sel.resumo.triangulos : 0;
  estado.historico.registrarSelecao(sel.compactar(estado.sel.mascara), nova ? `${rotulo}: ${n.toLocaleString('pt-BR')} triângulos` : rotulo);
  depoisDeMudar();
}

function mudarOpcaoSelecao(novas) {
  Object.assign(estado.sel.opcoes, novas);
  visualizador.modoLaco(estado.sel.opcoes.ferramenta === 'laco' && !estado.corte.ativo);
  const { combinar, ...guardar } = estado.sel.opcoes;
  armazenamento.gravar('preferencias', 'opcoesSelecao', guardar).catch(() => {});
  renderizarPainelSelecao();
}

function salvarSelecao(nome) {
  if (!estado.sel.mascara || !estado.projeto) return;
  nome = String(nome || '').trim() || `Seleção ${(estado.projeto.selecoes || []).length + 1}`;
  const lista = estado.projeto.selecoes || (estado.projeto.selecoes = []);
  const existente = lista.findIndex((x) => x.nome === nome);
  const item = { nome, selecao: sel.compactar(estado.sel.mascara) };
  if (existente >= 0) lista[existente] = item; else lista.push(item);
  avisar(`Seleção "${nome}" salva no projeto.`, 'ok');
  depoisDeMudar();
}

function usarSelecaoSalva(i, modo = 'nova') {
  const item = (estado.projeto && estado.projeto.selecoes || [])[i];
  if (!item || !estado.malha) return;
  const m = sel.expandir(item.selecao, estado.malha.indices.length / 3);
  if (!m) {
    avisar(`A seleção "${item.nome}" é de outra versão do modelo.`, 'aviso');
    return;
  }
  aplicarSelecao(m, modo, `Seleção "${item.nome}"`);
}

function renderizarPainelSelecao() {
  const dados = {
    opcoes: estado.sel.opcoes,
    resumo: estado.sel.resumo,
    salvas: estado.projeto ? estado.projeto.selecoes || [] : [],
    temModelo: !!estado.malha,
    temPintura: temPintura(),
    temCorSuave: !!(estado.malha && estado.malha.corSuave),
    numFilamentos: estado.malha ? numFilamentos(estado.malha) : 4,
    corTocada: estado.sel.ultimaVarinha ? hexDe(...estado.sel.ultimaVarinha.rgb) : null,
    filamentos: estado.malha ? Array.from({ length: Math.min(numFilamentos(estado.malha), 8) }, (_, i) => ({
      n: i + 1, cor: corDoFilamento(estado.malha, i + 1), rotulo: rotuloFilamento(estado.malha, i + 1),
    })) : [],
  };
  const el = $('conteudo-selecao');
  // não redesenha enquanto a pessoa digita o nome
  if (!el.contains(document.activeElement) || document.activeElement.type !== 'text') renderizarSelecao(el, dados);
  renderizarBarraSelecao($('barra-selecao'), dados);
  if (estado.corte.ativo || estado.pecas.ativo || estado.medida.ativo) $('barra-selecao').hidden = true;
}

function ligarSelecao() {
  const clique = (e) => {
    const b = e.target.closest('[data-sel-ferramenta], [data-sel-modo], [data-sel-combinar], [data-sel-ajuste], [data-usar-salva], [data-somar-salva], [data-apagar-salva], [data-recortar], [data-pintar], [data-rec-posicao], [data-ver-linha], [data-incrustar], [data-incrustar-todas], [data-inc-direcao], [data-inc-suavizar], [data-inc-juntar]');
    if (!b) return;
    const d = b.dataset;
    if (d.recortar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      recortarSelecao();
    } else if (d.pintar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      pintarSelecao();
    } else if (d.incrustar !== undefined || d.incrustarTodas !== undefined) {
      if (modoGaveta()) paineis.fechar();
      incrustarSelecao(d.incrustarTodas !== undefined);
    } else if (d.incDirecao) mudarOpcaoSelecao({ incDirecao: d.incDirecao });
    else if (d.incSuavizar) mudarOpcaoSelecao({ incSuavizar: Number(d.incSuavizar) || 0 });
    else if (d.incJuntar) {
      const n = Number(d.incJuntar);
      const lista = new Set(estado.sel.opcoes.incJuntar || []);
      if (lista.has(n)) lista.delete(n); else lista.add(n);
      mudarOpcaoSelecao({ incJuntar: [...lista].sort((a, b2) => a - b2) });
    } else if (d.recPosicao) mudarOpcaoSelecao({ recPosicao: d.recPosicao });
    else if (d.verLinha !== undefined) {
      if (modoGaveta()) paineis.fechar();
      verLinhaDoCorte();
    }
    else if (d.selFerramenta) {
      mudarOpcaoSelecao({ ferramenta: d.selFerramenta });
      if (d.selFerramenta === 'laco' && modoGaveta()) paineis.fechar();
      avisar(d.selFerramenta === 'laco' ? 'Laço: desenhe um contorno na peça.' : 'Varinha: toque na peça.', 'info', 2500);
    } else if (d.selModo) mudarOpcaoSelecao({ modo: d.selModo });
    else if (d.selCombinar) {
      mudarOpcaoSelecao({ combinar: d.selCombinar });
      if (d.selCombinar !== 'nova') avisar(`Próximas seleções: ${NOMES_COMBINAR[d.selCombinar]}.`, 'info', 2500);
    } else if (d.selAjuste) ajustarSelecao(d.selAjuste);
    else if (d.usarSalva) usarSelecaoSalva(Number(d.usarSalva));
    else if (d.somarSalva) usarSelecaoSalva(Number(d.somarSalva), 'somar');
    else if (d.apagarSalva) {
      const lista = estado.projeto && estado.projeto.selecoes;
      if (lista) {
        const [fora] = lista.splice(Number(d.apagarSalva), 1);
        if (fora) avisar(`Seleção "${fora.nome}" apagada.`, 'ok');
        depoisDeMudar();
      }
    }
  };
  $('conteudo-selecao').addEventListener('click', clique);
  $('barra-selecao').addEventListener('click', clique);
  $('conteudo-selecao').addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'sel-visivel') mudarOpcaoSelecao({ soVisivel: e.target.checked });
    else if (id === 'sel-contiguo') mudarOpcaoSelecao({ contiguo: e.target.checked });
    else if (id === 'sel-angulo') mudarOpcaoSelecao({ angulo: Number(e.target.value) });
    else if (id === 'sel-tolerancia') {
      mudarOpcaoSelecao({ tolerancia: Math.min(100, Math.max(0, Number(e.target.value) || 0)) });
      refazerVarinhaSuave();
    }
    else if (id === 'sel-mm') mudarOpcaoSelecao({ mm: Math.min(50, Math.max(0.1, Number(e.target.value) || 1)) });
    else if (id === 'rec-completar') mudarOpcaoSelecao({ recCompletar: e.target.checked });
    else if (id === 'rec-buracos') mudarOpcaoSelecao({ recBuracos: e.target.checked });
    else if (id === 'rec-linha') { limparLinhaDoCorte(); mudarOpcaoSelecao({ recLinha: e.target.value }); }
    else if (id === 'rec-faixa') { limparLinhaDoCorte(); mudarOpcaoSelecao({ recFaixa: Math.min(5, Math.max(0.3, Math.round((Number(e.target.value) || 1.5) * 10) / 10)) }); }
    else if (id === 'inc-prof') mudarOpcaoSelecao({ incProfundidade: Math.min(3, Math.max(0.4, Number(e.target.value) || 1)) });
    else if (id === 'inc-borda') mudarOpcaoSelecao({ incBorda: Math.min(1, Math.max(-1, Math.round((Number(e.target.value) || 0) * 10) / 10)) });
    else if (id === 'inc-completar') mudarOpcaoSelecao({ incCompletar: e.target.checked });
    else if (id === 'pint-filamento') mudarOpcaoSelecao({ pintFilamento: Number(e.target.value) || 0 });
  });
  $('conteudo-selecao').addEventListener('input', (e) => {
    if (e.target.id === 'sel-angulo') $('sel-angulo-valor').textContent = `${e.target.value}°`;
    else if (e.target.id === 'sel-tolerancia') $('sel-tolerancia-valor').textContent = `${e.target.value} %`;
    else if (e.target.id === 'inc-prof') $('inc-prof-valor').textContent = profundidadeTexto(Number(e.target.value));
    else if (e.target.id === 'inc-borda') $('inc-borda-valor').textContent = bordaTexto(Number(e.target.value));
    else if (e.target.id === 'rec-faixa') $('rec-faixa-valor').textContent = `${Number(e.target.value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mm`;
  });
  $('conteudo-selecao').addEventListener('submit', (e) => {
    e.preventDefault();
    const campo = $('sel-nome');
    salvarSelecao(campo.value);
    campo.value = '';
    campo.blur();
    renderizarPainelSelecao();
  });
  ligarLaco();
  visualizador.modoLaco(estado.sel.opcoes.ferramenta === 'laco');
}

/** Laço: desenhar com o mouse, o dedo ou a S Pen (Pointer Events). */
function ligarLaco() {
  const canvas = visualizador.renderer.domElement;
  const svg = $('laco');
  const poligono = svg.querySelector('polygon');
  let pontos = null;
  let ponteiro = null;
  const toques = new Set();
  const desenhar = () => {
    const r = $('area-3d').getBoundingClientRect();
    poligono.setAttribute('points', pontos.map(([x, y]) => `${(x - r.left).toFixed(1)},${(y - r.top).toFixed(1)}`).join(' '));
  };
  const cancelar = () => {
    pontos = null;
    ponteiro = null;
    svg.hidden = true;
  };
  canvas.addEventListener('pointerdown', (e) => {
    toques.add(e.pointerId);
    if (estado.sel.opcoes.ferramenta !== 'laco' || !estado.malha || estado.ocupado || estado.corte.ativo) return;
    if (toques.size > 1 || e.button !== 0) { cancelar(); return; } // pinça e dois dedos: mexem na vista
    pontos = [[e.clientX, e.clientY]];
    ponteiro = e.pointerId;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pontos || e.pointerId !== ponteiro) return;
    const [ux, uy] = pontos[pontos.length - 1];
    if (Math.hypot(e.clientX - ux, e.clientY - uy) < 3) return;
    pontos.push([e.clientX, e.clientY]);
    if (pontos.length === 3) svg.hidden = false;
    desenhar();
  });
  const soltar = (e) => {
    toques.delete(e.pointerId);
    if (!pontos || e.pointerId !== ponteiro) return;
    const lista = pontos;
    cancelar();
    if (e.type !== 'pointerup' || lista.length < 4) return; // toque rápido = varinha (ligarGestos)
    let area = 0;
    for (let i = 0, j = lista.length - 1; i < lista.length; j = i++) area += (lista[j][0] + lista[i][0]) * (lista[j][1] - lista[i][1]);
    if (Math.abs(area) / 2 < 64) return;
    usarLaco(lista, { shift: e.shiftKey, alt: e.altKey });
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
}

// --- recortar pela cor (etapa 1.6) ---------------------------------------------

/**
 * Recorta a seleção: a região sai como uma peça maciça, cortada na linha da cor.
 * Operação pesada: roda no worker (a malha vai emprestada e volta), entra no
 * histórico só como receita e grava um ponto de restauração.
 * Devolve o resumo ({ pecas, avisos }) ou null.
 */
/**
 * Modelo colorido: a seleção tem cor do modelo (pedaços cortados na linha da cor ou
 * triângulos sem pintura)? Então, antes de recortar/separar, a superfície é dividida na
 * linha da cor e a região vira pintura num filamento (receita "pintar" junto).
 */
function precisaPintarAntes(m, mascara) {
  if (!m.corSuave || !mascara) return false;
  if (sel.temSuave(mascara)) return true;
  for (let t = 0; t < mascara.length; t++) if (mascara[t] === 255 && !(m.pinturaCor && corSimples(m.pinturaCor, t) !== 0)) return true;
  return false;
}

/** Nome curto da cor de uma seleção de cor suave (para o histórico). */
function nomeDaCorSuave(mascara) {
  const r = mascara && mascara.regras && mascara.regras[mascara.regras.length - 1];
  return r ? `a cor ${r.hex}` : 'a seleção';
}

/** Pintar a seleção com um filamento (vira pintura do Bambu; no modelo colorido, divide na linha da cor). */
async function pintarSelecao() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  const mascara = estado.sel.mascara;
  if (!mascara) {
    avisar('Selecione primeiro a região que quer pintar: a varinha por cor pega uma cor do modelo.', 'aviso');
    return null;
  }
  const o = estado.sel.opcoes;
  const ctx = contextoSelecao();
  let primeiro = 0;
  while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
  const params = {
    selecao: sel.compactar(mascara),
    filamento: Number(o.pintFilamento) || 0,
    nome: `${nomeDaCorSuave(mascara)} de ${nomeDaParte(ctx.parteDe[primeiro])}`,
  };
  const r = await executarPesada('pintar', params, 'Pintando…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    return null;
  }
  const i = r.info;
  const area = i.area < 100 ? `${Math.round(i.area).toLocaleString('pt-BR')} mm²` : `${(i.area / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} cm²`;
  const dividido = i.divididos ? ` A superfície foi dividida na linha da cor (${i.divididos.toLocaleString('pt-BR')} triângulos).` : '';
  avisar(`Pintado com o filamento ${i.filamento}${i.novo ? ` (novo, ${i.cor})` : ''}: ${area}.${dividido} No Bambu Studio, ponha essa cor no slot ${i.filamento} do AMS. Ctrl+Z desfaz.`, 'ok', 10000);
  for (const a of i.avisos || []) avisar(a, 'aviso', 10000);
  return i;
}

/** Linha da cor (vermelha) e a do corte (verde) na tela, sem cortar (1.11c3). */
async function verLinhaDoCorte() {
  const m = estado.malha;
  if (!m || estado.ocupado || !estado.sel.mascara) return null;
  const o = estado.sel.opcoes;
  if (precisaPintarAntes(m, estado.sel.mascara)) {
    avisar('Esta cor é do modelo (não é pintura): a linha aparece ao recortar.', 'aviso');
    return null;
  }
  const modo = o.recLinha === 'reto' ? 'reto' : 'alisar';
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso('Alisando a linha do corte…', 0);
  estado.malha = null;
  try {
    const r = await executar('linha-corte', { malha: m, mascara: estado.sel.mascara, completar: o.recCompletar !== false, modo, faixa: o.recFaixa ?? 1.5 }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) { avisar(`Não deu: ${r.erro}`, 'erro', 8000); return null; }
    estado.linhaDoCorte = r.linhas;
    visualizador.mostrarMarcas({
      linhas: [
        { pos: juntarLinhas(r.linhas.map((l) => l.antes)), cor: '#ff3b30' },
        { pos: juntarLinhas(r.linhas.map((l) => l.depois)), cor: '#34c759' },
      ],
    });
    if (!r.linhas.length) avisar('Nenhuma linha para alisar (a seleção não separa duas cores, ou é pequena).', 'aviso', 8000);
    else avisar(`Vermelho: a linha da cor. Verde: ${modo === 'reto' ? 'a linha reta' : 'a linha alisada'} do corte (${r.linhas.length === 1 ? '1 linha' : `${r.linhas.length} linhas`}).`, 'info', 9000);
    for (const a of r.avisos || []) avisar(a, 'aviso', 10000);
    return r;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

function juntarLinhas(lista) {
  let n = 0;
  for (const l of lista) n += l.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const l of lista) { out.set(l, o); o += l.length; }
  return out;
}

/** Tira a linha do corte da tela (a seleção ou as opções mudaram). */
function limparLinhaDoCorte() {
  if (!estado.linhaDoCorte) return;
  estado.linhaDoCorte = null;
  mostrarMarcasDoConserto();
}

async function recortarSelecao() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!estado.sel.mascara) {
    avisar('Selecione primeiro o que quer recortar: a varinha por cor pega a região de uma cor.', 'aviso');
    return null;
  }
  const o = estado.sel.opcoes;
  const ctx = contextoSelecao();
  const mascara = estado.sel.mascara;
  // nome para o histórico: a cor principal e onde ela está
  const areas = sel.areasPorCor(m, ctx, mascara);
  let F = 0;
  for (let e = 1; e < areas.length; e++) if (areas[e] > (areas[F] || 0)) F = e;
  let primeiro = 0;
  while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
  const pintarAntes = precisaPintarAntes(m, mascara);
  const nome = `${pintarAntes ? nomeDaCorSuave(mascara) : `a cor ${F || '?'}`} de ${nomeDaParte(ctx.parteDe[primeiro])}`;
  const params = {
    selecao: sel.compactar(mascara),
    completar: o.recCompletar !== false,
    fecharBuracos: o.recBuracos !== false,
    posicao: o.recPosicao === 'no-lugar' ? 'no-lugar' : 'deitada',
    nome,
    linha: ['alisar', 'reto', 'seguir'].includes(o.recLinha) ? o.recLinha : 'alisar',
  };
  if (params.linha !== 'seguir') params.faixa = o.recFaixa ?? 1.5;
  limparLinhaDoCorte();
  if (pintarAntes) params.pintar = { filamento: Number(o.pintFilamento) || 0 };
  const r = await executarPesada('recortar', params, 'Recortando pela cor…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    // linha da cor torta demais: um plano reto perto dela
    if (/torta demais/.test(r.erro)) oferecerCorteReto(mascara);
    return null;
  }
  const info = r.info;
  const lista = info.pecas.map((p) => `"${p.nome}" (filamento ${rotuloFilamento(estado.malha, p.filamento)})`).join(', ');
  avisar(`Recortado em ${segundos(r.segundos)} s: ${info.pecas.length === 1 ? 'nova peça' : `${info.pecas.length} peças novas`} ${lista}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 9000);
  return info;
}

// --- separar por cor = incrustação (etapa 1.8) -------------------------------------

/**
 * Separa por cor: a região vira uma camada (profundidade ajustável) e o corpo
 * ganha só o rebaixo; camada e corpo viram partes do mesmo objeto. Com todas =
 * true, cada cor pintada do modelo vira a sua camada (sem seleção).
 * Operação pesada: roda no worker e entra no histórico só como receita.
 * Devolve o resumo ({ camadas, avisos }) ou null.
 */
async function incrustarSelecao(todas = false) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!todas && !estado.sel.mascara) {
    avisar('Selecione primeiro a cor que quer separar: a varinha por cor pega a região inteira. Ou use "Separar todas as cores".', 'aviso');
    return null;
  }
  if (todas && !temPintura()) {
    avisar('O modelo não tem pintura de outra cor. Selecione uma região para virar camada.', 'aviso');
    return null;
  }
  const o = estado.sel.opcoes;
  const params = {
    profundidade: o.incProfundidade,
    direcao: o.incDirecao || 'normais',
    borda: o.incBorda || 0,
    suavizar: o.incSuavizar || 0,
    juntar: [...(o.incJuntar || [])],
    completar: o.incCompletar !== false,
  };
  if (todas) params.todas = true;
  else {
    const ctx = contextoSelecao();
    const mascara = estado.sel.mascara;
    const areas = sel.areasPorCor(m, ctx, mascara);
    let F = 0;
    for (let e = 1; e < areas.length; e++) if (areas[e] > (areas[F] || 0)) F = e;
    let primeiro = 0;
    while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
    params.selecao = sel.compactar(mascara);
    const pintarAntes = precisaPintarAntes(m, mascara);
    params.nome = `${pintarAntes ? nomeDaCorSuave(mascara) : `a cor ${F || '?'}`} de ${nomeDaParte(ctx.parteDe[primeiro])}`;
    if (pintarAntes) params.pintar = { filamento: Number(o.pintFilamento) || 0 };
  }
  const r = await executarPesada('incrustar', params, todas ? 'Separando todas as cores…' : 'Separando por cor…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    return null;
  }
  const info = r.info;
  const area = (a) => (a < 100 ? `${Math.round(a).toLocaleString('pt-BR')} mm²` : `${(a / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} cm²`);
  const lista = (info.camadas || []).map((c) => `"${c.nome}" (filamento ${rotuloFilamento(estado.malha, c.filamento)}, ${area(c.area)})`).join(', ');
  const n = (info.camadas || []).length;
  avisar(`Separado em ${segundos(r.segundos)} s: ${n === 1 ? 'camada' : `${n} camadas`} ${lista}, com ${profundidadeTexto(params.profundidade)} de profundidade. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 12000);
  return info;
}

const segundos = (s) => s.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Operação pesada (recorte, corte, pôr de pé): roda no worker (a malha vai
 * emprestada e volta), entra no histórico só como receita e grava um ponto de
 * restauração. Devolve { info, segundos }, { erro } ou null (ocupado / sem modelo).
 */
async function executarPesada(tipo, params, texto, anexos = null) {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (estado.conserto.previa) sairDaPrevia();
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso(texto, 0);
  const t0 = performance.now();
  // A malha vai emprestada ao worker (transferida, sem cópia) e volta junto com a tela nova.
  estado.malha = null;
  try {
    const r = await executar('operar', {
      malha: m,
      receita: { tipo, params, texto },
      limiteTela: estado.perfil.limiteTela,
      anexos,
      // depois do conserto, confere de novo (mostra "Malha ok")
      conferir: OPS_DE_CONSERTO.has(tipo) ? limiteConferir() : 0,
    }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) {
      // não deu: o modelo volta como estava
      if (!estado.tela || !estado.tela.posicoes) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        mostrarDestaque();
        atualizarPreviaCorte();
      }
      return { erro: r.erro };
    }
    estado.tela = r.tela;
    estado.caixa = r.caixa;
    estado.limiteDaTela = estado.perfil.limiteTela;
    estado.versaoTela++;
    estado.sel.mascara = null;
    estado.sel.resumo = null;
    estado.sel.ctx = null;
    estado.editando = null;
    estado.ocultos.clear(); // os números das peças podem ter mudado
    estado.pecas.escolhidas = [];
    visualizador.limparSelecao();
    mostrarModelo(telaParaMostrar(), r.caixa, aparencia());
    if (params.posicao === 'deitada' || tipo === 'por-de-pe') visualizador.enquadrar();
    corteDepoisDeMudarModelo(false);
    if (r.diagnostico) definirDiagnostico(r.diagnostico);
    else invalidarConserto();
    const passo = estado.historico.registrarFeito(tipo, params, {});
    // ponto de restauração (o modelo pronto, no IndexedDB): refazer/desfazer sem refazer a conta
    projetos.gravarPonto(estado.malha).then((chave) => {
      if (estado.historico.passos.includes(passo)) estado.historico.pontos.set(passo.id, chave);
      else projetos.apagarPontos([chave]).catch(() => {});
    }).catch((e) => console.warn('Sem ponto de restauração:', e));
    return { info: r.info || { pecas: [], avisos: [] }, segundos: (performance.now() - t0) / 1000 };
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo (ou o projeto salvo).', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return { erro: erro.message };
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    depoisDeMudar();
  }
}

// --- consertar malha (etapa 1.11a) -------------------------------------------------

/** Operações depois das quais a malha é conferida de novo. */
const OPS_DE_CONSERTO = new Set(['consertar', 'fundir', 'alisar']);

/** Até quantos triângulos a malha é conferida sozinha (ao abrir, depois do conserto). */
function limiteConferir() {
  return estado.perfil.modoLeve ? 800_000 : 4_000_000;
}

/** Guarda o diagnóstico (do worker) e mostra o aviso e as marcas. */
function definirDiagnostico(d) {
  const c = estado.conserto;
  Object.assign(c, { diag: d || null, valido: !!d, previa: null, ver: null, avisoFechado: false, fora: [] });
  mostrarMarcasDoConserto();
  renderizarPainelConsertar();
}

/** A peça mudou: a conferência não vale mais (as marcas saem). */
function invalidarConserto() {
  const c = estado.conserto;
  if (c.previa) sairDaPrevia();
  if (c.diag) c.valido = false;
  c.ver = null;
  // o mapa de espessura era da peça de antes (quem mudou a peça redesenha a tela)
  c.mapa = null;
  visualizador.limparMarcas();
}

/** O mapa de espessura está na tela? */
function mapaLigado() {
  const mp = estado.conserto.mapa;
  return !!(mp && mp.ligado && estado.malha && mp.valores.length === estado.malha.posicoes.length / 3);
}

/** Cores do mapa para os pontos da tela (guardadas enquanto a tela é a mesma). */
function coresDoMapaNaTela() {
  const mp = estado.conserto.mapa;
  const m = estado.malha, t = estado.tela;
  const pos = t && t.posicoes ? t.posicoes : m.posicoes;
  if (mp.cores && mp.paraTela === t && mp.cores.length === pos.length) return mp.cores;
  const origem = t && t.posicoes ? t.origem : null;
  if (!origem && pos.length !== m.posicoes.length) return null;
  mp.cores = coresDoMapa(mp.valores, pos.length / 3, origem);
  mp.paraTela = t;
  return mp.cores;
}

/** Liga (calcula no worker, na malha completa) ou desliga o mapa de espessura. */
async function alternarMapaDeEspessura(ligar = !mapaLigado()) {
  const c = estado.conserto;
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!ligar) {
    if (c.mapa) c.mapa.ligado = false;
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
    mostrarDestaque();
    renderizarPainelConsertar();
    return null;
  }
  if (c.previa) sairDaPrevia();
  if (!c.mapa || c.mapa.valores.length !== m.posicoes.length / 3) {
    estado.ocupado = true;
    atualizarBotoes();
    mostrarProgresso('Medindo a espessura…', 0);
    estado.malha = null;
    try {
      const r = await executar('espessura', { malha: m }, transferiveis(m), mostrarProgresso);
      estado.malha = r.malha;
      if (r.erro) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        avisar(`Não consegui medir a espessura: ${r.erro}`, 'erro', 8000);
        return null;
      }
      c.mapa = { ligado: false, valores: r.valores, resumo: r.resumo, cores: null, paraTela: null };
    } catch (erro) {
      console.error(erro);
      if (!estado.malha) {
        avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
        visualizador.limpar();
        estado.tela = null;
      }
      return null;
    } finally {
      estado.ocupado = false;
      esconderProgresso();
      atualizarPaineis();
      atualizarMedidor();
    }
  }
  c.mapa.ligado = true;
  if (!coresDoMapaNaTela()) {
    c.mapa.ligado = false;
    avisar('Não deu para mostrar o mapa nesta peça.', 'erro');
  }
  mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
  mostrarDestaque();
  renderizarPainelConsertar();
  return c.mapa.resumo;
}

/** Marcas na tela: os problemas (ou só os do item "ver"), ou o que o conserto mudou (prévia). */
function mostrarMarcasDoConserto() {
  const c = estado.conserto;
  if (c.previa && c.vendo === 'depois') {
    const { novos, virados } = c.previa.mudou;
    visualizador.mostrarMarcas({
      triangulos: [{ pos: virados, cor: CORES_MARCAS.virados }, { pos: novos, cor: CORES_MARCAS.novos }],
    });
    return;
  }
  const d = c.diag;
  if (!d || !c.valido || (!c.marcas && !c.ver && !c.previa)) {
    visualizador.limparMarcas();
    return;
  }
  // sem "ver": todas as marcas dos itens marcados para consertar (os cruzamentos só no "ver")
  const tipos = new Set();
  if (c.ver) for (const t of MARCAS_DO_ITEM[c.ver] || []) tipos.add(t);
  else {
    for (const [item, lista] of Object.entries(MARCAS_DO_ITEM)) {
      if (item === 'cruzamentos' || c.itens[item] === false) continue;
      for (const t of lista) tipos.add(t);
    }
  }
  const linhas = [], triangulos = [], pontos = [];
  for (const t of tipos) {
    const pos = d.marcas[t];
    if (!pos || !pos.length) continue;
    const x = { pos, cor: CORES_MARCAS[t] };
    if (t === 'furos' || t === 'furosGrandes' || t === 'leques') linhas.push(x);
    else if (t === 'cruzamentos') pontos.push(x);
    else triangulos.push(x);
  }
  visualizador.mostrarMarcas({ linhas, triangulos, pontos });
}

/** Caixa das marcas de um item (para enquadrar no "ver"). */
function caixaDasMarcas(item) {
  const d = estado.conserto.diag;
  if (!d) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of MARCAS_DO_ITEM[item] || []) {
    const a = d.marcas[t];
    if (!a) continue;
    for (let i = 0; i + 2 < a.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        if (a[i + e] < min[e]) min[e] = a[i + e];
        if (a[i + e] > max[e]) max[e] = a[i + e];
      }
    }
  }
  if (!Number.isFinite(min[0])) return null;
  // um furo pequeno sozinho: enquadra com folga em volta
  const lado = Math.max(...max.map((x, e) => x - min[e]));
  const folga = Math.max(0, 8 - lado) / 2;
  return { min: min.map((x) => x - folga), max: max.map((x) => x + folga) };
}

/** "ver": só as marcas de um item, enquadradas (tocar de novo volta a mostrar todas). */
function verItemDoConserto(item) {
  const c = estado.conserto;
  c.ver = c.ver === item ? null : item;
  mostrarMarcasDoConserto();
  renderizarPainelConsertar();
  if (c.ver) {
    const cx = caixaDasMarcas(item);
    if (cx) {
      if (modoGaveta()) paineis.fechar();
      visualizador.enquadrarCaixa(cx.min, cx.max, { animar: true });
    }
  }
}

/** Mostra a seção Consertar (abre a gaveta no tablet/celular). */
function abrirSecaoConsertar() {
  const sec = $('sec-consertar');
  if (modoGaveta() && !$('painel-ferramentas').classList.contains('aberto')) paineis.abrir('painel-ferramentas');
  if (sec) sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/** Confere a malha agora (no worker; a malha vai e volta sem cópia). */
async function conferirMalhaAgora() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (estado.conserto.previa) sairDaPrevia();
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso('Conferindo a malha…', 0);
  estado.malha = null;
  try {
    const r = await executar('diagnosticar', { malha: m, itens: { ...ITENS_PADRAO } }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (!estado.tela || !estado.tela.posicoes) {
      mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
      mostrarDestaque();
    }
    if (r.erro) {
      avisar(`Não consegui conferir a malha: ${r.erro}`, 'erro', 8000);
      return null;
    }
    definirDiagnostico(r.diagnostico);
    if (!temProblemaImportante(r.diagnostico)) avisar('Malha ok: fechada, sem furos nem faces viradas.', 'ok', 4000);
    return r.diagnostico;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Os parâmetros do conserto (os mesmos na prévia e na receita). */
function paramsDoConserto() {
  const c = estado.conserto;
  return { itens: { ...c.itens }, espessura: c.espessura, lado: c.lado, fora: [...c.fora] };
}

/** "Consertar tudo": faz o conserto numa cópia e mostra o antes e o depois. Nada muda ainda. */
async function previaConserto() {
  const c = estado.conserto;
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!Object.values(c.itens).some(Boolean)) {
    avisar('Marque pelo menos um item para consertar.', 'aviso');
    return null;
  }
  if (c.previa) sairDaPrevia();
  if (estado.corte.ativo) sairDoCorte();
  if (estado.medida.ativo) ligarMedida(false);
  if (mapaLigado()) c.mapa.ligado = false; // o "antes" mostra a peça como ela é
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso('Consertando (prévia)…', 0);
  estado.malha = null;
  try {
    const r = await executar('previa-conserto', { malha: m, ...paramsDoConserto(), limiteTela: estado.perfil.limiteTela }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) {
      if (!estado.tela || !estado.tela.posicoes) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        mostrarDestaque();
      }
      avisar(`Não deu para consertar: ${r.erro}`, 'erro', 8000);
      return null;
    }
    c.previa = r.previa;
    c.ver = null;
    if (modoGaveta()) paineis.fechar();
    mostrarLadoDoConserto('depois');
    return r.previa.info;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Na prévia: mostra a peça como está ('antes') ou consertada ('depois'). */
function mostrarLadoDoConserto(lado) {
  const c = estado.conserto;
  if (!c.previa || !estado.malha) return;
  c.vendo = lado;
  if (lado === 'depois') {
    const p = c.previa;
    const mf = { ...estado.malha, ...p.estrutura };
    const t = p.tela;
    visualizador.limparSelecao();
    visualizador.limparCaixasPecas();
    visualizador.definirLayout({ placas: mf.placas ? mf.placas.length : 1, espacoDaPlaca: noEspacoDaPlaca(mf) });
    visualizador.mostrar({ posicoes: t.posicoes, indices: t.indices, detalhe: t.detalhe || null, cores: t.cores || null }, p.caixa, aparenciaDe(mf, t));
  } else {
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
  }
  mostrarMarcasDoConserto();
  renderizarPainelConsertar();
}

/** Sai da prévia sem mudar nada (a peça de antes volta para a tela). */
function sairDaPrevia() {
  const c = estado.conserto;
  if (!c.previa) return;
  const estavaDepois = c.vendo === 'depois';
  c.previa = null;
  c.vendo = 'depois';
  if (estavaDepois && estado.malha) {
    mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
    mostrarDestaque();
  }
  mostrarMarcasDoConserto();
}

function cancelarConserto() {
  sairDaPrevia();
  atualizarPaineis();
}

/** Aplica o conserto (o mesmo da prévia) de verdade: entra no histórico, com ponto de restauração. */
async function aplicarConserto() {
  const c = estado.conserto;
  if (!c.previa || estado.ocupado) return null;
  if (c.previa.receita) return aplicarOperacaoDaPrevia();
  const params = paramsDoConserto();
  const resumo = resumoDaReceita(c.diag, params.itens);
  sairDaPrevia();
  const r = await executarPesada('consertar', { ...params, resumo }, 'Consertando a malha…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para consertar: ${r.erro}`, 'erro', 8000);
    return r;
  }
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 10000);
  const ok = estado.conserto.diag && estado.conserto.valido && !temProblemaImportante(estado.conserto.diag);
  avisar(ok ? `Malha consertada (${segundos(r.segundos)} s). Desfazer volta como era.` : `Conserto aplicado (${segundos(r.segundos)} s). Ainda há pontos para ver.`, ok ? 'ok' : 'aviso', 6000);
  return r;
}

// --- conserto forte (etapa 1.11c) ------------------------------------------------

/** Parâmetros do conserto forte (os mesmos na prévia e na receita). */
function paramsDoForte() {
  const f = estado.conserto.forte;
  return { modo: f.modo, resolucao: f.resolucao, cores: f.cores ? 'auto' : false };
}

/** Quanto o refazer por voxels deve levar neste aparelho (guardado enquanto a peça é a mesma). */
function estimativaDoForte() {
  const c = estado.conserto, m = estado.malha;
  if (!m || c.forte.modo !== 'voxels') return null;
  const chave = `${m.indices.length}:${m.posicoes.length}:${m.objetos.length}:${c.forte.resolucao}:${estado.versaoTela}`;
  if (!c.estimativa || c.estimativa.chave !== chave) {
    const e = estimarFundir(m, c.forte.resolucao);
    // o teste rápido dá ~1,5 ms num PC comum; aparelho mais lento leva mais
    const fator = Math.max(1, ((estado.capacidade && estado.capacidade.testeMs) || 1.5) / 1.5);
    c.estimativa = { chave, segundos: e.segundos * fator };
  }
  return c.estimativa;
}

/**
 * Prévia de uma operação do conserto forte: roda numa cópia (no worker) e mostra o
 * antes e o depois. receita = { tipo, params, texto }. Nada muda ainda.
 */
async function previaOperacao(receita) {
  const c = estado.conserto;
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (c.previa) sairDaPrevia();
  if (estado.corte.ativo) sairDoCorte();
  if (estado.medida.ativo) ligarMedida(false);
  if (mapaLigado()) c.mapa.ligado = false;
  estado.ocupado = true;
  atualizarBotoes();
  mostrarProgresso(receita.texto, 0);
  estado.malha = null;
  try {
    const r = await executar('previa-operacao', { malha: m, receita, limiteTela: estado.perfil.limiteTela }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    if (r.erro) {
      if (!estado.tela || !estado.tela.posicoes) {
        mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
        mostrarDestaque();
      }
      avisar(`Não deu: ${r.erro}`, 'erro', 10000);
      return null;
    }
    c.previa = r.previa;
    c.ver = null;
    if (modoGaveta()) paineis.fechar();
    mostrarLadoDoConserto('depois');
    return r.previa.info;
  } catch (erro) {
    console.error(erro);
    if (!estado.malha) {
      avisar('O modelo se perdeu no processo. Abra o arquivo de novo.', 'erro', 0);
      visualizador.limpar();
      estado.tela = null;
    }
    return null;
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

/** Tem seleção (não vazia) para o "Só na seleção" do alisar? */
function temSelecaoParaAlisar() {
  return !!(estado.malha && estado.sel.mascara && !sel.vazia(estado.sel.mascara));
}

/** Prévia do alisar a superfície (1.11c2), com os valores da seção Consertar. */
function previaAlisar() {
  const a = estado.conserto.alisar;
  const params = { intensidade: a.intensidade, limite: a.limite, quina: a.quina };
  if (a.selecao && temSelecaoParaAlisar()) params.selecao = sel.compactar(estado.sel.mascara);
  return previaOperacao({ tipo: 'alisar', params, texto: 'Alisando (prévia)…' });
}

function previaForte() {
  const p = paramsDoForte();
  return previaOperacao({ tipo: 'fundir', params: p, texto: p.modo === 'voxels' ? 'Refazendo a malha (prévia)…' : 'Fundindo (prévia)…' });
}

/** Aplica de verdade a operação da prévia (entra no histórico, com ponto de restauração). */
async function aplicarOperacaoDaPrevia() {
  const { receita } = estado.conserto.previa;
  sairDaPrevia();
  const texto = receita.texto.replace(' (prévia)', '');
  const r = await executarPesada(receita.tipo, receita.params, texto);
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu: ${r.erro}`, 'erro', 10000);
    return r;
  }
  for (const a of r.info.avisos || []) avisar(a, 'aviso', 12000);
  avisar(`Pronto (${segundos(r.segundos)} s). Desfazer volta como era.`, 'ok', 6000);
  return r;
}

function renderizarPainelConsertar() {
  const dados = {
    temModelo: !!estado.malha,
    conserto: estado.conserto,
    ocupado: estado.ocupado,
    grande: !!estado.malha && estado.malha.indices.length / 3 > limiteConferir(),
    estimativa: estimativaDoForte(),
    temSelecao: temSelecaoParaAlisar(),
  };
  renderizarConsertar($('conteudo-consertar'), dados);
  renderizarAvisoMalha($('aviso-malha'), dados);
  document.body.classList.toggle('com-previa-conserto', !!estado.conserto.previa);
}

function ligarConsertar() {
  const tratar = (e) => {
    const b = e.target.closest('[data-conserto], [data-conserto-ver], [data-conserto-vendo]');
    if (!b || b.disabled) return;
    if (b.dataset.consertoVer) return verItemDoConserto(b.dataset.consertoVer);
    if (b.dataset.consertoVendo) return mostrarLadoDoConserto(b.dataset.consertoVendo);
    switch (b.dataset.conserto) {
      case 'conferir': return conferirMalhaAgora();
      case 'previa': return previaConserto();
      case 'aplicar': return aplicarConserto();
      case 'cancelar': return cancelarConserto();
      case 'mapa': return alternarMapaDeEspessura();
      case 'previa-forte': return previaForte();
      case 'previa-alisar': return previaAlisar();
      case 'ver-tudo':
        estado.conserto.marcas = true;
        estado.conserto.ver = null;
        mostrarMarcasDoConserto();
        abrirSecaoConsertar();
        return renderizarPainelConsertar();
      case 'fechar-aviso':
        estado.conserto.avisoFechado = true;
        return renderizarPainelConsertar();
      default:
    }
  };
  $('conteudo-consertar').addEventListener('click', tratar);
  $('aviso-malha').addEventListener('click', tratar);
  // a intensidade aparece enquanto arrasta (o valor só vale no "change")
  $('conteudo-consertar').addEventListener('input', (e) => {
    if (e.target.dataset.alisarCampo !== 'intensidade') return;
    const o = document.getElementById('alisar-intensidade-valor');
    if (o) o.textContent = e.target.value;
  });
  $('conteudo-consertar').addEventListener('change', (e) => {
    const x = e.target;
    const c = estado.conserto;
    if (x.dataset.consertoItem) {
      c.itens[x.dataset.consertoItem] = x.checked;
      mostrarMarcasDoConserto();
      renderizarPainelConsertar();
    } else if (x.dataset.consertoPeca !== undefined) {
      const io = Number(x.dataset.consertoPeca);
      c.fora = x.checked ? c.fora.filter((i) => i !== io) : [...new Set([...c.fora, io])];
      renderizarPainelConsertar();
    } else if (x.dataset.consertoCampo === 'espessura') {
      const v = Number(String(x.value).replace(',', '.'));
      if (v >= 0.4 && v <= 5) c.espessura = Math.round(v * 100) / 100;
      else avisar('A espessura das folhas vai de 0,4 a 5 mm.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.consertoCampo === 'lado') {
      c.lado = x.value;
    } else if (x.dataset.forteCampo === 'modo') {
      c.forte.modo = x.value === 'voxels' ? 'voxels' : 'auto';
      renderizarPainelConsertar();
    } else if (x.dataset.forteCampo === 'resolucao') {
      const v = Number(String(x.value).replace(',', '.'));
      if (v >= RESOLUCAO_MIN && v <= RESOLUCAO_MAX) c.forte.resolucao = Math.round(v * 100) / 100;
      else avisar('A resolução vai de 0,1 a 0,3 mm.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.forteCampo === 'cores') {
      c.forte.cores = x.checked;
    } else if (x.dataset.alisarCampo) {
      const a = c.alisar, campo = x.dataset.alisarCampo;
      const v = Number(String(x.value).replace(',', '.'));
      if (campo === 'selecao') a.selecao = x.checked;
      else if (campo === 'intensidade' && v >= 1 && v <= 10) a.intensidade = Math.round(v);
      else if (campo === 'limite' && v >= LIMITE_ALISAR_MIN && v <= LIMITE_ALISAR_MAX) a.limite = Math.round(v * 100) / 100;
      else if (campo === 'quina' && v >= 10 && v <= 90) a.quina = Math.round(v);
      else if (campo === 'limite') avisar('O quanto anda vai de 0,02 a 0,5 mm.', 'aviso');
      else if (campo === 'quina') avisar('O ângulo das quinas vai de 10° a 90°.', 'aviso');
      renderizarPainelConsertar();
    } else if (x.dataset.conserto === 'marcas') {
      c.marcas = x.checked;
      c.ver = null;
      mostrarMarcasDoConserto();
      renderizarPainelConsertar();
    }
  });
}

// --- peças (etapa 1.10a) ---------------------------------------------------------

/** Liga ou desliga o modo Peças (o toque escolhe a peça inteira, arrastar move). */
function ligarModoPecas(ligar = true) {
  const p = estado.pecas;
  if (ligar && !estado.malha) return;
  if (ligar && estado.corte.ativo) sairDoCorte();
  if (ligar && estado.medida.ativo) ligarMedida(false);
  p.ativo = !!ligar;
  if (!p.ativo) p.deitar = false;
  visualizador.modoLaco(!p.ativo && !estado.corte.ativo && estado.sel.opcoes.ferramenta === 'laco');
  if (p.ativo && !p.escolhidas.length) avisar('Peças: toque numa peça para escolher e arraste para mover.', 'info', 3000);
  mostrarPecasNaTela();
  renderizarPainelPecas();
  renderizarPainelSelecao();
}

/** Índices válidos da escolha (o modelo pode ter mudado: desfazer, excluir…). */
function escolhaValida() {
  const m = estado.malha;
  const p = estado.pecas;
  if (!m) { p.escolhidas = []; return p.escolhidas; }
  p.escolhidas = p.escolhidas.filter((io) => io >= 0 && io < m.objetos.length);
  return p.escolhidas;
}

function escolherPecas(lista) {
  const m = estado.malha;
  if (!m) return;
  estado.pecas.escolhidas = [...new Set(lista)].filter((io) => io >= 0 && io < m.objetos.length).sort((a, b) => a - b);
  mostrarPecasNaTela();
  renderizarPainelPecas();
}

function escolherTodas() {
  if (!estado.malha) return;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  escolherPecas(estado.malha.objetos.map((_, i) => i));
}

/** Parte (índice em todasAsPartes) de cada faixa da malha da tela. */
function faixasDaTela() {
  const m = estado.malha, t = estado.tela;
  if (t && t.faixas) return t.faixas;
  return t && !t.faixas ? null : faixasDasPartes(m);
}

/** Peça embaixo do ponto da tela: { objeto, ponto } ou null. Usa a malha da tela (mais leve). */
function objetoNoPonto(x, y) {
  const m = estado.malha;
  if (!m) return null;
  const { origem, direcao } = visualizador.raio(x, y);
  const faixas = faixasDaTela();
  const tela = telaParaMostrar();
  if (faixas && tela !== m) {
    const a = sel.raioNaMalha({ posicoes: tela.posicoes, indices: tela.indices }, origem, direcao, ocultosNaTela(faixas, tela.indices.length / 3));
    if (!a) return null;
    const partes = todasAsPartes(m);
    for (let k = 0; k < faixas.length; k++) {
      const f = faixas[k];
      if (a.triangulo >= f.primeiroTriangulo && a.triangulo < f.primeiroTriangulo + f.numTriangulos) {
        const parte = partes[f.parte ?? k];
        return parte ? { objeto: parte.indiceObjeto, ponto: a.ponto } : null;
      }
    }
    return null;
  }
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  return a ? { objeto: objetoDoTriangulo(a.triangulo), ponto: a.ponto } : null;
}

/** Toque rápido no modo Peças: fora das peças, solta a escolha. */
function tocarNasPecas(t) {
  if (performance.now() - estado.pecas.pressionou < 600) return;
  if (objetoNoPonto(t.x, t.y)) return;
  if (!estado.pecas.somar && !t.shift) escolherPecas([]);
}

/** Quanto as peças sem posição (STL/OBJ) andam quando forem para a placa (para os números da tela). */
function deslocamentoVirtual() {
  const plano = estado.malha ? planoParaPlaca(estado.malha) : null;
  return plano ? { d: plano.d, sem: new Set(plano.sem) } : null;
}

/** Caixa das peças como elas ficam no espaço da placa. */
function caixaVirtual(objetos) {
  const m = estado.malha;
  const v = deslocamentoVirtual();
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const io of objetos) {
    const c = caixaDoObjeto(m, io);
    const d = v && v.sem.has(io) ? v.d : [0, 0, 0];
    for (let e = 0; e < 3; e++) {
      min[e] = Math.min(min[e], c.min[e] + d[e]);
      max[e] = Math.max(max[e], c.max[e] + d[e]);
    }
  }
  return Number.isFinite(min[0]) ? { min, max } : null;
}

/** Posição da escolha: centro X/Y (mm, da borda da placa) e Z de baixo, e a placa. */
function posicaoDaEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length) return null;
  const c = caixaVirtual(lista);
  if (!c) return null;
  const cx = (c.min[0] + c.max[0]) / 2, cy = (c.min[1] + c.max[1]) / 2;
  let placa = placaNoPonto(m, cx, cy);
  if (placa < 0) placa = Math.max(0, m.placas.findIndex((pl) => pl.objetos.includes(lista[0])));
  const o = origemPlaca(placa, m.placas.length);
  return { x: cx - o[0], y: cy - o[1], z: c.min[2], placa, caixa: c };
}

/** Avisos da mesa (guardados até o modelo mudar). */
function avisosDaMesa() {
  const m = estado.malha;
  if (!m) return [];
  const chave = `${estado.historico.versao}|${estado.historico.posicao}|${estado.versaoTela}|${m.objetos.length}|${m.indices.length}`;
  const c = estado.pecas.cache;
  if (c && c.chave === chave && c.malha === m) return c.avisos;
  const avisos = avisosDasPecas(m);
  estado.pecas.cache = { chave, malha: m, avisos };
  return avisos;
}

function nomeDaEscolha(lista = estado.pecas.escolhidas) {
  const m = estado.malha;
  if (lista.length === 1) return m.objetos[lista[0]].nome;
  return lista.length === m.objetos.length ? 'todas as peças' : `${lista.length} peças`;
}

/**
 * Aplica uma transformação na escolha (entra no histórico).
 * T: uma para todas; ou matrizes: uma por peça (na ordem da escolha).
 */
function transformarEscolha(acao, { T = null, matrizes = null, objetos = null, extra = {} } = {}) {
  const m = estado.malha;
  const lista = objetos || escolhaValida();
  if (!m || estado.ocupado || !lista.length) return false;
  try {
    aplicarOperacao('transformar', { acao, objetos: [...lista], ...(matrizes ? { matrizes } : { matriz: T }), nome: nomeDaEscolha(lista), ...extra });
  } catch (erro) {
    avisar(erro.message, 'aviso', 6000);
    return false;
  }
  return true;
}

function moverEscolha(d, acao = 'mover') {
  if (!d || (!d[0] && !d[1] && !d[2])) return false;
  return transformarEscolha(acao, { T: translacao(d) });
}

/** Campo X, Y ou Z: leva a escolha para essa posição (mm, como o painel mostra). */
function definirPosicao(eixo, v) {
  const p = posicaoDaEscolha();
  if (!p || !Number.isFinite(v)) return false;
  const atual = { x: p.x, y: p.y, z: p.z }[eixo];
  const k = { x: 0, y: 1, z: 2 }[eixo];
  const d = [0, 0, 0];
  d[k] = Math.round((v - atual) * 1000) / 1000;
  if (Math.abs(d[k]) < 1e-4) return false;
  return moverEscolha(d, 'posicao');
}

function centralizarEscolha() {
  const p = posicaoDaEscolha();
  if (!p) return false;
  const d = [IMPRESSORA.mesaX / 2 - p.x, IMPRESSORA.mesaY / 2 - p.y, 0];
  if (Math.abs(d[0]) < 1e-4 && Math.abs(d[1]) < 1e-4) {
    avisar('Já está no centro da placa.', 'info', 2000);
    return false;
  }
  return moverEscolha(d, 'centralizar');
}

function baixarEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length) return false;
  const v = deslocamentoVirtual();
  const matrizes = lista.map((io) => {
    const c = caixaDoObjeto(m, io);
    const z = c.min[2] + (v && v.sem.has(io) ? v.d[2] : 0);
    return translacao([0, 0, -z]);
  });
  if (matrizes.every((T) => Math.abs(T[11]) < 1e-4)) {
    avisar('Já está apoiada na mesa.', 'info', 2000);
    return false;
  }
  return transformarEscolha('baixar', { matrizes });
}

// --- girar, tamanho, espelhar e deitar (etapa 1.10b) -------------------------------

const MARGEM_CABER = 2; // mm de folga da borda da mesa ao "Caber na mesa"

/**
 * A mesma transformação "em volta de um ponto" nas duas coordenadas: virtual (como a
 * operação vê, já no espaço da placa) e real (como a tela mostra agora). ponto(c) diz
 * qual ponto da caixa usar (centro, centro de baixo). noChao: a parte de baixo
 * continua na mesma altura (como o Bambu faz ao girar).
 */
function emVoltaDaEscolha(lista, fazer, ponto, { noChao = true, chao = null } = {}) {
  const m = estado.malha;
  const real = caixaDosObjetos(m, lista);
  const virt = caixaVirtual(lista);
  const dz = virt.min[2] - real.min[2];
  let Treal = fazer(ponto(real));
  let Tvirt = fazer(ponto(virt));
  if (noChao || chao != null) {
    const depois = caixaDepoisDe(m, lista, Treal);
    const alvo = chao != null ? chao - dz : real.min[2];
    const sobe = alvo - depois.min[2];
    Treal = compor3mf(Treal, translacao([0, 0, sobe]));
    Tvirt = compor3mf(Tvirt, translacao([0, 0, sobe]));
  }
  return { Treal, Tvirt, real, virt };
}

const centroDe = (c) => [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
const baseDe = (c) => [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]];

function girarEscolha(eixo, graus) {
  const lista = escolhaValida();
  const g = Math.round(Number(graus) * 1000) / 1000;
  if (!lista.length || !Number.isFinite(g) || Math.abs(g % 360) < 1e-6) return false;
  const { Tvirt } = emVoltaDaEscolha(lista, (c) => rotacao(eixo, g, c), centroDe);
  return transformarEscolha('girar', { T: Tvirt, extra: { eixo, graus: g } });
}

function espelharEscolha(eixo) {
  const lista = escolhaValida();
  if (!lista.length) return false;
  const { Tvirt } = emVoltaDaEscolha(lista, (c) => espelho(eixo, c), centroDe);
  return transformarEscolha('espelhar', { T: Tvirt, extra: { eixo } });
}

/** Tamanho: fatores [fx, fy, fz] (1 = igual). Juntas: o conjunto em volta do centro de baixo; senão cada uma. */
function escalarEscolha(fatores, acao = 'tamanho') {
  const m = estado.malha;
  const lista = escolhaValida();
  const f = fatores.map(Number);
  if (!m || !lista.length || f.some((x) => !(x > 0) || !Number.isFinite(x))) return false;
  if (f.every((x) => Math.abs(x - 1) < 1e-9)) return false;
  const pequeno = caixaVirtual(lista);
  if ([0, 1, 2].some((e) => (pequeno.max[e] - pequeno.min[e]) * f[e] < 0.1)) {
    avisar('Pequeno demais: a peça ficaria com menos de 0,1 mm.', 'aviso', 4000);
    return false;
  }
  const extra = { fatores: f.map((x) => Math.round(x * 1e6) / 1e6) };
  if (estado.pecas.juntas || lista.length === 1) {
    const { Tvirt } = emVoltaDaEscolha(lista, (c) => escala(f, c), baseDe, { noChao: false });
    return transformarEscolha(acao, { T: Tvirt, extra });
  }
  const matrizes = lista.map((io) => emVoltaDaEscolha([io], (c) => escala(f, c), baseDe, { noChao: false }).Tvirt);
  return transformarEscolha(acao, { matrizes, extra });
}

/** Medida da escolha num eixo (mm, campos L/P/A). Com a proporção, as outras acompanham. */
function definirMedida(eixo, mm) {
  const lista = escolhaValida();
  if (!lista.length || !(mm > 0)) return false;
  const c = caixaVirtual(lista);
  const k = { x: 0, y: 1, z: 2 }[eixo];
  const atual = c.max[k] - c.min[k];
  if (!(atual > 0)) return false;
  const f = mm / atual;
  return escalarEscolha(estado.pecas.proporcao ? [f, f, f] : [0, 1, 2].map((e) => (e === k ? f : 1)));
}

/** 100 %: cada peça volta ao tamanho do arquivo (tira a escala guardada na posição dela, mantém o giro). */
function tamanhoDoArquivo() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!lista.length) return false;
  const lineares = lista.map((io) => (m.objetos[io].matriz ? semEscala(m.objetos[io].matriz) : [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  const igual = (L) => L.every((v, k) => Math.abs(v - [1, 0, 0, 0, 1, 0, 0, 0, 1][k]) < 1e-6);
  if (lineares.every(igual)) { avisar('Já está no tamanho do arquivo.', 'info', 2500); return false; }
  const emVolta = (L, c) => {
    const T = [...L, 0, 0, 0];
    const q = [c[0] * L[0] + c[1] * L[3] + c[2] * L[6], c[0] * L[1] + c[1] * L[4] + c[2] * L[7], c[0] * L[2] + c[1] * L[5] + c[2] * L[8]];
    T[9] = c[0] - q[0]; T[10] = c[1] - q[1]; T[11] = c[2] - q[2];
    return T;
  };
  const matrizes = lista.map((io, k) => emVoltaDaEscolha([io], (c) => emVolta(lineares[k], c), baseDe, { noChao: false }).Tvirt);
  return transformarEscolha('tamanho', { matrizes, extra: { fatores: [1, 1, 1], arquivo: true } });
}

/** Fator para caber na mesa da impressora (≤ 1), ou 1 se já cabe. */
function fatorParaCaber(c) {
  const t = [0, 1, 2].map((e) => c.max[e] - c.min[e]);
  return Math.min(1, (IMPRESSORA.mesaX - 2 * MARGEM_CABER) / t[0], (IMPRESSORA.mesaY - 2 * MARGEM_CABER) / t[1], IMPRESSORA.alturaMax / t[2]);
}

function caberNaMesa() {
  const lista = escolhaValida();
  if (!lista.length) return false;
  const c = caixaVirtual(lista);
  const f = fatorParaCaber(c);
  if (f >= 1 - 1e-9) {
    avisar('Já cabe na mesa.', 'info', 2500);
    return false;
  }
  const juntas = estado.pecas.juntas;
  estado.pecas.juntas = true; // caber é sempre o conjunto
  const ok = escalarEscolha([f, f, f], 'caber');
  estado.pecas.juntas = juntas;
  if (ok) {
    // e vai para o centro da placa, para não sobrar pedaço para fora
    const p = posicaoDaEscolha();
    if (p) moverEscolha([IMPRESSORA.mesaX / 2 - p.x, IMPRESSORA.mesaY / 2 - p.y, 0], 'centralizar');
  }
  return ok;
}

/** Deitar pela face: a face embaixo do ponteiro vira para baixo e a peça fica apoiada na mesa. */
function deitarNoPonto(x, y) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return false;
  const io = objetoDoTriangulo(a.triangulo);
  if (io == null) return false;
  const n = normalDoTriangulo(a.triangulo);
  escolherPecas([io]);
  const { Tvirt } = emVoltaDaEscolha([io], (c) => deitarNaFace(n, c), centroDe, { chao: 0 });
  return transformarEscolha('deitar', { T: Tvirt, objetos: [io] });
}

function ligarDeitar(sim = !estado.pecas.deitar) {
  if (sim && !estado.pecas.ativo) ligarModoPecas(true);
  estado.pecas.deitar = !!sim;
  if (sim) avisar('Deitar pela face: toque na face da peça que vai ficar para baixo.', 'info', 3500);
  renderizarPainelPecas();
}

function ligarArgolas(sim = !estado.pecas.argolas) {
  if (sim && !estado.pecas.ativo) ligarModoPecas(true);
  estado.pecas.argolas = !!sim;
  mostrarPecasNaTela();
  renderizarPainelPecas();
}

/** Gramas estimados da escolha (guardados até o modelo ou a escolha mudar). */
function gramasDaEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length) return null;
  const chave = `${estado.historico.versao}|${estado.historico.posicao}|${m.indices.length}|${lista.join(',')}`;
  const g = estado.pecas.gramas;
  if (g && g.chave === chave && g.malha === m) return g;
  const { volume, area } = volumeEArea(m, lista);
  estado.pecas.gramas = { chave, malha: m, volume, area, gramas: estimarGramas(volume, area) };
  return estado.pecas.gramas;
}

/** Prévia ao vivo (régua de giro e de tamanho): guarda a tela das peças escolhidas. */
let previaRegua = null;
let baseRegua = null; // medidas tiradas antes da prévia
function previaDaEscolha() {
  if (previaRegua) return previaRegua;
  const m = estado.malha;
  const partes = todasAsPartes(m);
  const dentro = new Set(estado.pecas.escolhidas);
  const daEscolha = (f, k) => { const pt = partes[f.parte ?? k]; return pt && dentro.has(pt.indiceObjeto); };
  const faixas = (faixasDaTela() || []).filter(daEscolha);
  const det = estado.tela && estado.tela.detalhe ? estado.tela.detalhe.faixas.filter(daEscolha) : [];
  previaRegua = visualizador.prepararPrevia(faixas, det);
  return previaRegua;
}
function soltarPreviaRegua() {
  if (previaRegua) visualizador.restaurarPrevia(previaRegua);
  previaRegua = null;
  baseRegua = null;
}

/** Mostra na tela a transformação T (coordenadas da tela), mantendo a parte de baixo no lugar. */
function mostrarPrevia(previa, T, zAntes = null) {
  const z = visualizador.aplicarPrevia(previa, T);
  if (zAntes != null && Number.isFinite(z) && Math.abs(z - zAntes) > 1e-6) visualizador.aplicarPrevia(previa, compor3mf(T, translacao([0, 0, zAntes - z])));
}

async function duplicarEscolha(copias = estado.pecas.copias, objetos = null) {
  const m = estado.malha;
  const lista = objetos || escolhaValida();
  if (!m || !lista.length || estado.ocupado) return null;
  const n = Math.min(MAX_COPIAS, Math.max(1, Math.round(copias) || 1));
  const antes = m.objetos.length;
  const r = await executarPesada('pecas', { acao: 'duplicar', objetos: [...lista], copias: n, nome: nomeDaEscolha(lista) }, 'Duplicando…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para duplicar: ${r.erro}`, 'erro', 8000);
    return r;
  }
  // as cópias ficam escolhidas (prontas para arrastar)
  const depois = estado.malha.objetos.length;
  estado.pecas.escolhidas = Array.from({ length: depois - antes }, (_, i) => antes + i);
  if (!estado.pecas.ativo) ligarModoPecas(true);
  mostrarPecasNaTela();
  renderizarPainelPecas();
  for (const a of r.info.avisos || []) avisar(a, 'info', 5000);
  avisar(`${depois - antes === 1 ? 'Uma cópia pronta' : `${depois - antes} cópias prontas`}.`, 'ok', 2500);
  return r;
}

async function excluirEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length || estado.ocupado) return null;
  if (lista.length >= m.objetos.length) {
    avisar('Não dá para excluir todas as peças: fica pelo menos uma.', 'aviso', 4000);
    return null;
  }
  const nome = nomeDaEscolha(lista);
  const r = await executarPesada('pecas', { acao: 'excluir', objetos: [...lista], nome }, 'Excluindo…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para excluir: ${r.erro}`, 'erro', 8000);
    return r;
  }
  estado.pecas.escolhidas = [];
  estado.pecas.copiadas = null; // os números das peças mudaram
  mostrarPecasNaTela();
  renderizarPainelPecas();
  avisar(`${nome[0].toUpperCase()}${nome.slice(1)} excluída${lista.length > 1 ? 's' : ''}. Ctrl+Z (ou Desfazer) traz de volta.`, 'ok', 3500);
  return r;
}

function copiarEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return false;
  estado.pecas.copiadas = { objetos: [...lista], n: estado.malha.objetos.length };
  avisar(`${lista.length === 1 ? 'Peça copiada' : `${lista.length} peças copiadas`}. Ctrl+V (ou Colar) cola.`, 'ok', 2500);
  renderizarPainelPecas();
  return true;
}

function podeColar() {
  const c = estado.pecas.copiadas, m = estado.malha;
  return !!(c && m && c.objetos.every((io) => io < m.objetos.length));
}

function colarPecas() {
  if (!podeColar()) return null;
  return duplicarEscolha(1, estado.pecas.copiadas.objetos);
}

function renomearEscolha(nome) {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || lista.length !== 1) return false;
  const limpo = limparNome(nome);
  const io = lista[0];
  if (!limpo || limpo === m.objetos[io].nome) return false;
  try {
    aplicarOperacao('renomear', { objeto: io, nome: limpo, antes: m.objetos[io].nome });
  } catch (erro) {
    avisar(erro.message, 'aviso', 5000);
    return false;
  }
  return true;
}

/** Caixas na tela: as escolhidas (laranja) e, no modo Peças, as que saem da mesa (vermelho). */
function mostrarPecasNaTela() {
  const m = estado.malha;
  if (!m) { visualizador.limparCaixasPecas(); return; }
  const lista = escolhaValida();
  const fora = new Set();
  if (estado.pecas.ativo) for (const a of avisosDaMesa()) if (a.tipo === 'fora' || a.tipo === 'alta') fora.add(a.objeto);
  const caixas = [];
  for (const io of lista) caixas.push({ ...caixaDoObjeto(m, io), aviso: fora.has(io) });
  if (estado.pecas.ativo) for (const io of fora) if (!lista.includes(io)) caixas.push({ ...caixaDoObjeto(m, io), aviso: true });
  if (caixas.length) visualizador.mostrarCaixasPecas(caixas);
  else visualizador.limparCaixasPecas();
  if (estado.pecas.ativo && estado.pecas.argolas && lista.length) {
    const c = caixaDosObjetos(m, lista);
    const t = [0, 1, 2].map((e) => c.max[e] - c.min[e]);
    visualizador.mostrarArgolas(centroDe(c), Math.max(4, Math.hypot(...t) * 0.55));
  } else visualizador.limparArgolas();
}

function dadosPecas() {
  const m = estado.malha;
  const lista = escolhaValida();
  const pos = m && lista.length ? posicaoDaEscolha() : null;
  return {
    temModelo: !!m,
    ativo: estado.pecas.ativo,
    somar: estado.pecas.somar,
    escolhidas: m ? lista.map((io) => ({ io, nome: m.objetos[io].nome })) : [],
    total: m ? m.objetos.length : 0,
    caixa: pos ? pos.caixa : null,
    posicao: pos,
    passo: estado.pecas.passo,
    copias: estado.pecas.copias,
    avisos: m ? avisosDaMesa() : [],
    podeColar: podeColar(),
    giroEixo: estado.pecas.giroEixo,
    graus: estado.pecas.graus,
    argolas: estado.pecas.argolas,
    deitar: estado.pecas.deitar,
    proporcao: estado.pecas.proporcao,
    juntas: estado.pecas.juntas,
    gramas: m && lista.length ? gramasDaEscolha() : null,
    ocultos: estado.ocultos.size,
    grandeDemais: pos && fatorParaCaber(pos.caixa) < 1 - 1e-9
      ? `Com esse tamanho (${[0, 1, 2].map((e) => (pos.caixa.max[e] - pos.caixa.min[e]).toLocaleString('pt-BR', { maximumFractionDigits: 1 })).join(' × ')} mm), passa da mesa da ${IMPRESSORA.nome.replace('Bambu Lab ', '')} (${IMPRESSORA.mesaX} × ${IMPRESSORA.mesaY} × ${IMPRESSORA.alturaMax} mm).`
      : '',
  };
}

function renderizarPainelPecas() {
  const el = $('conteudo-pecas');
  const d = dadosPecas();
  // não redesenha enquanto a pessoa digita num campo do painel
  const foco = document.activeElement;
  if (!(el.contains(foco) && foco.tagName === 'INPUT' && (foco.type === 'number' || foco.type === 'text'))) renderizarPecas(el, d);
  renderizarBarraPecas($('barra-pecas'), d);
}

function ligarPecas() {
  const el = $('conteudo-pecas');
  const barra = $('barra-pecas');
  const clique = (e) => {
    const b = e.target.closest('[data-pecas-modo], [data-pecas-todas], [data-pecas-nenhuma], [data-pecas-somar], [data-pecas-mover], [data-pecas-passo], [data-pecas-centralizar], [data-pecas-baixar], [data-pecas-duplicar], [data-pecas-copiar], [data-pecas-colar], [data-pecas-excluir], [data-pecas-giro-eixo], [data-pecas-girar], [data-pecas-escala], [data-pecas-caber], [data-pecas-deitar], [data-pecas-espelhar], [data-pecas-juntas], [data-pecas-juntar], [data-pecas-separar], [data-pecas-esconder], [data-pecas-mostrar], [data-pecas-arrumar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.pecasModo !== undefined) {
      if (!estado.pecas.ativo && modoGaveta()) paineis.fechar();
      ligarModoPecas(!estado.pecas.ativo);
    } else if (d.pecasTodas !== undefined) escolherTodas();
    else if (d.pecasNenhuma !== undefined) escolherPecas([]);
    else if (d.pecasSomar !== undefined) { estado.pecas.somar = !estado.pecas.somar; renderizarPainelPecas(); }
    else if (d.pecasMover) {
      const [dx, dy] = d.pecasMover.split(',').map(Number);
      const passo = e.shiftKey ? 0.1 : estado.pecas.passo;
      moverEscolha([dx * passo, dy * passo, 0]);
    } else if (d.pecasPasso) { estado.pecas.passo = Number(d.pecasPasso); renderizarPainelPecas(); }
    else if (d.pecasCentralizar !== undefined) centralizarEscolha();
    else if (d.pecasBaixar !== undefined) baixarEscolha();
    else if (d.pecasDuplicar !== undefined) duplicarEscolha();
    else if (d.pecasCopiar !== undefined) copiarEscolha();
    else if (d.pecasColar !== undefined) colarPecas();
    else if (d.pecasExcluir !== undefined) excluirEscolha();
    else if (d.pecasGiroEixo) { estado.pecas.giroEixo = d.pecasGiroEixo; renderizarPainelPecas(); }
    else if (d.pecasGirar) {
      const eixo = b.closest('#barra-pecas') ? 'z' : estado.pecas.giroEixo;
      const g = d.pecasGirar === 'campo' ? estado.pecas.graus : Number(d.pecasGirar);
      girarEscolha(eixo, g);
    } else if (d.pecasEscala) {
      const v = Number(d.pecasEscala);
      if (v === 100) tamanhoDoArquivo();
      else escalarEscolha([v / 100, v / 100, v / 100]);
    } else if (d.pecasCaber !== undefined) caberNaMesa();
    else if (d.pecasDeitar !== undefined) {
      if (!estado.pecas.deitar && modoGaveta()) paineis.fechar();
      ligarDeitar();
    } else if (d.pecasEspelhar) espelharEscolha(d.pecasEspelhar);
    else if (d.pecasJuntas) { estado.pecas.juntas = d.pecasJuntas === 'juntas'; renderizarPainelPecas(); }
    else if (d.pecasJuntar !== undefined) juntarEscolha();
    else if (d.pecasSeparar !== undefined) separarEscolha();
    else if (d.pecasEsconder !== undefined) esconderEscolha();
    else if (d.pecasMostrar !== undefined) mostrarTodas();
    else if (d.pecasArrumar !== undefined) arrumarPlacas(d.pecasArrumar === 'todas' ? null : placaDaVista());
  };
  el.addEventListener('click', clique);
  barra.addEventListener('click', clique);
  el.addEventListener('change', (e) => {
    const id = e.target.id, v = numero(e.target.value);
    if (id === 'pecas-x' || id === 'pecas-y' || id === 'pecas-z') {
      e.target.blur();
      if (!definirPosicao(id.slice(-1), v)) renderizarPainelPecas();
    } else if (id === 'pecas-copias') estado.pecas.copias = Math.min(MAX_COPIAS, Math.max(1, Math.round(v) || 1));
    else if (id === 'pecas-graus') estado.pecas.graus = Number.isFinite(v) ? v : estado.pecas.graus;
    else if (id === 'pecas-giro') {
      soltarPreviaRegua();
      if (v) girarEscolha(estado.pecas.giroEixo, v);
      else renderizarPainelPecas();
    } else if (id === 'pecas-escala') {
      soltarPreviaRegua();
      if (v && v !== 100) escalarEscolha([v / 100, v / 100, v / 100]);
      else renderizarPainelPecas();
    } else if (id === 'pecas-pct') {
      e.target.blur();
      if (!(v > 0 && escalarEscolha([v / 100, v / 100, v / 100]))) renderizarPainelPecas();
    } else if (/^pecas-mm-[xyz]$/.test(id)) {
      e.target.blur();
      if (!definirMedida(id.slice(-1), v)) renderizarPainelPecas();
    } else if (id === 'pecas-proporcao') estado.pecas.proporcao = e.target.checked;
    else if (id === 'pecas-argolas') ligarArgolas(e.target.checked);
    else if (id === 'pecas-somar') { estado.pecas.somar = e.target.checked; renderizarPainelPecas(); }
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && /^pecas-([xyz]|mm-[xyz]|pct|graus)$/.test(e.target.id)) e.target.blur(); // o "change" faz o resto
  });
  // réguas de giro e de tamanho: prévia ao vivo (a operação vem ao soltar).
  // As medidas são tiradas ANTES da prévia: a tela pode usar as posições da própria malha.
  el.addEventListener('input', (e) => {
    const id = e.target.id, v = Number(e.target.value);
    if (id !== 'pecas-giro' && id !== 'pecas-escala') return;
    const lista = escolhaValida();
    if (!lista.length) return;
    if (!previaRegua) {
      const real = caixaDosObjetos(estado.malha, lista);
      baseRegua = { real, virt: caixaVirtual(lista), gramas: gramasDaEscolha() };
    }
    const b = baseRegua;
    if (id === 'pecas-giro') {
      $('pecas-giro-valor').textContent = `${v}°`;
      mostrarPrevia(previaDaEscolha(), rotacao(estado.pecas.giroEixo, v, centroDe(b.real)), b.real.min[2]);
    } else {
      $('pecas-escala-valor').textContent = `${v} %`;
      const f = v / 100;
      const gr = b.gramas;
      const novo = gr ? estimarGramas(gr.volume * f ** 3, gr.area * f ** 2) : 0;
      const t = [0, 1, 2].map((k) => (b.virt.max[k] - b.virt.min[k]) * f);
      const passa = t[0] > IMPRESSORA.mesaX || t[1] > IMPRESSORA.mesaY || t[2] > IMPRESSORA.alturaMax;
      const el2 = $('pecas-escala-gramas');
      el2.textContent = `${t.map((x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 0 })).join(' × ')} mm · ≈ ${novo < 10 ? novo.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : Math.round(novo).toLocaleString('pt-BR')} g${passa ? ' · passa da mesa!' : ''}`;
      el2.classList.toggle('perigo', passa);
      mostrarPrevia(previaDaEscolha(), escala([f, f, f], baseDe(b.real)));
    }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const campo = $('pecas-nome');
    if (!campo) return;
    campo.blur();
    if (!renomearEscolha(campo.value)) renderizarPainelPecas();
  });

  // Na área 3D, no modo Peças (mouse, dedo ou S Pen):
  //   arrastar a peça: ela anda no plano da altura tocada;
  //   arrastar uma argola: gira em volta daquele eixo (de 15 em 15°; Shift = livre);
  //   um dedo na peça + o segundo dedo torcendo: gira na mesa (eixo Z);
  //   "Deitar pela face" ligado: o toque escolhe a face que vai para baixo.
  const area = $('area-3d');
  const canvas = visualizador.renderer.domElement;
  let arrasto = null;
  const previaDoArrasto = () => {
    const m = estado.malha;
    const partes = todasAsPartes(m);
    const dentro = new Set(estado.pecas.escolhidas);
    const daEscolha = (f, k) => { const pt = partes[f.parte ?? k]; return pt && dentro.has(pt.indiceObjeto); };
    const faixas = (faixasDaTela() || []).filter(daEscolha);
    const det = estado.tela && estado.tela.detalhe ? estado.tela.detalhe.faixas.filter(daEscolha) : [];
    return visualizador.prepararPrevia(faixas, det);
  };
  const cancelar = () => {
    if (!arrasto) return;
    visualizador.restaurarPrevia(arrasto.previa);
    arrasto = null;
    visualizador.controles.enabled = true;
  };
  /** O ponto da tela está perto (px) da caixa da escolha na tela? */
  const pertoDaEscolha = (x, y, folga) => {
    const lista = escolhaValida();
    if (!lista.length) return false;
    const c = caixaDosObjetos(estado.malha, lista);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const q = visualizador.pontoParaTela([k & 1 ? c.max[0] : c.min[0], k & 2 ? c.max[1] : c.min[1], k & 4 ? c.max[2] : c.min[2]]);
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
    }
    return x >= x0 - folga && x <= x1 + folga && y >= y0 - folga && y <= y1 + folga;
  };
  const anguloTela = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const voltaGraus = (r) => {
    let g = (r * 180) / Math.PI;
    while (g > 180) g -= 360;
    while (g < -180) g += 360;
    return g;
  };
  area.addEventListener('pointerdown', (e) => {
    const p = estado.pecas;
    if (arrasto && e.pointerId !== arrasto.id) {
      // segundo dedo: com o primeiro arrastando uma peça e este perto dela, torcer gira na mesa
      if (arrasto.tipo === 'mover' && e.pointerType === 'touch' && pertoDaEscolha(e.clientX, e.clientY, 60)) {
        visualizador.restaurarPrevia(arrasto.previa);
        const um = arrasto.ultimo || [arrasto.x, arrasto.y];
        const lista = escolhaValida();
        const real = caixaDosObjetos(estado.malha, lista);
        arrasto = {
          tipo: 'torcer', id: arrasto.id, id2: e.pointerId, p1: um, p2: [e.clientX, e.clientY],
          a0: anguloTela(um, [e.clientX, e.clientY]), graus: 0, previa: previaDoArrasto(), centro: centroDe(real), zAntes: real.min[2],
        };
        return;
      }
      cancelar(); // senão: pinça e dois dedos mexem na vista
      return;
    }
    if (!p.ativo || !estado.malha || estado.ocupado || e.target !== canvas || e.button !== 0 || !e.isPrimary || e.ctrlKey || e.metaKey) return;
    // argola de girar
    const eixo = p.argolas ? visualizador.pegarArgola(e.clientX, e.clientY, e.pointerType === 'touch' ? 22 : 12) : null;
    if (eixo) {
      const lista = escolhaValida();
      const real = caixaDosObjetos(estado.malha, lista);
      const centro = centroDe(real);
      const ct = visualizador.pontoParaTela(centro);
      p.pressionou = performance.now();
      arrasto = { tipo: 'argola', id: e.pointerId, eixo, centro, ct, a0: anguloTela(ct, [e.clientX, e.clientY]), graus: 0, previa: previaDoArrasto(), zAntes: real.min[2], lado: visualizador.ladoDoEixo(eixo) };
      visualizador.controles.enabled = false;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
      return;
    }
    // deitar pela face
    if (p.deitar) {
      if (!objetoNoPonto(e.clientX, e.clientY)) return;
      p.pressionou = performance.now();
      deitarNoPonto(e.clientX, e.clientY);
      visualizador.controles.enabled = false;
      arrasto = { tipo: 'so', id: e.pointerId };
      return;
    }
    const acerto = objetoNoPonto(e.clientX, e.clientY);
    if (!acerto || acerto.objeto == null) return;
    p.pressionou = performance.now();
    const io = acerto.objeto;
    const lista = escolhaValida();
    const somar = p.somar || e.shiftKey;
    if (somar && lista.includes(io)) {
      // tirar da escolha (sem arrastar)
      escolherPecas(lista.filter((x) => x !== io));
      visualizador.controles.enabled = false;
      arrasto = { tipo: 'so', id: e.pointerId };
      return;
    }
    if (!lista.includes(io)) escolherPecas(somar ? [...lista, io] : [io]);
    arrasto = { tipo: 'mover', id: e.pointerId, x: e.clientX, y: e.clientY, altura: acerto.ponto[2], inicio: null, previa: null, d: [0, 0] };
    visualizador.controles.enabled = false;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  }, true);
  area.addEventListener('pointermove', (e) => {
    if (!arrasto || arrasto.tipo === 'so') return;
    const a = arrasto;
    if (a.tipo === 'torcer') {
      if (e.pointerId === a.id) a.p1 = [e.clientX, e.clientY];
      else if (e.pointerId === a.id2) a.p2 = [e.clientX, e.clientY];
      else return;
      const bruto = voltaGraus(anguloTela(a.p1, a.p2) - a.a0) * -visualizador.ladoDoEixo('z');
      a.graus = Math.round(bruto / 5) * 5;
      mostrarPrevia(a.previa, rotacao('z', a.graus, a.centro), a.zAntes);
      estado.pecas.pressionou = performance.now();
      return;
    }
    if (e.pointerId !== a.id) return;
    if (a.tipo === 'argola') {
      const bruto = voltaGraus(anguloTela(a.ct, [e.clientX, e.clientY]) - a.a0) * -a.lado;
      a.graus = e.shiftKey ? Math.round(bruto) : Math.round(bruto / 15) * 15;
      mostrarPrevia(a.previa, rotacao(a.eixo, a.graus, a.centro), a.zAntes);
      estado.pecas.pressionou = performance.now();
      return;
    }
    a.ultimo = [e.clientX, e.clientY];
    if (!a.inicio) {
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 4) return;
      a.inicio = visualizador.pontoNoChao(a.x, a.y, a.altura);
      if (!a.inicio) return;
      a.previa = previaDoArrasto();
    }
    const q = visualizador.pontoNoChao(e.clientX, e.clientY, a.altura);
    if (!q) return;
    const passo = 0.1;
    a.d = [Math.round((q[0] - a.inicio[0]) / passo) * passo, Math.round((q[1] - a.inicio[1]) / passo) * passo];
    visualizador.aplicarPrevia(a.previa, translacao([a.d[0], a.d[1], 0]));
    estado.pecas.pressionou = performance.now();
  }, true);
  const soltar = (e) => {
    if (!arrasto || (e.pointerId !== arrasto.id && e.pointerId !== arrasto.id2)) return;
    const a = arrasto;
    arrasto = null;
    visualizador.controles.enabled = true;
    estado.pecas.pressionou = performance.now();
    if (a.tipo === 'so') return;
    visualizador.restaurarPrevia(a.previa);
    if (e.type !== 'pointerup') return;
    if (a.tipo === 'argola' || a.tipo === 'torcer') {
      if (a.graus) girarEscolha(a.tipo === 'torcer' ? 'z' : a.eixo, a.graus);
    } else if (a.inicio && (Math.abs(a.d[0]) >= 0.05 || Math.abs(a.d[1]) >= 0.05)) {
      moverEscolha([Math.round(a.d[0] * 100) / 100, Math.round(a.d[1] * 100) / 100, 0]);
    }
  };
  area.addEventListener('pointerup', soltar, true);
  area.addEventListener('pointercancel', soltar, true);
}

// --- organizar: juntar, separar, esconder, adicionar, placas e medir (etapa 1.10c) --

async function juntarEscolha() {
  const lista = escolhaValida();
  if (lista.length < 2) {
    avisar('Escolha duas ou mais peças para juntar (Shift ou ＋ soma).', 'info', 3500);
    return null;
  }
  const r = await executarPesada('organizar', { acao: 'juntar', objetos: [...lista], nome: nomeDaEscolha(lista) }, 'Juntando…');
  if (r && r.erro) avisar(`Não deu para juntar: ${r.erro}`, 'erro', 8000);
  else if (r) {
    escolherPecas([r.info.objeto]);
    avisar('Juntas num objeto só: cada uma virou uma parte, com o filamento dela.', 'ok', 3500);
  }
  return r;
}

async function separarEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return null;
  const antes = estado.malha.objetos.length;
  const r = await executarPesada('organizar', { acao: 'separar', objetos: [...lista], nome: nomeDaEscolha(lista) }, 'Separando…');
  if (r && r.erro) avisar(r.erro, 'aviso', 6000);
  else if (r) avisar(`Separado: ${estado.malha.objetos.length - antes + lista.length} peças.`, 'ok', 3000);
  return r;
}

/** Triângulos (da malha completa) das peças escondidas, ou null. */
let cacheOcultos = null;
function ocultosNaMalha() {
  const m = estado.malha;
  if (!m || !estado.ocultos.size) return null;
  const chave = `${[...estado.ocultos].join(',')}|${m.indices.length}`;
  if (cacheOcultos && cacheOcultos.chave === chave && cacheOcultos.malha === m) return cacheOcultos.mascara;
  const mascara = new Uint8Array(m.indices.length / 3);
  for (const io of estado.ocultos) {
    const o = m.objetos[io];
    if (o) mascara.fill(1, o.primeiroTriangulo, o.primeiroTriangulo + o.numTriangulos);
  }
  cacheOcultos = { chave, malha: m, mascara };
  return mascara;
}

/** O mesmo para a malha da tela (pelas faixas). */
function ocultosNaTela(faixas, n) {
  if (!estado.ocultos.size) return null;
  const partes = todasAsPartes(estado.malha);
  const mascara = new Uint8Array(n);
  faixas.forEach((f, k) => {
    const pt = partes[f.parte ?? k];
    if (pt && estado.ocultos.has(pt.indiceObjeto)) mascara.fill(1, f.primeiroTriangulo, f.primeiroTriangulo + f.numTriangulos);
  });
  return mascara;
}

function aplicarOcultos() {
  estado.pecas.escolhidas = estado.pecas.escolhidas.filter((io) => !estado.ocultos.has(io));
  recolorir();
  mostrarPecasNaTela();
  atualizarPaineis();
}

function alternarOculto(io) {
  if (!estado.malha || !estado.malha.objetos[io]) return;
  if (estado.ocultos.has(io)) estado.ocultos.delete(io);
  else {
    if (estado.ocultos.size + 1 >= estado.malha.objetos.length) {
      avisar('Fica pelo menos uma peça à mostra.', 'info', 3000);
      return;
    }
    estado.ocultos.add(io);
  }
  aplicarOcultos();
}

function esconderEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return;
  if (estado.ocultos.size + lista.length >= estado.malha.objetos.length) {
    avisar('Fica pelo menos uma peça à mostra.', 'info', 3000);
    return;
  }
  for (const io of lista) estado.ocultos.add(io);
  aplicarOcultos();
  avisar(`${lista.length === 1 ? 'Peça escondida' : `${lista.length} peças escondidas`} (só na tela: continua no 3MF). "Mostrar todas" traz de volta.`, 'info', 4000);
}

function mostrarTodas() {
  if (!estado.ocultos.size) return;
  estado.ocultos.clear();
  aplicarOcultos();
}

/** Placa que a câmera está olhando (para "Arrumar a placa" do menu). */
function placaDaVista() {
  const m = estado.malha;
  if (!m) return 0;
  const lista = escolhaValida();
  if (lista.length) {
    const ip = m.placas.findIndex((pl) => pl.objetos.includes(lista[0]));
    if (ip >= 0) return ip;
  }
  const alvo = visualizador.controles.target;
  let melhor = 0, d = Infinity;
  m.placas.forEach((_, i) => {
    const c = visualizador.centroDaPlaca(i);
    const x = Math.hypot(c.x - alvo.x, c.y - alvo.y);
    if (x < d) { d = x; melhor = i; }
  });
  return melhor;
}

function arrumarPlacas(ip = null) {
  if (!estado.malha) return false;
  const n = estado.malha.placas.length;
  const ok = aplicarPlacas({ acao: 'arrumar', placa: ip });
  if (ok && estado.malha.placas.length > n) avisar(`Não coube tudo: ${estado.malha.placas.length - n === 1 ? 'uma placa nova foi criada' : `${estado.malha.placas.length - n} placas novas foram criadas`}.`, 'info', 5000);
  return ok;
}

async function nomearPlaca(ip) {
  const pl = estado.malha && estado.malha.placas[ip];
  if (!pl) return;
  const nome = await perguntarNome(pl.nome || '', { titulo: `Nome da placa ${ip + 1}`, rotulo: 'Nome (vai para o Bambu Studio)', botao: 'Usar', vazio: true });
  if (nome == null || nome === (pl.nome || '')) return;
  aplicarPlacas({ acao: 'nome', placa: ip, nome });
}

function escolherAdicionar() {
  if (!estado.malha || estado.ocupado) return;
  $('entrada-adicionar').click();
}

/** Adicionar outro modelo ao projeto (o arquivo fica guardado no navegador e no .lyke). */
async function adicionarModelo(arquivo) {
  if (!estado.malha || estado.ocupado || !arquivo) return null;
  const ext = extensao(arquivo.name);
  if (!FORMATOS.includes(ext)) {
    avisar(`"${arquivo.name}" não é um modelo que dá para adicionar (STL, OBJ, 3MF, GLB, glTF, PLY ou .zip com eles).`, 'erro', 6000);
    return null;
  }
  let chave;
  try {
    chave = await projetos.guardarArquivo(arquivo);
  } catch (erro) {
    avisar(`Não deu para guardar "${arquivo.name}" no navegador: ${erro.message}`, 'erro', 8000);
    return null;
  }
  const antes = estado.malha.objetos.length;
  const r = await executarPesada('adicionar', { chave, nome: arquivo.name }, `Adicionando "${arquivo.name}"…`, { [chave]: arquivo });
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para adicionar "${arquivo.name}": ${r.erro}`, 'erro', 8000);
    return r;
  }
  const novos = Array.from({ length: estado.malha.objetos.length - antes }, (_, i) => antes + i);
  if (!estado.pecas.ativo) ligarModoPecas(true);
  escolherPecas(novos);
  const c = caixaDosObjetos(estado.malha, novos);
  visualizador.enquadrarCaixa(c.min, c.max, { animar: true });
  for (const a of r.info.avisos || []) avisar(a, 'info', 5000);
  avisar(`"${arquivo.name}" adicionado (${novos.length} peça${novos.length === 1 ? '' : 's'}), já escolhido para você mover.`, 'ok', 4000);
  agendarSalvamento();
  return r;
}

// régua de medir: dois toques na peça dão a distância (e quanto em X, Y e Z)
function ligarMedida(sim = true) {
  const md = estado.medida;
  if (sim && !estado.malha) return;
  if (sim && estado.corte.ativo) sairDoCorte();
  if (sim && estado.pecas.ativo) ligarModoPecas(false);
  md.ativo = !!sim;
  md.pontos = [];
  visualizador.limparMedida();
  visualizador.modoLaco(!md.ativo && !estado.corte.ativo && !estado.pecas.ativo && estado.sel.opcoes.ferramenta === 'laco');
  renderizarBarraMedida();
  renderizarPainelSelecao();
  document.querySelectorAll('[data-acao="medir"]').forEach((b) => { b.classList.toggle('ativa', md.ativo); b.setAttribute('aria-pressed', String(md.ativo)); });
}

function medirNoPonto({ x, y }) {
  const m = estado.malha, md = estado.medida;
  if (!m || !md.ativo) return null;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return null;
  if (md.pontos.length >= 2) md.pontos = [];
  md.pontos.push(a.ponto);
  visualizador.mostrarMedida(md.pontos);
  renderizarBarraMedida();
  return medidaAtual();
}

function medidaAtual() {
  const p = estado.medida.pontos;
  if (p.length < 2) return null;
  const d = [0, 1, 2].map((e) => Math.abs(p[1][e] - p[0][e]));
  return { distancia: Math.hypot(...d), dx: d[0], dy: d[1], dz: d[2] };
}

function renderizarBarraMedida() {
  const el = $('barra-medida');
  const md = estado.medida;
  if (!md.ativo || !estado.malha) { el.hidden = true; return; }
  el.hidden = false;
  const r = medidaAtual();
  const f = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const texto = r
    ? `<strong>${f(r.distancia)} mm</strong> <span class="nota">X ${f(r.dx)} · Y ${f(r.dy)} · Z ${f(r.dz)}</span>`
    : (md.pontos.length ? 'Toque no 2º ponto' : 'Medir: toque no 1º ponto');
  el.innerHTML = `<span class="conta-sel" id="medida-texto"${r ? ` data-mm="${r.distancia.toFixed(3)}"` : ''}>${texto}</span>
    <button type="button" class="chip-sel" data-medida-sair aria-label="Parar de medir" title="Parar de medir (Esc)">✕</button>`;
}

// --- corte (etapa 1.7) ------------------------------------------------------------

const EIXO_VETOR = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const numero = (v) => Number(String(v).replace(',', '.'));
const limitar = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));

function renderizarPainelCorte() {
  const dados = {
    corte: estado.corte,
    objetos: estado.malha ? estado.malha.objetos.map((o) => o.nome) : [],
    temModelo: !!estado.malha,
  };
  const el = $('conteudo-corte');
  // não redesenha enquanto a pessoa digita o comando
  const foco = document.activeElement;
  if (!(el.contains(foco) && foco.type === 'text')) renderizarCorte(el, dados);
  renderizarBarraCorte($('barra-corte'), dados);
  if (estado.corte.ativo) $('barra-selecao').hidden = true;
}

/** Caixa da peça a cortar (ou de todas). */
function caixaAlvoCorte() {
  const c = estado.corte;
  return corte.caixaDeObjetos(estado.malha, c.objeto == null ? null : [c.objeto]);
}

function objetoDoTriangulo(t) {
  const os = estado.malha.objetos;
  for (let i = 0; i < os.length; i++) if (t >= os[i].primeiroTriangulo && t < os[i].primeiroTriangulo + os[i].numTriangulos) return i;
  return null;
}

function normalDoTriangulo(t) {
  const p = estado.malha.posicoes, idx = estado.malha.indices;
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
  try { return corte.normalizar([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); } catch { return [0, 0, 1]; }
}

function ligarModoCorte(modo = 'plano') {
  const c = estado.corte;
  if (!estado.malha) return;
  if (estado.pecas.ativo) ligarModoPecas(false);
  if (estado.medida.ativo) ligarMedida(false);
  c.ativo = true;
  c.modo = modo;
  visualizador.modoLaco(false);
  if (modo === 'pe') prepararPe();
  else if (!c.plano && !c.planos) avisar('Corte: toque na peça onde quer cortar.', 'info', 3000);
  atualizarPreviaCorte();
  renderizarPainelSelecao();
}

function sairDoCorte() {
  const c = estado.corte;
  Object.assign(c, { ativo: false, plano: null, planos: null, apoio: null, secao: null, avisos: [], faixa: null, textoComando: '' });
  visualizador.limparCorte();
  visualizador.modoLaco(estado.sel.opcoes.ferramenta === 'laco');
  renderizarPainelCorte();
  renderizarPainelSelecao();
}

/** O modelo mudou (corte, desfazer, abrir): o plano e o objeto não valem mais. */
function corteDepoisDeMudarModelo(novo) {
  const c = estado.corte;
  Object.assign(c, { plano: null, planos: null, apoio: null, secao: null, avisos: [], objeto: null, faixa: null, textoComando: '' });
  if (novo) c.ativo = false;
  visualizador.limparCorte();
  if (!c.ativo) visualizador.modoLaco(estado.sel.opcoes.ferramenta === 'laco');
}

/** Toque na peça no modo corte: põe o plano ali (ou escolhe a peça do pôr de pé). */
function tocarNoCorte({ x, y }) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  const { origem, direcao } = visualizador.raio(x, y);
  const acerto = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!acerto) return false;
  const c = estado.corte;
  c.objeto = objetoDoTriangulo(acerto.triangulo);
  if (c.modo === 'pe') {
    analisarPe();
    return true;
  }
  c.normalFace = normalDoTriangulo(acerto.triangulo);
  let normal = EIXO_VETOR[c.eixo];
  if (c.eixo === 'face') normal = c.normalFace;
  else if (c.eixo === 'livre') normal = c.plano ? c.plano.normal : (c.eixo = 'z', EIXO_VETOR.z);
  c.plano = { origem: acerto.ponto, normal: [...normal] };
  c.planos = null;
  c.textoComando = '';
  atualizarPreviaCorte();
  return true;
}

function mudarEixoCorte(e) {
  const c = estado.corte;
  if (!c.ativo) ligarModoCorte('plano');
  if (e === 'face' && !c.normalFace) {
    avisar('Toque na peça: o plano se alinha com a face tocada.', 'info', 3500);
    c.eixo = 'face';
    renderizarPainelCorte();
    return;
  }
  c.eixo = e;
  if (c.plano) c.plano = { ...c.plano, normal: [...(e === 'face' ? c.normalFace : EIXO_VETOR[e])] };
  atualizarPreviaCorte();
}

/** Gira o plano 90° (Z → X → Y → Z; inclinado: em volta do eixo de pé). */
function girarCorte() {
  const c = estado.corte;
  if (!c.plano) return;
  const ordem = { z: 'x', x: 'y', y: 'z' };
  if (ordem[c.eixo]) { mudarEixoCorte(ordem[c.eixo]); return; }
  const n = c.plano.normal;
  const e = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const nova = corte.normalizar([n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]);
  c.plano = { ...c.plano, normal: nova };
  c.eixo = corte.eixoDaNormal(nova) || 'livre';
  atualizarPreviaCorte();
}

function moverPlano(mm, { painel = true, agendar = false } = {}) {
  const c = estado.corte;
  if (!c.plano || !Number.isFinite(mm)) return;
  const n = corte.normalizar(c.plano.normal);
  const o = c.plano.origem;
  c.plano = { ...c.plano, origem: [o[0] + n[0] * mm, o[1] + n[1] * mm, o[2] + n[2] * mm] };
  if (agendar) agendarPreviaCorte(painel); else atualizarPreviaCorte({ painel });
}

function definirValorCorte(v, opcoes = {}) {
  if (!Number.isFinite(v)) return;
  moverPlano(v - estado.corte.valor, opcoes);
}

function mudarOpcaoCorte(novas) {
  Object.assign(estado.corte.opcoes, novas);
  const { corteManual, ...guardar } = estado.corte.opcoes;
  armazenamento.gravar('preferencias', 'opcoesCorte', guardar).catch(() => {});
  renderizarPainelCorte();
}

let previaPendente = 0, previaComPainel = false;
function agendarPreviaCorte(painel = true) {
  previaComPainel = previaComPainel || painel;
  if (previaPendente) return;
  previaPendente = requestAnimationFrame(() => {
    previaPendente = 0;
    const p = previaComPainel;
    previaComPainel = false;
    atualizarPreviaCorte({ painel: p });
  });
}

/** Mostra o plano, o contorno do corte e os avisos (prévia ao vivo, na malha completa). */
function atualizarPreviaCorte({ painel = true } = {}) {
  const c = estado.corte, m = estado.malha;
  if (!c.ativo || !m) {
    visualizador.limparCorte();
    if (painel) renderizarPainelCorte();
    return;
  }
  const cx = caixaAlvoCorte() || corte.caixaDeObjetos(m, null);
  if (!cx) return;
  const tamanho = Math.hypot(...cx.tamanho) * 1.1;
  const objetos = c.objeto == null ? null : [c.objeto];
  if (c.modo === 'pe') {
    const a = c.apoio;
    if (a) visualizador.mostrarCorte({ planos: [{ origem: a.origem, normal: a.normal }], centro: cx.centro, tamanho, segmentos: a.contorno });
    else visualizador.limparCorte();
  } else if (c.planos && c.planos.length) {
    let total = 0;
    const secoes = c.planos.map((pl) => { const s = corte.secao(m, pl, { objetos }); total += s.segmentos.length; return s; });
    const segs = new Float32Array(total);
    let k = 0;
    for (const s of secoes) { segs.set(s.segmentos, k); k += s.segmentos.length; }
    c.secao = null;
    c.avisos = [...new Set(secoes.flatMap((s) => corte.avisosDaSecao(s)))];
    visualizador.mostrarCorte({ planos: c.planos, centro: cx.centro, tamanho, segmentos: segs });
  } else if (c.plano) {
    const s = corte.secao(m, c.plano, { objetos });
    c.secao = s;
    c.avisos = corte.avisosDaSecao(s);
    const n = corte.normalizar(c.plano.normal);
    const dot = (p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
    const base = dot(cx.min);
    c.valor = dot(c.plano.origem) - base;
    let lo = Infinity, hi = -Infinity;
    for (const x of [cx.min[0], cx.max[0]]) for (const y of [cx.min[1], cx.max[1]]) for (const z of [cx.min[2], cx.max[2]]) {
      const d = dot([x, y, z]) - base;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    c.faixa = [lo, hi];
    visualizador.mostrarCorte({ planos: [c.plano], centro: cx.centro, tamanho, segmentos: s.segmentos });
  } else {
    c.secao = null;
    c.avisos = [];
    visualizador.limparCorte();
  }
  if (painel) renderizarPainelCorte();
  else {
    renderizarBarraCorte($('barra-corte'), { corte: c, objetos: [], temModelo: true });
    const campo = $('corte-valor');
    if (campo && document.activeElement !== campo) campo.value = String(Math.round(c.valor * 100) / 100);
    const info = $('info-corte');
    if (info && c.secao) info.textContent = c.secao.cruzados.length ? `Seção: ${(c.secao.area / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} cm² · ${c.secao.contornos} contorno${c.secao.contornos === 1 ? '' : 's'}` : 'O plano está fora da peça.';
  }
}

/** Cortar com o plano (ou os planos do comando). Devolve o resumo ou null. */
async function cortarAgora() {
  const c = estado.corte, m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (!c.ativo || c.modo !== 'plano') {
    ligarModoCorte('plano');
    return null;
  }
  const planos = c.planos && c.planos.length ? c.planos : c.plano ? [c.plano] : null;
  if (!planos) {
    avisar('Toque na peça para pôr o plano de corte.', 'aviso');
    return null;
  }
  if (c.plano && c.secao && !c.secao.cruzados.length) {
    avisar('O plano está fora da peça: mova para dentro dela.', 'aviso');
    return null;
  }
  const o = c.opcoes;
  const cx = caixaAlvoCorte();
  const onde = c.planos && c.planos.length ? c.textoComando : nomeDoPlano(c.plano, cx);
  const params = {
    planos: planos.map((p) => ({ origem: [...p.origem], normal: [...p.normal] })),
    objetos: c.objeto == null ? null : [c.objeto],
    posicao: o.posicao === 'no-lugar' ? 'no-lugar' : 'deitada',
    pino: o.pino ? { diametro: o.pinoDiametro, comprimento: o.pinoComprimento, quantos: o.pinoQuantos === 'auto' ? 'auto' : Number(o.pinoQuantos), folga: o.folga } : null,
    nome: c.objeto == null ? onde : `${m.objetos[c.objeto].nome} ${onde}`,
  };
  const r = await executarPesada('cortar', params, planos.length > 1 ? `Cortando em ${planos.length} planos…` : 'Cortando…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não consegui cortar: ${r.erro}`, 'erro', 0);
    return null;
  }
  const info = r.info;
  const pinos = info.pinos ? ` e ${info.pinos} pino${info.pinos === 1 ? '' : 's'}` : '';
  avisar(`Cortado em ${segundos(r.segundos)} s: ${info.pecas.length} parte${info.pecas.length === 1 ? '' : 's'}${pinos}${params.posicao === 'deitada' ? ', deitadas pela face cortada' : ''}. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of info.avisos || []) avisar(a, 'aviso', 9000);
  renderizarPainelCorte();
  return info;
}

function aplicarComandoCorte(texto) {
  const m = estado.malha;
  if (!m) return null;
  const c = estado.corte;
  c.comando = String(texto || '');
  if (c.objeto == null && m.objetos.length > 1) {
    if (!c.ativo) ligarModoCorte('plano');
    avisar('Escolha a peça (toque nela, ou em "Peça") e use o comando de novo.', 'aviso', 6000);
    renderizarPainelCorte();
    return null;
  }
  if (c.objeto == null) c.objeto = 0;
  const r = corte.interpretarComando(c.comando, caixaAlvoCorte());
  if (r.erro) {
    avisar(r.erro, 'aviso', 6000);
    renderizarPainelCorte();
    return null;
  }
  c.ativo = true;
  c.modo = 'plano';
  visualizador.modoLaco(false);
  if (r.planos.length === 1) {
    c.plano = r.planos[0];
    c.planos = null;
    c.eixo = corte.eixoDaNormal(c.plano.normal) || 'livre';
  } else {
    c.plano = null;
    c.planos = r.planos;
  }
  c.textoComando = r.texto;
  atualizarPreviaCorte();
  renderizarPainelSelecao();
  avisar(`${r.texto}: confira na tela e toque em ✂ Cortar.`, 'info', 5000);
  return r;
}

/** Recorte pela cor que não fechou: um plano reto perto da linha da cor. */
function oferecerCorteReto(mascara) {
  const m = estado.malha;
  if (!m || !mascara) return;
  const pl = corte.planoDaSelecao(m, contextoSelecao().viz, mascara);
  if (!pl) return;
  let primeiro = 0;
  while (primeiro < mascara.length && !mascara[primeiro]) primeiro++;
  const c = estado.corte;
  Object.assign(c, { plano: pl, planos: null, objeto: objetoDoTriangulo(primeiro), eixo: corte.eixoDaNormal(pl.normal) || 'livre', normalFace: pl.normal });
  ligarModoCorte('plano');
  avisar('Pus um plano de corte reto perto da linha da cor. Ajuste (setas, rodinha ou arrastando a bolinha) e toque em ✂ Cortar.', 'info', 10000);
}

// pôr de pé

function prepararPe() {
  const c = estado.corte, m = estado.malha;
  if (c.objeto == null && m.objetos.length === 1) c.objeto = 0;
  if (c.objeto == null) {
    c.apoio = null;
    avisar('Pôr de pé: toque na peça que vai ficar de pé.', 'info', 4000);
    return;
  }
  analisarPe({ redesenhar: false });
}

function analisarPe({ redesenhar = true } = {}) {
  const c = estado.corte;
  if (!estado.malha || c.objeto == null) return null;
  try {
    c.apoio = corte.analisarApoio(estado.malha, c.objeto, { anguloAlvo: c.opcoes.anguloAlvo, corte: c.opcoes.corteManual });
  } catch (e) {
    console.error(e);
    c.apoio = null;
  }
  if (!c.apoio) avisar('Não consegui analisar o apoio desta peça.', 'aviso');
  if (redesenhar) atualizarPreviaCorte();
  return c.apoio;
}

async function aplicarPe() {
  const c = estado.corte, a = c.apoio;
  if (!estado.malha || !a || c.objeto == null) return null;
  const params = { objeto: c.objeto, normal: [...a.normal], corte: a.corte, nome: estado.malha.objetos[c.objeto].nome };
  const r = await executarPesada('por-de-pe', params, 'Pondo de pé…');
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    return null;
  }
  sairDoCorte();
  const feito = [];
  if (r.info.inclinacao > 0.05) feito.push(`nivelou ${segundos(r.info.inclinacao)}°`);
  if (r.info.corte > 0.005) feito.push(`cortou ${segundos(r.info.corte)} mm embaixo`);
  const firme = a.angulo > 0 ? `aguenta inclinar ${segundos(a.angulo)}° sem tombar` : 'ainda tomba: use uma base';
  avisar(`De pé em ${segundos(r.segundos)} s: ${feito.join(' e ') || 'nada mudou'}; ${firme}. Ctrl+Z desfaz.`, 'ok', 9000);
  return r.info;
}

function ligarCorte() {
  const el = $('conteudo-corte');
  const barra = $('barra-corte');
  const clique = (e) => {
    const b = e.target.closest('[data-corte-modo], [data-corte-eixo], [data-corte-mover], [data-corte-girar], [data-corte-aplicar], [data-corte-sair], [data-corte-posicao], [data-corte-pinos], [data-corte-comando], [data-pe-aplicar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.corteModo) {
      if (estado.corte.ativo && estado.corte.modo === d.corteModo) sairDoCorte();
      else {
        if (modoGaveta()) paineis.fechar();
        ligarModoCorte(d.corteModo);
      }
    } else if (d.corteEixo) mudarEixoCorte(d.corteEixo);
    else if (d.corteMover) moverPlano(Number(d.corteMover) * (e.shiftKey ? 0.1 : 1));
    else if (d.corteGirar !== undefined) girarCorte();
    else if (d.corteAplicar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      cortarAgora();
    } else if (d.corteSair !== undefined) sairDoCorte();
    else if (d.cortePosicao) mudarOpcaoCorte({ posicao: d.cortePosicao });
    else if (d.cortePinos) mudarOpcaoCorte({ pinoQuantos: d.cortePinos });
    else if (d.corteComando) {
      if (modoGaveta()) paineis.fechar();
      aplicarComandoCorte(d.corteComando);
    } else if (d.peAplicar !== undefined) {
      if (modoGaveta()) paineis.fechar();
      aplicarPe();
    }
  };
  el.addEventListener('click', clique);
  barra.addEventListener('click', clique);
  el.addEventListener('change', (e) => {
    const id = e.target.id, v = e.target.value;
    const c = estado.corte;
    if (id === 'corte-objeto') {
      c.objeto = v === '' ? null : Number(v);
      if (c.modo === 'pe') analisarPe(); else atualizarPreviaCorte();
    } else if (id === 'corte-valor') definirValorCorte(numero(v));
    else if (id === 'corte-faixa') definirValorCorte(Number(v));
    else if (id === 'corte-pino') mudarOpcaoCorte({ pino: e.target.checked });
    else if (id === 'corte-pino-diametro') mudarOpcaoCorte({ pinoDiametro: limitar(numero(v), 3, 12) });
    else if (id === 'corte-pino-comprimento') mudarOpcaoCorte({ pinoComprimento: limitar(numero(v), 6, 40) });
    else if (id === 'corte-firmeza') { c.opcoes.anguloAlvo = limitar(Number(v), 3, 30); mudarOpcaoCorte({}); analisarPe(); }
    else if (id === 'corte-pe-mm') { c.opcoes.corteManual = v === '' ? null : limitar(numero(v), 0, 30); analisarPe(); }
  });
  el.addEventListener('input', (e) => {
    if (e.target.id === 'corte-faixa') definirValorCorte(Number(e.target.value), { painel: false, agendar: true });
    else if (e.target.id === 'corte-firmeza') $('corte-firmeza-valor').textContent = `${e.target.value}°`;
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const campo = $('corte-comando');
    campo.blur();
    if (modoGaveta()) paineis.fechar();
    aplicarComandoCorte(campo.value);
  });

  // arrastar a alça do plano (mouse, dedo ou S Pen) e a rodinha
  const area = $('area-3d');
  const canvas = visualizador.renderer.domElement;
  let arrasto = null;
  area.addEventListener('pointerdown', (e) => {
    const c = estado.corte;
    if (!c.ativo || c.modo !== 'plano' || !c.plano || estado.ocupado || e.target !== canvas || e.button !== 0 || !e.isPrimary) return;
    const n = corte.normalizar(c.plano.normal);
    const { origem, direcao } = visualizador.raio(e.clientX, e.clientY);
    const pego = visualizador.pegarPlano(e.clientX, e.clientY, n, () => {
      const a = sel.raioNaMalha(estado.malha, origem, direcao);
      return a ? a.distancia : Infinity;
    });
    if (!pego) return;
    arrasto = { id: e.pointerId, x: e.clientX, y: e.clientY, porMm: pego.pixelsPorMm, feito: 0 };
    visualizador.controles.enabled = false;
    c.arrastou = performance.now();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  }, true);
  area.addEventListener('pointermove', (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const [px, py] = arrasto.porMm;
    const mm = ((e.clientX - arrasto.x) * px + (e.clientY - arrasto.y) * py) / (px * px + py * py);
    const passo = e.shiftKey ? 0.1 : 0.5;
    const alvo = Math.round(mm / passo) * passo;
    if (Math.abs(alvo - arrasto.feito) > 1e-9) {
      moverPlano(alvo - arrasto.feito, { painel: false, agendar: true });
      arrasto.feito = alvo;
    }
    estado.corte.arrastou = performance.now();
  }, true);
  const soltar = (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    arrasto = null;
    visualizador.controles.enabled = true;
    estado.corte.arrastou = performance.now();
    atualizarPreviaCorte();
  };
  area.addEventListener('pointerup', soltar, true);
  area.addEventListener('pointercancel', soltar, true);
  area.addEventListener('wheel', (e) => {
    const c = estado.corte;
    if (!c.ativo || c.modo !== 'plano' || !c.plano || e.ctrlKey || estado.ocupado) return;
    e.preventDefault();
    e.stopPropagation();
    const d = e.deltaY || e.deltaX;
    if (!d) return;
    moverPlano((d < 0 ? 1 : -1) * (e.shiftKey ? 0.1 : 1), { agendar: true });
  }, { capture: true, passive: false });
}

// --- projetos e salvamento automático -------------------------------------------

let timerSalvar = 0;
let avisouFalhaSalvar = false;

function agendarSalvamento() {
  if (!estado.projeto || !estado.malha) return;
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(() => { salvarAgora(); }, 700);
}

/** O registro do projeto como está agora (receitas, seleções, vista). */
function montarRegistro() {
  return {
    ...estado.projeto,
    ...estado.historico.paraSalvar(),
    vista: visualizador.vista(),
    versaoApp: VERSAO,
    selecaoAtual: sel.compactar(estado.sel.mascara),
    selecoes: estado.projeto.selecoes || [],
    base: { ...estado.projeto.base },
  };
}

/** Grava o rascunho (e o projeto, se ele já tem nome). */
async function salvarAgora() {
  clearTimeout(timerSalvar);
  if (!estado.projeto || !estado.malha) return false;
  try {
    await estado.guardandoBase;
    if (!estado.projeto.base.chaveArquivo) return false;
    const r = montarRegistro();
    await projetos.gravarRascunho(r);
    if (r.id) await projetos.salvarProjeto(r);
    estado.salvoEm = Date.now();
    renderizarHistorico($('conteudo-historico'), estado);
    return true;
  } catch (erro) {
    console.warn('Não salvou o trabalho', erro);
    if (!avisouFalhaSalvar) {
      avisouFalhaSalvar = true;
      avisar('Não deu para guardar o trabalho no navegador (pode estar sem espaço). O desfazer continua funcionando.', 'aviso', 8000);
    }
    return false;
  }
}

/** Guarda o arquivo original no navegador (para reabrir o projeto depois). */
function guardarBase(arquivo) {
  const projeto = estado.projeto;
  estado.guardandoBase = projetos.guardarArquivo(arquivo)
    .then((chave) => {
      projeto.base.chaveArquivo = chave;
      return projetos.gravarRascunho({ ...projeto, ...estado.historico.paraSalvar() });
    })
    .then(() => projetos.limparArquivos())
    .catch((erro) => {
      console.warn('Não guardou o original', erro);
      avisar('Não deu para guardar o original no navegador (pode estar sem espaço). O desfazer funciona, mas o projeto não fica salvo.', 'aviso', 8000);
    });
  return estado.guardandoBase;
}

/** Antes de abrir outro modelo: trabalho sem nome com passos vira um projeto "não salvo". */
async function guardarTrabalhoAnterior() {
  if (!estado.projeto || !estado.malha) return;
  try {
    await salvarAgora();
    if (!estado.projeto.id && estado.historico.numModelo > 0 && estado.projeto.base.chaveArquivo) {
      await projetos.guardarAutomatico(montarRegistro());
      avisar(`O trabalho em "${estado.projeto.nome}" ficou em Projetos salvos (não salvo).`, 'info', 6000);
    }
  } catch (erro) {
    console.warn('Não guardou o trabalho anterior', erro);
  }
}

async function salvarProjetoAgora({ silencioso = false } = {}) {
  if (!estado.malha || !estado.projeto || estado.ocupado) return false;
  if (!estado.projeto.id && !silencioso) {
    const nome = await perguntarNome(estado.projeto.nome);
    if (!nome) return false;
    estado.projeto.nome = nome;
  }
  await estado.guardandoBase;
  if (!estado.projeto.base.chaveArquivo) {
    avisar('O original não ficou guardado no navegador; use "Baixar projeto (.lyke)".', 'erro', 8000);
    return false;
  }
  try {
    const salvo = await projetos.salvarProjeto({ ...montarRegistro(), auto: false });
    estado.projeto.id = salvo.id;
    estado.projeto.auto = false;
    await projetos.gravarRascunho(montarRegistro());
    estado.salvoEm = Date.now();
    if (!silencioso) avisar(`Projeto "${estado.projeto.nome}" salvo neste navegador. Daqui em diante ele se salva sozinho.`, 'ok', 6000);
    atualizarPaineis();
    return true;
  } catch (erro) {
    avisar(`Não consegui salvar o projeto: ${erro.message}`, 'erro', 0);
    return false;
  }
}

function perguntarNome(atual, { titulo = 'Salvar projeto', rotulo = 'Nome do projeto', botao = 'Salvar', vazio = false } = {}) {
  const dialogo = $('dialogo-nome');
  const campo = $('nome-valor');
  campo.value = atual || '';
  $('nome-titulo').textContent = titulo;
  $('nome-rotulo').textContent = rotulo;
  $('nome-ok').textContent = botao;
  campo.required = !vazio;
  return new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    $('form-nome').onsubmit = (e) => {
      e.preventDefault();
      const v = campo.value.trim();
      if (v || vazio) responder(v);
    };
    $('nome-cancelar').onclick = () => responder(null);
    dialogo.oncancel = (e) => { e.preventDefault(); responder(null); };
    dialogo.showModal();
    campo.select();
  });
}

function ligarProjetos() {
  $('projetos-fechar').addEventListener('click', () => $('dialogo-projetos').close());
  $('lista-projetos').addEventListener('click', async (e) => {
    const abrir = e.target.closest('[data-abrir-projeto]');
    const baixar = e.target.closest('[data-baixar-projeto]');
    const apagar = e.target.closest('[data-apagar-projeto]');
    if (abrir) {
      $('dialogo-projetos').close();
      await abrirProjetoSalvo(abrir.dataset.abrirProjeto);
    } else if (baixar) {
      await baixarProjeto(baixar.dataset.baixarProjeto);
    } else if (apagar) {
      const id = apagar.dataset.apagarProjeto;
      const r = await projetos.lerProjeto(id);
      $('dialogo-projetos').close();
      const ok = await confirmar(`Apagar o projeto "${r ? r.nome : ''}" deste navegador? Isso não dá para desfazer.`, 'Apagar projeto');
      if (ok) {
        await projetos.apagarProjeto(id);
        if (estado.projeto && estado.projeto.id === id) estado.projeto.id = null;
        avisar('Projeto apagado.', 'ok');
        atualizarPaineis();
      }
      await abrirListaProjetos();
    }
  });
}

async function abrirListaProjetos() {
  if (estado.ocupado) return;
  await salvarAgora();
  const lista = await projetos.listarProjetos();
  renderizarProjetos($('lista-projetos'), lista, estado.projeto && estado.projeto.id);
  const d = $('dialogo-projetos');
  if (!d.open) d.showModal();
  if (modoGaveta()) paineis.fechar();
}

async function abrirProjetoSalvo(id) {
  const r = await projetos.lerProjeto(id);
  if (!r) {
    avisar('Este projeto não existe mais.', 'erro');
    return;
  }
  await abrirRegistro(r);
}

/** Abre um registro (projeto salvo ou rascunho): original + receitas. */
async function abrirRegistro(registro) {
  if (estado.ocupado) return;
  const blob = await projetos.lerArquivo(registro.base && registro.base.chaveArquivo);
  if (!blob) {
    avisar(`O modelo original de "${registro.nome}" não está mais no navegador.`, 'erro', 0);
    return;
  }
  if (!estado.projeto || estado.projeto.id !== registro.id) await guardarTrabalhoAnterior();
  const arquivo = blob instanceof File ? blob : new File([blob], registro.base.nome);
  const h = estado.historico;
  h.carregar(registro);
  const { receitas, passos } = h.receitasAte();
  const r = await carregar({
    arquivo,
    simplificarPara: registro.base.simplificarPara,
    textura: registro.base.textura || null,
    receitas,
    guardarVolta: true,
    novo: true,
    texto: `Abrindo "${registro.nome}"…`,
  });
  if (!r) {
    h.limpar();
    atualizarPaineis();
    return;
  }
  h.depoisDeReabrir(passos, r);
  h.selecaoInicial = registro.selecaoAtual || null;
  estado.arquivoBase = arquivo;
  estado.projeto = { ...registro, passos: undefined, posicao: undefined, selecoes: registro.selecoes || [] };
  aplicarSelecaoDoHistorico();
  estado.guardandoBase = Promise.resolve();
  estado.editando = null;
  if (registro.vista) visualizador.aplicarVista(registro.vista);
  avisarFalhas(r.falhas);
  avisar(`Projeto "${registro.nome}" aberto (${h.passos.length} passos).`, 'ok');
  document.body.classList.add('com-modelo');
  depoisDeMudar();
}

async function baixarProjetoAtual() {
  if (!estado.malha || !estado.projeto || !estado.arquivoBase) return;
  await baixarPacote(montarRegistro(), estado.arquivoBase);
}

async function baixarProjeto(id) {
  const r = await projetos.lerProjeto(id);
  const blob = r && await projetos.lerArquivo(r.base.chaveArquivo);
  if (!blob) {
    avisar('O modelo original deste projeto não está mais no navegador.', 'erro');
    return;
  }
  await baixarPacote(r, blob);
}

async function baixarPacote(registro, modelo) {
  try {
    const anexos = {};
    for (const chave of projetos.chavesDosAnexos(registro)) {
      const blob = await projetos.lerArquivo(chave);
      if (blob) anexos[chave] = blob;
    }
    const pacote = await gravarPacote(registro, modelo, anexos);
    const nome = nomeSeguro(`${projetos.nomeDoArquivo(registro.nome)}.lyke`);
    baixar(pacote, nome);
    estado.ultimoPacote = { nome, bytes: pacote.size };
    avisar(`Pronto: ${nome}. Abra este arquivo no outro aparelho com "Abrir modelo".`, 'ok', 8000);
  } catch (erro) {
    avisar(`Não consegui montar o .lyke: ${erro.message}`, 'erro', 0);
  }
}

/** Ao abrir o app: se ficou trabalho de antes, oferece continuar. */
/**
 * O que abrir ao entrar na Oficina:
 * - ?abrir=<id>: um modelo que outro app deixou na caixa de entrada;
 * - ?continuar: o rascunho (veio do "Continuar de onde parou" da tela inicial);
 * - nada: pergunta se quer continuar o rascunho.
 */
async function abrirDoEndereco() {
  const busca = new URLSearchParams(location.search);
  const id = idNoEndereco(location.search);
  if (busca.has('abrir') || busca.has('continuar')) {
    // limpa o endereço: recarregar a página não abre de novo
    history.replaceState(null, '', location.pathname + location.hash);
  }
  if (id) {
    const item = await lerDaCaixa(id).catch(() => null);
    if (!item || !item.dados) {
      avisar('O modelo que veio do outro app não está mais na caixa de entrada.', 'aviso');
      return;
    }
    const arquivo = new File([item.dados], item.nome, { type: item.tipo || '' });
    await abrirArquivo(arquivo);
    if (estado.malha) await tirarDaCaixa(id).catch(() => {});
    return;
  }
  await oferecerContinuar({ semPerguntar: busca.has('continuar') });
}

async function oferecerContinuar({ semPerguntar = false } = {}) {
  let r;
  try {
    r = await projetos.lerRascunho();
  } catch {
    return;
  }
  if (!r || !r.base || !r.base.chaveArquivo) return;
  if (!((r.passos && r.passos.length) || (r.selecoes && r.selecoes.length) || r.id)) return;
  const blob = await projetos.lerArquivo(r.base.chaveArquivo);
  if (!blob || estado.malha) return;
  if (semPerguntar) {
    await abrirRegistro(r);
    return;
  }
  const quando = new Date(r.alterado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const n = (r.passos || []).length;
  const ok = await confirmar(
    `"${r.nome}" (${r.base.nome}), com ${n} passo${n === 1 ? '' : 's'}, mexido em ${quando}.`,
    'Continuar',
    { titulo: 'Continuar de onde parou?', nao: 'Agora não' },
  );
  if (ok) await abrirRegistro(r);
}

// --- painéis e medidor --------------------------------------------------------

function atualizarPaineis() {
  renderizarHistorico($('conteudo-historico'), estado);
  renderizarPainelSelecao();
  renderizarPainelCorte();
  renderizarPainelPecas();
  renderizarPainelConsertar();
  renderizarModelo($('conteudo-modelo'), estado);
  renderizarAparelho($('conteudo-aparelho'), estado);
  const chip = $('chip-modo-leve');
  chip.textContent = estado.perfil.modoLeve ? 'Modo leve' : 'Completo';
  chip.setAttribute('aria-pressed', String(estado.perfil.modoLeve));
  chip.title = estado.perfil.modoLeve
    ? 'Modo leve ligado: menos detalhe na tela, sem sombras. Toque para desligar.'
    : 'Modo leve desligado. Toque para ligar.';
  document.body.classList.toggle('com-modelo', !!estado.malha);
  atualizarBotoes();
}

function atualizarMedidor() {
  const c = estado.sel.ctx;
  const bytesSel = (c ? c.viz.byteLength + c.parteDe.byteLength : 0) + (estado.sel.mascara ? estado.sel.mascara.byteLength : 0) + estado.historico.bytes();
  const uso = usoAtual(bytesDaMalha(estado.malha) + bytesSel, bytesDaMalha(estado.tela) + (visualizador.bytesCopia || 0) + (visualizador.bytesSelecao || 0) + (visualizador.bytesMarcas || 0));
  // Os typed arrays da malha ficam fora do "heap" do JavaScript: somamos à parte.
  const usado = (uso.heapMB || 0) + uso.modeloMB + uso.telaMB;
  const fracao = usado / estado.perfil.orcamentoMB;
  const medidor = $('medidor');
  medidor.querySelector('.texto').textContent = formatarMB(usado);
  medidor.querySelector('.barra > span').style.width = `${Math.min(100, Math.round(fracao * 100))}%`;
  medidor.dataset.nivel = fracao < 0.5 ? 'ok' : fracao < 0.8 ? 'atencao' : 'perigo';
  medidor.title = `Memória em uso: ${formatarMB(usado)} de ${formatarMB(estado.perfil.orcamentoMB)} seguros neste aparelho`;
  medidor.setAttribute('aria-label', medidor.title);
  renderizarMemoria($('conteudo-memoria'), uso, estado.perfil);
}

function mostrarAvisoAparelho() {
  const el = avisar(
    'Este aparelho parece fraco para modelos grandes. Dá para usar, mas as operações pesadas vão melhor em outro aparelho.',
    'aviso',
    0,
  );
  el.querySelector('.fechar-aviso').addEventListener('click', () => {
    armazenamento.gravar('preferencias', 'avisoAparelhoVisto', true).catch(() => {});
  });
}

function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker não registrado:', e));
}

iniciar().catch((erro) => {
  console.error(erro);
  const el = document.getElementById('erro-inicio');
  if (el) {
    el.hidden = false;
    el.textContent = `O app não conseguiu iniciar: ${erro.message}`;
  }
});
