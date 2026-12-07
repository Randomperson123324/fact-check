'use strict';
// Helpers for check.js: small DOM helpers, the owner button, status line, and the server call.
(function () {
  const $ = (s) => document.querySelector(s);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const safe = (u) => { try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) ? x.href : null; } catch { return null; } };
  // the name shown on a source from an outlet the news is itself about; change it here only
  const CONFLICT_LABEL = 'มีส่วนได้เสีย';

  let ownN = 0;
  function ownerBlock(o, conflict) {
    // a button named after the outlet opens a short panel saying who owns it
    const id = 'own-' + (++ownN), wrap = el('div', undefined, 'owner'), href = safe(o.basisUrl);
    const btn = el('button', undefined, 'owner-btn'); btn.type = 'button'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', id);
    btn.append(el('span', o.name, 'owner-name'), el('span', 'ดูเจ้าของ', 'owner-hint'));
    const panel = el('div', undefined, 'owner-panel'); panel.id = id;
    const fold = el('div', undefined, 'fold'), inner = el('div', undefined, 'fold-in'); inner.append(panel); fold.append(inner);
    const head = el('p', undefined, 'owner-line'); head.append(el('span', 'เจ้าของ '), el('strong', o.label, 'owner-v ' + o.kind));
    panel.append(head);
    if (conflict) panel.append(el('p', 'ข่าวนี้เกี่ยวข้องกับ ' + o.name + ' หรือกับรัฐบาล แหล่งนี้จึง' + CONFLICT_LABEL + ' ควรเทียบกับแหล่งอื่น', 'owner-flag'));
    if (o.note) panel.append(el('p', o.note, 'owner-note'));
    if (href) { const a = el('a', 'ที่มาของข้อมูลนี้'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; panel.append(a); }
    btn.addEventListener('click', () => { const open = btn.getAttribute('aria-expanded') !== 'true'; btn.setAttribute('aria-expanded', String(open)); fold.classList.toggle('open', open); });
    wrap.append(btn, fold);
    return wrap;
  }

  let timer = null;
  function status(text, isError) { const s = $('#status'); s.textContent = text; s.classList.toggle('error', !!isError); }
  function busy(on, what) {
    $('#go').disabled = on; clearInterval(timer);
    if (!on) return;
    const t0 = Date.now();
    const tick = () => status(what + ' (ผ่านไป ' + Math.floor((Date.now() - t0) / 1000) + ' วินาที)');
    tick(); timer = setInterval(tick, 1000);
  }

  async function post(path, text, extra) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, ...extra }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || 'HTTP ' + r.status);
    return d;
  }
  // Fills the "(model ...)" note and tells the page whether it can run. cfg.live false means the server answers with sample data.
  async function loadStatus(page) {
    let cfg = { live: false, compare: false, maxChars: 4000, minChars: 20, minTopic: 6 };
    try {
      cfg = { ...cfg, ...(await (await fetch('api/status')).json()) };
      const on = page === 'compare' ? cfg.compare : cfg.live;
      const scope = cfg.scope && cfg.scope.length ? ' ค้นเฉพาะ ' + (cfg.scope.length > 4 ? cfg.scope.length + ' เว็บข่าวที่อยู่ในทะเบียน' : cfg.scope.join(', ')) : '';
      $('#mode').textContent = on ? '(' + cfg.label + scope + ')' : '(โหมดตัวอย่าง ยังไม่ได้ตั้งค่าคีย์ ผลที่เห็นเป็นข้อมูลสมมติ)';
    } catch { $('#mode').textContent = '(เชื่อมต่อเซิร์ฟเวอร์ไม่ได้)'; }
    return cfg;
  }

  window.PrismTools = { $, el, safe, ownerBlock, CONFLICT_LABEL, status, busy, post, loadStatus };
}());
