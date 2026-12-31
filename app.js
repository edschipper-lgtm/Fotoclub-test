const APP_VERSION = 'v2.11';

// Apps Script Web-app URL voor het ledenportaal (doGet -> Login.html met google.script.run)
const PORTAL_EXEC_URL = 'https://script.google.com/macros/s/AKfycbxW2TQ_RJUn7h739IQ8Ms64iR20tB5i8FNawD3d4Qyy5yBExP4gk5oq-1t_jm9_RKnX/exec';

// Aparte upload-URL voor het maandfoto-uploadformulier (zoals in Login.html)
const UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbwygxRsnKb2V8m6NGVhtmMvxTqtv9fyq2ZiqG3amauzPlWknhVuz_hH13EPYHNKdXSO/exec';

document.title = `Fotoclub De Sprengen ${APP_VERSION}`;
const badgeEl = document.getElementById('app-version-badge');
if (badgeEl) {
  badgeEl.textContent = APP_VERSION;
}

const logoImg = document.getElementById('header-logo-img');
const logoFallback = document.getElementById('header-logo-fallback');
if (logoImg) {
  logoImg.addEventListener('error', () => {
    logoImg.style.display = 'none';
    if (logoFallback) logoFallback.style.display = 'block';
  });
}

let cachedRosterEvenings = [];
let rosterPageOpen = false;
let portalFrameCache = null;

function getOrCreatePortalFrame() {
  if (portalFrameCache) return portalFrameCache;
  const wrap = document.createElement('div');
  wrap.className = 'portal-frame-wrap';
  wrap.id = 'portal-frame-cache';

  const iframe = document.createElement('iframe');
  iframe.src = PORTAL_EXEC_URL;
  iframe.className = 'portal-frame';
  iframe.title = 'Fotoclub De Sprengen Ledenportaal';
  iframe.allow = 'fullscreen';
  iframe.addEventListener('load', () => {
    try {
      iframe.contentWindow.postMessage({ type: 'host-request-role-sync' }, '*');
    } catch (_) {}
  });

  wrap.appendChild(iframe);
  portalFrameCache = wrap;
  return wrap;
}

function setHeaderPresence(activeCount, totalVisitors) {
  const wrap = document.getElementById('headerPresence');
  const dotEl = document.getElementById('headerOnlineDot');
  const labelEl = document.getElementById('headerOnlineLabel');
  const visitorsEl = document.getElementById('headerVisitorsCount');
  if (!labelEl || !visitorsEl) return;

  const active = Math.max(0, Number(activeCount || 0));
  const visitors = Math.max(0, Number(totalVisitors || 0));

  labelEl.textContent = active > 0 ? `${active} nu online` : 'niemand online';
  visitorsEl.textContent = String(visitors);
  if (dotEl) {
    dotEl.classList.toggle('offline', active === 0);
  }
  if (wrap) wrap.classList.add('open');
}
window.setHeaderPresence = setHeaderPresence;

function refreshHeaderPresence() {
  if (!PORTAL_EXEC_URL || PORTAL_EXEC_URL.startsWith('HIER_')) return;
  const cbName = '__fotoclubPresenceCb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const script = document.createElement('script');
  const cleanup = () => {
    try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
    script.remove();
  };

  window[cbName] = (data) => {
    cleanup();
    if (!data || !data.ok) return;
    setHeaderPresence(data.activeCount, data.totalVisitors);
  };

  script.onerror = cleanup;
  const sep = PORTAL_EXEC_URL.includes('?') ? '&' : '?';
  script.src = `${PORTAL_EXEC_URL}${sep}action=presence&callback=${encodeURIComponent(cbName)}&_=${Date.now()}`;
  document.body.appendChild(script);
}
window.refreshHeaderPresence = refreshHeaderPresence;

function getFormattedSyncLabel(updated) {
  const pad = (n) => String(n).padStart(2, '0');
  const formatUtc = (d) =>
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;

  if (updated) {
    const parsed = new Date(updated);
    if (!Number.isNaN(parsed.getTime())) {
      return formatUtc(parsed);
    }
    return String(updated);
  }
  const mod = document.lastModified ? new Date(document.lastModified) : new Date();
  return Number.isNaN(mod.getTime()) ? formatUtc(new Date()) : formatUtc(mod);
}

// --- Rode badge op knop Leden ---
let portalBadgeCounts = {
  activePolls: 0,
  recentDocs: 0,
  attendancePending: 0,
  resolvedPolls: 0,
  resolvedDocs: 0,
  resolvedAttendance: 0,
};
const resolvedBadgeKeys = new Set();
let memberBadgeSynced = false;

function getEffectivePortalBadgeCount() {
  const polls = Math.max(0, portalBadgeCounts.activePolls - portalBadgeCounts.resolvedPolls);
  const docs = Math.max(0, portalBadgeCounts.recentDocs - portalBadgeCounts.resolvedDocs);
  const att = Math.max(0, portalBadgeCounts.attendancePending - portalBadgeCounts.resolvedAttendance);
  return polls + docs + att;
}

function renderLedenNavBadge() {
  const btn = document.querySelector('#main-nav .nav-btn[data-page="leden"]');
  if (!btn) return;
  const count = getEffectivePortalBadgeCount();
  let badge = btn.querySelector('.nav-badge');
  if (count <= 0) {
    if (badge) badge.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'nav-badge';
    btn.appendChild(badge);
  }
  badge.textContent = String(count);
}

function refreshPortalBadge() {
  if (!PORTAL_EXEC_URL || PORTAL_EXEC_URL.startsWith('HIER_')) return;
  const cbName = '__fotoclubBadgeCb_' + Date.now();
  const script = document.createElement('script');
  const cleanup = () => {
    try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
    script.remove();
  };

  window[cbName] = (data) => {
    cleanup();
    if (!data || !data.ok || memberBadgeSynced) return;
    portalBadgeCounts.activePolls = Number(data.activePolls || 0);
    portalBadgeCounts.recentDocs = Number(data.recentDocs || 0);
    portalBadgeCounts.attendancePending = Number(data.attendancePending || 0);
    portalBadgeCounts.resolvedPolls = 0;
    portalBadgeCounts.resolvedDocs = 0;
    portalBadgeCounts.resolvedAttendance = 0;
    resolvedBadgeKeys.clear();
    renderLedenNavBadge();
  };

  script.onerror = cleanup;
  const sep = PORTAL_EXEC_URL.includes('?') ? '&' : '?';
  script.src = `${PORTAL_EXEC_URL}${sep}action=badge&callback=${encodeURIComponent(cbName)}&_=${Date.now()}`;
  document.body.appendChild(script);
}

function getStatusLabel(status) {
  if (status === 'kom') return 'Aanwezig';
  if (status === 'niet') return 'Afwezig';
  return 'Niet gestemd';
}

function pickCurrentOrNextEvening(evenings) {
  const list = Array.isArray(evenings) ? evenings.filter(Boolean) : [];
  if (!list.length) return [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming = list.filter((ev) => !ev.datum || String(ev.datum) >= todayIso);
  const chosen = (upcoming.length ? upcoming : list)[0];
  return chosen ? [chosen] : [];
}

function renderHostRosterPage(evenings) {
  const root = document.getElementById('app-root');
  if (!root) return;
  const list = pickCurrentOrNextEvening(evenings);

  const cardsHtml = list.length
    ? list.map((ev) => {
        const members = Array.isArray(ev.members) ? ev.members : [];
        const komCount = members.filter((m) => m.status === 'kom').length;
        const nietCount = members.filter((m) => m.status === 'niet').length;
        const openCount = members.length - komCount - nietCount;

        const buttonsHtml = members.map((m) => {
          const cls = m.status === 'kom' ? 'kom' : (m.status === 'niet' ? 'niet' : 'open');
          const statusText = getStatusLabel(m.status);
          return `
            <button type="button" class="roster-member-btn ${cls}" disabled aria-label="${escapeHtml(m.naam || m.user_id || '')} - ${statusText}">
              <span class="roster-member-name">${escapeHtml(m.naam || m.user_id || '')}</span>
              <span class="roster-member-status">${statusText}</span>
            </button>
          `;
        }).join('');

        return `
          <section class="host-roster-evening">
            <div class="host-roster-evening-head">
              <h3>${escapeHtml(`${ev.date_label || ''} · ${ev.title || ''}`)}</h3>
              <div class="host-roster-counts">
                <span class="count-pill kom">${komCount} aanwezig</span>
                <span class="count-pill niet">${nietCount} afwezig</span>
                <span class="count-pill open">${openCount} open</span>
              </div>
            </div>
            <div class="roster-members-grid">${buttonsHtml || '<p class="text-block">Geen leden gevonden.</p>'}</div>
          </section>
        `;
      }).join('')
    : '<p class="text-block">Nog geen ledenlijst ontvangen. Open eerst het Ledenportaal en klik daarna op Aan- en afwezig.</p>';

  root.innerHTML = `
    <div class="card">
      <div class="page-header">
        <h2 style="margin:0;">📋 Aan- en afwezigheidsbord (eerstvolgende bijeenkomst)</h2>
        <button type="button" class="btn" id="btn-back-leden">← Terug naar Ledenportaal</button>
      </div>
      <div class="host-roster-legend">
        <span class="legend-item kom">Groen = aanwezig</span>
        <span class="legend-item niet">Rood = afwezig</span>
        <span class="legend-item open">Grijs = nog niet gestemd</span>
      </div>
      <div class="host-roster-wrap">${cardsHtml}</div>
    </div>
  `;

  document.getElementById('btn-back-leden')?.addEventListener('click', () => {
    rosterPageOpen = false;
    const nav = document.getElementById('main-nav');
    if (nav) {
      nav.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      nav.querySelector('.nav-btn[data-page="leden"]')?.classList.add('active');
    }
    renderPage('leden');
  });
}

function syncRosterNavButton(canView) {
  const nav = document.getElementById('main-nav');
  if (!nav) return;
  let btn = nav.querySelector('.nav-btn[data-page="aan-afwezig"]');
  if (canView) {
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'nav-btn';
      btn.dataset.page = 'aan-afwezig';
      btn.textContent = '📋 Aan- en afwezig';
      btn.addEventListener('click', () => {
        rosterPageOpen = true;
        nav.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderHostRosterPage(cachedRosterEvenings);
        const frame = portalFrameCache ? portalFrameCache.querySelector('iframe') : document.querySelector('.portal-frame');
        if (frame && frame.contentWindow) {
          try { frame.contentWindow.postMessage({ type: 'host-request-roster' }, '*'); } catch (_) {}
          try {
            const subFrames = frame.contentWindow.frames;
            for (let i = 0; i < subFrames.length; i++) {
              subFrames[i].postMessage({ type: 'host-request-roster' }, '*');
            }
          } catch (_) {}
        }
      });
      const ledenBtn = nav.querySelector('.nav-btn[data-page="leden"]');
      if (ledenBtn && ledenBtn.nextSibling) nav.insertBefore(btn, ledenBtn.nextSibling);
      else nav.appendChild(btn);
    }
  } else if (btn) {
    rosterPageOpen = false;
    btn.remove();
  }
}

window.addEventListener('message', (event) => {
  const d = event && event.data;
  if (!d) return;

  if (d.type === 'portal-roster-data') {
    cachedRosterEvenings = Array.isArray(d.evenings) ? d.evenings : [];
    if (d.openNow || rosterPageOpen) {
      rosterPageOpen = true;
      renderHostRosterPage(cachedRosterEvenings);
    }
    return;
  }

  if (d.type === 'portal-role-sync') {
    syncRosterNavButton(!!d.canViewAttendanceBoard);
    return;
  }

  if (d.type === 'portal-roster-closed') {
    rosterPageOpen = false;
    const nav = document.getElementById('main-nav');
    const rosterBtn = nav && nav.querySelector('.nav-btn[data-page="aan-afwezig"]');
    if (rosterBtn) rosterBtn.classList.remove('active');
    const ledenBtn = nav && nav.querySelector('.nav-btn[data-page="leden"]');
    if (ledenBtn) {
      nav.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      ledenBtn.classList.add('active');
    }
    renderPage('leden');
    return;
  }

  if (d.type === 'portal-presence-sync') {
    setHeaderPresence(d.activeCount, d.totalVisitors);
    return;
  }

  if (d.type === 'portal-presence-reset') {
    refreshHeaderPresence();
    return;
  }

  if (d.type === 'portal-badge-reset') {
    memberBadgeSynced = false;
    cachedRosterEvenings = [];
    syncRosterNavButton(false);
    portalBadgeCounts.resolvedPolls = 0;
    portalBadgeCounts.resolvedDocs = 0;
    portalBadgeCounts.resolvedAttendance = 0;
    resolvedBadgeKeys.clear();
    refreshPortalBadge();
    return;
  }

  if (d.type === 'portal-badge-sync') {
    memberBadgeSynced = true;
    portalBadgeCounts.activePolls = Number(d.activePolls || 0);
    portalBadgeCounts.recentDocs = Number(d.recentDocs || 0);
    portalBadgeCounts.attendancePending = Number(d.attendancePending || 0);
    portalBadgeCounts.resolvedPolls = 0;
    portalBadgeCounts.resolvedDocs = 0;
    portalBadgeCounts.resolvedAttendance = 0;
    resolvedBadgeKeys.clear();
    renderLedenNavBadge();
    return;
  }

  if (d.type !== 'portal-action-done') return;
  const uniqueKey = `${d.category || ''}:${d.key || ''}`;
  if (d.key && resolvedBadgeKeys.has(uniqueKey)) return;
  if (d.key) resolvedBadgeKeys.add(uniqueKey);

  if (d.category === 'poll') portalBadgeCounts.resolvedPolls += 1;
  if (d.category === 'doc') portalBadgeCounts.resolvedDocs += 1;
  if (d.category === 'attendance') portalBadgeCounts.resolvedAttendance += 1;
  renderLedenNavBadge();
});

const PAGE_LABELS = {
  home: '🏠 Home',
  nieuws: '📰 Nieuws',
  activiteiten: '📅 Activiteiten',
  jaarprogramma: '🗓 Jaarprogramma',
  fotos: '📷 Foto’s',
  workshopfoto: '🎓 Workshops',
  expo: '🖼 EXPO',
  contact: '✉ Contact',
  leden: '🔒 Leden',
  month: '📷 Maandfoto’s',
  relay: '🔁 Estafettefoto’s',
  photomembers: '👥 Fotopagina’s van leden',
};

const DUTCH_MONTHS = {
  januari: 0, februari: 1, maart: 2, april: 3, mei: 4, juni: 5,
  juli: 6, augustus: 7, september: 8, oktober: 9, november: 10, december: 11,
};

const DEFAULT_MEETINGS = [
  { date: '2026-09-15', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2026-09-29', type: 'mentoravond', title: 'Mentoravond (Theo Bijker)', note: '19:30–22:00 uur in de Lounge bij De Heerd.', location: 'Lounge bij De Heerd, Heerde' },
  { date: '2026-10-20', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2026-11-03', type: 'mentoravond', title: 'Mentoravond (Theo Bijker)', note: '19:30–22:00 uur in de Lounge bij De Heerd.', location: 'Lounge bij De Heerd, Heerde' },
  { date: '2026-11-17', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2026-12-15', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2027-01-12', type: 'mentoravond', title: 'Mentoravond (Theo Bijker)', note: '19:30–22:00 uur in de Lounge bij De Heerd.', location: 'Lounge bij De Heerd, Heerde' },
  { date: '2027-01-19', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2027-02-16', type: 'clubavond', title: 'Clubavond (Jaarvergadering)', note: 'Jaarverslag, jaarrekening en bestuursverkiezing.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2027-03-02', type: 'mentoravond', title: 'Mentoravond (Theo Bijker)', note: '19:30–22:00 uur in de Lounge bij De Heerd.', location: 'Lounge bij De Heerd, Heerde' },
  { date: '2027-03-16', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2027-04-20', type: 'clubavond', title: 'Clubavond', note: 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.', location: 'De Heerd, Griftstraat 8, Heerde' },
  { date: '2027-05-11', type: 'mentoravond', title: 'Mentoravond (Theo Bijker)', note: '19:30–22:00 uur in de Lounge bij De Heerd.', location: 'Lounge bij De Heerd, Heerde' },
  { date: '2027-05-18', type: 'clubavond', title: 'Laatste clubavond', note: 'Presentatie estafettefoto’s en afsluitend een drankje en hapje.', location: 'De Heerd, Griftstraat 8, Heerde' },
];

let siteData = null;

// --- Lightbox ---
let lightboxImages = [];
let lightboxIndex = 0;
const lightboxEl = document.getElementById('lightbox');
const lightboxImgEl = document.getElementById('lightbox-img');
const lightboxCounterEl = document.getElementById('lightbox-counter');

function openLightbox(images, index) {
  if (!images.length) return;
  lightboxImages = images;
  lightboxIndex = (index + images.length) % lightboxImages.length;
  updateLightboxView();
  lightboxEl.classList.add('open');
}

function updateLightboxView() {
  const item = lightboxImages[lightboxIndex];
  lightboxImgEl.src = item.src;
  lightboxImgEl.alt = item.alt || '';
  lightboxCounterEl.textContent = `${lightboxIndex + 1} / ${lightboxImages.length}`;
}

function closeLightbox() {
  lightboxEl.classList.remove('open');
}

function stepLightbox(delta) {
  if (!lightboxImages.length) return;
  lightboxIndex = (lightboxIndex + delta + lightboxImages.length) % lightboxImages.length;
  updateLightboxView();
}

document.getElementById('lightbox-prev')?.addEventListener('click', () => stepLightbox(-1));
document.getElementById('lightbox-next')?.addEventListener('click', () => stepLightbox(1));
document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
lightboxEl?.addEventListener('click', (e) => {
  if (e.target === lightboxEl) closeLightbox();
});
document.addEventListener('keydown', (e) => {
  if (!lightboxEl.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') stepLightbox(-1);
  if (e.key === 'ArrowRight') stepLightbox(1);
});

function bindLightboxToPageImages() {
  const imgs = Array.from(document.querySelectorAll('#app-root img'));
  const items = imgs.map((img) => ({ src: img.src, alt: img.alt || '' }));
  imgs.forEach((img, idx) => {
    img.style.cursor = 'zoom-in';
    img.addEventListener('click', () => openLightbox(items, idx));
  });
}

async function loadSiteContent() {
  if (siteData) return siteData;
  const res = await fetch('site-content.json', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`site-content.json kon niet worden geladen (${res.status})`);
  }
  siteData = await res.json();
  return siteData;
}

function getPageEntry(pages, key) {
  if (!pages) return null;
  const aliases = {
    home: ['home'],
    nieuws: ['nieuws', 'news'],
    activiteiten: ['activiteiten', 'events', 'activiteiten-1', 'activities'],
    jaarprogramma: ['jaarprogramma', 'program', 'programma'],
    fotos: ['fotos', 'gallery', 'foto-s'],
    workshopfoto: ['workshopfoto', 'workshops'],
    expo: ['expo'],
    contact: ['contact'],
    month: ['month', 'maandfoto'],
    relay: ['relay', 'estafette'],
    photomembers: ['photomembers', 'ledenfotos'],
  };
  const candidates = aliases[key] || [key];
  for (const c of candidates) {
    if (pages[c]) return pages[c];
  }
  return null;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseProgramMeetings(programEntry) {
  const blocks = programEntry && Array.isArray(programEntry.blocks) ? programEntry.blocks : [];
  if (!blocks.length) return DEFAULT_MEETINGS;

  const parsed = [];
  let mode = 'clubavond';
  const dateRe = /^(\d{1,2})\s+(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+(20\d{2})$/i;

  for (const raw of blocks) {
    const line = String(raw).trim();
    const low = line.toLowerCase();
    if (low.includes('mentoravond')) {
      mode = 'mentoravond';
    } else if (low.includes('clubavonden')) {
      mode = 'clubavond';
    }
    const m = line.match(dateRe);
    if (m) {
      const day = String(parseInt(m[1], 10)).padStart(2, '0');
      const monthIdx = DUTCH_MONTHS[m[2].toLowerCase()];
      const month = String(monthIdx + 1).padStart(2, '0');
      const year = m[3];
      const iso = `${year}-${month}-${day}`;
      let title = mode === 'mentoravond' ? 'Mentoravond (Theo Bijker)' : 'Clubavond';
      let note = mode === 'mentoravond'
        ? '19:30–22:00 uur in de Lounge bij De Heerd.'
        : 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.';
      let location = mode === 'mentoravond'
        ? 'Lounge bij De Heerd, Heerde'
        : 'De Heerd, Griftstraat 8, Heerde';

      if (iso === '2027-02-16') {
        title = 'Clubavond (Jaarvergadering)';
        note = 'Jaarverslag, jaarrekening en bestuursverkiezing.';
      } else if (iso === '2027-05-18') {
        title = 'Laatste clubavond';
        note = 'Presentatie estafettefoto’s en afsluitend een drankje en hapje.';
      }

      if (!parsed.some((p) => p.date === iso && p.type === mode)) {
        parsed.push({ date: iso, type: mode, title, note, location });
      }
    }
  }

  return parsed.length ? parsed.sort((a, b) => a.date.localeCompare(b.date)) : DEFAULT_MEETINGS;
}

function formatDutchDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('nl-NL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function isTuesdayClubavond(meeting) {
  const [y, m, d] = meeting.date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return meeting.type === 'clubavond' && dt.getDay() === 2;
}

function getSaturdayDeadline(meeting) {
  const [y, m, d] = meeting.date.split('-').map(Number);
  return new Date(y, m - 1, d - 3, 23, 59, 59);
}

function buildCountdownHtml(meeting) {
  if (!isTuesdayClubavond(meeting)) return '';
  const dl = getSaturdayDeadline(meeting);
  const now = new Date();
  const diffMs = dl.getTime() - now.getTime();
  const dlLabel = dl.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  if (diffMs <= 0) {
    return `<div class="countdown-pill">⏱ De maandfoto moest uiterlijk de zaterdag ervoor (${escapeHtml(dlLabel)} om 23:59 uur) ingeleverd zijn.</div>`;
  }
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return `<div class="countdown-pill" data-deadline="${dl.toISOString()}">⏱ Aftellen: nog ${days}d ${hours}u ${minutes}m — Maandfoto uiterlijk de zaterdag ervoor (${escapeHtml(dlLabel)}) om 23:59 uur inleveren.</div>`;
}

function downloadIcs(meeting) {
  const [y, m, d] = meeting.date.split('-');
  const start = `${y}${m}${d}T193000`;
  const end = `${y}${m}${d}T220000`;
  const uid = `${meeting.date}-${meeting.type}@fotoclubdesprengen.nl`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Fotoclub De Sprengen//Jaarprogramma ${APP_VERSION}//NL`,
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART;TZID=Europe/Amsterdam:${start}`,
    `DTEND;TZID=Europe/Amsterdam:${end}`,
    `SUMMARY:Fotoclub De Sprengen - ${meeting.title}`,
    `DESCRIPTION:${meeting.note}`,
    `LOCATION:${meeting.location}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fotoclub-de-sprengen-${meeting.date}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function renderMeetingCard(m, showCountdown = true) {
  const badgeClass = m.type === 'mentoravond' ? 'meeting-type mentor' : 'meeting-type';
  const badgeLabel = m.type === 'mentoravond' ? 'Mentoravond' : 'Clubavond';
  return `
    <div class="meeting-card">
      <div class="meeting-title-row">
        <span class="meeting-date">${escapeHtml(formatDutchDate(m.date))}</span>
        <span class="${badgeClass}">${badgeLabel}</span>
      </div>
      <div class="meeting-detail"><strong>${escapeHtml(m.title)}</strong> · ${escapeHtml(m.note)}</div>
      <div class="meeting-detail">📍 ${escapeHtml(m.location)} · 19:30–22:00 uur</div>
      ${showCountdown ? buildCountdownHtml(m) : ''}
      <div class="meeting-actions">
        <button type="button" class="btn btn-outline" data-ics-date="${m.date}" data-ics-type="${m.type}">📅 Zet in agenda</button>
      </div>
    </div>
  `;
}

function bindIcsButtons(meetings) {
  document.querySelectorAll('[data-ics-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = meetings.find((x) => x.date === btn.dataset.icsDate && x.type === btn.dataset.icsType);
      if (m) downloadIcs(m);
    });
  });
}

function renderRelayEntryContent(entry) {
  const blocks = Array.isArray(entry.blocks) ? entry.blocks : [];
  const groups = Array.isArray(entry.groups) ? entry.groups : [];
  const images = Array.isArray(entry.images) ? entry.images : [];

  const seasonRe = /^(20\d{2}\s*-\s*20\d{2})$/;
  const seriesRe = /^serie\s+[a-z0-9]+$/i;

  const seasons = [];
  let currentSeason = null;
  let currentSeries = null;

  for (const raw of blocks) {
    const line = String(raw || '').trim();
    if (!line) continue;
    if (/^estafette-?foto'?s$/i.test(line)) continue;

    if (seasonRe.test(line)) {
      currentSeason = { title: line.replace(/\s*-\s*/, '–'), series: [], images: [] };
      seasons.push(currentSeason);
      currentSeries = null;
    } else if (seriesRe.test(line)) {
      if (!currentSeason) {
        currentSeason = { title: 'Seizoen', series: [], images: [] };
        seasons.push(currentSeason);
      }
      currentSeries = { title: line, images: [] };
      currentSeason.series.push(currentSeries);
    } else if (currentSeries) {
      currentSeries.note = currentSeries.note ? currentSeries.note + ' ' + line : line;
    } else if (currentSeason) {
      currentSeason.note = currentSeason.note ? currentSeason.note + ' ' + line : line;
    }
  }

  for (const g of groups) {
    const gTitle = String(g.title || '').trim();
    const gImgs = Array.isArray(g.images) ? g.images : (Array.isArray(g.items) ? g.items : []);
    if (!gImgs.length && !gTitle) continue;
    const matchedSeason = seasons.find((s) => gTitle && s.title.toLowerCase().includes(gTitle.toLowerCase()));
    if (matchedSeason) matchedSeason.images.push(...gImgs);
    else seasons.push({ title: gTitle || 'Estafette', series: [], images: gImgs });
  }

  const allFlatImages = Array.isArray(images) ? images : [];
  const hasAnyGroupImages = seasons.some((s) => s.images.length > 0 || s.series.some((sr) => sr.images.length > 0));
  if (allFlatImages.length && !hasAnyGroupImages && seasons.length) {
    const buckets = [];
    for (const s of seasons) {
      if (s.series.length) buckets.push(...s.series);
      else buckets.push(s);
    }
    if (buckets.length === 1) {
      buckets[0].images.push(...allFlatImages);
    } else {
      let matchedAny = false;
      for (const img of allFlatImages) {
        const src = extractImgSrc(img).toLowerCase();
        const target = seasons.find((s) => (s.title.match(/20\d{2}/g) || []).some((y) => src.includes(y)));
        if (target) {
          matchedAny = true;
          (target.series[0] || target).images.push(img);
        }
      }
      if (!matchedAny) {
        const perBucket = Math.max(1, Math.ceil(allFlatImages.length / buckets.length));
        allFlatImages.forEach((img, idx) => {
          const bIdx = Math.min(buckets.length - 1, Math.floor(idx / perBucket));
          buckets[bIdx].images.push(img);
        });
      }
    }
  }

  if (!seasons.length) return renderEntryContent(entry, 'relay');

  const renderCards = (list, labelPrefix) => {
    const valid = (list || []).map((item, idx) => {
      const src = extractImgSrc(item);
      if (!src) return '';
      const caption = extractImgCaption(item, `${labelPrefix} ${idx + 1}`);
      return `
        <figure class="relay-img-card">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(caption)}" loading="lazy" />
          <figcaption>${escapeHtml(caption)}</figcaption>
        </figure>
      `;
    }).filter(Boolean).join('');
    return valid ? `<div class="relay-img-grid">${valid}</div>` : '';
  };

  const seasonsHtml = seasons.map((s) => {
    const seriesHtml = s.series.length
      ? `<div class="relay-series-grid">${s.series.map((sr) => `
          <div class="relay-series-card">
            <h4 class="relay-series-title">${escapeHtml(sr.title)}</h4>
            ${sr.note ? `<p class="text-block" style="margin:0 0 8px;">${escapeHtml(sr.note)}</p>` : ''}
            ${renderCards(sr.images, `${s.title} ${sr.title}`) || '<p class="text-block" style="margin:0; color:#52687a; font-size:13px;">Geen foto’s gekoppeld voor deze serie.</p>'}
          </div>
        `).join('')}</div>`
      : '';

    return `
      <section class="relay-season">
        <div class="relay-season-header">
          <h3 class="relay-season-title">Seizoen ${escapeHtml(s.title)}</h3>
        </div>
        ${s.note ? `<p class="text-block" style="margin:0 0 10px;">${escapeHtml(s.note)}</p>` : ''}
        ${seriesHtml}
        ${renderCards(s.images, s.title)}
      </section>
    `;
  }).join('');

  return `<div class="relay-sections">${seasonsHtml}</div>`;
}

const CLUB_MEMBER_URLS = {
  'Babs Boelens': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/babs-boelens/',
  'Ben van Damme': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/ben-van-damme/',
  'Martin Dijkslag': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/martin-dijkslag/',
  'Dick de Groot': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/dick-de-groot/',
  'Herman Hollak': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/herman-hollak/',
  'Maria Jutten': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/maria-jutten/',
  'Henk Leurink': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/henk-leurink/',
  'Martin Mornout': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/martin-mornout/',
  'Gerda Rorije': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/gerda-rorije/',
  'Jannes Rosman': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/jannes-rosman/',
  'Ed Schipper': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/ed-schipper/',
  'Gerhard Tibben': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/gerhard-tibben/',
  'Miranda van Triest': 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/miranda-van-triest/',
};

function extractMemberEntries(entry) {
  const knownNames = Object.keys(CLUB_MEMBER_URLS);
  const blocks = Array.isArray(entry.blocks) ? entry.blocks : [];
  const links = Array.isArray(entry.links) ? entry.links : [];
  const groups = Array.isArray(entry.groups) ? entry.groups : [];
  const found = [];

  const addMember = (name, href, images) => {
    const clean = String(name || '').trim();
    if (!clean || /^fotopagina'?s van leden$/i.test(clean)) return;
    const existing = found.find((m) => m.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (!existing.href && href) existing.href = href;
      if (Array.isArray(images) && images.length) existing.images = Array.from(new Set([...existing.images, ...images]));
      return;
    }
    found.push({ name: clean, href: href && href !== 'undefined' ? href : '', images: Array.isArray(images) ? images.slice() : [], text: '', blocks: [] });
  };

  for (const g of groups) {
    const gName = g && (g.title || g.name);
    const gImgs = Array.isArray(g.images) ? g.images.map(extractImgSrc).filter(Boolean) : [];
    const gHref = g && g.href && g.href !== 'undefined' ? g.href : '';
    if (gName) addMember(gName, gHref, gImgs);
  }

  for (const raw of blocks) {
    const line = String(raw || '').trim();
    if (!line || /^fotopagina'?s van leden$/i.test(line)) continue;
    let remaining = line;
    const matchedInLine = [];
    for (const name of knownNames) {
      const re = new RegExp('\\b' + name.replace(/\s+/g, '\\s+') + '\\b', 'i');
      if (re.test(remaining)) {
        matchedInLine.push(name);
        remaining = remaining.replace(re, ' ').trim();
      }
    }
    if (matchedInLine.length) matchedInLine.forEach((name) => addMember(name, '', []));
    else addMember(line, '', []);
  }

  links.forEach((l, idx) => {
    const href = l && l.href && String(l.href) !== 'undefined' ? String(l.href) : '';
    const text = l && l.text && String(l.text) !== 'undefined' ? String(l.text).trim() : '';
    if (!href) return;
    const byText = text ? found.find((m) => m.name.toLowerCase().includes(text.toLowerCase())) : null;
    if (byText) byText.href = href;
    else if (found[idx] && !found[idx].href) found[idx].href = href;
  });

  const list = found.length ? found : knownNames.map((name) => ({ name, href: '', images: [], text: '', blocks: [] }));
  const extraPages = (siteData && (siteData.memberPages || siteData.members || (siteData.pages && siteData.pages.memberPages))) || null;
  const allPages = (siteData && siteData.pages) || {};
  const pagesByTitle = {};

  for (const [k, v] of Object.entries(allPages)) {
    if (!v || typeof v !== 'object') continue;
    const t = String(v.title || '').trim().toLowerCase();
    if (!t) continue;
    if (k.startsWith('sub_')) pagesByTitle[t] = v;
    else if (!pagesByTitle[t] && (k.startsWith('member_') || k.startsWith('member-')) && Array.isArray(v.images) && v.images.length) pagesByTitle[t] = v;
  }

  const linkIdByName = {};
  for (const l of links) {
    if (!l || typeof l !== 'object') continue;
    const id = String(l.id || '').trim();
    const label = String(l.label || l.text || '').trim().toLowerCase();
    if (id && label && allPages[id]) linkIdByName[label] = id;
  }

  return list.map((m) => {
    const slug = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const lowerName = m.name.toLowerCase();
    const directLinkId = linkIdByName[lowerName] || Object.entries(linkIdByName).find(([lbl]) => lowerName.includes(lbl) || lbl.includes(lowerName))?.[1];
    const extra =
      (directLinkId ? allPages[directLinkId] : null) ||
      pagesByTitle[lowerName] ||
      (extraPages && (extraPages[slug] || extraPages[m.name] || extraPages[lowerName])) ||
      allPages['member_' + slug] ||
      allPages['member-' + slug] ||
      allPages['lid-' + slug] ||
      allPages[slug];

    let extraBlocks = [];
    let extraImages = [];
    let extraHref = '';
    if (extra && typeof extra === 'object') {
      if (Array.isArray(extra.blocks)) extraBlocks = extra.blocks.map((b) => String(b).trim()).filter(Boolean);
      else if (extra.text) extraBlocks = [String(extra.text).trim()];
      if (Array.isArray(extra.images)) extraImages = extra.images.map(extractImgSrc).filter(Boolean);
      if (extra.url || extra.href) extraHref = String(extra.url || extra.href);
    }

    return {
      ...m,
      href: m.href || extraHref || CLUB_MEMBER_URLS[m.name] || '',
      blocks: m.blocks && m.blocks.length ? m.blocks : extraBlocks,
      images: m.images && m.images.length ? m.images : extraImages,
    };
  });
}

function renderPhotoMembersEntryContent(entry) {
  const members = extractMemberEntries(entry);
  const buttonsHtml = members.map((m, idx) => `
    <button type="button" class="member-btn" data-member-idx="${idx}">
      <span>${escapeHtml(m.name)}</span>
      <span class="member-btn-arrow">→</span>
    </button>
  `).join('');

  return `
    <div class="members-panel">
      <p class="members-intro">Kies een clublid om de persoonlijke fotopagina te bekijken.</p>
      <div class="members-grid" id="members-grid">${buttonsHtml}</div>
      <div id="member-detail-slot"></div>
    </div>
  `;
}

function renderMemberDetailPage(root, entry, memberIdx, updatedLabel) {
  const members = extractMemberEntries(entry);
  const m = members[memberIdx] || { name: 'Clublid', text: '', blocks: [], images: [], href: '' };
  const rawParagraphs = m.blocks && m.blocks.length ? m.blocks : (m.text ? [m.text] : []);
  const paragraphs = rawParagraphs.filter((p) => {
    const t = String(p || '').trim();
    return t && !/^klik op de foto voor groter beeld$/i.test(t) && !/^openbare fotopagina van dit clublid/i.test(t) && t.toLowerCase() !== m.name.toLowerCase();
  });

  const textHtml = paragraphs.length
    ? paragraphs.map((p) => `<p class="text-block" style="margin:0 0 8px;">${escapeHtml(p)}</p>`).join('')
    : `<p class="text-block" style="margin:0; color:#52687a;">De persoonlijke tekst van <strong>${escapeHtml(m.name)}</strong> staat op de clubwebsite.</p>`;

  const imgsHtml = m.images && m.images.length
    ? `<div class="member-img-grid">${m.images.map((src, idx) => `<figure class="member-img-card"><img src="${escapeHtml(src)}" alt="${escapeHtml(m.name)} foto ${idx + 1}" loading="lazy" /></figure>`).join('')}</div>`
    : `<p class="text-block" style="margin:0; color:#52687a;">De foto’s van <strong>${escapeHtml(m.name)}</strong> zijn nog niet opgenomen in <code>site-content.json</code>.</p>`;

  const extBtn = m.href ? `<a href="${escapeHtml(m.href)}" target="_blank" rel="noopener" class="btn btn-outline">↗ Open op clubwebsite</a>` : '';

  root.innerHTML = `
    <div class="card">
      <div class="page-header">
        <h2 style="margin:0;">📷 ${escapeHtml(m.name)}</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${extBtn}
          <button type="button" class="btn" id="btn-back-members">← Terug naar leden</button>
        </div>
      </div>
      <div class="member-page-card">
        <div class="member-page-text">${textHtml}</div>
        <h3 class="member-page-photos-title">Foto’s</h3>
        ${imgsHtml}
      </div>
      <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(updatedLabel))}</p>
    </div>
  `;

  document.getElementById('btn-back-members')?.addEventListener('click', () => renderPage('photomembers'));
  bindLightboxToPageImages();
}

function bindPhotoMembersEvents(entry, updatedLabel) {
  const grid = document.getElementById('members-grid');
  const root = document.getElementById('app-root');
  if (!grid || !root) return;
  grid.querySelectorAll('.member-btn').forEach((btn) => {
    btn.addEventListener('click', () => renderMemberDetailPage(root, entry, Number(btn.dataset.memberIdx), updatedLabel));
  });
}

function renderEntryContent(entry, key) {
  const rawBlocks = Array.isArray(entry.blocks) ? entry.blocks : [];
  const memberLineRe = /persoonlijke pagina'?s van een aantal van onze leden/i;
  const blocks = key === 'fotos' ? rawBlocks.filter((b) => !memberLineRe.test(String(b))) : rawBlocks;
  const images = Array.isArray(entry.images) ? entry.images : [];
  const links = Array.isArray(entry.links) ? entry.links : [];
  const groups = Array.isArray(entry.groups) ? entry.groups : [];

  const blocksHtml = blocks.map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('');
  const linksHtml = (key === 'fotos' || !links.length)
    ? ''
    : `<ul class="link-list">${links.map((l) => `<li><a href="${escapeHtml(l.href || '#')}" target="_blank" rel="noopener">${escapeHtml(l.text || l.href)}</a></li>`).join('')}</ul>`;

  let mediaHtml = '';
  if (groups.length) {
    mediaHtml = groups.map((g) => {
      const gBlocks = Array.isArray(g.blocks) ? g.blocks.map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('') : '';
      const gImgs = Array.isArray(g.images) && g.images.length
        ? `<div class="img-grid">${g.images.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(g.title || key)}" loading="lazy" />`).join('')}</div>`
        : '';
      return `<h3 class="group-title">${escapeHtml(g.title || 'Foto’s')}</h3>${gBlocks}${gImgs}`;
    }).join('');
  } else if (images.length) {
    mediaHtml = `<div class="img-grid">${images.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(entry.title || key)}" loading="lazy" />`).join('')}</div>`;
  }

  return `${blocksHtml}${linksHtml}${mediaHtml || (!blocksHtml ? '<p class="text-block">Geen inhoud beschikbaar.</p>' : '')}`;
}

function extractImgSrc(item) {
  if (!item) return '';
  if (typeof item === 'string') return item;
  return item.src || item.url || item.href || item.image || '';
}

function extractImgCaption(item, fallback) {
  if (item && typeof item === 'object') return item.caption || item.title || item.alt || item.name || fallback;
  return fallback;
}

function renderMonthEntryContent(entry) {
  const blocks = Array.isArray(entry.blocks) ? entry.blocks : [];
  const groups = Array.isArray(entry.groups) ? entry.groups : [];
  const sections = [];
  let current = null;

  for (const raw of blocks) {
    const line = String(raw || '').trim();
    if (!line || /^tik op de foto voor een groter beeld$/i.test(line)) continue;
    const monthMatch = line.match(/^maandfoto\s+(.+)$/i);
    const themeMatch = line.match(/^thema\s*:?\s*["“]?(.+?)["”]?$/i);
    if (monthMatch) {
      current = { title: 'Maandfoto ' + monthMatch[1].trim(), theme: '', images: [] };
      sections.push(current);
    } else if (themeMatch) {
      if (!current) {
        current = { title: 'Maandfoto', theme: themeMatch[1].trim(), images: [] };
        sections.push(current);
      } else current.theme = themeMatch[1].trim();
    } else if (current) {
      current.note = current.note ? current.note + ' ' + line : line;
    }
  }

  for (const g of groups) {
    const gTitle = String(g.title || '').trim();
    const gTheme = String(g.theme || '').trim();
    const gImgs = Array.isArray(g.images) ? g.images : (Array.isArray(g.items) ? g.items : []);
    const matched = sections.find((s) => (gTitle && s.title.toLowerCase().includes(gTitle.toLowerCase())) || (gTheme && s.theme.toLowerCase() === gTheme.toLowerCase()));
    if (matched) matched.images.push(...gImgs);
    else if (gImgs.length || gTitle) sections.push({ title: gTitle || 'Maandfoto', theme: gTheme, images: gImgs });
  }

  if (!sections.length) return renderEntryContent(entry, 'month');

  const sectionsHtml = sections.map((sec) => {
    const imgs = (sec.images || []).map((item, idx) => {
      const src = extractImgSrc(item);
      if (!src) return '';
      const caption = extractImgCaption(item, `${sec.title} (${idx + 1})`);
      return `<figure class="month-img-card"><img src="${escapeHtml(src)}" alt="${escapeHtml(caption)}" loading="lazy" /><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
    }).filter(Boolean).join('');

    return `
      <section class="month-section">
        <div class="month-section-header">
          <h3 class="month-section-title">${escapeHtml(sec.title)}</h3>
          ${sec.theme ? `<span class="month-section-theme">Thema: “${escapeHtml(sec.theme)}”</span>` : ''}
          ${sec.images.length ? `<span class="month-section-count">${sec.images.length} foto’s</span>` : ''}
        </div>
        ${sec.note ? `<p class="text-block" style="margin:0 0 10px;">${escapeHtml(sec.note)}</p>` : ''}
        ${imgs ? `<div class="month-img-grid">${imgs}</div>` : '<p class="text-block" style="margin:0; color:#52687a; font-size:13.5px;">Nog geen foto’s gekoppeld voor dit thema.</p>'}
      </section>
    `;
  }).join('');

  return `<div class="month-sections">${sectionsHtml}</div>`;
}

function renderLedenPage(root, updatedLabel) {
  const key = 'leden';
  const needsPortalUrl = !PORTAL_EXEC_URL || PORTAL_EXEC_URL.startsWith('HIER_');

  if (needsPortalUrl) {
    root.innerHTML = `
      <div class="card">
        <div class="page-header">
          <h2 style="margin:0;">🔒 Ledenportaal</h2>
          <button type="button" class="btn" id="btn-back-home">← Terug</button>
        </div>
        <div class="status-box warn">Vul bij <code>PORTAL_EXEC_URL</code> de /exec-URL in.</div>
        <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(updatedLabel))}</p>
      </div>
    `;
    document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
    return;
  }

  const frameWrap = getOrCreatePortalFrame();

  root.innerHTML = `
    <div class="card">
      <div class="page-header">
        <h2 style="margin:0;">🔒 Ledenportaal</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <a href="${escapeHtml(PORTAL_EXEC_URL)}" target="_blank" rel="noopener" class="btn btn-outline">↗ Open in nieuw tabblad</a>
          <button type="button" class="btn" id="btn-back-home">← Terug</button>
        </div>
      </div>
      <div id="portal-frame-host"></div>
      <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(updatedLabel))}</p>
    </div>
  `;

  const host = document.getElementById('portal-frame-host');
  if (host) host.appendChild(frameWrap);
  document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
}

function renderContactPage(root, updatedLabel) {
  const key = 'contact';
  root.innerHTML = `
    <div class="card">
      <div class="page-header">
        <h2 style="margin:0;">✉ Contact</h2>
        <button type="button" class="btn" id="btn-back-home">← Terug</button>
      </div>
      <div class="contact-grid">
        <section class="contact-section"><h3>Bestuur Fotoclub De Sprengen</h3><ul class="contact-list contact-body"><li><strong>Voorzitter:</strong> Wim Holtrop</li><li><strong>Secretaris:</strong> Martin Mornout</li><li><strong>2e Secretaris:</strong> Ed Schipper</li><li><strong>Penningmeester:</strong> Gerhard Tibben</li><li><strong>Bestuurslid:</strong> Miranda van Triest</li><li><strong>Bestuurslid:</strong> Babs Boelens</li><li><strong>Bestuurslid:</strong> Martin Dijkslag</li></ul></section>
        <section class="contact-section"><h3>Correspondentie</h3><p class="text-block contact-body" style="margin:0;"><strong>Secretariaat</strong><br />p/a M. Mornout<br />Prof. Jonkerlaan 2<br />8181 GJ Heerde</p></section>
        <section class="contact-section"><h3>Bezoekadres</h3><div class="contact-body"><p class="text-block" style="margin:0 0 8px;"><strong>Dorpshuis De Heerd</strong><br />Griftstraat 8 in Heerde</p><p class="text-block" style="margin:0; font-size:14px; color:#3c5568;">De ledenavonden zijn de 3e dinsdag van de maand en beginnen om 19.30 uur.</p></div></section>
        <section class="contact-section"><h3>Stuur ons een bericht</h3><p class="text-block contact-body" style="margin:0;">Heeft u een vraag of wilt u ons iets melden?</p><a class="contact-email-btn" href="mailto:fotoclubdesprengen@gmail.com?subject=Bericht%20via%20Fotoclub%20De%20Sprengen%20app">✉ Bericht versturen</a></section>
      </div>
      <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(updatedLabel))}</p>
    </div>
  `;
  document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
}

const PARENT_PAGE = {
  home: 'home', nieuws: 'home', activiteiten: 'home', jaarprogramma: 'home',
  fotos: 'home', workshopfoto: 'fotos', expo: 'home', contact: 'home',
  leden: 'home', month: 'fotos', relay: 'fotos', photomembers: 'fotos',
};

function getBackTarget(currentKey) {
  return PARENT_PAGE[currentKey] || 'home';
}

async function renderPage(key) {
  rosterPageOpen = false;
  const root = document.getElementById('app-root');
  document.querySelectorAll('#main-nav .nav-btn').forEach((btn) => {
    const isPhotosSub = ['month', 'relay', 'photomembers'].includes(key);
    btn.classList.toggle('active', btn.dataset.page === key || (isPhotosSub && btn.dataset.page === 'fotos'));
  });

  if (key === 'leden') {
    renderLedenPage(root, siteData ? siteData.updated : '');
    return;
  }

  root.innerHTML = `<div class="card"><p class="text-block">Gegevens laden…</p></div>`;

  try {
    const data = await loadSiteContent();
    const pages = data.pages || {};
    const programEntry = getPageEntry(pages, 'jaarprogramma');
    const meetings = parseProgramMeetings(programEntry);

    if (key === 'contact') {
      renderContactPage(root, data.updated);
      return;
    }

    if (key === 'home') {
      const todayIso = new Date().toISOString().slice(0, 10);
      const upcoming = meetings.filter((m) => m.date >= todayIso).slice(0, 2);
      const homeEntry = getPageEntry(pages, 'home');
      root.innerHTML = `
        <div class="card">
          <h2 style="margin-top:0;">📅 Eerstkomende 2 bijeenkomsten</h2>
          <div class="upcoming-stack">${upcoming.length ? upcoming.map((m) => renderMeetingCard(m, true)).join('') : '<p class="text-block">Geen komende bijeenkomsten gevonden.</p>'}</div>
        </div>
        <div class="card">
          <h2 style="margin-top:0;">${PAGE_LABELS.home}</h2>
          ${homeEntry ? renderEntryContent(homeEntry, 'home') : '<p class="text-block">Welkom bij Fotoclub De Sprengen.</p>'}
          <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(data.updated))}</p>
        </div>
      `;
      bindIcsButtons(meetings);
      bindLightboxToPageImages();
      return;
    }

    if (key === 'jaarprogramma') {
      const byYear = {};
      for (const m of meetings) {
        const y = m.date.slice(0, 4);
        if (!byYear[y]) byYear[y] = [];
        byYear[y].push(m);
      }
      const columnsHtml = Object.keys(byYear).sort().map((y) => `
        <div class="year-column"><h3>${escapeHtml(y)}</h3>${byYear[y].map((m) => renderMeetingCard(m, false)).join('')}</div>
      `).join('');

      root.innerHTML = `
        <div class="card">
          <div class="page-header"><h2 style="margin:0;">${PAGE_LABELS.jaarprogramma}</h2><button type="button" class="btn" id="btn-back-home">← Terug</button></div>
          <p class="text-block">Overzicht per jaar met agendaknop per bijeenkomst.</p>
          <div class="program-grid">${columnsHtml}</div>
          <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(data.updated))}</p>
        </div>
      `;
      document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
      bindIcsButtons(meetings);
      bindLightboxToPageImages();
      return;
    }

    const entry = getPageEntry(pages, key);
    let subNavHtml = '';
    if (key === 'fotos' || ['month', 'relay', 'photomembers'].includes(key)) {
      subNavHtml = `
        <div class="sub-nav">
          <button class="btn" data-sub="month">Maandfoto’s</button>
          <button class="btn" data-sub="workshopfoto">Foto’s uit workshops</button>
          <button class="btn" data-sub="relay">Estafettefoto’s</button>
          <button class="btn" data-sub="photomembers">Fotopagina’s van leden</button>
        </div>
      `;
    }

    if (!entry) {
      root.innerHTML = `<div class="card"><div class="page-header"><h2 style="margin:0;">${PAGE_LABELS[key] || escapeHtml(key)}</h2><button type="button" class="btn" id="btn-back-home">← Terug</button></div>${subNavHtml}<p class="text-block">Geen inhoud gevonden.</p></div>`;
    } else {
      root.innerHTML = `
        <div class="card">
          <div class="page-header"><h2 style="margin:0;">${PAGE_LABELS[key] || escapeHtml(entry.title || key)}</h2><button type="button" class="btn" id="btn-back-home">← Terug</button></div>
          ${subNavHtml}
          ${key === 'month' ? renderMonthEntryContent(entry) : (key === 'relay' ? renderRelayEntryContent(entry) : (key === 'photomembers' ? renderPhotoMembersEntryContent(entry) : renderEntryContent(entry, key)))}
          <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(data.updated))}</p>
        </div>
      `;
    }

    document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
    document.querySelectorAll('[data-sub]').forEach((btn) => btn.addEventListener('click', () => renderPage(btn.dataset.sub)));
    if (key === 'photomembers' && entry) bindPhotoMembersEvents(entry, data.updated);
    bindLightboxToPageImages();
  } catch (err) {
    root.innerHTML = `<div class="card"><h2 style="margin-top:0;">Fout bij laden</h2><p class="text-block">${escapeHtml(err.message)}</p></div>`;
  }
}

document.querySelectorAll('#main-nav .nav-btn').forEach((btn) => btn.addEventListener('click', () => renderPage(btn.dataset.page)));

renderPage('home');
refreshPortalBadge();
refreshHeaderPresence();
setInterval(refreshHeaderPresence, 60000);

/* HOST_ROSTER_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
.host-roster-legend { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.legend-item { font-size: 12.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; border: 1px solid transparent; }
.legend-item.kom { background: #dcfce7; color: #166534; border-color: #86efac; }
.legend-item.niet { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
.legend-item.open { background: #e5e7eb; color: #4b5563; border-color: #d1d5db; }
.host-roster-wrap { display: flex; flex-direction: column; gap: 16px; }
.host-roster-evening { border: 1px solid #d7e3ec; border-radius: 12px; padding: 14px 16px; background: #f8fbfd; }
.host-roster-evening-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; border-bottom: 1px solid #dce6ee; padding-bottom: 10px; margin-bottom: 12px; }
.host-roster-evening-head h3 { margin: 0; font-size: 16px; color: #123653; }
.host-roster-counts { display: flex; flex-wrap: wrap; gap: 6px; }
.count-pill { font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
.count-pill.kom { background: #dcfce7; color: #166534; }
.count-pill.niet { background: #fee2e2; color: #991b1b; }
.count-pill.open { background: #e5e7eb; color: #4b5563; }
.roster-members-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
@media (max-width: 820px) { .roster-members-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .roster-members-grid { grid-template-columns: 1fr; } }
.roster-member-btn { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 12px 14px; border-radius: 10px; font-weight: 600; font-size: 14px; text-align: left; box-sizing: border-box; cursor: default; border: 1px solid transparent; }
.roster-member-btn.kom { background: #15803d; border-color: #166534; color: #fff; }
.roster-member-btn.niet { background: #dc2626; border-color: #991b1b; color: #fff; }
.roster-member-btn.open { background: #e5e7eb; border-color: #cbd5e1; color: #64748b; opacity: 0.78; }
.roster-member-status { font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.2); flex-shrink: 0; }
.roster-member-btn.open .roster-member-status { background: rgba(100,116,139,0.16); color: #475569; }
`;
  document.head.appendChild(s);
})();

/* NAV_BADGE_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
#main-nav .nav-btn[data-page="leden"] {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
#main-nav .nav-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: #dc2626;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}
`;
  document.head.appendChild(s);
})();

/* CONTACT_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
.contact-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 8px; align-items: stretch; }
@media (max-width: 720px) { .contact-grid { grid-template-columns: 1fr; } }
.contact-section { border: 1px solid #d7e3ec; border-radius: 12px; padding: 16px 18px; background: #f8fbfd; display: flex; flex-direction: column; height: 100%; box-sizing: border-box; }
.contact-section h3 { margin: 0 0 12px; font-size: 14px; letter-spacing: 0.04em; text-transform: uppercase; color: #123653; border-bottom: 1px solid #dce6ee; padding-bottom: 8px; }
.contact-list { list-style: none; margin: 0; padding: 0; }
.contact-list li { padding: 5px 0; font-size: 14.5px; }
.contact-body { margin: 0; flex: 1; }
.contact-email-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; margin-top: 14px; padding: 10px 16px; border-radius: 8px; background: #18577e; color: #fff; font-weight: 600; text-decoration: none; align-self: flex-start; max-width: 100%; overflow-wrap: anywhere; }
.contact-email-btn:hover { background: #12415f; }
`;
  document.head.appendChild(s);
})();

/* LIGHTBOX_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
#lightbox { padding: 12px; box-sizing: border-box; }
#lightbox .lightbox-inner, #lightbox > div { width: 100%; max-width: 1280px; max-height: 94dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; box-sizing: border-box; }
#lightbox-img { width: auto; height: auto; max-width: min(96vw, 1240px); max-height: calc(92dvh - 76px); object-fit: contain; border-radius: 10px; }
`;
  document.head.appendChild(s);
})();

/* MONTH_GALLERY_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
.month-sections { display: flex; flex-direction: column; gap: 18px; margin-top: 10px; }
.month-section { border: 1px solid #d7e3ec; border-radius: 12px; padding: 14px 16px; background: #f8fbfd; }
.month-section-header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 12px; border-bottom: 1px solid #dce6ee; padding-bottom: 8px; margin-bottom: 12px; }
.month-section-title { margin: 0; font-size: 17px; color: #123653; }
.month-section-theme { font-size: 14.5px; color: #18577e; font-weight: 600; }
.month-section-count { margin-left: auto; font-size: 12.5px; color: #52687a; }
.month-img-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px; }
@media (max-width: 640px) { .month-img-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } }
.month-img-card { margin: 0; border-radius: 8px; overflow: hidden; background: #fff; border: 1px solid #dce6ee; }
.month-img-card img { display: block; width: 100%; height: 170px; object-fit: cover; }
.month-img-card figcaption { padding: 6px 8px; font-size: 12px; color: #3c5568; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;
  document.head.appendChild(s);
})();

/* RELAY_GALLERY_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
.relay-sections { display: flex; flex-direction: column; gap: 16px; margin-top: 10px; }
.relay-season { border: 1px solid #d7e3ec; border-radius: 12px; padding: 14px 16px; background: #f8fbfd; }
.relay-season-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 1px solid #dce6ee; padding-bottom: 8px; margin-bottom: 12px; }
.relay-season-title { margin: 0; font-size: 17px; color: #123653; }
.relay-series-grid { display: flex; flex-direction: column; gap: 12px; }
.relay-series-card { background: #fff; border: 1px solid #dce6ee; border-radius: 10px; padding: 12px 14px; }
.relay-series-title { margin: 0 0 10px; font-size: 14.5px; font-weight: 700; color: #18577e; text-transform: capitalize; }
.relay-img-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(195px, 1fr)); gap: 10px; }
@media (max-width: 640px) { .relay-img-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } }
.relay-img-card { margin: 0; border-radius: 8px; overflow: hidden; border: 1px solid #dce6ee; background: #f8fbfd; }
.relay-img-card img { display: block; width: 100%; height: 155px; object-fit: cover; }
.relay-img-card figcaption { padding: 5px 8px; font-size: 12px; color: #3c5568; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;
  document.head.appendChild(s);
})();

/* MEMBERS_GALLERY_STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
.members-panel { margin-top: 12px; border: 1px solid #d7e3ec; border-radius: 12px; padding: 16px 18px; background: #f8fbfd; }
.members-intro { margin: 0 0 14px; font-size: 14.5px; color: #3c5568; }
.members-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 820px) { .members-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .members-grid { grid-template-columns: 1fr; } }
.member-btn { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 13px 15px; border-radius: 10px; border: 1px solid #18577e; background: #18577e; color: #fff; font-weight: 600; font-size: 14.5px; text-align: left; cursor: pointer; box-sizing: border-box; }
.member-btn:hover { background: #12415f; border-color: #12415f; }
.member-page-card { margin-top: 10px; border: 1px solid #d7e3ec; border-radius: 12px; padding: 18px 20px; background: #f8fbfd; }
.member-page-text { background: #fff; border: 1px solid #dce6ee; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px; }
.member-page-photos-title { margin: 0 0 12px; font-size: 15px; color: #123653; }
.member-btn-arrow { opacity: 0.7; font-size: 13px; flex-shrink: 0; }
.member-img-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px; }
@media (max-width: 640px) { .member-img-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } }
.member-img-card { margin: 0; border-radius: 8px; overflow: hidden; border: 1px solid #dce6ee; background: #f8fbfd; }
.member-img-card img { display: block; width: 100%; height: 165px; object-fit: cover; }
`;
  document.head.appendChild(s);
})();

