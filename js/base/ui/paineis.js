// Painéis responsivos.
//   Computador (>= 1100 px): ferramentas à esquerda, propriedades à direita, sempre visíveis.
//   Tablet (700 a 1099 px): os painéis viram gavetas laterais.
//   Celular (< 700 px): peça em tela cheia, barra embaixo e folha deslizante.
// O CSS decide a aparência; aqui só abrimos e fechamos.

const consultaGaveta = window.matchMedia('(max-width: 1099px)');

export function modoGaveta() {
  return consultaGaveta.matches;
}

export function iniciarPaineis() {
  const fundo = document.getElementById('fundo-gaveta');
  const paineis = [...document.querySelectorAll('.painel')];

  const fechar = () => {
    for (const p of paineis) p.classList.remove('aberto');
    fundo.classList.remove('visivel');
    document.querySelectorAll('[data-abre]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  };

  const abrir = (id) => {
    const p = document.getElementById(id);
    if (!p || !modoGaveta()) return;
    const jaAberto = p.classList.contains('aberto');
    fechar();
    if (jaAberto) return;
    p.classList.add('aberto');
    fundo.classList.add('visivel');
    document.querySelectorAll(`[data-abre="${id}"]`).forEach((b) => b.setAttribute('aria-expanded', 'true'));
  };

  document.querySelectorAll('[data-abre]').forEach((b) => {
    b.addEventListener('click', () => abrir(b.dataset.abre));
  });
  fundo.addEventListener('click', fechar);
  consultaGaveta.addEventListener('change', fechar);

  // Arrastar a alça da folha para baixo fecha (celular).
  for (const p of paineis) {
    const alca = p.querySelector('.alca');
    if (!alca) continue;
    let y0 = null;
    alca.addEventListener('pointerdown', (e) => {
      y0 = e.clientY;
      alca.setPointerCapture(e.pointerId);
      p.style.transition = 'none';
    });
    alca.addEventListener('pointermove', (e) => {
      if (y0 === null) return;
      const dy = Math.max(0, e.clientY - y0);
      p.style.transform = `translateY(${dy}px)`;
    });
    const fim = (e) => {
      if (y0 === null) return;
      const dy = e.clientY - y0;
      y0 = null;
      p.style.transition = '';
      p.style.transform = '';
      if (dy > 70 || (e.type === 'pointerup' && Math.abs(dy) < 6)) fechar();
    };
    alca.addEventListener('pointerup', fim);
    alca.addEventListener('pointercancel', fim);
  }

  return { abrir, fechar };
}

/** Menu de contexto (segurar o dedo, ou clique longo do mouse). */
export function criarMenuContexto(itens) {
  const menu = document.getElementById('menu-contexto');
  const fechar = () => {
    menu.hidden = true;
  };
  let apertouNoMenu = false;
  menu.addEventListener('pointerdown', () => { apertouNoMenu = true; });
  const abrir = (x, y) => {
    apertouNoMenu = false;
    menu.innerHTML = '';
    for (const item of itens()) {
      if (item === '-') {
        menu.appendChild(Object.assign(document.createElement('hr'), {}));
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.textContent = item.texto;
      b.addEventListener('click', (e) => {
        // O dedo que segurou para abrir o menu, ao sair da tela, gera um "clique" no item
        // que ficou embaixo dele: só vale o clique que começou dentro do menu (ou o teclado).
        if (e.detail !== 0 && !apertouNoMenu) return;
        fechar();
        item.acao();
      });
      menu.appendChild(b);
    }
    menu.hidden = false;
    const r = menu.getBoundingClientRect();
    const margem = 8;
    const px = Math.min(Math.max(margem, x), window.innerWidth - r.width - margem);
    const py = Math.min(Math.max(margem, y), window.innerHeight - r.height - margem);
    menu.style.left = `${px}px`;
    menu.style.top = `${py}px`;
    const primeiro = menu.querySelector('button');
    if (primeiro) primeiro.focus({ preventScroll: true });
  };
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(e.target)) fechar();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fechar();
  });
  return { abrir, fechar, aberto: () => !menu.hidden };
}

/**
 * Mensagem rápida no rodapé. tipo: 'info' | 'aviso' | 'erro' | 'ok'.
 * acao: um botão no aviso ({ rotulo, fazer }), como o Desfazer; tocar nele fecha o aviso.
 */
export function avisar(texto, tipo = 'info', duracao = 4500, acao = null) {
  const caixa = document.getElementById('avisos');
  // No máximo 3 avisos na tela; os mais antigos saem.
  const atuais = caixa.querySelectorAll('.aviso-rapido');
  for (let k = 0; k <= atuais.length - 3; k++) atuais[k].remove();
  const el = document.createElement('div');
  el.className = `aviso-rapido ${tipo}`;
  el.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  el.textContent = texto;
  if (acao) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'acao-aviso';
    b.textContent = acao.rotulo;
    b.addEventListener('click', () => { el.remove(); acao.fazer(); });
    el.appendChild(b);
  }
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'fechar-aviso';
  x.setAttribute('aria-label', 'Fechar aviso');
  x.textContent = '×';
  x.addEventListener('click', () => el.remove());
  el.appendChild(x);
  caixa.appendChild(el);
  if (duracao) setTimeout(() => el.remove(), duracao);
  return el;
}
