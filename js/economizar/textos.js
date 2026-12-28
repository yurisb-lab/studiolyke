// Números e frases da tela do Economizar.

export const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function gramas(g) {
  const x = Math.abs(g);
  return `${x.toLocaleString('pt-BR', { maximumFractionDigits: x < 10 ? 1 : 0 })}\u00a0g`;
}

// (espaços que não quebram: "1 h 30 min" nunca se parte no meio da linha)
/** "25 min", "1 h 30 min": de 5 em 5 minutos a partir de meia hora (é estimativa). */
export function tempo(minutos) {
  let m = Math.round(Math.abs(minutos));
  if (m >= 30) m = Math.round(m / 5) * 5;
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}\u00a0h${r ? `\u00a0${r}\u00a0min` : ''}` : `${m}\u00a0min`;
}

const contam = ({ gramas: g, minutos: m }) => ({ g: Math.abs(g) >= 0.3, m: Math.abs(m) >= 1 });
const junto = (l) => l.join(' e ');

/** O ganho em palavras: "poupa cerca de 36 g e 1 h 30 min", "gasta cerca de 20 g a mais". */
export function textoDoGanho(ganho) {
  if (!ganho) return 'sem estimativa';
  const c = contam(ganho), poupa = [], gasta = [];
  if (c.g) (ganho.gramas > 0 ? poupa : gasta).push(gramas(ganho.gramas));
  if (c.m) (ganho.minutos > 0 ? poupa : gasta).push(tempo(ganho.minutos));
  if (!poupa.length && !gasta.length) return 'quase não muda o gasto';
  return [poupa.length ? `poupa cerca de ${junto(poupa)}` : '', gasta.length ? `gasta cerca de ${junto(gasta)} a mais` : ''].filter(Boolean).join(', mas ');
}
