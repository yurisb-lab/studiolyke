// Produtos planos do Balcão: o que a tag, o nome no lápis, o letreiro e o topo de bolo têm em
// comum (sem tela, para os testes rodarem no Node).
//
//   normalizarReceita(produto, r)  confere a receita pelos campos do produto
//   ligar(forma)                   o que falta para a peça sair inteira (ligações por trás)
//   montarPeca(nome, camadas)      as camadas empilhadas viram a malha com uma parte por cor
//   conferirTraco(...)             aviso (ou engrossa) de traço fino para o bico de 0,4 mm
//   listaDoLote(texto)             "Maria; 2º ano B; telefone", uma criança por linha
//
// Tudo sai deitado, em camadas retas empilhadas: imprime sem suporte.
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { JEITOS, nomeDoDetalhe, alturaDoDetalhe } from '../contornos.js';
import { unir, inflar, caixa, partesFinas, poligonosParaExtrudar } from '../../base/formas2d.js';
import { ligar } from '../../base/ligar.js';
import { novaMontagem, extrudar } from '../../base/extrudar.js';
import { criarMalha, caixaDaMalha } from '../../base/malha.js';
import { IDENTIDADE } from '../../base/projeto.js';
import { SLOTS, TRACO_MINIMO, MAX_NOMES, MAX_LETRAS } from '../padroes.js';
import { linhasDaLista, quantidadeDoNome } from '../../base/lote.js';
import { ehEnfeite } from '../enfeites.js';
import { normalizarCores } from '../cores-livres.js';
import { limparCores } from '../cores-dos-nomes.js';
import { normalizarGrupo, grupoPadrao, ErroPlano } from './letras.js';

export { ErroPlano };
export const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });

// ---------------------------------------------------------------------------
// receita

/** Todos os campos do produto, numa lista só. */
export const camposDe = (produto) => produto.secoes.flatMap((s) => s.campos || []);

/** A receita com os valores conferidos (o que vier estranho volta ao padrão). */
export function normalizarReceita(produto, r = {}) {
  r = r && typeof r === 'object' ? r : {};
  const n = {};
  for (const c of camposDe(produto)) {
    const v = r[c.k] ?? (c.antes ? r[c.antes] : undefined); // campo que nasceu de outro: a receita antiga usa o valor do outro
    if (c.tipo === 'texto') n[c.k] = typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, c.max || MAX_LETRAS) : c.padrao;
    else if (c.tipo === 'numero') {
      const x = v !== '' && v != null && Number.isFinite(Number(v)) ? Math.min(c.max, Math.max(c.min, Number(v))) : c.padrao;
      n[c.k] = c.inteiro ? Math.round(x) : x;
    } else if (c.normalizar) n[c.k] = c.normalizar(v);
    else if (c.tipo === 'opcao') n[c.k] = c.opcoes.some(([id]) => id === v) ? v : c.padrao;
    else if (c.tipo === 'marcar') n[c.k] = typeof v === 'boolean' ? v : c.padrao;
    else if (c.tipo === 'filamento') n[c.k] = [1, 2, 3, 4].includes(Number(v)) ? Number(v) : c.padrao;
    else if (c.tipo === 'letras') n[c.k] = (Array.isArray(v) ? v : []).slice(0, 200).map((x) => ([1, 2, 3, 4].includes(x) ? x : 0)); // 0 = a cor da vez
    else if (c.tipo === 'enfeite') n[c.k] = v === 'nenhum' || ehEnfeite(v) ? v : c.padrao;
  }
  if (produto.lote) { n.coresNomes = limparCores(r.coresNomes); n.placasPorCor = r.placasPorCor !== false; }
  if (produto.coresLivres) n.cores = normalizarCores(r.cores);
  n.grupos = {};
  for (const g of produto.grupos) n.grupos[g.id] = normalizarGrupo(r.grupos && r.grupos[g.id], { ...grupoPadrao(g.fonte), ...(g.padrao || {}) });
  return n;
}

/** Uma criança (ou convidado) por linha; os campos do produto separados por ponto e vírgula. */
export function listaDoLote(texto, campos, max = MAX_NOMES) {
  const itens = [];
  const longos = [];
  let cortados = 0;
  for (const l of linhasDaLista(texto, { virgulas: false })) {
    const { nome: linha, qtd } = quantidadeDoNome(l), partes = linha.split(';').map((x) => x.replace(/\s+/g, ' ').trim());
    if (!partes[0]) continue;
    if (itens.length >= max) { cortados++; continue; }
    const valores = {};
    campos.forEach((k, i) => {
      if (i >= partes.length) return; // não escreveu: vale o campo comum a todos
      if (partes[i].length > MAX_LETRAS) longos.push(partes[0]);
      valores[k] = partes[i].slice(0, MAX_LETRAS).trim();
    });
    itens.push({ nome: partes[0].slice(0, MAX_LETRAS).trim(), valores, qtd });
  }
  return { itens, cortados, longos };
}

// ---------------------------------------------------------------------------
// peça inteira

export { ligar };

/** Traço fino: engrossa (se pediu) ou avisa. Devolve a forma das letras. */
export function conferirTraco(letras, engrossar, avisos) {
  const finas = partesFinas(letras, TRACO_MINIMO);
  if (!finas.length) return letras;
  if (engrossar) return unir(letras, inflar(finas, TRACO_MINIMO / 2));
  avisos.push(`Algumas partes das letras têm menos de ${fmt(TRACO_MINIMO)} mm e podem sair falhadas com o bico de 0,4 mm: aumente o tamanho, troque a fonte ou marque "Engrossar traços finos".`);
  return letras;
}

/** Centro da caixa da forma. */
export const centroDe = (forma) => { const c = caixa(forma); return { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2, c }; };

// ---------------------------------------------------------------------------
// malha

/**
 * camadas: [{ nome, fil, fatias: [[forma, z0, z1], …], solidos }], uma parte por camada (as
 * vazias somem). solidos: funções que põem um sólido pronto na montagem (peças de torno).
 * Devolve { malha, medidas: { largura, altura, espessura } }.
 */
export function montarPeca(nome, camadas) {
  const m = novaMontagem();
  const partes = [];
  let t = 0;
  for (const c of camadas) {
    let n = 0;
    for (const por of c.solidos || []) n += por(m);
    for (const [forma, z0, z1] of c.fatias || []) if (forma && forma.length && z1 > z0) n += extrudar(m, poligonosParaExtrudar(forma), z0, z1);
    if (!n) continue;
    partes.push({ nome: c.nome, subtipo: 'normal_part', primeiroTriangulo: t, numTriangulos: n, matriz: IDENTIDADE, extrusora: c.fil, config: [] });
    t += n;
  }
  const malha = criarMalha({
    posicoes: Float32Array.from(m.pos.final()),
    indices: m.tri.final(),
    objetos: [{ nome, primeiroTriangulo: 0, numTriangulos: t, extrusora: partes[0].extrusora, matriz: null, imprimivel: true, config: [], partes }],
  });
  malha.nome = nome;
  malha.filamentos = SLOTS.map((s) => ({ cor: s.cor, tipo: 'PLA', perfil: '', marca: '', novo: true, definido: true }));
  const c = caixaDaMalha(malha);
  return { malha, medidas: { largura: c.max[0] - c.min[0], altura: c.max[1] - c.min[1], espessura: c.max[2] - c.min[2] } };
}

// ---------------------------------------------------------------------------
// campos que se repetem nos produtos

/** O jeito do contorno (etapa 4.6c) e a cor do detalhe dele, para o topo e o lápis. */
export const campoContorno = (mais = {}) => opcao('contorno', 'Contorno', 'liso', JEITOS.map((j) => [j.id, j.nome]), { icones: true, dica: 'Duplo, sombra e costura usam mais uma cor.', ...mais });
export const campoDetalhe = (padrao, mostrar = () => true) => filamento('filDetalhe', 'Detalhe do contorno', padrao, { mostrar: (r) => mostrar(r) && !!nomeDoDetalhe(r.contorno) });
/** O detalhe do contorno como camada do montarPeca (mais baixo que as letras). */
export const camadaDoDetalhe = (r, forma) => ({ nome: nomeDoDetalhe(r.contorno), fil: r.filDetalhe, fatias: [[forma, r.base, r.base + alturaDoDetalhe(r.relevo)]] });

export const campoEngrossar = { k: 'engrossar', tipo: 'marcar', rotulo: 'Engrossar traços finos', nota: 'menos de 0,5 mm; o bico é de 0,4 mm', padrao: false };
export const texto = (k, rotulo, padrao, mais = {}) => ({ k, tipo: 'texto', rotulo, padrao, ...mais });
export const numero = (k, rotulo, padrao, min, max, passo = 1, un = 'mm', mais = {}) => ({ k, tipo: 'numero', rotulo, padrao, min, max, passo, un, ...mais });
export const opcao = (k, rotulo, padrao, opcoes, mais = {}) => ({ k, tipo: 'opcao', rotulo, padrao, opcoes, ...mais });
export const filamento = (k, rotulo, padrao, mais = {}) => ({ k, tipo: 'filamento', rotulo, padrao, ...mais });
