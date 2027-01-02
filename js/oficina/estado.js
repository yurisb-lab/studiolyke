// Estado da Oficina, que todas as seções dividem: o modelo aberto, a seleção, o corte,
// o conserto, as peças… e as peças da tela (visualizador, painéis, menu).

import { TEXTO, ARGOLA, CARIMBO, OCO, BASE_PES, LOW_POLY, PINO_PADRAO, BISCOITO_PADRAO, IMA_PADRAO, ITENS_PADRAO, ESPESSURA_FOLHA, RESOLUCAO_PADRAO, LIMITE_PADRAO as LIMITE_ALISAR, INTENSIDADE_PADRAO, QUINA_PADRAO, DESVIO_SIMPLIFICAR, MAXIMO_FILAMENTOS_PADRAO, MANCHAS_PADRAO } from './padroes.js';
import { TOLERANCIA_PADRAO } from './nucleo/selecao-suave.js';
import { perfisIniciais } from '../base/perfis-folga.js';

export const $ = (id) => document.getElementById(id);

export const estado = {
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
      pincel: 6, // diâmetro do pincel de seleção (mm, etapa 2.3b)
      tolerancia: TOLERANCIA_PADRAO, // varinha por cor em modelos coloridos (%)
      pintFilamento: 0, // pintar a seleção: 0 = filamento novo (com a cor média da região)
      recCompletar: true, recBuracos: true, recPosicao: 'deitada', // recortar pela cor
      recLinha: 'alisar', recFaixa: 1.5, // linha do corte (1.11c3)
      recEncaixe: 'pino', // pino nas faces do recorte (1.11c5)
      // separar por cor (incrustação)
      incProfundidade: 1, incDirecao: 'normais', incBorda: 0, incSuavizar: 0, incJuntar: [], incCompletar: true, incFilamento: 0,
    },
  },
  ocultos: new Set(), // peças escondidas (só na tela; continuam no 3MF)
  travadas: new Set(), // peças travadas: não movem, não mudam e não são excluídas (aba Criar)
  linhaDoCorte: null, // prévia da linha do corte (1.11c3): [{ antes, depois }]
  // atalhos que o painel de propriedades (base) pode mostrar: levam a uma seção da Oficina
  atalhos: new Set(['simplificar', 'cores-filamentos']),
  conserto: {
    diag: null, // diagnóstico da malha (js/oficina/nucleo/diagnostico.js)
    valido: false, // false: a peça mudou depois da conferência
    previa: null, // o "depois" do conserto (antes de aplicar)
    vendo: 'depois', // na prévia: 'antes' ou 'depois'
    itens: { ...ITENS_PADRAO }, // o que consertar (as caixinhas)
    marcas: true, // marcas dos problemas na tela
    ver: null, // só um item marcado ("ver")
    avisoFechado: false,
    avisoCorFechado: false, // o aviso "este modelo tem cor própria" (3.3b)
    espessura: ESPESSURA_FOLHA, // mm das folhas (1.11b)
    lado: 'dentro', // para que lado a folha engrossa
    fora: [], // peças (índices dos objetos) que ficam fora da proposta de partes
    mapa: null, // mapa de espessura: { ligado, valores (por ponto da malha), resumo, cores, paraTela }
    forte: { modo: 'auto', resolucao: RESOLUCAO_PADRAO, cores: true }, // conserto forte (1.11c1)
    alisar: { intensidade: INTENSIDADE_PADRAO, limite: LIMITE_ALISAR, quina: QUINA_PADRAO, selecao: false }, // alisar (1.11c2)
    estimativa: null, // { chave, segundos } do refazer por voxels
    simplificar: { alvo: 0, desvio: DESVIO_SIMPLIFICAR, so: false }, // simplificar (2.9a): alvo 0 = o sugerido; so = só as peças escolhidas
    // cores do modelo para filamentos (2.9b): cores 0 = automático; porPeca { índice: 0…6 }; fora = aberturas desmarcadas;
    // juntas = grupos de tons que viram uma cor só; marcadas = tons marcados na prévia para juntar (3.3b)
    cores: { cores: 0, maximo: MAXIMO_FILAMENTOS_PADRAO, manchas: MANCHAS_PADRAO, aberturas: true, fino: true, porPeca: {}, fora: [], juntas: [], marcadas: [] },
  },
  // modo Pintar (bloco 3.1)
  tinta: {
    ativo: false,
    ferramenta: 'pincel', // 'pincel', 'borracha', 'balde', 'trocar' (uma cor por outra) ou 'gotas' (conta-gotas)
    antesDasGotas: 'pincel', // a ferramenta que volta depois do conta-gotas
    filamento: 0, // 0 = o app escolhe ao ligar o modo
    tamanho: 4, // diâmetro do pincel (mm)
    quinas: false, // grudar nas quinas: a tinta para na quina
    angulo: 30, // o que conta como quina (graus)
    alcance: 'cor', // o balde enche: 'cor' (a mesma cor), 'quina' (até a quina) ou 'solta' (a peça solta inteira)
    trocarOnde: 'modelo', // trocar cor: 'modelo' (tudo o que aparece), 'peca' (a peça tocada) ou 'selecao'
    soVisivel: false, // o balde enche só o que aparece na tela
    espelho: false, // o que se pinta de um lado sai igual do outro
    espelhoEixo: 'x', // direção: 'x' (esquerda e direita), 'y' (frente e trás) ou 'z' (cima e baixo)
    espelhoDesloca: 0, // mm a partir do meio da peça
    espelhoObjeto: 0, // a peça onde o espelho está (a última tocada)
  },
  remendo: null, // pintura nova por cima da malha leve (secoes/tela-pintada.js)
  medida: { ativo: false, pontos: [] }, // régua de medir (1.10c)
  montagem: {
    ver: false, // "Ver montada" (2.4b): as partes da divisão de volta no lugar, só na tela
    fatia: null, // fatia de teste aberta no mapa (2.7): { grupo, a, b, espessura, tamanho }
  },
  // dividir automático (2.6): a análise, a ação de cada região, a receita e o andamento
  // dividir por cor em faixas (bloco 2.8)
  faixas: { ativo: false, analise: null, objeto: null, marcadas: new Set(), deslocar: {}, alinhar: true, conector: 'biscoito', numeros: true, aplicando: false, ver: null, nTri: 0, ultimo: null, macicas: false, retas: false, antes: null },
  encontros: { ativo: false, analise: null, ver: null, trocados: new Set(), escolhas: new Map(), chanfro: true, resultado: null, aplicando: false, nTri: 0, ultimo: null }, // encaixar peças (2.10)
  purga: { analise: null, dicas: null, placa: null, faixa: false, nTri: 0, ultimo: null }, // medidor de purga (3.4a)
  // preparar boneco (2.13): planos = o que achou em cada passo; escolhas = o que a pessoa ligou ou desligou; volta = foi a uma ferramenta pelo "Ajustar"
  preparo: { ativo: false, volta: false, procurando: false, completo: false, mudou: false, forma: null, planos: {}, escolhas: {}, feitos: new Set(), ver: null, controle: null, historico: null, nTri: 0, ultimo: null,
    aplicando: false, cancelar: false, cancelado: false, fila: null, antes: null, inicio: 0, segundos: 0, // o "Fazer tudo" (2.13b)
    conferencia: null, vendoAr: false, desligados: new Set() }, // o resumo do fim e os passos desligados da última vez (2.13c)
  // pôr texto, argola… na superfície: o lugar tocado e as opções de cada um
  colocar: { ativo: false, modo: 'texto', ponto: null, normal: null, triangulo: -1, faixa: null, objeto: -1, perto: null, lugar: null, nInd: 0, contornos: null, escrito: '', situacao: 'sem-lugar', aviso: '', editando: null, aplicando: false,
    opcoes: { texto: { texto: '', fonte: TEXTO.fonte, altura: TEXTO.altura, giro: 0, jeito: 'saltado', relevo: TEXTO.relevo, fundo: TEXTO.gravado, filamento: null },
      argola: { jeito: 'argola', furo: ARGOLA.furo, parede: ARGOLA.parede, espessura: ARGOLA.espessura, giro: 0, filamento: 0 },
      carimbo: { nome: CARIMBO.nome, contato: '', fonte: CARIMBO.fonte, altura: CARIMBO.altura, fundo: CARIMBO.fundo } } }, // (guardado para a próxima peça)
  // aba Criar: a forma da vez, juntar, alinhar, repetir e a outra metade
  criar: {
    forma: 'caixa', armada: false, medidas: {}, papel: 'solido', filamento: 1, editando: null, // armada: o próximo toque na mesa põe a forma
    modo: 'somar', alvo: null, previa: null, // juntar: 'somar', 'tirar' ou 'cruzar'; alvo = quem fica no tirar; previa = o resultado na tela
    parada: null, grade: 0.1, // alinhar: a peça que não anda ('mesa' ou o número dela; null = a maior); passo do arrasto (mm)
    repetir: { jeito: 'linha', eixo: 'x', copias: 3, passo: null, colunas: 3, linhas: 2, passoX: null, passoY: null, voltas: 6, centro: 'mesa', raio: null },
    metade: { lado: 'direita', vao: 0, juntar: true },
    tocar: '', lugar: null, livre: false, abertos: new Set(), // tocar: o próximo toque escolhe uma face para 'folha' ou 'vazar'; lugar: a face onde se desenhou; livre: largura e altura do desenho separadas
    svg: null, // o SVG aberto no painel (js/oficina/secoes/svg.js)
    vazar: { padrao: 'colmeia', vao: 8, parede: 2, margem: 4, atravessa: false, face: null, quantos: 0, fundo: 0 },
    tampa: { jeito: 'dentro', trava: false, topo: 2, encaixe: 6, parede: 1.6, folga: null }, // folga: null = a do perfil do filamento
    deformar: { torcer: 0, afinar: 100, dobrar: 0, lado: 'direita', passo: null }, trelica: { celula: 12, parede: 1.6, aro: 1.6 }, // passo: o do lápis no histórico
    contas: {}, nomeNovo: { nome: '', valor: '' }, // medidas com nome: as contas da forma da vez e o nome sendo criado
    tamanhos: { nomes: ['P', 'M', 'G'], valores: {} }, guardadas: [], balcao: null, // balcao: o que fica aberto da forma que vai para lá
    aviso: '',
  },
  oco: { ativo: false, objetos: [], parede: OCO.parede, nervuras: true, furo: OCO.furo, previa: null, aviso: '', aplicando: false, editando: null, nInd: -1, ultimo: null }, // deixar oco (7.6)
  textura: { ativo: false, objeto: -1, parte: 0, filamento: 1, olha: 'lados', onde: 'tudo', camadas: [{ padrao: 'hexagono', tamanho: 6, giro: 0 }], atual: 0, fundo: 0.6, sentido: 'fora', projecao: 'triplanar', lado: 'frente', adesivo: null, largura: 40, giroDoAdesivo: 0, semSuporte: true, marcados: 0, guardada: null, previa: null, conta: null, maisOpcoes: false, aviso: '', aplicando: false, editando: null, nInd: -1, ultimo: null }, // textura em relevo (fase 5)
  lowpoly: { ativo: false, objeto: -1, facetas: LOW_POLY.facetas, estilo: 'classico', cores: 'peca', quantas: 3, filamentos: [1, 2, 3, 4], haste: LOW_POLY.haste, selecao: null, marcados: 0, previa: null, aviso: '', aplicando: false, editando: null, nInd: -1, ultimo: null }, // low poly (fase 4, item 5)
  base: { ativo: false, objeto: 0, formato: 'redonda', largura: null, espessura: BASE_PES.espessura, encaixe: 'auto', filamento: 1, corNome: 2, texto: '', fonte: BASE_PES.fonte, altura: BASE_PES.altura, previa: null, aviso: '', aplicando: false, editando: null, nInd: -1, ultimo: null }, // base para os pés (3.6)
  cabecas: { ativo: false, lista: [], escolhida: null, dados: null, pescocos: [], qual: 0, peca: null, fator: 1, giro: 0, manter: false, aplicando: false, nInd: -1, ultimo: null }, // cabeças trocáveis (7.3)
  riscar: { ativo: false, riscando: false, corte: null, objeto: null, pinos: 'auto', posicao: 'deitada', editando: null, aplicando: false, aviso: '', nInd: 0 }, // corte curvo (7.4)
  marchetaria: { ativo: false, analise: null, face: null, base: 0, profundidade: 0, umaCor: false, placas: true, aplicando: false, nTri: 0, ultimo: null }, // marchetaria (3.5)
  detalhes: { ativo: false, analise: null, marcados: new Set(), ver: null, profundidade: 0, aplicando: false, nTri: 0, ultimo: null }, // destacar detalhe (2.12)
  boneco: { ativo: false, modo: 'boneco', prop: null, emPecas: 0, montadas: null, analise: null, objeto: null, grade: null, cortes: [], rep: null, ver: null, marcando: null, controle: null, tela: null, nTri: 0, ultimo: null, reserva: 1, numeros: true, articulado: false, costas: false, aplicando: false }, // dividir boneco (7.1; articulado: 7.5)
  auto: { ativo: false, analise: null, corpo: null, acoes: [], receita: null, receitas: null, aplicando: false, cancelar: false, ver: null, nTri: 0 },
  pecas: {
    ativo: false, // modo Peças: o toque escolhe a peça inteira e arrastar move
    somar: false, // cada toque soma (ou tira) uma peça (celular)
    escolhidas: [], // índices dos objetos escolhidos
    passo: 1, // mm das setas
    copias: 1,
    copiadas: null, // Ctrl+C: { uids } (o número fixo de cada peça, ver secoes/lembrar-pecas.js)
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
    divisao: null, // caber na A1 (2.4a): a divisão planejada na tela (secoes/dividir.js)
    eixo: 'z', // 'x', 'y', 'z', 'face' ou 'livre'
    normalFace: null, // normal da face tocada por último
    objeto: null, // índice do objeto a cortar (null = todos que o plano cruza)
    valor: 0, // posição do plano na normal, a partir do canto da peça (mm)
    faixa: null, // [de, até] da posição (mm)
    secao: null, avisos: [], apoio: null,
    sola: null, // pôr de pé (3.3c): { leitura, achado, base, tipo: 'lisa' | 'cores' | 'relevo', parte, filamento }
    comando: '', textoComando: '', arrastou: 0,
    opcoes: {
      posicao: 'deitada',
      conector: 'biscoito', // 'biscoito' (padrão, etapa 2.1), 'pino', 'ima' (2.5a) ou 'nenhum'
      imaDiametro: IMA_PADRAO.diametro, imaAltura: IMA_PADRAO.altura, imaQuantos: 'auto', // ímã (2.5a)
      emenda: 'reta', emendaAltura: 'auto', emendaGiro: 0, // emenda com perfil (2.5b): 'reta', 'degrau' ou 'andorinha'
      tala: false, // tala por fora, atravessando a emenda (2.5c)
      biscoitoComprimento: BISCOITO_PADRAO.comprimento, biscoitoQuantos: 'auto',
      pinoDiametro: PINO_PADRAO.diametro, pinoComprimento: PINO_PADRAO.comprimento,
      pinoQuantos: 'auto', anguloAlvo: 10, corteManual: null,
      prioridade: 'partes', // caber na A1 (2.4a): 'partes' (menos partes) ou 'emendas' (emendas menores)
      soDeitadas: false, // caber na A1: só aceita partes que deitam (nada de placa fina em pé)
      gravarNumeros: true, // caber na A1 (2.4b): grava o par "2-3" nas faces de cada emenda
      perfilFolga: 'filamento', // perfil de folga (2.2a): 'filamento' = pelo filamento das peças, ou o id
    },
    placaPerfil: null, // perfil da placa de teste de folga (2.2b)
    sugestoes: null, // sugestões de corte nos pontos estreitos (2.3a): [{ plano, texto, … }]
    marcadas: [], // índices das sugestões marcadas para cortar
    limite: null, // "separar isto" (2.3b): { ponto, lado }: corta só o contorno deste ponto
    soContorno: true, // com limite: só este contorno (desligado: o plano inteiro)
    separar: null, // resultado do "separar isto": { dentro, leva, avisos, bom }
  },
  // perfis de folga (etapa 2.2a), lidos ao abrir o app (js/base/perfis-folga.js)
  folgas: perfisIniciais(),
  // as abas (bloco 1.15): a aba de cima, a ferramenta mostrada no painel, a aba da direita
  // e a última ferramenta usada em cada aba
  telaAbas: { aba: 'selecionar', ferramenta: 'varinha', lado: 'ajustes', ultimas: {} },
  // painel de conectores do último corte (etapa 2.1b)
  encaixes: { passoId: null, plano: 0, escolhido: null },
};

export let visualizador;
export let paineis;
export let menu;

/** Guarda as peças da tela criadas no início (as seções leem pelas variáveis acima). */
export function definirTela(pecas) {
  if ('visualizador' in pecas) visualizador = pecas.visualizador;
  if ('paineis' in pecas) paineis = pecas.paineis;
  if ('menu' in pecas) menu = pecas.menu;
}
