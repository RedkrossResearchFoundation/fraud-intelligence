// A stand-in for adb with a made-up phone on the cable. It answers the read-only questions and hands over made-up app files.
// It also writes down every command, so a test can prove that nothing else was asked.
import { writeFile } from 'node:fs/promises';
import { READS } from '../../public/phone-scan.js';
import { makeApk } from './make-apk.mjs';

export const SERIAL = 'RZ8TEST0A1B', TODAY = Date.parse('2026-12-20T10:00:00Z');
const block = ({ pkg, system = false, installer = null, first = '2025-03-02 11:20:00', last = first, requested = [], granted = requested, perUser = false }) => `  Package [${pkg}] (1a2b3c):
    appId=10${pkg.length}
    pkg=Package{9f8e7d6 ${pkg}}
    codePath=/data/app/~~x==/${pkg}-1
    versionCode=12 minSdk=24 targetSdk=33
    versionName=3.2.1
    flags=[ ${system ? 'SYSTEM ' : ''}HAS_CODE ALLOW_CLEAR_USER_DATA ]
    timeStamp=${last}
${perUser ? '' : `    firstInstallTime=${first}\n`}    lastUpdateTime=${last}
    installerPackageName=${installer}
    requested permissions:
${requested.map(p => `      android.permission.${p}`).join('\n')}
    install permissions:
${granted.slice(0, 2).map(p => `      android.permission.${p}: granted=true`).join('\n')}
    User 0: ceDataInode=1234 installed=true hidden=false suspended=false stopped=false enabled=0
${perUser ? `      firstInstallTime=${first}\n` : ''}      gids=[3003]
      runtime permissions:
${granted.slice(2).map(p => `        android.permission.${p}: granted=true, flags=[ USER_SET ]`).join('\n')}
`;

export const APPS = [
  { pkg: 'com.android.settings', system: true }, { pkg: 'com.google.android.gms', system: true, requested: ['READ_SMS', 'RECEIVE_SMS'] }, { pkg: 'com.google.android.apps.messaging', system: true, requested: ['READ_SMS', 'RECEIVE_SMS', 'SEND_SMS'] },
  { pkg: 'com.whatsapp', installer: 'com.android.vending', requested: ['INTERNET', 'CAMERA', 'READ_CONTACTS', 'RECORD_AUDIO'] },
  { pkg: 'com.truecaller', installer: 'com.android.vending', requested: ['READ_SMS', 'RECEIVE_SMS', 'READ_CONTACTS', 'READ_CALL_LOG', 'SYSTEM_ALERT_WINDOW'] },
  { pkg: 'com.rto.challan.update', installer: 'com.google.android.packageinstaller', first: '2026-12-14 19:42:10', perUser: true, requested: ['INTERNET', 'RECEIVE_BOOT_COMPLETED', 'READ_SMS', 'RECEIVE_SMS', 'SEND_SMS', 'CALL_PHONE', 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'] },
  { pkg: 'com.anydesk.anydeskandroid', installer: 'com.android.vending', first: '2026-12-14 19:30:00', requested: ['INTERNET', 'SYSTEM_ALERT_WINDOW'] }
];
const APK = makeApk({ pkg: 'com.rto.challan.update', label: 'RTO E-Challan', icon: false, permissions: APPS[5].requested, texts: ['https://api.telegram.org/bot', 'content://sms/inbox'], receivers: [['com.rto.Sms', 'BROADCAST_SMS', 'android.provider.Telephony.SMS_RECEIVED', 999]] });

export function answers(change = {}) {
  const apps = change.apps || APPS;
  return {
    props: '[ro.product.manufacturer]: [Samsung]\n[ro.product.model]: [SM-A145F]\n[ro.build.version.release]: [14]\n[ro.build.version.sdk]: [34]\n[ro.build.version.security_patch]: [2025-06-01]\n[ro.build.tags]: [release-keys]\n[ro.boot.verifiedbootstate]: [green]\n[ro.boot.flash.locked]: [1]\n[persist.sys.timezone]: [Asia/Kolkata]\n',
    clock: `${Math.round(TODAY / 1000) + 12}\n`, packages: `Permissions:\n  Permission [x] (1):\n\nPackages:\n${apps.map(block).join('')}\nHidden system packages:\n${block({ pkg: 'com.google.android.gms', system: true })}`,
    outside: apps.filter(a => !a.system).map(a => `package:${a.pkg}  installer=${a.installer}`).join('\n'), icons: apps.filter(a => a.pkg !== 'com.rto.challan.update' && a.pkg !== 'com.google.android.gms').map(a => `  priority=0\n  ${a.pkg}/.Main`).join('\n'),
    access: 'null\n', notif: 'com.google.android.gms/x.Listener\n', admins: 'Current Device Policy Manager state:\n  Enabled Device Admins (User 0, provisioningState: 0):\n    com.google.android.gms/com.google.android.gms.mdm.receivers.MdmDeviceAdminReceiver:\n      uid=10112\n', sms_role: 'com.google.android.apps.messaging\n', sms_old: 'com.google.android.apps.messaging\n', keyboard: 'com.google.android.gms/.Ime\n',
    verify: 'null\n', consent: '-1\n', installers: 'com.whatsapp\n', vpn: 'null\n', proxy: ':0\n', dns: 'null\n', forward: '  mCallForwarding=true\n  mCallIncomingNumber=9876500000\n', screen: 'MEDIA PROJECTION MANAGER (dumpsys media_projection)\nMedia Projection: \nnull\n', users: 'Users:\n\tUserInfo{0:Owner:c13} running\n',
    root: 'ls: /system/bin/su: No such file or directory\nls: /sbin/su: Permission denied\n', files: '/sdcard/Download/RTO Challan.apk\n', ...change
  };
}

// Returns { run, asked }: run stands in for adb() of lib/adb.js.
export function fakePhone({ change = {}, state = 'device', missing = false, apk = APK } = {}) {
  const asked = [], raw = answers(change), ok = text => ({ code: 0, out: Buffer.from(text), err: '' });
  const run = async args => {
    asked.push(args);
    if (missing) throw Object.assign(new Error('adb is not on this computer yet.'), { code: 'NO_ADB' });
    if (args[0] === 'version') return ok('Android Debug Bridge version 1.0.41\nVersion 36.0.0-13206524\n');
    if (args[0] === 'devices') return ok(`List of devices attached\n${SERIAL}            ${state} usb:1-1 product:a14 model:SM_A145F device:a14 transport_id:1\n\n`);
    if (args[2] === 'pull') { await writeFile(args[4], apk); return ok('1 file pulled'); }
    const cmd = args[3], read = READS.find(r => r.cmd === cmd);
    if (read) return ok(raw[read.id] ?? '');
    if (cmd.startsWith('pm path ')) return ok(`package:/data/app/~~x==/${cmd.slice(8)}-1/base.apk\npackage:/data/app/~~x==/${cmd.slice(8)}-1/split_config.hi.apk\n`);
    if (cmd.startsWith('stat ')) return ok(`${apk.length}\n`);
    throw new Error(`The stand-in was asked something new: ${args.join(' ')}`);
  };
  return { run, asked, raw };
}
