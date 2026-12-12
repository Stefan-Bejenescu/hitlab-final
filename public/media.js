// Files in, facts out: waveform, hook, cover, colour, thumbnail. All worked out in the browser.
export const uid = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('').replace(/^.{8}/, '$&-');
export const time = s => `${s / 60 | 0}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const NONE = { song: '#0A0A0A', mark: '#0A0A0A', text: '#0A0A0A', wash: '#F4F4F4' };

// ---- colour: strongest hue in the artwork, then four roles
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
function lab(r, g, b) {
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
function rgb(L, C, H) {
  for (; ; C = Math.max(0, C - .004)) {
    const a = C * Math.cos(H), b = C * Math.sin(H), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    const o = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (C === 0 || o.every(v => v > -.001 && v < 1.001)) return o.map(v => Math.min(1, Math.max(0, v)));
  }
}
const hex = o => '#' + o.map(v => Math.round(gam(v) * 255).toString(16).padStart(2, '0')).join(''), lum = o => .2126 * o[0] + .7152 * o[1] + .0722 * o[2];
export function colour(src) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(src, 0, 0, 64, 64);
  const d = c.getImageData(0, 0, 64, 64).data, B = Array.from({ length: 24 }, () => [0, 0, 0, 0]); let tot = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue; const [L, a, b] = lab(d[i], d[i + 1], d[i + 2]), C = Math.hypot(a, b); if (C < .035) continue;
    const w = C * C, h = B[Math.min(23, (Math.atan2(b, a) + Math.PI) / (2 * Math.PI) * 24 | 0)]; h[0] += w; h[1] += w * L; h[2] += w * a; h[3] += w * b; tot += C;
  }
  if (tot / 4096 < .012) return NONE;
  const t = B.reduce((x, y) => y[0] > x[0] ? y : x), a = t[2] / t[0], b = t[3] / t[0], C = Math.hypot(a, b), H = Math.atan2(b, a), L0 = Math.min(.86, Math.max(.5, t[1] / t[0]));
  const dark = n => { let l = L0, o = rgb(l, C, H); while (1.05 / (lum(o) + .05) < n && l > .1) o = rgb(l -= .01, C, H); return hex(o); };
  return { song: hex(rgb(L0, C, H)), mark: dark(3.1), text: dark(5.2), wash: hex(rgb(.965, Math.min(.025, C), H)) };
}

// ---- audio
export async function listen(buf) {
  const ctx = new OfflineAudioContext(1, 1, 22050), au = await ctx.decodeAudioData(buf), ch = au.getChannelData(0), dur = au.duration;
  const N = 240, peaks = [], step = ch.length / N;
  for (let i = 0; i < N; i++) { let m = 0; for (let j = Math.floor(i * step), e = Math.floor((i + 1) * step); j < e; j += 7) m = Math.max(m, Math.abs(ch[j])); peaks.push(m); }
  const top = Math.max(...peaks) || 1;
  // energy per quarter second; the hook is the 15 seconds that lift most from what came before
  const q = au.sampleRate / 4 | 0, en = []; for (let i = 0; i + q <= ch.length; i += q) { let s = 0; for (let j = i; j < i + q; j += 5) s += ch[j] * ch[j]; en.push(Math.sqrt(s / (q / 5))); }
  const sum = [0]; for (const e of en) sum.push(sum.at(-1) + e);
  const avg = (a, b) => b > a ? (sum[b] - sum[a]) / (b - a) : 0, W = Math.min(60, en.length); let best = 0, score = -1;
  for (let i = 0; i + W <= en.length; i++) { const v = avg(i, i + W) + .6 * Math.max(0, avg(i, i + 8) - avg(Math.max(0, i - 12), i)) * (i > 11); if (v > score) { score = v; best = i; } }
  return { dur, peaks: peaks.map(p => +(p / top).toFixed(2)), hook: best / 4 };
}
// cover art embedded in an MP3 (ID3v2 APIC)
function cover(buf) {
  const u = new Uint8Array(buf); if (String.fromCharCode(u[0], u[1], u[2]) !== 'ID3' || u[3] < 3) return null;
  const syn = i => u[i] << 21 | u[i + 1] << 14 | u[i + 2] << 7 | u[i + 3], big = i => (u[i] << 24 | u[i + 1] << 16 | u[i + 2] << 8 | u[i + 3]) >>> 0;
  const end = Math.min(u.length, 10 + syn(6)); let p = 10; if (u[5] & 64) p += u[3] === 4 ? syn(10) : big(10) + 4;
  while (p + 10 < end && u[p]) {
    const id = String.fromCharCode(...u.subarray(p, p + 4)), n = u[3] === 4 ? syn(p + 4) : big(p + 4), q = p + 10;
    if (id === 'APIC') {
      const enc = u[q]; let i = q + 1, mime = ''; while (u[i] && i < end) mime += String.fromCharCode(u[i++]); i += 2;
      if (enc === 1 || enc === 2) { while (i < end && (u[i] || u[i + 1])) i += 2; i += 2; } else { while (i < end && u[i]) i++; i++; }
      return new Blob([u.slice(i, q + n)], { type: /png/i.test(mime) ? 'image/png' : 'image/jpeg' });
    }
    p = q + n;
  }
  return null;
}

// ---- pictures and footage
export const picture = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
const thumb = (src, w, h) => { const k = Math.min(1, 480 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, w * k); c.height = Math.max(1, h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8); };
const frame = url => new Promise((ok, no) => {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
  const t = setTimeout(no, 8000, Error('slow')); v.onerror = no;
  v.onloadeddata = () => v.currentTime = Math.min(1, v.duration / 3 || 0); v.onseeked = () => { clearTimeout(t); ok(v); };
});

export const kindOf = f => { const t = f.type.split('/')[0]; return ['audio', 'image', 'video'].includes(t) ? t : /\.(mp3|wav|flac|m4a|ogg|aif+)$/i.test(f.name) ? 'audio' : /\.(mp4|mov|webm|m4v)$/i.test(f.name) ? 'video' : 'file'; };
export const title = n => n.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/^\d{1,2}[\s.-]+/, '').replace(/\s+/g, ' ').trim() || n;

// Fill in what we can learn about an asset. Returns extra assets (an embedded cover becomes its own picture).
export async function study(a, src) {
  const url = src ? URL.createObjectURL(src) : '/files/' + a.id, extra = [];
  try {
    if (a.kind === 'audio') {
      const buf = await (src || await fetch(url)).arrayBuffer(), art = src && cover(buf);
      Object.assign(a, await listen(buf));
      if (art) { const c = { id: uid(), kind: 'image', name: a.name + ' cover', type: art.type, made: a.made - 1 }; await study(c, art); if (!c.bad) { a.cover = c.id; a.color = c.color; a.thumb = c.thumb; extra.push([c, art]); } }
      else if (a.cover) { const i = await picture('/files/' + a.cover); a.color = colour(i); a.thumb = thumb(i, i.width, i.height); }
    } else if (a.kind === 'image') { const i = await picture(url); a.w = i.naturalWidth || 600; a.h = i.naturalHeight || 600; a.color = colour(i); a.thumb = thumb(i, a.w, a.h); }
    else if (a.kind === 'video') { const v = await frame(url); a.w = v.videoWidth; a.h = v.videoHeight; a.dur = v.duration; a.color = colour(v); a.thumb = thumb(v, a.w, a.h); }
  } catch { a.bad = 1; }
  return extra;
}
