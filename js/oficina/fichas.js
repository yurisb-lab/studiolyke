// Fichas das operações da Oficina: o que a página precisa saber de cada uma (nome no
// histórico, se dá para editar, se é pesada, se muda os triângulos) sem baixar o código
// dela. O código (js/oficina/ops/…) é carregado na primeira vez que a operação é usada:
// no worker, antes de refazer as receitas; na página, antes de desfazer.

import { ESTADO_MAXIMO } from '../base/io/pintura-bambu.js';
import { resumoDaForma } from '../base/formas3d/tabela.js';
import {
  RESOLUCAO_PADRAO, LIMITE_PADRAO, PROFUNDIDADE_PADRAO, PROFUNDIDADE_MIN, PROFUNDIDADE_MAX, BORDA_MAX,
  MAXIMO_FILAMENTOS_PADRAO,
} from './padroes.js';

const umaCasa = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const duasCasas = (x) => String(Number(x.toFixed(2))).replace('.', ',');
export const mmTexto = (v) => (Math.round(v * 100) / 100).toLocaleString('pt-BR');
const NOMES_SUAVIZAR = ['', 'leve', 'forte'];

/** Opções da receita de separar por cor, com os limites e os valores padrão. */
export function opcoesDaReceita(p = {}) {
  const num = (v, padrao, lo, hi) => {
    const n = Number(v);
    return v != null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : padrao;
  };
  const suav = Number(p.suavizar);
  return {
    todas: !!p.todas,
    profundidade: num(p.profundidade, PROFUNDIDADE_PADRAO, PROFUNDIDADE_MIN, PROFUNDIDADE_MAX),
    direcao: ['x', 'y', 'z'].includes(p.direcao) ? p.direcao : 'normais',
    borda: num(p.borda, 0, -BORDA_MAX, BORDA_MAX),
    suavizar: suav === 1 || suav === 2 ? suav : 0,
    juntar: Array.isArray(p.juntar) ? [...new Set(p.juntar.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= ESTADO_MAXIMO))] : [],
    completar: p.completar !== false,
    filamento: Number(p.filamento) > 0 ? Math.round(Number(p.filamento)) : 0,
  };
}

const NOMES_JUNTAR = { somar: 'Juntar formas', tirar: 'Tirar de', cruzar: 'Cruzar formas' };

export const FICHAS = {
  // aba Criar: formas prontas (C1), juntar e separar (C2)
  'forma-por': {
    tipo: 'forma-por',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const i = (p.itens || [])[0];
      if (i && p.nome) return p.nome;
      return i ? `${i.papel === 'furo' ? 'Furo: ' : ''}${resumoDaForma(i.forma, i.medidas)}` : 'Forma';
    },
    carregar: () => import('./ops/formas.js').then((m) => m.formaPor),
  },
  'forma-medidas': {
    tipo: 'forma-medidas',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => `Medidas: ${resumoDaForma(p.forma, p.medidas)}`,
    carregar: () => import('./ops/formas.js').then((m) => m.formaMedidas),
  },
  'forma-juntar': {
    tipo: 'forma-juntar',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => `${NOMES_JUNTAR[p.modo] || NOMES_JUNTAR.somar}${p.nome ? ` ${p.nome}` : ''}`,
    carregar: () => import('./ops/formas-juntar.js').then((m) => m.formaJuntar),
  },
  'forma-separar': {
    tipo: 'forma-separar',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => `Separar formas${p.nome ? ` de ${p.nome}` : ''}`,
    carregar: () => import('./ops/formas-juntar.js').then((m) => m.formaSeparar),
  },
  // torcer, afinar e dobrar (C9c)
  'forma-deformar': {
    tipo: 'forma-deformar',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => [p.torcer ? `Torcer ${p.torcer}°` : '', p.afinar && p.afinar !== 100 ? `Afinar ${p.afinar} %` : '', p.dobrar ? `Dobrar ${p.dobrar}°` : ''].filter(Boolean).join(', ') + (p.nome ? ` em ${p.nome}` : ''),
    carregar: () => import('./ops/deformar.js').then((m) => m.formaDeformar),
  },
  // medidas com nome, tamanhos e formas guardadas (C8)
  'forma-nomes': {
    tipo: 'forma-nomes',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => `Medidas do projeto${p.mudou ? `: ${p.mudou}` : ''}`,
    carregar: () => import('./ops/formas-nomes.js').then((m) => m.formaNomes),
  },
  'forma-tamanhos': {
    tipo: 'forma-tamanhos',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => `Tamanhos ${(p.tamanhos || []).map((t) => t.nome).join(', ')}`,
    carregar: () => import('./ops/formas-nomes.js').then((m) => m.formaTamanhos),
  },
  'forma-guardada': {
    tipo: 'forma-guardada',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p) => p.nome || 'Forma guardada',
    carregar: () => import('./ops/formas-nomes.js').then((m) => m.formaGuardada),
  },
  recortar: {
    tipo: 'recortar',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const onde = p.posicao === 'no-lugar' ? ', no lugar' : '';
      return `Recortar ${p.nome || 'a seleção'}${onde}`;
    },
    carregar: () => import('./ops/recortar.js').then((m) => m.recortar),
  },
  cortar: {
    tipo: 'cortar',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const n = (p.planos || []).length;
      const onde = p.nome || (n > 1 ? `em ${n} planos` : 'a peça');
      const nc = Array.isArray(p.conectores) ? p.conectores.length : -1;
      const em = p.emenda && p.emenda.tipo && p.emenda.tipo !== 'reta' ? p.emenda.tipo : null;
      const com = em ? `, com ${em === 'andorinha' ? 'rabo de andorinha' : 'degrau'}` : nc === 0 ? ', sem conectores' : nc > 0 ? `, ${nc === 1 ? '1 conector' : `${nc} conectores`} à mão` : p.boneco ? ', com encaixes' : p.ima ? ', com ímã' : p.biscoito ? ', com biscoito' : p.pino ? ', com pino' : '';
      const comTala = p.tala && !em ? (com && com !== ', sem conectores' ? ' e tala' : ', com tala') : '';
      const f = p.escala && Number(p.escala.fator);
      const tam = f && Math.abs(f - 1) > 1e-9 ? `, tamanho ${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} %` : '';
      // folga fora do comum (perfil de folga, 2.2a) aparece no rótulo
      const fg = (em && p.emenda.folga) ?? (p.biscoito && p.biscoito.folga) ?? (p.pino && p.pino.folga) ?? (p.ima && p.ima.folga) ?? (p.tala && p.tala.folga);
      const folga = (em || p.tala || nc !== 0) && fg != null && Math.abs(fg - 0.15) > 1e-9 ? `, folga ${fg.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} mm` : '';
      if (p.curva) return `Corte curvo em ${p.nome || 'a peça'}${p.pino ? '' : ' (só cola)'}${p.pino ? folga : ''}${p.posicao === 'no-lugar' ? ', no lugar' : ''}${tam}`;
      return `Cortar ${onde}${comTala && com === ', sem conectores' ? '' : com}${comTala}${folga}${p.posicao === 'no-lugar' ? ', no lugar' : ''}${tam}`;
    },
    carregar: () => import('./ops/cortar.js').then((m) => m.cortar),
  },
  'por-de-pe': {
    tipo: 'por-de-pe',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const corte = p.corte > 0.005 ? `, corte de ${umaCasa(p.corte)} mm embaixo` : '';
      const sola = corte && p.sola ? ', desenho da sola em cor' : '';
      return `Pôr de pé ${p.nome || 'a peça'}${corte}${sola}`;
    },
    carregar: () => import('./ops/por-de-pe.js').then((m) => m.porDePe),
  },
  incrustar: {
    tipo: 'incrustar',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const o = opcoesDaReceita(p);
      const onde = p.todas ? 'todas as cores' : p.nome || 'a seleção';
      const extras = [];
      if (o.borda) extras.push(`borda ${o.borda > 0 ? '+' : ''}${mmTexto(o.borda)} mm`);
      if (o.suavizar) extras.push(`suavizada ${NOMES_SUAVIZAR[o.suavizar]}`);
      if (o.juntar.length) extras.push(`junto com ${o.juntar.join(', ')}`);
      if (o.filamento && !p.todas) extras.push(`camada no filamento ${o.filamento}`);
      return `Separar por cor: ${onde}, ${mmTexto(o.profundidade)} mm${extras.length ? ` (${extras.join(', ')})` : ''}`;
    },
    carregar: () => import('./ops/incrustar.js').then((m) => m.incrustar),
  },
  pintar: {
    tipo: 'pintar',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const f = p.filamento > 0 ? `filamento ${p.filamento}` : `filamento novo${p.cor ? ` (${p.cor})` : ''}`;
      return `Pintar ${p.nome || 'a seleção'} com o ${f}`;
    },
    carregar: () => import('./ops/pintar.js').then((m) => m.pintar),
  },
  'pincel-cor': {
    tipo: 'pincel-cor',
    editavel: false,
    pesada: false,
    limpaSelecao: false,
    rotulo(p = {}) {
      const lado = p.espelho ? ' (espelhado)' : '';
      return p.filamento > 0 ? `Pincel, filamento ${p.filamento}${lado}` : `Borracha${lado}`;
    },
    carregar: () => import('./ops/pincel-cor.js').then((m) => m.pincelCor),
  },
  'balde-cor': {
    tipo: 'balde-cor',
    editavel: false,
    pesada: false,
    limpaSelecao: false,
    rotulo(p = {}) {
      const onde = { cor: 'a cor', quina: 'até a quina', solta: 'a peça solta', selecao: 'uma cor da seleção' }[p.alcance] || 'a região';
      return `Balde, filamento ${p.filamento || '?'}: ${onde}${p.espelho ? ' (espelhado)' : ''}`;
    },
    carregar: () => import('./ops/balde-cor.js').then((m) => m.baldeCor),
  },
  'trocar-cor': {
    tipo: 'trocar-cor',
    editavel: false,
    pesada: false,
    limpaSelecao: false,
    rotulo(p = {}) {
      return `Trocar cor: filamento ${p.de || '?'} → ${p.para || '?'} ${p.nome ? `em ${p.nome}` : 'no modelo todo'}`;
    },
    carregar: () => import('./ops/trocar-cor.js').then((m) => m.trocarCor),
  },
  endireitar: {
    tipo: 'endireitar',
    editavel: false,
    pesada: true,
    limpaSelecao: false,
    rotulo(p = {}) {
      const n = (p.bordas || []).length;
      return `Endireitar ${n === 1 ? 'a borda' : `${n} bordas`} da cor${p.nome ? ` de ${p.nome}` : ''}`;
    },
    carregar: () => import('./ops/endireitar.js').then((m) => m.endireitar),
  },
  'faixas-macicas': {
    tipo: 'faixas-macicas',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p = {}) {
      return `Faixas maciças${p.nome ? ` em ${p.nome}` : ''}`;
    },
    carregar: () => import('./ops/faixas-macicas.js').then((m) => m.faixasMacicas),
  },
  'destacar-detalhe': {
    tipo: 'destacar-detalhe',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p = {}) {
      const n = (p.detalhes || []).length;
      return `${n > 1 ? `Destacar ${n} detalhes` : 'Destacar detalhe'}${p.nome ? ` de ${p.nome}` : ''}`;
    },
    carregar: () => import('./ops/destacar.js').then((m) => m.destacarDetalhe),
  },
  marchetaria: {
    tipo: 'marchetaria',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p = {}) => `Marchetaria${p.nome ? ` em ${p.nome}` : ''}`,
    carregar: () => import('./ops/marchetaria.js').then((m) => m.marchetaria),
  },
  texto: {
    tipo: 'texto',
    editavel: true, // (o lápis abre o painel do Texto: secoes/colocar.js)
    pesada: true,
    limpaSelecao: true,
    rotulo: (p = {}) => `${p.carimbo ? 'Carimbo' : 'Texto'} "${p.texto || ''}"${p.modo === 'gravado' && !p.carimbo ? ' gravado' : ''}${p.nome ? ` em ${p.nome}` : ''}`,
    carregar: () => import('./ops/texto.js').then((m) => m.texto),
  },
  'trocar-cabeca': {
    tipo: 'trocar-cabeca',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    precisaAnexo: true,
    rotulo: (p = {}) => `Cabeça "${p.nome || ''}"${p.peca ? ` em ${p.peca}` : ''}${p.fator && Math.abs(p.fator - 1) > 0.001 ? `, ${Math.round(p.fator * 100)} %` : ''}`,
    carregar: () => import('./ops/trocar-cabeca.js').then((m) => m.trocarCabeca),
  },
  argola: {
    tipo: 'argola',
    editavel: true, // (idem)
    pesada: true,
    limpaSelecao: true,
    rotulo: (p = {}) => `${p.modo === 'furo' ? `Furo de ${Number(p.furo).toLocaleString('pt-BR')} mm` : 'Argola'}${p.nome ? ` em ${p.nome}` : ''}`,
    carregar: () => import('./ops/argola.js').then((m) => m.argola),
  },
  oco: {
    tipo: 'oco',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p = {}) => `Deixar oco${p.nome ? ` "${p.nome}"` : ''}: parede de ${Number(p.parede).toLocaleString('pt-BR')} mm`,
    carregar: () => import('./ops/oco.js').then((m) => m.oco),
  },
  'base-pes': {
    tipo: 'base-pes',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p = {}) => `Base${p.nome ? ` para "${p.nome}"` : ' para os pés'}${p.texto ? `, com "${p.texto}"` : ''}`,
    carregar: () => import('./ops/base-pes.js').then((m) => m.basePes),
  },
  textura: {
    tipo: 'textura',
    editavel: true,
    pesada: true,
    rotulo: (p = {}) => (p.tirar ? `Tirar a textura${p.nome ? ` de "${p.nome}"` : ''}` : `Textura ${(p.camadas || []).map((c) => ({ madeira: 'madeira', pedra: 'pedra', couro: 'couro', tecido: 'tecido', grip: 'grip', hexagono: 'hexágono', escamas: 'escamas', lyke: 'L.Y.K.E', foto: 'de foto' }[c.padrao])).join(' + ')}${p.nome ? ` em "${p.nome}"` : ''}`),
    carregar: () => import('./ops/textura.js').then((m) => m.textura),
  },
  'low-poly': {
    tipo: 'low-poly',
    editavel: true,
    pesada: true,
    limpaSelecao: true,
    rotulo: (p = {}) => `Low poly${p.nome ? ` em "${p.nome}"` : ''}: ${Number(p.facetas || 0).toLocaleString('pt-BR')} facetas${{ iguais: ', triângulos iguais', cristal: ', cristal', aramado: ', aramado' }[p.estilo] || ''}`,
    carregar: () => import('./ops/low-poly.js').then((m) => m.lowPoly),
  },
  consertar: {
    tipo: 'consertar',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p) {
      const r = p && p.resumo;
      return r ? `Consertar malha (${r})` : 'Consertar malha';
    },
    carregar: () => import('./ops/consertar.js').then((m) => m.consertar),
  },
  fundir: {
    tipo: 'fundir',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p = {}) {
      if (p.modo === 'voxels') return `Refazer a malha (${String(p.resolucao || RESOLUCAO_PADRAO).replace('.', ',')} mm)`;
      return 'Fundir num corpo só';
    },
    carregar: () => import('./ops/fundir.js').then((m) => m.fundir),
  },
  alisar: {
    tipo: 'alisar',
    editavel: false,
    pesada: true,
    limpaSelecao: false,
    rotulo(p = {}) {
      const onde = p.selecao ? ' da seleção' : '';
      return `Alisar a superfície${onde} (${duasCasas(Number(p.limite ?? LIMITE_PADRAO))} mm)`;
    },
    carregar: () => import('./ops/alisar.js').then((m) => m.alisar),
  },
  proporcoes: {
    tipo: 'proporcoes',
    editavel: false,
    pesada: true,
    limpaSelecao: false,
    rotulo(p = {}) {
      const so = (p.partes || []).every((x) => Math.abs(x.pct - 100) <= 0.05);
      return `${so ? 'Pose' : 'Proporções'}: ${p.resumo || p.nome || 'boneco'}`;
    },
    carregar: () => import('./ops/proporcoes.js').then((m) => m.proporcoes),
  },
  simplificar: {
    tipo: 'simplificar',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p = {}) {
      const n = Array.isArray(p.objetos) ? p.objetos.length : 0;
      const onde = n === 1 && p.nome ? ` ${p.nome}` : n > 1 ? ` ${n} peças` : '';
      const alvo = Number(p.alvo) || 0;
      const quanto = alvo >= 1e6 ? `${umaCasa(alvo / 1e6)} ${alvo >= 2e6 ? 'milhões' : 'milhão'} de` : `${Math.round(alvo / 1000).toLocaleString('pt-BR')} mil`;
      return `Simplificar${onde} para ${quanto} triângulos`;
    },
    carregar: () => import('./ops/simplificar.js').then((m) => m.simplificar),
  },
  'cores-filamentos': {
    tipo: 'cores-filamentos',
    editavel: false,
    pesada: true,
    limpaSelecao: false,
    rotulo(p = {}) {
      const max = Number(p.maximo) || MAXIMO_FILAMENTOS_PADRAO;
      const cores = Number(p.cores) || 0;
      const porPeca = cores ? `${cores} por peça, ` : '';
      return `Cores do modelo para filamentos (${porPeca}até ${max})`;
    },
    carregar: () => import('./ops/cores-filamentos.js').then((m) => m.coresFilamentos),
  },
  'tampar-aberturas': {
    tipo: 'tampar-aberturas',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p = {}) {
      const n = Array.isArray(p.fora) ? p.fora.length : 0;
      return n ? `Tampar as aberturas (menos ${n})` : 'Tampar as aberturas';
    },
    carregar: () => import('./ops/tampar-aberturas.js').then((m) => m.tamparAberturas),
  },
  'encaixar-pecas': {
    tipo: 'encaixar-pecas',
    editavel: false,
    pesada: true,
    limpaSelecao: true,
    rotulo(p = {}) {
      const n = Array.isArray(p.pares) ? p.pares.length : 0;
      return `Encaixar peças (${n === 1 ? (p.nome || '1 encaixe') : `${n} encaixes`}, folga ${duasCasas(Number(p.folga ?? 0.15))} mm${p.escala ? `, tamanho ${duasCasas(p.escala.fator * 100)} %` : ''})`;
    },
    carregar: () => import('./ops/encaixar-pecas.js').then((m) => m.encaixarPecas),
  },
};
