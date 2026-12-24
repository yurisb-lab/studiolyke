// Contas nos campos de medida: "80/3", "25,4*2", "(100-8)/2" ou, com as medidas com nome do
// projeto (js/base/nomes.js), "largura - 2*parede". Leitor próprio, sem eval: só números, nomes,
// + - * / e parênteses. Aceita vírgula ou ponto, "x" e "×" para vezes, "÷" e ":" para dividir, e
// "mm" no fim.
//
//   calcular(texto, valores) → número, ou NaN quando não é uma conta
//     valores  Map (chave do nome → número), de valoresDosNomes()
//   chaveDoNome(nome) → o nome sem acento, espaço nem maiúscula ("Largura da caixa" → larguradacaixa)
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

export const chaveDoNome = (nome) => String(nome ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

export function calcular(texto, valores = null) {
  if (typeof texto === 'number') return texto;
  const s = String(texto == null ? '' : texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/(\d)\s*mm\s*$/, '$1')
    .replace(/,/g, '.').replace(/×/g, 'x').replace(/[÷:]/g, '/').replace(/[−–]/g, '-').replace(/[\s_]+/g, '').replace(/^=/, '');
  if (!s || s.length > 80 || /[^a-z\d.+\-*/()]/.test(s)) return NaN;
  const nomes = valores ? [...valores.keys()].sort((a, b) => b.length - a.length) : [];
  let i = 0;
  const soma = () => {
    let v = vezes();
    while (s[i] === '+' || s[i] === '-') { const mais = s[i++] === '+'; const b = vezes(); v = mais ? v + b : v - b; }
    return v;
  };
  const vezes = () => {
    let v = sinal();
    while (s[i] === '*' || s[i] === 'x' || s[i] === '/') { const divide = s[i++] === '/'; const b = sinal(); v = divide ? v / b : v * b; }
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
    const nome = nomes.find((k) => s.startsWith(k, i));
    if (nome) { i += nome.length; return valores.get(nome); }
    const n = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!n) { i++; return NaN; }
    i += n[0].length;
    return Number(n[0]);
  };
  const v = soma();
  return i === s.length && Number.isFinite(v) ? v : NaN;
}
