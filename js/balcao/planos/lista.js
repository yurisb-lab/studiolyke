// Os produtos do Balcão que usam a tela comum (tela.js), na ordem em que aparecem no seletor.

import { KIT, definirProdutos } from './kit.js';
import { PAR } from './par.js';
import { REDONDO } from './redondo.js';
import { ESCOLAR } from './escolar.js';
import { TAG } from './tag.js';
import { LAPIS } from './lapis.js';
import { LETREIRO } from './letreiro.js';
import { TOPO } from './topo.js';
import { INICIAL } from './inicial.js';
import { LETRA_EM_PE } from './letra-em-pe.js';
import { PLACA } from './placa-encaixe.js';
import { ALFABETO } from './alfabeto.js';
import { FLOR } from './flor.js';
import { LABIRINTO } from './labirinto.js';
import { LUMINARIA } from './luminaria.js';

export const PLANOS = [KIT, PAR, ESCOLAR, REDONDO, INICIAL, FLOR, TAG, LAPIS, LETREIRO, LETRA_EM_PE, PLACA, ALFABETO, TOPO, LABIRINTO, LUMINARIA];
definirProdutos(PLANOS);
