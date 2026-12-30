// "Variar tudo" (Balcão, etapa 4.12b): sorteia a fonte, o contorno, a base, a argola e as cores de
// cada nome da lista, com regras para o lote continuar bom de imprimir:
//   - todos com a mesma espessura e o mesmo tipo de letra (a cor troca uma vez só, para todos);
//   - uma terceira cor só, a do geral, e até quatro combinações de base e letras;
//   - coração e círculo só com palavras curtas (nome composto vai empilhado);
//   - fonte de traço fino fica de fora.
// A mesma vez dá o mesmo sorteio (as versões mandadas para o cliente voltam iguais).
// Sem tela, para os testes rodarem no Node.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { FONTES } from '../base/fontes.js';
import { FORMATOS, JEITOS, nomeDoDetalhe } from './contornos.js';
import { variarCores } from './cores-dos-nomes.js';

/** O que dá para variar (as caixinhas), na ordem da tela. */
export const O_QUE_VARIA = Object.freeze([
  { id: 'fonte', nome: 'Fonte' }, { id: 'contorno', nome: 'Contorno' }, { id: 'formato', nome: 'Base' }, { id: 'furo', nome: 'Argola' }, { id: 'cores', nome: 'Cores' },
  { id: 'jeito', nome: 'Jeito do nome', desligado: true }, // (começa desmarcado: o nome em arco ou dançando é gosto)
]);

const FINAS = new Set(['cinzeldecorative', 'pressstart2p', 'princesssofia']); // o traço falha no tamanho de chaveiro, ou a letra é larga demais
const FINAS_PEQUENAS = new Set(['kaushan', 'cookie', 'damion', 'yellowtail', 'grandhotel']); // só de 12 mm para cima
const CURTOS = new Set(['circulo', 'coracao']); // o nome comprido faz a base crescer demais
const LETRAS_CURTAS = 6;

/** Os estilos prontos do sorteio. */
export const ESTILOS = Object.freeze([
  { id: 'todos', nome: 'De tudo', fontes: null, contornos: JEITOS.map((j) => j.id), formatos: FORMATOS.map((f) => f.id) },
  { id: 'infantil', nome: 'Infantil', fontes: ['sniglet', 'chewy', 'fredoka', 'bubblegumsans', 'dynapuff', 'cherrybombone', 'baloo2', 'chango', 'boogaloo'],
    contornos: ['fofo', 'duplo', 'liso', 'costura'], formatos: ['contorno', 'nuvem', 'ondinhas', 'arredondado', 'circulo', 'coracao'] },
  { id: 'delicado', nome: 'Delicado', fontes: ['pacifico', 'lobster', 'leckerlione', 'galada', 'oleoscript', 'sansitaswashed', 'grandhotel', 'cookie'],
    contornos: ['liso', 'sombra', 'costura', 'duplo'], formatos: ['contorno', 'oval', 'capsula', 'coracao', 'orelha', 'placa'] },
  { id: 'esportivo', nome: 'Esportivo', fontes: ['bebasneue', 'anton', 'oswald', 'passionone', 'alfaslabone', 'bungee', 'graduate', 'blackopsone'],
    contornos: ['duplo', 'liso', 'sombra'], formatos: ['contorno', 'hexagono', 'faixa', 'etiqueta', 'placa', 'capsula'] },
  { id: 'divertido', nome: 'Divertido', fontes: ['luckiestguy', 'titanone', 'righteous', 'modak', 'bangers', 'permanentmarker', 'chango', 'lilitaone'],
    contornos: ['sombra', 'fofo', 'duplo', 'liso'], formatos: ['contorno', 'osso', 'nuvem', 'etiqueta', 'faixa', 'ondinhas'] },
]);

/** Sorteio que se repete: o mesmo número dá a mesma sequência (0 a 1). */
export function sorteio(semente) {
  let s = (Math.imul(semente + 1, 0x9e3779b1) ^ 0x5bf03635) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A lista embaralhada, e de novo quando acaba: ninguém repete enquanto houver outro. */
function baralho(lista, sorte) {
  let mao = [], ultima;
  return (serve = () => true) => {
    if (!lista.some(serve)) return null;
    for (;;) {
      const i = mao.findIndex(serve);
      if (i >= 0) { [ultima] = mao.splice(i, 1); return ultima; }
      const novas = [...lista];
      for (let k = novas.length - 1; k > 0; k--) { const j = Math.floor(sorte() * (k + 1)); [novas[k], novas[j]] = [novas[j], novas[k]]; }
      if (novas.length > 1 && novas[0] === ultima) novas.push(novas.shift());
      mao.push(...novas);
    }
  };
}

/** As fontes do estilo que servem na altura das letras (mm). */
export function fontesDoEstilo(estilo, altura) {
  const e = ESTILOS.find((x) => x.id === estilo) || ESTILOS[0];
  return (e.fontes || FONTES.map((f) => f.id)).filter((id) => !FINAS.has(id) && !(altura < 12 && FINAS_PEQUENAS.has(id)));
}

const palavras = (t) => String(t || '').trim().split(/\s+/).filter(Boolean);
const curto = (x) => [...palavras(x.texto), ...palavras(x.texto2)].every((p) => p.length <= LETRAS_CURTAS) && palavras(x.texto).length + palavras(x.texto2).length <= 2;
/** Letra cursiva é emendada: torta ou em arco, as emendas se soltam. */
const jeitosDaFonte = (id) => { const f = FONTES.find((x) => x.id === id) || {}; return f.estilo === 'cursiva' && !f.soltas ? ['linha', 'inicial'] : ['linha', 'inicial', 'danca', 'arco']; };
/** A argola que combina com a base. */
const argolas = (formato) => (['circulo', 'coracao', 'nuvem', 'oval', 'hexagono'].includes(formato) ? ['meio'] : formato === 'orelha' ? ['dentro'] : ['esquerda', 'meio', 'direita', 'cima']);

/**
 * Um visual para cada nome. nomes: [{ chave, texto, texto2 }]; receita: a geral; oque: o que varia
 * (ids de O_QUE_VARIA); vez: outro número, outro sorteio; travados: chaves que não mudam; quais:
 * só estas chaves (sortear um só); atuais: { fontes, cores, visuais }; partes e slots: as cores
 * que cada nome pode trocar (como em variarCores).
 * Devolve { fontes, cores, visuais } (o que não varia fica como estava).
 */
export function variarTudo({ nomes, receita, oque, estilo = 'todos', vez = 0, travados = [], quais = null, atuais = {}, partes = [], slots = [] }) {
  const e = ESTILOS.find((x) => x.id === estilo) || ESTILOS[0], varia = (k) => oque.includes(k), sorte = sorteio(vez);
  const saida = { fontes: { ...atuais.fontes }, cores: { ...atuais.cores }, visuais: { ...atuais.visuais } };
  const fixos = new Set(travados), mudam = nomes.filter((x) => !fixos.has(x.chave) && (!quais || quais.includes(x.chave)));
  const daFonte = baralho(fontesDoEstilo(e.id, receita.altura), sorte), doContorno = baralho(e.contornos, sorte), doFormato = baralho(e.formatos, sorte), daArgola = baralho(['esquerda', 'meio', 'direita', 'cima'], sorte), doJeito = baralho(['linha', 'danca', 'arco', 'inicial'], sorte);
  // base e letras só; a terceira cor é a mesma para todos, e ninguém pode usar ela em outro lugar
  const comTerceira = varia('contorno') || !!nomeDoDetalhe(receita.contorno) || Object.values(saida.visuais).some((v) => nomeDoDetalhe(v.contorno));
  const principais = partes.filter((p) => p.k !== 'filDetalhe').map((p) => (p.sobre === 'filDetalhe' ? { ...p, sobre: 'filBase' } : p));
  let misturas = [];
  if (varia('cores') && principais.length && slots.length) {
    misturas = Object.values(variarCores(slots.map((s) => String(s.n)), principais, slots, vez));
    if (comTerceira) misturas = misturas.filter((m) => !Object.values(m).includes(receita.filDetalhe));
  }
  const daMistura = misturas.length ? baralho(misturas, sorte) : null;
  for (const x of mudam) {
    const v = { ...saida.visuais[x.chave] };
    if (varia('fonte')) { const antes = saida.fontes[x.chave] || receita.fonte; saida.fontes[x.chave] = daFonte((id) => !quais || id !== antes) || antes; }
    if (varia('contorno')) { const antes = v.contorno; v.contorno = doContorno((id) => !quais || id !== antes) || antes; }
    if (varia('formato')) {
      const antes = v.formato;
      v.formato = doFormato((id) => (!CURTOS.has(id) || curto(x)) && (!quais || id !== antes)) || 'contorno';
      if (CURTOS.has(v.formato) && palavras(x.texto).length > 1 && !palavras(x.texto2).length) v.jeitoNome = 'empilhado';
      else if (v.jeitoNome === 'empilhado') delete v.jeitoNome;
    }
    if (varia('jeito') && v.jeitoNome !== 'empilhado') {
      const antes = v.jeitoNome, boas = CURTOS.has(v.formato || receita.formato) ? ['linha'] : jeitosDaFonte(saida.fontes[x.chave] || receita.fonte);
      v.jeitoNome = doJeito((id) => boas.includes(id) && (!quais || boas.length < 2 || id !== antes)) || 'linha';
    }
    if (varia('furo') || (varia('formato') && v.formato === 'orelha')) {
      const boas = argolas(v.formato || receita.formato);
      v.furo = boas.length === 1 ? boas[0] : daArgola((id) => boas.includes(id) && (!quais || id !== v.furo));
    }
    if (daMistura) { const antes = JSON.stringify(saida.cores[x.chave] || {}); saida.cores[x.chave] = { ...(daMistura((m) => !quais || JSON.stringify(m) !== antes) || misturas[0]) }; }
    if (varia('contorno') || varia('formato') || varia('furo')) for (const k of ['base', 'estilo']) delete v[k]; // a mesma altura para todos
    if (Object.keys(v).length) saida.visuais[x.chave] = v; else delete saida.visuais[x.chave];
  }
  return saida;
}

/** O visual de um nome (fonte, cores e o resto) copiado para outros; o que ele segue do geral, eles também. */
export function copiarVisual(de, para, { fontes, cores, visuais }) {
  const saida = { fontes: { ...fontes }, cores: { ...cores }, visuais: { ...visuais } };
  for (const k of para) for (const qual of ['fontes', 'cores', 'visuais']) {
    const x = saida[qual][de];
    if (x === undefined) delete saida[qual][k]; else saida[qual][k] = typeof x === 'object' ? { ...x } : x;
  }
  return saida;
}
