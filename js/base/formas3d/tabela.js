// As formas prontas da aba Criar (C1b e C1c), numa tabela só: nome, medidas, limites e o
// desenho do botão. Só dados: a malha de cada uma sai de js/base/formas3d/gerar.js.
//
// Cada medida: { id, nome, padrao, min, max, passo, eixo, inteiro, mm }
//   eixo   em que direção a medida cresce: 'x', 'y', 'z', 'xy' ou 'todos'. Serve para o
//          "Tamanho" da mesa virar medida de verdade (js/base/formas3d/objeto.js)
//   mm     false = não é comprimento (quantidade de lados, de pontas…)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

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
]);

const PELO_ID = new Map(FORMAS.map((x) => [x.id, x]));
export const formaDe = (id) => PELO_ID.get(id) || null;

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
  return r;
}

/** "Caixa 30 × 30 × 20", para o histórico. */
export function resumoDaForma(forma, medidas) {
  const f = formaDe(forma);
  if (!f) return 'Forma';
  const t = f.medidas.filter((d) => d.mm && d.id !== 'canto').map((d) => Number(medidas[d.id]).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
  return `${f.nome} ${t.join(' × ')}`;
}
