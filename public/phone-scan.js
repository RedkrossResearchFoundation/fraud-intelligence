// Turns what an Android phone reports into facts, and the facts into findings. No AI and no network: the desk, the scan script and the
// tests all use this file. Reports differ between makers and versions, so every reader here accepts a missing or odd answer and says
// "not answered" instead of guessing.
import { judgeApp, spyApp, REMOTE_APPS } from './phone-rules.js';
import { FINDINGS } from './phone-text.js';

// What is asked of the phone. Every line only reads. Messages, photos, contacts, call lists, passwords and chats are never asked for.
export const READS = [
  { id: 'props', cmd: 'getprop', what: 'Model, Android version, security update, start-up lock' },
  { id: 'clock', cmd: 'date +%s', what: 'The phone\'s clock' },
  { id: 'packages', cmd: 'dumpsys package packages', what: 'All installed apps: where they came from, when, and what they may do' },
  { id: 'outside', cmd: 'pm list packages -3 -i', what: 'Apps that did not come with the phone' },
  { id: 'icons', cmd: 'cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER', what: 'Which apps have an icon' },
  { id: 'access', cmd: 'settings get secure enabled_accessibility_services', what: 'Apps that can read the screen' },
  { id: 'notif', cmd: 'settings get secure enabled_notification_listeners', what: 'Apps that can read notifications' },
  { id: 'admins', cmd: 'dumpsys device_policy', what: 'Device administrators' },
  { id: 'sms_role', cmd: 'cmd role get-role-holders android.app.role.SMS', what: 'The app that handles SMS' },
  { id: 'sms_old', cmd: 'settings get secure sms_default_application', what: 'The app that handles SMS (older phones)' },
  { id: 'keyboard', cmd: 'settings get secure default_input_method', what: 'The keyboard in use' },
  { id: 'verify', cmd: 'settings get global package_verifier_enable', what: 'Play Protect' },
  { id: 'consent', cmd: 'settings get global package_verifier_user_consent', what: 'Play Protect' },
  { id: 'installers', cmd: 'cmd appops query-op REQUEST_INSTALL_PACKAGES allow', what: 'Apps that may install other apps' },
  { id: 'vpn', cmd: 'settings get secure always_on_vpn_app', what: 'VPN that is always on' },
  { id: 'proxy', cmd: 'settings get global http_proxy', what: 'Proxy' },
  { id: 'dns', cmd: 'settings get global private_dns_specifier', what: 'Private DNS' },
  { id: 'forward', cmd: 'dumpsys telephony.registry', what: 'Call forwarding (only this one line is kept)', keep: /mCallForwarding=\w+/g },
  { id: 'screen', cmd: 'dumpsys media_projection', what: 'Whether the screen is being shared' },
  { id: 'users', cmd: 'pm list users', what: 'Users and work or dual spaces' },
  { id: 'root', cmd: 'ls /system/bin/su /system/xbin/su /sbin/su /data/adb/magisk', what: 'Signs that the phone is rooted' },
  { id: 'files', cmd: 'find /sdcard/Download /sdcard/Bluetooth /sdcard/Telegram /sdcard/Android/media/com.whatsapp/WhatsApp/Media -type f -iname "*.apk"', what: 'App files lying in downloads and chats (names only)' }
];

const lines = t => String(t ?? '').split(/\r?\n/), PKG = /^[A-Za-z][\w]*(?:\.[\w]+)+$/;
const word = t => { const v = String(t ?? '').trim(); return !v || v === 'null' || v === 'undefined' ? '' : v; };
const refused = t => /^(?:Error|Exception|Unknown command|cmd: Can't|Security exception|java\.lang|.*: inaccessible or not found|.*Permission denied)/im.test(String(t ?? '').slice(0, 400));
const components = t => word(t).split(':').map(c => c.split('/')[0].trim()).filter(p => PKG.test(p));

export const readProps = t => Object.fromEntries([...String(t ?? '').matchAll(/^\[([^\]]+)\]:\s*\[([^\]]*)\]/gm)].map(m => [m[1], m[2]]));

// "dumpsys package packages": one block per app. Older phones print the install time once, newer ones once per user.
export function readPackages(t) {
  const out = new Map(), text = String(t ?? ''), from = text.search(/^Packages:/m), body = from < 0 ? text : text.slice(from), blocks = body.split(/^ {2}Package \[/m).slice(1);
  for (const raw of blocks) {
    const end = raw.search(/^\S/m), block = end > 0 && /^[A-Z][\w ]+:/m.test(raw.slice(end)) ? raw.slice(0, end) : raw, name = raw.slice(0, raw.indexOf(']'));
    if (!PKG.test(name) || out.has(name)) continue;                 // the second copy is the one that came with the phone, kept for a reset
    const one = re => { const m = re.exec(block); return m ? m[1].trim() : ''; }, flags = `${one(/^\s+flags=\[([^\]]*)\]/m)} ${one(/pkgFlags=\[([^\]]*)\]/)}`;
    const requested = [], granted = new Set(); let part = '';
    for (const line of block.split('\n')) {
      const s = line.trim();
      if (/^(?:requested|install|runtime|declared) permissions:$/.test(s)) { part = s.split(' ')[0]; continue; }
      const m = /^([\w.]+)(?::\s*(.*))?$/.exec(s);
      if (!m || !m[1].includes('.') || /=/.test(m[1])) { if (part && !/^[\w.]+/.test(s)) part = ''; continue; }
      if (part === 'requested') requested.push(m[1]); else if ((part === 'install' || part === 'runtime') && /granted=true/.test(m[2] || '')) granted.add(m[1]);
    }
    out.set(name, {
      package: name, version: one(/versionName=(\S+)/), target: Number(one(/targetSdk=(\d+)/)) || null, system: /\bSYSTEM\b/.test(flags), disabled: /enabled=[23]\b/.test(one(/^\s+User 0:(.*)$/m)),
      installer: word(one(/installerPackageName=(\S+)/)), asked_by: word(one(/initiatingPackageName=(\S+)/)), sent_by: word(one(/originatingPackageName=(\S+)/)),
      first: one(/firstInstallTime=(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/), last: one(/lastUpdateTime=(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/), requested: [...new Set(requested)], granted: [...granted]
    });
  }
  return out;
}

// raw: { props: "...", packages: "...", ... } with the answers to READS. apks: facts from apk.js for apps that were copied, by package name.
export function readPhone(raw, { apks = {}, now = Date.now(), incident = null } = {}) {
  const props = readProps(raw.props), packages = readPackages(raw.packages), unanswered = READS.filter(r => raw[r.id] === undefined || raw[r.id] === null || (refused(raw[r.id]) && r.id !== 'root')).map(r => r.id);
  const ok = id => !unanswered.includes(id), outside = new Map(ok('outside') ? lines(raw.outside).map(l => /^package:(\S+)(?:\s+installer=(\S+))?/.exec(l)).filter(Boolean).map(m => [m[1], word(m[2])]) : []);
  for (const [name, installer] of outside) { if (!packages.has(name)) packages.set(name, { package: name, version: '', target: null, system: false, installer, first: '', last: '', requested: [], granted: [] }); else if (!packages.get(name).installer) packages.get(name).installer = installer; }
  const icons = ok('icons') ? new Set([...String(raw.icons).matchAll(/([\w.]+)\/[\w.$]+/g)].map(m => m[1])) : null;
  const admins = ok('admins') ? [...new Set([...String(raw.admins).matchAll(/(?:^|\s|\{)([\w.]+)\/[\w.$]+:?\s*$/gm), ...String(raw.admins).matchAll(/ComponentInfo\{([\w.]+)\//g)].map(m => m[1]).filter(p => PKG.test(p)))] : [];
  const owner = ok('admins') ? (/Device Owner[\s\S]{0,200}?ComponentInfo\{([\w.]+)\//.exec(raw.admins) || /Profile Owner[\s\S]{0,200}?ComponentInfo\{([\w.]+)\//.exec(raw.admins) || [])[1] || '' : '';
  const sms = [...lines(ok('sms_role') ? raw.sms_role : ''), ...lines(ok('sms_old') ? raw.sms_old : '')].map(l => l.trim()).find(l => PKG.test(l)) || '', num = v => (/^\d+$/.test(word(v)) ? Number(word(v)) : null);
  // "Media Projection:" is followed by "null", or by the app that is recording.
  const current = ok('screen') ? (String(raw.screen).split(/Media Projection:\s*/)[1] || '').split('\n')[0].trim() : '', screen = current && current !== 'null' ? (/([A-Za-z][\w]*(?:\.[\w]+)+)/.exec(current) || [])[1] || 'unknown' : '';
  const seconds = num(raw.clock), patch = props['ro.build.version.security_patch'] || '';
  return {
    device: {
      maker: props['ro.product.manufacturer'] || '', model: props['ro.product.model'] || '', android: props['ro.build.version.release'] || '', sdk: Number(props['ro.build.version.sdk']) || null, patch: /^\d{4}-\d\d-\d\d$/.test(patch) ? patch : '', build: (props['ro.build.fingerprint'] || props['ro.build.display.id'] || '').slice(0, 160), timezone: props['persist.sys.timezone'] || '',
      boot: props['ro.boot.verifiedbootstate'] || '', lock: props['ro.boot.flash.locked'] || props['ro.boot.vbmeta.device_state'] || '', tags: props['ro.build.tags'] || '', clock_off: seconds ? Math.round(seconds - now / 1000) : null
    },
    incident, unanswered, sms, owner, keyboard: components(raw.keyboard)[0] || '', access: ok('access') ? components(raw.access) : [], notif: ok('notif') ? components(raw.notif) : [], admins,
    protect: ok('verify') || ok('consent') ? !(word(raw.verify) === '0' || word(raw.consent) === '-1') : null, installers: ok('installers') ? lines(raw.installers).map(l => l.trim()).filter(p => PKG.test(p)) : [],
    vpn: ok('vpn') && PKG.test(word(raw.vpn)) ? word(raw.vpn) : '', proxy: ok('proxy') && !/^:?0?$/.test(word(raw.proxy)) ? word(raw.proxy).slice(0, 120) : '', dns: ok('dns') ? word(raw.dns).slice(0, 120) : '',
    forwarding: ok('forward') ? /mCallForwarding=true/.test(raw.forward) : null, screen,
    users: ok('users') ? [...String(raw.users).matchAll(/UserInfo\{(\d+):([^:}]*)/g)].map(m => ({ id: Number(m[1]), name: m[2].slice(0, 40) })) : [], root: /^\/\S*(?:su|magisk)\s*$/m.test(lines(raw.root).filter(l => !/No such file|Permission denied|inaccessible/i.test(l)).join('\n')),
    files: ok('files') ? lines(raw.files).map(l => l.trim()).filter(l => l.startsWith('/') && /\.apk$/i.test(l)).map(l => l.slice(0, 240)).slice(0, 60) : [],
    apps: [...packages.values()].map(p => ({ ...p, icon: icons ? icons.has(p.package) : null, apk: apks[p.package] || null })), counted: packages.size
  };
}

const DAY = 86400000, when = s => (s ? Date.parse(`${s.replace(' ', 'T')}+05:30`) : NaN);   // phones print their own local time; India is assumed
// Apps with a normal reason to be a device administrator or to read notifications.
const EXPECTED = new Set(['com.google.android.gms', 'com.android.settings', 'com.google.android.apps.work.clouddpc', 'com.samsung.android.kgclient']);

// The whole phone. Gives findings with their level, the apps that need a look, and what was installed when.
export function judgePhone(phone, { now = Date.now() } = {}) {
  const findings = [], add = (id, detail = '', apps = []) => { if (!findings.some(f => f.id === id)) findings.push({ id, level: FINDINGS[id].level, detail: String(detail).slice(0, 300), apps }); };
  const special = p => ({ accessibility: phone.access.includes(p), notifications: phone.notif.includes(p), admin: phone.admins.includes(p), sms: phone.sms === p, keyboard: phone.keyboard === p });
  const incident = phone.incident ? Date.parse(phone.incident) : NaN, near = a => Number.isFinite(incident) && [a.first, a.last].some(t => Math.abs(when(t) - incident) <= 3 * DAY);
  const known = new Set(phone.apps.filter(a => a.system).map(a => a.package)), apps = [];
  for (const a of phone.apps) {
    const facts = a.apk || { package: a.package, label: '', file: { name: '' }, permissions: [...new Set([...(a.requested || []), ...(a.granted || [])])], services: [], receivers: [], mentions: [], activities: 0, launcher: a.icon ?? true, target_sdk: a.target, hidden: [], oddities: [], addresses: [], signing: { certs: [] } };
    const where = { phone: true, system: a.system, installer: a.installer, granted: a.granted?.length ? a.granted : null, special: special(a.package), near: !a.system && near(a) };
    // An app with no icon is only noted when its own file says so, or when it did not come from a shop.
    const j = judgeApp(a.icon === false && !a.system ? { ...facts, launcher: false, activities: 1 } : { ...facts, launcher: true }, where);
    apps.push({ package: a.package, label: a.apk?.label || REMOTE_APPS[a.package] || spyApp(a.package)?.[0] || '', version: a.version, installer: a.installer, asked_by: a.asked_by || '', sent_by: a.sent_by || '', first: a.first, last: a.last, system: a.system, disabled: a.disabled, special: Object.entries(where.special).filter(([, v]) => v).map(([k]) => k), near: where.near, sha256: a.apk?.file?.sha256 || null, looked_inside: Boolean(a.apk), level: j.level, score: j.score, family: j.family, fits: j.fits, reasons: j.reasons, trusted: j.trusted, no_icon: a.icon === false && !a.system });
  }
  const strange = p => { const a = apps.find(x => x.package === p); return p && !known.has(p) && !(a && a.trusted) && !EXPECTED.has(p); }, named = list => list.map(a => a.label || a.package).join(', ');
  const spies = apps.filter(a => a.fits.includes('stalkerware')), bad = apps.filter(a => a.level === 3 && !spies.includes(a)), remote = apps.filter(a => a.fits.includes('remote_control') && !bad.includes(a)), maybe = apps.filter(a => a.level === 2 && !remote.includes(a) && !spies.includes(a));
  if (spies.length) add('spy_app', named(spies), spies.map(a => a.package));
  if (bad.length) add('bad_app', named(bad), bad.map(a => a.package));
  if (phone.forwarding) add('forwarding');
  if (phone.screen) add('screen_shared', phone.screen, [phone.screen]);
  const pick = list => [...new Set(list)].filter(strange);
  const access = pick(phone.access), notif = pick(phone.notif), admins = pick(phone.admins);
  if (access.length) add('access_on', access.join(', '), access);
  if (strange(phone.sms)) add('sms_app', phone.sms, [phone.sms]);
  if (notif.length) add('notif_on', notif.join(', '), notif);
  if (admins.length) add('admin_on', admins.join(', '), admins);
  if (remote.length) add('remote_app', remote.map(a => REMOTE_APPS[a.package] || a.package).join(', '), remote.map(a => a.package));
  if (strange(phone.keyboard)) add('keyboard_app', phone.keyboard, [phone.keyboard]);
  if (maybe.length) add('check_app', named(maybe), maybe.map(a => a.package));
  if (phone.protect === false) add('protect_off');
  if (phone.root || /test-keys|dev-keys/.test(phone.device.tags)) add('rooted', phone.device.tags);
  if (/^(orange|yellow|red)$/i.test(phone.device.boot) || /^(0|unlocked)$/i.test(phone.device.lock)) add('unlocked', phone.device.boot);
  if (phone.proxy) add('proxy_on', phone.proxy);
  if (phone.vpn) add('vpn_on', phone.vpn, [phone.vpn]);
  if (phone.owner) add('managed', phone.owner, [phone.owner]);
  const may = phone.installers.filter(p => !known.has(p) || /whatsapp|telegram|browser|chrome|firefox|filemanager/i.test(p));
  if (may.length) add('can_install', may.join(', '), may);
  if (phone.files.length) add('apk_files', phone.files.map(f => f.split('/').pop()).join(', '));
  const bare = apps.filter(a => a.no_icon && !a.trusted && a.level < 3);
  if (bare.length) add('hidden_apps', named(bare), bare.map(a => a.package));
  if (phone.users.length > 1) add('other_users', phone.users.map(u => u.name || u.id).join(', '));
  if (phone.device.patch && now - Date.parse(phone.device.patch) > 365 * DAY) add('old_patch', phone.device.patch);
  if (phone.device.clock_off !== null && Math.abs(phone.device.clock_off) > 300) add('clock_off', `${phone.device.clock_off > 0 ? '+' : ''}${Math.round(phone.device.clock_off / 60)} min`);
  findings.sort((a, b) => b.level - a.level);
  const order = apps.filter(a => a.level > 0 && (!a.trusted || a.level > 1 || (a.special.length && !a.system))).sort((a, b) => b.level - a.level || b.score - a.score);
  const timeline = apps.filter(a => !a.system && a.first).map(a => ({ at: a.first, package: a.package, label: a.label, installer: a.installer, level: a.level, near: a.near })).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 80);
  return { level: findings[0]?.level ?? 0, findings, apps: order.slice(0, 80), timeline, counts: { all: apps.length, outside: apps.filter(a => !a.system).length, not_play: apps.filter(a => !a.system && !a.trusted).length, looked_inside: apps.filter(a => a.looked_inside).length } };
}

// Which apps are worth copying and looking inside: everything that did not come with the phone or from the Play Store, and known names.
export function appsToCopy(phone, most = 25) {
  const special = new Set([...phone.access, ...phone.notif, ...phone.admins, phone.sms, phone.keyboard]);
  return phone.apps.filter(a => !a.system && (a.installer !== 'com.android.vending' || spyApp(a.package))).sort((a, b) => special.has(b.package) - special.has(a.package) || (a.first < b.first ? 1 : -1)).slice(0, most).map(a => a.package);
}

// What is sent and kept: apps that came with the phone are cut down to their name, because their long lists say nothing about a fraud.
export const packPhone = phone => ({ ...phone, apps: phone.apps.map(a => (a.system && !spyApp(a.package) ? { package: a.package, system: true, installer: a.installer, first: a.first, last: a.last } : a)) });

// A scan can arrive from another computer. Everything in it is a claim: cut to size and shape here, then judged again from the start.
export function cleanPhone(v, cleanFacts) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.apps)) return null;
  const s = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, n) : ''), n = x => (Number.isFinite(x) ? Math.round(x) : null), list = x => (Array.isArray(x) ? x : []);
  const pkg = x => (typeof x === 'string' && x.length <= 200 && PKG.test(x) ? x : ''), pkgs = (x, most) => [...new Set(list(x).map(pkg).filter(Boolean))].slice(0, most), time = x => (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(x) ? x : ''), rights = x => list(x).slice(0, 400).map(p => s(p, 160)).filter(p => /^[\w.]+$/.test(p));
  const d = v.device || {}, seen = new Set();
  return {
    device: { maker: s(d.maker, 60), model: s(d.model, 60), android: s(d.android, 12), sdk: n(d.sdk), patch: /^\d{4}-\d\d-\d\d$/.test(d.patch) ? d.patch : '', build: s(d.build, 160), timezone: s(d.timezone, 40), boot: s(d.boot, 20), lock: s(d.lock, 20), tags: s(d.tags, 60), clock_off: n(d.clock_off) },
    incident: /^\d{4}-\d\d-\d\d$/.test(v.incident) ? v.incident : null, unanswered: list(v.unanswered).filter(id => READS.some(r => r.id === id)), sms: pkg(v.sms), owner: pkg(v.owner), keyboard: pkg(v.keyboard), access: pkgs(v.access, 60), notif: pkgs(v.notif, 60), admins: pkgs(v.admins, 60),
    protect: typeof v.protect === 'boolean' ? v.protect : null, installers: pkgs(v.installers, 60), vpn: pkg(v.vpn), proxy: s(v.proxy, 120), dns: s(v.dns, 120), forwarding: typeof v.forwarding === 'boolean' ? v.forwarding : null, screen: v.screen === 'unknown' ? 'unknown' : pkg(v.screen),
    users: list(v.users).slice(0, 12).map(u => ({ id: n(u?.id), name: s(u?.name, 40) })), root: v.root === true, files: list(v.files).slice(0, 60).map(f => s(f, 240)).filter(Boolean),
    apps: v.apps.slice(0, 1500).map(a => ({ package: pkg(a?.package), version: s(a?.version, 60), target: n(a?.target), system: a?.system === true, disabled: a?.disabled === true, installer: pkg(a?.installer), asked_by: pkg(a?.asked_by), sent_by: pkg(a?.sent_by), first: time(a?.first), last: time(a?.last), requested: rights(a?.requested), granted: rights(a?.granted), icon: typeof a?.icon === 'boolean' ? a.icon : null, apk: a?.apk ? cleanFacts(a.apk) : null })).filter(a => a.package && !seen.has(a.package) && seen.add(a.package)),
    counted: n(v.counted) || 0
  };
}
