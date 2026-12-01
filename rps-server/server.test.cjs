const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { io } = require('socket.io-client');

test('two players share round results and can play again', { timeout: 8000 }, async t => {
  const origin = 'http://localhost:8080';
  const child = spawn(process.execPath, ['server.cjs'], {
    cwd: __dirname,
    env: { ...process.env, PAGES_ORIGIN: origin, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(() => child.kill());
  const [startup] = await once(child.stdout, 'data');
  const port = startup.toString().match(/port (\d+)/)[1];
  const address = 'http://127.0.0.1:' + port;

  async function open(clientOrigin = origin) {
    const socket = io(address, {
      transports: ['websocket'], reconnection: false, autoConnect: false, extraHeaders: { Origin: clientOrigin }
    });
    t.after(() => socket.disconnect());
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
      socket.connect();
    });
    return socket;
  }

  const snapshot = async socket => (await once(socket, 'state'))[0];
  await assert.rejects(open('https://example.org'));
  const [first, second, third] = await Promise.all([open(), open(), open()]);
  const created = snapshot(first);
  assert.equal(await first.timeout(1000).emitWithAck('enter', ''), null);
  const { code, count } = await created;
  assert.match(code, /^[0-9]{6}$/);
  assert.equal(count, 1);

  const joined = Promise.all([snapshot(first), snapshot(second)]);
  assert.equal(await second.timeout(1000).emitWithAck('enter', code), null);
  for (const state of await joined) assert.equal(state.count, 2);
  assert.equal(await third.timeout(1000).emitWithAck('enter', code), '房間已滿。');

  for (let round = 1; round <= 6; round++) {
    const pending = Promise.all([snapshot(first), snapshot(second)]);
    first.emit('move', round, 'rock');
    const [, locked] = await pending;
    assert.deepEqual(locked.ready, [true, false]);
    assert.equal(locked.result, null);
    first.emit('move', round, 'paper');

    const results = Promise.all([snapshot(first), snapshot(second)]);
    second.emit('move', round, round === 1 ? 'rock' : 'scissors');
    const [firstState, secondState] = await results;
    assert.deepEqual(firstState.result, secondState.result);
    assert.deepEqual(firstState.score, [round - 1, 0]);
    assert.equal(firstState.result.moves[0], 'rock');
    assert.equal(firstState.result.winner, round === 1 ? null : 0);
    assert.equal(firstState.result.final, round === 6);

    const waiting = Promise.all([snapshot(first), snapshot(second)]);
    first.emit('next', round);
    for (const state of await waiting) assert.deepEqual(state.next, [true, false]);
    const advanced = Promise.all([snapshot(first), snapshot(second)]);
    second.emit('next', round);
    const [state] = await advanced;
    assert.equal(state.round, round + 1);
    if (round === 6) assert.deepEqual(state.score, [0, 0]);
  }

  const closed = once(second, 'closed');
  first.disconnect();
  await closed;
  assert.equal(await third.timeout(1000).emitWithAck('enter', code), '找不到這個房間。');
  assert.equal((await fetch(address + '/health')).status, 200);
});
