// Oficina (Fatiador L.Y.K.E 3D): ponto de partida. Liga as seções da tela
// (js/oficina/secoes/) e os botões, e abre o que veio pelo endereço.

import { VERSAO } from '../config.js';
import { medirCapacidade, perfilEmUso } from '../base/capacidade.js';
import { MB } from '../base/memoria.js';
import * as armazenamento from '../base/armazenamento.js';
import { iniciarTema } from '../base/tema.js';
import { Historico } from '../base/historico.js';
import * as projetos from '../base/projetos.js';
import { entrarNaAba } from '../base/abas.js';
import * as corte from './nucleo/corte.js';
import { Visualizador } from '../base/ui/visualizador.js';
import { ligarGestos } from '../base/ui/gestos.js';
import { ligarAtualizacao } from '../base/ui/atualizar.js';
import { iniciarPaineis, criarMenuContexto, avisar, modoGaveta } from '../base/ui/paineis.js';
import { ligarAtalhos } from '../base/ui/atalhos.js';
import { itensDoDiagnostico, temProblemaImportante } from './ui/painel-consertar.js';
import { $, estado, visualizador, paineis, menu, definirTela } from './estado.js';
import { escolherArquivo, ligarArrastarESoltar, juntarArquivos, abrirArquivo, mudarModoLeve } from './secoes/abrir.js';
import { aplicarPlacas, temPintura, temCorNaTela, mudarMostrarPintura, trocarPintura, apagarPinturaDaParte, mudarFilamento, exportar3mf } from './secoes/exportar.js';
import { desfazer, refazer, irPara, ligarHistorico } from './secoes/historico.js';
import { caixaDaSelecao, enquadrarAgora, mudarVista, usarVarinha, usarLaco, ajustarSelecao, mudarOpcaoSelecao, salvarSelecao, usarSelecaoSalva, ligarSelecao, mudarPincel } from './secoes/selecao.js';
import { ligarTinta, tocarNaTinta, usarBalde, mudarTinta, mudarTamanhoTinta, ligarPainelTinta, pintandoAgora } from './secoes/tinta.js';
import { pintarSelecao, recortarSelecao, incrustarSelecao } from './secoes/recortar.js';
import { irParaBloco, mapaLigado, alternarMapaDeEspessura, verItemDoConserto, conferirMalhaAgora, previaConserto, mostrarLadoDoConserto, cancelarConserto, aplicarConserto } from './secoes/consertar.js';
import { previaOperacao, previaAlisar, previaForte, ligarConsertar } from './secoes/conserto-forte.js';
import { ligarModoPecas, escolherPecas, escolherTodas, objetoNoPonto, tocarNasPecas, posicaoDaEscolha, avisosDaMesa, transformarEscolha, moverEscolha, definirPosicao, centralizarEscolha, baixarEscolha } from './secoes/pecas.js';
import { girarEscolha, espelharEscolha, escalarEscolha, definirMedida, tamanhoDoArquivo, caberNaMesa, deitarNoPonto, ligarDeitar, ligarArgolas, gramasDaEscolha, duplicarEscolha, excluirEscolha, copiarEscolha, podeColar, colarPecas, renomearEscolha, ligarPecas } from './secoes/girar-tamanho.js';
import { travarEscolha, esconderOuMostrar, juntarEscolha, separarEscolha, alternarOculto, esconderEscolha, mostrarTodas, placaDaVista, arrumarPlacas, nomearPlaca, escolherAdicionar, adicionarModelo, ligarMedida, medirNoPonto } from './secoes/organizar.js';
import { mudarTampa } from './secoes/criar-encaixes.js';
import { deformar, fazerTrelica } from './secoes/criar-deformar.js';
import { criarNome, mudarNome, nomearPeca, nomesDaVez, fazerTamanhos, guardarForma, porGuardada, mandarParaOBalcao } from './secoes/criar-nomes.js';
import { criarDoZero, fazerTampa, fazerPar, fazerTeste, fazerTesteDaTampa, escolherForma, soltarForma, porForma, tocarNoCriar, mudarMedidaDaForma, mudarPapel, editarNoCriar, verJuntar, juntarFormas, separarFormas, alinharEscolha, definirDistancia, subirEscolha, mudarRepetir, repetirEscolha, repetirIgual, duplicarOuRepetir, criarMetade, ligarCriar, desenharNovo, mudarODesenho, abrirSvgNaMesa, porSvgNaMesa, fazerVazado } from './secoes/criar.js';
import { folhaParaTeste } from './secoes/folha.js';
import { mudarSvg } from './secoes/svg.js';
import { escolherFace, mudarVazado } from './secoes/vazar.js';
import { ligarEncaixes } from './secoes/encaixes.js';
import { carregarPerfisDeFolga } from './secoes/folga.js';
import { ligarModoCorte, sairDoCorte, tocarNoCorte, mudarEixoCorte, girarCorte, moverPlano, mudarOpcaoCorte, cortarAgora, aplicarComandoCorte, analisarPe, aplicarPe, ligarCorte } from './secoes/corte.js';
import { escolherFatia, mudarFatia, abrirFatiaDeTeste } from './secoes/fatia.js';
import { ligarProporcoes, proporcoesParaTeste } from './secoes/proporcoes.js';
import { abrirBoneco, fecharBoneco, tocarNoBoneco, ligarBoneco, bonecoParaTeste } from './secoes/boneco.js';
import { abrirFaixas, fecharFaixas, endireitarFaixas, marcarFaixa, moverFaixa, mudarOpcaoFaixas, ligarFaixas, fatiarNasFaixas } from './secoes/faixas.js';
import { medirPurga, procurarEconomia, usarEconomia, mostrarFaixaCara, escolherPlacaDaPurga, ligarPurga } from './secoes/purga.js';
import { abrirPreparo, fecharPreparo, verPasso, ligarPasso, ajustarPasso, passosLigados, ligarPreparo } from './secoes/preparar.js';
import { fazerTudo, desfazerTudo, verNoArDoPronto } from './secoes/preparar-fazer.js';
import { abrirCabecas, fecharCabecas, guardarCabeca, escolherCabeca, mudarCabeca, porNoBoneco, apagarCabeca, ligarCabecas } from './secoes/cabecas.js';
import { abrirOco, fecharOco, verPorDentro, mudarOco, fazerOco, editarNoOco, ligarOco } from './secoes/oco.js';
import { abrirRiscar, fecharRiscar, usarRisco, mudarRiscar, aplicarRiscar, editarNoRiscar, ligarRiscar } from './secoes/riscar.js';
import { abrirColocar, fecharColocar, tocarNoColocar, mudarColocar, aplicarColocar, fazerCaber, porNoPonto, editarNoColocar, ligarColocar } from './secoes/colocar.js';
import { abrirMarchetaria, fecharMarchetaria, verFace, mudarMarchetaria, fazerMarchetaria, ligarMarchetaria } from './secoes/marchetaria.js';
import { abrirDetalhes, fecharDetalhes, verDetalhe, marcarDetalhe, destacar, ligarDetalhes } from './secoes/detalhes.js';
import { abrirEncontros, fecharEncontros, verEncontro, trocarEncontro, escolherEncontro, encaixar, ligarEncontros } from './secoes/encontros.js';
import { abrirAutomatico, aplicarAutomatico, fecharAutomatico, verRegiao, mudarReceita, escolherReceita, salvarReceita, apagarReceitaAtual, cancelarAutomatico, ligarAutomatico } from './secoes/automatico.js';
import { timerSalvar, salvarAgora, salvarProjetoAgora, ligarProjetos, abrirListaProjetos, baixarProjetoAtual, abrirDoEndereco } from './secoes/projetos.js';
import { atualizarPaineis, atualizarMedidor, mostrarAvisoAparelho } from './secoes/paineis.js';
import { ligarAbas, atualizarAbas, lembrarTela, usarFerramenta, abrirAba, mostrarFerramenta, mostrarLado, mostrar, levarAte } from './secoes/abas.js';
import { renderizarAjuda } from './secoes/ajuda.js';
import { ligarDicasDaOficina } from './secoes/dicas.js';
import { ligarBusca, abrirBusca } from './secoes/busca.js';

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO; });

  await entrarNaAba(); // antes de tudo: as outras abas precisam saber que esta está aberta
  estado.capacidade = medirCapacidade();
  estado.preferenciaLeve = await armazenamento.ler('preferencias', 'modoLeve', 'auto');
  estado.ondeSalva = await armazenamento.onde();
  estado.mostrarPintura = await armazenamento.ler('preferencias', 'mostrarPintura', true);
  Object.assign(estado.sel.opcoes, await armazenamento.ler('preferencias', 'opcoesSelecao', {}), { combinar: 'nova' });
  Object.assign(estado.tinta, await armazenamento.ler('preferencias', 'opcoesTinta', {}), { ativo: false });
  const opcoesCorte = await armazenamento.ler('preferencias', 'opcoesCorte', {});
  if (!opcoesCorte.conector && opcoesCorte.pino) opcoesCorte.conector = 'pino'; // guardado antes da 2.1
  delete opcoesCorte.pino;
  delete opcoesCorte.folga; // antes da 2.2 a folga era uma só; agora vem dos perfis
  await carregarPerfisDeFolga();
  Object.assign(estado.corte.opcoes, opcoesCorte, { corteManual: null });
  Object.assign(estado.colocar.opcoes.carimbo, await armazenamento.ler('preferencias', 'opcoesCarimbo', {}));
  estado.perfil = perfilEmUso(estado.capacidade, estado.preferenciaLeve);
  document.documentElement.dataset.modoLeve = estado.perfil.modoLeve ? 'ligado' : 'desligado';
  // Voltas rápidas do desfazer: limite de memória menor no modo leve.
  estado.historico = new Historico(estado.perfil.modoLeve
    ? { orcamentoVolta: 16 * MB, orcamentoSelecao: 16 * MB, maxSelecoes: 40 }
    : { orcamentoVolta: 96 * MB, orcamentoSelecao: 64 * MB, maxSelecoes: 100 });

  definirTela({ visualizador: new Visualizador($('area-3d'), estado.perfil, {
    aoPerderContexto: () => avisar('A placa de vídeo pediu uma pausa. Se a peça sumir, recarregue a página.', 'aviso', 0),
  }) });

  await lembrarTela();
  definirTela({ paineis: iniciarPaineis({ aoMudar: () => atualizarAbas() }) });
  ligarAbas();
  renderizarAjuda();
  ligarBusca();
  await ligarDicasDaOficina();
  definirTela({ menu: criarMenuContexto(() => [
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
    ...(temPintura() ? [{ texto: 'Dividir por cor (faixas)', acao: () => abrirFaixas(estado.menuObjeto) }] : []),
    ...(estado.malha ? [{ texto: 'Dividir boneco', acao: () => abrirBoneco(estado.menuObjeto) }] : []),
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
      ...(estado.pecas.escolhidas.length ? [{ texto: estado.pecas.escolhidas.every((io) => estado.travadas.has(io)) ? 'Destravar' : 'Travar', acao: travarEscolha }, { texto: 'Excluir', acao: excluirEscolha }] : []),
      { texto: estado.pecas.deitar ? 'Parar de deitar pela face' : 'Deitar pela face', acao: () => ligarDeitar() },
      ...(estado.pecas.escolhidas.length > 1 ? [{ texto: 'Juntar formas (somar e furar)', acao: () => juntarFormas() }, { texto: 'Juntar num objeto', acao: juntarEscolha }] : []),
      ...(estado.pecas.escolhidas.length ? [{ texto: 'Separar', acao: separarEscolha }, { texto: 'Esconder', acao: esconderEscolha }] : []),
      ...(estado.ocultos.size ? [{ texto: 'Mostrar todas as peças', acao: mostrarTodas }] : []),
      { texto: 'Arrumar a placa', acao: () => arrumarPlacas(placaDaVista()) },
      { texto: 'Escolher todas as peças', acao: escolherTodas },
      { texto: 'Sair do modo Peças', acao: () => ligarModoPecas(false) },
    ] : [{ texto: 'Mover peças', acao: () => ligarModoPecas(true) }]) : []),
    ...(estado.malha ? [{ texto: estado.tinta.ativo ? 'Parar de pintar' : 'Pintar com o pincel', acao: () => ligarTinta(!estado.tinta.ativo) }] : []),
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
  ]) });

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
      // forma na mão (aba Criar): o toque põe ela ali
      if (tocarNoCriar(t)) return;
      // modo Peças: o toque escolhe a peça (no "pointerdown"); fora da peça, solta a escolha
      if (estado.pecas.ativo) {
        tocarNasPecas(t);
        return;
      }
      // modo Pintar: o pincel e a borracha já pintaram no próprio toque
      if (estado.tinta.ativo) {
        tocarNaTinta(t);
        return;
      }
      // texto na peça: o toque escolhe o lugar
      if (tocarNoColocar(t)) return;
      if (estado.riscar.ativo) return; // (o corte curvo risca arrastando; o toque não marca nada)
      // dividir boneco: o toque escolhe a parte
      if (tocarNoBoneco(t)) return;
      // toque rápido = varinha mágica (no pincel, o toque já pintou)
      if (estado.sel.opcoes.ferramenta === 'pincel') return;
      usarVarinha(t);
    },
    // toque duplo = centraliza a vista ali (no corte, cada toque põe o plano)
    esperarDuplo: () => !estado.corte.ativo && !estado.tinta.ativo && !estado.criar.armada && !estado.criar.tocar && !!estado.malha,
    aoToqueDuplo: (t) => {
      if (modoGaveta()) paineis.fechar();
      const p = visualizador.pontoNaTela(t.x, t.y);
      if (p) visualizador.centralizarEm(p);
      else enquadrarAgora();
    },
    // pintando, segurar é um traço demorado (não abre o menu)
    aoSegurar: ({ x, y }) => { if (!pintandoAgora()) abrirMenuNaPeca(x, y); },
  });
  // botão direito (sem arrastar) também abre o menu, com a peça que está embaixo
  const tela3d = visualizador.renderer.domElement;
  let direito = null;
  tela3d.addEventListener('pointerdown', (e) => { if (e.button === 2) direito = { x: e.clientX, y: e.clientY }; });
  tela3d.addEventListener('contextmenu', (e) => {
    const d = direito;
    direito = null;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 6 && estado.malha) abrirMenuNaPeca(e.clientX, e.clientY);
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
      pincel: (sinal) => { const d = Number(estado.sel.opcoes.pincel) || 6; const novo = mudarPincel(d + sinal * (d < 4 ? 0.5 : d < 15 ? 1 : 2)); avisar(`Pincel: ${novo.toLocaleString('pt-BR')} mm`, 'info', 1200); },
      recortar: () => recortarSelecao(),
      incrustar: () => incrustarSelecao(),
      pintar: () => pintarSelecao(),
    },
    pecas: {
      ativo: () => estado.pecas.ativo && !!estado.malha,
      alternar: () => ligarModoPecas(!estado.pecas.ativo),
      todas: escolherTodas,
      soltar: () => {
        if (estado.criar.armada || estado.criar.tocar === 'folha') soltarForma();
        else if (estado.pecas.deitar) ligarDeitar(false);
        else if (estado.pecas.escolhidas.length) escolherPecas([]);
        else ligarModoPecas(false);
      },
      excluir: excluirEscolha,
      copiar: copiarEscolha,
      colar: colarPecas,
      mover: (dx, dy, fino) => moverEscolha([dx * (fino ? 0.1 : estado.pecas.passo), dy * (fino ? 0.1 : estado.pecas.passo), 0]),
      argolas: () => ligarArgolas(),
      deitar: () => ligarDeitar(),
      duplicar: duplicarOuRepetir,
      juntarFormas: () => juntarFormas(),
      separarFormas,
      papel: (papel) => mudarPapel(papel),
      travar: travarEscolha,
      esconder: esconderEscolha,
      mostrar: mostrarTodas,
      baixar: baixarEscolha,
      alinhar: () => usarFerramenta('alinhar'),
      subir: subirEscolha,
    },
    tinta: {
      ativo: () => estado.tinta.ativo && !!estado.malha,
      alternar: () => ligarTinta(!estado.tinta.ativo),
      ferramenta: (f) => mudarTinta({ ferramenta: f }),
      tamanho: (sinal) => mudarTamanhoTinta(sinal),
      espelho: () => mudarTinta({ espelho: !estado.tinta.espelho }),
    },
    medida: { // (Esc: sai da régua ou do texto)
      ativo: () => estado.medida.ativo || estado.colocar.ativo || estado.riscar.ativo,
      sair: () => { if (estado.medida.ativo) ligarMedida(false); else if (estado.riscar.ativo) fecharRiscar(); else fecharColocar(); },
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

  ligarAtualizacao({ antes: async () => { if (estado.projeto && estado.malha) await salvarAgora(); } })
    .catch((e) => console.warn('Service worker não registrado:', e));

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
    automatico: {
      abrir: abrirAutomatico, aplicar: aplicarAutomatico, fechar: fecharAutomatico, ver: verRegiao,
      receita: mudarReceita, escolher: escolherReceita, salvar: salvarReceita, apagar: apagarReceitaAtual,
      cancelar: cancelarAutomatico,
    },
    tela: { usar: usarFerramenta, aba: abrirAba, ferramenta: mostrarFerramenta, lado: mostrarLado, mostrar, buscar: abrirBusca },
    tinta: { ligar: ligarTinta, balde: usarBalde, tocar: tocarNaTinta, opcoes: mudarTinta },
    fatia: { escolher: escolherFatia, mudar: mudarFatia, abrir: abrirFatiaDeTeste },
    encontros: { abrir: abrirEncontros, fechar: fecharEncontros, ver: verEncontro, trocar: trocarEncontro, escolher: escolherEncontro, encaixar },
    boneco: { abrir: abrirBoneco, fechar: fecharBoneco, ...bonecoParaTeste },
    proporcoes: proporcoesParaTeste,
    purga: { medir: medirPurga, dicas: procurarEconomia, usar: usarEconomia, faixa: mostrarFaixaCara, placa: escolherPlacaDaPurga },
    preparo: { abrir: abrirPreparo, fechar: fecharPreparo, ver: verPasso, ligar: ligarPasso, ajustar: ajustarPasso, ligados: passosLigados, fazer: fazerTudo, desfazer: desfazerTudo, ar: verNoArDoPronto },
    colocar: { abrir: abrirColocar, fechar: fecharColocar, tocar: tocarNoColocar, por: porNoPonto, mudar: mudarColocar, caber: fazerCaber, aplicar: aplicarColocar, editar: editarNoColocar },
    cabecas: { abrir: abrirCabecas, fechar: fecharCabecas, guardar: guardarCabeca, escolher: escolherCabeca, mudar: mudarCabeca, por: porNoBoneco, apagar: apagarCabeca },
    oco: { abrir: abrirOco, fechar: fecharOco, ver: verPorDentro, mudar: mudarOco, fazer: fazerOco, editar: editarNoOco },
    criar: { doZero: criarDoZero, forma: escolherForma, soltar: soltarForma, por: porForma, tocar: tocarNoCriar, medida: mudarMedidaDaForma, papel: mudarPapel, editar: editarNoCriar, ver: verJuntar, juntar: juntarFormas, separar: separarFormas, alinhar: alinharEscolha, distancia: definirDistancia, subir: subirEscolha, repetir: repetirEscolha, mudarRepetir, igual: repetirIgual, duplicar: duplicarOuRepetir, metade: criarMetade, desenhar: desenharNovo, mudarDesenho: mudarODesenho, folha: folhaParaTeste, abrirSvg: abrirSvgNaMesa, mudarSvg, porSvg: porSvgNaMesa, face: escolherFace, mudarVazado, vazar: fazerVazado, tampa: fazerTampa, mudarTampa, testeDaTampa: fazerTesteDaTampa, par: fazerPar, teste: fazerTeste, deformar, trelica: fazerTrelica, criarNome, mudarNome, nomearPeca, nomes: nomesDaVez, tamanhos: fazerTamanhos, guardar: guardarForma, porGuardada, balcao: mandarParaOBalcao, travar: travarEscolha, esconder: esconderOuMostrar },
    riscar: { abrir: abrirRiscar, fechar: fecharRiscar, usar: usarRisco, mudar: mudarRiscar, aplicar: aplicarRiscar, editar: editarNoRiscar },
    marchetaria: { abrir: abrirMarchetaria, fechar: fecharMarchetaria, ver: verFace, mudar: mudarMarchetaria, fazer: fazerMarchetaria },
    detalhes: { abrir: abrirDetalhes, fechar: fecharDetalhes, ver: verDetalhe, marcar: marcarDetalhe, destacar },
    faixas: { abrir: abrirFaixas, fechar: fecharFaixas, endireitar: endireitarFaixas, marcar: marcarFaixa, mover: moverFaixa, opcoes: mudarOpcaoFaixas, fatiar: fatiarNasFaixas },
  };
  document.documentElement.dataset.pronto = 'sim';

  // Pontos de restauração só valem enquanto a aba está aberta.
  projetos.apagarPontosSemAba().catch(() => {});
  await abrirDoEndereco();
}

/** Abre o menu guardando a peça que está embaixo do dedo (para "Dividir por cor (faixas)"). */
function abrirMenuNaPeca(x, y) {
  const a = estado.malha ? objetoNoPonto(x, y) : null;
  estado.menuObjeto = a ? a.objeto : null;
  menu.abrir(x, y);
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
  if (!window.matchMedia('(pointer: coarse)').matches) entrada.accept = '.stl,.obj,.3mf,.glb,.gltf,.ply,.zip,.mtl,.png,.jpg,.jpeg,.webp,.bin,.lyke,.svg';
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
      else if (acao === 'criar') criarDoZero();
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
    // de um painel para outra ferramenta (ex.: do corte para Ver montada)
    const usar = e.target.closest('button[data-usar]');
    if (usar) usarFerramenta(usar.dataset.usar);
    // atalhos para o Consertar (simplificar, cores para filamentos)
    const ir = e.target.closest('button[data-ir]');
    if (ir) irParaBloco(ir.dataset.ir);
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
  ligarPainelTinta();
  ligarCorte();
  ligarAutomatico();
  ligarFaixas();
  ligarBoneco();
  ligarProporcoes();
  ligarEncontros();
  ligarDetalhes();
  ligarMarchetaria();
  ligarColocar();
  ligarRiscar();
  ligarCabecas();
  ligarOco();
  ligarCriar();
  ligarPreparo();
  ligarPurga();
  ligarEncaixes();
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
  // celular: as vistas abrem num botão (no resto, ficam sempre à mostra)
  const vistas = (sim) => { $('vistas').classList.toggle('abertas', sim); $('botao-vistas').setAttribute('aria-expanded', String(sim)); };
  $('botao-vistas').addEventListener('click', () => vistas(!$('vistas').classList.contains('abertas')));
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#vistas, #botao-vistas')) vistas(false); });
  $('medidor').addEventListener('click', () => {
    mostrarLado('modelo');
    levarAte('#sec-memoria');
  });
}

iniciar().catch((erro) => {
  console.error(erro);
  const el = document.getElementById('erro-inicio');
  if (el) {
    el.hidden = false;
    el.textContent = `O app não conseguiu iniciar: ${erro.message}`;
  }
});
