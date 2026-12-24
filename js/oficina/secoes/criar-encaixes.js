// Seção: tampas, roscas e ferragem (aba Criar, C7). Fazer a tampa da caixa escolhida, o par de
// uma rosca e a peça de teste pequena. A folga vem do perfil do filamento e fica gravada na
// receita; as medidas de cada peça se mudam como as das outras formas (criar.js).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { acertarMedidas, formaDe } from '../../base/formas3d/tabela.js';
import { mudaACaixa, porQueNaoTampa } from '../../base/formas3d/encaixes.js';
import { recipienteDaPeca } from '../../base/formas3d/objeto.js';
import { pecaDeTeste } from '../../base/formas3d/teste.js';
import { perfilDoFilamento } from '../../base/perfis-folga.js';
import { filamentoDaParte } from '../../base/projeto.js';
import { avisar } from '../../base/ui/paineis.js';
import { estado } from '../estado.js';

const c = estado.criar, t = c.tampa;
const mm = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** O perfil de folga do filamento n (o que está ligado a ele, ou o padrão). */
export function perfilDaVez(n = c.filamento) {
  const m = estado.malha;
  return perfilDoFilamento(estado.folgas, n, m && m.filamentos && m.filamentos[n - 1]).perfil;
}

/** De onde veio a folga. Sem a placa de folgas impressa, avisa que o número ainda é o de partida. */
export function avisoDaFolga(n = c.filamento) {
  const p = perfilDaVez(n);
  return p.testado ? `Folga da ${p.nome}, medida na placa de folgas: ${mm(p.folga)} mm.` : `Falta imprimir a placa de folgas da ${p.nome} (Encaixar › Placa de teste). Até lá vale ${mm(p.folga)} mm.`;
}

const filamentoDe = (o) => filamentoDaParte(o.partes[0], o);

/** As medidas da tampa que vai nascer para esta caixa. */
function medidasDaTampa(r, filamento) {
  return acertarMedidas('tampa', { jeito: t.jeito, trava: t.trava, topo: t.topo, encaixe: t.encaixe, parede: t.parede, folga: t.folga ?? perfilDaVez(filamento).folga, caixa: { forma: r.forma, medidas: r.medidas } });
}

const igual = (a, b) => ['jeito', 'trava', 'topo', 'folga'].every((k) => (a[k] || '') === (b[k] || ''));

function motivoDoNao(r, m) {
  const nao = porQueNaoTampa(m.jeito, m.caixa, m);
  if (nao) return nao;
  return r.par && mudaACaixa(m.jeito, m.trava) && !igual(r.par, m) ? 'Esta caixa já tem o encaixe de outra tampa. Desfaça aquela (Ctrl+Z) ou use Separar formas antes de trocar.' : '';
}

export function dadosDaTampa(lista) {
  const o = lista.length === 1 && estado.malha ? estado.malha.objetos[lista[0]] : null, r = o && recipienteDaPeca(estado.malha, o);
  if (!r || formaDe(r.forma).grupo === 'feita' && r.forma !== 'desenho' && r.forma !== 'texto') return { caixa: '' };
  if (!(r.medidas.parede > 0)) return { caixa: '', dica: 'Esta peça não é oca. Em Formas, marque "Oca, aberta em cima" nela.' };
  const f = filamentoDe(o), m = medidasDaTampa(r, f);
  return { caixa: o.nome, jeito: m.jeito, trava: !!m.trava, topo: m.topo, encaixe: m.encaixe, parede: m.parede, folga: m.folga, avisoDaFolga: avisoDaFolga(f), motivo: motivoDoNao(r, m) };
}

/** Uma opção da tampa mudou no painel. */
export function mudarTampa(id, valor) {
  if (id === 'jeito' || id === 'trava') t[id] = valor;
  else if (Number.isFinite(valor)) t[id] = valor;
}

/** As contas com nome da caixa valem também para a tampa, que guarda as medidas dela. */
const contasDaCaixa = (contas) => (contas ? { contas: Object.fromEntries(Object.entries(contas).map(([k, v]) => [`caixa.${k}`, v])) } : {});

/** A receita da tampa da peça io: a caixa ganha o encaixe (se precisa) e a tampa nasce solta. */
export function receitaDaTampa(io) {
  const o = estado.malha.objetos[io], r = recipienteDaPeca(estado.malha, o);
  if (!r) return null;
  const filamento = filamentoDe(o), m = medidasDaTampa(r, filamento), nao = motivoDoNao(r, m);
  if (nao) { avisar(nao, 'aviso', 6000); return null; }
  const comum = { filamento, ...contasDaCaixa(r.contas) };
  const tampa = { forma: 'tampa', medidas: m, papel: 'solido', nome: `Tampa de ${o.nome}`.slice(0, 40), solta: true, ...comum };
  if (!mudaACaixa(m.jeito, m.trava) || r.par) return { itens: [{ ...tampa, solta: false }], nome: tampa.nome };
  return {
    itens: [{ forma: 'par-da-tampa', medidas: acertarMedidas('par-da-tampa', m), papel: m.jeito === 'corredica' ? 'furo' : 'solido', nome: 'Encaixe da tampa', T: [...r.M], ...comum }, tampa],
    juntar: { objeto: io, nome: o.nome, conferida: true }, // (a parede do trilho e a do nó são finas de propósito)
    nome: tampa.nome,
  };
}

/** O par de uma rosca, com as mesmas medidas. */
export function parDaRosca(forma, m, contas) {
  const folga = m.folga ?? perfilDaVez().folga, igualA = (ids) => Object.fromEntries(ids.map((k) => [k, m[k]]));
  const par = {
    pote: ['tampa-rosca', { ...igualA(['diametro', 'parede', 'rosca', 'passo']), folga }],
    'tampa-rosca': ['pote', igualA(['diametro', 'parede', 'rosca', 'passo'])],
    parafuso: ['porca', { ...igualA(['diametro', 'chave', 'passo']), folga }],
    porca: ['parafuso', igualA(['diametro', 'chave', 'passo'])],
    'furo-rosca': ['parafuso', { ...igualA(['diametro', 'passo']), altura: m.altura - 1 }],
  }[forma];
  if (!par) return null;
  const guardadas = Object.fromEntries(Object.entries(contas || {}).filter(([k]) => par[1][k] !== undefined && k !== 'altura'));
  return { forma: par[0], medidas: acertarMedidas(par[0], par[1]), ...(Object.keys(guardadas).length ? { contas: guardadas } : {}) };
}

/** A receita da peça de teste, no filamento dado. */
export function receitaDoTeste(forma, medidas, filamento) {
  const r = pecaDeTeste(forma, medidas);
  if (!r) { avisar('Esta medida é pequena demais para uma peça de teste.', 'aviso', 4000); return null; }
  return { itens: r.itens.map((i) => ({ ...i, filamento })), ...(r.juntar ? { juntar: r.juntar } : {}), nome: 'Peça de teste' };
}
/** O teste da tampa, com as opções do painel. */
export function testeDaTampa(io) {
  const o = estado.malha.objetos[io], r = recipienteDaPeca(estado.malha, o);
  return r ? receitaDoTeste('tampa', medidasDaTampa(r, filamentoDe(o)), filamentoDe(o)) : null;
}
