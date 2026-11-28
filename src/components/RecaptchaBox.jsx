import React, { useEffect, useRef } from 'react';

const SITE_KEY = (import.meta.env.VITE_RECAPTCHA_SITE_KEY || '').trim();

let scriptPromise = null;
function loadRecaptchaScript() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
    return Promise.resolve(window.grecaptcha);
  }
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      window.__onRecaptchaScriptLoad = () => resolve(window.grecaptcha);
      const existing = document.querySelector('script[src*="google.com/recaptcha/api.js"]');
      if (existing) {
        const poll = setInterval(() => {
          if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
            clearInterval(poll);
            resolve(window.grecaptcha);
          }
        }, 120);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://www.google.com/recaptcha/api.js?onload=__onRecaptchaScriptLoad&render=explicit';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export default function RecaptchaBox({ onChange, resetKey = 0 }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!SITE_KEY) return;
    let active = true;

    loadRecaptchaScript().then((grecaptcha) => {
      if (!active || !grecaptcha || !containerRef.current) return;
      if (widgetIdRef.current !== null) return;
      widgetIdRef.current = grecaptcha.render(containerRef.current, {
        sitekey: SITE_KEY,
        callback: (token) => onChangeRef.current?.(token || ''),
        'expired-callback': () => onChangeRef.current?.(''),
        'error-callback': () => onChangeRef.current?.('')
      });
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null && window.grecaptcha) {
      try {
        window.grecaptcha.reset(widgetIdRef.current);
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
