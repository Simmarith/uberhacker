const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io } = require('../../client/node_modules/socket.io-client');
const { randomBytes } = require('node:crypto');
const { startServer } = require('./helpers');

test('signed saves follow game results and survive reconnects', { timeout: 8000 }, async t => {
  const client = io(await startServer(t), { auth: { legacy: { theme: 'ice' } }, reconnection: false });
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

  const legacy = {
    version: 1, wins: 9, clears: 9999, streak: 7, practice: 9, earned: ['win'], gear: { badge: '♛' },
    loungeDays: 5, last_loungeDays: '2025-01-01',
  };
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
  assert.equal(new Set(catalog.map(r => r.id)).size, 141);
  assert.equal(catalog.filter(r => r.slot).length, 24);
  assert.equal(catalog.find(r => r.id === 'practice-10').name, 'Warm-up 2');
  assert.deepEqual(profile.gear, legacy.gear);
  assert.ok(profile.earned.includes('five'));
  assert.ok(!profile.earned.includes('wins-10'));
  assert.ok(profile.earned.includes('streak-7'));
  assert.ok(!profile.earned.includes('practice-10'));
  assert.equal(profile.days, 0);
  assert.equal(profile.multiplayerDays, 5);
  assert.equal(profile.last_multiplayerDays, '2025-01-01');
  assert.ok(profile.earned.includes('multiplayerDays-5'));
  assert.equal(profile.loungeDays, undefined);
  socket.emit('preferences', { toggle: 'practice-10' });
  assert.deepEqual(profile.gear, legacy.gear);
  save.clear({ streak: 5, solved: 5, wrong: 0 }, true);
  assert.ok(profile.earned.includes('wins-10'));
  assert.ok(profile.earned.includes('infinity'));
  assert.ok(profile.earned.includes('perfect-1'));
  socket.emit('preferences', { toggle: 'wins-10' });
  assert.deepEqual(profile.gear, legacy.gear);
  socket.emit('preferences', { toggle: 'streak-7' });
  assert.equal(profile.gear.effect, 'Echo');
  socket.emit('preferences', { toggle: 'five' });
  assert.equal(profile.gear.shader, 'Solar');
  save.practice();
  assert.ok(profile.earned.includes('practice-10'));
  socket.emit('preferences', { toggle: 'practice-10' });
  assert.equal(profile.gear.shader, 'Terminal');
  socket.emit('preferences', { toggle: 'practice-10' });
  assert.equal(profile.gear.shader, '');
  save.clear({ streak: 1, solved: 1, wrong: 0 }, true);
  save.clear({ streak: 5, solved: 5, wrong: 1 }, true);
  assert.equal(profile.days, 1);
  assert.equal(profile.perfect, 1);

  const match = {
    humanCount: () => 1,
    lastMatchStats: { standings: [{ id: 'cpu', isBot: true, tier: 'hard', score: 20 }] },
  };
  for (const gameType of require('../src/challenges').ALL_TYPES) {
    save.clear({ streak: 1, solved: 25, wrong: 1, deficit: 5 }, true,
      { gameType, difficulty: 'normal', openedAt: Date.now() - 6000 }, match);
  }
  assert.equal(profile.botWins, 13);
  assert.equal(profile.marathons, 13);
  assert.equal(profile.versus, 0);
  assert.equal(profile.quick, 0);
  assert.ok(profile.earned.includes('spectrum'));
  assert.ok(profile.earned.includes('phoenix'));
  socket.emit('preferences', { toggle: 'spectrum' });
  assert.equal(profile.gear.shader, 'Prism');
});

test('social, practice and comeback milestones follow accepted events', { timeout: 12000 }, async t => {
  const url = await startServer(t);
  const host = io(url, { reconnection: false });
  const guest = io(url, { reconnection: false });
  t.after(() => { host.close(); guest.close(); });
  let profile;
  host.on('profile', data => { profile = data.profile; });
  await host.emitWithAck('join', { room: 'RACE', username: 'Host' });
  await guest.emitWithAck('join', { room: 'RACE', username: 'Guest' });
  const sync = () => host.emitWithAck('demo', { type: 'fastType' });
  host.emit('chat', { text: '  ' });
  const { challenge } = await sync();
  assert.equal(profile.roomDays, 0);
  const practice = value => host.emitWithAck('demoAnswer', { value });
  assert.equal((await practice('no')).result, 'wrong');
  assert.equal((await practice(challenge.phrase)).result, 'correct');
  assert.equal((await practice(challenge.phrase)).result, 'closed');
  assert.equal(profile.practice, 1);
  assert.equal(profile.clears, 0);
  assert.ok(profile.earned.includes('practice-1'));
  const roster = once(host, 'roomState');
  host.emit('preferences', { toggle: 'practice-1' });
  const [room] = await roster;
  assert.equal(room.players.find(player => player.id === host.id).gear.badge, '⌬');

  host.emit('chat', { text: 'GG' });
  host.emit('chat', { text: 'Hello' });
  await sync();
  assert.equal(profile.roomDays, 1);
  assert.equal(profile.sportsmanship, 0);
  host.emit('start', { targetScore: 5, concurrent: 3, types: ['fastType'], difficulty: 'hard' });
  const queue = [];
  host.on('challengeOpen', ch => queue.push(ch));
  let guestClears = 0;
  for (const player of [guest, guest, guest, guest, host, host, host, host, host]) {
    if (player === guest && ++guestClears === 4) guest.emit('preferences', { toggle: 'triple' });
    const observed = once(player === guest ? host : guest, 'roundResult');
    if (!queue.length) await once(host, 'challengeOpen');
    const ch = queue.shift();
    const ack = await player.emitWithAck('answer', { challengeId: ch.id, value: ch.phrase });
    assert.equal(ack.result, 'correct');
    const [result] = await observed;
    assert.equal(result.clearEffect, player === guest && guestClears === 4 ? 'Shockwave' : null);
  }
  assert.equal(profile.comeback, 4);
  assert.equal(profile.quick, 5);
  assert.equal(profile.hard, 5);
  assert.equal(profile.variety, 1);
  assert.equal(profile.versus, 1);
  assert.equal(profile.hostDays, 1);
  assert.equal(profile.party, 2);
  assert.equal(profile.closeWins, 1);
  assert.equal(profile.botWins, 0);
  host.emit('chat', { text: 'Good game!' });
  host.emit('chat', { text: 'gg' });
  host.emit('leave');
  await sync();
  assert.equal(profile.multiplayerDays, 1);
  assert.equal(profile.sportsmanship, 1);
  assert.equal(profile.roomDays, 1);
  assert.ok(profile.earned.includes('comeback-3'));
  assert.ok(profile.earned.includes('sportsmanship-1'));
});
