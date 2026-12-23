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

/** O SVG de um ícone, pronto para pôr no HTML (decorativo: o texto do botão diz o que é). */
export function icone(nome, classe = 'icone') {
  const d = DESENHOS[nome];
  if (!d) throw new Error(`Ícone desconhecido: ${nome}`);
  return `<svg class="${classe}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}

export const NOMES_ICONES = Object.keys(DESENHOS);
