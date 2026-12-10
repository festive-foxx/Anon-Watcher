const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');
const { createAccountService } = require('../account');

test('accounts register, authenticate, sync library data, and logout securely', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'anon-watcher-accounts-'));
  const child = spawn(process.execPath, [join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '0',
      NODE_ENV: 'test',
      SMTP_URL: '',
      MAIL_FROM: '',
      APP_BASE_URL: '',
      ANON_WATCHER_DB: join(directory, 'accounts.sqlite'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let errorOutput = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { errorOutput += chunk; });

  try {
    const port = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not start. ${errorOutput}`)), 10000);
      child.once('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.stdout.on('data', (chunk) => {
        const match = `${output}${chunk}`.match(/ready at http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) {
          clearTimeout(timeout);
          resolve(Number(match[1]));
        }
      });

      test('password reset emails a one-time token and invalidates prior sessions', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'anon-watcher-reset-'));
        const emails = [];
        const service = createAccountService({
          databasePath: join(directory, 'accounts.sqlite'),
          appBaseUrl: 'https://watch.example/Anon-Watcher/',
          mailFrom: 'noreply@example.com',
          mailer: { sendMail: async (email) => emails.push(email) },
        });
        const server = createServer(async (request, response) => {
          const url = new URL(request.url, 'http://localhost');
          if (!await service.handle(request, response, url)) {
            response.writeHead(404).end();
          }
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const address = server.address();
        const origin = `http://127.0.0.1:${address.port}`;
        const request = (path, method, body, cookie = '') => fetch(`${origin}${path}`, {
          method,
          headers: {
            'x-requested-with': 'AnonWatcher',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(cookie ? { cookie } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });

        try {
          const registration = await request('/api/auth/register', 'POST', {
            email: 'reset@example.com',
            password: 'a secure original password',
            termsVersion: '2026-12-09',
            policiesVersion: '2026-12-09',
          });
          const oldCookie = registration.headers.get('set-cookie').split(';', 1)[0];
          const resetRequest = await request('/api/auth/request-reset', 'POST', { email: 'reset@example.com' });
          assert.equal(resetRequest.status, 200);
          assert.equal(emails.length, 1);
          const token = emails[0].text.match(/#reset=([A-Za-z0-9_-]{43})/)?.[1];
          assert.ok(token);

          const reset = await request('/api/auth/reset-password', 'POST', {
            token,
            password: 'a secure replacement password',
          });
          assert.equal(reset.status, 200);
          const newCookie = reset.headers.get('set-cookie').split(';', 1)[0];
          const oldSession = await request('/api/auth/me', 'GET', undefined, oldCookie);
          const newSession = await request('/api/auth/me', 'GET', undefined, newCookie);
          assert.equal((await oldSession.json()).user, null);
          assert.equal((await newSession.json()).user.email, 'reset@example.com');

          const reusedToken = await request('/api/auth/reset-password', 'POST', {
            token,
            password: 'another secure password',
          });
          assert.equal(reusedToken.status, 400);
          const oldPassword = await request('/api/auth/login', 'POST', {
            email: 'reset@example.com',
            password: 'a secure original password',
          });
          assert.equal(oldPassword.status, 401);
          const newPassword = await request('/api/auth/login', 'POST', {
            email: 'reset@example.com',
            password: 'a secure replacement password',
          });
          assert.equal(newPassword.status, 200);
        } finally {
          await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
          service.close();
          await rm(directory, { recursive: true, force: true });
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`Server exited with ${code}. ${errorOutput}`));
      });
    });
    const origin = `http://127.0.0.1:${port}`;
    const termsPage = await fetch(`${origin}/terms.html`);
    const policiesPage = await fetch(`${origin}/community-policies.html`);
    assert.equal(termsPage.status, 200);
    assert.match(await termsPage.text(), /Terms of Service/);
    assert.equal(policiesPage.status, 200);
    assert.match(await policiesPage.text(), /Community Policies/);
    const request = (path, method = 'GET', body, cookie = '') => fetch(`${origin}${path}`, {
      method,
      headers: {
        ...(method === 'GET' ? {} : { 'x-requested-with': 'AnonWatcher' }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(cookie ? { cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    const registration = await request('/api/auth/register', 'POST', {
      email: 'Watcher@example.com',
      password: 'a secure test password',
      termsVersion: '2026-12-09',
      policiesVersion: '2026-12-09',
    });
    assert.equal(registration.status, 201);
    const setCookie = registration.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    const cookie = setCookie.split(';', 1)[0];

    const duplicate = await request('/api/auth/register', 'POST', {
      email: 'watcher@example.com',
      password: 'a secure test password',
      termsVersion: '2026-12-09',
      policiesVersion: '2026-12-09',
    });
    assert.equal(duplicate.status, 409);

    const identity = await request('/api/auth/me', 'GET', undefined, cookie);
    const identityUser = (await identity.json()).user;
    assert.equal(identityUser.email, 'watcher@example.com');
    assert.equal(identityUser.termsVersion, '2026-12-09');
    assert.equal(identityUser.policiesVersion, '2026-12-09');
    assert.equal(identityUser.status, 'active');

    const save = await request('/api/account/library', 'PUT', {
      kind: 'saved',
      entries: [{ kind: 'video', id: 'abcdefghijk', title: 'Saved video', savedAt: 123 }],
    }, cookie);
    assert.equal(save.status, 200);
    const libraryResponse = await request('/api/account/library', 'GET', undefined, cookie);
    const library = await libraryResponse.json();
    assert.equal(library.saved[0].key, 'video:abcdefghijk');

    const wrongOrigin = await fetch(`${origin}/api/account/library`, {
      method: 'PUT',
      headers: {
        origin: 'https://other.example',
        'x-requested-with': 'AnonWatcher',
        'content-type': 'application/json',
        cookie,
      },
      body: JSON.stringify({ kind: 'saved', entries: [] }),
    });
    assert.equal(wrongOrigin.status, 403);

    const unavailableRecovery = await request('/api/auth/request-reset', 'POST', { email: 'watcher@example.com' });
    assert.equal(unavailableRecovery.status, 503);

    const logout = await request('/api/auth/logout', 'POST', undefined, cookie);
    assert.equal(logout.status, 200);
    const signedOut = await request('/api/auth/me', 'GET', undefined, cookie);
    assert.equal((await signedOut.json()).user, null);

    const login = await request('/api/auth/login', 'POST', {
      email: 'WATCHER@example.com',
      password: 'a secure test password',
    });
    assert.equal(login.status, 200);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit').catch(() => {});
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test('admin bootstrap is one-time and moderation strikes enforce warning, suspension, and ban', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'anon-watcher-moderation-'));
  const service = createAccountService({
    databasePath: join(directory, 'accounts.sqlite'),
    adminBootstrapToken: 'one-time-test-bootstrap-secret-with-32-chars',
  });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (!await service.handle(request, response, url)) response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const request = (path, method = 'GET', body, cookie = '') => fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(method === 'GET' ? {} : { 'x-requested-with': 'AnonWatcher' }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  try {
    const missingConsent = await request('/api/auth/register', 'POST', {
      email: 'victim@example.com',
      password: 'a secure test password',
    });
    assert.equal(missingConsent.status, 400);

    const adminRegistration = await request('/api/auth/register', 'POST', {
      email: 'FestiveFox1234@gmail.com',
      password: 'a secure admin test password',
      termsVersion: '2026-12-09',
      policiesVersion: '2026-12-09',
    });
    const adminCookie = adminRegistration.headers.get('set-cookie').split(';', 1)[0];
    assert.equal((await adminRegistration.json()).user.isAdmin, false);

    const invalidBootstrap = await request('/api/admin/bootstrap', 'POST', { token: 'wrong-token' }, adminCookie);
    assert.equal(invalidBootstrap.status, 403);
    const activation = await request('/api/admin/bootstrap', 'POST', {
      token: 'one-time-test-bootstrap-secret-with-32-chars',
    }, adminCookie);
    assert.equal(activation.status, 200);
    assert.equal((await activation.json()).user.isAdmin, true);
    const reusedActivation = await request('/api/admin/bootstrap', 'POST', {
      token: 'one-time-test-bootstrap-secret-with-32-chars',
    }, adminCookie);
    assert.equal(reusedActivation.status, 409);

    const victimRegistration = await request('/api/auth/register', 'POST', {
      email: 'victim@example.com',
      password: 'a secure victim test password',
      termsVersion: '2026-12-09',
      policiesVersion: '2026-12-09',
    });
    const victimCookie = victimRegistration.headers.get('set-cookie').split(';', 1)[0];
    const victimId = (await victimRegistration.json()).user.id;
    const noAdminAccess = await request('/api/admin/dashboard', 'GET', undefined, victimCookie);
    assert.equal(noAdminAccess.status, 403);

    const violations = [
      { status: 'active', strikeNumber: 1 },
      { status: 'suspended', strikeNumber: 2 },
      { status: 'banned', strikeNumber: 3 },
    ];
    for (const violation of violations) {
      const response = await request(`/api/admin/users/${victimId}/strikes`, 'POST', {
        reason: 'Harassment or bullying',
        details: `Test strike ${violation.strikeNumber}`,
      }, adminCookie);
      assert.equal(response.status, 201);
      const result = await response.json();
      assert.equal(result.strikeNumber, violation.strikeNumber);
      assert.equal(result.status, violation.status);
    }

    const dashboardResponse = await request('/api/admin/dashboard', 'GET', undefined, adminCookie);
    const dashboard = await dashboardResponse.json();
    assert.equal(dashboard.totalViolations, 3);
    assert.equal(dashboard.activeUsers, 1);
    const victim = dashboard.users.find((user) => user.id === victimId);
    assert.equal(victim.status, 'banned');
    assert.equal(victim.strikes.length, 3);
    assert.equal(victim.strikes[0].reason, 'Harassment or bullying');
    const bannedLibrary = await request('/api/account/library', 'GET', undefined, victimCookie);
    assert.equal(bannedLibrary.status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    service.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('sessions survive service restarts and Anon Watcher comments require an active account', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'anon-watcher-comments-'));
  const databasePath = join(directory, 'accounts.sqlite');
  let service = createAccountService({ databasePath });
  let server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (!await service.handle(request, response, url)) response.writeHead(404).end();
  });
  const listen = async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const closeServer = async () => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  let origin = await listen();
  const request = (path, method = 'GET', body, cookie = '') => fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(method === 'GET' ? {} : { 'x-requested-with': 'AnonWatcher' }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  try {
    const registration = await request('/api/auth/register', 'POST', {
      email: 'comments@example.com',
      password: 'a secure comments password',
      termsVersion: '2026-12-09',
      policiesVersion: '2026-12-09',
    });
    const cookie = registration.headers.get('set-cookie').split(';', 1)[0];
    const videoId = 'abcdefghijk';
    const unauthorizedPost = await request(`/api/videos/${videoId}/comments/anon`, 'POST', {
      body: 'Should not be accepted',
    });
    assert.equal(unauthorizedPost.status, 401);

    const post = await request(`/api/videos/${videoId}/comments/anon`, 'POST', {
      body: 'A helpful comment',
    }, cookie);
    assert.equal(post.status, 201);
    assert.equal((await post.json()).comment.body, 'A helpful comment');

    await closeServer();
    service.close();
    service = createAccountService({ databasePath });
    server = createServer(async (incoming, response) => {
      const url = new URL(incoming.url, 'http://localhost');
      if (!await service.handle(incoming, response, url)) response.writeHead(404).end();
    });
    origin = await listen();

    const identity = await request('/api/auth/me', 'GET', undefined, cookie);
    assert.equal((await identity.json()).user.email, 'comments@example.com');
    const comments = await request(`/api/videos/${videoId}/comments/anon`);
    assert.deepEqual((await comments.json()).comments.map((comment) => comment.body), ['A helpful comment']);
    const emptyPost = await request(`/api/videos/${videoId}/comments/anon`, 'POST', { body: '  ' }, cookie);
    assert.equal(emptyPost.status, 400);
  } finally {
    if (server.listening) await closeServer();
    service.close();
    await rm(directory, { recursive: true, force: true });
  }
});
