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
    if (!data || !data.ok) return;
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

window.addEventListener('message', (event) => {
  const d = event && event.data;
  if (!d || d.type !== 'portal-action-done') return;
  const uniqueKey = `${d.category || ''}:${d.key || ''}`;
  if (d.key && resolvedBadgeKeys.has(uniqueKey)) return;
  if (d.key) resolvedBadgeKeys.add(uniqueKey);

  if (d.category === 'poll') portalBadgeCounts.resolvedPolls += 1;
  if (d.category === 'doc') portalBadgeCounts.resolvedDocs += 1;
  if (d.category === 'attendance') portalBadgeCounts.resolvedAttendance += 1;
  renderLedenNavBadge();
});
