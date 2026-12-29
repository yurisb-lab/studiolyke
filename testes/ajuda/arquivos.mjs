// Peças "compradas" de mentira para os testes de "Meus arquivos": o texto conhecido, de cada jeito.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontes } from './planos.mjs';
import { registrarBiblioteca } from '../../js/base/bibliotecas.js';
import { textoEmForma, unir, subtrair, inflar, circulo, caixa, mover, girar, retangulo, arredondar, poligonosParaExtrudar } from '../../js/base/formas2d.js';
import { novaMontagem, extrudar } from '../../js/base/extrudar.js';
import { comSolidos } from '../../js/base/solidos.js';
import { criarMalha } from '../../js/base/malha.js';
import { garantirEstrutura, IDENTIDADE } from '../../js/base/projeto.js';
import { origemPlaca } from '../../js/base/placas.js';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { folha } from '../../js/base/io/pintura-bambu.js';
import { solidoDoFuro } from '../../js/personalizacao/furo.js';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
export const JSZip = require('jszip');

export async function ligarManifold() {
  const wasm = await (await import('manifold-3d')).default();
  wasm.setup();
  registrarBiblioteca('manifold', wasm);
}

export const lerModeloDeTeste = async (nome) => garantirEstrutura(await ler3mf(new Blob([readFileSync(join(RAIZ, 'testes', 'modelos', nome))]), JSZip, () => {}));
export const chaveiroOSS = () => lerModeloDeTeste('Name_Keychain_Font_Basic(2).3mf');

const solido = (fatias) => { const m = novaMontagem(); for (const [f, a, b] of fatias) extrudar(m, poligonosParaExtrudar(f), a, b); return { V: m.pos.final(), T: m.tri.final() }; };

/** Junta sólidos { V, T } numa malha: um objeto com uma parte por item (ou tudo numa parte só). */
export function malhaDe(partes, { umaParte = false, filamentos = null } = {}) {
  let nv = 0, nt = 0;
  for (const p of partes) { nv += p.V.length; nt += p.T.length; }
  const posicoes = new Float32Array(nv), indices = new Uint32Array(nt), lista = [];
  let v = 0, t = 0;
  for (const p of partes) {
    posicoes.set(p.V, v);
    for (let i = 0; i < p.T.length; i++) indices[t + i] = p.T[i] + v / 3;
    lista.push({ nome: p.nome || 'Parte', subtipo: 'normal_part', primeiroTriangulo: t / 3, numTriangulos: p.T.length / 3, matriz: IDENTIDADE, extrusora: p.fil || 1, config: [] });
    v += p.V.length; t += p.T.length;
  }
  const um = { nome: 'Peça', primeiroTriangulo: 0, numTriangulos: nt / 3 };
  const m = criarMalha({ posicoes, indices, objetos: [umaParte ? um : { ...um, matriz: null, extrusora: lista[0].extrusora, imprimivel: true, config: [], partes: lista }] });
  if (filamentos) m.filamentos = filamentos.map((cor) => ({ cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  return m;
}

/** O nome, centrado em (0, 0) e girado. */
export function nomeEm(texto, fonte, { altura = 12, giro = 0 } = {}) {
  const f = textoEmForma(fontes.get(fonte), texto, { altura }).forma, c = caixa(f);
  return girar(mover(f, -(c.x0 + c.x1) / 2, -(c.y0 + c.y1) / 2), giro);
}

export const placa = (letras, borda = 5) => { const c = caixa(letras); return arredondar(retangulo(c.x0 - borda, c.y0 - borda, c.x1 + borda, c.y1 + borda), 3); };
export const contornoDoNome = (letras, borda = 3) => inflar(inflar(letras, borda + 2), -2);

/** Um chaveiro que acompanha o nome, com argola à esquerda: { base, furo }. */
export function comArgola(letras, borda = 3) {
  const base = contornoDoNome(letras, borda), c = caixa(base), x = c.x0 - 1.5, y = (c.y0 + c.y1) / 2;
  return subtrair(unir(base, circulo(x, y, 5)), circulo(x, y, 2.5));
}

/** As letras numa parte à parte, em cima da base. */
export const emPartes = (base, letras, { z = 3, relevo = 2, cores = [4, 1], filamentos } = {}) =>
  malhaDe([{ nome: 'Base', fil: cores[0], ...solido([[base, 0, z]]) }, { nome: 'Letras', fil: cores[1], ...solido([[letras, z, z + relevo]]) }], { filamentos });

/** Tudo soldado numa malha só, letras saltadas (como os STL costumam vir). */
export const soldada = (base, letras, { z = 3, relevo = 2 } = {}) =>
  malhaDe([comSolidos(({ de, soma }) => soma(de(solido([[base, 0, z]])), de(solido([[letras, z - 1, z + relevo]]))))], { umaParte: true });

/** Letras afundadas na base. */
export const gravada = (base, letras, { z = 4, fundo = 1.2 } = {}) =>
  malhaDe([comSolidos(({ de, menos }) => menos(de(solido([[base, 0, z]])), de(solido([[letras, z - fundo, z + 1]]))))], { umaParte: true });

/** Uma ponteira de lápis soldada numa malha só, com 11 mm de base e furo de 8 mm. eixo 'y': furo de 15 mm por baixo, com caixinha; 'x': atravessa o nome. */
export function ponteira(texto, eixo, giro = 0) {
  const ALTO = 11, L = nomeEm(texto, 'titanone', { altura: eixo === 'y' ? 20 : 14 }), c = caixa(L), borda = 3.5;
  const contorno = contornoDoNome(L, borda), boca = c.y0 - borda - 2.5;
  const base = eixo === 'y' ? unir(contorno, arredondar(retangulo(-5.5, boca, 5.5, boca + 16.5), 2)) : contorno;
  const lugar = eixo === 'y' ? { u: 0, boca, fundo: boca + 15, dentro: 1 } : { u: 0, boca: c.x0 - 10, fundo: c.x1 + 10, dentro: 1, passa: true };
  const furo = solidoDoFuro({ eixo, z: ALTO / 2, r: 4 }, lugar, giro), g = (f) => girar(f, giro);
  return malhaDe([comSolidos(({ de, soma, menos }) => menos(soma(de(solido([[g(base), 0, ALTO]])), de(solido([[g(L), ALTO - 1, ALTO + 2]]))), de(furo)))], { umaParte: true });
}

/** opcional: mais uma placa, com uma estrela. Placa 1: a tampa, de outra cor. Placa 2: a caixa, o nome "Sofia" solto e bolinhas dos dois lados. */
export function estojo(alturas = [-14, 0, 14], opcional = false) {
  const nome = mover(nomeEm('Sofia', 'titanone', { altura: 16 }), 128, 128), c = caixa(nome), bolas = [-1, 1].flatMap((s) => alturas.map((dy) => circulo(s < 0 ? c.x0 - 9 : c.x1 + 9, 128 + dy, 4)));
  const [ox, oy] = origemPlaca(1, 2), la = (f) => mover(f, ox, oy);
  const m = malhaDe([
    { nome: 'Tampa', fil: 2, ...solido([[retangulo(48, 98, 208, 158), 0, 3]]) },
    { nome: 'Caixa', fil: 1, ...solido([[la(retangulo(48, 30, 208, 90)), 0, 20]]) },
    { nome: 'Nome', fil: 1, ...solido([[la(nome), 0, 1.6]]) },
    ...bolas.map((b, i) => ({ nome: `Bolinha ${i + 1}`, fil: 1, ...solido([[la(b), 0, 1.6]]) })),
    ...(opcional ? [{ nome: 'Estrela', fil: 1, ...solido([[mover(circulo(128, 128, 9), ...origemPlaca(2, 3)), 0, 2]]) }] : []),
  ], { filamentos: ['#FFB6D5', '#CE1959'] });
  const [o] = m.objetos;
  m.objetos = o.partes.map((p) => ({ ...o, nome: p.nome, matriz: IDENTIDADE, extrusora: p.extrusora, primeiroTriangulo: p.primeiroTriangulo, numTriangulos: p.numTriangulos, partes: [p] }));
  const todos = m.objetos.map((_, i) => i);
  m.placas = [[0], opcional ? todos.slice(1, -1) : todos.slice(1), ...(opcional ? [todos.slice(-1)] : [])].map((objetos, i) => ({ id: i + 1, nome: ['Tampa', '', 'Opcional - Estrela'][i], bloqueada: false, objetos, config: [] }));
  return { m, bolas: unir(...bolas.map(la)), caixaDele: la(retangulo(48, 30, 208, 90)), nome: la(nome) };
}

/** O alfabeto pronto, uma peça por letra: 12 mm na placa 1 e 10 mm na placa 2, em ordem trocada. */
export function alfabeto(quais = 'ABCDEFGHIJKLMNOPQRSTUWXYZV') {
  const l = [...quais], pecas = [12, 10].flatMap((alto, k) => l.map((x, i) => ({ nome: k ? `fina_${x}` : `letra_${x}`, fil: 1, ...solido([[mover(nomeEm(x, 'titanone', { altura: 12 }), origemPlaca(k, 2)[0] + 20 + (i % 8) * 24, 30 + Math.floor(i / 8) * 24), 0, alto]]) })));
  const m = malhaDe(pecas, { filamentos: ['#D1D3D5'] }), [o] = m.objetos;
  m.objetos = o.partes.map((q) => ({ ...o, nome: q.nome, matriz: IDENTIDADE, extrusora: 1, primeiroTriangulo: q.primeiroTriangulo, numTriangulos: q.numTriangulos, partes: [q] }));
  m.placas = [0, 1].map((k) => ({ id: k + 1, nome: '', bloqueada: false, objetos: l.map((_, i) => k * l.length + i), config: [] }));
  return { m, modo: { tipo: 'letras', variantes: ['12 mm', '10 mm'].map((nome, k) => ({ nome, letras: Object.fromEntries(l.map((x, i) => [x, k * l.length + i])) })) } };
}

/** A letra grande com o nome (4.11d): o nome por cima, com argola, ou vazado na letra. O desenho do arquivo não importa: a peça é refeita. */
export function letraGrande(vazado) {
  const camadas = vazado ? [{ nome: 'Letra vazada', z0: 0, z1: 2.4, letra: true, filamento: 1 }]
    : [{ nome: 'Letra grande', z0: 0, z1: 3, letra: true, borda: 1.2, filamento: 1 }, { nome: 'Contorno', z0: 3, z1: 3.8, borda: 1, filamento: 3 }, { nome: 'Nome', z0: 3.8, z1: 4.6, borda: 0, filamento: 2 }];
  const m = malhaDe([{ nome: 'Peça', fil: 1, ...solido([[mover(nomeEm('M', 'bungee', { altura: 45 }), 100, 100), 0, 3]]) }], { filamentos: ['#F47AA8', '#7AC1EA', '#F41E7A'] });
  return { m, texto: 'Martin', fonte: 'pacifico', medida: { altura: vazado ? 6 : 15.8, espacamento: 0, engrossar: 0 },
    modo: { tipo: 'inicial', giro: vazado ? 0 : 188, letra: { fonte: vazado ? 'titanone' : 'bungee', altura: vazado ? 48 : 45, x: 120, y: 100 }, camadas,
      ...(vazado ? { vazado: { margem: 2, furo: 2.4, longe: 7 } } : { nome: { giro: 6, dx: 0, dy: 0, largura: 62 }, argola: { r: 2.5, R: 5.4 } }) } };
}

/** O chaveiro que estica (4.11f), virado na mesa e pintado: caderno com argola, nome em cima da régua, enfeite e porta-lápis. */
export function escolar() {
  const modo = { tipo: 'esticar', giro: 180, z: [1.5, 2.1, 2.7], folga: 0.8, contorno: 0.6, corDoNome: 4, esquerda: 14.2, direita: [[79.5, 50], [79.5, -50]], aro: { ate: 0 },
    enfeite: { caixa: [40, 17.6, 52, 26], contorno: 0.6 }, regua: { y: [0, 5], cor: 2, miolo: [0.6, 4.4], passo: 1.35, largura: 0.22, inicio: 20, fundos: [2.2, 1, 1.4, 1, 1.4, 2.2, 1.4, 1, 1.4, 1] } };
  const nome = nomeEm('JESSICA', 'fredoka', { altura: 11, espacamento: 0.6 }), c = caixa(nome), branco = mover(nome, 47 - (c.x0 + c.x1) / 2, 5.7);
  const cores = new Map([[4, branco], [2, subtrair(retangulo(0.6, 0.6, 79, 4.4), retangulo(0, 0, 14, 17))], [3, unir(retangulo(0.6, 0.6, 13.4, 16.4), retangulo(80.6, 0.6, 93.4, 19.4), circulo(46, 20.4, 2.4))]]);
  const topo = unir(retangulo(0, 0, 14, 17), retangulo(0, 0, 80, 5), retangulo(80, 0, 94, 20), inflar(branco, 0.6), circulo(46, 20.4, 3)), aro = subtrair(circulo(-2, 9, 4), circulo(-2, 9, 2), topo);
  const ilhas = [[0, unir(inflar(topo, 0.8), aro), 0, 1.5], [0, aro, 1.5, 2.1], [0, subtrair(topo, ...cores.values()), 1.5, 2.7], ...[...cores].map(([k, f]) => [k, f, 1.5, 2.7])].map(([k, f, a, b]) => ({ k, ...solido([[mover(girar(f, 180), 170, 130), a, b]]) }));
  const m = malhaDe(ilhas, { umaParte: true, filamentos: ['#050505', '#BA84E0', '#F48EC1', '#FFFFFF'] }), codigos = [], inicio = [0];
  for (const { k, T } of ilhas) for (let i = 0; i < T.length / 3; i++) { if (k) codigos.push(...folha(k)); inicio.push(codigos.length); }
  m.pinturaCor = { codigos: Uint8Array.from(codigos), inicio: Uint32Array.from(inicio), resumo: null };
  m.objetos[0].matriz = IDENTIDADE; // fica onde está ao gravar
  // as medidas são da peça desvirada: girar 180 a partir de (170, 130)
  const X = (x) => x - 170, Y = (y) => y - 130, r = modo.regua;
  return { m, texto: 'JESSICA', fonte: 'fredoka', medida: { giro: 180, altura: 11, espacamento: 0.6, engrossar: 0, x: 0, y: Y(5.7) },
    modo: { ...modo, esquerda: X(modo.esquerda), direita: modo.direita.map(([x, y]) => [X(x), Y(y)]), aro: { ate: X(0) }, enfeite: { ...modo.enfeite, caixa: modo.enfeite.caixa.map((v, i) => (i % 2 ? Y(v) : X(v))) },
      regua: { ...r, y: r.y.map(Y), miolo: r.miolo.map(Y), inicio: X(r.inicio) } } };
}

/** Os projetos com modo próprio (4.11d a 4.11f), como chegam numa cópia de segurança: { itens, fontes }. */
export async function copiaDosModos() {
  const quadro = retangulo(0, 0, 10, 10), a = alfabeto(), modeloProjeto = JSON.parse(readFileSync(join(RAIZ, 'assets', 'presets', 'projeto-a1.json')));
  const item = async (id, nome, { m, modo, texto = 'ABC', fonte = 'titanone', medida = {} }) => {
    const arquivo = new Blob((await gravar3mf(m, { modeloProjeto })).pedacos);
    return { ficha: { id, nome, texto, tamanho: [10, 10, 10], miniatura: null, quando: 1, usado: 1, bytes: arquivo.size },
      dados: { arquivo, nomeDoArquivo: `${id}.3mf`, texto, fonte, nota: 1, medida: { giro: 0, altura: 10, espacamento: 0, engrossar: 0, x: 0, y: 0, ...medida }, modo, achado: { tipo: 'solta', lado: 'cima', parte: 0, z0: 0, z1: 1, fundo: quadro, pedacos: [{ forma: quadro, corpo: 0, marcado: true }] } } };
  };
  return { itens: [await item('letras', 'Letras para o lápis', a), await item('grande', 'Letra grande com nome', letraGrande(false)), await item('vazada', 'Letra vazada', { ...letraGrande(true), fonte: 'fredoka' }), await item('escolar', 'Chaveiro escolar', escolar())], fontes: [] };
}

export { solido };

/** A malha como STL binário (para enviar no navegador). */
export function emStl({ posicoes: p, indices: ix }) {
  const n = ix.length / 3, b = Buffer.alloc(84 + n * 50);
  b.writeUInt32LE(n, 80);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) b.writeFloatLE(p[ix[t * 3 + k] * 3 + e], 84 + t * 50 + 12 + k * 12 + e * 4);
  return b;
}
