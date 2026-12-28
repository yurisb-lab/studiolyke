// "Meus arquivos" (4.9d): as fontes que o Yuri envia (TTF ou OTF), quando o arquivo comprado usa
// uma que não está no catálogo. Ficam no aparelho dele, na coleção "perfis", e na nuvem se ela
// estiver ligada (os campos mandar e nuvem são os de guardar.js):
//
//   minhas-fontes   [{ id: 'propria:…', nome, quando, bytes, arquivo (Blob) }]
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import * as armazenamento from '../base/armazenamento.js';
import { novoId } from '../base/historico.js';
import { emFila } from '../base/fila.js';
import { anotarApagado, esquecerApagado } from './guardar.js';
import { fichaDaFonte } from '../base/fontes.js';
import { familiaCss } from '../base/ui/campos.js';

const CHAVE = 'minhas-fontes';
export const MAX_MB_DA_FONTE = 20;
export const ehPropria = (id) => String(id || '').startsWith('propria:');

export async function listarFontes() {
  const l = await armazenamento.ler('perfis', CHAVE, []);
  return (Array.isArray(l) ? l : []).filter((f) => f && ehPropria(f.id) && f.nome && f.arquivo);
}

const gravar = (l) => armazenamento.gravar('perfis', CHAVE, l);

const naFila = (fazer) => emFila(CHAVE, fazer);

/** Guarda a fonte (a mesma, enviada de novo, não repete). Devolve a ficha. */
export function guardarFonte({ id = null, nome, arquivo }) {
  return naFila(async () => {
    const l = await listarFontes(), igual = l.find((f) => f.id === id || (!id && f.nome === nome && f.bytes === arquivo.size));
    if (igual) return igual;
    const f = { id: ehPropria(id) ? id : `propria:${novoId()}`, nome: String(nome).slice(0, 60), quando: Date.now(), bytes: arquivo.size, arquivo, mandar: novoId() };
    await gravar([...l, f]);
    return f;
  });
}

/** Apaga e devolve a função que põe de volta. */
export async function tirarFonte(id) {
  const f = await naFila(async () => {
    const l = await listarFontes(), daqui = l.find((x) => x.id === id);
    if (daqui) { await anotarApagado(id); await gravar(l.filter((x) => x.id !== id)); }
    return daqui;
  });
  return () => naFila(async () => {
    if (!f) return;
    const aTempo = await esquecerApagado(id);
    await gravar([...(await listarFontes()).filter((x) => x.id !== id), aTempo ? f : { ...f, mandar: novoId() }]);
  });
}

/** Mudança feita pela nuvem: igual a mudarPelaNuvem, de guardar.js. */
export function mudarFontePelaNuvem(id, mudar) {
  return naFila(async () => {
    const l = await listarFontes(), f = l.find((x) => x.id === id) || null, nova = mudar(f);
    if (nova === undefined) return false;
    await gravar(nova ? (f ? l.map((x) => (x === f ? nova : x)) : [...l, nova]) : l.filter((x) => x !== f));
    return true;
  });
}

/** O nome e a família CSS de uma fonte, do catálogo ou enviada. proprias: a lista de listarFontes. */
export function verFonte(id, proprias) {
  if (!ehPropria(id)) { const f = fichaDaFonte(id); return { nome: f.nome, familia: familiaCss(f) }; }
  const f = proprias.find((x) => x.id === id);
  return { nome: f ? f.nome : 'fonte apagada', familia: `"${id}"` };
}

const prontas = new Set();
/** Deixa as amostras desenharem com as fontes enviadas. */
export async function mostrarFontesNaTela(proprias) {
  for (const f of proprias) {
    if (prontas.has(f.id)) continue;
    prontas.add(f.id);
    try { document.fonts.add(await new FontFace(`"${f.id}"`, await f.arquivo.arrayBuffer()).load()); } catch (e) { console.warn('Amostra da fonte', f.nome, e); }
  }
}
