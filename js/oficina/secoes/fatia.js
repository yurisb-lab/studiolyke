// Seção: fatia de teste da emenda (etapa 2.7). No mapa de montagem, cada emenda tem o
// botão "Fatia de teste": as opções (espessura, emenda inteira ou só em volta do
// conector) e "Abrir a fatia", que monta as duas pecinhas no worker e abre o 3MF delas
// como modelo novo (o trabalho atual fica guardado, como na placa de teste de folga).

import { estado } from '../estado.js';
import { avisar } from '../../base/ui/paineis.js';
import { nomeSeguro } from '../../base/ui/baixar.js';
import { gruposDeMontagem } from '../nucleo/montagem.js';
import { ESPESSURA_FATIA, sugerirSoConector, temFatia } from '../nucleo/fatia.js';
import { analisarNoWorker } from './corte.js';
import { abrirArquivo } from './abrir.js';

const fmt = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A emenda da fatia aberta (ou null se ela não existe mais). */
function emendaDaFatia(f = estado.montagem.fatia) {
  if (!f || !estado.malha) return null;
  const g = gruposDeMontagem(estado.malha).find((x) => x.id === f.grupo);
  const e = g && g.emendas.find((x) => x.a === f.a && x.b === f.b);
  return e && temFatia(e) ? e : null;
}

/** Abre (ou fecha, se já estava aberta) as opções da fatia da emenda "grupo:a-b". */
export function escolherFatia(chave) {
  const [g, par] = String(chave).split(':');
  const [a, b] = par.split('-').map(Number);
  const f = estado.montagem.fatia;
  if (f && f.grupo === Number(g) && f.a === a && f.b === b) {
    estado.montagem.fatia = null;
    return null;
  }
  const nova = { grupo: Number(g), a, b, espessura: ESPESSURA_FATIA, tamanho: 'emenda' };
  const e = emendaDaFatia(nova);
  if (!e) return null;
  // emenda grande (o tronco do smile, a faixa do arco): já vem "só em volta do conector"
  if (sugerirSoConector(e)) nova.tamanho = 'conector';
  estado.montagem.fatia = nova;
  return nova;
}

/** Muda uma opção da fatia aberta ({ espessura } ou { tamanho }). */
export function mudarFatia(mudanca) {
  const f = estado.montagem.fatia;
  if (!f) return;
  Object.assign(f, mudanca);
}

/** Monta a fatia no worker e abre como modelo novo. */
export async function abrirFatiaDeTeste() {
  const f = estado.montagem.fatia;
  if (!f || estado.ocupado || !emendaDaFatia(f)) return false;
  const pedido = { grupo: f.grupo, a: f.a, b: f.b, espessura: f.espessura, tamanho: f.tamanho };
  const r = await analisarNoWorker({ tipo: 'fatia', fatia: pedido }, 'Montando a fatia de teste…', 'Não consegui montar a fatia');
  if (!r || !r.arquivo) return false;
  const arquivo = new File([r.arquivo], nomeSeguro(`${r.info.nome}.3mf`), { type: 'model/3mf' });
  estado.montagem.fatia = null;
  await abrirArquivo(arquivo);
  const medidas = r.info.fatias.map((x) => x.medidas.map((y) => fmt(y)).join(' × ')).join(' e ');
  const soltos = r.info.soltos.length ? ` e ${r.info.soltos.length === 1 ? 'o conector solto' : `${r.info.soltos.length} conectores soltos`}` : '';
  avisar(`Fatia de teste da emenda ${r.info.a}-${r.info.b} aberta: duas fatias de ${fmt(r.info.espessura)} mm (${medidas} mm)${soltos}. Exporte, imprima e cole: se encaixar e ficar alinhada, a peça inteira também fica.`, 'ok', 12000);
  for (const a of r.avisos || []) avisar(a, 'aviso', 9000);
  return r.info;
}
