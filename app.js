console.log('app.js v4 cargado');

const MESES = [
  'enero','febrero','marzo','abril','mayo','junio',
  'julio','agosto','septiembre','octubre','noviembre','diciembre'
];

const state = {
  months: [],
  poems: [],
  tab: 'fotos',
  fotoView: 'timeline', // 'timeline' | 'month'
  monthIndex: 0,
  lbPhotos: [],
  lbIndex: 0,
  activePoem: null
};

const app = document.getElementById('app');
const lightbox = document.getElementById('lightbox');
const lbImg = document.getElementById('lb-img');
const lbCounter = document.getElementById('lb-counter');

const poemViewer = document.getElementById('poem-viewer');
const poemBack = document.getElementById('poem-back');
const poemTitle = document.getElementById('poem-title');
const poemDate = document.getElementById('poem-date');
const poemNote = document.getElementById('poem-note');
const poemText = document.getElementById('poem-text');

function etiquetaMes(id) {
  const m = /^(\d{4})-(\d{2})$/.exec(id);
  if (!m) return id;
  const idx = parseInt(m[2], 10) - 1;
  return `${MESES[idx] || m[2]} de ${m[1]}`;
}

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

/* ===================== INICIO Y CACHÉ ===================== */

async function init() {
  let fotos = [];
  let poemas = [];
  let errorFotos = false;
  let errorPoemas = false;

  try {
    const r = await fetch('content/fotos.json?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) fotos = await r.json();
    else errorFotos = true;
  } catch (e) {
    errorFotos = true;
    console.error('Error cargando fotos.json:', e);
  }

  try {
    const r = await fetch('content/poemas.json?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) poemas = await r.json();
    else errorPoemas = true;
  } catch (e) {
    errorPoemas = true;
    console.error('Error cargando poemas.json:', e);
  }

  state.months = (Array.isArray(fotos) ? fotos : [])
    .map(m => ({ ...m, label: etiquetaMes(m.id) }))
    .sort((a, b) => a.id.localeCompare(b.id));

  state.poems = Array.isArray(poemas) ? poemas : [];
  state.monthIndex = 0;

  if (location.protocol === 'file:' && (errorFotos || errorPoemas)) {
    app.innerHTML = `
      <p class="empty">
        Has abierto el archivo haciendo doble clic (<code>file://</code>).<br><br>
        Para que el navegador pueda leer las fotos y los poemas, abre la página con el servidor local:<br>
        <b>node servidor.js</b> y entra en <b>http://localhost:3000</b>.
      </p>`;
    return;
  }

  bindMainNav();
  bindLightbox();
  bindPoemViewer();
  handleInitialHash();
  render();
  setupServiceWorker();
}

function handleInitialHash() {
  const hash = location.hash || '';

  const mHash = /^#mes-(\d{4}-\d{2})$/.exec(hash);
  if (mHash) {
    const idx = state.months.findIndex(m => m.id === mHash[1]);
    if (idx >= 0) {
      state.tab = 'fotos';
      state.fotoView = 'month';
      state.monthIndex = idx;
      updateMainNavActive();
      return;
    }
  }

  const pHash = /^#poema-(\d+)$/.exec(hash);
  if (pHash) {
    const idx = Number(pHash[1]) - 1;
    if (state.poems[idx]) {
      state.tab = 'poemas';
      updateMainNavActive();
      setTimeout(() => openPoem(idx, false), 50);
    }
  }
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.update().catch(() => {});
    if (reg.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      if (!sw) return;
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          sw.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });
  }).catch(() => {});
}

/* ===================== NAVEGACIÓN PRINCIPAL ===================== */

function bindMainNav() {
  document.querySelectorAll('.main-nav .nav-card').forEach(btn => {
    btn.addEventListener('click', () => {
      if (state.activePoem !== null) closePoem(false);

      const nuevoTab = btn.dataset.tab;
      if (nuevoTab === state.tab && nuevoTab === 'fotos') {
        state.fotoView = 'timeline';
      }
      state.tab = nuevoTab;
      updateMainNavActive();

      if (state.tab === 'fotos' && state.fotoView === 'timeline') {
        if (location.hash.startsWith('#mes-')) {
          history.replaceState(null, '', location.pathname);
        }
      }
      render();
    });
  });
}

function updateMainNavActive() {
  document.querySelectorAll('.main-nav .nav-card').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === state.tab);
  });
}

function render() {
  state.tab === 'fotos' ? renderFotos() : renderPoemas();
  app.classList.remove('view-anim');
  void app.offsetWidth;
  app.classList.add('view-anim');
}

/* ===================== FOTOS: COMPONENTES SEPARADOS ===================== */

function renderFotos() {
  state.fotoView === 'timeline' ? renderTimeline() : renderMonthGallery();
}

/* Componente 1: Línea de tiempo */
function renderTimeline() {
  if (!state.months.length) {
    app.innerHTML = `
      <p class="empty">
        Aún no hay fotos cargadas.<br><br>
        1. Mete fotos en <code>content/fotos/2025-01/</code> (formato AAAA-MM).<br>
        2. Ejecuta <code>node generar.js</code> en la terminal.<br>
        3. Recarga esta página.
      </p>`;
    return;
  }

  const items = state.months.map((m, i) => {
    const n = m.photos.length;
    return `
      <button class="timeline-item" data-i="${i}" type="button">
        <span class="timeline-month">
          <strong>${esc(m.label)}</strong>
          <span class="timeline-count">${n} foto${n === 1 ? '' : 's'}</span>
        </span>
        <span class="timeline-arrow" aria-hidden="true">›</span>
      </button>
    `;
  }).join('');

  app.innerHTML = `<div class="timeline">${items}</div>`;

  app.querySelectorAll('.timeline-item').forEach(btn => {
    btn.addEventListener('click', () => {
      openMonth(Number(btn.dataset.i));
    });
  });
}

/* Componente 2: Galería mensual */
function renderMonthGallery() {
  const mes = state.months[state.monthIndex];
  if (!mes) {
    state.fotoView = 'timeline';
    renderTimeline();
    return;
  }

  const grid = mes.photos.length
    ? mes.photos.map((src, i) =>
        `<img src="${esc(src)}" data-i="${i}" loading="lazy" alt="${esc(mes.label)} foto ${i + 1}" />`
      ).join('')
    : '<p class="empty">Este mes no tiene fotos todavía.</p>';

  app.innerHTML = `
    <div class="gallery-header">
      <button class="back-btn" id="back-to-timeline" type="button">
        <span aria-hidden="true">←</span> Línea de tiempo
      </button>
      <h2 class="gallery-title">${esc(mes.label)}</h2>
    </div>
    <div class="grid">${grid}</div>
  `;

  document.getElementById('back-to-timeline').addEventListener('click', () => {
    backToTimeline(false);
  });

  app.querySelectorAll('.grid img').forEach(img => {
    img.addEventListener('click', () => {
      state.lbPhotos = mes.photos;
      state.lbIndex = Number(img.dataset.i);
      openLightbox();
    });
  });
}

function openMonth(index) {
  state.monthIndex = index;
  state.fotoView = 'month';
  const id = state.months[index].id;
  history.pushState({ month: id }, '', '#mes-' + id);
  renderFotos();
  app.classList.remove('view-anim');
  void app.offsetWidth;
  app.classList.add('view-anim');
}

function backToTimeline(fromHistory = false) {
  state.fotoView = 'timeline';
  if (!fromHistory && location.hash.startsWith('#mes-')) {
    history.back();
  } else {
    if (location.hash.startsWith('#mes-')) {
      history.replaceState(null, '', location.pathname);
    }
    renderFotos();
    app.classList.remove('view-anim');
    void app.offsetWidth;
    app.classList.add('view-anim');
  }
}

/* ===================== POEMAS (SIN CAMBIOS) ===================== */

function renderPoemas() {
  if (!state.poems.length) {
    app.innerHTML = `
      <p class="empty">
        Aún no hay poemas.<br><br>
        Añádelos dentro de <code>content/poemas.json</code>.
      </p>`;
    return;
  }

  app.innerHTML = `
    <div class="poems">
      ${state.poems.map((p, i) => `
        <button class="poem-card" data-i="${i}" type="button">
          <h3>
            ${p.emoji ? `<span class="poem-emoji">${esc(p.emoji)}</span>` : ''}${esc(p.titulo || 'Sin título')}
          </h3>
          ${p.fecha ? `<div class="date">${esc(p.fecha)}</div>` : ''}
          ${p.nota ? `<div class="poem-note">${esc(p.nota)}</div>` : ''}
          <span class="poem-open-hint">Leer poema <span aria-hidden="true">→</span></span>
        </button>
      `).join('')}
    </div>
  `;

  app.querySelectorAll('.poem-card').forEach(card => {
    card.addEventListener('click', () => {
      openPoem(Number(card.dataset.i), true);
    });
  });
}

function openPoem(index, pushHistory = true) {
  const p = state.poems[index];
  if (!p) return;

  state.activePoem = index;

  poemTitle.textContent = `${p.emoji ? p.emoji + ' ' : ''}${p.titulo || 'Sin título'}`;
  poemDate.textContent = p.fecha || '';
  poemDate.style.display = p.fecha ? '' : 'none';

  if (p.nota) {
    poemNote.textContent = p.nota;
    poemNote.classList.remove('hidden');
  } else {
    poemNote.classList.add('hidden');
  }

  poemText.textContent = p.texto || '';

  poemViewer.classList.add('open');
  poemViewer.setAttribute('aria-hidden', 'false');
  poemViewer.scrollTop = 0;

  if (pushHistory) {
    history.pushState({ poem: index }, '', '#poema-' + (index + 1));
  }
}

function closePoem(fromHistory = false) {
  if (state.activePoem === null) return;

  poemViewer.classList.remove('open');
  poemViewer.setAttribute('aria-hidden', 'true');
  state.activePoem = null;

  if (!fromHistory && location.hash.startsWith('#poema-')) {
    history.back();
  }
}

function bindPoemViewer() {
  poemBack.addEventListener('click', () => closePoem(false));

  window.addEventListener('popstate', () => {
    if (state.activePoem !== null) {
      closePoem(true);
      if (location.hash.startsWith('#poema-')) {
        const idx = Number(location.hash.split('-')[1]) - 1;
        if (state.poems[idx]) openPoem(idx, false);
      }
      return;
    }

    const mHash = /^#mes-(\d{4}-\d{2})$/.exec(location.hash || '');
    if (mHash) {
      const idx = state.months.findIndex(m => m.id === mHash[1]);
      if (idx >= 0) {
        state.tab = 'fotos';
        state.fotoView = 'month';
        state.monthIndex = idx;
        updateMainNavActive();
        render();
      }
    } else if (state.tab === 'fotos' && state.fotoView === 'month') {
      state.fotoView = 'timeline';
      renderFotos();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.activePoem !== null) {
      closePoem(false);
    }
  });
}

/* ===================== LIGHTBOX NORMALIZADO ===================== */

function openLightbox() {
  lightbox.classList.remove('hidden');
  lightbox.setAttribute('aria-hidden', 'false');
  updateLightbox();
}

function updateLightbox() {
  lbImg.src = state.lbPhotos[state.lbIndex];
  lbCounter.textContent = `${state.lbIndex + 1} / ${state.lbPhotos.length}`;
}

function closeLightbox() {
  lightbox.classList.add('hidden');
  lightbox.setAttribute('aria-hidden', 'true');
  lbImg.src = '';
}

function move(delta) {
  const n = state.lbPhotos.length;
  if (!n) return;
  state.lbIndex = (state.lbIndex + delta + n) % n;
  updateLightbox();
}

function bindLightbox() {
  lightbox.querySelector('.lb-close').addEventListener('click', closeLightbox);
  lightbox.querySelector('.lb-prev').addEventListener('click', () => move(-1));
  lightbox.querySelector('.lb-next').addEventListener('click', () => move(1));

  lightbox.addEventListener('click', e => {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener('keydown', e => {
    if (lightbox.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });

  let startX = 0;
  let startY = 0;

  lightbox.addEventListener('touchstart', e => {
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  lightbox.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;

    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      move(dx < 0 ? 1 : -1);
    } else if (dy > 80 && Math.abs(dx) < 60) {
      closeLightbox();
    }
  });
}

init();