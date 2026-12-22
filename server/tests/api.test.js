import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createStore } from '../src/store.js';
import { attachWebSocketHub } from '../src/ws.js';
import { createApp } from '../src/app.js';

function startTestServer() {
  const store = createStore({ dbPath: ':memory:', forceLocal: true });
  const server = http.createServer();
  const { wss, broadcast } = attachWebSocketHub(server, store);
  const app = createApp({ store, broadcast });
  server.on('request', app);

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        store,
        server,
        wss,
        baseUrl: `http://127.0.0.1:${port}`,
        wsUrl: `ws://127.0.0.1:${port}/ws`
      });
    });
  });
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const events = [];
    ws.on('message', (raw) => {
      events.push(JSON.parse(raw.toString()));
    });
    ws.on('open', () => resolve({ ws, events }));
    ws.on('error', reject);
  });
}

test('health endpoint, config endpoint, and unknown API routes', async (t) => {
  const ctx = await startTestServer();
  t.after(() => {
    ctx.wss.close();
    ctx.server.close();
    ctx.store.close();
  });

  const health = await fetch(`${ctx.baseUrl}/api/health`);
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.status, 'ok');
  assert.equal(healthBody.authMode, 'local');
  assert.ok(healthBody.timestamp);

  const cfg = await fetch(`${ctx.baseUrl}/api/config`);
  assert.equal(cfg.status, 200);
  const cfgBody = await cfg.json();
  assert.equal(cfgBody.authMode, 'local');

  const missing = await fetch(`${ctx.baseUrl}/api/does-not-exist`);
  assert.equal(missing.status, 404);
});

test('authentication flows: login, register, duplicate, invalid credentials, and session check', async (t) => {
  const ctx = await startTestServer();
  t.after(() => {
    ctx.wss.close();
    ctx.server.close();
    ctx.store.close();
  });

  const unauth = await fetch(`${ctx.baseUrl}/api/equipment`);
  assert.equal(unauth.status, 401);

  const badToken = await fetch(`${ctx.baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Bearer not-a-real-jwt' }
  });
  assert.equal(badToken.status, 401);

  const badLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'operator', password: 'wrong-password' })
  });
  assert.equal(badLogin.status, 401);

  const shortUser = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'ab', password: 'password123' })
  });
  assert.equal(shortUser.status, 400);

  const invalidChars = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'bad user!', password: 'password123' })
  });
  assert.equal(invalidChars.status, 400);

  const shortPass = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'marine_ops', password: '123' })
  });
  assert.equal(shortPass.status, 400);

  const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'marine_ops', password: 'password123' })
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.equal(regData.user.username, 'marine_ops');
  assert.equal(regData.user.role, 'operator');

  const dupRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'MARINE_OPS', password: 'password123' })
  });
  assert.equal(dupRes.status, 409);

  const meRes = await fetch(`${ctx.baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${regData.token}` }
  });
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.user.username, 'marine_ops');
});

test('equipment validation, filtering, error cases, and audit logs', async (t) => {
  const ctx = await startTestServer();
  t.after(() => {
    ctx.wss.close();
    ctx.server.close();
    ctx.store.close();
  });

  const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test_ops_1', password: 'password123' })
  });
  assert.equal(regRes.status, 201);
  const { token } = await regRes.json();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  const invalidStatusCreate = await fetch(`${ctx.baseUrl}/api/equipment`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Test ROV', type: 'ROV', status: 'Broken' })
  });
  assert.equal(invalidStatusCreate.status, 400);

  const emptyNameCreate = await fetch(`${ctx.baseUrl}/api/equipment`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: '   ', type: 'ROV', status: 'Available' })
  });
  assert.equal(emptyNameCreate.status, 400);

  const badIdPut = await fetch(`${ctx.baseUrl}/api/equipment/not-an-id`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ name: 'X', type: 'ROV', status: 'Available' })
  });
  assert.equal(badIdPut.status, 400);

  const missingPut = await fetch(`${ctx.baseUrl}/api/equipment/99999`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ name: 'X', type: 'ROV', status: 'Available' })
  });
  assert.equal(missingPut.status, 404);

  const missingPatch = await fetch(`${ctx.baseUrl}/api/equipment/99999/status`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status: 'Deployed' })
  });
  assert.equal(missingPatch.status, 404);

  const missingDelete = await fetch(`${ctx.baseUrl}/api/equipment/99999`, {
    method: 'DELETE',
    headers
  });
  assert.equal(missingDelete.status, 404);

  const createRes = await fetch(`${ctx.baseUrl}/api/equipment`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'DeepSea Altimeter PA500',
      type: 'Sensor',
      status: 'Available'
    })
  });
  assert.equal(createRes.status, 201);
  const { item: created } = await createRes.json();

  const searchRes = await fetch(
    `${ctx.baseUrl}/api/equipment?search=PA500&status=Available&type=Sensor`,
    { headers }
  );
  assert.equal(searchRes.status, 200);
  const searchData = await searchRes.json();
  assert.equal(searchData.items.length, 1);
  assert.equal(searchData.items[0].id, created.id);

  const updateRes = await fetch(`${ctx.baseUrl}/api/equipment/${created.id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      name: 'DeepSea Altimeter PA500-MK2',
      type: 'Sensor',
      status: 'Maintenance'
    })
  });
  assert.equal(updateRes.status, 200);
  const { item: updated } = await updateRes.json();
  assert.equal(updated.name, 'DeepSea Altimeter PA500-MK2');
  assert.equal(updated.status, 'Maintenance');

  const logsRes = await fetch(`${ctx.baseUrl}/api/equipment/logs?limit=5`, { headers });
  assert.equal(logsRes.status, 200);
  const { logs } = await logsRes.json();
  assert.ok(logs.length >= 2);
  assert.equal(logs[0].action, 'status_changed');
  assert.equal(logs[0].from_status, 'Available');
  assert.equal(logs[0].to_status, 'Maintenance');
});

test('multi-tab WebSocket consistency and invalid WS token rejection', async (t) => {
  const ctx = await startTestServer();
  t.after(() => {
    ctx.wss.close();
    ctx.server.close();
    ctx.store.close();
  });

  const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test_ops_1', password: 'password123' })
  });
  assert.equal(regRes.status, 201);
  const { token } = await regRes.json();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  const invalidWs = new WebSocket(`${ctx.wsUrl}?token=bad-token`);
  const closeCode = await new Promise((resolve) => {
    invalidWs.on('close', (code) => resolve(code));
  });
  assert.equal(closeCode, 4001);

  const tab1 = await connectWs(`${ctx.wsUrl}?token=${encodeURIComponent(token)}`);
  const tab2 = await connectWs(`${ctx.wsUrl}?token=${encodeURIComponent(token)}`);
  const tab3 = await connectWs(`${ctx.wsUrl}?token=${encodeURIComponent(token)}`);

  t.after(() => {
    tab1.ws.close();
    tab2.ws.close();
    tab3.ws.close();
  });

  const createRes = await fetch(`${ctx.baseUrl}/api/equipment`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'Thruster T500',
      type: 'Tooling',
      status: 'Available'
    })
  });
  const { item } = await createRes.json();

  for (const nextStatus of ['Deployed', 'Maintenance', 'Offline', 'Available']) {
    const patchRes = await fetch(`${ctx.baseUrl}/api/equipment/${item.id}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: nextStatus })
    });
    assert.equal(patchRes.status, 200);
  }

  const delRes = await fetch(`${ctx.baseUrl}/api/equipment/${item.id}`, {
    method: 'DELETE',
    headers
  });
  assert.equal(delRes.status, 200);

  await new Promise((r) => setTimeout(r, 120));

  for (const tab of [tab1, tab2, tab3]) {
    const names = tab.events.map((e) => e.event);
    assert.ok(names.includes('ws:connected'));
    assert.equal(names.filter((n) => n === 'equipment:created').length, 1);
    assert.equal(names.filter((n) => n === 'equipment:updated').length, 4);
    assert.equal(names.filter((n) => n === 'equipment:deleted').length, 1);

    const statuses = tab.events
      .filter((e) => e.event === 'equipment:updated')
      .map((e) => e.payload.item.status);
    assert.deepEqual(statuses, ['Deployed', 'Maintenance', 'Offline', 'Available']);
  }
});
