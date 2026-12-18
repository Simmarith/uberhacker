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
