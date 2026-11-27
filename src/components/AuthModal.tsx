import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/** Modal with a single Google OAuth sign-in button for @sjsu.edu accounts (routed to SJSU Okta). */
export const AuthModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { login } = useAuth();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    const result = await login();
    if (!result.success) {
      setError(result.error || 'Unable to sign in.');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="auth-title" className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-5">
        <div className="flex justify-between items-center">
          <h2 id="auth-title" className="font-bold">
            Sign in to SpartanTrace
          </h2>
          <button onClick={onClose} aria-label="Close sign in">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-neutral-600">
          Sign in with your <span className="font-semibold text-neutral-800">@sjsu.edu</span> Google account. You will be redirected to Google and SJSU Okta.
        </p>

        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full flex items-center justify-center gap-3 bg-white hover:bg-neutral-50 text-neutral-800 font-semibold text-sm py-2.5 px-4 rounded-xl border border-neutral-300 shadow-2xs transition-colors disabled:opacity-50"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.72-2.46 1.15-4.23 1.15-3.26 0-6.02-2.2-7-5.16H1.01v3.14C3.05 21.17 7.21 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5 13.98a7.17 7.17 0 0 1 0-4.56V6.28H1.01a11.99 11.99 0 0 0 0 10.84l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.83 1.01 6.88l3.99 3.14c.98-2.96 3.74-5.27 7-5.27Z"
            />
          </svg>
          <span>{loading ? 'Redirecting…' : 'Continue with Google'}</span>
        </button>
      </div>
    </div>
  );
};
