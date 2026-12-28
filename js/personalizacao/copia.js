// "Meus arquivos" (4.9d): a cópia de segurança, para levar os arquivos do PC ao celular. É um ZIP
// com os arquivos comprados, as fontes enviadas e um copia.json com o que o app sabe de cada um.
// (Sem tela e sem armazenamento: roda no trabalhador e nos testes.)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { GravadorZip } from '../base/io/zip-gravar.js';
import { arrumacaoBoa } from './projetos.js';

const FORMATO = 'lyke-meus-arquivos';
const VERSAO = 1;
const extensao = (nome) => (/\.(3mf|stl|obj)$/i.exec(nome || '') || ['.3mf'])[0].toLowerCase();
const bytesDe = async (blob) => new Uint8Array(await blob.arrayBuffer());

/** itens: [{ ficha, dados }]; fontes: a lista guardada. Devolve o ZIP (Blob). */
export async function fazerCopia({ itens, fontes }, aoProgresso = () => {}) {
  const zip = new GravadorZip(), indice = { formato: FORMATO, versao: VERSAO, arquivos: [], fontes: [] };
  let feitos = 0;
  const total = itens.length + fontes.length, passo = () => aoProgresso(++feitos / total);
  for (const { ficha, dados: { arquivo, ...dados } } of itens) {
    const caminho = `arquivos/${indice.arquivos.length + 1}${extensao(dados.nomeDoArquivo)}`;
    await zip.adicionar(caminho, await bytesDe(arquivo), { comprimir: !/3mf$/.test(caminho) }); // o 3MF já vem comprimido
    indice.arquivos.push({ caminho, ficha, dados });
    passo();
  }
  for (const { arquivo, ...ficha } of fontes) {
    const caminho = `fontes/${indice.fontes.length + 1}.ttf`;
    await zip.adicionar(caminho, await bytesDe(arquivo));
    indice.fontes.push({ caminho, ficha });
    passo();
  }
  await zip.adicionar('copia.json', JSON.stringify(indice));
  return new Blob(zip.finalizar(), { type: 'application/zip' });
}

const texto = (x) => typeof x === 'string' && x.length > 0;
const numeros = (o, ...quais) => quais.every((k) => Number.isFinite(o[k]));
const forma = (f) => Array.isArray(f) && f.every((c) => Array.isArray(c) && c.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)));

export const FOTO_BOA = /^data:image\/png;base64,[\w+/=]+$/;
export const ID_BOM = /^[\w:.-]{1,80}$/;
export const ID_DE_FONTE = /^propria:[\w.-]{1,80}$/;

/** O que veio de fora (ZIP ou nuvem) está inteiro? */
export function fichaBoa({ ficha: f, dados: d }) {
  if (!f || !d || !texto(f.id) || !ID_BOM.test(f.id) || !texto(f.nome) || !texto(f.texto)) return false;
  const a = d.achado, m = d.medida;
  return texto(d.nomeDoArquivo) && texto(d.texto) && texto(d.fonte) && !!m && numeros(m, 'giro', 'altura', 'espacamento', 'engrossar', 'x', 'y')
    && !!a && numeros(a, 'z0', 'z1', 'parte') && texto(a.lado) && texto(a.tipo) && forma(a.fundo) && Array.isArray(a.pedacos) && a.pedacos.length > 0 && a.pedacos.every((p) => p && forma(p.forma));
}

/** Lê o ZIP: { itens: [{ ficha, dados }], fontes: [{ id, nome, arquivo… }], ruins: quantos vieram estragados }. */
export async function lerCopia(blob, JSZip, aoProgresso = () => {}) {
  let zip, indice = null;
  try { zip = await JSZip.loadAsync(blob); indice = JSON.parse(await zip.file('copia.json').async('string')); } catch { /* não é a cópia */ }
  if (!indice || indice.formato !== FORMATO || !Array.isArray(indice.arquivos)) throw new Error('Este ZIP não é uma cópia de segurança dos seus arquivos. Use o que o botão "Baixar cópia" gerou.');
  if (indice.versao > VERSAO) throw new Error('Esta cópia é de uma versão mais nova do app. Recarregue a página e tente de novo.');
  const itens = [], fontes = [], doJson = Array.isArray(indice.fontes) ? indice.fontes : [], total = indice.arquivos.length + doJson.length;
  let ruins = 0, feitos = 0;
  for (const x of indice.arquivos) {
    const arq = x && texto(x.caminho) && zip.file(x.caminho);
    if (arq && fichaBoa(x)) {
      const arquivo = await arq.async('blob'), { miniatura, projeto, desenho, grupo, ...ficha } = x.ficha;
      itens.push({ ficha: { ...ficha, ...arrumacaoBoa(x.ficha), miniatura: FOTO_BOA.test(miniatura || '') ? miniatura : null }, dados: { ...x.dados, arquivo } });
    } else ruins++;
    aoProgresso(++feitos / total);
  }
  for (const x of doJson) {
    const arq = x && texto(x.caminho) && zip.file(x.caminho), f = x && x.ficha;
    if (arq && f && texto(f.nome) && ID_DE_FONTE.test(f.id || '')) fontes.push({ id: f.id, nome: f.nome, arquivo: await arq.async('blob') });
    else ruins++;
    aoProgresso(++feitos / total);
  }
  return { itens, fontes, ruins };
}
