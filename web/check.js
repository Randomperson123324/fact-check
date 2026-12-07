'use strict';
// One box, one request to api/analyze, two readings of the same search results: the fact-check and how each kind of outlet reports it.
(function () {
  const { $, el, safe, ownerBlock, CONFLICT_LABEL, status, busy, post, loadStatus } = window.PrismTools;

  const VERDICT = {
    likely_true: 'ค่อนข้างน่าเชื่อถือ',
    mixed: 'ปะปน มีทั้งส่วนที่ยืนยันและส่วนที่ขัดแย้ง',
    likely_false: 'ค่อนข้างไม่น่าเชื่อถือ',
    unverifiable: 'ตรวจสอบไม่ได้ในตอนนี้',
    not_checkable: 'ไม่ใช่ข้อเท็จจริงที่ตรวจสอบได้',
  };
  const TONE = { likely_true: 'high', mixed: 'mid', likely_false: 'low' };
  const STANCE = { supports: 'สอดคล้อง', contradicts: 'ขัดแย้ง', context: 'ให้บริบท' };
  const CLAIM = { supported: 'ยืนยันได้', contradicted: 'ขัดแย้งกับหลักฐาน', unclear: 'ยังไม่ชัด' };
  const band = (n) => (n >= 75 ? 'สูง' : n >= 50 ? 'ปานกลาง' : n >= 25 ? 'ต่ำ' : 'ต่ำมาก');

  let cfg = { live: false, maxChars: 4000, minChars: 20 };
  let lastText = '', lastInclude = false;

  function setMeter(id, value) {
    const root = $(id), track = root.querySelector('.meter-track'), fill = root.querySelector('.meter-fill'), val = root.querySelector('.meter-val');
    if (value === null) {
      val.textContent = 'ประเมินไม่ได้';
      track.removeAttribute('aria-valuenow'); track.setAttribute('aria-valuetext', 'ประเมินไม่ได้');
      fill.style.setProperty('--v', '0');
      return;
    }
    val.textContent = value + '% (' + band(value) + ')';
    track.setAttribute('aria-valuenow', String(value)); track.setAttribute('aria-valuetext', value + ' เปอร์เซ็นต์, ' + band(value));
    fill.style.setProperty('--v', '0');
    requestAnimationFrame(() => requestAnimationFrame(() => fill.style.setProperty('--v', String(value / 100))));
  }

  function stanceTag(stance, conflict) {
    const t = el('span', STANCE[stance] || STANCE.context, 'tag');
    if (conflict) t.append(el('span', CONFLICT_LABEL, 'flag'));
    return t;
  }

  function sourceItem(s) {
    const li = el('li', undefined, s.stance), href = safe(s.url);
    li.append(stanceTag(s.stance, s.conflict));
    const a = el('a', s.title); if (href) { a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    li.append(a, el('span', [s.domain, s.age].filter(Boolean).join(', '), 'meta'));
    if (s.owner) li.append(ownerBlock(s.owner, s.conflict));
    if (s.note) li.append(el('span', s.note, 'note'));
    return li;
  }

  function claimItem(c) {
    const li = el('li', undefined, c.status);
    li.append(el('span', CLAIM[c.status] || CLAIM.unclear, 'tag'), el('span', c.claim));
    if (c.note) li.append(el('span', c.note, 'note'));
    return li;
  }

  function showCheck(d) {
    $('#verdict').textContent = VERDICT[d.verdict] || VERDICT.unverifiable;
    $('#result').dataset.tone = TONE[d.verdict] || 'none';
    setMeter('#m-cred', d.credibility);
    setMeter('#m-conf', d.confidence);
    $('#summary').textContent = d.summary || '';
    $('#claims').replaceChildren(...d.claims.map(claimItem)); $('#claims-wrap').hidden = !d.claims.length; $('#claims-wrap').open = false; $('#claims-wrap').querySelector('.fold').classList.remove('open');
    $('#claims-n').textContent = '(' + d.claims.length + ')';
    $('#sources').replaceChildren(...d.sources.map(sourceItem));
    $('#src-h').textContent = 'แหล่งอ้างอิง (' + d.sources.length + ')';
    $('#no-src').hidden = d.sources.length > 0;
    // The news is about the government: say which state outlets were left out, and let the reader bring them back (or drop them again).
    const ex = d.excluded || [], box = $('#excluded');
    if (ex.length) setStateNote('ข่าวนี้เกี่ยวกับรัฐบาล จึงไม่ใช้แหล่งของรัฐ: ' + ex.map((e) => e.name).join(', '), 'ใช้แหล่งของรัฐด้วย', true);
    else if (d.stateIncluded) setStateNote('ข่าวนี้เกี่ยวกับรัฐบาล ผลนี้รวมแหล่งของรัฐตามที่คุณเลือก และติดป้าย' + CONFLICT_LABEL + 'ไว้', 'ตัดแหล่งของรัฐออก', false);
    else box.replaceChildren();
    box.hidden = !ex.length && !d.stateIncluded;
  }

  function setStateNote(text, label, include) {
    const btn = el('button', label, 'excluded-btn'); btn.type = 'button';
    btn.addEventListener('click', () => run(lastText, include));
    $('#excluded').replaceChildren(el('span', text), btn);
  }

  function articleItem(a) {
    const li = el('li', undefined, a.stance || 'unused'), href = safe(a.url);
    const tag = a.stance ? stanceTag(a.stance, a.conflict) : el('span', 'ไม่ได้ใช้ตัดสินข่าวนี้', 'tag');
    if (!a.stance && a.conflict) tag.append(el('span', CONFLICT_LABEL, 'flag'));
    const link = el('a', a.title); if (href) { link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    li.append(tag, link, el('span', [a.domain, a.date && a.date.slice(0, 10)].filter(Boolean).join(', '), 'meta'));
    if (a.owner) li.append(ownerBlock(a.owner, a.conflict));
    return li;
  }

  function column(g) {
    const col = el('section', undefined, 'cmp-col'); col.dataset.kind = g.kind;
    const h = el('h4'); h.append(el('span', undefined, 'cmp-mark'), document.createTextNode(g.label));
    col.append(h, el('p', 'ค้นจาก ' + g.outlets.join(', '), 'cmp-outlets'));
    for (const n of g.conflictNotes) { const p = el('p', undefined, 'cmp-conflict'); p.append(el('span', CONFLICT_LABEL, 'flag'), document.createTextNode(' ' + n)); col.append(p); }
    if (g.leftOutOfCheck) col.append(el('p', 'กลุ่มนี้ไม่ได้ถูกใช้ตัดสินความน่าเชื่อถือ เพราะข่าวเกี่ยวกับรัฐบาล', 'cmp-outlets'));
    if (!g.covered) { col.append(el('p', 'ไม่พบข่าวหัวข้อนี้ในเว็บของกลุ่มนี้ที่ค้นได้', 'quiet')); return col; }
    if (g.summary) col.append(el('p', g.summary, 'cmp-summary'));
    if (g.emphasis) { const p = el('p', undefined, 'cmp-emph'); p.append(el('strong', 'สิ่งที่เน้น '), document.createTextNode(g.emphasis)); col.append(p); }
    const c = g.stanceCounts;
    if (c && (c.supports || c.contradicts || c.context)) {
      const row = el('p', undefined, 'cmp-tally'); row.setAttribute('aria-label', 'จุดยืนต่อข่าวนี้');
      for (const k of ['supports', 'contradicts', 'context']) if (c[k]) { row.append(el('span', STANCE[k] + ' ' + c[k], 'tally ' + k)); }
      col.append(row);
    }
    const ul = el('ul', undefined, 'fc-list'); ul.append(...g.articles.map(articleItem)); col.append(ul);
    return col;
  }

  function points(title, items, id) {
    const box = el('section', undefined, 'cmp-pts'); box.hidden = !items.length;
    const h = el('h4', title); h.id = id;
    const ul = el('ul', undefined, 'cmp-list'); ul.setAttribute('aria-labelledby', id); ul.append(...items.map((t) => el('li', t)));
    box.append(h, ul);
    return box;
  }

  function showCompare(c, err) {
    $('#compare').hidden = !c && !err;
    const ce = $('#cmp-err'); ce.hidden = !err; ce.replaceChildren();
    if (err) {  // the fact-check above is kept; the comparison can be asked for again
      const retry = el('button', 'ลองอีกครั้ง'); retry.type = 'button'; retry.className = 'retry-btn';
      retry.addEventListener('click', () => run(lastText, lastInclude));
      ce.append('ส่วนเทียบสื่อใช้ไม่ได้ในรอบนี้: ' + err + ' ', retry);
    }
    $('#cmp-sub').hidden = !c;
    $('#groups').replaceChildren(...(c ? c.groups.map(column) : []));
    $('#points').replaceChildren(...(c ? [points('รายงานตรงกัน', c.agree, 'pt-agree'), points('รายงานต่างกัน', c.differ, 'pt-differ')] : []));
  }

  // One line per stance with the outlets named in large type. An outlet is counted once, from both readings of the search.
  const KIND = { independent: 'อิสระ', state: 'รัฐ', private: 'เอกชน' };
  const ROWS = [['supports', STANCE.supports, true], ['contradicts', STANCE.contradicts, true], ['both', 'มีทั้งสองด้าน', false],
    ['context', STANCE.context, false], ['unused', 'พบข่าว แต่ไม่ได้ใช้ตัดสิน', false]];
  function outletBoard(check, compare) {
    const outlets = new Map();
    const add = (x) => {
      const name = (x.owner && x.owner.name) || x.domain;
      if (!name) return;
      const o = outlets.get(name) || { name, kind: x.owner && x.owner.kind, stances: new Set(), conflict: false };
      if (x.stance) o.stances.add(x.stance);
      o.conflict = o.conflict || !!x.conflict;
      outlets.set(name, o);
    };
    check.sources.forEach(add);
    if (compare) compare.groups.forEach((g) => g.articles.forEach(add));
    const side = (s) => (s.has('supports') && s.has('contradicts') ? 'both' : s.has('contradicts') ? 'contradicts' : s.has('supports') ? 'supports' : s.has('context') ? 'context' : 'unused');
    const rows = [];
    for (const [key, label, always] of ROWS) {
      const list = [...outlets.values()].filter((o) => side(o.stances) === key);
      if (!list.length && !always) continue;
      const row = el('div', undefined, 'board-row ' + key + (list.length ? '' : ' empty')), dd = el('dd');
      for (const o of list) {
        const item = el('span', undefined, 'board-outlet');
        item.append(el('strong', o.name));
        if (KIND[o.kind]) item.append(el('span', KIND[o.kind], 'board-kind'));
        if (o.conflict) item.append(el('span', CONFLICT_LABEL, 'flag'));
        dd.append(item);
      }
      if (!list.length) dd.append(el('span', 'ไม่มี', 'quiet'));
      row.append(el('dt', label), dd);
      rows.push(row);
    }
    $('#board-rows').replaceChildren(...rows);
    $('#board').hidden = !outlets.size;
  }

  function show(r) {
    $('#demo-badge').hidden = !r.demo;
    showCheck(r.check);
    showCompare(r.compare, r.compareError);
    outletBoard(r.check, r.compare);
    const cav = [...r.check.caveats, ...r.check.notes, ...(r.compare ? [...r.compare.caveats, ...r.compare.notes] : [])];
    $('#caveats').replaceChildren(...[...new Set(cav)].map((t) => el('li', t))); $('#caveats').hidden = !cav.length;
    const res = $('#result'); res.hidden = false;
    res.style.animation = 'none'; void res.offsetWidth; res.style.animation = '';
    $('#verdict').focus({ preventScroll: true });
    $('#title').scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' });  // the title stays above the verdict
  }

  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let story = '';

  // <details> closes only after its content has folded away, so both directions are seen
  for (const d of document.querySelectorAll('details')) {
    const fold = d.querySelector('.fold');
    d.querySelector('summary').addEventListener('click', (e) => {
      e.preventDefault();
      if (!fold.classList.contains('open')) { d.open = true; void fold.offsetHeight; fold.classList.add('open'); return; }
      fold.classList.remove('open');
      setTimeout(() => { if (!fold.classList.contains('open')) d.open = false; }, still() ? 0 : 280);
    });
  }

  function composer(open) {
    $('#composer').classList.toggle('open', open);
    $('#edit').hidden = open || !story;
  }

  // The story the reader typed travels from the box up to the headline and becomes the page title.
  function takeTitle(text) {
    const first = text.split('\n').map((l) => l.trim()).find(Boolean) || text;
    const short = first.length > 110 ? first.slice(0, 110).trimEnd() + '…' : first;
    if (short !== story) {
      const box = $('#text'), title = $('#title'), cs = getComputedStyle(box), from = box.getBoundingClientRect();
      story = short;
      $('#result').hidden = true;
      title.textContent = short;
      title.classList.add('story');
      document.title = short + ' · PRISM';
      $('.fc-head').classList.add('has-story');
      $('#lead-fold').classList.remove('open');
      title.scrollIntoView({ behavior: 'auto', block: 'nearest' });
      const to = title.getBoundingClientRect();
      if (!still()) {
        const dx = from.left + parseFloat(cs.paddingLeft) - to.left, dy = from.top + parseFloat(cs.paddingTop) - to.top;
        const scale = parseFloat(cs.fontSize) / parseFloat(getComputedStyle(title).fontSize);
        title.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.6 }, { transform: 'none', opacity: 1 }],
          { duration: 700, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      }
    }
    composer(false);
  }

  $('#edit').addEventListener('click', () => { composer(true); setTimeout(() => $('#text').focus({ preventScroll: true }), 30); });  // wait until the box is visible again

  async function run(text, includeState) {
    lastText = text; lastInclude = !!includeState; $('#text').value = text; $('#text').dispatchEvent(new Event('input'));
    takeTitle(text);
    busy(true, 'กำลังค้นข่าวจากสื่อแต่ละกลุ่มและวิเคราะห์… ใช้เวลาราว 20 ถึง 60 วินาที');
    try {
      const d = await post('api/analyze', text, includeState ? { includeState: true } : undefined);
      busy(false);
      status(d.demo ? 'แสดงผลตัวอย่าง' : 'วิเคราะห์เสร็จแล้ว ค้นพบหน้าเว็บ ' + d.searched + ' หน้า');
      show(d);
    } catch (err) { busy(false); composer(true); status('วิเคราะห์ไม่สำเร็จ: ' + err.message, true); }
  }

  function submit(e) {
    e.preventDefault();
    const ta = $('#text'), text = ta.value.trim();
    if (text.length < cfg.minChars) { ta.setAttribute('aria-invalid', 'true'); status('ข้อความสั้นเกินไป ใส่อย่างน้อย ' + cfg.minChars + ' ตัวอักษร', true); ta.focus(); return; }
    ta.removeAttribute('aria-invalid');
    return run(text, false);
  }

  $('#text').addEventListener('input', (e) => {
    $('#count').textContent = e.target.value.length.toLocaleString('en-US') + ' / ' + cfg.maxChars.toLocaleString('en-US');
    e.target.removeAttribute('aria-invalid');
  });
  $('#form').addEventListener('submit', submit);

  loadStatus('check').then((v) => { cfg = { ...cfg, ...v }; });
}());
