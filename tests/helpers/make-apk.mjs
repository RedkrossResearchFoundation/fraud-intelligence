// Builds small, harmless, made-up app files for the tests: a zip with Android's binary description of an app and a few loose files.
// They hold no code that could run on a phone and are not signed.
const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n & 0xffff); return b; }, u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const RES = { label: 0x01010001, name: 0x01010003, permission: 0x01010006, exported: 0x01010010, priority: 0x0101001c, versionName: 0x0101021c, minSdkVersion: 0x0101020c, targetSdkVersion: 0x01010270 };

// tree: ['manifest', {package: 'a.b', versionName: '1'}, [children]]
export function axml(tree) {
  const names = Object.keys(RES), strings = [...names], at = s => { let i = strings.indexOf(s); if (i < 0) i = strings.push(s) - 1; return i; }, body = [];
  const node = ([tag, attrs = {}, kids = []]) => {
    const rows = Object.entries(attrs).map(([k, v]) => {
      const n = at(k), text = typeof v === 'string' ? at(v) : 0xffffffff;
      return Buffer.concat([u32(0xffffffff), u32(n), u32(text), u16(8), Buffer.from([0, typeof v === 'string' ? 0x03 : typeof v === 'boolean' ? 0x12 : 0x10]), u32(typeof v === 'string' ? text : typeof v === 'boolean' ? (v ? 0xffffffff : 0) : v)]);
    });
    body.push(Buffer.concat([u16(0x0102), u16(16), u32(36 + rows.length * 20), u32(1), u32(0xffffffff), u32(0xffffffff), u32(at(tag)), u16(20), u16(20), u16(rows.length), u16(0), u16(0), u16(0), ...rows]));
    kids.forEach(node);
    body.push(Buffer.concat([u16(0x0103), u16(16), u32(24), u32(1), u32(0xffffffff), u32(0xffffffff), u32(at(tag))]));
  };
  node(tree);
  const texts = strings.map(s => Buffer.concat([u16(s.length), Buffer.from(s, 'utf16le'), u16(0)])), offsets = []; let o = 0;
  for (const t of texts) { offsets.push(u32(o)); o += t.length; }
  const pad = Buffer.alloc((4 - (o % 4)) % 4), start = 28 + 4 * strings.length;
  const pool = Buffer.concat([u16(1), u16(28), u32(start + o + pad.length), u32(strings.length), u32(0), u32(0), u32(start), u32(0), ...offsets, ...texts, pad]);
  const map = Buffer.concat([u16(0x0180), u16(8), u32(8 + 4 * names.length), ...names.map(n => u32(RES[n]))]), all = Buffer.concat([pool, map, ...body]);
  return Buffer.concat([u16(3), u16(8), u32(8 + all.length), all]);
}

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files, { flags = 0 } = {}) {
  const parts = [], central = []; let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(data), common = Buffer.concat([u16(20), u16(flags), u16(0), u16(0), u16(0x5921), u32(crc(d)), u32(d.length), u32(d.length), u16(n.length), u16(0)]);
    parts.push(Buffer.concat([u32(0x04034b50), common, n, d]));
    central.push(Buffer.concat([u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(at), n]));
    at += parts.at(-1).length;
  }
  const c = Buffer.concat(central);
  return Buffer.concat([...parts, c, u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(c.length), u32(at), u16(0)]);
}

// A code file that holds only a list of texts, enough for the reader to look through.
export function dex(texts) {
  const head = Buffer.alloc(112); head.write('dex\n035\0', 0, 'latin1');
  const items = texts.map(t => Buffer.concat([Buffer.from([t.length]), Buffer.from(t), Buffer.from([0])])), table = []; let at = 112 + 4 * texts.length;
  for (const i of items) { table.push(u32(at)); at += i.length; }
  head.writeUInt32LE(at, 32); head.writeUInt32LE(112, 36); head.writeUInt32LE(0x12345678, 40); head.writeUInt32LE(texts.length, 56); head.writeUInt32LE(112, 60);
  return Buffer.concat([head, ...table, ...items]);
}

const P = 'android.permission.';
export function makeApk({ pkg = 'com.example.made', label = 'Made up', version = '1.0', target = 34, permissions = [], icon = true, services = [], receivers = [], texts = [], files = {}, flags = 0 } = {}) {
  const filter = (action, extra = [], priority) => ['intent-filter', priority ? { priority } : {}, [['action', { name: action }], ...extra]];
  const part = (tag, list) => list.map(([name, permission, action, priority]) => [tag, { name, exported: true, ...(permission ? { permission: P + permission } : {}) }, action ? [filter(action, [], priority)] : []]);
  const manifest = ['manifest', { package: pkg, versionName: version }, [
    ['uses-sdk', { minSdkVersion: 21, targetSdkVersion: target }], ...permissions.map(p => ['uses-permission', { name: P + p }]),
    ['application', { label }, [['activity', { name: `${pkg}.Main`, exported: true }, icon ? [filter('android.intent.action.MAIN', [['category', { name: 'android.intent.category.LAUNCHER' }]])] : []], ...part('service', services), ...part('receiver', receivers)]]
  ]];
  return zip({ 'AndroidManifest.xml': axml(manifest), 'classes.dex': dex(['Lcom/example/Main;', 'hello', ...texts].sort()), ...files }, { flags });
}
