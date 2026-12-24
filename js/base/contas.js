// Contas nos campos de medida: "80/3", "25,4*2", "(100-8)/2". Leitor próprio, sem eval: só
// números, + - * / e parênteses. Aceita vírgula ou ponto, "x" e "×" para vezes, "÷" e ":"
// para dividir, e "mm" no fim.
//
//   calcular(texto) → número, ou NaN quando não é uma conta
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

export function calcular(texto) {
  if (typeof texto === 'number') return texto;
  const s = String(texto == null ? '' : texto).toLowerCase().replace(/mm\s*$/, '')
    .replace(/,/g, '.').replace(/[x×]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-').replace(/\s+/g, '').replace(/^=/, '');
  if (!s || s.length > 80 || /[^\d.+\-*/()]/.test(s)) return NaN;
  let i = 0;
  const soma = () => {
    let v = vezes();
    while (s[i] === '+' || s[i] === '-') { const mais = s[i++] === '+'; const b = vezes(); v = mais ? v + b : v - b; }
    return v;
  };
  const vezes = () => {
    let v = sinal();
    while (s[i] === '*' || s[i] === '/') { const mult = s[i++] === '*'; const b = sinal(); v = mult ? v * b : v / b; }
    return v;
  };
  const sinal = () => {
    if (s[i] === '-') { i++; return -sinal(); }
    if (s[i] === '+') { i++; return sinal(); }
    if (s[i] === '(') {
      i++;
      const v = soma();
      if (s[i++] !== ')') return NaN;
      return v;
    }
    const n = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!n) { i++; return NaN; }
    i += n[0].length;
    return Number(n[0]);
  };
  const v = soma();
  return i === s.length && Number.isFinite(v) ? v : NaN;
}
