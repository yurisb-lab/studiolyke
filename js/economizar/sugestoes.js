// As sugestões do Economizar: o que mudar, quanto poupa, por que é melhor e o que pode acontecer.
// Regras fixas (pedido do Yuri): nunca preenchimento iluminação (relâmpago); nunca menos de 2 paredes.
//
// Cada sugestão: { id, titulo, de, para, porque, acontece, qualidade, resistencia, recomendada, travada, tipo, mudancas }.
//   tipo       'economia' | 'reforco' (gasta mais, para aguentar força) | 'regra' (sempre entra)
//   recomendada  já vem marcada; as outras mexem no visual ou têm risco: quem decide é o Yuri
//   mudancas   as trocas de verdade (ajustes.js), feitas na ordem da lista, por cima das anteriores

import { numero, valeNaPeca, daPeca, acharRelampago, comMudancas, mudarNasPecas } from './ajustes.js';
import { calcular } from './conta.js';
import { INCLINACOES } from './medir.js';

export const USOS = Object.freeze([
  { id: 'enfeite', nome: 'Enfeite', dica: 'Fica parado: o que conta é a aparência.' },
  { id: 'normal', nome: 'Uso normal', dica: 'Vai na mão, na mochila, cai no chão de vez em quando.' },
  { id: 'forca', nome: 'Aguenta força', dica: 'Suporte, gancho, encaixe: o app pode pedir mais parede.' },
].map(Object.freeze));

export const PAREDES_MIN = 2;
const MIOLO = { enfeite: 10, normal: 15, forca: 25 }; // %: acima disso, sobra
const QUASE_MACICO = 80; // %: de propósito (pino, bola de encaixe)
const PAREDES_FORCA = 4;
const TOPO = 1, FUNDO = 0.6; // mm: bastam para fechar bem
const TOPO_GRANDE = 2500; // mm² de face reta para cima: com pouco miolo pode ondular
const MULTIPLICADOR = 0.8;
const POUCO_SEM_APOIO = 5; // mm²
const GANHO_MIN = { gramas: 0.5, minutos: 3 };

const fmt = (x, casas = 2) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const mm = (x) => `${fmt(x)} mm`;
const mesmo = (a, b) => Math.abs(a - b) < 1e-6;

/** A altura de camada que o app sugere no lugar de h (null = não mexe). */
export function camadaAlvo(h) {
  if (h < 0.16 - 1e-6) return 0.16;
  if (h < 0.2 - 1e-6) return 0.2;
  return mesmo(h, 0.2) ? 0.24 : null;
}

const brilho = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return 0.299 * r + 0.587 * g + 0.114 * b; };
/** Um filamento bem claro junto com um bem escuro: a cor escura no miolo pode aparecer pela parede. */
const claroComEscuro = (cores) => cores.some((c) => brilho(c.cor) > 0.8) && cores.some((c) => brilho(c.cor) < 0.4);

const trocaDeCor = (medidas) => Object.keys(medidas.purga).length > 0;

/** Camadas de topo e fundo que dão a mesma espessura com outra altura de camada. */
const camadasPara = (espessura, h) => Math.max(3, Math.ceil(espessura / h - 0.3));

const REGRAS = [
  // --- a regra da casa ---
  ({ estado, medidas }) => {
    const mudancas = acharRelampago(estado);
    if (!mudancas.length && !medidas.relampagoGuardado) return null; // (nas faixas de altura quem troca é o aplicar.js)
    return {
      id: 'relampago', tipo: 'regra', recomendada: true, travada: true, titulo: 'Preenchimento', de: 'iluminação', para: 'grade',
      porque: 'Iluminação só segura o teto por dentro: a peça fica leve e fraca. A grade apoia a peça inteira. É regra da casa e não dá para desmarcar.',
      acontece: 'Gasta mais filamento e mais tempo que a iluminação.', qualidade: 'Topo mais bem apoiado.', resistencia: 'Aumenta bastante.', mudancas,
    };
  },
  // --- altura da camada ---
  ({ cfg, medidas, uso }) => {
    const h = numero(cfg.layer_height, 0.2), alvo = camadaAlvo(h);
    if (!alvo || medidas.faixas || !mesmo(numero(cfg.nozzle_diameter, 0.4), 0.4)) return null;
    const mudancas = [{ chave: 'layer_height', valor: String(alvo) }], mudou = [];
    for (const [lado, nome, padrao] of [['top', 'topo', 5], ['bottom', 'fundo', 3]]) {
      const n = numero(cfg[`${lado}_shell_layers`], padrao), novo = n > 0 ? Math.min(n, camadasPara(n * h, alvo)) : 0;
      if (novo !== n) { mudancas.push({ chave: `${lado}_shell_layers`, valor: String(novo) }); mudou.push(`${nome} de ${n} para ${novo}`); }
    }
    const grossa = alvo > 0.2;
    return {
      id: 'camada', tipo: 'economia', recomendada: !grossa && uso !== 'enfeite', titulo: 'Altura da camada', de: mm(h), para: mm(alvo),
      porque: `Menos camadas para imprimir${trocaDeCor(medidas) ? ' e menos trocas de cor' : ''}.${mudou.length ? ` As camadas maciças acompanham (${mudou.join(', ')}), para a espessura continuar parecida.` : ''}`,
      acontece: grossa ? 'As linhas ficam bem visíveis nas curvas e o detalhe pequeno perde definição. Texto fino pode sofrer.' : 'As linhas aparecem um pouco mais nas curvas e nos topos arredondados.',
      qualidade: grossa ? 'Cai um pouco.' : 'Cai de leve.', resistencia: 'Quase não muda.', mudancas,
    };
  },
  // --- paredes ---
  ({ cfg, uso }) => {
    const n = numero(cfg.wall_loops, 2);
    if (uso === 'forca' && n < PAREDES_FORCA) {
      return {
        id: 'paredes', tipo: 'reforco', recomendada: true, titulo: 'Paredes', de: String(n), para: String(PAREDES_FORCA),
        porque: 'Quem aguenta a força é a parede, mais que o miolo. É o melhor lugar para gastar filamento.',
        acontece: 'Gasta mais e demora mais. Furo ou encaixe justo continua com a mesma medida.', qualidade: 'Igual ou melhor.', resistencia: 'Aumenta bastante.',
        mudancas: [{ chave: 'wall_loops', valor: String(PAREDES_FORCA) }],
      };
    }
    if (uso !== 'enfeite' || n <= PAREDES_MIN) return null;
    return {
      id: 'paredes', tipo: 'economia', recomendada: true, titulo: 'Paredes', de: String(n), para: String(PAREDES_MIN),
      porque: 'Peça parada não precisa de parede grossa: 2 paredes já dão quase 0,9 mm.',
      acontece: 'Se cair no chão, quebra mais fácil. Cor muito clara pode deixar o miolo aparecer contra a luz.', qualidade: 'Quase não muda.', resistencia: 'Cai.',
      mudancas: [{ chave: 'wall_loops', valor: String(PAREDES_MIN) }],
    };
  },
  // --- preenchimento ---
  ({ cfg, medidas, uso }) => {
    const p = numero(cfg.sparse_infill_density, 15), alvo = MIOLO[uso];
    if (p <= alvo) return null;
    const topo = medidas.objetos.reduce((s, o) => s + (o ? o.cima[INCLINACOES] : 0), 0), denso = p >= QUASE_MACICO, ondula = alvo < 15 && topo > TOPO_GRANDE;
    return {
      id: 'miolo', tipo: 'economia', recomendada: !denso && !ondula, titulo: 'Preenchimento', de: `${fmt(p)}%`, para: `${alvo}%`,
      porque: 'O miolo não aparece, e quem dá a resistência são as paredes. O desenho do preenchimento continua o mesmo.',
      acontece: denso ? 'Este arquivo está quase maciço, talvez de propósito: pino, bola de encaixe e peça de apertar precisam disso. Só marque se não for o caso.'
        : ondula ? `Esta peça tem topo reto grande (${fmt(topo / 100, 0)} cm²). Com pouco miolo embaixo, ele pode ficar ondulado.`
          : alvo < 15 ? 'A peça fica mais leve e amassa mais fácil se apertar com força.' : 'A peça fica mais leve.',
      qualidade: ondula ? 'O topo pode ondular.' : 'Igual por fora.', resistencia: uso === 'forca' ? 'Cai pouco, com as 4 paredes.' : 'Cai um pouco.',
      mudancas: [{ chave: 'sparse_infill_density', valor: `${alvo}%` }],
    };
  },
  // --- topo e fundo maciços ---
  ({ cfg, uso }) => {
    if (uso === 'forca') return null;
    const h = numero(cfg.layer_height, 0.2), mudancas = [], de = [], para = [];
    for (const [lado, nome, alvo, padrao] of [['top', 'topo', TOPO, 5], ['bottom', 'fundo', FUNDO, 3]]) {
      const n = numero(cfg[`${lado}_shell_layers`], padrao), minimo = numero(cfg[`${lado}_shell_thickness`], 0), agora = Math.max(n * h, minimo), novo = camadasPara(alvo, h);
      if (!(n > 0) || agora <= alvo + 1.5 * h) continue;
      if (novo < n) mudancas.push({ chave: `${lado}_shell_layers`, valor: String(novo) });
      if (minimo > alvo) mudancas.push({ chave: `${lado}_shell_thickness`, valor: String(alvo) });
      de.push(`${nome} ${fmt(agora, 1)}`); para.push(`${nome} ${fmt(Math.max(Math.min(n, novo) * h, Math.min(minimo, alvo)), 1)}`);
    }
    if (!mudancas.length) return null;
    return {
      id: 'topo', tipo: 'economia', recomendada: true, titulo: 'Topo e fundo maciços', de: `${de.join(' e ')} mm`, para: `${para.join(' e ')} mm`,
      porque: 'Passando de 1 mm, camada maciça a mais não muda a aparência.', acontece: 'Se for lixar ou furar o topo, sobra menos material.',
      qualidade: 'Igual.', resistencia: 'Cai um pouco só no topo.', mudancas,
    };
  },
  // --- suporte ---
  ({ cfg, estado, medidas }) => {
    const l = medidas.objetos.map((o, i) => (o && numero(valeNaPeca(cfg, estado.objetos[i], 'enable_support'), 0) ? i : -1)).filter((i) => i >= 0);
    if (!l.length || medidas.suporteDeProposito) return null;
    const semUso = l.filter((i) => medidas.objetos[i].semApoio < POUCO_SEM_APOIO);
    if (semUso.length === l.length) {
      return {
        id: 'suporte', tipo: 'economia', semConta: true, recomendada: true, titulo: 'Suporte', de: 'ligado', para: 'desligado',
        porque: 'Nenhuma peça tem parte pendurada: o suporte só poderia sair à toa.', acontece: 'Nada, na posição em que a peça está. Se girar a peça no Bambu, confira de novo.',
        qualidade: 'Igual ou melhor: suporte deixa marca.', resistencia: 'Não muda.', mudancas: mudarNasPecas(estado, l, 'enable_support', '0'),
      };
    }
    // teto reto grande pede o suporte normal; o resto, árvore
    const arvore = l.filter((i) => valeNaPeca(cfg, estado.objetos[i], 'support_type') === 'normal(auto)' && medidas.objetos[i].semApoio >= POUCO_SEM_APOIO && medidas.objetos[i].tetoReto < 0.3 * medidas.objetos[i].semApoio);
    if (!arvore.length) return null;
    return {
      id: 'arvore', tipo: 'economia', semConta: true, recomendada: true, titulo: 'Tipo de suporte', de: 'normal', para: 'árvore',
      porque: 'A árvore só encosta onde precisa: costuma gastar menos e sair mais fácil.', acontece: 'Galho alto e fino pode balançar. Confira no Bambu depois de fatiar.',
      qualidade: 'Costuma deixar menos marca.', resistencia: 'Não muda.', mudancas: mudarNasPecas(estado, arvore, 'support_type', 'tree(auto)'),
    };
  },
  // --- torre à toa ---
  ({ cfg, medidas }) => {
    if (!(medidas.torreAToa > 0) || !numero(cfg.enable_prime_tower, 1) || numero(cfg.timelapse_type, 0) === 1) return null;
    return {
      id: 'torre', tipo: 'economia', recomendada: true, titulo: 'Torre de limpeza', de: 'ligada', para: 'desligada',
      porque: 'Cada camada tem uma cor só: as poucas trocas não precisam da torre.', acontece: 'Na camada da troca pode ficar um fiapo ou um pontinho da outra cor.',
      qualidade: 'Quase não muda.', resistencia: 'Não muda.', mudancas: [{ chave: 'enable_prime_tower', valor: '0' }],
    };
  },
  // --- purga dentro do miolo ---
  ({ cfg, estado, medidas }) => {
    if (!numero(cfg.enable_prime_tower, 1) || !trocaDeCor(medidas) || medidas.torreAToa > 0) return null; // (só funciona com a torre)
    const l = medidas.objetos.map((o, i) => (o && !numero(valeNaPeca(cfg, estado.objetos[i], 'flush_into_infill'), 0) ? i : -1)).filter((i) => i >= 0);
    if (!l.length) return null;
    const mancha = claroComEscuro(medidas.cores) && numero(cfg.wall_loops, 2) <= 2;
    return {
      id: 'purga-miolo', tipo: 'economia', recomendada: !mancha, titulo: 'Purga no preenchimento', de: 'vai para o lixo', para: 'vira miolo da peça',
      porque: 'O filamento da troca de cor é usado por dentro, onde ninguém vê.',
      acontece: mancha ? 'Tem cor bem clara e bem escura juntas, com 2 paredes: o escuro pode aparecer por trás do claro. Com 3 paredes o risco cai.' : 'O miolo sai misturado de cores. Só aparece se a peça quebrar ou se o filamento for transparente.',
      qualidade: mancha ? 'Pode manchar o claro.' : 'Igual por fora.', resistencia: 'Não muda.', mudancas: mudarNasPecas(estado, l, 'flush_into_infill', '1'),
    };
  },
  // --- menos purga por troca ---
  ({ cfg, medidas }) => {
    const m = numero(cfg.flush_multiplier, 1);
    if (!trocaDeCor(medidas) || m <= MULTIPLICADOR + 0.05) return null;
    return {
      id: 'multiplicador', tipo: 'economia', recomendada: false, titulo: 'Purga por troca de cor', de: `${fmt(m * 100, 0)}%`, para: `${fmt(MULTIPLICADOR * 100, 0)}%`,
      porque: 'A tabela do Bambu tem folga: muitas trocas limpam com menos.', acontece: 'A cor nova pode sair suja nas primeiras linhas, mais ainda do escuro para o claro. Teste numa peça pequena antes.',
      qualidade: 'Pode manchar.', resistencia: 'Não muda.', mudancas: [{ chave: 'flush_multiplier', valor: String(MULTIPLICADOR) }],
    };
  },
];

/**
 * O estado depois das sugestões escolhidas, na ordem das regras: cada uma olha o que a anterior deixou
 * (o topo, por exemplo, usa a altura de camada nova). ids = null: todas as que existirem.
 */
function percorrer(estado, medidas, uso, ids) {
  let e = estado;
  const feitas = [];
  for (const regra of REGRAS) {
    const s = regra({ estado: e, cfg: e.cfg, medidas, uso });
    if (!s || !(s.travada || ids.has(s.id))) continue;
    e = comMudancas(e, s.mudancas);
    feitas.push(s);
  }
  return { estado: e, feitas };
}

const menos = (a, b) => ({ gramas: a.gramas - b.gramas, minutos: a.minutos - b.minutos });

/** Todas as sugestões para o uso, cada uma com o ganho dela sozinha: { gramas, minutos } (negativo = gasta mais) ou null. */
export function sugerir(estado, medidas, uso) {
  // o que está errado (regra da casa) entra antes: as outras são comparadas já com ele certo
  const certo = percorrer(estado, medidas, uso, new Set()).estado, base = calcular(medidas, certo), l = [];
  for (const regra of REGRAS) {
    const antes = regra({ estado, cfg: estado.cfg, medidas, uso });
    if (!antes) continue;
    // (o app não sabe quanto a iluminação gastava: sem número)
    if (antes.travada) { l.push({ ...antes, ganho: null }); continue; }
    const ganho = antes.semConta ? null : menos(base, calcular(medidas, comMudancas(certo, antes.mudancas)));
    if (antes.tipo === 'economia' && ganho && ganho.gramas < GANHO_MIN.gramas && ganho.minutos < GANHO_MIN.minutos) continue;
    // economiza de um lado e gasta do outro: só vale se não piorar
    if (antes.tipo === 'economia' && ganho && (ganho.gramas < -GANHO_MIN.gramas || ganho.minutos < -GANHO_MIN.minutos)) continue;
    l.push({ ...antes, ganho });
  }
  const peso = (s) => (s.tipo === 'regra' ? 3e6 : s.tipo === 'reforco' ? 2e6 : (s.recomendada ? 1e6 : 0) + (s.ganho ? s.ganho.gramas + s.ganho.minutos / 5 : 0));
  return l.sort((a, b) => peso(b) - peso(a));
}

export const recomendadas = (sugestoes) => new Set(sugestoes.filter((s) => s.recomendada).map((s) => s.id));

/** Hoje e depois das escolhidas: { hoje, depois, feitas (com o de → para que foi para o arquivo), estado, mudancas }. */
export function comEscolhas(estado, medidas, uso, ids) {
  const r = percorrer(estado, medidas, uso, ids);
  return { hoje: calcular(medidas, estado), depois: calcular(medidas, r.estado), feitas: r.feitas, estado: r.estado, mudancas: r.feitas.flatMap((s) => s.mudancas) };
}

/** Ajustes que podem estar guardados na peça e por isso não seguem o projeto. */
const PROPRIOS = { layer_height: 'altura da camada', wall_loops: 'paredes', sparse_infill_density: 'preenchimento', top_shell_layers: 'topo', bottom_shell_layers: 'fundo' };

/** O que vale saber, mas o app não muda sozinho: [texto]. */
export function dicas(estado, medidas) {
  const { cfg } = estado, r = [], vivas = medidas.objetos.map((o, i) => (o ? i : -1)).filter((i) => i >= 0);
  if (!medidas.doBambu) r.push('Este arquivo não traz ajustes de impressão. A conta parte do perfil da sua A1 (0,16 mm, 2 paredes, 15%), e o 3MF sai com ele.');
  if (medidas.corDeImagem) r.push('As cores deste modelo vêm de uma imagem e não vão no 3MF. Antes de economizar, passe pela Oficina: Cor, Cores do modelo para filamentos.');
  const comSuporte = vivas.filter((i) => numero(valeNaPeca(cfg, estado.objetos[i], 'enable_support'), 0) && medidas.objetos[i].semApoio >= POUCO_SEM_APOIO);
  if (comSuporte.length) r.push('O suporte não entra na conta dos gramas nem do tempo. O número certo aparece no Bambu Studio.');
  const penduradas = vivas.filter((i) => !numero(valeNaPeca(cfg, estado.objetos[i], 'enable_support'), 0) && medidas.objetos[i].semApoio > 50);
  if (penduradas.length) r.push(`O suporte está desligado e ${penduradas.length === 1 ? `"${estado.objetos[penduradas[0]].nome}" tem` : `${penduradas.length} peças têm`} parte virada para baixo sem apoio. Confira no Bambu antes de imprimir.`);
  if (medidas.giro) r.push(`${medidas.giro.jeito[0].toUpperCase()}${medidas.giro.jeito.slice(1)} a peça "${medidas.giro.nome}" pouparia uns ${fmt(medidas.giro.economia, 0)} g de purga. Dá para fazer na Oficina: Cor, Purga, Como gastar menos.`);
  if (medidas.copias) r.push(`A purga é a mesma para uma peça ou para várias na placa. Imprimindo ${medidas.copias.vezes} de uma vez, cada uma sai com uns ${fmt(medidas.copias.gramas / medidas.copias.vezes, 0)} g de purga em vez de ${fmt(medidas.copias.gramas, 0)} g.`);
  if (medidas.faixas) r.push('Este arquivo tem alturas de camada diferentes por faixa. O app não mexe na altura da camada para não estragar isso.');
  for (const [k, nome] of Object.entries(PROPRIOS)) {
    const n = vivas.filter((i) => daPeca(estado.objetos[i].config, k) !== undefined).length;
    if (n) r.push(`${n === 1 ? '1 peça tem ajuste próprio' : `${n} peças têm ajuste próprio`} de ${nome}: ${n === 1 ? 'fica como está' : 'ficam como estão'}.`);
  }
  return r;
}
