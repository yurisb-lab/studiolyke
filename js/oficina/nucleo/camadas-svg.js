// Um SVG em camadas de cor (aba Criar, C4d): o que está por cima recorta o que está embaixo, e
// cada cor vira uma forma só. Só contas (Clipper2); quem lê o arquivo é js/oficina/secoes/svg.js.
//
//   pintas = [{ cor, forma }…] na ordem do arquivo (a última fica por cima)
//   juntarCores(pintas, { fora, engrossar, minimo, escala })
//     → [{ cor, forma (na escala pedida), area, finas (mm² de traço mais fino que o bico) }…]
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { aliviar, area, inflar, partesFinas, subtrair, unir, ESCALA } from '../../base/formas2d.js';

export const BICO = 0.42; // mm: traço mais fino que isso o bico 0,4 não faz direito

const naEscala = (forma, k) => forma.map((c) => c.map((q) => ({ x: Math.round(q.x * k), y: Math.round(q.y * k) })));

/** As cores do arquivo, da maior área para a menor: [{ cor, area }]. */
export function coresDasPintas(pintas) {
  const m = new Map();
  for (const p of pintas) m.set(p.cor, (m.get(p.cor) || 0) + area(p.forma));
  return [...m].map(([cor, a]) => ({ cor, area: a })).sort((a, b) => b.area - a.area);
}

/** O que fica à vista de cada cor, já no tamanho final. fora: cores que não entram. */
export function juntarCores(pintas, { fora = new Set(), engrossar = false, minimo = BICO, escala = 1 } = {}) {
  const usadas = pintas.filter((p) => !fora.has(p.cor)).map((p) => ({ cor: p.cor, forma: aliviar(naEscala(p.forma, escala), 0.01) }));
  const cortar = (lista) => {
    let porCima = [];
    const r = new Map();
    for (let i = lista.length - 1; i >= 0; i--) {
      const vista = subtrair(lista[i].forma, porCima);
      if (vista.length) r.set(lista[i].cor, r.has(lista[i].cor) ? unir(r.get(lista[i].cor), vista) : vista);
      porCima = unir(porCima, lista[i].forma);
    }
    return r;
  };
  let cores = cortar(usadas);
  const finas = new Map([...cores].map(([cor, forma]) => [cor, partesFinas(forma, minimo)]));
  if (engrossar && [...finas.values()].some((x) => x.length)) {
    // o traço fino engorda para os dois lados e passa por cima dos vizinhos, até ter a grossura do bico
    const grossas = [...finas].filter(([, x]) => x.length).map(([cor, x]) => ({ cor, forma: inflar(x, minimo / 2) }));
    cores = cortar([...[...cores].map(([cor, forma]) => ({ cor, forma })), ...grossas]);
  }
  // cores vizinhas dividem a mesma linha: 5 µm a menos em cada uma e as duas não se atravessam na conta
  return [...cores].map(([cor, forma]) => ({ cor, forma: inflar(forma, -0.005), area: area(forma), finas: area(finas.get(cor) || []) })).filter((x) => x.forma.length).sort((a, b) => b.area - a.area);
}

/** Uma forma do Clipper2 como traçado (só linhas retas), e onde fica o meio dela. */
export function paraTracado(forma) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of forma) for (const q of c) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  const mx = (x0 + x1) / 2 / ESCALA, my = (y0 + y1) / 2 / ESCALA, tres = (v) => Math.round(v * 1000) / 1000;
  return {
    meio: [mx, my], largura: tres((x1 - x0) / ESCALA), altura: tres((y1 - y0) / ESCALA),
    tracado: { contornos: forma.map((c) => ({ fechado: true, pts: c.map((q) => [tres(q.x / ESCALA - mx), tres(q.y / ESCALA - my), 0, 0]) })) },
  };
}
