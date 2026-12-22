import { useState, type FormEvent } from 'react';
import { Anchor, ArrowRight, Lock, Mail, User as UserIcon } from 'lucide-react';
import { login, register, setStoredToken } from '../api';
import type { User } from '../types';

interface LoginViewProps {
  authMode: 'supabase' | 'local';
  onAuthenticated: (user: User, token: string) => void;
}

export function LoginView({ authMode, onAuthenticated }: LoginViewProps) {
  const isSupabase = authMode === 'supabase';
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

          <button type="submit" className="btn-primary btn-full" disabled={submitting}>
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
