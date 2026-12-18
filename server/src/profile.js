const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function signingKey() {
  if (process.env.SAVE_SECRET) return process.env.SAVE_SECRET;
  const dir = path.resolve(__dirname, '../data');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'save.key');
  try {
    fs.writeFileSync(file, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  const key = fs.readFileSync(file);
  if (key.length !== 32) throw Error('Invalid save.key');
  return key;
}

const key = signingKey();
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });
const mac = data => crypto.createHmac('sha256', key).update(data).digest('base64url');
function sign(profile) {
  const data = header + '.' + encode(profile);
  return data + '.' + mac(data);
}

function verify(token) {
  if (typeof token !== 'string' || token.length > 130000) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== header) return null;
  const signature = Buffer.from(parts[2]);
  const expected = Buffer.from(mac(header + '.' + parts[1]));
  if (signature.length !== expected.length || !crypto.timingSafeEqual(signature, expected)) return null;
  const profile = JSON.parse(Buffer.from(parts[1], 'base64url'));
  return profile.version === 1 ? profile : null;
}

const rewards = [
  ['first', 'First breach', 'clears', 1, 'shader', 'Aurora'],
  ['triple', 'On fire', 'streak', 3, 'effect', 'Shockwave'],
  ['win', 'Crowned', 'wins', 1, 'badge', '♛'],
  ['ten', 'Packet storm', 'clears', 10, 'effect', 'Sparks'],
  ['five', 'High voltage', 'wins', 5, 'shader', 'Solar'],
  ['fifty', 'Veteran', 'clears', 50, 'badge', '✦'],
].map(([id, name, stat, goal, slot, item]) => ({ id, name, stat, goal, slot, item }));

function fresh() {
  return { version: 1, clears: 0, wins: 0, streak: 0, earned: [], gear: {},
    theme: 'matrix', muted: false, handle: '', presets: [] };
}

function configure(p, patch) {
  if (!patch || typeof patch !== 'object') return;
  if (typeof patch.handle === 'string') p.handle = patch.handle.slice(0, 64);
  if (typeof patch.muted === 'boolean') p.muted = patch.muted;
  if (['matrix','amber','ice','synth'].includes(patch.theme)) p.theme = patch.theme;
  if (Array.isArray(patch.presets) && Buffer.byteLength(JSON.stringify(patch.presets)) <= 80000 &&
      patch.presets.every(x => typeof x?.name === 'string' && Array.isArray(x.types) &&
        Array.isArray(x.conversionTypes) && Number.isFinite(Number(x.target)) && Number.isFinite(Number(x.concurrent)))) {
    p.presets = patch.presets;
  }
  const reward = rewards.find(r => r.id === patch.toggle && p.earned.includes(r.id));
  if (reward) {
    const { slot, item } = reward;
    p.gear[slot] = p.gear[slot] === item ? '' : item;
  }
}

function attach(socket, room, limiter) {
  const { token, legacy } = socket.handshake.auth;
  let profile = verify(token);
  const invalid = !!token && !profile;
  if (!profile) {
    profile = fresh();
    if (!token) configure(profile, legacy);
  }
  let first = true;
  function publish(error = '', imported = false) {
    socket.emit('profile', { profile, token: sign(profile), rewards, error, imported, invalid: invalid && first });
  }
  function refresh() {
    const r = room();
    const player = r?.players.get(socket.id);
    if (player) {
      player.gear = profile.gear;
      r.broadcastState();
    }
  }
  publish(invalid ? 'Local save failed verification. Starting a new profile.' : '');
  first = false;
  socket.on('importSave', token => {
    if (!limiter.allow()) return publish('Too many changes. Please retry.');
    const next = verify(token);
    if (!next || room()) return publish('Import failed. Choose a valid save from this server on the home screen.');
    profile = next;
    publish('Save imported.', true);
  });
  socket.on('preferences', patch => {
    if (!limiter.allow()) return publish('Too many changes. Please retry.');
    configure(profile, patch);
    if (patch?.toggle) refresh();
    publish(patch?.presets && profile.presets !== patch.presets ? 'Could not save presets. Check size and format.' : '');
  });
  return {
    get gear() { return profile.gear; },
    clear(streak, won) {
      profile.clears++;
      if (won) profile.wins++;
      profile.streak = Math.max(profile.streak, streak);
      profile.earned = rewards.filter(r => profile[r.stat] >= r.goal).map(r => r.id);
      publish();
    }
  };
}
module.exports = { attach };
