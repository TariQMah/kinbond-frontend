import { useEffect, useState } from 'react';

export type Page = 'overview' | 'register' | 'portfolio' | 'transfer';

export function parseHash(hash: string): Page {
  const p = hash.replace(/^#\/?/, '').split('?')[0];
  return p === 'register' || p === 'portfolio' || p === 'transfer' ? p : 'overview';
}

export const href = (p: Page) => (p === 'overview' ? '#/' : `#/${p}`);

/** Hash routing keeps the portal a static site: any host that serves index.html works. */
export function usePage(): Page {
  const [page, setPage] = useState<Page>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setPage(parseHash(window.location.hash));
      window.scrollTo?.(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return page;
}
