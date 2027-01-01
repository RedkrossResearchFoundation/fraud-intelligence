// Reads an Android app file (.apk) without running it. Works the same in a browser and in Node.js, so a file can be checked
// on the visitor's own device and never has to be uploaded. It only reads bytes: nothing in the file is executed, installed or opened.
// What comes out is a list of facts. What they mean is decided in phone-rules.js.

const MAX_FILE = 400 * 1024 * 1024, MAX_ENTRY = 160 * 1024 * 1024, MAX_TOTAL = 500 * 1024 * 1024, MAX_ENTRIES = 60000;
const utf8 = new TextDecoder('utf-8'), utf16 = new TextDecoder('utf-16le');
export const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
export const digest = async (algorithm, bytes) => hex(await crypto.subtle.digest(algorithm, bytes));
export class ApkError extends Error {}

// ---- The zip container ----
// Android reads the list at the end of the file, and so does this. Fraud apps are often damaged on purpose so that ordinary
// tools refuse to open them; each oddity is written down instead of stopping the reading.
function findEnd(view) {
  const from = view.byteLength - 22, stop = Math.max(0, from - 65535);
  for (let i = from; i >= stop; i--) if (view.getUint32(i, true) === 0x06054b50) return i;
  return -1;
}
export function openZip(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), oddities = new Set(), entries = [];
  const end = buffer.byteLength >= 22 ? findEnd(view) : -1;
  if (end < 0) throw new ApkError('This is not an app file. An .apk is a kind of zip file, and this one has no zip directory.');
  const total = view.getUint16(end + 10, true), start = view.getUint32(end + 16, true);
  let at = start;
  const names = new Map();
  for (let n = 0; n < Math.min(total, MAX_ENTRIES) && at + 46 <= buffer.byteLength; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) { oddities.add('broken-directory'); break; }
    const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true), nameLen = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    const name = utf8.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const e = { name, method, flags, packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true) };
    if (flags & 1) oddities.add('false-encryption');
    if (method !== 0 && method !== 8) oddities.add('strange-compression');
    if (names.has(name)) oddities.add('same-name-twice'); else names.set(name, e);
    if (/(^|\/)\.\.(\/|$)|^\//.test(name)) oddities.add('path-escape');
    entries.push(e);
    at += 46 + nameLen + extra + comment;
  }
  let spent = 0;
  async function read(entry, limit = MAX_ENTRY) {
    const e = typeof entry === 'string' ? names.get(entry) : entry;
    if (!e) return null;
    if (e.offset + 30 > buffer.byteLength || view.getUint32(e.offset, true) !== 0x04034b50) { oddities.add('broken-entry'); return null; }
    const from = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true), raw = bytes.subarray(from, Math.min(buffer.byteLength, from + (e.packed || e.size)));
    // Android treats a method it does not know as "not compressed", and malware relies on other tools stopping here.
    if (e.method !== 8) return raw.length > limit ? raw.subarray(0, limit) : raw;
    const chunks = []; let size = 0;
    try {
      const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length; spent += value.length;
        chunks.push(value);
        if (size >= limit || spent > MAX_TOTAL) { if (spent > MAX_TOTAL) oddities.add('unpacks-huge'); await reader.cancel().catch(() => {}); break; }
      }
    } catch { if (!size) { oddities.add('broken-entry'); return null; } }
    const out = new Uint8Array(size); let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }
  return { entries, names, oddities, read, directory: start, view, bytes };
}

// ---- Android's binary XML (AndroidManifest.xml) and resource table (resources.arsc) ----
function stringPool(view, at) {
  const count = view.getUint32(at + 8, true), flags = view.getUint32(at + 16, true), base = at + view.getUint32(at + 20, true), head = view.getUint16(at + 2, true), end = Math.min(view.byteLength, at + view.getUint32(at + 4, true));
  const isUtf8 = Boolean(flags & 0x100), cache = new Map(), bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  return i => {
    if (i < 0 || i >= count || i === 0xffffffff) return null;
    if (cache.has(i)) return cache.get(i);
    let s = null;
    try {
      let p = base + view.getUint32(at + head + i * 4, true);
      if (isUtf8) {
        const len = () => { let n = view.getUint8(p++); if (n & 0x80) n = ((n & 0x7f) << 8) | view.getUint8(p++); return n; };
        len(); const n = len(); s = utf8.decode(bytes.subarray(p, Math.min(end, p + n)));
      } else {
        let n = view.getUint16(p, true); p += 2;
        if (n & 0x8000) { n = ((n & 0x7fff) << 16) | view.getUint16(p, true); p += 2; }
        s = utf16.decode(bytes.subarray(p, Math.min(end, p + n * 2)));
      }
    } catch { s = null; }
    cache.set(i, s);
    return s;
  };
}
// Attribute names can be stripped to confuse tools; the number behind each stays, because Android itself goes by the number.
const ATTR = { 0x01010001: 'label', 0x01010003: 'name', 0x01010006: 'permission', 0x0101000e: 'enabled', 0x0101000f: 'debuggable', 0x01010010: 'exported', 0x0101001c: 'priority', 0x01010024: 'value', 0x01010025: 'resource', 0x01010202: 'targetActivity', 0x0101020c: 'minSdkVersion', 0x0101021b: 'versionCode', 0x0101021c: 'versionName', 0x01010270: 'targetSdkVersion', 0x01010280: 'allowBackup', 0x010104ec: 'usesCleartextTraffic', 0x01010271: 'maxSdkVersion' };

export function readXml(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.byteLength < 8) throw new ApkError('The app description inside the file is empty.');
  let at = view.getUint16(2, true), pool = () => null, ids = [], root = null;
  const stack = [];
  if (at < 8 || at > 64) at = 8;
  while (at + 8 <= view.byteLength) {
    const type = view.getUint16(at, true), size = view.getUint32(at + 4, true);
    if (size < 8 || at + size > view.byteLength + 4) break;
    if (type === 0x0001) pool = stringPool(view, at);
    else if (type === 0x0180) { ids = []; for (let p = at + 8; p + 4 <= at + size; p += 4) ids.push(view.getUint32(p, true)); }
    else if (type === 0x0102) {
      const node = { tag: pool(view.getUint32(at + 20, true)) || '', attrs: {}, kids: [] };
      const start = at + 16 + view.getUint16(at + 24, true), each = view.getUint16(at + 26, true) || 20, count = view.getUint16(at + 28, true);
      for (let i = 0; i < count; i++) {
        const p = start + i * each;
        if (p + 20 > view.byteLength) break;
        const n = view.getUint32(p + 4, true), key = ATTR[ids[n]] || pool(n) || `attr${n}`, kind = view.getUint8(p + 15), v = view.getUint32(p + 16, true);
        node.attrs[key] = kind === 0x03 ? pool(v) : kind === 0x12 ? v !== 0 : kind === 0x01 || kind === 0x07 ? { ref: v } : kind === 0x10 || kind === 0x11 ? v | 0 : pool(view.getUint32(p + 8, true)) ?? v;
      }
      if (stack.length) stack[stack.length - 1].kids.push(node); else if (!root) root = node;
      stack.push(node);
    } else if (type === 0x0103) stack.pop();
    at += size;
  }
  if (!root) throw new ApkError('The app description inside the file could not be read.');
  return root;
}

// Looks one string up in resources.arsc, for the name shown under the icon. The plain-language version is preferred.
export function resourceString(data, id, depth = 0) {
  if (!data || depth > 4) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), want = { pkg: id >>> 24, type: (id >>> 16) & 0xff, entry: id & 0xffff };
  let at = view.getUint16(2, true), pool = () => null, best = null;
  while (at + 8 <= view.byteLength) {
    const type = view.getUint16(at, true), size = view.getUint32(at + 4, true);
    if (size < 8) break;
    if (type === 0x0001) pool = stringPool(view, at);
    else if (type === 0x0200 && (view.getUint32(at + 8, true) & 0xff) === want.pkg) {
      const end = Math.min(view.byteLength, at + size);
      for (let p = at + view.getUint16(at + 2, true); p + 8 <= end;) {
        const t = view.getUint16(p, true), s = view.getUint32(p + 4, true);
        if (s < 8) break;
        if (t === 0x0201 && view.getUint8(p + 8) === want.type) {
          const head = view.getUint16(p + 2, true), flags = view.getUint8(p + 9), count = view.getUint32(p + 12, true), entries = p + view.getUint32(p + 16, true), language = view.getUint16(p + 20 + 8, true);
          let offset = null;
          if (flags & 1) { for (let i = 0; i < count; i++) if (view.getUint16(p + head + i * 4, true) === want.entry) offset = view.getUint16(p + head + i * 4 + 2, true) * 4; }
          else if (want.entry < count) { if (flags & 2) { const o = view.getUint16(p + head + want.entry * 2, true); offset = o === 0xffff ? null : o * 4; } else { const o = view.getUint32(p + head + want.entry * 4, true); offset = o === 0xffffffff ? null : o; } }
          if (offset !== null && entries + offset + 8 <= end) {
            const q = entries + offset, bits = view.getUint16(q + 2, true);
            let kind = null, v = 0;
            if (bits & 8) { kind = bits >>> 8; v = view.getUint32(q + 4, true); } else if (!(bits & 1)) { kind = view.getUint8(q + 8 + 3); v = view.getUint32(q + 8 + 4, true); }
            const s2 = kind === 0x03 ? pool(v) : kind === 0x01 ? resourceString(data, v, depth + 1) : null;
            if (s2 && (best === null || language === 0)) best = s2;
          }
        }
        p += s;
      }
    }
    at += size;
  }
  return best;
}

// ---- Who signed it ----
// A small reader for the certificate format (DER). Only the fingerprint and the name in it are needed.
function der(bytes, at) {
  const tag = bytes[at]; let len = bytes[at + 1], p = at + 2;
  if (len & 0x80) { let n = len & 0x7f; len = 0; while (n--) len = len * 256 + bytes[p++]; }
  return { tag, start: p, end: p + len, at };
}
const inside = (bytes, node) => { const out = []; for (let p = node.start; p < node.end && out.length < 200;) { const k = der(bytes, p); if (!(k.end > p) || k.end > node.end) break; out.push(k); p = k.end; } return out; };
const NAME_PARTS = { '550403': 'CN', '55040a': 'O', '55040b': 'OU', '550406': 'C' };
export async function readCertificate(cert) {
  let subject = '';
  try {
    const tbs = inside(cert, inside(cert, der(cert, 0))[0] ? inside(cert, der(cert, 0))[0] : der(cert, 0)), names = tbs.filter(k => k.tag === 0x30), name = names[3] || names[2];
    subject = inside(cert, name).flatMap(set => inside(cert, set)).map(pair => { const [oid, value] = inside(cert, pair); const key = NAME_PARTS[hex(cert.subarray(oid.start, oid.end))]; return key ? `${key}=${(value.tag === 0x1e ? new TextDecoder('utf-16be') : utf8).decode(cert.subarray(value.start, value.end))}` : null; }).filter(Boolean).join(', ').slice(0, 200);
  } catch { subject = ''; }
  return { sha256: await digest('SHA-256', cert), sha1: await digest('SHA-1', cert), subject };
}
async function signers(zip) {
  const { view, bytes, directory } = zip, out = { schemes: [], certs: [] }, add = async c => { const x = await readCertificate(c); if (!out.certs.some(y => y.sha256 === x.sha256)) out.certs.push(x); };
  try {
    if (directory > 32 && utf8.decode(bytes.subarray(directory - 16, directory)) === 'APK Sig Block 42') {
      const size = Number(view.getBigUint64(directory - 24, true)), stop = directory - 24;
      for (let p = directory - size; p > 0 && p + 12 <= stop;) {
        const len = Number(view.getBigUint64(p, true)), id = view.getUint32(p + 8, true), scheme = { 0x7109871a: 'v2', 0xf05368c0: 'v3', 0x1b93ad61: 'v3.1' }[id];
        if (scheme) {
          out.schemes.push(scheme);
          const u32 = q => view.getUint32(q, true);
          // signers > signer > signed data > (digests, certificates)
          let q = p + 12 + 4; const lastSigner = p + 12 + 4 + u32(p + 12);
          while (q + 8 < lastSigner && out.certs.length < 6) {
            const signerEnd = q + 4 + u32(q), data = q + 4 + 4, digests = u32(data), certs = data + 4 + digests, certsEnd = certs + 4 + u32(certs);
            for (let c = certs + 4; c + 4 < certsEnd;) { const n = u32(c); await add(bytes.slice(c + 4, c + 4 + n)); c += 4 + n; }
            q = signerEnd;
          }
        }
        if (!(len > 0)) break;
        p += 8 + len;
      }
    }
  } catch { zip.oddities.add('broken-signature'); }
  const old = zip.entries.find(e => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(e.name));
  if (old) {
    out.schemes.unshift('v1');
    if (!out.certs.length) try {
      const b = await zip.read(old, 1024 * 1024), signed = inside(b, inside(b, der(b, 0))[1])[0], set = inside(b, signed).find(k => k.tag === 0xa0);
      for (const c of inside(b, set).slice(0, 4)) await add(b.slice(c.at, c.end));
    } catch { zip.oddities.add('broken-signature'); }
  }
  return out;
}

// ---- Words inside the program code (classes.dex) ----
export function dexStrings(data, each) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 0x70 || utf8.decode(data.subarray(0, 4)) !== 'dex\n') return 0;
  const count = Math.min(view.getUint32(0x38, true), 2_000_000), table = view.getUint32(0x3c, true);
  for (let i = 0; i < count && table + i * 4 + 4 <= data.length; i++) {
    let p = view.getUint32(table + i * 4, true);
    if (p >= data.length) continue;
    while (data[p++] & 0x80);                          // the length in characters; the text itself ends with a zero
    let e = p; while (e < data.length && data[e] !== 0 && e - p < 2000) e++;
    if (e - p >= 4) each(utf8.decode(data.subarray(p, e)));
  }
  return count;
}

// What the code mentions. A mention is a sign, not proof that it is used.
const MENTIONS = [
  ['telegram-bot', /api\.telegram\.org\/bot|\b\d{8,10}:AA[\w-]{30,}/], ['discord-hook', /discord(?:app)?\.com\/api\/webhooks/], ['firebase', /https?:\/\/[\w.-]+\.(?:firebaseio\.com|firebasedatabase\.app)/i],
  ['call-forward-code', /^(?:tel:)?\*{1,2}(?:21|61|62|67|002)\*|tel:(?:\*|%2A){1,2}(?:21|61|62|67)/i],
  ['reads-sms-store', /content:\/\/sms|content:\/\/mms-sms/], ['sends-sms', /^Landroid\/telephony\/SmsManager;$/], ['hides-icon', /^setComponentEnabledSetting$/],
  ['loads-code', /^Ldalvik\/system\/(?:DexClassLoader|InMemoryDexClassLoader);$/], ['installs-apps', /application\/vnd\.android\.package-archive|^Landroid\/content\/pm\/PackageInstaller;$/],
  ['screen-capture', /^Landroid\/media\/projection\/MediaProjection;$/], ['taps-for-you', /^(?:dispatchGesture|performGlobalAction)$/], ['key-log', /^TYPE_VIEW_TEXT_CHANGED$/],
  ['checks-emulator', /^(?:ro\.kernel\.qemu|goldfish|generic_x86|Genymotion)$/i], ['shell', /^(?:su|\/system\/(?:x)?bin\/su)$/], ['mining', /stratum\+(?:tcp|ssl):\/\/|\bxmrig\b/i]
];
const NOISE = /(?:^|\.)(?:android\.com|google\.com|googleapis\.com|gstatic\.com|w3\.org|apache\.org|xml\.org|xmlpull\.org|schemas\.android\.com|github\.com|jetbrains\.com|kotlinlang\.org|goo\.gle?|example\.com|mozilla\.org|slf4j\.org|ietf\.org|adobe\.com|java\.sun\.com|oracle\.com|gnu\.org|opensource\.org|crashlytics\.com|app-measurement\.com|googlesyndication\.com|googletagmanager\.com|google-analytics\.com|doubleclick\.net)$/i;
function hostOf(url) { try { const u = new URL(url); return { host: u.hostname.toLowerCase(), plain: u.protocol === 'http:' }; } catch { return null; } }

// How mixed the bytes are, from 0 to 8. Close to 8 means packed or encrypted.
function entropy(bytes) {
  const n = new Uint32Array(256); for (const b of bytes) n[b]++;
  let h = 0; for (const c of n) if (c) { const p = c / bytes.length; h -= p * Math.log2(p); }
  return h;
}
const KNOWN_PACKED = [[0xff, 0xd8, 0xff], [0x89, 0x50, 0x4e, 0x47], [0x52, 0x49, 0x46, 0x46], [0x4f, 0x67, 0x67, 0x53], [0x1f, 0x8b], [0x49, 0x44, 0x33], [0x77, 0x4f, 0x46], [0x47, 0x49, 0x46], [0x28, 0xb5, 0x2f, 0xfd]];

const list = v => (Array.isArray(v) ? v : []);
const each = (node, tag) => node.kids.filter(k => k.tag === tag);
const text = v => (typeof v === 'string' ? v : null);

// The whole reading. progress(share) is called with 0 to 1.
export async function readApk(input, { name = '', progress = () => {} } = {}) {
  const buffer = input instanceof ArrayBuffer ? input : ArrayBuffer.isView(input) ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) : await input.arrayBuffer();
  if (buffer.byteLength > MAX_FILE) throw new ApkError('The file is larger than 400 MB, which this page cannot read.');
  const file = { name: String(name || input.name || '').slice(0, 200), size: buffer.byteLength, sha256: await digest('SHA-256', buffer), sha1: await digest('SHA-1', buffer) };
  progress(0.1);
  let zip = openZip(buffer), wrapper = null;
  // Some files are a bundle (.xapk, .apks, or an app in a zip): the main app is one level down.
  if (!zip.names.has('AndroidManifest.xml')) {
    const inner = zip.entries.filter(e => /\.apk$/i.test(e.name)).sort((a, b) => /(^|\/)base\.apk$/i.test(b.name) - /(^|\/)base\.apk$/i.test(a.name) || b.size - a.size)[0];
    if (!inner) throw new ApkError('This zip file holds no Android app.');
    const data = await zip.read(inner, MAX_FILE);
    if (!data) throw new ApkError('The app inside this file could not be opened.');
    wrapper = inner.name; const odd = zip.oddities; zip = openZip(data.slice().buffer); for (const o of odd) zip.oddities.add(o);
  }
  const manifestData = await zip.read('AndroidManifest.xml', 20 * 1024 * 1024);
  if (!manifestData) throw new ApkError('The app description inside the file could not be read. That by itself is a warning sign.');
  const root = readXml(manifestData), app = each(root, 'application')[0] || { attrs: {}, kids: [] }, sdk = each(root, 'uses-sdk')[0]?.attrs || {};
  progress(0.2);
  const full = n => (n && n.startsWith('.') ? `${text(root.attrs.package) || ''}${n}` : n && !n.includes('.') ? `${text(root.attrs.package) || ''}.${n}` : n);
  const actions = c => each(c, 'intent-filter').flatMap(f => each(f, 'action').map(a => text(a.attrs.name)).filter(Boolean));
  const component = c => ({ name: full(text(c.attrs.name)) || '', permission: text(c.attrs.permission), exported: c.attrs.exported === true, actions: [...new Set(actions(c))].slice(0, 30), priority: Math.max(0, ...each(c, 'intent-filter').map(f => (typeof f.attrs.priority === 'number' ? f.attrs.priority : 0))) });
  const screens = [...each(app, 'activity'), ...each(app, 'activity-alias')], launcher = screens.some(a => each(a, 'intent-filter').some(f => each(f, 'category').some(c => ['android.intent.category.LAUNCHER', 'android.intent.category.LEANBACK_LAUNCHER'].includes(c.attrs.name))));
  let label = app.attrs.label ?? screens.find(a => a.attrs.label)?.attrs.label ?? null;
  if (label && typeof label === 'object') label = resourceString(await zip.read('resources.arsc', 80 * 1024 * 1024), label.ref);
  progress(0.3);
  const facts = {
    kind: 'apk', file, wrapper, package: text(root.attrs.package) || '', label: text(label) ? label.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 120) : '', version: text(root.attrs.versionName) || String(root.attrs.versionCode ?? ''),
    min_sdk: Number(sdk.minSdkVersion) || null, target_sdk: Number(sdk.targetSdkVersion) || null, debuggable: app.attrs.debuggable === true, cleartext: app.attrs.usesCleartextTraffic === true, launcher,
    permissions: [...new Set([...each(root, 'uses-permission'), ...each(root, 'uses-permission-sdk-23')].map(p => text(p.attrs.name)).filter(Boolean))].slice(0, 400),
    services: each(app, 'service').map(component).slice(0, 300), receivers: each(app, 'receiver').map(component).slice(0, 300), activities: screens.length,
    signing: await signers(zip), mentions: [], hosts: [], addresses: [], strings: 0, hidden: [], native: 0, oddities: [], code_files: 0
  };
  // The code: every classes.dex, and anything that is really code but is called something else.
  const hosts = new Map(), addresses = new Set(), seen = new Set(), dex = zip.entries.filter(e => /^classes\d*\.dex$/.test(e.name));
  const note = s => {
    for (const [key, re] of MENTIONS) if (!seen.has(key) && re.test(s)) seen.add(key);
    if (s.length < 600 && /https?:\/\//i.test(s)) for (const m of s.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
      const h = hostOf(m[0]);
      if (!h || !/\.[a-z0-9-]{2,24}$/.test(h.host) || h.host.startsWith('javax.')) continue;
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h.host)) { if (!/^(127\.|10\.|192\.168\.|0\.|255\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h.host)) addresses.add(h.host); } else if (!NOISE.test(h.host) && hosts.size < 400) hosts.set(h.host, (hosts.get(h.host) || false) || h.plain);
    }
  };
  for (const [i, e] of dex.entries()) { const d = await zip.read(e); if (d) { facts.strings += dexStrings(d, note); facts.code_files++; } progress(0.3 + 0.5 * (i + 1) / Math.max(1, dex.length)); }
  for (const e of zip.entries) {
    if (e.name.endsWith('/')) continue;
    if (/^lib\/.+\.so$/.test(e.name)) facts.native++;
    if (dex.includes(e) || !/^(assets|res\/raw|lib|META-INF|kotlin)\/|^[^/]+$/.test(e.name) || e.size < 2000) continue;
    const byName = /\.(apk|dex|jar)$/i.test(e.name), start = await zip.read(e, byName ? 4096 : 65536);
    if (!start) continue;
    const zipLike = start[0] === 0x50 && start[1] === 0x4b && start[2] === 3 && start[3] === 4, dexLike = utf8.decode(start.subarray(0, 4)) === 'dex\n';
    if (dexLike || (zipLike && (/\.(apk|jar)$/i.test(e.name) || /AndroidManifest\.xml|classes\.dex/.test(utf8.decode(start))))) facts.hidden.push({ name: e.name.slice(0, 160), what: dexLike ? 'code' : 'app', size: e.size });
    else if (byName) facts.hidden.push({ name: e.name.slice(0, 160), what: 'unreadable', size: e.size });
    else if (e.size > 50_000 && /^(assets|res\/raw)\//.test(e.name) && start.length >= 4096 && !zipLike && !KNOWN_PACKED.some(k => k.every((b, i) => start[i] === b)) && !/\.(mp3|mp4|m4a|aac|ogg|webp|jpg|jpeg|png|gif|zip|gz|br|ttf|otf|woff2?|so|tflite|pb|model|lottie|webm|flac|opus|dm|prof|profm)$/i.test(e.name) && entropy(start) > 7.95) facts.hidden.push({ name: e.name.slice(0, 160), what: 'locked', size: e.size });
    if (facts.hidden.length >= 40) break;
  }
  facts.mentions = [...seen]; facts.hosts = [...hosts].slice(0, 60).map(([host, plain]) => ({ host, plain })); facts.addresses = [...addresses].slice(0, 30); facts.oddities = [...zip.oddities];
  progress(1);
  return facts;
}

// Facts that arrive from a browser or another computer are only a claim. Everything is cut to size and shape before it is used.
export function cleanFacts(v) {
  if (!v || typeof v !== 'object') return null;
  const s = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, n) : ''), n = x => (Number.isFinite(x) && x >= 0 ? Math.floor(x) : null), word = /^[\w.$:/ -]{1,200}$/;
  const parts = x => list(x).slice(0, 300).map(c => ({ name: s(c?.name, 200), permission: s(c?.permission, 120) || null, exported: c?.exported === true, actions: list(c?.actions).slice(0, 30).map(a => s(a, 120)).filter(a => word.test(a)), priority: n(c?.priority) || 0 }));
  const hash = (x, len) => (typeof x === 'string' && new RegExp(`^[0-9a-f]{${len}}$`, 'i').test(x) ? x.toLowerCase() : null);
  return {
    kind: 'apk', file: { name: s(v.file?.name, 200), size: n(v.file?.size) || 0, sha256: hash(v.file?.sha256, 64), sha1: hash(v.file?.sha1, 40) }, wrapper: s(v.wrapper, 160) || null,
    package: s(v.package, 200), label: s(v.label, 120), version: s(v.version, 60), min_sdk: n(v.min_sdk), target_sdk: n(v.target_sdk), debuggable: v.debuggable === true, cleartext: v.cleartext === true, launcher: v.launcher !== false,
    permissions: list(v.permissions).slice(0, 400).map(p => s(p, 160)).filter(p => word.test(p)), services: parts(v.services), receivers: parts(v.receivers), activities: n(v.activities) || 0,
    signing: { schemes: list(v.signing?.schemes).map(x => s(x, 6)).slice(0, 5), certs: list(v.signing?.certs).slice(0, 6).map(c => ({ sha256: hash(c?.sha256, 64), sha1: hash(c?.sha1, 40), subject: s(c?.subject, 200) })).filter(c => c.sha256 || c.sha1) },
    mentions: list(v.mentions).filter(m => MENTIONS.some(x => x[0] === m)), hosts: list(v.hosts).slice(0, 60).map(h => ({ host: s(h?.host, 120), plain: h?.plain === true })).filter(h => /^[\w.-]+$/.test(h.host)), addresses: list(v.addresses).slice(0, 30).map(a => s(a, 40)).filter(a => /^[\d.]+$/.test(a)),
    strings: n(v.strings) || 0, code_files: n(v.code_files) || 0, native: n(v.native) || 0, oddities: list(v.oddities).map(o => s(o, 40)).filter(o => /^[a-z-]+$/.test(o)).slice(0, 12),
    hidden: list(v.hidden).slice(0, 40).map(h => ({ name: s(h?.name, 160), what: ['app', 'code', 'locked', 'unreadable'].includes(h?.what) ? h.what : 'unreadable', size: n(h?.size) || 0 }))
  };
}
