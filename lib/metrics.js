// Custom metrics for Vercel Observability. Outside Vercel, and on plans without Observability Plus, this does nothing.
let send;
export async function record(name, value, tags) {
  try {
    if (send === undefined) send = process.env.VERCEL ? (await import('@vercel/functions')).metric : null;
    if (send) send(name, value, tags);
  } catch { /* metrics must never break a request */ }
}
