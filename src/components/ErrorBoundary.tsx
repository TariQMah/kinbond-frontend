import { Component, type ErrorInfo, type ReactNode } from 'react';
import { href, type Page } from '../router';

/** Pages the fallback links to, so a visitor can leave a page that keeps throwing. */
const PAGES: [Page, string][] = [
  ['overview', 'Overview'],
  ['register', 'Register'],
  ['portfolio', 'Portfolio'],
  ['transfer', 'Transfer'],
];

type ErrorBoundaryProps = {
  /** The page currently shown, so the fallback links to the other pages. */
  page: Page;
  children: ReactNode;
};

type ErrorBoundaryState = { error: unknown };

/**
 * Catches render errors in the page below it and shows a friendly fallback
 * instead of unmounting the whole app. The header and footer stay visible
 * because the boundary wraps only the page, inside <Shell>.
 *
 * React has no hook equivalent, so this is a class component. There is no
 * "try again" button: re-rendering the same page would throw again, so the
 * visitor reloads or goes to another page instead.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    // Keep the failure visible to whoever is watching the console; the
    // fallback below is what the visitor sees.
    console.error('Page failed to render', error, info.componentStack);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const detail = error instanceof Error ? error.message : String(error);
    return (
      <div className="note-box error" role="alert">
        <h2>Something went wrong on this page</h2>
        <p>Sorry — this page hit a problem and could not be shown.</p>
        <p className="small muted">{detail}</p>
        <p>
          <button type="button" onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </p>
        <p>
          Or go to another page:{' '}
          {PAGES.filter(([p]) => p !== this.props.page).map(([p, label], i) => (
            <span key={p}>
              {i > 0 ? ' · ' : ''}
              <a href={href(p)}>{label}</a>
            </span>
          ))}
        </p>
      </div>
    );
  }
}
