const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io } = require('../../client/node_modules/socket.io-client');
const { englishDataset } = require('obscenity');
const { startServer } = require('./helpers');

// Exercise the same matching paths with a neutral operator-defined term.
process.env.CHAT_BLOCKLIST = 'badword,blocked phrase';
const { AutoModerator, containsSevereContent } = require('../src/moderation');

test('checks the English preset terms, including separated letters', () => {
  const terms = new Set(englishDataset.build().blacklistedTerms.map(({ id }) =>
    englishDataset.getPayloadWithPhraseMetadata({ termId: id }).phraseMetadata.originalWord
  ));
  for (const word of terms) {
    for (const variant of [word, [...word].join('.'), [...word].join(' ')]) {
      const result = new AutoModerator().checkRoomMessage('👋 café ' + variant + ' please!');
      assert.equal(result.text, '👋 café *** please!');
    }
  }
});

test('language checks handle case, punctuation, lookalikes and split words', () => {
  for (const text of [
    'badword!', 'b a d w o r d', 'ｂａｄｗｏｒｄ', 'bád.wоrd', 'b4dw0rd', 'b\u200badword',
    'no bad_word here', 'blocked phrase', 'a blocked phrase here',
  ]) {
    const mod = new AutoModerator();
    const result = mod.checkRoomMessage(text);
    assert.equal(result.ok, true, text);
    assert.equal(result.censored, true, text);
    assert.match(result.text, /\*{3}/);
    assert.equal(mod.moderateHandle(text).changed, true, text);
  }
  assert.equal(containsSevereContent('BADWORD'), true);
  assert.equal(containsSevereContent('notabadword'), false);
});

test('blocks common postal addresses within messages', () => {
  for (const text of [
    'come to 123 Example St.', '42B W. Sample Avenue Apt 3', '9 East 44th St, unit 4',
    '１２３ Ｅｘａｍｐｌｅ Ｒｄ', '123_Example_Ln', '221B Baker Street', '5 Oak Dr.',
    '10 Test Blvd, Somewhere', 'P.O. Box 1234', 'PO Box 42', 'one infinite loop',
    'Example Road 123', '123 MainStreet', '123MainSt', '123Main St', '123 Main S.t.',
    '12 A St', '123 Port Street', '123 Main R o a d', '220 Forest Knoll',
    '123 Broad\u200bway', 'my address is 123 Mock', '27 rue des Tests', 'Calle Mayor 12',
  ]) {
    const result = new AutoModerator().checkRoomMessage(text);
    assert.equal(result.ok, false, text);
    assert.match(result.error, /addresses/);
  }
  const mod = new AutoModerator();
  assert.equal(mod.moderateHandle('123 Example Rd').changed, true);
  assert.equal(mod.moderateHandle('Ｓｙｓｔｅｍ').changed, true);
});

test('blocks private contact details, external links, scams and flooding', () => {
  for (const text of [
    'try example@example.test', 'email me at user [at] example [dot] org',
    'call (202) 555-0123', '+44 7700 900123', '2025550123', '202-555-0123.', '123-456-7890',
    'example.org', 'https://example.test/abc', 'example [dot] com', 'example . com',
    'free gift card', 'claim your prize', 'ＡＡＡＡＡＡＡＡＡＡ', 'a' + '\u0300'.repeat(9),
    null, 123, {}, '', '  ', '\u200b', 'A '.repeat(121),
  ]) {
    assert.equal(new AutoModerator().checkRoomMessage(text).ok, false, String(text));
  }
});

test('preserves ordinary game talk, number formats, names and punctuation', () => {
  for (const text of [
    'The pen is green', 'just run 7', 'GG!', 'good game!', 'Ready for round 3?', 'room NODE42', 'calc.exe and chat.log',
    '0xDEADBEEF', '192.168.100.100/24', '255.255.255.0', '1010101010', '111111111111',
    'round 2 was close', 'I won 3 in a row!', 'I got 1st place', 'One more game?',
    '5 points to win', '5 more to go, no way!', 'I got 4 right. So close!',
    'Nice play 👏', 'spicy', 'Scunthorpe', 'Straße', 'This is a class assignment.',
  ]) {
    assert.deepEqual(new AutoModerator().checkRoomMessage(text), { ok: true, text }, text);
  }
  const mod = new AutoModerator();
  assert.deepEqual(mod.checkRoomMessage('  hi\u202e\t  team\u200b '), { ok: true, text: 'hi team' });
});

test('short fragments are checked together only for the same sender and room', () => {
  const mod = new AutoModerator();
  assert.equal(mod.checkRoomMessage('123', 'A', 0).ok, true);
  assert.equal(mod.checkRoomMessage('Main St', 'A', 10).ok, false);
  assert.equal(mod.checkRoomMessage('Main St', 'B', 20).ok, true);
  assert.equal(mod.checkRoomMessage('Main St', 'A', 11_000).ok, true);
  assert.equal(mod.checkRoomMessage('bad', 'A', 12_000).ok, true);
  assert.deepEqual(mod.checkRoomMessage('word', 'A', 13_000), { ok: true, censored: true, text: '***' });
});

test('preserves surrounding text and mutes only after three censored attempts in a minute', () => {
  const mod = new AutoModerator();
  assert.equal(mod.checkRoomMessage('👋 café b4dw0rd, team!', 'A', 0).text, '👋 café ***, team!');
  assert.equal(mod.checkRoomMessage('badword and badword', 'A', 100).text, '*** and ***');
  assert.equal(mod.checkRoomMessage('badword', 'A', 200).text, '***');
  assert.match(mod.checkRoomMessage('badword', 'A', 300).error, /muted/);
  assert.match(mod.checkRoomMessage('hello', 'B', 500).error, /muted/);
  assert.equal(new AutoModerator().checkRoomMessage('hello', 'A', 500).ok, true);
  assert.equal(mod.checkRoomMessage('hello', 'A', 30_300).ok, true);

  const spaced = new AutoModerator();
  for (let i = 0; i < 5; i++) assert.equal(spaced.checkRoomMessage('badword', 'A', i * 21_000).text, '***');
});

test('general profanity alone is masked without triggering a mute', () => {
  const mod = new AutoModerator();
  for (let i = 0; i < 5; i++) {
    assert.equal(mod.checkRoomMessage('shit!', 'A', i * 3000).text, '***!');
  }
});

test('privacy checks still take priority and never add language strikes', () => {
  const mod = new AutoModerator();
  for (let i = 0; i < 5; i++) {
    assert.match(mod.checkRoomMessage('badword 123 Main St', 'A', i).error, /addresses/);
  }
  assert.equal(mod.checkRoomMessage('hi team', 'A', 6).ok, true);
});

test('spam limits and duplicate detection do not trigger a language mute', () => {
  const mod = new AutoModerator();
  assert.equal(mod.checkRoomMessage('Ready!', 'A', 0).ok, true);
  assert.match(mod.checkRoomMessage('READY', 'A', 100).error, /repeating/);
  assert.match(mod.checkRoomMessage('ready...', 'A', 200).error, /repeating/);
  assert.match(mod.checkRoomMessage('ready?', 'A', 300).error, /repeating/);
  assert.equal(mod.checkRoomMessage('hello', 'A', 500).ok, true);
  assert.equal(mod.checkRoomMessage('ready', 'A', 46_000).ok, true);

  const burst = new AutoModerator();
  for (let i = 0; i < 4; i++) assert.equal(burst.checkRoomMessage('gg', 'A', i).ok, true);
  assert.match(burst.checkRoomMessage('gg', 'A', 5).error, /slow down/);
  assert.equal(burst.checkRoomMessage('gg', 'A', 10_100).ok, true);

  const sustained = new AutoModerator();
  for (let i = 0; i < 12; i++) assert.equal(sustained.checkRoomMessage('gg', 'A', i * 4000).ok, true);
  assert.match(sustained.checkRoomMessage('gg', 'A', 48_000).error, /slow down/);
  assert.equal(sustained.checkRoomMessage('gg', 'A', 60_000).ok, true);
});

test('only accepted room messages reach players, history and achievements', { timeout: 8000 }, async t => {
  const url = await startServer(t);
  const connect = () => {
    const socket = io(url, { reconnection: false, ackTimeout: 2000 });
    t.after(() => socket.close());
    return socket;
  };
  const host = connect();
  const guest = connect();
  const spectator = connect();
  const messages = [];
  const elsewhere = [];
  const globalEvents = [];
  let profile;
  host.on('profile', data => { profile = data.profile; });
  guest.on('chatMessage', msg => messages.push(msg));
  spectator.on('chatMessage', msg => elsewhere.push(msg));
  for (const socket of [host, guest, spectator]) {
    socket.onAny(name => { if (name.startsWith('lounge')) globalEvents.push(name); });
  }
  const send = text => host.emitWithAck('chat', { text });
  assert.equal((await send('before joining')).ok, false);
  assert.equal((await host.emitWithAck('join', { room: 'BADWORD', username: 'Host' })).ok, false);
  const { room } = await host.emitWithAck('quickPlay', { username: '123 Example St' });
  const [guestRoom, otherRoom] = await Promise.all([
    guest.emitWithAck('quickPlay', { username: 'Guest' }),
    spectator.emitWithAck('join', { room: 'OTHER', username: 'Spectator' }),
  ]);
  assert.equal(guestRoom.room, room);
  assert.equal(otherRoom.room, 'OTHER');
  host.emit('loungeChat', { username: 'Host', text: 'global' });
  host.emit('broadcastInvite');
  const blocked = await send('123 Example St');
  assert.equal(blocked.ok, false);
  assert.doesNotMatch(JSON.stringify(blocked), /Example/);
  const filtered = once(guest, 'chatMessage');
  assert.deepEqual(await send('hey b.a.d.w.o.r.d!'), { ok: true, censored: true });
  const [masked] = await filtered;
  assert.equal(masked.text, 'hey ***!');
  assert.equal(profile.roomDays, 0);

  const delivered = once(guest, 'chatMessage');
  assert.deepEqual(await send('  Hello    team '), { ok: true });
  const [msg] = await delivered;
  assert.match(msg.name, /^player_\d+$/);
  assert.equal(msg.text, 'Hello team');
  assert.equal(profile.roomDays, 1);
  assert.deepEqual(messages.filter(m => !m.system), [masked, msg]);

  host.emit('start', { targetScore: 1, concurrent: 1, types: ['fastType'] });
  await once(host, 'challengeOpen');
  assert.equal((await send('202-555-0123')).ok, false);
  assert.equal((await guest.emitWithAck('chat', { text: 'Good luck!' })).ok, true);
  const history = once(spectator, 'chatHistory');
  await spectator.emitWithAck('join', { room, username: 'Late' });
  const [log] = await history;
  assert.deepEqual(log.filter(m => !m.system).map(m => m.text), ['hey ***!', 'Hello team', 'Good luck!']);
  assert.doesNotMatch(JSON.stringify(log), /Example|0123|b\.a\.d/);
  assert.deepEqual(elsewhere.filter(m => !m.system), []);
  assert.deepEqual(globalEvents, []);
});
