// Operações da Oficina: registra as FICHAS delas no registro da base (o código de cada
// uma só é baixado quando ela é usada) e repassa o registro.
// A página e o worker da Oficina importam daqui (assim conhecem todas as operações).

import { registrar, carregarOperacoes } from '../base/operacoes.js';
import { FICHAS } from './fichas.js';

export const DA_OFICINA = Object.values(FICHAS);
// a textura em relevo (fase 5) acompanha qualquer operação que refaça triângulos: o código dela entra junto
for (const f of DA_OFICINA) {
  const baixar = f.carregar;
  if (f.tipo !== 'textura') f.carregar = () => Promise.all([baixar(), import('./nucleo/levar-textura.js')]).then(([op, m]) => m.comTextura(op));
}
registrar(...DA_OFICINA);

/** Baixa o código de todas as operações da Oficina (testes; ou para usar sem internet depois). */
export function carregarTodas() {
  return carregarOperacoes(DA_OFICINA.map((f) => f.tipo));
}

export { OPERACOES, registrar, operacao, operacaoPronta, carregada, carregarOperacoes, aplicarReceitas, numerarDepoisDe, transferiveisDasVoltas, DA_MESA } from '../base/operacoes.js';
