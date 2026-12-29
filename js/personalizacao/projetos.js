// Os projetos da Personalização (4.11a): cada arquivo enviado é um projeto. Um arquivo com
// vários desenhos (o chaveiro redondo tem 12) continua sendo um projeto só, e o desenho se
// escolhe dentro dele.
//
// Na ficha (guardar.js), os três são opcionais:
//   projeto   o mesmo para todos os desenhos do arquivo (sem ele, a ficha é um projeto sozinho)
//   desenho   o nome do desenho: "coração", "estrela"…
//   grupo     onde aparece na tela: "Chaveiros", "Placas"… ('' ou nada: "Outros")
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. (Sem tela e sem armazenamento.)

export const GRUPOS = Object.freeze(['Chaveiros', 'Placas', 'Lápis e estojo']);
export const SEM_GRUPO = 'Outros';
export const MAX_GRUPO = 30;

// A primeira leva de modelos do Yuri saiu com um cartão por desenho. Quem já tinha trazido
// aquela cópia vê tudo arrumado, sem precisar trazer de novo.
const PRIMEIRA_LEVA = {
  'lyke-etiqueta': { grupo: 'Chaveiros' }, 'lyke-coracao': { grupo: 'Chaveiros' },
  'lyke-flores': { grupo: 'Placas' }, 'lyke-ondinhas': { grupo: 'Placas' },
};

/** A ficha com o projeto, o desenho e o grupo no lugar. */
export function arrumar(f) {
  if (f.projeto !== undefined || f.grupo !== undefined) return f;
  if (PRIMEIRA_LEVA[f.id]) return { ...f, ...PRIMEIRA_LEVA[f.id] };
  if (!/^lyke-redondo\d+$/.test(f.id)) return f;
  const [nome, desenho] = f.nome.split(/,\s*/);
  return { ...f, nome, ...(desenho ? { desenho } : {}), projeto: 'lyke-redondo', grupo: 'Chaveiros' };
}

// Os modelos do Yuri que o Balcão já faz sozinho (4.11h): saem da tela principal e ficam na parte
// recolhida, no fim. Nada é apagado: abrem como sempre.
const NO_BALCAO = {
  'lyke-letra-com-nome': { produto: 'inicial', modelo: 'atravessado', onde: 'Inicial, "Nome atravessado"' },
  'lyke-letra-vazada': { produto: 'inicial', modelo: 'vazado', onde: 'Inicial, "Nome vazado"' },
  'lyke-ponteira-em-pe': { produto: 'lapis', modelo: 'ponteira', onde: 'Ponteira e nome no lápis, "Ponteira em pé"' },
  'lyke-ponteira-deitada': { produto: 'lapis', modelo: 'deitada', onde: 'Ponteira e nome no lápis, "Ponteira deitada"' },
  'lyke-coracao': { produto: 'chaveiro', modelo: 'moldura', onde: 'Chaveiro, modelo pronto "Coração (ou outra forma)"' },
  'lyke-etiqueta': { produto: 'chaveiro', modelo: 'etiqueta', onde: 'Chaveiro, modelo pronto "Etiqueta com joaninha"' },
  'lyke-flores': { produto: 'chaveiro', modelo: 'flores', onde: 'Chaveiro, modelo pronto "Placa com flores"' },
  'lyke-ondinhas': { produto: 'chaveiro', modelo: 'ondinhas', onde: 'Chaveiro, modelo pronto "Placa de ondinhas"' },
  'lyke-letras-lapis': { produto: 'alfabeto', modelo: 'lapis', onde: 'Alfabeto avulso, "O lápis atravessa as letras"' },
  'lyke-redondo': { produto: 'redondo', onde: 'Redondo vazado, com os 12 desenhos e outros' },
  'lyke-escolar': { produto: 'escolar', onde: 'Chaveiro escolar, com a régua do tamanho do nome' },
};
/** Onde o Balcão faz este projeto: { produto, modelo (o botão ou o modelo pronto dele), onde }, ou null. */
export const noBalcao = (p) => (Object.hasOwn(NO_BALCAO, p.id) ? NO_BALCAO[p.id] : null);

/** O endereço que abre o Balcão já no lugar certo. */
export const enderecoNoBalcao = ({ produto, modelo }) => `balcao.html#${produto}${modelo ? `:${modelo}` : ''}`;

const ordem = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

/** As fichas juntas por projeto: [{ id, nome, grupo, itens, ultimo }]. ultimo: o desenho usado por último. */
export function juntarProjetos(fichas) {
  const m = new Map();
  for (const f of fichas) {
    const id = f.projeto || f.id;
    if (m.has(id)) m.get(id).push(f); else m.set(id, [f]);
  }
  return [...m].map(([id, l]) => {
    const itens = l.slice().sort((a, b) => (b.quando || 0) - (a.quando || 0) || ordem(a.id, b.id));
    const ultimo = itens.reduce((a, b) => ((b.usado || 0) > (a.usado || 0) ? b : a));
    return { id, nome: itens[0].nome, grupo: itens[0].grupo || '', itens, ultimo };
  });
}

/** Os projetos por grupo, na ordem da tela: [{ nome, projetos }]. "Outros" fica no fim. */
export function porGrupo(projetos) {
  const m = new Map();
  for (const p of projetos) { if (!m.has(p.grupo)) m.set(p.grupo, []); m.get(p.grupo).push(p); }
  const vez = (g) => (g === '' ? 99 : GRUPOS.includes(g) ? GRUPOS.indexOf(g) : 50);
  return [...m].sort(([a], [b]) => vez(a) - vez(b) || ordem(a, b))
    .map(([g, l]) => ({ nome: g || SEM_GRUPO, projetos: l.sort((a, b) => ordem(a.nome, b.nome)) }));
}

/** O que veio de fora (ZIP ou nuvem): só o que serve. */
export function arrumacaoBoa(f) {
  const r = {}, curto = (x, n) => x.replace(/\s+/g, ' ').trim().slice(0, n);
  if (typeof f.projeto === 'string' && /^[\w:.-]{1,80}$/.test(f.projeto)) r.projeto = f.projeto;
  if (typeof f.desenho === 'string' && curto(f.desenho, 40)) r.desenho = curto(f.desenho, 40);
  if (typeof f.grupo === 'string') r.grupo = curto(f.grupo, MAX_GRUPO);
  return r;
}
