// Admin login: the password is ADMIN_KEY; a signed, HttpOnly cookie keeps you logged in for 7 days.
const crypto = require('crypto');

const COOKIE = 'sid';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

function createAuth(adminKey) {
  const sign = (v) => crypto.createHmac('sha256', adminKey).update(String(v)).digest('hex');
  const sha = (v) => crypto.createHash('sha256').update(String(v)).digest();
  const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
  const fails = new Map(); // ip -> { count, until }

  const makeToken = () => {
    const exp = Date.now() + TTL_MS;
    return `${exp}.${sign(exp)}`;
  };

  const isValid = (token) => {
    const [exp, sig] = String(token || '').split('.');
    return Boolean(exp && sig && Number(exp) > Date.now() && safeEqual(sig, sign(exp)));
  };

  const readCookie = (req) => {
    const part = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`));
    return part ? decodeURIComponent(part.slice(COOKIE.length + 1)) : '';
  };

  return {
    requireAuth(req, res, next) {
      if (isValid(readCookie(req))) return next();
      res.status(401).json({ error: 'Not logged in' });
    },

    login(req, res) {
      const f = fails.get(req.ip);
      if (f && f.until > Date.now()) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });

      if (!safeEqual(req.body?.password || '', adminKey)) {
        const count = (f?.count || 0) + 1;
        fails.set(req.ip, { count, until: count >= MAX_FAILS ? Date.now() + LOCK_MS : 0 });
        return res.status(401).json({ error: 'Wrong admin key' });
      }

      fails.delete(req.ip);
      const secure = req.secure ? '; Secure' : '';
      res.setHeader('Set-Cookie', `${COOKIE}=${makeToken()}; HttpOnly; Path=/; Max-Age=${TTL_MS / 1000}; SameSite=Strict${secure}`);
      res.json({ ok: true });
    },

    logout(_req, res) {
      res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Strict`);
      res.json({ ok: true });
    },
  };
}

module.exports = { createAuth };
