// Seção: medidas com nome, vários tamanhos e formas guardadas (aba Criar, C8). Os nomes são do
// projeto e moram no histórico: valem os do último passo que mexeu neles, então o Desfazer
// também volta o nome.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { calcular, chaveDoNome } from '../../base/contas.js';
import { contasQueValem, limparNome, MAX_NOMES_DE_MEDIDA, porQueNaoNome, temNome, usaNome, valoresDosNomes } from '../../base/nomes.js';
import { protegerGuardados } from '../../base/armazenamento.js';
import { formaDe } from '../../base/formas3d/tabela.js';
import { itemDaPeca, medidasDaPeca } from '../../base/formas3d/objeto.js';
import { nomesUsados } from '../../base/formas3d/refazer.js';
import { gravarForma, lerForma, listarFormas, MAX_NOME_DA_FORMA, mudarForma, tirarForma } from '../../base/formas-guardadas.js';
import { caixaDosObjetos } from '../../base/pecas.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { estado, paineis, visualizador } from '../estado.js';
import { escolhaValida, escolherPecas, ligarModoPecas, nomeDaEscolha } from './pecas.js';
import { renderizarPainelPecas } from './girar-tamanho.js';
import { executarPesada } from './recortar.js';
import { perguntarNome } from './projetos.js';
import { criarDoZero, deuCerto } from './criar.js';
import { temTravada } from './organizar.js';

const c = estado.criar;
const mm = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false });

// --- os nomes do projeto (C8a) ---------------------------------------------------------------

/** Os nomes que valem agora: [{ nome, valor }]. */
export function nomesDaVez() {
  const h = estado.historico;
  for (let i = h.posicao - 1; i >= 0; i--) if (Array.isArray(h.passos[i].params && h.passos[i].params.nomes)) return h.passos[i].params.nomes;
  return [];
}
let guardado = { nomes: null, valores: new Map() };
export function valoresDaVez() {
  const nomes = nomesDaVez();
  if (guardado.nomes !== nomes) guardado = { nomes, valores: valoresDosNomes(nomes).valores };
  return guardado.valores;
}
/** O número de um campo, que pode ser conta com nome. */
export const calcularAqui = (texto) => calcular(texto, valoresDaVez());
/** A conta para guardar na forma, se o campo usa um nome. */
export const contaDoCampo = (texto) => (temNome(texto, valoresDaVez()) ? String(texto).trim() : null);
export const contasVivas = (forma, medidas, contas) => contasQueValem(forma, medidas, contas, valoresDaVez());

async function gravarNomes(nomes, mudou) {
  if (estado.ocupado) return null;
  if (!estado.malha && !(await criarDoZero(''))) return null;
  const lista = [...escolhaValida()], r = await executarPesada('forma-nomes', { nomes, mudou }, 'Mudando as medidas…');
  if (deuCerto(r)) { if (lista.length) escolherPecas(lista); renderizarPainelPecas(); }
  return r;
}

export async function criarNome(nome, valor) {
  const nomes = nomesDaVez(), n = limparNome(nome), nao = porQueNaoNome(n, nomes.map((x) => x.nome));
  if (nao) { avisar(nao, 'aviso', 4000); return null; }
  if (nomes.length >= MAX_NOMES_DE_MEDIDA) { avisar(`O limite é ${MAX_NOMES_DE_MEDIDA} medidas com nome.`, 'aviso', 4000); return null; }
  const v = lerValor(valor, nomes);
  if (v == null) return null;
  const r = await gravarNomes([...nomes, { nome: n, valor: v }], `${n} = ${typeof v === 'number' ? mm(v) : v}`);
  if (r && !r.erro) { c.nomeNovo = { nome: '', valor: '' }; renderizarPainelPecas(); }
  return r;
}

/** Número, ou a conta como foi escrita; null (e o aviso) quando não dá. */
function lerValor(valor, nomes) {
  const so = calcular(valor), { valores } = valoresDosNomes(nomes);
  if (Number.isFinite(so)) return so;
  if (Number.isFinite(calcular(valor, valores))) return String(valor).trim();
  avisar(String(valor ?? '').trim() ? `Não entendi "${valor}". Use um número, ou uma conta com os nomes que já existem.` : 'Digite o valor da medida.', 'aviso', 4500);
  return null;
}

export function mudarNome(nome, valor) {
  const nomes = nomesDaVez(), k = chaveDoNome(nome), n = nomes.find((x) => chaveDoNome(x.nome) === k);
  if (!n) return null;
  const v = lerValor(valor, nomes.filter((x) => x !== n));
  if (v == null || v === n.valor) { renderizarPainelPecas(); return null; }
  const novos = nomes.map((x) => (x === n ? { ...x, valor: v } : x));
  if (valoresDosNomes(novos).erros.size) { avisar('Esta conta dá volta em círculo: um nome depende do outro.', 'aviso', 5000); renderizarPainelPecas(); return null; }
  return gravarNomes(novos, `${n.nome} = ${typeof v === 'number' ? mm(v) : v}`);
}

export function apagarNome(nome) {
  const nomes = nomesDaVez(), usa = nomes.filter((x) => x.nome !== nome && usaNome(x.valor, nome, nomes));
  if (usa.length) { avisar(`"${usa[0].nome}" usa esta medida na conta. Mude ela primeiro.`, 'aviso', 5000); return null; }
  return gravarNomes(nomes.filter((x) => x.nome !== nome), `sem ${nome}`);
}

/** A peça escolhida, se é uma forma só e ainda não usa nome nenhum. */
function paraNomear() {
  const l = escolhaValida(), o = l.length === 1 && estado.malha ? estado.malha.objetos[l[0]] : null, f = o && medidasDaPeca(estado.malha, o);
  if (!f || f.esticada || Object.keys(f.contas).length) return null;
  const quais = formaDe(f.forma).medidas.filter((d) => d.mm && f.medidas[d.id] > 0 && (d.eixo || d.id === 'parede'));
  return quais.length ? { io: l[0], o, f, quais } : null;
}

/** Cria um nome para cada medida da peça e liga os dois. */
export async function nomearPeca() {
  const p = paraNomear();
  if (!p || estado.ocupado || temTravada([p.io])) return null;
  const nomes = [...nomesDaVez()], contas = {};
  const medidas = [...p.quais, ...(p.f.medidas.parede > 0 && !p.quais.some((d) => d.id === 'parede') ? [{ id: 'parede', nome: 'Parede' }] : [])];
  for (const d of medidas) {
    const base = limparNome(d.nome).toLowerCase(), v = p.f.medidas[d.id];
    let nome = base;
    for (let i = 2; nomes.some((n) => chaveDoNome(n.nome) === chaveDoNome(nome) && n.valor !== v); i++) nome = `${base} ${i}`;
    if (!nomes.some((n) => chaveDoNome(n.nome) === chaveDoNome(nome))) nomes.push({ nome, valor: v });
    contas[d.id] = nome;
  }
  if (nomes.length > MAX_NOMES_DE_MEDIDA) { avisar(`O limite é ${MAX_NOMES_DE_MEDIDA} medidas com nome.`, 'aviso', 4000); return null; }
  const r = await executarPesada('forma-medidas', { objeto: p.io, forma: p.f.forma, medidas: p.f.medidas, contas, nomes, nome: p.o.nome }, 'Dando nome às medidas…');
  if (deuCerto(r)) { escolherPecas([p.io]); renderizarPainelPecas(); }
  return r;
}

// --- tamanhos (C8b) ----------------------------------------------------------------------------

const receitas = (lista) => lista.map((io) => { const o = estado.malha.objetos[io], x = itemDaPeca(estado.malha, o); return x && { ...x, T: [...o.matriz] }; });
const quemE = (lista) => (lista.length === 1 ? `"${estado.malha.objetos[lista[0]].nome}"` : `${lista.length} peças`);

/** A tabela: uma linha por medida com nome (número) que as peças usam. */
export function tamanhosDaVez() {
  const lista = estado.malha ? escolhaValida() : [], t = c.tamanhos, itens = lista.length ? receitas(lista) : [];
  if (!lista.length) return { nomes: t.nomes, linhas: [], dica: 'Escolha a peça (e a tampa dela, se tiver).' };
  if (itens.some((x) => !x)) return { nomes: t.nomes, linhas: [], dica: 'Uma das peças escolhidas não é forma da aba Criar, ou já mudou por outra ferramenta.' };
  const nomes = nomesDaVez(), valores = valoresDaVez(), usados = nomesUsados({ itens }, nomes).filter((n) => typeof n.valor === 'number');
  if (!usados.length) return { nomes: t.nomes, linhas: [], dica: 'As peças escolhidas ainda não usam medidas com nome.' };
  const linhas = usados.map((n, k) => {
    const v = valores.get(chaveDoNome(n.nome)), dados = t.valores[n.nome] || {};
    // a primeira medida já vem com uma sugestão: de 25 em 25 %, com o tamanho de agora no meio
    return { nome: n.nome, valores: t.nomes.map((_, i) => dados[i] ?? (k ? v : Math.max(1, Math.round(v * (1 + 0.25 * (i - Math.floor((t.nomes.length - 1) / 2))))))) };
  });
  return { nomes: t.nomes, linhas, quem: quemE(lista) };
}

export function mudarTamanho(nome, coluna, valor) {
  if (Number.isFinite(valor) && valor > 0) (c.tamanhos.valores[nome] ||= {})[coluna] = valor;
}
function maisTamanho(d) {
  const t = c.tamanhos, sugestoes = ['P', 'M', 'G', 'GG', 'XG', 'XXG'];
  if (d > 0) t.nomes.push(sugestoes.find((n) => !t.nomes.includes(n)) || `T${t.nomes.length + 1}`);
  else { t.nomes.pop(); for (const v of Object.values(t.valores)) delete v[t.nomes.length]; }
}

export async function fazerTamanhos() {
  const lista = [...escolhaValida()], t = tamanhosDaVez();
  if (!t.linhas.length || estado.ocupado) return null;
  const nomes = nomesDaVez(), tamanhos = t.nomes.map((nome, i) => ({ nome, nomes: nomes.map((n) => { const l = t.linhas.find((x) => x.nome === n.nome); return l ? { ...n, valor: l.valores[i] } : n; }) }));
  if (modoGaveta()) paineis.fechar();
  const r = await executarPesada('forma-tamanhos', { objetos: lista, tamanhos }, 'Fazendo os tamanhos…');
  if (!deuCerto(r)) return r;
  escolherPecas(lista);
  avisar(`${tamanhos.length} ${tamanhos.length === 1 ? 'tamanho pronto' : 'tamanhos prontos'}, cada um na própria placa. A original continua na placa dela.`, 'ok', 7000);
  return r;
}

// --- formas guardadas (C8c) e Balcão (C8d) -----------------------------------------------------

export async function abrirGuardadas() {
  c.guardadas = await listarFormas().catch(() => []);
  if (estado.malha) renderizarPainelPecas();
}

async function fotografar(lista) {
  try {
    const x = caixaDosObjetos(estado.malha, lista), png = await visualizador.capturarMiniatura(128, { min: x.min, max: x.max, lado: [0.7, -1, 0.75], cima: [0, 0, 1] });
    let s = '';
    for (const b of png) s += String.fromCharCode(b);
    return `data:image/png;base64,${btoa(s)}`;
  } catch (e) {
    console.warn('Sem foto da forma:', e);
    return null;
  }
}

export async function guardarForma(nome = null) {
  const m = estado.malha, lista = m ? [...escolhaValida()] : [];
  if (!lista.length || estado.ocupado) return null;
  const itens = receitas(lista);
  if (itens.some((x) => !x)) { avisar('Só dá para guardar formas da aba Criar que não mudaram por outra ferramenta. Para guardar o modelo, salve o projeto.', 'aviso', 7000); return null; }
  const dado = nome || await perguntarNome(nomeDaEscolha(lista).slice(0, MAX_NOME_DA_FORMA), { titulo: 'Guardar a forma', rotulo: 'Nome', botao: 'Guardar' });
  if (!dado || estado.malha !== m || estado.ocupado) return null;
  const x = caixaDosObjetos(m, lista), meio = [(x.min[0] + x.max[0]) / 2, (x.min[1] + x.max[1]) / 2, x.min[2]];
  const noMeio = itens.map((i) => ({ ...i, T: i.T.map((v, k) => (k < 9 ? v : v - meio[k - 9])) }));
  let f;
  try {
    f = await gravarForma({ nome: dado, itens: noMeio, nomes: nomesUsados({ itens }, nomesDaVez()), tamanho: x.max.map((v, e) => v - x.min[e]), miniatura: await fotografar(lista) });
  } catch (e) { avisar(`Não deu para guardar neste aparelho: ${e.message}`, 'erro', 8000); return null; }
  protegerGuardados();
  await abrirGuardadas();
  avisar(`"${f.nome}" guardada em Minhas formas.`, 'ok', 3500);
  return f;
}

/** Põe na mesa. Nome que o projeto já tem fica com o valor do projeto; os outros entram junto. */
export async function porGuardada(id) {
  const f = c.guardadas.find((x) => x.id === id), dados = f && await lerForma(id);
  if (!dados) { avisar('Esta forma não está mais guardada neste aparelho.', 'aviso', 5000); return null; }
  if (estado.ocupado || (!estado.malha && !(await criarDoZero('')))) return null;
  if (!estado.pecas.ativo) ligarModoPecas(true);
  const aqui = nomesDaVez(), tem = new Set(aqui.map((n) => chaveDoNome(n.nome))), iguais = dados.nomes.filter((n) => tem.has(chaveDoNome(n.nome)));
  if (modoGaveta()) paineis.fechar();
  const r = await executarPesada('forma-guardada', { nome: f.nome, itens: dados.itens, nomes: [...aqui, ...dados.nomes.filter((n) => !tem.has(chaveDoNome(n.nome)))] }, 'Pondo a forma…');
  if (!deuCerto(r)) return r;
  escolherPecas(r.info.novos);
  if (iguais.length) avisar(`Este projeto já tem ${iguais.map((n) => `"${n.nome}"`).join(', ')}: a forma usou o valor daqui.`, 'info', 6000);
  return r;
}

async function apagarGuardada(id) {
  const f = c.guardadas.find((x) => x.id === id);
  if (!f) return;
  const voltar = await tirarForma(id);
  await abrirGuardadas();
  avisar(`"${f.nome}" apagada.`, 'info', 10000, { rotulo: 'Desfazer', fazer: async () => { await voltar(); await abrirGuardadas(); } });
}

async function renomearGuardada(id) {
  const f = c.guardadas.find((x) => x.id === id), nome = f && await perguntarNome(f.nome, { titulo: 'Nome da forma', rotulo: 'Nome', botao: 'Guardar' });
  if (nome) { await mudarForma(id, { nome }); await abrirGuardadas(); }
}

const temTexto = (x) => (x.itens ? x.itens.some(temTexto) : x.forma === 'texto');
async function abrirBalcao(id) {
  if (c.balcao && c.balcao.id === id) { c.balcao = null; renderizarPainelPecas(); return; }
  const f = c.guardadas.find((x) => x.id === id), dados = f && await lerForma(id);
  if (!dados) return;
  const nomes = dados.nomes.filter((n) => typeof n.valor === 'number'), texto = dados.itens.some(temTexto);
  c.balcao = { id, ja: !!f.balcao, nomes, temTexto: texto, abertos: f.balcao ? { nomes: [...f.balcao.nomes], textos: !!f.balcao.textos, cores: !!f.balcao.cores } : { nomes: nomes.map((n) => n.nome), textos: texto, cores: true } };
  renderizarPainelPecas();
}

export async function mandarParaOBalcao(sim = true) {
  const b = c.balcao;
  if (!b) return null;
  const f = await mudarForma(b.id, { balcao: sim ? b.abertos : null });
  c.balcao = null;
  await abrirGuardadas();
  if (f) avisar(sim ? `"${f.nome}" está no Balcão, na lista de produtos.` : `"${f.nome}" saiu do Balcão.`, 'ok', 5000);
  return f;
}

// --- painel --------------------------------------------------------------------------------------

export function dadosDosNomes() {
  const nomes = nomesDaVez(), { valores, erros } = valoresDosNomes(nomes), p = estado.malha ? paraNomear() : null;
  return { nomes: nomes.map((n) => ({ ...n, numero: valores.get(chaveDoNome(n.nome)), erro: erros.has(chaveDoNome(n.nome)) })), novo: c.nomeNovo, podeNomear: p ? p.o.nome : '', tamanhos: tamanhosDaVez() };
}
export function dadosDasGuardadas() {
  const lista = estado.malha ? escolhaValida() : [];
  return { lista: c.guardadas, quem: lista.length ? quemE(lista) : '', aberta: c.balcao ? c.balcao.id : '', balcao: c.balcao, motivo: '' };
}

/** Toque num botão destes blocos. Devolve se era daqui. */
export function clicarNosNomes(d) {
  const redesenhar = () => renderizarPainelPecas();
  if (d.nomeCriar !== undefined) criarNome(c.nomeNovo.nome, c.nomeNovo.valor);
  else if (d.nomeTirar) apagarNome(d.nomeTirar);
  else if (d.nomeDaPeca !== undefined) nomearPeca();
  else if (d.tamanhoMais) { maisTamanho(Number(d.tamanhoMais)); redesenhar(); }
  else if (d.tamanhoFazer !== undefined) fazerTamanhos();
  else if (d.guardadaNova !== undefined) guardarForma();
  else if (d.guardadaPor) porGuardada(d.guardadaPor);
  else if (d.guardadaBalcao) abrirBalcao(d.guardadaBalcao);
  else if (d.guardadaNome) renomearGuardada(d.guardadaNome);
  else if (d.guardadaApagar) apagarGuardada(d.guardadaApagar);
  else if (d.balcaoMandar !== undefined) mandarParaOBalcao(true);
  else if (d.balcaoTirar !== undefined) mandarParaOBalcao(false);
  else return false;
  return true;
}

export function mudarNosNomes(d, t) {
  if (d.nomeValor) mudarNome(d.nomeValor, t.value);
  else if (d.nomeNovo !== undefined) c.nomeNovo.nome = t.value;
  else if (d.nomeNovoValor !== undefined) c.nomeNovo.valor = t.value;
  else if (d.tamanhoNome) { const n = limparNome(t.value), i = Number(d.tamanhoNome); if (n && !c.tamanhos.nomes.some((x, k) => k !== i && x === n)) c.tamanhos.nomes[i] = n; renderizarPainelPecas(); }
  else if (d.tamanhoValor) { mudarTamanho(d.tamanhoValor, Number(d.coluna), calcularAqui(t.value)); renderizarPainelPecas(); }
  else if (d.balcaoNome && c.balcao) { const a = c.balcao.abertos; a.nomes = t.checked ? [...a.nomes, d.balcaoNome] : a.nomes.filter((n) => n !== d.balcaoNome); }
  else if (d.balcaoOpcao && c.balcao) c.balcao.abertos[d.balcaoOpcao] = t.checked;
  else return false;
  return true;
}
