const APP_VERSION = 'v2.27';

const PORTAL_EXEC_URL = 'https://script.google.com/macros/s/AKfycbxW2TQ_RJUn7h739IQ8Ms64iR20tB5i8FNawD3d4Qyy5yBExP4gk5oq-1t_jm9_RKnX/exec';
const UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbwygxRsnKb2V8m6NGVhtmMvxTqtv9fyq2ZiqG3amauzPlWknhVuz_hH13EPYHNKdXSO/exec';

document.title = `Fotoclub De Sprengen ${APP_VERSION}`;
const badgeEl = document.getElementById('app-version-badge');
if (badgeEl) badgeEl.textContent = APP_VERSION;

const logoImg = document.getElementById('header-logo-img');
const logoFallback = document.getElementById('header-logo-fallback');
if (logoImg) {
  logoImg.addEventListener('error', () => {
    logoImg.style.display = 'none';
    if (logoFallback) logoFallback.style.display = 'block';
  });
}

let cachedRosterEvenings = [];
let cachedRosterPolls = [];
let cachedMemberCount = 0;
let rosterPageOpen = false;
let portalShellEl = null;

function ensurePortalShell() {
  if (portalShellEl) return portalShellEl;

  const appRoot = document.getElementById('app-root');
  const shell = document.createElement('div');
  shell.id = 'portal-persistent-shell';
  shell.style.display = 'none';
  shell.innerHTML = `
    <div class="card">
      <div class="page-header">
        <h2 style="margin:0;">🔒 Ledenportaal</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <a href="${escapeHtml(PORTAL_EXEC_URL)}" target="_blank" rel="noopener" class="btn btn-outline">↗ Open in nieuw tabblad</a>
          <button type="button" class="btn" id="btn-back-home-portal">← Terug</button>
        </div>
      </div>
      <div class="portal-frame-wrap" id="portal-frame-persistent">
        <iframe
          src="${escapeHtml(PORTAL_EXEC_URL)}"
          class="portal-frame"
          title="Fotoclub De Sprengen Ledenportaal"
          allow="fullscreen"></iframe>
      </div>
      <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: <span id="portal-sync-label"></span></p>
    </div>
  `;

  if (appRoot && appRoot.parentNode) {
    appRoot.parentNode.insertBefore(shell, appRoot.nextSibling);
  } else {
    document.body.appendChild(shell);
  }

  const iframe = shell.querySelector('iframe');
  if (iframe) {
    iframe.addEventListener('load', () => {
      try {
        iframe.contentWindow.postMessage({ type: 'host-request-role-sync' }, '*');
      } catch (_) {}
    });
  }

  shell.querySelector('#btn-back-home-portal')?.addEventListener('click', () => {
    renderPage('home');
  });

  portalShellEl = shell;
  return shell;
}

function getPortalIframe() {
  return portalShellEl ? portalShellEl.querySelector('iframe') : null;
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
  if (dotEl) dotEl.classList.toggle('offline', active === 0);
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
    if (!Number.isNaN(parsed.getTime())) return formatUtc(parsed);
    return String(updated);
  }
  const mod = document.lastModified ? new Date(document.lastModified) : new Date();
  return Number.isNaN(mod.getTime()) ? formatUtc(new Date()) : formatUtc(mod);
}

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

function renderHostPollsSection(polls, memberCount) {
  const list = Array.isArray(polls) ? polls.filter(Boolean) : [];
  if (!list.length) {
    return `
      <section class="host-polls-section" aria-label="Actieve polls">
        <div class="host-polls-head">
          <h3>📊 Actieve polls</h3>
          <span class="host-polls-sub">Geen actieve polls ontvangen</span>
        </div>
        <p class="text-block" style="margin:0; color:#52687a;">Open eerst het Ledenportaal (of klik op vernieuwen) om actieve polls te laden.</p>
      </section>
    `;
  }

  const cardsHtml = list.map((p) => {
    const options = Array.isArray(p.options) ? p.options : [];
    const counts = (p && typeof p.counts === 'object' && p.counts) ? p.counts : {};
    const totalVotes = Number(p.total_votes || 0);
    const remainingVotes = memberCount > 0 ? Math.max(0, memberCount - totalVotes) : null;
    const badgeText = remainingVotes !== null
      ? `${totalVotes} ${totalVotes === 1 ? 'stem' : 'stemmen'} · ${remainingVotes} open`
      : `${totalVotes} ${totalVotes === 1 ? 'stem' : 'stemmen'}`;

    const optionsHtml = options.map((opt) => {
      const count = Number(counts[opt] || 0);
      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
      const isSelected = p.my_vote === opt;
      return `
        <div class="host-poll-option ${isSelected ? 'selected' : ''}">
          <div class="host-poll-bar" style="width:${pct}%;"></div>
          <div class="host-poll-option-row">
            <span>${isSelected ? '✓ ' : ''}${escapeHtml(opt)}</span>
            <strong>${count} (${pct}%)</strong>
          </div>
        </div>
      `;
    }).join('');

    const metaParts = [];
    if (p.close_date) metaParts.push(`Sluit: ${escapeHtml(p.close_date)}`);
    if (p.my_vote) metaParts.push(`Jouw stem: ${escapeHtml(p.my_vote)}`);

    return `
      <article class="host-poll-card">
        <div class="host-poll-card-head">
          <h4>${escapeHtml(p.question || 'Poll')}</h4>
          <span class="host-poll-badge">${escapeHtml(badgeText)}</span>
        </div>
        ${metaParts.length ? `<div class="host-poll-meta">${metaParts.join(' · ')}</div>` : ''}
        <div class="host-poll-options">${optionsHtml}</div>
      </article>
    `;
  }).join('');

  return `
    <section class="host-polls-section" aria-label="Actieve polls">
      <div class="host-polls-head">
        <h3>📊 Actieve polls</h3>
        <span class="host-polls-sub">${list.length} ${list.length === 1 ? 'poll' : 'polls'}</span>
      </div>
      <div class="host-polls-grid">${cardsHtml}</div>
    </section>
  `;
}

function renderHostRosterPage(evenings, polls = cachedRosterPolls, memberCount = cachedMemberCount) {
  const root = document.getElementById('app-root');
  if (!root) return;
  if (portalShellEl) portalShellEl.style.display = 'none';
  root.style.display = 'block';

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
      ${renderHostPollsSection(polls, memberCount)}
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
        renderHostRosterPage(cachedRosterEvenings, cachedRosterPolls, cachedMemberCount);
        const frame = getPortalIframe();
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
    if (Array.isArray(d.polls)) cachedRosterPolls = d.polls;
    if (typeof d.memberCount === 'number') cachedMemberCount = Number(d.memberCount || 0);
    if (d.openNow || rosterPageOpen) {
      rosterPageOpen = true;
      renderHostRosterPage(cachedRosterEvenings, cachedRosterPolls, cachedMemberCount);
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
    cachedRosterPolls = [];
    cachedMemberCount = 0;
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

const MAANDFOTOS_URL = 'https://www.fotoclubdesprengen.nl/foto-s/maandfoto-s/';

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

const MEMBER_PAGES_BASE_URL = 'https://www.fotoclubdesprengen.nl/foto-s/fotopagina-s-leden/';

const DEFAULT_MEMBER_PHOTO_PAGES = [
  'Heidi Beukers',
  'Babs Boelens',
  'Eljada Bos',
  'Jan Bout',
  'Jetty Bouwma',
  'Ben van Damme',
  'Martin Dijkslag',
  'Sikko Dubbelboer',
  'Dick de Groot',
  'Denise van der Haar',
  'Minne van der Heide',
  'Wim Holtrop',
  'Maria Jutten',
  'Petra Kock',
  'Marco Kroeze',
  'Henk Leurink',
  'Jan van Marle',
  'Saskia van der Meer',
  'Martin Mornout',
  'Karin van Putten',
  'Gerda Rorije',
  'Jannes Rosman',
  'Ed Schipper',
  'Mieke van der Schoot',
  'Gerhard Tibben',
  'Miranda van Triest',
  'Testpagina',
];

function nameToMemberPageUrl(name) {
  const slug = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${MEMBER_PAGES_BASE_URL}${slug}/` : '';
}

// --- Iframe Modal voor ledenfotopagina's en maandfoto's ---
const iframeModalEl = document.getElementById('member-iframe-modal');
const iframeModalTitleEl = document.getElementById('member-iframe-title');
const iframeModalFrameEl = document.getElementById('member-iframe-frame');
const iframeModalExtEl = document.getElementById('member-iframe-external');
const iframeModalCloseEl = document.getElementById('member-iframe-close');

let onIframeModalCloseCallback = null;

function openMemberIframeModal(title, url, onClose = null) {
  if (!iframeModalEl || !iframeModalFrameEl || !isValidHttpUrl(url)) return;
  onIframeModalCloseCallback = typeof onClose === 'function' ? onClose : null;
  if (iframeModalTitleEl) iframeModalTitleEl.textContent = title || 'Fotopagina';
  if (iframeModalExtEl) iframeModalExtEl.href = url;
  iframeModalFrameEl.src = url;
  iframeModalEl.classList.add('open');
}

function closeMemberIframeModal() {
  if (!iframeModalEl) return;
  iframeModalEl.classList.remove('open');
  if (iframeModalFrameEl) iframeModalFrameEl.src = 'about:blank';
  const cb = onIframeModalCloseCallback;
  onIframeModalCloseCallback = null;
  if (cb) cb();
}

iframeModalCloseEl?.addEventListener('click', closeMemberIframeModal);
iframeModalEl?.addEventListener('click', (e) => {
  if (e.target === iframeModalEl) closeMemberIframeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && iframeModalEl?.classList.contains('open')) {
    closeMemberIframeModal();
  }
});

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
  lightboxIndex = (index + images.length) % images.length;
  updateLightboxView();
  lightboxEl.classList.add('open');
}

function updateLightboxView() {
  const item = lightboxImages[lightboxIndex];
  lightboxImgEl.src = item.src;
  lightboxImgEl.alt = item.alt || '';
  lightboxCounterEl.textContent = `${lightboxIndex + 1} / ${lightboxImages.length}`;
}

function closeLightbox() { lightboxEl.classList.remove('open'); }
function stepLightbox(delta) {
  if (!lightboxImages.length) return;
  lightboxIndex = (lightboxIndex + delta + lightboxImages.length) % lightboxImages.length;
  updateLightboxView();
}

document.getElementById('lightbox-prev')?.addEventListener('click', () => stepLightbox(-1));
document.getElementById('lightbox-next')?.addEventListener('click', () => stepLightbox(1));
document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
lightboxEl?.addEventListener('click', (e) => { if (e.target === lightboxEl) closeLightbox(); });
document.addEventListener('keydown', (e) => {
  if (!lightboxEl.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') stepLightbox(-1);
  if (e.key === 'ArrowRight') stepLightbox(1);
});

function bindLightboxToPageImages() {
  const imgs = Array.from(document.querySelectorAll('#app-root img'));
  const items = imgs.map((img) => ({ src: img.currentSrc || img.src, alt: img.alt || '' }));
  imgs.forEach((img, idx) => {
    img.style.cursor = 'zoom-in';
    img.addEventListener('click', () => openLightbox(items, idx));
  });
}

// --- Justified Mosaic Layout ---
let mosaicResizeObserver = null;

function layoutSingleMosaic(container) {
  const imgs = Array.from(container.querySelectorAll('img')).filter(
    (img) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0
  );
  if (!imgs.length) return;

  const containerWidth = container.clientWidth;
  if (!containerWidth) return;

  const gap = 4;
  const isMobile = containerWidth < 560;
  const targetHeight = isMobile ? 120 : 195;
  const maxRowHeight = isMobile ? 220 : 300;

  let row = [];
  let rowAspectSum = 0;

  const flushRow = (isLastRow) => {
    if (!row.length) return;
    const totalGap = gap * (row.length - 1);
    const availableWidth = Math.max(100, containerWidth - totalGap);
    let rowHeight = availableWidth / rowAspectSum;

    if (isLastRow) {
      const naturalRowWidth = rowAspectSum * targetHeight + totalGap;
      if (naturalRowWidth >= containerWidth * 0.82) {
        rowHeight = Math.min(availableWidth / rowAspectSum, maxRowHeight);
      } else {
        rowHeight = Math.min(targetHeight, maxRowHeight);
      }
    } else if (rowHeight > maxRowHeight) {
      rowHeight = maxRowHeight;
    }

    row.forEach((item) => {
      const w = Math.max(40, Math.round(item.aspect * rowHeight));
      const h = Math.round(rowHeight);
      item.img.style.width = `${w}px`;
      item.img.style.height = `${h}px`;
      item.img.style.flex = '0 0 auto';
    });

    row = [];
    rowAspectSum = 0;
  };

  for (const img of imgs) {
    const aspect = img.naturalWidth / img.naturalHeight;
    row.push({ img, aspect });
    rowAspectSum += aspect;

    const totalGap = gap * (row.length - 1);
    const projectedWidth = rowAspectSum * targetHeight + totalGap;
    if (projectedWidth >= containerWidth) {
      flushRow(false);
    }
  }

  flushRow(true);
}

function layoutAllMosaics() {
  document.querySelectorAll('#app-root .month-mosaic').forEach(layoutSingleMosaic);
}

function bindJustifiedMosaics() {
  layoutAllMosaics();

  const imgs = Array.from(document.querySelectorAll('#app-root .month-mosaic img'));
  imgs.forEach((img) => {
    if (!img.complete) {
      img.addEventListener('load', () => layoutSingleMosaic(img.closest('.month-mosaic')), { once: true });
    }
  });

  if (mosaicResizeObserver) {
    mosaicResizeObserver.disconnect();
  }
  if (typeof ResizeObserver !== 'undefined') {
    mosaicResizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(layoutAllMosaics);
    });
    document.querySelectorAll('#app-root .month-mosaic').forEach((m) => mosaicResizeObserver.observe(m));
  }
}

async function loadSiteContent() {
  if (siteData) return siteData;
  const res = await fetch('site-content.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`site-content.json kon niet worden geladen (${res.status})`);
  siteData = await res.json();
  return siteData;
}

function getPageEntry(pages, key) {
  if (!pages) return null;
  const aliases = {
    home: ['home'], nieuws: ['nieuws', 'news'], activiteiten: ['activiteiten', 'events', 'activiteiten-1', 'activities'],
    jaarprogramma: ['jaarprogramma', 'program', 'programma'], fotos: ['fotos', 'gallery', 'foto-s'],
    workshopfoto: ['workshopfoto', 'workshops'], expo: ['expo'], contact: ['contact'],
    month: ['month', 'maandfoto'], relay: ['relay', 'estafette'], photomembers: ['photomembers', 'ledenfotos'],
  };
  for (const c of (aliases[key] || [key])) if (pages[c]) return pages[c];
  return null;
}

function escapeHtml(str) {
  return String(str).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function isValidHttpUrl(href) {
  const raw = String(href || '').trim();
  if (!raw || raw === '#' || raw.toLowerCase() === 'undefined' || raw.toLowerCase() === 'null') return false;
  try {
    const parsed = new URL(raw, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function renderMemberPhotoGrid(entry) {
  const rawLinks = entry && Array.isArray(entry.links) ? entry.links : [];
  const validLinks = rawLinks
    .map((l) => {
      if (!l || typeof l !== 'object') return null;
      const href = String(l.href || l.url || '').trim();
      const text = String(l.text || l.title || l.name || l.label || '').trim();
      if (!text || text.toLowerCase() === 'undefined' || !isValidHttpUrl(href)) return null;
      return { text, href };
    })
    .filter(Boolean);

  const items = DEFAULT_MEMBER_PHOTO_PAGES.map((name) => {
    const key = name.toLowerCase().replace(/\s+/g, ' ').trim();
    const matched = validLinks.find((l) => l.text.toLowerCase().replace(/\s+/g, ' ').trim() === key);
    return {
      text: name,
      href: matched ? matched.href : nameToMemberPageUrl(name),
    };
  });

  const extraLinks = validLinks.filter((l) => {
    const k = l.text.toLowerCase().replace(/\s+/g, ' ').trim();
    return !DEFAULT_MEMBER_PHOTO_PAGES.some((name) => name.toLowerCase().replace(/\s+/g, ' ').trim() === k);
  });

  const allItems = [...items, ...extraLinks];

  const cardsHtml = allItems.map((item) => {
    if (item.href && isValidHttpUrl(item.href)) {
      return `
        <button type="button" class="member-photo-card" data-member-url="${escapeHtml(item.href)}" data-member-name="${escapeHtml(item.text)}">
          <span>${escapeHtml(item.text)}</span>
          <span class="member-photo-arrow" aria-hidden="true">→</span>
        </button>
      `;
    }
    return `
      <div class="member-photo-card disabled" aria-disabled="true">
        <span>${escapeHtml(item.text)}</span>
        <span class="member-photo-arrow" aria-hidden="true">→</span>
      </div>
    `;
  }).join('');

  return `<div class="member-photo-grid">${cardsHtml}</div>`;
}

function bindMemberPhotoCards() {
  document.querySelectorAll('#app-root .member-photo-card[data-member-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const url = btn.getAttribute('data-member-url') || '';
      const name = btn.getAttribute('data-member-name') || 'Fotopagina';
      openMemberIframeModal(name, url);
    });
  });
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
    if (low.includes('mentoravond')) mode = 'mentoravond';
    else if (low.includes('clubavonden')) mode = 'clubavond';
    const m = line.match(dateRe);
    if (m) {
      const iso = `${m[3]}-${String(DUTCH_MONTHS[m[2].toLowerCase()] + 1).padStart(2, '0')}-${String(parseInt(m[1], 10)).padStart(2, '0')}`;
      let title = mode === 'mentoravond' ? 'Mentoravond (Theo Bijker)' : 'Clubavond';
      let note = mode === 'mentoravond' ? '19:30–22:00 uur in de Lounge bij De Heerd.' : 'Afspraken vorige clubavond, lopende zaken, maandfoto’s bespreken.';
      let location = mode === 'mentoravond' ? 'Lounge bij De Heerd, Heerde' : 'De Heerd, Griftstraat 8, Heerde';
      if (iso === '2027-02-16') { title = 'Clubavond (Jaarvergadering)'; note = 'Jaarverslag, jaarrekening en bestuursverkiezing.'; }
      else if (iso === '2027-05-18') { title = 'Laatste clubavond'; note = 'Presentatie estafettefoto’s en afsluitend een drankje en hapje.'; }
      if (!parsed.some((p) => p.date === iso && p.type === mode)) parsed.push({ date: iso, type: mode, title, note, location });
    }
  }
  return parsed.length ? parsed.sort((a, b) => a.date.localeCompare(b.date)) : DEFAULT_MEETINGS;
}

function formatDutchDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function isTuesdayClubavond(meeting) {
  const [y, m, d] = meeting.date.split('-').map(Number);
  return meeting.type === 'clubavond' && new Date(y, m - 1, d).getDay() === 2;
}

function getSaturdayDeadline(meeting) {
  const [y, m, d] = meeting.date.split('-').map(Number);
  return new Date(y, m - 1, d - 3, 23, 59, 59);
}

function buildCountdownHtml(meeting) {
  if (!isTuesdayClubavond(meeting)) return '';
  const dl = getSaturdayDeadline(meeting);
  const diffMs = dl.getTime() - Date.now();
  const dlLabel = dl.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (diffMs <= 0) return `<div class="countdown-pill">⏱ De maandfoto moest uiterlijk de zaterdag ervoor (${escapeHtml(dlLabel)} om 23:59 uur) ingeleverd zijn.</div>`;
  const totalMinutes = Math.floor(diffMs / 60000);
  return `<div class="countdown-pill" data-deadline="${dl.toISOString()}">⏱ Aftellen: nog ${Math.floor(totalMinutes / 1440)}d ${Math.floor((totalMinutes % 1440) / 60)}u ${totalMinutes % 60}m — Maandfoto uiterlijk de zaterdag ervoor (${escapeHtml(dlLabel)}) om 23:59 uur inleveren.</div>`;
}

function downloadIcs(meeting) {
  const [y, m, d] = meeting.date.split('-');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//Fotoclub De Sprengen//Jaarprogramma ${APP_VERSION}//NL`, 'BEGIN:VEVENT',
    `UID:${meeting.date}-${meeting.type}@fotoclubdesprengen.nl`, `DTSTART;TZID=Europe/Amsterdam:${y}${m}${d}T193000`,
    `DTEND;TZID=Europe/Amsterdam:${y}${m}${d}T220000`, `SUMMARY:Fotoclub De Sprengen - ${meeting.title}`,
    `DESCRIPTION:${meeting.note}`, `LOCATION:${meeting.location}`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  a.download = `fotoclub-de-sprengen-${meeting.date}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
}

function renderMeetingCard(m, showCountdown = true) {
  return `
    <div class="meeting-card">
      <div class="meeting-title-row">
        <span class="meeting-date">${escapeHtml(formatDutchDate(m.date))}</span>
        <span class="${m.type === 'mentoravond' ? 'meeting-type mentor' : 'meeting-type'}">${m.type === 'mentoravond' ? 'Mentoravond' : 'Clubavond'}</span>
      </div>
      <div class="meeting-detail"><strong>${escapeHtml(m.title)}</strong> · ${escapeHtml(m.note)}</div>
      <div class="meeting-detail">📍 ${escapeHtml(m.location)} · 19:30–22:00 uur</div>
      ${showCountdown ? buildCountdownHtml(m) : ''}
      <div class="meeting-actions"><button type="button" class="btn btn-outline" data-ics-date="${m.date}" data-ics-type="${m.type}">📅 Zet in agenda</button></div>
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

function isMonthHeadingLine(line) {
  return /^maandfoto(?:'s|s)?\s+(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+20\d{2}/i.test(line.trim());
}

function isThemeLine(line) {
  return /^thema\s*[:"]/i.test(line.trim());
}

function isTapHintLine(line) {
  return /(klik|tik)\s+(op\s+)?de\s+foto\s+voor\s+(een\s+)?groter\s+beeld/i.test(line.trim());
}

function isRelayYearLine(line) {
  return /^20\d{2}\s*[-–]\s*20\d{2}$/i.test(line.trim());
}

function isRelaySeriesLine(line) {
  return /^serie\s+[a-z0-9]+$/i.test(line.trim());
}

function extractImageSrc(imgItem) {
  if (typeof imgItem === 'string') return imgItem;
  if (imgItem && typeof imgItem === 'object') {
    return imgItem.src || imgItem.url || imgItem.image || '';
  }
  return '';
}

function buildRelaySections(blocks, images) {
  const allImgs = images.map(extractImageSrc).filter(Boolean);
  if (!allImgs.length) return null;

  const yearSections = [];
  let currentYear = null;
  let currentSeries = null;
  const introLines = [];

  for (const raw of blocks) {
    const line = String(raw || '').trim();
    if (!line) continue;
    if (/^estafette-?foto'?s$/i.test(line)) {
      introLines.push(line);
      continue;
    }

    if (isRelayYearLine(line)) {
      currentYear = { year: line, series: [] };
      yearSections.push(currentYear);
      currentSeries = null;
      continue;
    }

    if (isRelaySeriesLine(line)) {
      if (!currentYear) {
        currentYear = { year: '', series: [] };
        yearSections.push(currentYear);
      }
      currentSeries = { label: line, count: 0, images: [] };
      currentYear.series.push(currentSeries);
      continue;
    }

    if (currentYear && !currentSeries) {
      currentSeries = { label: line, count: 0, images: [] };
      currentYear.series.push(currentSeries);
    }
  }

  for (const yr of yearSections) {
    if (!yr.series.length) {
      yr.series.push({ label: '', count: 0, images: [] });
    }
  }

  const allSeries = yearSections.flatMap((y) => y.series);
  if (!allSeries.length) return null;

  const base = Math.floor(allImgs.length / allSeries.length);
  let rem = allImgs.length % allSeries.length;
  let offset = 0;

  for (const s of allSeries) {
    const take = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    s.images = allImgs.slice(offset, offset + take);
    offset += take;
  }

  const introHtml = introLines.map((l) => `<p class="text-block">${escapeHtml(l)}</p>`).join('');
  const yearsHtml = yearSections.map((yr) => {
    const seriesHtml = yr.series.map((ser) => {
      const imgsHtml = ser.images.length
        ? `<div class="relay-grid">${ser.images.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(`${yr.year} ${ser.label}`.trim())}" loading="lazy" />`).join('')}</div>`
        : '';
      return `
        <div class="relay-series-block">
          ${ser.label ? `<h4 class="relay-series-title">${escapeHtml(ser.label)}</h4>` : ''}
          ${imgsHtml}
        </div>
      `;
    }).join('');

    return `
      <section class="relay-year-section">
        ${yr.year ? `<h3 class="relay-year-title">${escapeHtml(yr.year)}</h3>` : ''}
        ${seriesHtml}
      </section>
    `;
  }).join('');

  return `${introHtml}<div class="relay-sections-stack">${yearsHtml}</div>`;
}

function buildInterleavedMonthSections(blocks, images, pageKey) {
  const allImgs = images.map(extractImageSrc).filter(Boolean);
  const sections = [];
  let current = null;

  for (const raw of blocks) {
    const line = String(raw || '').trim();
    if (!line) continue;

    if (isMonthHeadingLine(line)) {
      current = { heading: line, theme: '', hint: '', notes: [], images: [] };
      sections.push(current);
      continue;
    }

    if (!current) {
      current = { heading: '', theme: '', hint: '', notes: [], images: [] };
      sections.push(current);
    }

    if (isThemeLine(line) && !current.theme) current.theme = line;
    else if (isTapHintLine(line) && !current.hint) current.hint = line;
    else current.notes.push(line);
  }

  const withHeading = sections.filter((s) => s.heading);
  if (!withHeading.length || !allImgs.length) {
    return null;
  }

  const n = withHeading.length;
  const baseCount = Math.floor(allImgs.length / n);
  let remainder = allImgs.length % n;
  let offset = 0;

  for (const sec of withHeading) {
    const take = baseCount + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    sec.images = allImgs.slice(offset, offset + take);
    offset += take;
  }

  const orphanNotes = sections.filter((s) => !s.heading).flatMap((s) => s.notes);
  const orphanHtml = orphanNotes.map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('');

  const sectionsHtml = withHeading
    .filter((sec) => sec.images.length || sec.theme || sec.notes.length)
    .map((sec) => {
      const metaLines = [
        sec.theme ? `<div class="month-theme">${escapeHtml(sec.theme)}</div>` : '',
        sec.hint ? `<div class="month-hint">${escapeHtml(sec.hint)}</div>` : '',
        ...sec.notes.map((note) => `<p class="text-block">${escapeHtml(note)}</p>`),
      ].filter(Boolean).join('');

      const imgsHtml = sec.images.length
        ? `<div class="month-mosaic">${sec.images.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(sec.heading || pageKey)}" loading="lazy" />`).join('')}</div>`
        : '';

      return `
        <section class="month-section">
          <h3 class="month-heading">${escapeHtml(sec.heading)}</h3>
          ${metaLines}
          ${imgsHtml}
        </section>
      `;
    }).join('');

  return `${orphanHtml}<div class="month-sections-stack">${sectionsHtml}</div>`;
}

function renderEntryContent(entry, key) {
  if (key === 'photomembers') {
    return renderMemberPhotoGrid(entry);
  }
  const rawBlocks = Array.isArray(entry.blocks) ? entry.blocks : [];
  const memberLineRe = /persoonlijke pagina'?s van een aantal van onze leden/i;
  const blocks = key === 'fotos' ? rawBlocks.filter((b) => !memberLineRe.test(String(b))) : rawBlocks;
  const images = Array.isArray(entry.images) ? entry.images : [];
  const links = Array.isArray(entry.links) ? entry.links : [];
  const groups = Array.isArray(entry.groups) ? entry.groups : (Array.isArray(entry.months) ? entry.months : []);
  const validLinks = links.filter((l) => l && isValidHttpUrl(l.href || l.url));
  const linksHtml = (key === 'fotos' || !validLinks.length)
    ? ''
    : `<ul class="link-list">${validLinks.map((l) => {
        const href = String(l.href || l.url || '').trim();
        const label = String(l.text || l.title || l.name || href).trim();
        return `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(label)}</a></li>`;
      }).join('')}</ul>`;

  let mediaHtml = '';
  let blocksHtml = '';

  if (groups.length) {
    const groupsHtml = groups.map((g) => {
      const gBlocks = (g.blocks || []).map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('');
      const gImgs = (g.images || []).map(extractImageSrc).filter(Boolean);
      const gridCls = key === 'relay' ? 'relay-grid' : 'month-mosaic';
      const gImgsHtml = gImgs.length
        ? `<div class="${gridCls}">${gImgs.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(g.title || g.heading || key)}" loading="lazy" />`).join('')}</div>`
        : '';
      const heading = g.title || g.heading || 'Foto’s';
      const themeHtml = g.theme ? `<div class="month-theme">${escapeHtml(g.theme)}</div>` : '';
      const hintHtml = g.hint ? `<div class="month-hint">${escapeHtml(g.hint)}</div>` : '';
      return `<section class="month-section"><h3 class="month-heading">${escapeHtml(heading)}</h3>${themeHtml}${hintHtml}${gBlocks}${gImgsHtml}</section>`;
    }).join('');
    mediaHtml = `<div class="month-sections-stack">${groupsHtml}</div>`;
  } else if (key === 'relay') {
    const relayHtml = buildRelaySections(blocks, images);
    if (relayHtml) {
      mediaHtml = relayHtml;
    } else {
      blocksHtml = blocks.map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('');
      if (images.length) {
        const flatImgs = images.map(extractImageSrc).filter(Boolean);
        mediaHtml = `<div class="relay-grid">${flatImgs.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(entry.title || key)}" loading="lazy" />`).join('')}</div>`;
      }
    }
  } else if (key === 'month') {
    const interleaved = buildInterleavedMonthSections(blocks, images, key);
    if (interleaved) {
      mediaHtml = interleaved;
    } else {
      blocksHtml = blocks.map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('');
      if (images.length) {
        const flatImgs = images.map(extractImageSrc).filter(Boolean);
        mediaHtml = `<div class="month-mosaic">${flatImgs.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(entry.title || key)}" loading="lazy" />`).join('')}</div>`;
      }
    }
  } else {
    blocksHtml = blocks.map((b) => `<p class="text-block">${escapeHtml(b)}</p>`).join('');
    if (images.length) {
      const flatImgs = images.map(extractImageSrc).filter(Boolean);
      mediaHtml = `<div class="img-grid">${flatImgs.map((src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(entry.title || key)}" loading="lazy" />`).join('')}</div>`;
    }
  }

  return `${linksHtml}${blocksHtml}${mediaHtml || (!blocksHtml ? '<p class="text-block">Geen inhoud beschikbaar.</p>' : '')}`;
}

function renderLedenPage(updatedLabel) {
  const root = document.getElementById('app-root');
  if (root) root.style.display = 'none';
  const shell = ensurePortalShell();
  const label = shell.querySelector('#portal-sync-label');
  if (label) label.textContent = getFormattedSyncLabel(updatedLabel);
  shell.style.display = 'block';
}

function renderContactPage(root, updatedLabel) {
  root.innerHTML = `
    <div class="card">
      <div class="page-header"><h2 style="margin:0;">✉ Contact</h2><button type="button" class="btn" id="btn-back-home">← Terug</button></div>
      <div class="contact-grid">
        <section class="contact-section"><h3>Bestuur Fotoclub De Sprengen</h3><ul class="contact-list contact-body"><li><strong>Voorzitter:</strong> Wim Holtrop</li><li><strong>Secretaris:</strong> Martin Mornout</li><li><strong>2e Secretaris:</strong> Ed Schipper</li><li><strong>Penningmeester:</strong> Gerhard Tibben</li><li><strong>Bestuurslid:</strong> Miranda van Triest</li><li><strong>Bestuurslid:</strong> Babs Boelens</li><li><strong>Bestuurslid:</strong> Martin Dijkslag</li></ul></section>
        <section class="contact-section"><h3>Correspondentie</h3><p class="text-block contact-body" style="margin:0;"><strong>Secretariaat</strong><br />p/a M. Mornout<br />Prof. Jonkerlaan 2<br />8181 GJ Heerde</p></section>
        <section class="contact-section"><h3>Bezoekadres</h3><div class="contact-body"><p class="text-block" style="margin:0 0 8px;"><strong>Dorpshuis De Heerd</strong><br />Griftstraat 8 in Heerde</p><p class="text-block" style="margin:0; font-size:14px; color:#3c5568;">De ledenavonden zijn de 3e dinsdag van de maand en beginnen om 19.30 uur.</p></div></section>
        <section class="contact-section"><h3>Stuur ons een bericht</h3><p class="text-block contact-body" style="margin:0;">Heeft u een vraag of wilt u ons iets melden?</p><a class="contact-email-btn" href="mailto:fotoclubdesprengen@gmail.com?subject=Bericht%20via%20Fotoclub%20De%20Sprengen%20app">✉ Bericht versturen</a></section>
      </div>
      <p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(updatedLabel))}</p>
    </div>
  `;
  document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage('home'));
}

const PARENT_PAGE = { home: 'home', nieuws: 'home', activiteiten: 'home', jaarprogramma: 'home', fotos: 'home', workshopfoto: 'fotos', expo: 'home', contact: 'home', leden: 'home', month: 'fotos', relay: 'fotos', photomembers: 'fotos' };
function getBackTarget(k) { return PARENT_PAGE[k] || 'home'; }

async function renderPage(key) {
  rosterPageOpen = false;
  const root = document.getElementById('app-root');
  document.querySelectorAll('#main-nav .nav-btn').forEach((btn) => {
    const isPhotosSub = ['month', 'relay', 'photomembers'].includes(key);
    btn.classList.toggle('active', btn.dataset.page === key || (isPhotosSub && btn.dataset.page === 'fotos'));
  });

  if (key === 'leden') {
    renderLedenPage(siteData ? siteData.updated : '');
    return;
  }

  if (key === 'month') {
    openMemberIframeModal(PAGE_LABELS.month, MAANDFOTOS_URL, () => renderPage('fotos'));
    return;
  }

  if (portalShellEl) portalShellEl.style.display = 'none';
  if (root) root.style.display = 'block';
  root.innerHTML = `<div class="card"><p class="text-block">Gegevens laden…</p></div>`;

  try {
    const data = await loadSiteContent();
    const pages = data.pages || {};
    const meetings = parseProgramMeetings(getPageEntry(pages, 'jaarprogramma'));

    if (key === 'contact') { renderContactPage(root, data.updated); return; }

    if (key === 'home') {
      const todayIso = new Date().toISOString().slice(0, 10);
      const upcoming = meetings.filter((m) => m.date >= todayIso).slice(0, 2);
      const homeEntry = getPageEntry(pages, 'home');
      root.innerHTML = `
        <div class="card"><h2 style="margin-top:0;">📅 Eerstkomende 2 bijeenkomsten</h2><div class="upcoming-stack">${upcoming.length ? upcoming.map((m) => renderMeetingCard(m, true)).join('') : '<p class="text-block">Geen komende bijeenkomsten gevonden.</p>'}</div></div>
        <div class="card"><h2 style="margin-top:0;">${PAGE_LABELS.home}</h2>${homeEntry ? renderEntryContent(homeEntry, 'home') : '<p class="text-block">Welkom bij Fotoclub De Sprengen.</p>'}<p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(data.updated))}</p></div>
      `;
      bindIcsButtons(meetings); bindLightboxToPageImages(); bindJustifiedMosaics(); return;
    }

    if (key === 'jaarprogramma') {
      const byYear = {};
      for (const m of meetings) { const y = m.date.slice(0, 4); (byYear[y] ||= []).push(m); }
      const columnsHtml = Object.keys(byYear).sort().map((y) => `<div class="year-column"><h3>${escapeHtml(y)}</h3>${byYear[y].map((m) => renderMeetingCard(m, false)).join('')}</div>`).join('');
      root.innerHTML = `<div class="card"><div class="page-header"><h2 style="margin:0;">${PAGE_LABELS.jaarprogramma}</h2><button type="button" class="btn" id="btn-back-home">← Terug</button></div><p class="text-block">Overzicht per jaar met agendaknop per bijeenkomst.</p><div class="program-grid">${columnsHtml}</div><p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(data.updated))}</p></div>`;
      document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
      bindIcsButtons(meetings); bindLightboxToPageImages(); return;
    }

    const entry = getPageEntry(pages, key);
    const subNavHtml = (key === 'fotos' || ['month', 'relay', 'photomembers'].includes(key))
      ? `<div class="sub-nav"><button class="btn" data-sub="month">Maandfoto’s</button><button class="btn" data-sub="workshopfoto">Foto’s uit workshops</button><button class="btn" data-sub="relay">Estafettefoto’s</button><button class="btn" data-sub="photomembers">Fotopagina’s van leden</button></div>`
      : '';
    root.innerHTML = `<div class="card"><div class="page-header"><h2 style="margin:0;">${PAGE_LABELS[key] || escapeHtml((entry && entry.title) || key)}</h2><button type="button" class="btn" id="btn-back-home">← Terug</button></div>${subNavHtml}${entry ? renderEntryContent(entry, key) : '<p class="text-block">Geen inhoud gevonden.</p>'}<p class="meta-note">Versie ${APP_VERSION} · Laatste sync: ${escapeHtml(getFormattedSyncLabel(data.updated))}</p></div>`;
    document.getElementById('btn-back-home')?.addEventListener('click', () => renderPage(getBackTarget(key)));
    document.querySelectorAll('[data-sub]').forEach((btn) => btn.addEventListener('click', () => renderPage(btn.dataset.sub)));
    bindMemberPhotoCards();
    bindLightboxToPageImages();
    bindJustifiedMosaics();
  } catch (err) {
    root.innerHTML = `<div class="card"><h2 style="margin-top:0;">Fout bij laden</h2><p class="text-block">${escapeHtml(err.message)}</p></div>`;
  }
}

document.querySelectorAll('#main-nav .nav-btn').forEach((btn) => btn.addEventListener('click', () => renderPage(btn.dataset.page)));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

renderPage('home');
refreshPortalBadge();
refreshHeaderPresence();
setInterval(refreshHeaderPresence, 60000);

/* STYLES */
(function(){
  const s = document.createElement('style');
  s.textContent = `
.month-sections-stack { display: flex; flex-direction: column; gap: 28px; margin-top: 12px; }
.month-section { border-top: 1.5px solid #94a3b8; padding-top: 18px; }
.month-section:first-child { border-top: 0; padding-top: 0; }
.month-heading { margin: 0 0 2px; font-size: 18px; color: #16242f; font-weight: 700; }
.month-theme { font-size: 15px; font-weight: 500; color: #16242f; margin-bottom: 2px; }
.month-hint { font-size: 12.5px; color: #526370; margin-bottom: 10px; }
.month-mosaic { display: flex; flex-wrap: wrap; gap: 4px; align-items: flex-start; width: 100%; }
.month-mosaic img { display: block; object-fit: cover; border-radius: 0; background: #eef3f7; cursor: zoom-in; transition: opacity 0.15s ease; }
.month-mosaic img:hover { opacity: 0.92; }
.relay-sections-stack { display: flex; flex-direction: column; gap: 28px; margin-top: 12px; }
.relay-year-section { border-top: 1.5px solid #94a3b8; padding-top: 18px; }
.relay-year-section:first-child { border-top: 0; padding-top: 0; }
.relay-year-title { margin: 0 0 10px; font-size: 18px; color: #16242f; font-weight: 700; }
.relay-series-block { margin-bottom: 16px; }
.relay-series-block:last-child { margin-bottom: 0; }
.relay-series-title { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: #16242f; }
.relay-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
@media (max-width: 820px) { .relay-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 520px) { .relay-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.relay-grid img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; border-radius: 0; background: #eef3f7; cursor: zoom-in; transition: opacity 0.15s ease; }
.relay-grid img:hover { opacity: 0.92; }
.member-photo-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 12px; }
@media (max-width: 820px) { .member-photo-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .member-photo-grid { grid-template-columns: 1fr; } }
.member-photo-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; border: 0; padding: 16px 20px; border-radius: 14px; background: #18577e; color: #fff; font-weight: 700; font-size: 16px; text-decoration: none; text-align: left; cursor: pointer; box-sizing: border-box; transition: background 0.15s ease, transform 0.15s ease; }
.member-photo-card:hover { background: #12415f; transform: translateY(-1px); }
.member-photo-card.disabled { opacity: 0.9; cursor: default; }
.member-photo-card.disabled:hover { background: #18577e; transform: none; }
.member-photo-arrow { font-size: 18px; line-height: 1; flex-shrink: 0; }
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
.host-polls-section { margin-top: 20px; border: 1px solid #d7e3ec; border-radius: 12px; padding: 14px 16px; background: #f8fbfd; }
.host-polls-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; border-bottom: 1px solid #dce6ee; padding-bottom: 10px; margin-bottom: 12px; }
.host-polls-head h3 { margin: 0; font-size: 16px; color: #123653; }
.host-polls-sub { font-size: 12.5px; color: #52687a; font-weight: 600; }
.host-polls-grid { display: flex; flex-direction: column; gap: 12px; }
.host-poll-card { background: #fff; border: 1px solid #dce6ee; border-radius: 10px; padding: 12px 14px; }
.host-poll-card-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 12px; margin-bottom: 4px; }
.host-poll-card-head h4 { margin: 0; font-size: 15px; color: #123653; }
.host-poll-badge { font-size: 12px; font-weight: 700; color: #18577e; background: #e6f1f8; border: 1px solid #c5d8e6; border-radius: 999px; padding: 2px 10px; }
.host-poll-meta { font-size: 12px; color: #526a7d; margin-bottom: 8px; }
.host-poll-options { display: flex; flex-direction: column; gap: 6px; }
.host-poll-option { position: relative; overflow: hidden; border: 1px solid #b8c9d6; border-radius: 8px; padding: 8px 10px; background: #fff; color: #173650; font-size: 13.5px; }
.host-poll-option.selected { border-color: #18577e; box-shadow: 0 0 0 1px #18577e inset; font-weight: 600; }
.host-poll-bar { position: absolute; left: 0; top: 0; bottom: 0; background: #dcebf5; z-index: 0; }
.host-poll-option.selected .host-poll-bar { background: #b8d8ee; }
.host-poll-option-row { position: relative; z-index: 1; display: flex; justify-content: space-between; gap: 10px; }
#main-nav .nav-btn[data-page="leden"] { position: relative; display: inline-flex; align-items: center; gap: 6px; }
#main-nav .nav-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: #dc2626; color: #fff; font-size: 11px; font-weight: 700; line-height: 1; }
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

