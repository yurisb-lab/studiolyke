// As formas prontas da aba Criar (C1b e C1c), numa tabela só: nome, medidas, limites e o
// desenho do botão. Só dados: a malha de cada uma sai de js/base/formas3d/gerar.js.
//
// Cada medida: { id, nome, padrao, min, max, passo, eixo, inteiro, mm }
//   eixo   em que direção a medida cresce: 'x', 'y', 'z', 'xy' ou 'todos'. Serve para o
//          "Tamanho" da mesa virar medida de verdade (js/base/formas3d/objeto.js)
//   mm     false = não é comprimento (quantidade de lados, de pontas…)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { PADROES_DE_VAZADO } from '../vazados.js';
import { CAMINHOS, PERFIS, acertarTracado, caixaDoTracado } from '../tracado.js';
import { FORMAS_MAIS } from './tabela-mais.js';

export { PARAFUSOS, JEITOS_DA_TAMPA, medidasDaRosca } from './tabela-mais.js';

const m = (id, nome, padrao, eixo, extra = {}) => ({ id, nome, padrao, min: 0.4, max: 256, passo: 0.1, eixo, inteiro: false, mm: true, ...extra });
const quantos = (id, nome, padrao, min, max) => ({ id, nome, padrao, min, max, passo: 1, eixo: '', inteiro: true, mm: false });

const largura = (v) => m('largura', 'Largura', v, 'x');
const fundo = (v) => m('fundo', 'Profundidade', v, 'y');
const altura = (v) => m('altura', 'Altura', v, 'z');
const diametro = (v, nome = 'Diâmetro') => m('diametro', nome, v, 'xy');
const canto = m('canto', 'Canto', 0, 'todos', { min: 0, max: 128 });
const espessura = (v) => m('altura', 'Espessura', v, 'z');
const desenho = (nome) => [m('largura', nome || 'Tamanho', 40, 'xy', { min: 3 }), espessura(4)];

/** Como o canto pode ser: { id, nome }. */
export const JEITOS_DO_CANTO = Object.freeze([
  { id: 'redondo', nome: 'Redondo' },
  { id: 'chanfro', nome: 'Chanfro' },
]);
/** Quais cantos: todos, ou só os que ficam em pé (o fundo continua plano na mesa). */
export const ONDE_O_CANTO = Object.freeze([
  { id: 'todos', nome: 'Todos' },
  { id: 'pe', nome: 'Só os em pé' },
]);

/** As formas, na ordem dos botões. grupo: 'volume' ou 'contorno'. */
export const FORMAS = Object.freeze([
  { id: 'caixa', nome: 'Caixa', grupo: 'volume', medidas: [largura(30), fundo(30), altura(20), canto], cantos: true },
  { id: 'cilindro', nome: 'Cilindro', grupo: 'volume', medidas: [diametro(30), altura(20), canto], cantos: 'borda' },
  { id: 'esfera', nome: 'Esfera', grupo: 'volume', medidas: [m('diametro', 'Diâmetro', 30, 'todos')] },
  { id: 'meia-esfera', nome: 'Meia esfera', grupo: 'volume', medidas: [m('diametro', 'Diâmetro', 30, 'todos')] },
  { id: 'cone', nome: 'Cone', grupo: 'volume', medidas: [diametro(30, 'Embaixo'), m('ponta', 'Em cima', 0, 'xy', { min: 0 }), altura(30)] },
  { id: 'tubo', nome: 'Tubo', grupo: 'volume', medidas: [diametro(30, 'Por fora'), m('furo', 'Por dentro', 24, 'xy', { max: 255 }), altura(20)] },
  { id: 'rosquinha', nome: 'Rosquinha', grupo: 'volume', medidas: [m('diametro', 'Diâmetro', 40, 'todos', { min: 1.2 }), m('grossura', 'Grossura', 8, 'todos', { max: 127 })] },
  { id: 'cunha', nome: 'Cunha', grupo: 'volume', medidas: [largura(30), fundo(30), altura(20)] },
  { id: 'piramide', nome: 'Pirâmide', grupo: 'volume', medidas: [largura(30), fundo(30), altura(30)] },
  { id: 'prisma', nome: 'Prisma', grupo: 'volume', medidas: [quantos('lados', 'Lados', 6, 3, 12), diametro(30, 'De ponta a ponta'), altura(20)] },
  { id: 'capsula', nome: 'Cápsula', grupo: 'volume', medidas: [m('diametro', 'Diâmetro', 15, 'todos'), m('altura', 'Comprimento', 40, 'todos')] },
  { id: 'placa', nome: 'Placa', grupo: 'contorno', medidas: [largura(60), fundo(40), m('canto', 'Canto', 5, 'xy', { min: 0, max: 128 }), espessura(4)] },
  { id: 'estrela', nome: 'Estrela', grupo: 'contorno', medidas: [quantos('pontas', 'Pontas', 5, 3, 24), diametro(40, 'De ponta a ponta'), m('miolo', 'Miolo', 18, 'xy'), espessura(4)] },
  { id: 'coracao', nome: 'Coração', grupo: 'contorno', medidas: desenho(), desenho: 'coracao' },
  { id: 'flor', nome: 'Flor', grupo: 'contorno', medidas: desenho(), desenho: 'flor' },
  { id: 'lua', nome: 'Lua', grupo: 'contorno', medidas: desenho(), desenho: 'lua' },
  { id: 'nuvem', nome: 'Nuvem', grupo: 'contorno', medidas: desenho(), desenho: 'nuvem' },
  { id: 'cruz', nome: 'Cruz', grupo: 'contorno', medidas: desenho(), desenho: 'cruz' },
  { id: 'borboleta', nome: 'Borboleta', grupo: 'contorno', medidas: desenho(), desenho: 'borboleta' },
  { id: 'coroa', nome: 'Coroa', grupo: 'contorno', medidas: desenho(), desenho: 'coroa' },
  { id: 'laco', nome: 'Laço', grupo: 'contorno', medidas: desenho(), desenho: 'laco' },
  { id: 'seta', nome: 'Seta', grupo: 'contorno', medidas: [m('largura', 'Comprimento', 50, 'x', { min: 3 }), m('fundo', 'Ponta', 30, 'y', { min: 2 }), m('haste', 'Haste', 14, 'y', { min: 1 }), espessura(4)] },
  { id: 'engrenagem', nome: 'Engrenagem', grupo: 'contorno', medidas: [quantos('dentes', 'Dentes', 12, 6, 60), diametro(40, 'Por fora'), m('dente', 'Altura do dente', 4, 'xy'), m('furo', 'Furo do meio', 6, 'xy', { min: 0 }), espessura(6)] },
  // cantos curvos para dentro: preenchem o encontro de duas peças (C6d)
  { id: 'reforco', nome: 'Canto curvo', grupo: 'volume', medidas: [m('largura', 'Comprimento', 30, 'x'), m('raio', 'Tamanho', 8, 'todos')] },
  { id: 'saia', nome: 'Pé curvo', grupo: 'volume', medidas: [m('diametro', 'Diâmetro do meio', 15, 'todos'), m('raio', 'Tamanho', 6, 'todos', { max: 100 })] },
  // as que a pessoa faz: não têm botão entre as prontas (nascem em Desenhar e Escrever)
  { id: 'desenho', nome: 'Desenho', grupo: 'feita', dado: 'tracado', medidas: [largura(40), fundo(40), espessura(10)] },
  { id: 'torno', nome: 'Peça girada', grupo: 'feita', dado: 'tracado', medidas: [diametro(64), altura(80), { ...m('volta', 'Volta', 360, '', { min: 5, max: 360, passo: 5 }), mm: false }, m('parede', 'Parede', 2, '', { min: 0, max: 50 }), m('piso', 'Fundo', 2, '', { min: 0, max: 50 })] },
  { id: 'texto', nome: 'Texto', grupo: 'feita', dado: 'contornos', medidas: [m('letra', 'Altura da letra', 15, 'xy', { min: 2, max: 200 }), espessura(4)] },
  { id: 'vazado', nome: 'Vazado', grupo: 'feita', dado: 'regiao', fixa: true, medidas: [m('vao', 'Tamanho do furo', 8, '', { min: 1, max: 80 }), m('parede', 'Parede entre furos', 2, '', { min: 1.2, max: 50 }), m('margem', 'Margem na borda', 4, '', { min: 0, max: 100 }), m('altura', 'Fundura', 3, 'z')] },
  ...FORMAS_MAIS,
]);
/** As formas com botão no painel Formas (as de encaixe, ferragem e livres têm painel próprio). */
export const FORMAS_PRONTAS = Object.freeze(FORMAS.filter((f) => f.grupo === 'volume' || f.grupo === 'contorno'));
export const formasDoGrupo = (grupo) => FORMAS.filter((f) => f.grupo === grupo);

/** Formas que vêm de um contorno: podem ser recipiente, ter borda, divisória e parede inclinada (C4b, C6). */
const DE_CONTORNO = new Set(['caixa', 'cilindro', 'prisma', 'placa', 'estrela', 'coracao', 'flor', 'lua', 'nuvem', 'cruz', 'borboleta', 'coroa', 'laco', 'seta', 'engrenagem', 'desenho', 'texto']);
export const temAcabamento = (id) => DE_CONTORNO.has(id);
/** Limites do acabamento (mm e graus). */
export const ACABAMENTO = Object.freeze({ parede: 1.6, paredeMin: 0.8, paredeMax: 50, piso: 1.6, borda: 1, pe: 0.4, inclinacaoMax: 60, vaosMax: 12 });

const PELO_ID = new Map(FORMAS.map((x) => [x.id, x]));
export const formaDe = (id) => PELO_ID.get(id) || null;

/** Altura da forma, da base até em cima (mm). */
export function alturaDaForma(id, p) {
  const f = formaDe(id);
  if (f.sobe) return f.sobe(p);
  if (id === 'esfera') return p.diametro;
  if (id === 'meia-esfera') return p.diametro / 2;
  if (id === 'rosquinha') return p.grossura;
  if (id === 'reforco' || id === 'saia') return p.raio;
  return p.altura;
}

const prender = (v, a, b) => Math.min(b, Math.max(a, v));
const um = (v) => Math.round(v * 1000) / 1000; // de 0,001 em 0,001 mm

/**
 * As medidas completas e dentro do possível: o que falta vem do padrão, o que passa do limite
 * volta para ele, e as que dependem uma da outra são acertadas (o furo do tubo nunca é maior
 * que o tubo).
 */
export function acertarMedidas(forma, medidas = {}) {
  const f = formaDe(forma);
  if (!f) throw new Error(`Não conheço a forma "${forma}".`);
  const r = {};
  for (const d of f.medidas) {
    const v = Number(medidas[d.id]);
    const bom = medidas[d.id] != null && medidas[d.id] !== '' && Number.isFinite(v) ? prender(v, d.min, d.max) : d.padrao;
    r[d.id] = d.inteiro ? Math.round(bom) : um(bom);
  }
  for (const e of f.escolhas || []) r[e.id] = e.opcoes.some(([v]) => v === medidas[e.id]) ? medidas[e.id] : e.padrao;
  if (f.cantos) {
    r.jeito = medidas.jeito === 'chanfro' ? 'chanfro' : 'redondo';
    if (f.cantos === true) r.onde = medidas.onde === 'pe' ? 'pe' : 'todos';
  }
  if (forma === 'caixa') r.canto = um(Math.min(r.canto, r.largura / 2, r.fundo / 2, r.onde === 'pe' ? Infinity : r.altura / 2));
  if (forma === 'cilindro') r.canto = um(Math.min(r.canto, r.diametro / 2, r.altura / 2));
  if (forma === 'placa') r.canto = um(Math.min(r.canto, r.largura / 2, r.fundo / 2));
  if (forma === 'tubo') r.furo = um(prender(r.furo, 0.2, r.diametro - 0.2));
  if (forma === 'rosquinha') r.grossura = um(Math.min(r.grossura, r.diametro / 2 - 0.1));
  if (forma === 'capsula') r.altura = um(Math.max(r.altura, r.diametro));
  if (forma === 'estrela') r.miolo = um(prender(r.miolo, 0.2, r.diametro * 0.96));
  if (forma === 'seta') r.haste = um(Math.min(r.haste, r.fundo));
  if (forma === 'engrenagem') {
    r.dente = um(Math.min(r.dente, r.diametro * 0.3));
    r.furo = um(Math.min(r.furo, r.diametro - 2 * r.dente - 1));
  }
  if (f.dado) dadosDaFeita(f, medidas, r);
  if (f.acertar) f.acertar(r, medidas, acertarMedidas);
  if (temAcabamento(forma)) acabamento(medidas, r);
  if (forma === 'torno') { r.piso = um(Math.min(r.piso, r.altura * 0.9)); r.volta = Math.round(r.volta); }
  return r;
}

const L_PADRAO = [[-4, -7.5, 5, -7.5, 5, -4.5, -1, -4.5, -1, 7.5, -4, 7.5]];
/** O que a pessoa fez: o traçado, ou as letras já em contornos. */
function dadosDaFeita(f, medidas, r) {
  if (f.dado === 'contornos') {
    const c = (Array.isArray(medidas.contornos) ? medidas.contornos : []).filter((l) => l.length >= 6 && Array.prototype.every.call(l, Number.isFinite));
    r.contornos = c.length ? c : L_PADRAO;
    r.letraBase = c.length && Number(medidas.letraBase) > 0 ? Number(medidas.letraBase) : 15; // a altura com que os contornos foram feitos
    r.texto = String(medidas.texto || 'L').slice(0, 80);
    r.fonte = String(medidas.fonte || '');
    r.espaco = um(prender(Number(medidas.espaco) || 0, -5, 30));
    r.arco = Math.round(prender(Number(medidas.arco) || 0, -350, 350));
    return;
  }
  if (f.dado === 'regiao') {
    const c = (Array.isArray(medidas.regiao) ? medidas.regiao : []).filter((l) => l.length >= 6 && Array.prototype.every.call(l, Number.isFinite));
    r.regiao = c.length ? c : [[-25, -15, 25, -15, 25, 15, -25, 15]];
    r.padrao = PADROES_DE_VAZADO.some((p) => p.id === medidas.padrao) ? medidas.padrao : 'colmeia';
    return;
  }
  const t = acertarTracado(medidas.tracado);
  if (f.dado === 'caminho') {
    r.tracado = t.contornos.length ? t : { contornos: [{ fechado: CAMINHOS[0].fechado, pts: CAMINHOS[0].pts.map((q) => [...q]) }] };
    const c = caixaDoTracado(r.tracado);
    if (!(Number(medidas.largura) > 0)) r.largura = um(prender(c.largura + r.grossura, 0.4, 256));
    if (!(Number(medidas.altura) > 0)) r.altura = um(prender(c.altura + r.grossura, 0.4, 256));
    r.largura = um(Math.max(r.largura, r.grossura));
    r.altura = um(Math.max(r.altura, r.grossura));
    return;
  }
  const valido = f.id === 'torno' ? t.contornos.length > 0 : t.contornos.some((c) => c.fechado || medidas.traco !== 0);
  r.tracado = valido ? t : { contornos: [f.id === 'torno' ? { fechado: false, pts: PERFIS[0].pts.map((p) => [...p]) } : { fechado: true, pts: [[-20, -20, 0, 0], [20, -20, 0, 0], [20, 0, 1, 0], [-20, 0, 0, 0]] }] };
  if (f.id !== 'desenho') return;
  r.traco = um(prender(Number(medidas.traco ?? 1.6) || 0, 0, 50));
  const c = caixaDoDesenho(r);
  if (!(Number(medidas.largura) > 0) && c) r.largura = um(prender(c.largura, 0.4, 256));
  if (!(Number(medidas.fundo) > 0) && c) r.fundo = um(prender(c.altura, 0.4, 256));
}

/** O tamanho do traçado como foi desenhado, contando a grossura das linhas abertas. */
export function caixaDoDesenho({ tracado, traco }) {
  const f = caixaDoTracado({ contornos: tracado.contornos.filter((c) => c.fechado) }), a = traco > 0 ? caixaDoTracado({ contornos: tracado.contornos.filter((c) => !c.fechado) }) : null;
  const l = [f, a && { x0: a.x0 - traco / 2, y0: a.y0 - traco / 2, x1: a.x1 + traco / 2, y1: a.y1 + traco / 2 }].filter(Boolean);
  if (!l.length) return null;
  const x0 = Math.min(...l.map((b) => b.x0)), y0 = Math.min(...l.map((b) => b.y0)), x1 = Math.max(...l.map((b) => b.x1)), y1 = Math.max(...l.map((b) => b.y1));
  return { x0, y0, x1, y1, largura: x1 - x0, altura: y1 - y0 };
}

const vaos = (v) => {
  if (Array.isArray(v)) { const l = v.map(Number).filter((x) => x > 0.5).slice(0, ACABAMENTO.vaosMax).map(um); return l.length ? l : 1; }
  return Math.round(prender(Number(v) || 1, 1, ACABAMENTO.vaosMax));
};
/** Recipiente, divisórias, bordas e inclinação: só entra na receita o que está em uso. */
function acabamento(m0, r) {
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0), h = r.altura;
  const inclinacao = um(prender(n(m0.inclinacao), -ACABAMENTO.inclinacaoMax, ACABAMENTO.inclinacaoMax));
  if (inclinacao) r.inclinacao = inclinacao;
  for (const [id, jeito] of [['cima', 'jeitoCima'], ['baixo', 'jeitoBaixo']]) {
    const v = um(prender(n(m0[id]), 0, h * 0.49));
    if (v > 0) { r[id] = v; r[jeito] = m0[jeito] === 'chanfro' ? 'chanfro' : 'redondo'; }
  }
  if (!(n(m0.parede) > 0)) return;
  r.parede = um(prender(n(m0.parede), ACABAMENTO.paredeMin, ACABAMENTO.paredeMax));
  r.piso = um(prender(m0.piso == null ? r.parede : n(m0.piso), 0, h * 0.9));
  r.colunas = vaos(m0.colunas);
  r.linhas = vaos(m0.linhas);
  r.divisoria = um(prender(n(m0.divisoria) || r.parede, ACABAMENTO.paredeMin, ACABAMENTO.paredeMax));
}

const mmBr = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
/** "Caixa 30 × 30 × 20", para o histórico. */
export function resumoDaForma(forma, medidas) {
  const f = formaDe(forma);
  if (!f) return 'Forma';
  const nome = forma === 'texto' ? `Texto "${medidas.texto.replace(/\s+/g, ' ')}"` : forma === 'vazado' ? `Vazado (${PADROES_DE_VAZADO.find((p) => p.id === medidas.padrao).nome.toLowerCase()})` : medidas.parede > 0 && forma !== 'torno' ? `${f.nome} aberta` : f.nome;
  if (forma === 'tampa' || forma === 'par-da-tampa') return f.nome;
  if (forma === 'furo-parafuso') return `${f.nome} ${medidas.tamanho.replace('.', ',')}`;
  if (forma === 'furo-ima') return `${f.nome} ${mmBr(medidas.diametro)} × ${mmBr(medidas.altura)}`;
  const t = f.medidas.filter((d) => d.mm && (d.eixo || d.id === 'diametro') && d.id !== 'canto').map((d) => Number(medidas[d.id]).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
  return forma === 'vazado' || !t.length ? nome : `${nome} ${t.join(' × ')}`;
}
