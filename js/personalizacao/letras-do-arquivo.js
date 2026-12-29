// O arquivo é um alfabeto pronto, uma peça por letra (as letras que o lápis atravessa, 4.11e).
// Aqui nada é desenhado: as letras do nome são copiadas do arquivo, na ordem, lado a lado na placa.
//
// modo: { tipo: 'letras', variantes: [{ nome, letras: { A: nº do objeto, … } }] } (variantes: o
// mesmo alfabeto em outra grossura).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

import { IMPRESSORA } from '../config.js';
import { todasAsPartes, faixasDasPartes, filamentoDaParte } from '../base/projeto.js';
import { caixaDoObjeto, deslocarObjeto } from '../base/placas.js';
import { criarMalha } from '../base/malha.js';
import { montar } from './retalho.js';

const VAO = 3; // entre as letras
const ESPACO = 6; // entre um nome e o sobrenome, a mais
const LARGO = IMPRESSORA.mesaX - 16; // uma linha não passa disto
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleUpperCase('pt-BR');

export function preparar(malha, { texto, modo }) {
  const partes = todasAsPartes(malha), faixas = faixasDasPartes(malha), porObjeto = new Map();
  partes.forEach(({ parte, indiceObjeto: io }, i) => {
    const { primeiroTriangulo: a, numTriangulos: n } = faixas[i];
    porObjeto.set(io, [...(porObjeto.get(io) || []), { io, parte, tris: Uint32Array.from({ length: n }, (_, k) => a + k) }]);
  });
  const variantes = modo.variantes.map((v) => ({ nome: v.nome, letras: new Map(Object.entries(v.letras).filter(([, io]) => porObjeto.has(io))) }));
  const [primeira] = variantes[0].letras.values(), { parte, objeto } = partes.find((x) => x.indiceObjeto === primeira);
  return { malha, texto, variantes, porObjeto, avisos: [], fonte: null, filBase: filamentoDaParte(parte, objeto), filLetras: null, letras: true, modelo: null, solto: false, folgaNaLista: 12 };
}

/** O nome vira letras do arquivo. receita: { texto, variante?, ams? }. Devolve o mesmo que o trocar.js. */
export function personalizar(pronto, receita) {
  const { malha, porObjeto } = pronto, texto = String(receita.texto || '').replace(/\s+/g, ' ').trim();
  if (!texto) throw new Error('Escreva o nome.');
  const { letras } = pronto.variantes[receita.variante] || pronto.variantes[0], avisos = [], faltam = new Set();
  const pecas = []; // [{ io, letra, x, y, c }]
  let x = 0, y = 0, linha = 0, trocou = false;
  for (const palavra of texto.split(' ')) {
    const l = [];
    for (const [i, letra] of [...semAcento(palavra)].entries()) {
      if (!letras.has(letra)) { faltam.add([...palavra][i] ?? letra); continue; }
      trocou ||= /\p{M}/u.test(palavra.normalize('NFD'));
      const io = letras.get(letra);
      l.push({ io, letra, c: caixaDoObjeto(malha, io) });
    }
    const larga = l.reduce((s, p) => s + p.c.max[0] - p.c.min[0] + VAO, -VAO);
    if (x && x + larga > LARGO) { x = 0; y -= linha + ESPACO; linha = 0; }
    for (const p of l) {
      const w = p.c.max[0] - p.c.min[0];
      if (x && x + w > LARGO) { x = 0; y -= linha + ESPACO; linha = 0; }
      pecas.push({ ...p, x, y });
      x += w + VAO;
      linha = Math.max(linha, p.c.max[1] - p.c.min[1]);
    }
    if (l.length) x += ESPACO;
  }
  if (!pecas.length) throw new Error('O arquivo não tem essas letras.');
  if (faltam.size) avisos.push(`O arquivo não tem: ${[...faltam].join(' ')}.`);
  if (trocou) avisos.push('As letras do arquivo não têm acento: saíram sem.');
  const ams = receita.ams, usada = ams ? { ...malha, filamentos: ams.filamentos } : malha;
  const feitas = pecas.map((p) => {
    const m = montar(usada, 'cima', porObjeto.get(p.io).map((it) => (ams ? { ...it, parte: { ...it.parte, extrusora: ams.corBase }, mapa: Array.from({ length: 33 }, () => 0) } : it)));
    deslocarObjeto(m, 0, [p.x - p.c.min[0], p.y - p.c.min[1], -p.c.min[2]]);
    return { m, p };
  });
  const nova = juntar(usada, feitas, ams && ams.corBase);
  const c = nova.objetos.map((_, io) => caixaDoObjeto(nova, io)), min = [0, 1].map((e) => Math.min(...c.map((q) => q.min[e]))), max = [0, 1].map((e) => Math.max(...c.map((q) => q.max[e])));
  const d = [IMPRESSORA.mesaX / 2 - (min[0] + max[0]) / 2, IMPRESSORA.mesaY / 2 - (min[1] + max[1]) / 2, 0];
  for (let i = 0; i < nova.posicoes.length; i++) nova.posicoes[i] += d[i % 3];
  for (const o of nova.objetos) o.matriz = [1, 0, 0, 0, 1, 0, 0, 0, 1, ...[0, 1].map((e) => o.matriz[9 + e] + d[e]), 0];
  if (max[1] - min[1] > IMPRESSORA.mesaY - 10) avisos.push('O nome não coube numa placa.');
  return { malha: nova, avisos, escala: 1, texto, objeto: 0, medidas: { largura: max[0] - min[0], altura: max[1] - min[1], espessura: Math.max(...c.map((q) => q.max[2])) } };
}

/** As letras, uma por objeto, na mesma placa. */
function juntar(malha, feitas, extrusora) {
  let nv = 0, nt = 0;
  for (const { m } of feitas) { nv += m.posicoes.length; nt += m.indices.length; }
  const posicoes = new Float32Array(nv), indices = new Uint32Array(nt), objetos = [], repetida = new Map();
  let v = 0, t = 0;
  for (const { m, p } of feitas) {
    posicoes.set(m.posicoes, v);
    for (let i = 0; i < m.indices.length; i++) indices[t + i] = m.indices[i] + v / 3;
    const [o] = m.objetos, n = (repetida.get(p.letra) || 0) + 1, nome = n > 1 ? `${p.letra} ${n}` : p.letra;
    repetida.set(p.letra, n);
    objetos.push({ ...o, nome, extrusora: extrusora || o.extrusora, primeiroTriangulo: t / 3, matriz: [1, 0, 0, 0, 1, 0, 0, 0, 1, p.x + (p.c.max[0] - p.c.min[0]) / 2, p.y + (p.c.max[1] - p.c.min[1]) / 2, 0],
      partes: o.partes.map((q) => ({ ...q, nome, primeiroTriangulo: q.primeiroTriangulo + t / 3 })) });
    v += m.posicoes.length;
    t += m.indices.length;
  }
  const nova = criarMalha({ posicoes, indices, objetos }), placa = malha.placas[0] || {};
  nova.filamentos = malha.filamentos;
  nova.placas = [{ id: 1, nome: '', bloqueada: false, objetos: objetos.map((_, i) => i), config: (placa.config || []).filter(([, x]) => !/^Metadata\//.test(x)) }];
  nova.arquivo3mf = malha.arquivo3mf ? { ...malha.arquivo3mf, ordemPreservada: false } : null;
  nova.nome = malha.nome;
  return nova;
}
