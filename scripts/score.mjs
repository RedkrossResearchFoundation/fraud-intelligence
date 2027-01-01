// npm run score : how good is the agent? Ten made-up cases with known answers, in memory. Your own database is never opened.
//   npm run score            with the model from .env.local, when one is set up
//   npm run score -- off     the fixed plan without AI
import { loadEnvFiles } from './dev-server.mjs';
loadEnvFiles(); for (const k of ['DATABASE_URL', 'DATABASE_URL_POOLED', 'POSTGRES_URL']) delete process.env[k]; process.env.LOCAL_DB = 'memory';
const { score, VERSION } = await import('../lib/agent-score.js'), { closeDb } = await import('../lib/db.js');
let result = null;
for await (const e of score({ model: process.argv[2] === 'off' ? 'off' : 'auto', save: false })) { if (e.type === 'step') console.log(`  ${e.at + 1} of ${e.of}  ${e.what}`); else result = e.result; }
console.log(`\nVersion ${VERSION}, ${result.model || 'fixed plan, no AI'}: ${result.share} of 100 (${result.good} of ${result.of} points, ${Math.round(result.ms / 1000)} s)`);
for (const r of result.rows.filter(x => x.missed.length)) console.log(`  ${r.title}: did not pass "${r.missed.join('", "')}"`);
await closeDb(); process.exit(0);
