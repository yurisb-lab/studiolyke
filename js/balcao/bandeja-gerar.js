// As malhas dos itens da bandeja (etapa 4.12c): cada item guarda o produto e a receita, e aqui a
// peça é feita de novo, com o mesmo código da tela do produto. O arquivo do Yuri (3MF, STL ou
// OBJ) é lido uma vez e fica guardado no aparelho.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { CDN } from '../config.js';
import * as armazenamento from '../base/armazenamento.js';
import { carregarFonte } from '../base/fontes.js';
import { garantirEstrutura } from '../base/projeto.js';
import { filamentosDaMalha, SLOTS_AMS } from '../base/filamentos-ams.js';
import { gerarChaveiro, normalizar, fontesDoChaveiro } from './chaveiro.js';
import { gerarPingente, normalizarPingente, nomeDoEnfeite } from './enfeites.js';
import { normalizarReceita } from './planos/comum.js';
import { fontesDoGrupo, grupoDoNome } from './planos/letras.js';
import { slotsDasCores } from './cores-livres.js';
import { separarObjetos, nivelavel, novoId } from './bandeja.js';
import { recolorir } from './recolorir.js';

const PREFIXO_ARQUIVO = '__balcao-arquivo:'; // na coleção 'projetos' (o "__" esconde da lista da Oficina)
const MAX_BYTES = 60 * 1024 * 1024; // arquivo maior que isso trava o PC de 4 GB
const MAX_CACHE = 200;
const prontos = new Map(); // receita → peças

const lerFontes = async (ids) => new Map(await Promise.all([...new Set(ids)].map(async (id) => [id, await carregarFonte(id)])));

/** "Ana" ou "Ana / 2026". */
const nomeDoChaveiro = (r) => (r.texto2.trim() && r.estilo !== 'mesa' ? `${r.texto.trim()} / ${r.texto2.trim()}` : r.texto.trim());

async function fazer(item, produtos) {
  if (item.tipo === 'chaveiro') {
    const r = normalizar(item.receita), g = gerarChaveiro(r, await lerFontes(fontesDoChaveiro(r)));
    return { rotulo: nomeDoChaveiro(r), produto: r.estilo === 'mesa' ? 'Nome de mesa' : 'Chaveiro', avisos: g.avisos, pecas: [{ malha: g.malha }] };
  }
  if (item.tipo === 'pingente') {
    const g = gerarPingente(normalizarPingente(item.receita));
    return { rotulo: `Pingente ${nomeDoEnfeite(g.receita.forma).toLowerCase()}`, produto: 'Pingente', avisos: g.avisos, pecas: [{ malha: g.malha }] };
  }
  if (item.tipo === 'arquivo') {
    const d = await armazenamento.ler('projetos', PREFIXO_ARQUIVO + item.arquivo, null);
    if (!d) throw new Error('o arquivo não está mais neste aparelho. Tire e ponha de novo.');
    return { rotulo: item.nome, produto: 'Seu arquivo', avisos: [], pecas: d.pecas.map((m) => { const malha = garantirEstrutura({ ...m, avisos: [] }); return { malha: item.cor ? pintarDeUma(malha, item.cor) : malha, ...(d.pecas.length > 1 ? { peca: m.nome } : {}) }; }) };
  }
  const p = produtos.find((x) => x.id === item.tipo);
  if (!p) throw new Error('este modelo não está mais no Balcão.');
  const r = normalizarReceita(p, item.receita);
  if ('ver' in r) r.ver = 'mesa';
  const fontes = await lerFontes([...p.grupos.flatMap((g) => fontesDoGrupo(grupoDoNome(r.grupos[g.id]))), ...(p.fontesExtras ? p.fontesExtras(r) : [])]);
  const g = await p.gerar(r, fontes), slots = p.coresLivres ? slotsDasCores(r.cores) : null;
  const pecas = (Array.isArray(g.pecas) ? g.pecas : [{ malha: g.malha }]).map((x) => ({
    ajustes: p.ajustes, recheio: p.recheio, ...x, malha: slots ? { ...x.malha, filamentos: filamentosDaMalha(slots) } : x.malha,
  }));
  return { rotulo: p.rotulo(r), produto: p.nome, avisos: g.avisos, pecas };
}
/** Arquivo de uma cor só (STL): todas as partes no filamento escolhido. */
const pintarDeUma = (malha, n) => ({ ...recolorir({ ...malha, pinturaCor: null }, Object.fromEntries(Array.from({ length: 19 }, (_, i) => [i + 1, n]))), filamentos: filamentosDaMalha(SLOTS_AMS) });

/** As peças do item: { rotulo, produto, avisos, pecas: [{ malha, peca?, ajustes?, nivelavel }] } ou { rotulo, erro }. */
export async function pecasDoItem(item, produtos) {
  const chave = JSON.stringify([item.tipo, item.receita, item.arquivo, item.cor, item.nome, SLOTS_AMS.map((s) => s.cor)]);
  if (prontos.has(chave)) return prontos.get(chave);
  let r;
  try {
    r = await fazer(item, produtos);
    r.pecas = r.pecas.map((p) => ({ ...p, nivelavel: nivelavel(item.receita, p.malha) }));
  } catch (e) {
    return { rotulo: item.nome || (item.receita && item.receita.texto) || 'Peça', produto: '', avisos: [], erro: e.message }; // (não guarda: pode ser a internet)
  }
  if (prontos.size >= MAX_CACHE) prontos.delete(prontos.keys().next().value);
  prontos.set(chave, r);
  return r;
}

// --- arquivo do Yuri -----------------------------------------------------------------

/** Lê o arquivo e guarda as peças dele no aparelho. Devolve o item, pronto para a bandeja. */
export async function itemDoArquivo(arquivo) {
  const ext = ((/\.([a-z0-9]+)$/i.exec(arquivo.name) || [])[1] || '').toLowerCase();
  if (/\.gcode(\.3mf)?$/i.test(arquivo.name)) throw new Error('este arquivo já está fatiado. No Bambu Studio, use Salvar projeto e mande o 3MF do projeto.');
  if (!['3mf', 'stl', 'obj'].includes(ext)) throw new Error('a bandeja aceita 3MF, STL e OBJ.');
  if (arquivo.size > MAX_BYTES) throw new Error('o arquivo tem mais de 60 MB. Abra na Oficina.');
  const bytes = await arquivo.arrayBuffer();
  let malha;
  if (ext === '3mf') {
    if (!window.JSZip) await import(CDN.jszip); // só existe em UMD: ele se registra sozinho em window
    malha = await (await import('../base/io/3mf.js')).ler3mf(bytes, window.JSZip);
  } else if (ext === 'stl') malha = (await import('../base/io/stl.js')).lerStl(bytes);
  else malha = (await import('../base/io/obj.js')).lerObj(bytes);
  if (!malha.indices.length) throw new Error('o arquivo não tem nenhum triângulo.');
  garantirEstrutura(malha);
  const pecas = separarObjetos(malha).map(({ posicoes, indices, objetos, filamentos, pinturaCor, pinturaOutros, nome }) => ({ posicoes, indices, objetos, filamentos, pinturaCor: pinturaCor || null, pinturaOutros: pinturaOutros || null, nome }));
  if (!pecas.length) throw new Error('não achei nenhuma peça para imprimir no arquivo.');
  const id = novoId(), semCor = ext !== '3mf';
  await armazenamento.gravar('projetos', PREFIXO_ARQUIVO + id, { pecas });
  return { id: novoId(), tipo: 'arquivo', arquivo: id, nome: arquivo.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60), qtd: 1, ...(semCor ? { cor: 1 } : {}) };
}

/** Apaga do aparelho os arquivos que nenhum pedido usa mais. usados: Set de ids. */
export async function limparArquivos(usados) {
  for (const k of await armazenamento.listar('projetos')) if (typeof k === 'string' && k.startsWith(PREFIXO_ARQUIVO) && !usados.has(k.slice(PREFIXO_ARQUIVO.length))) await armazenamento.apagar('projetos', k);
}
