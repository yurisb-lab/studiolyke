// O painel da direita (bloco 1.15).
//   Computador (>= 1100 px): aberto ao lado da peça; dá para recolher.
//   Tablet (700 a 1099 px): começa recolhido e abre por cima da peça.
//   Celular (< 700 px): sobe numa folha, acima das ferramentas.
// O CSS decide a aparência (a classe "fechado" no #app); aqui só abrimos e fechamos.

const consultaGaveta = window.matchMedia('(max-width: 1099px)');

export function modoGaveta() {
  return consultaGaveta.matches;
}

/** @param {{ aoMudar?: (aberto: boolean) => void }} opcoes chamada quando abre ou fecha */
export function iniciarPaineis({ aoMudar = () => {} } = {}) {
  const app = document.getElementById('app');
  const gaveta = document.getElementById('gaveta');
  const aberto = () => !app.classList.contains('fechado');
  const por = (sim) => {
    if (aberto() === sim) return;
    app.classList.toggle('fechado', !sim);
    aoMudar(sim);
  };
  const abrir = () => por(true);
  const fechar = () => por(false);
  app.classList.toggle('fechado', modoGaveta());
  // virou tablet (ou voltou a ser computador): o estado normal de cada um
  consultaGaveta.addEventListener('change', () => por(!modoGaveta()));

  // Arrastar a alça da folha para baixo fecha (celular).
  const alca = gaveta.querySelector('.alca');
  let y0 = null;
  alca.addEventListener('pointerdown', (e) => {
    y0 = e.clientY;
    alca.setPointerCapture(e.pointerId);
  });
  alca.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    gaveta.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`;
  });
  const fim = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    gaveta.style.transform = '';
    if (dy > 70 || (e.type === 'pointerup' && Math.abs(dy) < 6)) fechar();
  };
  alca.addEventListener('pointerup', fim);
  alca.addEventListener('pointercancel', fim);

  return { abrir, fechar, aberto };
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
