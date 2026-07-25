import { useState, useEffect, useRef } from 'react';
import logo from '../assets/logo.png';
import { checkPassword, isUnlocked, unlock, lock } from '../auth/auth.js';

export default function AuthGate({ children }) {
  const [unlocked, setUnlocked] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    setUnlocked(isUnlocked());
    setChecked(true);
  }, []);

  useEffect(() => {
    if (checked && !unlocked) inputRef.current?.focus();
  }, [checked, unlocked]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await checkPassword(password);
    setBusy(false);
    if (ok) {
      unlock(remember);
      setUnlocked(true);
      setError(false);
    } else {
      setError(true);
      setPassword('');
      inputRef.current?.focus();
    }
  };

  if (!checked) return null;

  if (!unlocked) {
    return (
      <div className="lock-screen">
        <div className="lock-glow" aria-hidden="true" />
        <form className={`lock-card${error ? ' shake' : ''}`} onSubmit={handleSubmit} onAnimationEnd={() => setError(false)}>
          <img src={logo} alt="Sports at LUMS" className="lock-logo" />
          <h1 className="lock-title">Sports at LUMS</h1>
          <p className="lock-subtitle">Bracket &amp; schedule engine — private tool</p>

          <label className="lock-label" htmlFor="lock-password">
            Access password
          </label>
          <input
            id="lock-password"
            ref={inputRef}
            type="password"
            className="lock-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            autoComplete="current-password"
          />

          <label className="lock-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember this device for 30 days
          </label>

          {error && <p className="lock-error">That password isn't right — try again.</p>}

          <button className="btn btn-gold lock-submit" type="submit" disabled={busy || !password}>
            {busy ? 'Checking…' : 'Unlock'}
          </button>

          <p className="lock-footnote">
            This gate keeps casual visitors out — it isn't a substitute for real access control. Contact the sports
            committee admin if you need the password.
          </p>
        </form>
      </div>
    );
  }

  return (
    <>
      {children}
      <button className="lock-btn" onClick={() => { lock(); setUnlocked(false); }} title="Lock this session">
        Lock
      </button>
    </>
  );
}
