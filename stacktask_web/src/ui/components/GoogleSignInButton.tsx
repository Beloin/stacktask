import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: { client_id: string; callback: (resp: { credential?: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';

export function GoogleSignInButton(props: { onCredential: (idToken: string) => void; disabledReason?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`) as HTMLScriptElement | null;
    const ensure = () => {
      if (cancelled) return;
      if (window.google?.accounts?.id && ref.current) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (resp) => {
            if (resp.credential) props.onCredential(resp.credential);
            else setError('No Google credential returned');
          },
        });
        ref.current.innerHTML = '';
        window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'medium', type: 'standard', text: 'signin_with' });
        setReady(true);
      }
    };
    if (existing) {
      if (window.google?.accounts?.id) ensure();
      else existing.addEventListener('load', ensure, { once: true });
      return () => { cancelled = true; existing.removeEventListener('load', ensure); };
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = ensure;
    script.onerror = () => setError('Failed to load Google sign-in');
    document.head.appendChild(script);
    return () => { cancelled = true; };
  }, [clientId, props]);

  if (!clientId) {
    return <button className="btn-secondary" disabled title={props.disabledReason ?? 'Set VITE_GOOGLE_CLIENT_ID to enable sign-in'}>Sign in (configure VITE_GOOGLE_CLIENT_ID)</button>;
  }
  return (
    <div className="flex items-center gap-2">
      <div ref={ref} aria-label="Sign in with Google" />
      {!ready && !error && <span className="text-xs text-muted">Loading sign-in...</span>}
      {error && <span className="text-xs text-red-200">{error}</span>}
    </div>
  );
}
