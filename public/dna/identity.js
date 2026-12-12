// The Identity tab below Sound & positioning: Emotion & narrative, Cultural identity, Visual identity, Persona & voice.
// Built from the artist's identity profile (data/kb/identity), where every item cites the stored facts behind it, and
// from genuine imagery of the artist (Commons photos, frames from their own channel, release artwork; links only).
// Nothing is shown without evidence: a section with nothing supported shows the open research question instead.
// Evidence and provenance stay in the card that opens on click; the tiles themselves carry no badges.
import { h, icon } from '../app.js';

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const BASIS = { sourced: 'Sourced', measured: 'Measured', label: 'From the label', inferred: 'Our reading', hypothesis: 'Hypothesis' };
const PAL = [14, 345, 280, 172, 145, 215];

// subject-aware cropping: where the subject of a photo sits, so a cover crop keeps faces in frame. Uses the browser's face
// detector where there is one; otherwise a small saliency map (skin-like tones and detail, weighted towards the upper
// part of the frame, where faces usually are) and its centre of mass. Sets the image's object-position.
const FD = typeof window !== 'undefined' && 'FaceDetector' in window ? (() => { try { return new window.FaceDetector({ fastMode: true }); } catch { return null; } })() : null;
async function focus(img) {
  // read a CORS copy of the image (the one on screen stays a plain load, so a host without CORS still shows it)
  const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.src = img.src;
  await new Promise(r => { im.onload = r; im.onerror = r; });
  if (!im.naturalWidth) return;
  const set = (x, y) => { img.style.objectPosition = `${Math.round(Math.min(100, Math.max(0, x * 100)))}% ${Math.round(Math.min(100, Math.max(0, y * 100)))}%`; };
  if (FD) try { const fs = await FD.detect(im); if (fs.length) { const b = fs.reduce((a, f) => a.width * a.height > f.boundingBox.width * f.boundingBox.height ? a : f.boundingBox, fs[0].boundingBox);
    return set((b.x + b.width / 2) / im.naturalWidth, (b.y + b.height / 2) / im.naturalHeight); } } catch {}
  try {
    const W = 40, H = Math.max(8, Math.round(40 * im.naturalHeight / im.naturalWidth)), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0, W, H); const D = x.getImageData(0, 0, W, H).data, L = new Float32Array(W * H), S = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) { const r = D[i * 4], g = D[i * 4 + 1], b = D[i * 4 + 2]; L[i] = .3 * r + .59 * g + .11 * b;
      const y = .299 * r + .587 * g + .114 * b, cb = 128 - .169 * r - .331 * g + .5 * b, cr = 128 + .5 * r - .419 * g - .081 * b;
      S[i] = y > 45 && cb > 77 && cb < 127 && cr > 133 && cr < 173 ? 1 : 0; }
    let sx = 0, sy = 0, sw = 0;
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i, e = Math.abs(L[k - 1] - L[k + 1]) + Math.abs(L[k - W] - L[k + W]);
      const w = (S[k] * 3 + Math.min(1, e / 60)) * (1.3 - .6 * j / H) * (1 - .5 * Math.abs(i / W - .5)); if (w <= .4) continue; sx += w * i / W; sy += w * j / H; sw += w; }
    if (sw > 0) set(sx / sw, Math.max(0, sy / sw - .05));
  } catch {}
}
const crop = el => { const i = el.querySelector('img'); if (i) focus(i); return el; };
// A palette from images, by perceptual clustering in OKLab: letterboxing and black margins are cut off first, pixels are
// clustered (k-means), perceptually close clusters merged, and the result keeps the dominant colours plus distinctive
// accents, with at most two neutrals so dark backgrounds don't take over. Colours are as found: nothing is saturated.
const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, gam = c => 255 * (c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055);
const toLab = (r, g, b) => { r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const toHex = ([L, a, b]) => { const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map(v => Math.round(Math.min(255, Math.max(0, gam(Math.min(1, Math.max(0, v)))))).toString(16).padStart(2, '0')).join(''); };
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
function pixels(src, k) {
  return new Promise(ok => { const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
    im.onload = () => { try {
      const W = 64, H = Math.max(16, Math.round(64 * im.naturalHeight / im.naturalWidth)), c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0, W, H); const D = x.getImageData(0, 0, W, H).data, Y = i => (.3 * D[i] + .59 * D[i + 1] + .11 * D[i + 2]) / 255;
      // trim rows and columns at the edges that are nearly black and flat (letterboxing, pillarboxing, margins)
      const dark = (n, f) => { let s = 0, s2 = 0; for (let j = 0; j < n; j++) { const y = Y(f(j)); s += y; s2 += y * y; } const m = s / n; return m < .07 && s2 / n - m * m < .002; };
      let t = 0, b = H, l = 0, r = W;
      while (t < H / 3 && dark(W, j => (t * W + j) * 4)) t++; while (b > H * 2 / 3 && dark(W, j => ((b - 1) * W + j) * 4)) b--;
      while (l < W / 3 && dark(H, j => (j * W + l) * 4)) l++; while (r > W * 2 / 3 && dark(H, j => (j * W + r - 1) * 4)) r--;
      const out = []; for (let j = t; j < b; j++) for (let i = l; i < r; i++) { const p = (j * W + i) * 4; out.push({ lab: toLab(D[p], D[p + 1], D[p + 2]), from: k }); }
      ok(out); } catch { ok([]); } };
    im.onerror = () => ok([]); im.src = src; });
}
async function oklabPalette(srcs) {
  const px = (await Promise.all(srcs.map(pixels))).flat(); if (px.length < 50) return [];
  // k-means++ style seeding by spreading, then a few iterations
  const K = 10, cs = [px[0].lab]; while (cs.length < K) { let best = null, bd = -1; for (let i = 0; i < px.length; i += 7) { const d = Math.min(...cs.map(c => dist(c, px[i].lab))); if (d > bd) { bd = d; best = px[i].lab; } } cs.push(best); }
  let g; for (let it = 0; it < 10; it++) { g = cs.map(() => ({ s: [0, 0, 0], n: 0, from: {} }));
    for (const p of px) { let k = 0, kd = 9; cs.forEach((c, j) => { const d = dist(c, p.lab); if (d < kd) { kd = d; k = j; } }); const q = g[k]; q.s[0] += p.lab[0]; q.s[1] += p.lab[1]; q.s[2] += p.lab[2]; q.n++; q.from[p.from] = (q.from[p.from] || 0) + 1; }
    g.forEach((q, j) => { if (q.n) cs[j] = q.s.map(v => v / q.n); }); }
  let cl = g.map((q, j) => ({ lab: cs[j], n: q.n, from: q.from })).filter(c => c.n);
  // merge perceptually close clusters (ΔE in OKLab under .08)
  cl.sort((a, b) => b.n - a.n); const m = [];
  for (const c of cl) { const t = m.find(x => dist(x.lab, c.lab) < .08); if (t) { const n = t.n + c.n; t.lab = t.lab.map((v, i) => (v * t.n + c.lab[i] * c.n) / n); t.n = n; for (const f in c.from) t.from[f] = (t.from[f] || 0) + c.from[f]; } else m.push({ ...c, from: { ...c.from } }); }
  const total = px.length, chroma = c => Math.hypot(c.lab[1], c.lab[2]);
  const neutral = m.filter(c => chroma(c) < .035).slice(0, 2), accent = m.filter(c => chroma(c) >= .035 && c.n / total > .012).sort((a, b) => b.n * (.4 + chroma(b) * 6) - a.n * (.4 + chroma(a) * 6));
  // skin tones show up in most photos of people but are not a colour choice: keep at most one
  const hue = c => (Math.atan2(c.lab[2], c.lab[1]) * 180 / Math.PI + 360) % 360, skin = c => hue(c) > 25 && hue(c) < 85 && chroma(c) < .13 && c.lab[0] > .4 && c.lab[0] < .88;
  const acc = accent.filter((c, i, l) => !skin(c) || l.findIndex(skin) === i);
  const pick = [...neutral.filter(c => c.n / total > .05), ...acc].slice(0, 6);
  if (pick.length < 4) pick.push(...m.filter(c => !pick.includes(c)).slice(0, 4 - pick.length));
  return pick.sort((a, b) => b.lab[0] - a.lab[0]).map(c => ({ hex: toHex(c.lab), share: c.n / total, from: +Object.entries(c.from).sort((a, b) => b[1] - a[1])[0][0] }));
}


// the facts behind an item, for its card: quote or statement, where it comes from, when, and how we know it
const evidence = l => () => l?.length ? h('div.so-sec.id-ev', null, h('h6', null, 'Evidence'), h('ul', null, l.slice(0, 4).map(e => h('li', null,
  h('span', null, e.quote ? `“${e.quote}”` : e.text),
  h('small', null, [BASIS[e.basis] || e.basis, e.period, e.source?.url ? null : e.source?.title].filter(Boolean).join(' · '), e.source?.url ? [' · ', h('a', { href: e.source.url, target: '_blank', rel: 'noopener noreferrer' }, host(e.source.url))] : ''))),
  l.length > 4 ? h('small.id-more', null, `${l.length - 4} more in the knowledge base`) : '')) : '';
const join = (...fs) => () => h('div', null, fs.map(f => f?.()));

export function identityTiles(d, U) {
  const { obj, pic, palette } = U, s = d.identity, A = d.name;
  if (!s) return [];
  const gap = (sec, title) => {
    const qs = (s.gaps || []).filter(g => g.section === sec);
    const el = h('p.id-gap', null, icon('find'), 'Not enough evidence yet');
    return obj(el, { name: title, kind: 'Research gap', why: qs.length ? 'What we would need to know:' : 'The stored facts don’t support this yet.', sections: qs.map((g, i) => [`Question ${i + 1}`, g.question]), research: true,
      note: `${A} · research gap: ${title}. ${qs.map(g => g.question).join(' ')}`, ask: `Research ${A}'s ${title.toLowerCase()}: ${qs.map(g => g.question).join(' ') || 'what is publicly documented?'}` });
  };
  const section = (cls, title, ...body) => h('section.sp-t.sp-still.id-t.' + cls, null, h('header', null, h('h4', null, title)), ...body);

  // ---- Emotion & narrative: emotion words sized by how many facts support them, then photographic narrative tiles
  const em = s.emotions || [], max = Math.max(1, ...em.map(e => e.support)), lead = em.filter((e, i) => i < 2 && e.support >= max * .6), rest = em.slice(lead.length, 6);
  const word = (e, big) => obj(h('span.id-w', { style: `--s:${(e.support / max).toFixed(2)}` }, e.word), { name: e.word, kind: `Emotion · ${e.support} supporting fact${e.support > 1 ? 's' : ''}`, why: e.meaning,
    songs: e.songs.map(t => [A, t]), songsTitle: 'Songs that carry it', extra: evidence(e.evidence), wide: true,
    note: `${A} · emotion: ${e.word}. ${e.meaning}`, ask: `For ${A}: how can short-form content and creator briefs carry "${e.word}"? ${e.meaning}` });
  const sep = () => h('i.id-dot', { 'aria-hidden': 'true' });
  const words = em.length ? h('div.id-em', null,
    h('div.id-lead', null, lead.flatMap((e, i) => i ? [sep(), word(e, true)] : [word(e, true)])),
    rest.length ? h('div.id-rest', null, rest.flatMap((e, i) => i ? [sep(), word(e)] : [word(e)])) : '') : gap('emotions', 'Emotions');
  const nar = (n, i) => {
    const im = h('div.id-ni', { style: `--g:${PAL[(i + 2) % 6]}` }), o = { name: n.title, kind: 'Narrative', why: n.description, songs: n.songs.map(t => [A, t]), songsTitle: 'Songs that tell it', extra: evidence(n.evidence), wide: true,
      note: `${A} · narrative: ${n.title}. ${n.description}`, ask: `For ${A}: what content formats and creator ideas would let audiences retell the "${n.title}" narrative themselves? ${n.description}` };
    if (n.photo) pic(n.photo).then(p => { if (!p) return; im.append(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
    return obj(h('div.id-n', null, im, h('b', null, n.title)), o);
  };
  const narratives = s.narratives?.length ? h('div.id-ns', { style: `--n:${Math.min(4, s.narratives.length)}` }, s.narratives.slice(0, 4).map(nar)) : gap('narratives', 'Narratives');
  const emotion = section('id-emo', 'Emotion & narrative', words, h('h5.id-h', null, 'Narratives'), narratives);

  // ---- Cultural identity: cultural worlds as gradient tiles, as the genre tiles
  const world = (c, i) => obj(h('div.so-gb.id-cw' + (c.status === 'opportunity' ? '.opp' : ''), { style: `--g:${PAL[(i % 5) + 1]}` }, h('b', null, c.name), h('small', null, c.description)), {
    name: c.name, kind: c.status === 'established' ? 'Cultural world · established' : 'Cultural world · an opportunity, not yet established', why: c.description, wide: true,
    sections: [['Communities', c.communities.join(' · ')], ['Cultural codes', c.codes.join(' · ')], ['References', c.references.join(' · ')], ['Creators', c.creators.join(' · ')], ['Marketing opportunity', c.opportunity]],
    extra: evidence(c.evidence), research: c.status === 'opportunity',
    note: `${A} · cultural world: ${c.name} (${c.status}). ${c.description} ${c.opportunity}`, ask: `For ${A}: which communities, creators and cultural codes in "${c.name}" should a campaign work with, and how? ${c.opportunity}` });
  const cultural = section('id-cul', 'Cultural identity', s.cultural?.length ? h('div.id-cws', null, s.cultural.slice(0, 4).map(world)) : gap('cultural', 'Cultural identity'));

  // ---- Visual identity: a moodboard of the era's imagery (curated by the visual research: clean, distinct images that
  // support the characteristics), a palette taken from those images, then the characteristics of the era, one per aspect.
  // With more than one researched era, the era label is a quiet selector.
  const V = s.visual || {}, eras = (V.eras || []).map((e, i, l) => ({ ...e, id: e.id || 'e' + i, label: e.label || e.years, current: e.current ?? (V.mosaic ? false : i === l.length - 1) })), traits = V.traits || [], ASP = { styling: 'Styling', cinematography: 'Cinematography', environments: 'Environments', attitude: 'Visual attitude' };
  const mosaic = h('div.id-mo'), pals = h('div.id-pals'), vts = h('div.id-vts');
  let era = (eras.find(e => e.current) || eras.at(-1))?.id, fallback = [];
  const img = x => {
    const el = crop(h('div.id-mi', null, h('img', { alt: x.title || '', referrerPolicy: 'no-referrer', src: x.src, loading: 'lazy' })));
    return obj(el, { name: x.title, kind: [x.kind, x.year].filter(Boolean).join(' · '), img: x.src, credit: x.credit ? { credit: x.credit, page: x.url } : null, wide: true, why: x.note || x.why || '',
      extra: x.url ? () => h('p.so-cr', null, h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open the original')) : null,
      note: `${A} · visual reference: ${x.title} (${x.kind}${x.year ? ', ' + x.year : ''}). ${x.note || ''} ${x.url || x.src}`, ask: `For ${A}: what does this ${String(x.kind).toLowerCase()} ("${x.title}") tell a content creator about styling, framing and attitude?` });
  };
  const BAS = { observed: 'Observed in the material', inferred: 'Our reading of one image and a source' }, CTX = { official: 'Official artistic identity', social: 'Casual social presence', both: 'Official work and casual social content' };
  const seen = t => () => t.images?.length || t.sources?.length ? h('div.so-sec', null, h('h6', null, 'Seen in'),
    t.images?.length ? h('div.id-refs', null, t.images.slice(0, 4).map(x => h('a', { href: x.url || x.src, target: '_blank', rel: 'noopener noreferrer', title: [x.title, x.year, x.note].filter(Boolean).join(' · ') }, h('img', { alt: x.title || '', referrerPolicy: 'no-referrer', src: x.src })))) : '',
    t.sources?.length ? h('ul.id-srcs', null, t.sources.slice(0, 3).map(n => h('li', null, h('span', null, n.quote ? `“${n.quote}”` : n.text), h('small', null, [n.date, ' · ', h('a', { href: n.url, target: '_blank', rel: 'noopener noreferrer' }, host(n.url))])))) : '') : '';
  const aspect = (k, l) => { if (!l.length) return ''; const t = l[0];
    return obj(h('div.id-vt', null, h('small', null, ASP[k]), h('b', null, t.label), t.descriptors?.length ? h('span', null, t.descriptors.join(' · ')) : ''), {
      name: ASP[k] + ': ' + t.label, kind: 'Visual identity · ' + (t.era === 'all' ? 'across eras' : (eras.find(e => e.id === t.era)?.years || 'current era')), why: t.text, wide: true,
      sections: [...l.slice(1).map(x => [x.label, x.text]), ['Marketing use', t.use], ['Context', CTX[t.context] || ''], ['Basis', (BAS[t.basis] || t.basis || '') + (t.observed ? ` · material from ${t.observed}` : '') + '. Not a brand rule until the label confirms it.'], ...(t.contradicts ? [['Against it', t.contradicts]] : [])].filter(x => x[1]),
      extra: join(seen(t), evidence(t.evidence)),
      note: `${A} · visual identity, ${ASP[k].toLowerCase()} (${t.basis || 'inferred'}, not binding): ${l.map(x => x.label + (x.descriptors?.length ? ' (' + x.descriptors.join(', ') + ')' : '') + ': ' + x.text).join(' ')} ${t.use || ''}`,
      ask: `For ${A}: brief a creator on the ${ASP[k].toLowerCase()}: ${l.map(x => x.label + ': ' + x.text).join(' ')}` }); };
  // the palette: perceptual clustering (OKLab) of the moodboard's pixels, letterboxing and black margins left out,
  // similar colours merged, at most two neutrals; each swatch knows which image it comes from most
  const showPalette = shown => oklabPalette(shown.map(x => x.src)).then(sw => {
    if (!sw.length) { pals.replaceChildren(); return; }
    pals.replaceChildren(h('small', null, 'Palette'), h('div', null, sw.map(c => { const cell = mosaic.children[c.from];
      const b = h('button', { style: `background:${c.hex}`, title: 'Copy ' + c.hex, ariaLabel: 'Copy colour ' + c.hex, onpointerenter: () => cell?.classList.add('lit'), onpointerleave: () => cell?.classList.remove('lit'),
        onclick: e => { e.stopPropagation(); navigator.clipboard?.writeText(c.hex); b.dataset.c = 'Copied ' + c.hex; setTimeout(() => delete b.dataset.c, 1200); } }); return b; })));
  });
  const render = () => {
    const shown = (era && V.mosaic?.[era]?.length ? V.mosaic[era] : fallback).slice(0, 5), n = Math.min(5, shown.length);
    mosaic.className = 'id-mo n' + n; mosaic.replaceChildren(...shown.slice(0, n).map(img)); showPalette(shown.slice(0, n));
    const mine = traits.filter(t => !t.era || t.era === 'all' || t.era === era).sort((x, y) => Number(x.era !== era) - Number(y.era !== era)); // the era's own first
    vts.replaceChildren(...(mine.length ? Object.keys(ASP).map(k => aspect(k, mine.filter(t => t.aspect === k))) : [gap('visual', 'Visual identity')]));
  };
  const cur = eras.find(e => e.id === era);
  // the era selector: a quiet label that opens a small menu of the researched eras, newest first
  const eraName = e => (e.current ? 'Current era' : e.label) + ' · ' + e.years;
  let sel = cur ? h('small.id-era', null, 'Current era · ' + cur.years) : '';
  if (eras.length > 1) {
    const btn = h('button.id-era', { type: 'button', ariaHaspopup: 'listbox', ariaExpanded: 'false' }, h('span', null, eraName(cur)), icon('chev'));
    const menu = h('div.id-era-m', { role: 'listbox', hidden: true });
    const close = () => { menu.hidden = true; btn.ariaExpanded = 'false'; document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true); };
    const away = e => { if (!sel.contains(e.target)) close(); }, esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); btn.focus(); } };
    const fill = () => menu.replaceChildren(...eras.slice().reverse().map(e => h('button', { type: 'button', role: 'option', ariaSelected: String(e.id === era), className: e.id === era ? 'on' : '',
      onclick: ev => { ev.stopPropagation(); era = e.id; btn.firstChild.textContent = eraName(e); close(); render(); } }, h('b', null, eraName(e)), h('small', null, e.look))));
    btn.onclick = e => { e.stopPropagation(); if (!menu.hidden) return close(); fill(); menu.hidden = false; btn.ariaExpanded = 'true'; document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc, true); };
    sel = h('div.id-era-w', { onpointerdown: e => e.stopPropagation() }, btn, menu);
  }
  const visual = h('section.sp-t.sp-still.id-t.id-vis', null, h('header', null, h('h4', null, 'Visual identity'), sel), mosaic, pals, vts);
  render();

  // ---- Persona & voice: a candid photo and the voice in three words, four communication behaviours, then references:
  // real sources where the artist communicates, each with a short editorial title and what it demonstrates
  const P = s.persona || {}, ph = h('div.id-pp'), pt = P.traits || [], cref = h('div.id-crs');
  const TL = { tone: ['Tone', 'Tone of voice', 25], humor: ['Humor', 'Humor', 290], presence: ['Presence', 'On-camera presence', 200], relationship: ['Fans', 'Audience relationship', 150] };
  const links = l => l?.length ? () => h('div.so-sec', null, h('h6', null, 'Sources'), h('ul.id-srcs', null, l.slice(0, 4).map(u => { const r = (P.sources || []).find(x => x.url === u);
    return h('li', null, h('span', null, r?.sourceTitle || host(u)), h('small', null, [r?.date, r?.kind].filter(Boolean).join(' · '), ' · ', h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, host(u)))); }))) : null;
  const ptile = p => obj(h('div.id-pt', { style: `--g:${TL[p.aspect][2]}` }, h('small', null, TL[p.aspect][0]), h('b', null, p.label)), {
    name: TL[p.aspect][1] + ': ' + p.label, kind: 'Persona & voice' + (p.basis ? ' · ' + (p.basis === 'observed' ? 'observed in several sources' : 'our reading') : ''), why: p.text, wide: true,
    sections: [['Write it like this', p.write.join(' · ')], ...(p.contradicts ? [['Against it', p.contradicts]] : [])], extra: join(links(p.refs), evidence(p.evidence)),
    note: `${A} · persona & voice (${TL[p.aspect][1].toLowerCase()}, ${p.basis || 'inferred'}, not binding): ${p.label}. ${p.text} ${p.write.join(' ')}`, ask: `For ${A}: draft three captions and a short script outline in the artist's ${TL[p.aspect][1].toLowerCase()} (${p.label}): ${p.text}` });
  const pw = P.words || [];
  const yt = u => /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(u || '')?.[1];
  const at = (u, t) => { const m = /^(\d+):(\d\d)$/.exec(t || ''); if (!m) return u; const sec = +m[1] * 60 + +m[2]; return yt(u) ? `https://www.youtube.com/watch?v=${yt(u)}&t=${sec}s` : u; };
  const ref = r => {
    const quotes = (r.quotes || []).filter(q => q.verified !== false), url = at(r.url, r.timestamp);
    const th = h('div.id-crt', { style: `--g:${{ promotional: 25, conversational: 200, performance: 290 }[r.context] ?? 215}` }, r.thumb ? h('img', { alt: '', referrerPolicy: 'no-referrer', src: r.thumb, loading: 'lazy' }) : icon(/post|social/i.test(r.kind) ? 'people' : 'doc'));
    return obj(h('div.id-cr', null, th, h('span', null, h('b', null, r.title), h('small', null, `${r.kind} · ${r.demonstrates}`)), icon('chev')), {
      name: r.title, kind: [r.kind, r.date, r.language].filter(Boolean).join(' · '), img: r.thumb, wide: true, why: r.demonstrates,
      sections: [['Original title', r.sourceTitle], ['What it shows', (r.observed || []).join(' · ')]].filter(x => x[1]),
      extra: () => h('div', null, quotes.length ? h('div.so-sec.id-ev', null, h('h6', null, 'In their words'), h('ul', null, quotes.slice(0, 3).map(q => h('li', null, h('span', null, `“${q.text}”`), q.english ? h('small', null, q.english) : '')))) : '',
        h('p.so-cr', null, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, r.timestamp ? 'Open at ' + r.timestamp : 'Open the source'), ' · ' + host(r.url) + (r.checked ? ' · ' + r.checked : ''))),
      note: `${A} · communication reference: ${r.title}, ${r.demonstrates} (${r.kind}, ${r.date || 'undated'}; ${url}). ${quotes[0] ? '"' + quotes[0].text + '"' : ''}`, ask: `For ${A}: what can captions, scripts and artist-led concepts take from how they communicate in "${r.sourceTitle}" (${url})? ${(r.observed || []).join(' ')}` });
  };
  const guide = () => h('div', null,
    P.modes && Object.values(P.modes).some(Boolean) ? h('div.so-sec', null, h('h6', null, 'By context'), h('ul.id-srcs', null, [['Promotional', P.modes.promotional], ['Conversational', P.modes.conversational], ['Performance', P.modes.performance]].filter(x => x[1]).map(([k, v]) => h('li', null, h('small', null, k), h('span', null, v))))) : '',
    P.languages?.length ? h('div.so-sec', null, h('h6', null, 'Languages'), h('ul.id-srcs', null, P.languages.map(l => h('li', null, h('small', null, l.language), h('span', null, l.contexts))))) : '',
    P.expressions?.length ? h('div.so-sec', null, h('h6', null, 'Recurring expressions'), h('ul.id-srcs', null, P.expressions.map(x => h('li', null, h('span', null, `“${x.text}”`), h('small', null, x.meaning))))) : '');
  const refsList = (P.references || []).slice(0, 3);
  const persona = h('section.sp-t.sp-still.id-t.id-per', null, h('header', null, h('h4', null, 'Persona & voice')),
    pw.length ? h('div.id-ph', null, ph, obj(h('div.id-pw', null, pw.map((w, i) => h('span', { style: `--i:${i}` }, w.replace(/\.$/, '') + '.'))), { name: pw.join(', '), kind: 'Public voice', why: P.summary, wide: true,
      extra: guide, note: `${A} · public voice: ${pw.join(', ')}. ${P.summary} ${P.modes ? Object.entries(P.modes).filter(x => x[1]).map(([k, v]) => k + ': ' + v).join(' ') : ''}`, ask: `For ${A}: write a voice guide for captions and creator briefs. ${P.summary}` })) : '',
    pt.length ? h('div.id-pts', null, pt.map(ptile)) : gap('persona', 'Persona & voice'),
    refsList.length ? h('div.id-crw', null, h('h5.id-h', null, 'Communication references'), cref) : '');
  cref.replaceChildren(...refsList.map(ref));

  fetch('/api/dna/visuals?a=' + encodeURIComponent(d.id)).then(r => r.ok ? r.json() : null, () => null).then(v => {
    if (!v) return;
    const hero = (d.image || '').split('/').pop(), now = new Date().getFullYear(), yr = x => Number(String(x.year || x.date || '').slice(0, 4)) || 0;
    const photos = (v.photos || []).map(p => ({ src: p.url, title: p.title, kind: 'Artist photo', year: p.year, credit: [p.credit, p.licence].filter(Boolean).join(' · '), url: p.page }));
    const frames = (v.frames || []).map(f => ({ src: f.thumb, title: /^[\p{L}\d]/u.test(f.title) ? f.title : 'Post from ' + f.date, kind: f.short ? 'Short' : 'Video', date: f.date, url: f.url, short: f.short }));
    const rel = (v.releases || []).map(r => ({ src: r.cover, title: r.title, kind: 'Release artwork', year: r.year })).filter(r => !r.src.endsWith(hero));
    // without a curated moodboard: recent photos, videos, releases
    if (!V.mosaic) { const recent = x => yr(x) >= now - 5; fallback = [...photos.filter(recent), ...frames.filter(f => !f.short), ...rel.filter(recent), ...photos.filter(x => !recent(x)), ...frames.filter(f => f.short), ...rel.filter(x => !recent(x))].filter((x, i, l) => l.findIndex(y => y.src === x.src) === i); render(); }
    // persona: a candid frame from the artist's own channel, else a photo not in the moodboard
    const inMo = new Set([...mosaic.querySelectorAll('img')].map(i => i.src));
    const cand = frames.find(f => /tour|team|backstage|behind|studio|vlog|day/i.test(f.title) && !inMo.has(f.src)) || frames.find(f => !inMo.has(f.src)) || photos.find(p => !inMo.has(p.src));
    if (cand) ph.append(obj(crop(h('div.id-ppi', null, h('img', { alt: '', referrerPolicy: 'no-referrer', src: cand.src }))), { name: cand.title, kind: [cand.kind, cand.date || cand.year].filter(Boolean).join(' · '), img: cand.src, credit: cand.credit ? { credit: cand.credit, page: cand.url } : null, wide: true, why: cand.date ? `From ${A}'s own YouTube channel, posted ${cand.date}.` : '',
      extra: frames.length ? () => h('div.so-sec', null, h('h6', null, 'Recent posts on their channel'), h('ul.id-posts', null, frames.slice(0, 5).map(f => h('li', null, h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, f.title), h('small', null, f.date))))) : null,
      note: `${A} · candid reference: ${cand.title}. ${cand.url || cand.src}`, ask: `For ${A}: what does their own channel show about how they talk to camera, and what artist-led formats follow from it?` }));
  });

  return [h('div.id-row.id-r1', null, emotion, cultural), h('div.id-row.id-r2', null, visual, persona)];
}
