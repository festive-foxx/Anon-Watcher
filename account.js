const { createHash, randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto');
const { chmodSync, mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { promisify } = require('node:util');
const Database = require('better-sqlite3');
const nodemailer = require('nodemailer');
const { moderateComment } = require('./moderation');

const scrypt = promisify(scryptCallback);
const sessionCookie = 'anon_watcher_session';
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const resetLifetimeMs = 60 * 60 * 1000;
const suspensionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const termsVersion = '2026-12-10';
const policiesVersion = '2026-12-10';
const maxBodyBytes = 1024 * 1024;
const limiter = new Map();

function createError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  response.end(JSON.stringify(body));
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function validEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw createError('Use a password between 12 and 128 characters.');
  }
}

function statusForStrikes(strikes, now = Date.now()) {
  if (strikes.length >= 3) return { status: 'banned', suspendedUntil: null };
  const secondStrike = strikes.find((strike) => strike.strike_number === 2);
  if (secondStrike && secondStrike.created_at + suspensionLifetimeMs > now) {
    return { status: 'suspended', suspendedUntil: secondStrike.created_at + suspensionLifetimeMs };
  }
  return { status: 'active', suspendedUntil: null };
}

function getCookie(request) {
  const prefix = `${sessionCookie}=`;
  const value = (request.headers.cookie || '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(prefix))?.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(value || '') ? value : '';
}

function makeSessionCookie(token, secure) {
  return `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sessionLifetimeMs / 1000}${secure ? '; Secure' : ''}`;
}

function clearSessionCookie(secure) {
  return `${sessionCookie}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) throw createError('The request body is too large.', 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('Expected an object');
    }
    return body;
  } catch {
    throw createError('Send a valid JSON request body.');
  }
}

function checkRequestOrigin(request) {
  if (request.headers['x-requested-with'] !== 'AnonWatcher') {
    throw createError('This request could not be verified.', 403);
  }
  if (!request.headers.origin) return;
  try {
    if (new URL(request.headers.origin).host !== request.headers.host) {
      throw createError('This request could not be verified.', 403);
    }
  } catch (error) {
    if (error.status) throw error;
    throw createError('This request could not be verified.', 403);
  }
}

function takeRateLimit(request, action, limit) {
  const key = `${request.socket.remoteAddress || 'unknown'}:${action}`;
  const now = Date.now();
  if (limiter.size > 10000) {
    for (const [limiterKey, entry] of limiter) {
      if (entry.resetAt <= now) limiter.delete(limiterKey);
    }
  }
  const entry = limiter.get(key);
  if (!entry || entry.resetAt <= now) {
    limiter.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return;
  }
  if (entry.count >= limit) throw createError('Too many attempts. Please wait and try again later.', 429);
  entry.count += 1;
}

function normalizeLibrary(kind, entries) {
  if (!Array.isArray(entries)) throw createError('Library data must be a list.');
  const limits = { saved: 250, history: 50, searches: 8, subscriptions: 100 };
  if (entries.length > limits[kind]) throw createError(`The ${kind} list is too large.`);
  if (kind === 'searches') {
    return entries.map((entry) => {
      if (!entry || typeof entry.query !== 'string' || !entry.query.trim() || entry.query.length > 160
        || !['all', 'video', 'playlist', 'channel'].includes(entry.type)) {
        throw createError('A recent search has invalid data.');
      }
      return { query: entry.query.trim(), type: entry.type };
    });
  }
  if (kind === 'subscriptions') {
    return entries.map((entry) => {
      if (!entry || typeof entry.channelId !== 'string'
        || !/^[A-Za-z0-9_-]{20,64}$/.test(entry.channelId)
        || typeof entry.title !== 'string' || entry.title.length > 500
        || (entry.thumbnail !== undefined && (typeof entry.thumbnail !== 'string' || entry.thumbnail.length > 2048))
        || (entry.latestVideoId !== undefined
          && (typeof entry.latestVideoId !== 'string'
            || (entry.latestVideoId && !/^[A-Za-z0-9_-]{11}$/.test(entry.latestVideoId))))) {
        throw createError('A subscription has invalid data.');
      }
      return {
        channelId: entry.channelId,
        title: entry.title,
        thumbnail: typeof entry.thumbnail === 'string' ? entry.thumbnail : '',
        latestVideoId: typeof entry.latestVideoId === 'string' ? entry.latestVideoId : '',
      };
    });
  }
  return entries.map((entry) => {
    if (!entry || !['video', 'playlist', 'media'].includes(entry.kind)
      || typeof entry.title !== 'string' || entry.title.length > 500) {
      throw createError('A library item has invalid data.');
    }
    let id;
    let url;
    if (entry.kind === 'video' || entry.kind === 'playlist') {
      const idPattern = entry.kind === 'video' ? /^[A-Za-z0-9_-]{11}$/ : /^[A-Za-z0-9_-]{11,128}$/;
      if (typeof entry.id !== 'string' || !idPattern.test(entry.id)) {
        throw createError('A library item has an invalid ID.');
      }
      id = entry.id;
    } else {
      try {
        const parsed = new URL(entry.url);
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || entry.url.length > 2048) {
          throw new Error('Invalid URL');
        }
        url = parsed.toString();
      } catch {
        throw createError('A saved media item has an invalid URL.');
      }
    }
    const timeKey = kind === 'saved' ? 'savedAt' : 'playedAt';
    const timestamp = Number.isSafeInteger(entry[timeKey]) ? entry[timeKey] : Date.now();
    return {
      kind: entry.kind,
      ...(id ? { id } : { url }),
      title: entry.title,
      key: entry.kind === 'media' ? url : `${entry.kind}:${id}`,
      [timeKey]: timestamp,
    };
  });
}

function createAccountService(options = {}) {
  const configuredDatabasePath = options.databasePath || process.env.ANON_WATCHER_DB;
  const databasePath = resolve(configuredDatabasePath || resolve(__dirname, 'data/anon-watcher.sqlite'));
  mkdirSync(dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);
  chmodSync(databasePath, 0o600);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      terms_version TEXT,
      policies_version TEXT,
      accepted_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_library (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('saved', 'history', 'searches', 'subscriptions')),
      entries_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind)
    );
    CREATE TABLE IF NOT EXISTS video_comments (
      id INTEGER PRIMARY KEY,
      video_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS video_comments_video_created
      ON video_comments(video_id, created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS moderation_strikes (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      admin_user_id INTEGER NOT NULL REFERENCES users(id),
      strike_number INTEGER NOT NULL CHECK (strike_number BETWEEN 1 AND 3),
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS moderation_strikes_user_created
      ON moderation_strikes(user_id, created_at DESC);
  `);
  const accountLibrarySchema = database.prepare(`
    SELECT sql FROM sqlite_master
    WHERE type = 'table' AND name = 'account_library'
  `).get();
  if (accountLibrarySchema?.sql && !accountLibrarySchema.sql.includes("'subscriptions'")) {
    database.exec(`
      CREATE TABLE account_library_subscriptions_migration (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('saved', 'history', 'searches', 'subscriptions')),
        entries_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, kind)
      );
      INSERT INTO account_library_subscriptions_migration
        SELECT user_id, kind, entries_json, updated_at FROM account_library;
      DROP TABLE account_library;
      ALTER TABLE account_library_subscriptions_migration RENAME TO account_library;
    `);
  }
  const userColumns = new Set(database.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
  for (const [column, definition] of [
    ['terms_version', 'TEXT'],
    ['policies_version', 'TEXT'],
    ['accepted_at', 'INTEGER'],
  ]) {
    if (!userColumns.has(column)) database.exec(`ALTER TABLE users ADD COLUMN ${column} ${definition}`);
  }

  const secureCookie = process.env.NODE_ENV === 'production';
  const smtpUrl = process.env.SMTP_URL || '';
  const mailFrom = options.mailFrom ?? process.env.MAIL_FROM ?? '';
  const appBaseUrl = options.appBaseUrl ?? process.env.APP_BASE_URL ?? '';
  const mailer = options.mailer ?? (smtpUrl && mailFrom && appBaseUrl
    ? nodemailer.createTransport(smtpUrl, {
      requireTLS: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    })
    : null);
  if (mailer) {
    let baseUrl;
    try {
      baseUrl = new URL(appBaseUrl);
    } catch {
      throw new Error('APP_BASE_URL must be a valid web URL.');
    }
    if (!['https:', 'http:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password
      || baseUrl.search || baseUrl.hash || (secureCookie && baseUrl.protocol !== 'https:')) {
      throw new Error('APP_BASE_URL must be an HTTPS URL in production, without credentials, query, or fragment.');
    }
  }
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  database.prepare('DELETE FROM password_resets WHERE expires_at <= ?').run(Date.now());

  function userDetails(user) {
    if (!user) return null;
    const strikes = database.prepare(`
      SELECT moderation_strikes.strike_number, moderation_strikes.reason, moderation_strikes.details,
        moderation_strikes.created_at, admins.email AS admin_email
      FROM moderation_strikes
      JOIN users AS admins ON admins.id = moderation_strikes.admin_user_id
      WHERE moderation_strikes.user_id = ?
      ORDER BY moderation_strikes.strike_number DESC
    `).all(user.id);
    const { status, suspendedUntil } = statusForStrikes(strikes);
    return {
      id: user.id,
      email: user.email,
      status,
      strikeCount: strikes.length,
      suspendedUntil,
      strikes,
      termsVersion: user.terms_version || null,
      policiesVersion: user.policies_version || null,
      acceptedAt: user.accepted_at || null,
    };
  }

  function getUser(request) {
    const token = getCookie(request);
    if (!token) return null;
    const row = database.prepare(`
      SELECT users.id, users.email, users.terms_version,
        users.policies_version, users.accepted_at
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hashToken(token), Date.now());
    return userDetails(row);
  }

  function issueSession(user, response) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + sessionLifetimeMs;
    database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(hashToken(token), user.id, expiresAt);
    response.setHeader('set-cookie', makeSessionCookie(token, secureCookie));
    return userDetails(user);
  }

  function authResponse(request, response) {
    const user = getUser(request);
    const token = getCookie(request);
    const headers = {};
    if (user && token) {
      const expiresAt = Date.now() + sessionLifetimeMs;
      database.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
        .run(expiresAt, hashToken(token));
      headers['set-cookie'] = makeSessionCookie(token, secureCookie);
    }
    sendJson(response, 200, { user }, headers);
  }

  async function handle(request, response, requestUrl) {
    const { pathname } = requestUrl;
    const anonCommentsMatch = pathname.match(/^\/api\/videos\/([A-Za-z0-9_-]{11})\/comments\/anon$/);
    if (!pathname.startsWith('/api/auth/') && !pathname.startsWith('/api/account/')
      && !anonCommentsMatch) return false;
    try {
      const method = request.method;
      const action = pathname.split('/').pop();
      if (method === 'GET' && pathname === '/api/auth/me') {
        authResponse(request, response);
        return true;
      }
      if (['POST', 'PUT', 'DELETE'].includes(method)) checkRequestOrigin(request);

      if (method === 'POST' && pathname === '/api/auth/register') {
        takeRateLimit(request, 'register', 8);
        const body = await readJson(request);
        const email = validEmail(body.email);
        if (!email) throw createError('Enter a valid email address.');
        validatePassword(body.password);
        if (body.termsVersion !== termsVersion || body.policiesVersion !== policiesVersion) {
          throw createError('Accept the current Terms of Service and Community Policies to create an account.');
        }
        const salt = randomBytes(16).toString('hex');
        const passwordHash = (await scrypt(body.password, salt, 64)).toString('hex');
        const acceptedAt = Date.now();
        let result;
        try {
          result = database.prepare(`
            INSERT INTO users (email, salt, password_hash, created_at, terms_version, policies_version, accepted_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(email, salt, passwordHash, acceptedAt, termsVersion, policiesVersion, acceptedAt);
        } catch (error) {
          if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            throw createError('An account with that email already exists. Sign in or use Forgot password.', 409);
          }
          throw error;
        }
        const user = database.prepare(`
          SELECT id, email, terms_version, policies_version, accepted_at FROM users WHERE id = ?
        `).get(result.lastInsertRowid);
        sendJson(response, 201, { user: issueSession(user, response) });
        return true;
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        takeRateLimit(request, 'login', 10);
        const body = await readJson(request);
        const email = validEmail(body.email);
        const user = email && database.prepare(`
          SELECT id, email, salt, password_hash, terms_version, policies_version, accepted_at
          FROM users WHERE email = ?
        `).get(email);
        const salt = user?.salt || 'anon-watcher-invalid-user-salt';
        const actualHash = await scrypt(typeof body.password === 'string' ? body.password : '', salt, 64);
        const expectedHash = Buffer.from(user?.password_hash || '0'.repeat(128), 'hex');
        if (!user || !timingSafeEqual(actualHash, expectedHash)) {
          throw createError('Invalid email or password.', 401);
        }
        sendJson(response, 200, { user: issueSession(user, response) });
        return true;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const token = getCookie(request);
        if (token) database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
        sendJson(response, 200, { user: null }, { 'set-cookie': clearSessionCookie(secureCookie) });
        return true;
      }

      if (method === 'POST' && pathname === '/api/auth/request-reset') {
        takeRateLimit(request, 'reset-request', 5);
        const body = await readJson(request);
        const email = validEmail(body.email);
        if (!mailer) {
          throw createError('Password recovery is not configured. Set SMTP_URL, MAIL_FROM, and APP_BASE_URL.', 503);
        }
        const responseBody = { message: 'If an account exists for that email, password reset instructions will be sent.' };
        if (!email) {
          sendJson(response, 200, responseBody);
          return true;
        }
        const user = database.prepare('SELECT id, email FROM users WHERE email = ?').get(email);
        if (!user) {
          sendJson(response, 200, responseBody);
          return true;
        }
        const token = randomBytes(32).toString('base64url');
        database.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
        database.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
          .run(hashToken(token), user.id, Date.now() + resetLifetimeMs);
        const baseUrl = appBaseUrl.endsWith('/') ? appBaseUrl : `${appBaseUrl}/`;
        const resetUrl = new URL(baseUrl);
        resetUrl.hash = new URLSearchParams({ reset: token }).toString();
        try {
          await mailer.sendMail({
            from: mailFrom,
            to: user.email,
            subject: 'Reset your Anon Watcher password',
            text: `Use this link within one hour to reset your Anon Watcher password:\n\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
          });
        } catch (error) {
          database.prepare('DELETE FROM password_resets WHERE token_hash = ?').run(hashToken(token));
          console.error(`Password recovery email could not be sent: ${error.message}`);
          throw createError('Password recovery email could not be sent. Check the server mail configuration.', 503);
        }
        sendJson(response, 200, responseBody);
        return true;
      }

      if (method === 'POST' && pathname === '/api/auth/reset-password') {
        takeRateLimit(request, 'reset', 10);
        const body = await readJson(request);
        validatePassword(body.password);
        if (typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) {
          throw createError('This password reset link is invalid or expired.', 400);
        }
        const reset = database.prepare(`
          SELECT users.id, users.email, users.terms_version,
            users.policies_version, users.accepted_at
          FROM password_resets JOIN users ON users.id = password_resets.user_id
          WHERE password_resets.token_hash = ? AND password_resets.expires_at > ?
        `).get(hashToken(body.token), Date.now());
        if (!reset) throw createError('This password reset link is invalid or expired.', 400);
        const salt = randomBytes(16).toString('hex');
        const passwordHash = (await scrypt(body.password, salt, 64)).toString('hex');
        const update = database.transaction(() => {
          database.prepare('UPDATE users SET salt = ?, password_hash = ? WHERE id = ?')
            .run(salt, passwordHash, reset.id);
          database.prepare('DELETE FROM sessions WHERE user_id = ?').run(reset.id);
          database.prepare('DELETE FROM password_resets WHERE user_id = ?').run(reset.id);
        });
        update();
        sendJson(response, 200, { user: issueSession(reset, response) });
        return true;
      }

      if (method === 'GET' && pathname === '/api/account/library') {
        const user = getUser(request);
        if (!user) throw createError('Sign in to sync your library.', 401);
        if (user.status !== 'active') throw createError('Account library access is unavailable while this account is restricted.', 403);
        const rows = database.prepare('SELECT kind, entries_json FROM account_library WHERE user_id = ?').all(user.id);
        const library = { saved: [], history: [], searches: [], subscriptions: [] };
        for (const row of rows) library[row.kind] = JSON.parse(row.entries_json);
        sendJson(response, 200, library);
        return true;
      }

      if (method === 'PUT' && pathname === '/api/account/library') {
        const user = getUser(request);
        if (!user) throw createError('Sign in to sync your library.', 401);
        if (user.status !== 'active') throw createError('Account library changes are unavailable while this account is restricted.', 403);
        const body = await readJson(request);
        if (!['saved', 'history', 'searches', 'subscriptions'].includes(body.kind)) throw createError('Choose a valid library list.');
        const entries = normalizeLibrary(body.kind, body.entries);
        database.prepare(`
          INSERT INTO account_library (user_id, kind, entries_json, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id, kind) DO UPDATE SET entries_json = excluded.entries_json, updated_at = excluded.updated_at
        `).run(user.id, body.kind, JSON.stringify(entries), Date.now());
        sendJson(response, 200, { saved: true });
        return true;
      }

      if (method === 'GET' && anonCommentsMatch) {
        const comments = database.prepare(`
          SELECT id, user_id, body, created_at
          FROM video_comments WHERE video_id = ?
          ORDER BY created_at DESC, id DESC LIMIT 50
        `).all(anonCommentsMatch[1]).map((comment) => ({
          id: comment.id,
          author: `Member ${comment.user_id}`,
          body: comment.body,
          createdAt: comment.created_at,
        }));
        sendJson(response, 200, { comments });
        return true;
      }

      if (method === 'POST' && anonCommentsMatch) {
        takeRateLimit(request, 'comment-post', 15);
        const user = getUser(request);
        if (!user) throw createError('Sign in to post an Anon Watcher comment.', 401);
        if (user.status !== 'active') throw createError('Restricted accounts cannot post comments.', 403);
        const body = await readJson(request);
        if (typeof body.body !== 'string' || !body.body.trim() || body.body.trim().length > 1000) {
          throw createError('Comments must contain 1 to 1000 characters.');
        }
        const moderation = moderateComment(body.body.trim());
        if (!moderation.allowed) {
          throw createError(`Automated moderation blocked this comment for ${moderation.reason}.`, 422);
        }
        const createdAt = Date.now();
        const result = database.prepare(`
          INSERT INTO video_comments (video_id, user_id, body, created_at) VALUES (?, ?, ?, ?)
        `).run(anonCommentsMatch[1], user.id, body.body.trim(), createdAt);
        sendJson(response, 201, {
          comment: {
            id: result.lastInsertRowid,
            author: `Member ${user.id}`,
            body: body.body.trim(),
            createdAt,
          },
        });
        return true;
      }

      if (pathname.startsWith('/api/auth/') || pathname.startsWith('/api/account/')) {
        throw createError(`Unsupported account request: ${action}.`, 404);
      }
    } catch (error) {
      sendJson(response, error.status || 500, { error: error.message || 'The account request could not be completed.' });
      return true;
    }
    return false;
  }

  return { handle, close: () => database.close() };
}

module.exports = { createAccountService };
