// auth.js
// -----------------------------------------------------------------------------
// This is a static site (GitHub Pages) — no server, no database — so there is
// no way to do a real, secure login here. Anything shipped to the browser can
// be read by anyone who opens dev tools. What this gives you instead is a soft
// gate: enough to keep casual visitors from wandering in, which is all a
// static site can honestly offer. If real access control ever matters, that
// needs a backend.
//
// TO CHANGE THE PASSWORD:
//   1. Open a browser console (or Node) and run:
//        crypto.subtle.digest('SHA-256', new TextEncoder().encode('yourNewPassword'))
//          .then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join('')))
//      (or in Node: require('crypto').createHash('sha256').update('yourNewPassword').digest('hex'))
//   2. Paste the printed hash below as PASSWORD_HASH.
//
// Current default password: "SportsAtLUMS2026" — change this before the site
// goes out to anyone you don't fully trust.
// -----------------------------------------------------------------------------

const PASSWORD_HASH = '8831a678c7d31cd4e56a4341bf478b703a7c0e4b4825fb546f852db1b09bd807';

const SESSION_KEY = 'sal_unlocked_session';
const REMEMBER_KEY = 'sal_unlocked_until';
const REMEMBER_DAYS = 30;

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function checkPassword(candidate) {
  const hash = await sha256Hex((candidate || '').trim());
  return hash === PASSWORD_HASH;
}

export function isUnlocked() {
  if (sessionStorage.getItem(SESSION_KEY) === '1') return true;
  const until = Number(localStorage.getItem(REMEMBER_KEY) || 0);
  return until > Date.now();
}

export function unlock(remember) {
  sessionStorage.setItem(SESSION_KEY, '1');
  if (remember) {
    localStorage.setItem(REMEMBER_KEY, String(Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000));
  }
}

export function lock() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(REMEMBER_KEY);
}
