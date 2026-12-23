// As escolhas do "Preparar boneco" guardadas para o próximo (2.13c). Só fica o que a pessoa
// DESLIGOU: ligar um passo que o app achou grande demais para fazer sozinho (um corte de 8 mm
// embaixo, por exemplo) vale só para aquele boneco.

import * as armazenamento from '../../base/armazenamento.js';
import { passosDoPreparo } from './preparo-passos.js';

const CHAVE = 'preparo';
const conhecidos = () => new Set(passosDoPreparo().map((p) => p.id));

/** Os passos desligados da última vez (Set de ids). */
export async function lerDesligados() {
  const d = await armazenamento.ler('perfis', CHAVE, null), sim = conhecidos();
  return new Set((Array.isArray(d && d.desligados) ? d.desligados : []).filter((id) => sim.has(id)));
}

/**
 * Junta o que foi escolhido agora: passos = [{ id, ligado }] só dos que o app faria sozinho.
 * Quem não tinha nada para fazer neste boneco continua como estava.
 */
export function juntarEscolhas(antes, passos) {
  const r = new Set(antes);
  for (const { id, ligado } of passos) if (ligado) r.delete(id); else r.add(id);
  return r;
}

export async function gravarDesligados(desligados) {
  await armazenamento.gravar('perfis', CHAVE, { desligados: [...desligados] });
}
