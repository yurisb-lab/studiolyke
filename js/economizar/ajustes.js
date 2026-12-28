// Ler e trocar os ajustes de impressão do Bambu. Cada ajuste pode estar no projeto inteiro
// (cfg, o project_settings.config), na peça ou na parte; o mais de dentro vence.
//
// O "estado" é só o que importa para os ajustes: { cfg, objetos: [{ nome, config, partes: [{ config }] }] },
// com config = [[chave, valor], …] como na malha.

const primeiro = (v) => (Array.isArray(v) ? v[0] : v);

/** O número de um ajuste ("15%" = 15). Nas listas (um valor por bico) vale o primeiro. */
export function numero(v, padrao) {
  const x = parseFloat(primeiro(v));
  return Number.isFinite(x) ? x : padrao;
}

export const daPeca = (config, chave) => { const x = (config || []).find(([k]) => k === chave); return x ? x[1] : undefined; };
/** O valor que vale para a peça: o dela ou o do projeto. */
export const valeNaPeca = (cfg, objeto, chave) => { const v = daPeca(objeto.config, chave); return v !== undefined ? v : primeiro(cfg[chave]); };

/** Relâmpago (iluminação) é proibido na L.Y.K.E: a peça fica fraca e leve demais. */
export const RELAMPAGO = 'lightning';
const ehPadrao = (chave) => /_pattern$/.test(chave);
/** O que entra no lugar dele: grade. (No miolo do suporte, "grid" não existe: fica o padrão do Bambu.) */
export const semRelampago = (chave) => (/^support_/.test(chave) ? 'default' : 'grid');
const temRelampago = (chave, v) => ehPadrao(chave) && (Array.isArray(v) ? v : [v]).includes(RELAMPAGO);

/** Todos os lugares com relâmpago: [{ peca, parte, chave, valor (o novo) }] (sem peca = no projeto). */
export function acharRelampago({ cfg, objetos }) {
  const r = Object.entries(cfg).filter(([k, v]) => temRelampago(k, v)).map(([chave]) => ({ chave, valor: semRelampago(chave) }));
  objetos.forEach((o, peca) => {
    for (const [k, v] of o.config || []) if (temRelampago(k, v)) r.push({ peca, chave: k, valor: semRelampago(k) });
    (o.partes || []).forEach((p, parte) => { for (const [k, v] of p.config || []) if (temRelampago(k, v)) r.push({ peca, parte, chave: k, valor: semRelampago(k) }); });
  });
  return r;
}

const trocarNaLista = (config, chave, valor) => [...(config || []).filter(([k]) => k !== chave), [chave, valor]];

/** Uma cópia do estado com as mudanças ([{ peca, parte, chave, valor }]). O original não muda. */
export function comMudancas({ cfg, objetos }, mudancas) {
  const c = { ...cfg }, l = objetos.slice();
  for (const m of mudancas) {
    if (m.peca === undefined) { c[m.chave] = Array.isArray(cfg[m.chave]) ? cfg[m.chave].map(() => m.valor) : m.valor; continue; }
    const o = { ...l[m.peca] };
    if (m.parte === undefined) o.config = trocarNaLista(o.config, m.chave, m.valor);
    else o.partes = o.partes.map((p, i) => (i === m.parte ? { ...p, config: trocarNaLista(p.config, m.chave, m.valor) } : p));
    l[m.peca] = o;
  }
  return { cfg: c, objetos: l };
}

/** Mudar um ajuste só em algumas peças: no projeto quando dá, na peça quando ela tem o próprio ou quando as outras não mudam. */
export function mudarNasPecas({ objetos }, pecas, chave, valor) {
  const seguem = objetos.map((o, i) => i).filter((i) => daPeca(objetos[i].config, chave) === undefined);
  const todas = seguem.length > 0 && seguem.every((i) => pecas.includes(i));
  return [...(todas ? [{ chave, valor }] : []), ...pecas.filter((i) => !(todas && seguem.includes(i))).map((peca) => ({ peca, chave, valor }))];
}
