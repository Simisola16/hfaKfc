import React, { useEffect, useRef } from 'react';

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();

let scriptPromise = null;
function loadTurnstileScript() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return Promise.resolve(window.turnstile);
  }
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]');
      if (existing) {
        const poll = setInterval(() => {
          if (window.turnstile && typeof window.turnstile.render === 'function') {
            clearInterval(poll);
            resolve(window.turnstile);
          }
        }, 100);
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = () => {
        const poll = setInterval(() => {
          if (window.turnstile && typeof window.turnstile.render === 'function') {
            clearInterval(poll);
            resolve(window.turnstile);
          }
        }, 50);
      };
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export default function TurnstileBox({ onChange, resetKey = 0 }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!SITE_KEY) return undefined;
    let active = true;

    loadTurnstileScript().then((turnstile) => {
      if (!active || !turnstile || !containerRef.current) return;
      if (widgetIdRef.current !== null) return;
      widgetIdRef.current = turnstile.render(containerRef.current, {
        sitekey: SITE_KEY,
        theme: 'light',
        callback: (token) => onChangeRef.current?.(token || ''),
        'expired-callback': () => onChangeRef.current?.(''),
        'error-callback': () => onChangeRef.current?.('')
      });
    });

    return () => {
      active = false;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore
      }
      onChangeRef.current?.('');
    }
  }, [resetKey]);

  if (!SITE_KEY) return null;

  return (
    <div style={{ display: 'flex', justifyContent: 'center', margin: '14px 0' }}>
      <div ref={containerRef} />
    </div>
  );
}
