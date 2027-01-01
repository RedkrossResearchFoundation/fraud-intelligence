// Report form: collects the report, posts it to /api/reports and shows the reference and the checker's reading.
import { $, h, clear, api, RISK_WORDS } from './ui.js';

const CHANNELS = [['call', 'Phone call'], ['sms', 'SMS'], ['whatsapp', 'WhatsApp'], ['telegram', 'Telegram'], ['email', 'Email'], ['social_media', 'Social media'], ['website', 'Website or advert'], ['app', 'Mobile app'], ['in_person', 'In person'], ['other', 'Other']];
const LOSS = [['not_said', 'Prefer not to say'], ['none', 'No money lost'], ['under_10k', 'Under ₹10,000'], ['10k_to_1l', '₹10,000 to ₹1 lakh'], ['1l_to_10l', '₹1 lakh to ₹10 lakh'], ['over_10l', 'Over ₹10 lakh']];
const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Outside India'];

const fill = (id, options) => { for (const [value, label] of options) $(id).append(h('option', { value, text: label })); };
fill('channel', CHANNELS);
fill('loss_band', LOSS);
fill('state', [['', 'Prefer not to say'], ...STATES.map(s => [s, s])]);

const form = $('form'), error = $('error'), done = $('done'), go = $('go');
try { const draft = sessionStorage.getItem('report-draft'); if (draft) { $('description').value = draft.slice(0, 4000); sessionStorage.removeItem('report-draft'); } } catch { /* storage is optional */ }

const fail = (message, field) => { error.textContent = message; error.hidden = false; if (field) $(field).focus(); };

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.hidden = true;
  const description = $('description').value.trim();
  if (description.length < 30) return fail('Please describe what happened in at least 30 characters.', 'description');
  if (!$('consent').checked) return fail('Please tick the box to agree before sending the report.', 'consent');
  const body = {
    description, channel: $('channel').value, loss_band: $('loss_band').value, state: $('state').value,
    contact_email: $('contact_email').value.trim(), consent: true, website: $('website').value,
    indicators: { phones: $('phones').value, payment_ids: $('payment_ids').value, links: $('links').value }
  };
  go.disabled = true; go.textContent = 'Sending…';
  try {
    const r = await api('/api/reports', { method: 'POST', body });
    form.hidden = true;
    clear(done);
    done.append(
      h('div', { class: 'panel' },
        h('h2', { text: 'Thank you. Your report was received.' }),
        h('p', {}, 'Reference: ', h('b', { text: r.id.slice(0, 8).toUpperCase() }), '. Keep it if you want to ask us to delete the report later.'),
        r.check ? h('div', { class: `verdict ${r.check.risk.level} block` },
          h('span', { class: 'tag', text: `Our checker's reading: ${RISK_WORDS[r.check.risk.level]}` }),
          h('span', { class: 'say', text: r.check.risk.summary })) : null,
        r.check && r.check.patterns.length ? h('p', { class: 'block', text: `It looks like: ${r.check.patterns.map(p => p.name).join(', ')}.` }) : null,
        r.check ? h('div', { class: 'block' }, h('h3', { text: 'What to do now' }), h('ol', { class: 'steps-list' }, r.check.next_steps.map(s => h('li', { text: s })))) : null,
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '/check' }, 'Check another message'), h('a', { class: 'btn', href: '/' }, 'Open the attack matrix'))));
    done.hidden = false;
    done.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { fail(err.message); }
  finally { go.disabled = false; go.textContent = 'Send report'; }
});
