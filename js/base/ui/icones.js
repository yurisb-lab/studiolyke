// Ícones desenhados (SVG), no mesmo traço dos ícones do topo, no lugar dos emojis
// (bloco 1.13b). Comum a todos os apps. Usam a cor do texto (currentColor).

const TRACO = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';

const DESENHOS = {
  // conferir a malha: lupa com o visto
  conferir: `<circle cx="10.5" cy="10.5" r="6" ${TRACO}/><path d="M15 15l5 5M7.8 10.6l1.9 1.9 3.4-3.6" ${TRACO}/>`,
  // consertar tudo: chave inglesa
  consertar: `<path d="M14.5 4.2a4.6 4.6 0 0 0-5.3 6.1L4 15.5a1.8 1.8 0 0 0 2.5 2.5l5.2-5.2a4.6 4.6 0 0 0 6.1-5.3l-2.7 2.7-2.4-.4-.4-2.4z" ${TRACO}/>`,
  // conserto forte: blocos juntos
  blocos: `<path d="M4 13h7v7H4zM13 13h7v7h-7zM8.5 4h7v7h-7z" ${TRACO}/>`,
  // proporções: a pessoa de cabeça grande, com a seta de tamanho
  proporcoes: `<circle cx="9" cy="7.4" r="4.6" ${TRACO}/><path d="M6.6 12v4.4h4.8V12M7.6 16.4V21M10.4 16.4V21M19 4v16M16.6 6.4L19 4l2.4 2.4M16.6 17.6L19 20l2.4-2.4" ${TRACO}/>`,
  // pose: a pessoa de braço levantado, com a seta do giro
  pose: `<circle cx="9" cy="5.4" r="2.4" ${TRACO}/><path d="M9 7.8v7M9 14.8L6 21M9 14.8l3 6.2M9 10.2L4 13.4M9 10.2l5.4-4M15.4 14a7.4 7.4 0 0 0 3.6-6.2M16.8 9.4L19 7.4l2 2.2" ${TRACO}/>`,
  // dividir boneco: a pessoa, com as partes separadas
  boneco: `<circle cx="12" cy="5" r="2.6" ${TRACO}/><path d="M9.4 10h5.2v5H9.4zM6.6 10.6l-2.8 3M17.4 10.6l2.8 3M10.2 17.6L9 21M13.8 17.6L15 21" ${TRACO}/>`,
  // alisar: ondas ficando retas
  alisar: `<path d="M4 8c2-2.5 4-2.5 6 0s4 2.5 6 0 2.5-1.5 4-1M4 13c2-1.4 4-1.4 6 0s4 1.4 6 0 2.5-.8 4-.6M4 18h16" ${TRACO}/>`,
  // mapa de espessura: paquímetro
  espessura: `<path d="M5 4v16M5 6h14l-2.5 3H5M5 12h7M9 12v4" ${TRACO}/>`,
  // medir: régua
  regua: `<path d="M3.5 15.5l12-12 5 5-12 12z M7 12l2 2M10 9l1.5 1.5M13 6l2 2" ${TRACO}/>`,
  // pintar: pincel
  pincel: `<path d="M19.5 4.5c-3 1-7 4.6-9 7.4l2.1 2.1c2.8-2 6.4-6 6.9-9.5zM10.2 12.3c-2.2-.3-4 1.2-4 3.3 0 1.4-.8 2.4-2.2 2.9 3.6 1.5 7.7.4 8.3-3.4" ${TRACO}/>`,
  // ver: olho
  olho: `<path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" ${TRACO}/><circle cx="12" cy="12" r="2.6" ${TRACO}/>`,
  // apagar: lixeira
  lixo: `<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5.5M13.5 10.5v5.5" ${TRACO}/>`,
  // proporção travada: cadeado
  cadeado: `<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5" ${TRACO}/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" ${TRACO}/>`,
  // perfil padrão: estrela (vazia = "usar como padrão"; cheia = é o padrão)
  estrela: `<path d="M12 3.8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.4l-5.1 2.8 1.1-5.6-4.2-3.9 5.7-.7z" ${TRACO}/>`,
  'estrela-cheia': `<path d="M12 3.8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.4l-5.1 2.8 1.1-5.6-4.2-3.9 5.7-.7z" fill="currentColor" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
  // aviso: triângulo
  aviso: `<path d="M12 4l9 16H3z" ${TRACO}/><path d="M12 10v4.5M12 17.4v.1" ${TRACO}/>`,
};

// Ícones das abas e da fita de ferramentas (bloco 1.15): só o risco, todos no mesmo traço.
const RISCOS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  lupa: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 15l5 5',
  mais: 'M12 5v14M5 12h14',
  mesa: 'M3 14l9-4 9 4-9 4zM12 10V4M9.5 6.5L12 4l2.5 2.5',
  varinha: 'M4 20L15 9M17 3v3M17 10v3M12.5 7.5h3M19 7.5h3M13 11l-2-2',
  tesoura: 'M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M8.5 8L20 18M8.5 16L20 6',
  encaixe: 'M4 5h7v4.5a2.5 2.5 0 1 0 0 5V19H4zM15 5h5v14h-5v-4.5a2.5 2.5 0 0 0 0-5z',
  mover: 'M12 3v18M3 12h18M9.5 5.5L12 3l2.5 2.5M9.5 18.5L12 21l2.5-2.5M5.5 9.5L3 12l2.5 2.5M18.5 9.5L21 12l-2.5 2.5',
  girar: 'M19 12a7 7 0 1 1-2.5-5.4M17 3v4h-4',
  tamanho: 'M4 14v6h6M4 20l7-7M14 4h6v6M20 4l-7 7',
  espelhar: 'M12 3v18M9 7l-5.5 10H9zM15 7l5.5 10H15z',
  deitar: 'M4 20h16M7 16l2-9 9 2-2 7zM12 3v2',
  pe: 'M4 20h16M12 4v12M8.5 12.5L12 16l3.5-3.5M7 20v-1',
  caber: 'M4 4h16v16H4zM8 8h8v8H8z',
  placa: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  juntar: 'M4 7h9v9H4zM11 10h9v9h-9z',
  separar: 'M3 8h7v8H3zM14 8h7v8h-7zM12 4v3M12 17v3',
  copiar: 'M8 8h11v11H8zM5 15V5h10',
  simplificar: 'M12 4l8 15H4zM12 4v15M8 11.5h8',
  tampar: 'M4 9c0 6 3 11 8 11s8-5 8-11M4 9h16M8 5h8',
  filamento: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M20 12v8',
  laco: 'M12 5c5 0 8 2.2 8 5s-3.5 5-8 5-8-2.2-8-5 3-5 8-5M8 14.5c-2 1-2 4 .5 4.5',
  tudo: 'M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 8h8v8H8z',
  inverter: 'M4 4h16v16H4zM4 20L20 4M13 16h4M8 6.5v4M6 8.5h4',
  limpar: 'M5 5l14 14M19 5L5 19',
  recortar: 'M4 8V4h4M12 4h3M20 12v3M4 12v3M4 19v1h1M12 20h3M19 20h1v-1M14 4l6 6v-6z',
  isolar: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 15h16M7 19h10',
  salvas: 'M7 4h10v16l-5-4-5 4z',
  balde: 'M10 4l8 8-7 7a1.5 1.5 0 0 1-2 0l-5-5a1.5 1.5 0 0 1 0-2zM4.5 12.5H17M20 15c1 1.5 1.5 2.4 1.5 3.2a1.5 1.5 0 0 1-3 0c0-.8.5-1.7 1.5-3.2',
  borracha: 'M9 19l-5-5 9-9 7 7-7 7zM9 9l7 7M9 19h11',
  gotas: 'M14 6l4 4M12 8l4 4-7 7H5v-4zM15 7l2-2a1.8 1.8 0 0 1 2.5 2.5L17.5 9.5',
  pintar: 'M12 4c3.6 4.4 5.5 7.2 5.5 9.8a5.5 5.5 0 0 1-11 0C6.5 11.2 8.4 8.4 12 4zM9.3 14a2.8 2.8 0 0 0 2.7 2.8',
  conector: 'M3 12c3-5.3 15-5.3 18 0-3 5.3-15 5.3-18 0zM12 4v3M12 17v3',
  trocar: 'M5 9h12M14 6l3 3-3 3M19 15H7M10 12l-3 3 3 3',
  camada: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  plano: 'M3 13l13-5 5 3-13 5zM8 8V5l5-2 4 2v3M8 16v3l5 2 4-2v-5',
  sugerir: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18 16v4M16 18h4',
  comando: 'M5 7l4 4-4 4M12 16h7',
  auto: 'M4 12h5M15 6h5M15 12h5M15 18h5M9 12l6-6M9 12l6 6',
  purga: 'M4 17a8 8 0 1 1 16 0M12 17l4-5M4 17h2M18 17h2M12 9v1.5',
  detalhe: 'M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M4 3h5M15 3h5',
  carimbo: 'M9.5 13.5c0-2.5-2-3.5-2-6a4.5 4.5 0 0 1 9 0c0 2.5-2 3.5-2 6M5 17v-1.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2V17zM5 20.5h14',
  argola: 'M12 3a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M12 5.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4M5 20v-4.5h14V20M9 11v4.5M15 11v4.5',
  texto: 'M5 7V4.5h14V7M12 4.5v15M9 19.5h6',
  oco: 'M12 2.8c4.6 0 7.2 3.4 7.2 8.6S16.6 21 12 21s-7.2-4.4-7.2-9.6S7.4 2.8 12 2.8zM12 7.2l3.4 3.6v3.4c0 1.8-1.4 3-3.4 3s-3.4-1.2-3.4-3v-3.4L12 7.2zM12 17.2V21',
  textura: 'M4 3.5h16a.5.5 0 0 1 .5.5v16a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5zM3.5 9c3-2.5 5.5 2.5 8.5 0s5.5-2.5 8.5 0M3.5 15c3-2.5 5.5 2.5 8.5 0s5.5-2.5 8.5 0',
  imagem: 'M4 4h16v16H4zM4 16l4.5-5 4 4.5 2.5-2.5 5 5M15.5 9.5a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z',
  lowpoly: 'M12 2.5 20.5 8v8L12 21.5 3.5 16V8zM12 2.5 8 11l-4.5-3M12 2.5l4 8.5 4.5-3M8 11h8l-4 10.5zM3.5 16 8 11M20.5 16 16 11',
  base: 'M8.5 4.5a3.5 3.5 0 0 1 7 0V12h2.5v3H6v-3h2.5zM3 18.5c0-1.9 4-3.5 9-3.5s9 1.6 9 3.5S17 22 12 22s-9-1.6-9-3.5z',
  cabeca: 'M12 2.8a6.2 6.2 0 0 1 3.4 11.4V17H8.6v-2.8A6.2 6.2 0 0 1 12 2.8zM9.8 8.6v.6M14.2 8.6v.6M4.5 21c.6-2.4 2.3-4 4.1-4h6.8c1.8 0 3.5 1.6 4.1 4',
  curva: 'M3 15c4 0 4-8 9-8s5 5 9 3M5 5v2.5M5 11v.5M12 13.5V19M19 15v4M19 4v2',
  marchetaria: 'M4 4h16v16H4zM4 14c4-4 8 2 16-3M12 12.5V20M10 4c0 3 5 3 5 7',
  certo: 'M5 12.5l4.5 4.5L19 7.5',
  preparar: 'M4 6l1.5 1.5L8 5M11 6.5h9M4 12l1.5 1.5L8 11M11 12.5h9M4 18l1.5 1.5L8 17M11 18.5h9',
  faixas: 'M5 4h14v16H5zM5 9h14M5 14.5h14',
  montagem: 'M4 4h7v7H4zM13 13h7v7h-7zM14 4h6v6M4 14v6h6M11 11l2 2',
  fatia: 'M4 9h16v2.5H4zM4 14h16v2.5H4zM10 5h4v2h-4z',
  folga: 'M4 6v12h5V6zM15 6v12h5V6zM10.5 12h3',
  teste: 'M9 4h6M10 4v6l-5 8.5A1 1 0 0 0 6 20h12a1 1 0 0 0 1-1.5L14 10V4M8 15h8',
  ajustes: 'M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h9M17 17h3M15 15v4',
  pecas: 'M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.5 7.7L12 12l7.5-4.3M12 12v8.5',
  hist: 'M12 4a8 8 0 1 1-7.5 5.2M4 4v5h5M12 8v4.5l3 2',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 11v5.5M12 7.6v.1',
  ajuda: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 16.5v.1',
  recolher: 'M6 6l6 6-6 6M12 6l6 6-6 6',
  // aba Criar
  formas: 'M4 13h7v7H4zM12 3l4 7H8zM17 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  desenhar: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5M14 20h6',
  escrever: 'M4 18L9 5l5 13M5.8 13.5h6.4M17 5v14M15 5h4M15 19h4',
  vazar: 'M8 3l3.5 2v4L8 11 4.5 9V5zM16 3l3.5 2v4L16 11l-3.5-2V5zM12 10.5l3.5 2v4l-3.5 2-3.5-2v-4z',
  combinar: 'M9 5a5.5 5.5 0 1 0 0 11A5.5 5.5 0 0 0 9 5M15 8a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11',
  alinhar: 'M4 3v18M7 6h12v4H7zM7 14h7v4H7z',
  repetir: 'M3 9h5v6H3zM10 9h4v6h-4zM16 9h5v6h-5zM5 5h13M16 3l2 2-2 2',
  deformar: 'M6 3h12M6 21h12M6 3c0 6 12 12 12 18M18 3c0 6-12 12-12 18',
  nomes: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4',
  minhas: 'M4 5h16v5H4zM5.5 10v9h13v-9M10 13.5h4M8 5V3h8v2',
  tampas: 'M4 6h16v4H4zM6 10v10h12V10M10 3.5h4V6',
  ferragem: 'M8 4h8v4H8zM10 8v10l2 2.5 2-2.5V8M10 11.5l4-1M10 15l4-1',
  livres: 'M9 3h6M7 21h10M9 3c0 5 6 6 6 9s-6 4-8 9M15 3c0 5 3 6 3 9s-1 4-1 9M7 21',
  metade: 'M12 3v3M12 9v3M12 15v3M12 20v1M9 6L4 18h5zM15 6l5 12h-5',
  colar: 'M8 5H5v15h14V5h-3M8 3.5h8v4H8zM12 10.5v6M9 13.5h6',
  duplicar: 'M4 4h11v11H4zM18 9h2v11H9v-2M9.5 7v5M7 9.5h5',
  esconder: 'M4 4l16 16M9.5 6.5A9 9 0 0 1 12 6c5.8 0 9.2 6 9.2 6a16 16 0 0 1-3 3.5M6.5 8A15 15 0 0 0 2.8 12S6.2 18 12 18a9 9 0 0 0 3-.5',
  baixar: 'M4 20h16M12 4v11M8 11.5l4 4 4-4',
  dedo: 'M9 11V5a1.5 1.5 0 0 1 3 0v5l5 1.5c1.3.4 2 1.5 1.7 2.8L18 20h-7l-4.5-5.5a1.4 1.4 0 0 1 2-2z',
};
for (const [nome, d] of Object.entries(RISCOS)) DESENHOS[nome] = `<path d="${d}" ${TRACO}/>`;

/** O SVG de um ícone, pronto para pôr no HTML (decorativo: o texto do botão diz o que é). */
export function icone(nome, classe = 'icone') {
  const d = DESENHOS[nome];
  if (!d) throw new Error(`Ícone desconhecido: ${nome}`);
  return `<svg class="${classe}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}

export const NOMES_ICONES = Object.keys(DESENHOS);
