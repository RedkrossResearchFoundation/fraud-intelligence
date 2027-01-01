// npm run demo : opens the whole app with made-up cases, so you can see how the intelligence desk works before using real ones.
// Everything lives in memory and is gone when the window closes. Your own database is never opened.
// The numbers are ranges set aside for fiction (+44 7700 900xxx, +1 202 555 01xx) and the payment handles do not exist.
import { start } from './dev-server.mjs';
import { randomBytes } from 'node:crypto';

for (const k of ['DATABASE_URL', 'DATABASE_URL_POOLED', 'POSTGRES_URL', 'OLLAMA_MODEL', 'AI_GATEWAY_MODEL']) delete process.env[k];
process.env.LOCAL_DB = 'memory';
process.env.ADMIN_TOKEN = process.env.DEMO_TOKEN || randomBytes(24).toString('hex');

const CASES = [
  [41, 'Pune, Maharashtra', 480000, 'A man said he was a CBI officer and that a parcel in my name had drugs. He kept me on a video call for six hours and called it digital arrest. I sent 4.8 lakh from my account 100200300401 to the UPI ID clear.duty@demobank. He rang from +44 7700 900111.'],
  [30, 'Nagpur, Maharashtra', 1250000, 'My father was told by a customs officer on a video call that he would be arrested over a parcel. He paid 12.5 lakh, part to clear.duty@demobank and part to account 990011223344 IFSC DEMO0000123. The caller used +44 7700 900111 and later +44 7700 900112.'],
  [17, 'Jaipur, Rajasthan', 310000, 'Fake police on a video call, threat of arrest in a money laundering case. Rs 3,10,000 was debited from my account 100200300402 and went to account 990011223344. They sent the notice from legal.notice@court-summons.example.'],
  [9, 'Kochi, Kerala', 760000, 'A caller from +44 7700 900112 said my Aadhaar was used in a crime and kept me on a video call all night. I was told not to tell anyone and to transfer money for verification. I paid 7.6 lakh to refund.verify@demobank.'],
  [3, 'Lucknow, Uttar Pradesh', 95000, 'He said he was from the narcotics bureau, showed a warrant on a video call and said I would be arrested. I sent Rs 95,000 to refund.verify@demobank and the notice came from legal.notice@court-summons.example.'],
  [26, 'Indore, Madhya Pradesh', 640000, 'I was added to a Telegram group @demo_profit_circle that gave stock tips. The trading app from http://demo-trade-pro.top showed big profit. When I tried to withdraw they asked for tax. I had paid 6.4 lakh to invest.desk@demopay.'],
  [12, 'Surat, Gujarat', 220000, 'A WhatsApp group for IPO allotment told me to install the app from demo-trade-pro.top. I could take out Rs 2,000 once, then withdrawals were blocked and they wanted a fee. I paid 2.2 lakh to invest.desk@demopay.'],
  [5, 'Bhopal, Madhya Pradesh', 88000, 'The stock tips group @demo_profit_circle asked me to pay tax before withdrawal from the trading app. I lost Rs 88,000 paid to invest.two@demopay.'],
  [8, 'Patna, Bihar', 14500, 'An instant loan app gave me Rs 4,000 and then demanded Rs 14,500. They sent morphed photos to my contacts from +1 202 555 0143 and threatened me every day.'],
  [2, 'Ranchi, Jharkhand', 9000, 'Loan app agents abused my family and sent morphed photos to my contact list from +1 202 555 0143. I had repaid the loan. They wanted Rs 9,000 more.'],
  [6, 'Delhi', 22000, 'I searched for a courier helpline and the person asked me to install a screen sharing app and share the OTP. Rs 22,000 was debited from my account 100200300403.'],
  [1, 'Noida, Uttar Pradesh', 41000, 'A loan app I never used says I owe Rs 41,000. The recovery agent threatens to send morphed photos to my contacts.']
];
const REPORTS = [
  [22, 'call', 'Fake customs officer asked for money on a video call and said a parcel had drugs in my name.', { payment_ids: ['clear.duty@demobank'] }],
  [4, 'call', 'Caller said he is from the cyber crime branch and I am under digital arrest, stay on the video call.', { phones: ['+44 7700 900112'] }],
  [7, 'whatsapp', 'Added to a stock tips group with a trading app that shows fake profit and does not allow withdrawal.', { links: ['http://demo-trade-pro.top/join'] }],
  [2, 'app', 'Loan app agents are sending morphed photos to all my contacts and asking for more money.', { phones: ['+1 202 555 0143'] }]
];

const { query } = await import('../lib/db.js');
const { cleanCase, createCase } = await import('../lib/cases.js');
const { cleanReport, createReport } = await import('../lib/store.js');
const { analyse } = await import('../lib/engine.js');
const { saveMark, importList } = await import('../lib/intel.js');
const { addEvidence } = await import('../lib/evidence.js');
console.log('Making the demo cases…');
let withFiles = '';
await saveMark({ kind: 'phone', value: '+447700900112', status: 'watch', note: 'Named by a colleague in another office.', source_grade: 'B', info_grade: 3, tags: 'digital arrest' });
await query(`update indicators set created_at = now() - interval '20 days'`);
for (const [days, place, amount, narrative] of CASES) {
  const c = await createCase(cleanCase({ narrative, amount_lost: amount, channel: 'call', complainant: { place } }));
  await query(`update cases set created_at = now() - ($2::int * interval '1 day') where id = $1`, [c.id, days]);
  if (place.startsWith('Lucknow')) {
    // One case with files, so that the agent has something to read: a statement that shows more than the person remembered, and a chat.
    const day = n => { const [y, m, d] = new Date(Date.now() - n * 864e5 + 5.5 * 36e5).toISOString().slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
    const statement = `Demo Bank, statement\nDate,Narration,Withdrawal Amt,Deposit Amt,Closing Balance\n${day(9)},UPI/DR/435000000001/GROCER/DEMO/grocer@demopay/Payment,650,,250350\n${day(3)},UPI/DR/435000000002/VERIFY/DEMO/refund.verify@demobank/Payment,95000,,155350\n${day(3)},UPI/DR/435000000003/VERIFY/DEMO/refund.verify@demobank/Payment,30000,,125350\n${day(3)},IMPS-435000000004-SURESH DEMO-DEMO-XXXXXXX1234,12000,,113350\n`;
    const chat = `${day(3)}, 10:02 am - Officer Demo: This is the narcotics bureau. There is a warrant in your name.\n${day(3)}, 10:04 am - Me: I have done nothing\n${day(3)}, 10:09 am - Officer Demo: Stay on the video call. Do not tell anyone.\n${day(3)}, 1:15 pm - Officer Demo: Send Rs 95,000 to refund.verify@demobank for verification\n`;
    for (const [name, text] of [['Bank statement.csv', statement], ['WhatsApp chat.txt', chat]]) await addEvidence({ case_id: c.id, name, data: Buffer.from(text).toString('base64') }, 'Demo');
    withFiles = c.id;
  }
}
for (const [days, channel, description, indicators] of REPORTS) {
  const clean = cleanReport({ description, channel, consent: true, indicators }), a = analyse(clean.description);
  const id = await createReport(clean, { analysis: { risk: a.risk.level, top_pattern: a.patterns[0]?.key || null, patterns: a.patterns.map(p => p.key) }, ipHash: `demo-${days}` });
  await query(`update scam_reports set created_at = now() - ($2::int * interval '1 day') where id = $1`, [id, days]);
}
await saveMark({ kind: 'upi', value: 'clear.duty@demobank', status: 'confirmed', note: 'Two complainants gave bank statements that show the payment.', source_grade: 'A', info_grade: 1, tags: 'digital arrest' });
await importList({ source: 'Demo list from another help desk', source_grade: 'B', commit: true, text: 'value,note\ninvest.desk@demopay,Fake trading app\ndemo-trade-pro.top,Download page\n+44 7700 900177,Loan caller' });

const server = await start(Number(process.env.PORT) || 3000);
const at = `http://localhost:${server.address().port}`;
console.log(`\nDemo is ready. Open this address:\n\n  ${at}/intel#token=${process.env.ADMIN_TOKEN}\n\nThen see the agent at work: open ${at}/agent#case=${withFiles} in the same tab and press Start.\n\nNothing you do here is saved. Press Ctrl+C to stop.`);
const stop = async () => { try { const { closeDb } = await import('../lib/db.js'); await closeDb(); } catch { /* nothing to close */ } process.exit(0); };
process.once('SIGINT', stop); process.once('SIGTERM', stop);
