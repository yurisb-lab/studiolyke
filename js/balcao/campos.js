// Campos que se repetem nos formulários do Balcão: fontes, filamentos do AMS e enfeites.

import { FONTES, NOMES_ESTILO, fichaDaFonte } from '../base/fontes.js';
import { ENFEITES, iconeDoEnfeite } from './enfeites.js';
import { SLOTS } from './padroes.js';
import { JEITOS, FORMATOS, iconeDoContorno } from './contornos.js';
import { chavesDosNomes, acompanharFontes, variarFontes } from './fontes-dos-nomes.js';

/** Cria um elemento: el('p', { class: 'dica' }, 'texto', filho…). */
export function el(nome, atributos = {}, ...filhos) {
  const e = document.createElement(nome);
  for (const [k, v] of Object.entries(atributos)) if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  e.append(...filhos.filter((f) => f != null));
  return e;
}

export const familiaCss = (f) => `"L ${f.arquivo.replace(/-[^-]*\.ttf$/, '')}"`;

/**
 * A grade de fontes (cada cartão mostra a amostra na própria letra), com os botões que
 * filtram pelo grupo. Só o grupo aberto baixa as letras das amostras (modo leve).
 */
export function montarFontes(caixa, nomeCampo = 'fonte') {
  const filtro = document.createElement('div');
  filtro.className = 'filtro-fontes';
  filtro.setAttribute('role', 'group');
  filtro.setAttribute('aria-label', 'Grupo de fontes');
  for (const [id, nome] of [...Object.entries(NOMES_ESTILO), ['todas', 'Todas']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.grupoFontes = id;
    const n = document.createElement('small');
    n.textContent = String(id === 'todas' ? FONTES.length : FONTES.filter((f) => f.estilo === id).length);
    b.append(`${nome} `, n);
    b.addEventListener('click', () => filtrarFontes(caixa, id));
    filtro.append(b);
  }
  caixa.replaceChildren(filtro);
  for (const f of FONTES) {
    const l = document.createElement('label');
    l.className = 'fonte';
    l.title = `${f.nome} (${f.licenca})`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = f.id;
    const amostra = document.createElement('span');
    amostra.className = 'amostra';
    amostra.style.fontFamily = `${familiaCss(f)}, system-ui, sans-serif`;
    amostra.textContent = f.nome;
    const nome = document.createElement('span');
    nome.className = 'nome-fonte';
    nome.textContent = f.nome;
    l.append(r, amostra, nome);
    caixa.append(l);
  }
  filtrarFontes(caixa, FONTES[0].estilo);
}

/** Mostra só as fontes do grupo ('todas' = o catálogo inteiro). A escolhida continua valendo, mesmo escondida. */
function filtrarFontes(caixa, grupo) {
  caixa.dataset.grupo = grupo;
  caixa.querySelectorAll('[data-grupo-fontes]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.grupoFontes === grupo)));
  caixa.querySelectorAll('.fonte').forEach((l) => { l.hidden = grupo !== 'todas' && fichaDaFonte(l.querySelector('input').value).estilo !== grupo; });
}

/** Abriu outra receita: se a fonte dela está escondida, abre o grupo dela. */
export function mostrarFonteEscolhida(caixa) {
  const r = caixa.querySelector('.fonte input:checked');
  if (r && r.closest('.fonte').hidden) filtrarFontes(caixa, fichaDaFonte(r.value).estilo);
}

/** Lista suspensa de fontes, por grupo. geral: o texto da primeira opção (segue a fonte geral). */
export function seletorDeFonte(rotulo, valor = '', geral = 'Fonte geral') {
  const s = document.createElement('select');
  s.setAttribute('aria-label', rotulo);
  s.append(new Option(geral, ''));
  for (const [id, nome] of Object.entries(NOMES_ESTILO)) {
    const g = document.createElement('optgroup');
    g.label = nome;
    g.append(...FONTES.filter((f) => f.estilo === id).map((f) => new Option(f.nome, f.id)));
    s.append(g);
  }
  s.value = valor;
  return s;
}

/**
 * As linhas "fonte de cada nome" (4.6b): uma por nome, com a lista de fontes, e os botões
 * "Variar as fontes" (usa o grupo aberto na grade) e "Tirar todas" (voltam à geral).
 * grade: a grade de fontes ao lado. aoMudar(): alguém trocou uma fonte.
 * atualizar(nomes, geral): a lista mudou (nomes = textos, ou [{ chave, nome, geral? }] quando a
 * chave é a posição); cada nome continua com a fonte dele. fontes: { chave: id }.
 */
export function criarFontesDosNomes({ titulo, grade, aoMudar, rotuloGeral = 'Fonte geral' }) {
  const caixa = document.createElement('div');
  caixa.className = 'fontes-dos-nomes';
  caixa.innerHTML = '<details><summary><span></span> <small></small></summary><div class="palavras"></div></details><div class="botoes-fontes"><button type="button" class="botao" data-variar><span>Variar as fontes</span></button><button type="button" class="botao discreto" data-todas-geral>Tirar todas</button></div><p class="dica"></p>';
  caixa.querySelector('summary span').textContent = titulo;
  const linhas = caixa.querySelector('.palavras'), abrir = caixa.querySelector('details');
  let itens = [], fontes = {}, geral = '', vez = 0, montada = '';

  function desenhar() {
    const proprias = itens.filter((x) => fontes[x.chave]).length;
    caixa.querySelector('small').textContent = proprias ? `(${proprias} com fonte própria)` : '';
    caixa.querySelector('[data-todas-geral]').hidden = !proprias;
    const nomeGrupo = NOMES_ESTILO[grade.dataset.grupo];
    caixa.querySelector('.dica').textContent = nomeGrupo ? `"Variar" sorteia entre as fontes do grupo aberto acima (${nomeGrupo}). Toque de novo para outra mistura.` : '"Variar" sorteia entre todas as fontes. Toque de novo para outra mistura.';
    if (!abrir.open) return; // fechada, não monta as linhas (até 60 listas de fontes)
    const assinatura = JSON.stringify(itens.map((x) => [x.chave, x.nome]));
    if (assinatura !== montada) {
      montada = assinatura;
      linhas.replaceChildren(...itens.map(({ chave, nome }) => {
        const l = document.createElement('div');
        l.className = 'palavra so-fonte';
        l.dataset.nomeFonte = chave;
        const n = document.createElement('span');
        n.className = 'nome-palavra';
        n.textContent = nome;
        l.append(n, seletorDeFonte(`Fonte de ${nome}`, '', rotuloGeral));
        return l;
      }));
    }
    linhas.querySelectorAll('[data-nome-fonte]').forEach((l, i) => {
      const id = fontes[l.dataset.nomeFonte] || '';
      const s = l.querySelector('select');
      if (s.value !== id) s.value = id;
      l.querySelector('.nome-palavra').style.fontFamily = `${familiaCss(fichaDaFonte(id || itens[i].geral || geral))}, system-ui, sans-serif`;
    });
  }

  abrir.addEventListener('toggle', desenhar);
  grade.addEventListener('click', (e) => { if (e.target.closest('[data-grupo-fontes]')) desenhar(); });
  const mudou = (novas) => { fontes = novas; desenhar(); aoMudar(); };
  // (o formulário também escuta "input" e "change": aqui o aviso é o aoMudar, uma vez só)
  linhas.addEventListener('input', (e) => e.stopPropagation());
  linhas.addEventListener('change', (e) => {
    e.stopPropagation();
    const novas = { ...fontes }, chave = e.target.closest('[data-nome-fonte]').dataset.nomeFonte;
    if (e.target.value) novas[chave] = e.target.value; else delete novas[chave];
    mudou(novas);
  });
  caixa.querySelector('[data-variar]').addEventListener('click', () => { abrir.open = true; mudou(variarFontes(itens.map((x) => x.chave), grade.dataset.grupo, vez++)); });
  caixa.querySelector('[data-todas-geral]').addEventListener('click', () => mudou({}));

  return {
    elemento: caixa,
    get fontes() { return fontes; },
    /** Abriu outra receita: estas são as fontes dela (a lista vem no atualizar seguinte). */
    definir(novas) { fontes = { ...novas }; itens = []; },
    atualizar(nomes, fonteGeral) {
      const novos = nomes.length && typeof nomes[0] === 'string' ? chavesDosNomes(nomes).map((chave, i) => ({ chave, nome: nomes[i] })) : nomes;
      if (!novos.length) return fontes; // apagou tudo para colar de novo: não esquece as fontes
      const porPosicao = novos.some((x) => x.porPosicao);
      if (itens.length && !porPosicao) fontes = acompanharFontes(itens.map((x) => x.chave), novos.map((x) => x.chave), fontes);
      itens = novos;
      geral = fonteGeral;
      desenhar();
      return fontes;
    },
  };
}

/** Os quatro filamentos do AMS (ou os de uma lista própria: js/balcao/cores-livres.js). */
export function montarSlots(caixa, nomeCampo, slots = SLOTS) {
  const escolhido = (caixa.querySelector('input:checked') || {}).value;
  caixa.replaceChildren();
  for (const s of slots) {
    const l = document.createElement('label');
    l.className = 'slot';
    l.title = `Filamento ${s.n}: ${s.nome}`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = String(s.n);
    r.setAttribute('aria-label', `Filamento ${s.n}, ${s.nome}`);
    const b = document.createElement('span');
    b.className = 'bolinha';
    b.style.background = s.cor;
    b.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
    b.textContent = String(s.n);
    r.checked = r.value === escolhido;
    l.append(r, b);
    caixa.append(l);
  }
}

/** Os botões das formas de enfeite (o ícone é desenhado depois que o Clipper2 chega). */
export function montarFormas(caixa) {
  const campo = caixa.dataset.campo;
  caixa.replaceChildren();
  const lista = [...(caixa.dataset.nenhum ? [{ id: 'nenhum', nome: 'Nenhum' }] : []), ...ENFEITES];
  for (const e of lista) {
    const l = document.createElement('label');
    l.className = 'forma';
    l.title = e.nome;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = campo;
    r.value = e.id;
    r.setAttribute('aria-label', e.nome);
    let figura;
    if (e.id === 'nenhum') {
      figura = document.createElement('span');
      figura.className = 'sem';
    } else {
      figura = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      figura.setAttribute('viewBox', '-11 -11 22 22');
      figura.setAttribute('aria-hidden', 'true');
      figura.dataset.forma = e.id;
    }
    const nome = document.createElement('span');
    nome.className = 'nome-forma';
    nome.textContent = e.nome;
    l.append(r, figura, nome);
    caixa.append(l);
  }
}

/** Os botões do jeito do contorno e do formato da base (caixa com data-contornos). */
export function montarContornos(caixa) {
  const tipo = caixa.dataset.contornos;
  caixa.replaceChildren(...(tipo === 'formato' ? FORMATOS : JEITOS).map((j) => {
    const l = document.createElement('label');
    l.className = 'forma';
    l.innerHTML = `<input type="radio" name="${tipo}" value="${j.id}"><svg viewBox="-20 -13 40 26" aria-hidden="true" data-contorno="${tipo}:${j.id}"></svg><span class="nome-forma">${j.nome}</span>`;
    return l;
  }));
}

/** Desenha os ícones das formas (precisa do Clipper2). */
export function desenharIcones() {
  const icones = new Map(ENFEITES.map((e) => [e.id, iconeDoEnfeite(e.id)]));
  document.querySelectorAll('.forma svg[data-forma]').forEach((svg) => {
    const ic = icones.get(svg.dataset.forma);
    svg.innerHTML = `<path class="corpo" fill-rule="evenodd" d="${ic.d}"/>${ic.miolo ? `<path class="miolo" d="${ic.miolo}"/>` : ''}`;
  });
  document.querySelectorAll('.forma svg[data-contorno]').forEach((svg) => {
    const ic = iconeDoContorno(...svg.dataset.contorno.split(':'));
    svg.innerHTML = `<path class="corpo" fill-rule="evenodd" d="${ic.d}"/>${ic.miolo ? `<path class="miolo" fill-rule="evenodd" d="${ic.miolo}"/>` : ''}`;
  });
}

/** Cor clara? (texto escuro por cima) */
export function clara(cor) {
  const n = parseInt(cor.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
