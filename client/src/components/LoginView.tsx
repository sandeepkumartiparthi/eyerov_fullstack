import { useState, type FormEvent } from 'react';
import { Anchor, ArrowRight, Lock, Mail, User as UserIcon } from 'lucide-react';
import { login, register, setStoredToken, type AppConfig } from '../api';
import { getBrowserSupabase } from '../supabaseClient';
import type { User } from '../types';

interface LoginViewProps {
  config: AppConfig;
  onAuthenticated: (user: User, token: string) => void;
}

export function LoginView({ config, onAuthenticated }: LoginViewProps) {
  const isSupabase = config.authMode === 'supabase';
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supabase = isSupabase
    ? getBrowserSupabase(config.supabaseUrl, config.supabaseAnonKey)
    : null;

  async function handleGoogleSignIn() {
    if (!supabase) return;
    setError(null);
    setOauthLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin
        }
      });
      if (oauthError) {
        setError(oauthError.message);
        setOauthLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
      setOauthLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);

    try {
      const result =
        mode === 'login'
          ? await login(username.trim(), password)
          : await register(username.trim(), password);
      setStoredToken(result.token);
      onAuthenticated(result.user, result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark">
            <Anchor size={20} strokeWidth={2} />
          </div>
          <div>
            <h1>EyeROV Equipment Tracker</h1>
            <p className="muted-copy">Subsea asset readiness and live fleet sync</p>
          </div>
        </div>

        {supabase && (
          <>
            <button
              type="button"
              className="btn-oauth"
              onClick={handleGoogleSignIn}
              disabled={oauthLoading || submitting}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{oauthLoading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
            </button>

            <div className="auth-divider">
              <span>or</span>
            </div>
          </>
        )}

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('login');
              setConfirmPassword('');
              setError(null);
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('register');
              setUsername('');
              setPassword('');
              setConfirmPassword('');
              setError(null);
            }}
          >
            {isSupabase ? 'Create account' : 'Create operator'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <label className="field">
            <span>{isSupabase ? 'Email address' : 'Operator username'}</span>
            <div className="input-wrap">
              {isSupabase ? <Mail size={16} /> : <UserIcon size={16} />}
              <input
                type={isSupabase ? 'email' : 'text'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isSupabase ? 'name@company.com' : 'Enter username'}
                autoComplete={isSupabase ? 'email' : 'username'}
                required
              />
            </div>
          </label>

          <label className="field">
            <span>Password</span>
            <div className="input-wrap">
              <Lock size={16} />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={6}
                required
              />
            </div>
          </label>

          {mode === 'register' && (
            <label className="field">
              <span>Confirm password</span>
              <div className="input-wrap">
                <Lock size={16} />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
            </label>
          )}

          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="btn-primary btn-full" disabled={submitting || oauthLoading}>
            <span>
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Enter Console'
                  : 'Register & Enter'}
            </span>
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
