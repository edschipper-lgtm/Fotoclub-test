const APP_VERSION = 'v2.6';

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
