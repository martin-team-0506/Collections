const { createServer } = require('node:http');
const { randomInt } = require('node:crypto');
const { Server } = require('socket.io');

const origin = process.env.PAGES_ORIGIN || 'https://martin-team-0506.github.io';
const server = createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404, { 'Content-Type': 'text/plain' });
  res.end(req.url === '/health' ? 'OK' : 'Not found');
});
const io = new Server(server, {
  maxHttpBufferSize: 4096,
  allowRequest: (req, done) => done(null, req.headers.origin === origin)
});
const rooms = new Map();
const beats = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

function publish(room) {
  for (const player of room.players) {
    player.emit('state', {
      code: room.code,
      seat: room.players.indexOf(player),
      count: room.players.length,
      round: room.round,
      score: room.score,
      streaks: room.streaks,
      ready: room.moves.map(Boolean),
      next: room.next,
      result: room.result
    });
  }
}

function leave(socket) {
  const room = rooms.get(socket.data.code);
  if (!room) return;
  rooms.delete(room.code);
  for (const player of room.players) {
    delete player.data.code;
    if (player !== socket) player.emit('closed');
  }
}

io.on('connection', socket => {
  socket.on('enter', (code, ack) => {
    if (typeof ack !== 'function') return;
    if (socket.data.code || typeof code !== 'string') return ack('請先離開目前房間。');
    let room;
    if (code === '') {
      if (rooms.size >= 500) return ack('房間已達上限，請稍後再試。');
      do { code = String(randomInt(100000, 1000000)); } while (rooms.has(code));
      room = { code, players: [], score: [0, 0], streaks: [0, 0], gear: [null, null], moves: [null, null], next: [false, false], round: 1, result: null };
      rooms.set(code, room);
    } else {
      room = rooms.get(code);
      if (!room) return ack('找不到這個房間。');
      if (room.players.length === 2) return ack('房間已滿。');
    }
    socket.data.code = code;
    room.players.push(socket);
    ack(null);
    publish(room);
  });

  socket.on('move', (round, choice, gear = 'none') => {
    const room = rooms.get(socket.data.code);
    if (!room || room.players.length !== 2 || room.result || round !== room.round) return;
    const seat = room.players.indexOf(socket);
    if (room.moves[seat] || typeof choice !== 'string' || !Object.hasOwn(beats, choice)) return;
    if (!['none', 'glove', 'glasses', 'hammer'].includes(gear)) return;
    if (gear === 'hammer' && room.streaks[seat] < 2) return;
    room.moves[seat] = choice;
    room.gear[seat] = gear;
    if (room.moves.every(Boolean)) {
      const [first, second] = room.moves;
      const winner = first === second ? null : Number(beats[first] !== second);
      const points = room.gear.map((own, i) => {
        if (winner === null) return Number(own === 'glasses' || own === 'hammer');
        return Number(winner === i && !['glove', 'hammer'].includes(room.gear[1 - i]));
      });
      room.score = room.score.map((score, i) => score + points[i]);
      room.streaks = room.streaks.map((streak, i) => winner === null || winner === i ? 0 : streak + 1);
      const champion = Math.max(...room.score) >= 5 && room.score[0] !== room.score[1]
        ? Number(room.score[1] > room.score[0])
        : null;
      room.result = { moves: room.moves, gear: room.gear, points, winner, champion, final: champion !== null };
    }
    publish(room);
  });

  socket.on('next', round => {
    const room = rooms.get(socket.data.code);
    if (!room?.result || room.round !== round) return;
    room.next[room.players.indexOf(socket)] = true;
    if (room.next.every(Boolean)) {
      if (room.result.final) {
        room.score = [0, 0];
        room.streaks = [0, 0];
      }
      room.round++;
      room.moves = [null, null];
      room.gear = [null, null];
      room.next = [false, false];
      room.result = null;
    }
    publish(room);
  });

  socket.on('leave', () => leave(socket));
  socket.on('disconnect', () => leave(socket));
});

server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('RPS server listening on port ' + server.address().port);
});
