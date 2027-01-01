// Small made-up files for the tests: a PDF with text at fixed places, an Excel workbook, a bank statement, a chat, an email.
import { zip } from './make-apk.mjs';
const utf = s => new TextEncoder().encode(s);
// rows: [[x, text], ...] per line, from the top
export function makePdf(rows) {
  const esc = s => s.replace(/[\\()]/g, m => `\\${m}`), body = rows.map((cells, i) => cells.map(([x, t]) => `BT /F1 9 Tf ${x} ${780 - i * 16} Td (${esc(t)}) Tj ET`).join('\n')).join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const at = []; objects.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return utf(out);
}
export function makeXlsx(rows) {
  const col = n => String.fromCharCode(65 + n), xml = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, n) => (v === null ? '' : typeof v === 'number' ? `<c r="${col(n)}${i + 1}"><v>${v}</v></c>` : v.day ? `<c r="${col(n)}${i + 1}" s="1"><v>${v.day}</v></c>` : `<c r="${col(n)}${i + 1}" t="inlineStr"><is><t>${v}</t></is></c>`)).join('')}</row>`).join('');
  return zip({ '[Content_Types].xml': utf('<Types/>'), 'xl/workbook.xml': utf('<workbook/>'), 'xl/styles.xml': utf('<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'), 'xl/worksheets/sheet1.xml': utf(`<worksheet><sheetData>${xml}</sheetData></worksheet>`) });
}
export const CSV = 'Demo Bank,,,,\nDate,Narration,Withdrawal Amt,Deposit Amt,Closing Balance\n10/12/26,UPI-MILK SHOP-milk.demo@okaxis-OKAX0000001-435000000001-PAY,500.00,,"99,500.00"\n14/12/26,UPI-RAVI DEMO-ravi.demo@ybl-YESB0YBLUPI-435612345678-PAYMENT,"40,000.00",,"59,500.00"\n14/12/26,UPI-RAVI DEMO-ravi.demo@ybl-YESB0YBLUPI-435612345679-PAYMENT,"20,000.00",,"39,500.00"\n14/12/26,IMPS-435699999999-SURESH DEMO-SBIN-XXXXXXX1234-TRF,"15,000.00",,"24,500.00"\n';
export const CHAT = '12/12/26, 7:01 pm - Messages and calls are end-to-end encrypted.\n12/12/26, 7:02 pm - Officer Demo: This is CBI. You are under digital arrest. Do not tell anyone.\n12/12/26, 7:05 pm - Me: Please sir\n12/12/26, 7:09 pm - Officer Demo: Send Rs 40,000 to ravi.demo@ybl now\nor police will come\n12/12/26, 7:15 pm - Officer Demo: Case File.apk (file attached)\n';
export const EMAIL = 'Return-Path: <x@mailer.example>\r\nReceived: from mailer.example ([203.0.113.9]) by mx.demo.example; Fri, 11 Dec 2026 10:12:00 +0530\r\nAuthentication-Results: mx.demo.example; spf=fail; dkim=none; dmarc=fail\r\nFrom: "SBI Customer Care" <care.demo@gmail.com>\r\nReply-To: <help.demo@other.example>\r\nSubject: =?utf-8?B?WW91ciBhY2NvdW50?=\r\nDate: Fri, 11 Dec 2026 10:11:00 +0530\r\nContent-Type: multipart/mixed; boundary="b1"\r\n\r\n--b1\r\nContent-Type: text/plain\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nOpen http://kyc-demo.example/login =\r\nnow\r\n--b1\r\nContent-Type: application/octet-stream; name="KYC.apk"\r\nContent-Disposition: attachment; filename="KYC.apk"\r\nContent-Transfer-Encoding: base64\r\n\r\nUEsDBA==\r\n--b1--\r\n';
