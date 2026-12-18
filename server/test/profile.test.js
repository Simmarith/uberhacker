const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { io } = require('../../client/node_modules/socket.io-client');
const { randomBytes } = require('node:crypto');

test('signed saves follow game results and survive reconnects', { timeout: 8000 }, async t => {
  const server = spawn(process.execPath, [require.resolve('../src/server')], {
    env: { ...process.env, PORT: '0', SAVE_SECRET: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data');
  const port = String(line).trim().split(':').pop();
  const client = io('http://localhost:' + port, { auth: { legacy: { theme: 'ice' } }, reconnection: false });
  t.after(() => client.close());
  const next = async event => (await once(client, event))[0];
  const initial = await next('profile');
  assert.equal(initial.profile.theme, 'ice');
  client.emit('preferences', { wins: 100, earned: ['win'], toggle: 'win' });
  const locked = await next('profile');
  assert.deepEqual(locked.profile.gear, {});
  assert.equal(locked.profile.wins, 0);
  await client.emitWithAck('join', { room: 'TEST', username: 'Player' });
  client.emit('start', { targetScore: 1, concurrent: 1, types: ['fastType'] });
  const challenge = await next('challengeOpen');
  client.emit('answer', { challengeId: challenge.id, value: challenge.phrase });
  const won = await next('profile');
  assert.deepEqual(won.profile.earned, ['first', 'win']);
  client.emit('preferences', { toggle: 'first' });
  const roster = next('roomState');
  const equipped = await next('profile');
  assert.equal((await roster).players[0].gear.shader, 'Aurora');
  client.emit('leave');
  client.emit('importSave', initial.token);
  assert.equal((await next('profile')).profile.wins, 0);
  client.emit('importSave', equipped.token + 'x');
  const rejected = await next('profile');
  assert.match(rejected.error, /failed/);
  assert.equal(rejected.profile.wins, 0);
  client.emit('importSave', equipped.token);
  assert.deepEqual((await next('profile')).profile, equipped.profile);
  client.disconnect();
  client.auth = { token: equipped.token };
  client.connect();
  assert.deepEqual((await next('profile')).profile, equipped.profile);
});

test('missing key is generated once and reused across starts', t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'game-save-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'src'));
  const modulePath = path.join(dir, 'src/profile.js');
  fs.copyFileSync(require.resolve('../src/profile'), modulePath);
  const start = () => {
    require('node:child_process').execFileSync(process.execPath, [modulePath], {
      env: { ...process.env, SAVE_SECRET: '' },
    });
    return fs.readFileSync(path.join(dir, 'data/save.key'));
  };
  const generated = start();
  assert.equal(generated.length, 32);
  assert.deepEqual(start(), generated);
});

test('legacy progress unlocks tiers and only cosmetic milestones can be equipped', t => {
  const secret = randomBytes(32).toString('hex');
  const old = process.env.SAVE_SECRET;
  process.env.SAVE_SECRET = secret;
  const { attach } = require('../src/profile');
  if (old === undefined) delete process.env.SAVE_SECRET;
  else process.env.SAVE_SECRET = old;

  const legacy = { version: 1, wins: 9, clears: 9999, streak: 7, earned: ['win'], gear: { badge: '♛' } };
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const data = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(legacy);
  const token = data + '.' + require('node:crypto').createHmac('sha256', secret).update(data).digest('base64url');
  const socket = new (require('node:events').EventEmitter)();
  socket.handshake = { auth: { token } };
  let profile, catalog;
  socket.on('profile', result => {
    profile = result.profile;
    catalog ||= result.rewards;
  });
  const save = attach(socket, () => null, { allow: () => true });
  assert.equal(new Set(catalog.map(r => r.id)).size, 54);
  assert.deepEqual(profile.gear, legacy.gear);
  assert.ok(profile.earned.includes('five'));
  assert.ok(!profile.earned.includes('wins-10'));
  assert.equal(profile.days, 0);
  save.clear({ streak: 5, solved: 5, wrong: 0 }, true);
  assert.ok(profile.earned.includes('wins-10'));
  assert.ok(profile.earned.includes('infinity'));
  assert.ok(profile.earned.includes('perfect-1'));
  socket.emit('preferences', { toggle: 'wins-10' });
  assert.deepEqual(profile.gear, legacy.gear);
  save.clear({ streak: 1, solved: 1, wrong: 0 }, true);
  save.clear({ streak: 5, solved: 5, wrong: 1 }, true);
  assert.equal(profile.days, 1);
  assert.equal(profile.perfect, 1);
});
