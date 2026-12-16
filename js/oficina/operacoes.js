// Operações da Oficina: registra as dela no registro da base e repassa o registro.
// A página e o worker da Oficina importam daqui (assim conhecem todas as operações).

import { registrar } from '../base/operacoes.js';
import { recortar } from './ops/recortar.js';
import { cortar } from './ops/cortar.js';
import { porDePe } from './ops/por-de-pe.js';
import { incrustar } from './ops/incrustar.js';
import { pintar } from './ops/pintar.js';
import { consertar } from './ops/consertar.js';
import { fundir } from './ops/fundir.js';
import { alisar } from './ops/alisar.js';

export const DA_OFICINA = [recortar, cortar, porDePe, incrustar, pintar, consertar, fundir, alisar];
registrar(...DA_OFICINA);

export { OPERACOES, registrar, operacao, aplicarReceitas, transferiveisDasVoltas, DA_MESA } from '../base/operacoes.js';
