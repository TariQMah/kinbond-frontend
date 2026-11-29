import { useState, type FormEvent } from 'react';
import { onboard } from '../chain/actions';

/** The SEP-8 action: collect the fields the approval server asked for and POST them. */
export function OnboardForm({ actionUrl, onDone }: { actionUrl: string; onDone?: () => void }) {
  const [country, setCountry] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const text = await onboard(actionUrl, { address_country_code: country.trim().toUpperCase(), email_address: email.trim() });
      setMsg({ ok: true, text });
      onDone?.();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} aria-label="Investor onboarding">
      <label>
        Country you live in (ISO code)
        <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="GB" maxLength={2} required list="kb-countries" />
        <datalist id="kb-countries">
          {['GB', 'US', 'CA', 'DE', 'IE', 'AE', 'FR', 'IT', 'NL', 'ZA'].map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <p className="small muted">
        Sent to the issuer's approval server only. The demo server keeps your residency, not your email. A real issuer
        runs full KYC here.
      </p>
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Submitting…' : 'Submit onboarding'}
        </button>
      </div>
      {msg && <div className={`note-box ${msg.ok ? 'ok' : 'error'}`}>{msg.text}</div>}
    </form>
  );
}
