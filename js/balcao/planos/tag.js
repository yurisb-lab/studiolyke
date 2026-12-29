// Tag de mochila (bloco A, etapa A1): nome, turma e telefone num retângulo de cantos
// redondos, com rasgo para a fita. O texto se ajusta sozinho ao espaço que sobra.

import { arredondar, retangulo, capsula, circulo, subtrair, intersecao, inflar, unir, caixa, mover } from '../../base/formas2d.js';
import { desenharEnfeite } from '../enfeites.js';
import { FONTE_VERSO, desenharVerso, fatiasComVerso } from '../verso.js';
import { linhaDeTexto } from './letras.js';
import { ErroPlano, conferirTraco, montarPeca, campoEngrossar, texto, numero, opcao, filamento, fmt } from './comum.js';

const RESPIRO = 2; // mm entre o texto e a borda
const PESO = { texto: 1, texto2: 0.55, texto3: 0.5 }; // altura de cada linha em relação ao nome
const LETRA_MIUDA = 3.5; // mm: maiúsculas menores que isso ficam ruins de ler
const FURO_REDONDO = 5; // mm
const VAO_RASGO = 4.4; // mm

export const TAG = {
  id: 'tag', nome: 'Tag de mochila', arquivo: 'Tag', plural: 'tags',
  grupos: [{ id: 'letras', rotulo: 'Fonte e espaço', fonte: 'titanone', textos: ['texto', 'texto2', 'texto3'] }],
  lote: { campos: ['texto', 'texto2', 'texto3'], exemplo: 'Ana; 1º ano A\nJoão; 1º ano A\nMaria Clara; 2º ano B', dica: 'Uma criança por linha. Para turma e telefone diferentes: Maria; 2º ano B; 85 90000-0000' },
  secoes: [
    { titulo: 'Texto', id: 'texto', campos: [
      texto('texto', 'Nome', 'Maria'),
      texto('texto2', 'Segunda linha', '2º ano B', { nota: 'opcional: turma', exemplo: 'Ex.: 2º ano B' }),
      texto('texto3', 'Terceira linha', '', { nota: 'opcional: telefone', exemplo: 'Ex.: 85 90000-0000', dica: 'Em tag de criança, prefira o primeiro nome e o telefone do responsável, sem o nome completo.' }),
    ] },
    { titulo: 'Verso', campos: [texto('verso', 'Gravado atrás', '', { nota: 'opcional', max: 60, exemplo: 'Ex.: 85 90000-0000', dica: 'O telefone atrás não fica à vista de quem passa, e não gasta outra cor.' })] },
    { titulo: 'Tamanho e fita', campos: [
      numero('largura', 'Comprimento', 82, 50, 150), numero('altura', 'Altura', 38, 22, 90),
      opcao('furo', 'Passagem da fita', 'rasgo', [['rasgo', 'Rasgo para fita'], ['redondo', 'Furo redondo'], ['nenhum', 'Sem furo']]),
      numero('fita', 'Largura da fita', 12, 6, 30, 1, 'mm', { mostrar: (r) => r.furo === 'rasgo' }),
    ] },
    { titulo: 'Enfeite', campos: [{ k: 'enfeite', tipo: 'enfeite', rotulo: 'Enfeite', padrao: 'nenhum' }] },
    { titulo: 'Cores (AMS)', campos: [
      filamento('filBase', 'Base', 1), filamento('filLetras', 'Letras', 4),
      filamento('filAro', 'Borda', 4, { mostrar: (r) => r.aro }), filamento('filEnfeite', 'Enfeite', 4, { mostrar: (r) => r.enfeite !== 'nenhum' }),
      { k: 'aro', tipo: 'marcar', rotulo: 'Borda em relevo', padrao: true },
    ] },
    { titulo: 'Ajustes finos', fechada: true, campos: [
      numero('base', 'Espessura da base', 3, 1.6, 8, 0.2), numero('relevo', 'Letras acima da base', 1, 0.4, 4, 0.2),
      numero('larguraAro', 'Largura da borda', 1.6, 0.8, 4, 0.1), campoEngrossar,
    ] },
  ],
  fontesExtras: (r) => (r.verso.trim() ? [FONTE_VERSO] : []),
  rotulo: (r) => [r.texto, r.texto2].filter(Boolean).join(' / '),
  gerar,
};

function gerar(r, fontes) {
  if (!r.texto.trim()) throw new ErroPlano('Digite o nome da tag.');
  const avisos = [];
  const { largura: L, altura: A } = r;
  const cheia = arredondar(retangulo(-L / 2, -A / 2, L / 2, A / 2), Math.min(6, A * 0.2));
  const borda = r.aro ? r.larguraAro : 0;

  // passagem da fita, à esquerda
  let furo = null, xTexto = -L / 2 + borda + RESPIRO;
  if (r.furo === 'rasgo') {
    const comprimento = Math.min(r.fita + 1, A - 2 * borda - 5);
    if (comprimento < r.fita) avisos.push(`A tag é baixa para uma fita de ${fmt(r.fita)} mm: o rasgo ficou com ${fmt(comprimento)} mm. Aumente a altura.`);
    const x = -L / 2 + borda + 2 + VAO_RASGO / 2, meio = Math.max(0, (comprimento - VAO_RASGO) / 2);
    furo = capsula(x, -meio, x, meio, VAO_RASGO / 2);
    xTexto = x + VAO_RASGO / 2 + RESPIRO + 1;
  } else if (r.furo === 'redondo') {
    const x = -L / 2 + borda + 2 + FURO_REDONDO / 2;
    furo = circulo(x, 0, FURO_REDONDO / 2);
    xTexto = x + FURO_REDONDO / 2 + RESPIRO + 1;
  }
  let xFim = L / 2 - borda - RESPIRO;
  const alto = A - 2 * (borda + RESPIRO);

  let enfeite = null;
  if (r.enfeite !== 'nenhum') {
    const T = Math.min(alto * 0.8, L * 0.24);
    enfeite = mover(desenharEnfeite(r.enfeite, T).corpo, xFim - T / 2, 0);
    xFim -= T + RESPIRO;
  }

  // as linhas: a maior altura em que todas cabem juntas (a comprida demais encolhe sozinha)
  const larguraTexto = xFim - xTexto;
  if (larguraTexto < 8) throw new ErroPlano('Sobrou pouco espaço para o nome: aumente o comprimento da tag ou tire o enfeite.');
  const g = r.grupos.letras;
  const linhas = ['texto', 'texto2', 'texto3'].filter((k) => r[k].trim()).map((k) => {
    const um = linhaDeTexto(fontes, g, k, r[k], 10);
    if (!um.forma.length) throw new ErroPlano('A fonte escolhida não tem essas letras.');
    avisos.push(...um.avisos);
    return { k, porMm: caixa(um.forma).largura / 10, altPorMm: caixa(um.forma).altura / 10 };
  });
  const vao = Math.max(1.2, alto * 0.07);
  const alturas = (S) => linhas.map((l) => Math.min(PESO[l.k] * S, larguraTexto / l.porMm));
  const cabe = (S) => alturas(S).reduce((s, h, i) => s + h * linhas[i].altPorMm, 0) + vao * (linhas.length - 1) <= alto;
  let lo = 0, hi = alto;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (cabe(m)) lo = m; else hi = m; }
  const hs = alturas(lo);
  const formas = linhas.map((l, i) => linhaDeTexto(fontes, g, l.k, r[l.k], hs[i]).forma);
  const total = formas.reduce((s, f) => s + caixa(f).altura, 0) + vao * (linhas.length - 1);
  let y = total / 2;
  let letras = unir(...formas.map((f) => {
    const c = caixa(f);
    const posta = mover(f, (xTexto + xFim) / 2 - (c.x0 + c.x1) / 2, y - c.y1);
    y -= c.altura + vao;
    return posta;
  }));
  const miuda = hs.findIndex((h) => h < LETRA_MIUDA);
  if (miuda >= 0) avisos.push(`"${r[linhas[miuda].k]}" ficou com letras de ${fmt(hs[miuda])} mm, difíceis de ler: aumente a tag ou encurte o texto.`);
  letras = conferirTraco(letras, r.engrossar, avisos);

  const base = furo ? subtrair(cheia, furo) : cheia;
  const aro = r.aro ? subtrair(cheia, inflar(cheia, -r.larguraAro)) : null;
  const z1 = r.base + r.relevo;
  const verso = r.verso.trim() ? desenharVerso(base, r.verso, fontes, r.base) : { forma: [], avisos: [] };
  avisos.push(...verso.avisos);
  const peca = montarPeca(`Tag ${r.texto.trim()}`, [
    { nome: 'Base', fil: r.filBase, fatias: fatiasComVerso(base, verso.forma, r.base) },
    { nome: 'Letras', fil: r.filLetras, fatias: [[intersecao(letras, base), r.base, z1]] },
    { nome: 'Borda', fil: r.filAro, fatias: [[aro, r.base, z1]] },
    { nome: 'Enfeite', fil: r.filEnfeite, fatias: [[enfeite, r.base, z1]] },
  ]);
  if (r.filBase === r.filLetras) avisos.push('Base e letras no mesmo filamento: o nome não vai aparecer em outra cor.');
  return { ...peca, avisos, base, letras, alturas: hs };
}
