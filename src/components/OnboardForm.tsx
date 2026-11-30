import { useState, type FormEvent } from 'react';
import { onboard } from '../chain/actions';
import { login } from '../chain/webauth';
import { useApp } from '../context';

/** The SEP-8 action: collect the fields the approval server asked for and POST them. */
export function OnboardForm({ actionUrl, onDone }: { actionUrl: string; onDone?: () => void }) {
  const [country, setCountry] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState('Submitting…');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { cfg, wallet } = useApp();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (!wallet) throw new Error('Connect your wallet first.');
      // Sign in with SEP-10 first, so only this account's owner can onboard it.
      setBusyText('Sign the sign-in request in your wallet…');
      const token = await login(cfg, wallet);
      setBusyText('Submitting…');
      const text = await onboard(actionUrl, { address_country_code: country.trim().toUpperCase(), email_address: email.trim() }, token);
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
        Your wallet first signs a sign-in request (SEP-10). It can't move funds: it's a transaction that can never be
        submitted. Then the form goes to the issuer's approval server only. The demo server keeps your residency, not
        your email; a real issuer runs full KYC here.
      </p>
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? busyText : 'Sign in and submit'}
        </button>
      </div>
      {msg && <div className={`note-box ${msg.ok ? 'ok' : 'error'}`}>{msg.text}</div>}
    </form>
  );
}
