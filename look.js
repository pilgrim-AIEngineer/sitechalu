// Opens the home page the way a phone does, in a real browser that Cloudflare lends us: 10 minutes a day, at no cost.
// Many new apps send only an empty frame and build the page in the visitor's browser. And only a real browser
// can see whether the edge of a phone cuts words off.
// It only looks: nothing is typed or pressed, and no request that could change something is let through.

import { WALL } from './check.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs beside the browser at Cloudflare, not in this worker, so it may use nothing from outside itself.
export async function seen(browser, url, whole = true, wall = null, stay = false) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), bare = (u) => new URL(u).hostname.replace(/^www\./, '');
  let c; try {
    c = await browser.newContext({ viewport: { width: 393, height: 780 }, isMobile: true, hasTouch: true, locale: 'en-US', serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Mobile Safari/537.36 Ewoosh-check/1.0 (+https://ewoosh.site/)' });
    // Never our own address either: a page could otherwise make the checker check itself in circles.
    await c.route('**/*', (r) => { const q = r.request(); return (/^(GET|HEAD|OPTIONS)$/.test(q.method()) && q.resourceType() !== 'media' && !/^https?:\/\/([^/]*\.)?(ewoosh\.site|sitechalu\.workers\.dev)[/:]/i.test(q.url()) ? r.continue() : r.abort()).catch(() => {}); });
    // When a second check joins this browser, the phone's size is lost without a word, and every page would seem to fit. So the page itself keeps watch.
    await c.addInitScript(() => { if (top !== window) return; const look = () => { if (screen.width !== 393) window.__resized = true; }; look(); setInterval(look, 40); });
    const page = await c.newPage(); page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const asked = new Map(); page.on('request', (r) => { if (/^(xhr|fetch)$/.test(r.resourceType())) asked.set(r, Date.now()); }); for (const e of ['requestfinished', 'requestfailed']) page.on(e, (r) => asked.delete(r));
    const a = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 12_000 }); if (!a || a.status() >= 400) return { no: `status ${a?.status()}` };
    await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {});
    // The words arrive in steps, some only when a visitor scrolls down, some only when the page's own server has answered (asked). The page is ready when
    // it has been scrolled, waits for nothing and has shown no new words for a second, at the latest after seven.
    let rolled = false; const roll = async () => { await page.evaluate(async () => { for (let y = 0; y < Math.min(document.body.scrollHeight, 8000); y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400)); }).catch(() => {}); rolled = true; }; let way;
    for (let n = -1, same = 0, end = Date.now() + 7000; Date.now() < end; await wait(350)) {
      const now = await page.evaluate(() => document.body?.innerText.trim().length ?? 0).catch(() => 0); if (now) way ??= roll(); same = now && now === n ? same + 1 : 0; n = now;
      if (same >= 3 && rolled && ![...asked.values()].some((t) => Date.now() - t < 4000)) break;
    }
    if (bare(page.url()) !== bare(url)) return { no: 'went elsewhere' };
    const first = await page.evaluate(() => ({ title: document.title, text: document.body?.innerText.trim() ?? '' })); if (wall && first.text.length < 1000 && wall.test(`${first.title}\n${first.text.slice(0, 600)}`)) return { no: 'turned away' };
    await (way ?? roll());
    // The system letters of this browser are up to a quarter wider than those of a phone, so words would seem to stick out. An Android phone shows Roboto there, and so do we.
    await page.evaluate(async () => { for (const e of document.querySelectorAll('body,body *')) { const f = getComputedStyle(e).fontFamily; if (/\bsystem-ui\b/.test(f)) e.style.setProperty('font-family', f.replace(/\bsystem-ui\b/g, 'Roboto'), 'important'); } await document.fonts.ready; });
    // How far can a finger drag the page sideways? Measured twice, because something may still be moving in.
    const slide = () => page.evaluate(async () => { const y = scrollY; scrollTo(1e5, y); await new Promise((r) => setTimeout(r, 350)); const by = Math.round(scrollX + innerWidth - visualViewport.width); scrollTo(0, y); return by; });
    let by = await slide(); if (by > 8) { await wait(1200); by = Math.min(by, await slide()); }
    if (await page.evaluate(() => screen.width !== 393 || window.__resized !== undefined)) by = null;
    // Then: does the edge cut through words or buttons, or is there only an empty strip? It measures the letters themselves,
    // and leaves out whatever a parent hides or scrolls on its own.
    const cut = by === null || by <= 8 ? [] : await page.evaluate(() => {
      const W = visualViewport.width, out = [], shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), short = (s) => s.replace(/\s+/g, ' ').trim();
      const over = (r, e) => { let { left, right } = r; for (let q = e; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).overflowX !== 'visible') { const b = q.getBoundingClientRect(); left = Math.max(left, b.left); right = Math.min(right, b.right); } return right > left && right > W + 3; };
      // A button counts by what is drawn there: its colour, its frame or a picture in it. The box of a link is often far wider than anything a visitor sees.
      const clear = (c) => /^transparent$|^rgba\(.*, 0\)$|\/ 0\)$/.test(c), drawn = (e) => { const s = getComputedStyle(e); return !clear(s.backgroundColor) || s.backgroundImage !== 'none' || (parseFloat(s.borderRightWidth) > 0 && !clear(s.borderRightColor)) || [...e.querySelectorAll('img,svg,canvas,video')].some((x) => shown(x) && over(x.getBoundingClientRect(), x.parentElement)); };
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), box = document.createRange();
      for (let t; (t = walk.nextNode());) { const s = short(t.textContent), e = t.parentElement; if (s.length < 2 || !e || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName) || !shown(e)) continue; box.selectNodeContents(t); const r = [...box.getClientRects()].find((r) => r.width > 1 && r.height > 1 && over(r, e)); if (r) out.push({ words: true, name: s, at: t, half: r.left < W - 4 }); }
      for (const e of document.body.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button]')) { const r = e.getBoundingClientRect(); if (r.width >= 8 && r.height >= 8 && shown(e) && over(r, e.parentElement) && drawn(e)) out.push({ words: false, name: short(e.innerText || e.getAttribute('aria-label') || e.placeholder || e.title || ''), at: e, half: r.left < W - 4 }); }
      // The one that the answer will name comes first, best one of which half can still be seen. The picture is taken where it stands.
      const of = out.some((x) => x.words) ? out.filter((x) => x.words) : out, good = of.filter((x) => x.name.length > 2 && x.name.length <= 40 && /^[\p{L}\p{N}]/u.test(x.name)), one = good.find((x) => x.half) ?? good[0] ?? of.find((x) => x.name) ?? of[0]; window.__cut = one?.at;
      return [...new Set([one, ...out])].filter(Boolean).slice(0, 20).map((x) => ({ words: x.words, name: x.name.slice(0, 80) }));
    });
    // Two pictures, both of exactly what a phone shows. The first: the top of the page, or the place where the edge cuts something off.
    // The second, if the page can be dragged sideways: the strip that comes into view then. A page that cannot be pictured in time is no reason to lose the rest.
    const pic = by === null ? null : await (async () => {
      const take = async (clip) => (await page.screenshot({ type: 'jpeg', quality: 60, timeout: 5000, ...(clip && { clip }) })).toString('base64');
      const box = await page.evaluate(async () => {
        const at = window.__cut, v = visualViewport, range = document.createRange(), where = () => { if (at.nodeType === 1) return at.getBoundingClientRect(); range.selectNodeContents(at); const all = [...range.getClientRects()]; return all.find((r) => r.right > v.width + 3 && r.left < v.width - 4) ?? all.reduce((a, b) => (b.right > a.right ? b : a)); };
        // Moves the screen just as far as needed to see a point of the page, like a finger does. What is fixed to the screen moves along rightly only this way.
        window.__show = (x, y) => { const e = document.createElement('i'); e.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:1px;height:1px`; document.documentElement.append(e); e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); e.remove(); };
        scrollTo({ left: 0, top: at ? Math.max(0, scrollY + where().top - 280) : 0, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 400)); if (!at?.isConnected) return null;
        if (where().bottom > v.offsetTop + v.height) window.__show(0, scrollY + where().bottom + 8);
        const b = where(); return b.width ? [b.left - v.offsetLeft, b.top - v.offsetTop, b.width, b.height].map(Math.round) : null;
      });
      const jpg = await take(), beyond = by > 8 ? await page.evaluate((to) => { const from = visualViewport.pageLeft; window.__show(392 + to, visualViewport.pageTop + 390); return Math.round(visualViewport.pageLeft - from); }, Math.min(by, 200)) : 0;
      return { jpg, box, beyond, side: beyond > 0 ? await take({ x: 393 - beyond, y: 0, width: beyond, height: 780 }) : '' };
    })().catch(() => null);
    // Does it ask for an email address or phone number without one word about what happens to it? Every hint counts, hidden or not,
    // and so does any link behind which such a word may stand. Rather silent than unfair, so other languages than English are left out.
    const silent = await page.evaluate(() => {
      const asks = [...document.querySelectorAll('input:not([type=hidden],[type=search],[type=checkbox],[type=radio]),textarea')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && (/^(email|tel)$/.test(e.type) || /e-?mail|\btel\b|phone|whatsapp/i.test(`${e.name} ${e.placeholder} ${e.autocomplete} ${e.getAttribute('aria-label') ?? ''}`)); });
      const text = document.body.innerText, english = (text.match(/\b(the|and|your|you|for|with|to)\b/gi) ?? []).length;
      if (!asks || english < 4 || english / (text.match(/[\p{L}']+/gu) ?? []).length < 0.035) return false;
      if ([...document.querySelectorAll('a[href]')].some((a) => /privacy|terms|legal|polic(y|ies)|data.?protection|gdpr|faq|imprint|impressum|datenschutz|confiden/i.test(`${a.getAttribute('href')} ${a.textContent}`))) return false;
      // Everything that is a piece of its own ends with a mark, so that a label and a button beside it are not read as one sentence.
      const all = document.body.cloneNode(true); all.querySelectorAll('script,style,noscript,svg').forEach((e) => e.remove()); all.querySelectorAll('p,li,div,td,h1,h2,h3,h4,h5,br,button,label,option,summary').forEach((e) => e.append('\u0001'));
      const says = /(your|my|user|personal|customer|health|private|all|any|collect\w*|stor\w+|this|the) (\w+ )?(data|details|information|info|emails?|e-mail address|email address|number|photos)|we (will )?(never|don.t|do not|only|just|won.t) (\w+ )?(sell|share|store|keep|save|use|pass|give|collect|track|read|see)|not (be )?(shared|sold|stored|sent|saved|given)|privacy|gdpr|dpdp|hipaa|ccpa|third[- ]part|encrypt/i;
      // Which mails will come, or what to type, is no word about what happens to the address.
      const other = /\bspam\b|unsubscribe|^(please )?(enter|type|use|add|provide|forgot|reset|confirm|verify|check) |(send|email|mail|text) you (a |an |the |your )?\w* ?(link|code|email|password|instructions)|^(your |the )?(email|e-mail|phone|details|information)( address| number)?\s?[:*]?$/i;
      return !all.textContent.replace(/\s+/g, ' ').split(/\u0001|(?<=[.!?]) /).map((l) => l.trim()).some((l) => l.length > 5 && says.test(l) && (/privacy|never (\w+ )?(sell|share|give|pass)|(sell|share|store|keep|save|pass)|(shared|sold|stored|saved)/i.test(l) || !other.test(l)));
    });
    // The finished page without its programs, drawings and styles, and only if it is needed: words, links and details are read from it.
    const { words, foot, html } = await page.evaluate((whole) => { const all = document.body?.innerText ?? '', words = all.trim().length, foot = (all.match(/[^\n]{0,20}(?:©|\(c\)|copyright)[^\n]{0,80}/gi) ?? []).slice(-8).join('\n'); if (!whole) return { words, foot, html: '' }; const d = document.documentElement.cloneNode(true); d.querySelectorAll('script:not([type="application/ld+json"]),style,svg,noscript,template,iframe').forEach((e) => e.remove()); return { words, foot, html: d.outerHTML.slice(0, 400_000) }; }, whole);
    return { by, cut, pic, silent, words, foot, html };
  } catch (e) { return { no: String(e?.message).split('\n')[0].slice(0, 80) }; } finally {
    // Others may still be looking at their pages in this browser. Only the last one closes it, unless the queue (eyes.js) looks after that.
    try { await c?.close(); if (!stay) { const all = await (await browser.newBrowserCDPSession()).send('Target.getTargets'); if (all.targetInfos.filter((t) => t.type === 'page').length < 2) await browser.close(); } } catch { await browser.close().catch(() => {}); }
  }
}

// What runs at Cloudflare: one page or several side by side, each on a phone of its own. A slow page does not hold up the others for long.
export const program = (jobs, stay = true) => `async ({ browser }) => { const seen = ${seen}, late = () => new Promise((r) => setTimeout(() => r({ no: 'slow' }), ${jobs.length > 1 ? 16_000 : 35_000})); return Promise.all(${JSON.stringify(jobs.map((j) => [j.url, !!j.must]))}.map(([url, must]) => Promise.race([seen(browser, url, must, ${WALL}, ${stay}), late()]))); }`;

// Gives null when there was no browser for us or the website turned it away. The check then says what it could not see. tell.day: used up until tomorrow.
export async function look(url, eyes, must = false, { queue = null, tell = {} } = {}) {
  if (!eyes?.script) return null; const no = (why) => { if (why === 'day') tell.day = true; console.warn('not seen:', why); return null; };
  // Everybody goes through one queue (eyes.js), which has the reasons for it.
  if (queue) try { const got = await Promise.race([queue({ url, must }), wait(75_000).then(() => ({ no: 'no answer from the queue' }))]); return got.no === undefined ? got : no(got.no); } catch (e) { console.warn('no queue:', e?.message); }
  // Only if the queue does not answer: a browser for this page alone, or the one that is open already. The words of a shared page are right, but its phone size
  // is not: by is null then, and the check says that it did not see the page on a phone.
  const code = `async (a) => (await (${program([{ url, must }], false)})(a))[0]`, end = Date.now() + (must ? 20_000 : 5000);
  try {
    for (;;) {
      const now = await eyes.limits(), open = now.activeSessions.map((s) => s.sessionId ?? s.id ?? s), mine = open[Math.floor(Math.random() * open.length)];
      if (now.usedBrowserTimeSeconds > (must ? 595 : 450)) return no('day');
      if (mine || now.allowedBrowserAcquisitions > 0) {
        const r = await eyes.script(code, { library: 'playwright', timeout: 40_000, ...(mine ? { sessionId: mine } : { keepAlive: 10_000 }) }), got = r.ok ? (await r.json()).result : null;
        if (got && got.no === undefined) return got;
        // 404, 410 or "closed": the others were done and closed it. 429: somebody was faster. Both are worth another try.
        if (got ? !/closed/i.test(got.no) : ![404, 410, 429].includes(r.status)) return no(got?.no ?? r.status);
      }
      if (Date.now() > end) return no('busy'); await wait(Math.min(Math.max(now.timeUntilNextAllowedBrowserAcquisition, 500), 2500));
    }
  } catch (e) { return no(e?.message); }
}
