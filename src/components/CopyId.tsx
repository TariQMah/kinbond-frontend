import { useState } from 'react';
import { useApp } from '../context';

export const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;

/** A shortened account or contract id with copy and explorer links. */
export function CopyId({ id, kind = 'account', label }: { id: string; kind?: 'account' | 'contract' | 'tx'; label?: string }) {
  const { cfg } = useApp();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <span className="copy">
      <a className="mono" href={`${cfg.explorer}/${kind}/${id}`} target="_blank" rel="noreferrer" title={id}>
        {label ?? short(id)}
      </a>
      <button type="button" className="ghost" onClick={copy} aria-label={`Copy ${id}`}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
