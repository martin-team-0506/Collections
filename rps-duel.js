const select = id => document.getElementById(id);
const status = select('status');
const choices = [...document.querySelectorAll('[data-choice]')];
const names = { scissors: '剪刀', rock: '石頭', paper: '布' };
const server = document.querySelector('main').dataset.server;
let socket;
let state;
let connecting = false;

function render() {
  select('lobby').hidden = Boolean(state);
  select('arena').hidden = !state;
  if (!state) return;
  const { code, seat, count, score, ready, next, result, round } = state;
  const opponent = 1 - seat;
  select('room').textContent = '房間 ' + code;
  select('score').textContent = '你 ' + score[seat] + '：' + score[opponent] + ' 對手';
  for (const button of choices) button.disabled = count < 2 || ready[seat] || Boolean(result);
  const advance = select('next');
  advance.hidden = !result;
  advance.disabled = next[seat];
  advance.textContent = result?.final ? '再玩一局' : '下一回合';

  if (result) {
    const outcome = result.winner === null ? '這一回合平手。' : result.winner === seat ? '你贏得' : '對手贏得';
    const moveText = '你出' + names[result.moves[seat]] + '，對手出' + names[result.moves[opponent]];
    select('result').textContent = moveText + '。' + (result.winner === null ? outcome : outcome + (result.final ? '整場比賽！' : '這一回合。'));
  } else {
    select('result').textContent = '';
  }

  if (count < 2) status.textContent = '請把房號分享給好友。';
  else if (result) status.textContent = next[seat] ? '等待對手確認' : '雙方確認後繼續。';
  else if (ready[seat]) status.textContent = '已鎖定出拳，等待對手。';
  else status.textContent = '第 ' + round + ' 回合。' + (ready[opponent] ? '對手已出拳。' : '請出拳。');
}

function closeRoom(message) {
  state = undefined;
  render();
  status.textContent = message;
}

async function connect() {
  if (socket?.connected) return socket;
  const { io } = await import('https://cdn.jsdelivr.net/npm/socket.io-client@4.8.4/dist/socket.io.esm.min.js');
  socket?.disconnect();
  socket = io(server, { transports: ['websocket'], reconnection: false, timeout: 35000, autoConnect: false });
  socket.on('state', data => {
    state = data;
    render();
  });
  socket.on('closed', () => closeRoom('對手已離開，房間已關閉。'));
  socket.on('disconnect', () => closeRoom('連線中斷，請重新建立或加入房間。'));
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
    socket.connect();
  });
}

async function enter(code) {
  if (connecting || state) return;
  connecting = true;
  status.textContent = '正在連線，伺服器啟動時可能需要稍候…';
  try {
    const client = await connect();
    const error = await client.timeout(5000).emitWithAck('enter', code);
    if (error) status.textContent = error;
  } catch {
    socket?.disconnect();
    status.textContent = '目前無法連上對戰伺服器，請稍後重試。';
  } finally {
    connecting = false;
  }
}

select('create').onclick = () => enter('');
select('join').onsubmit = event => {
  event.preventDefault();
  enter(select('code').value);
};
select('leave').onclick = () => {
  socket.disconnect();
  closeRoom('已離開房間。');
};
select('next').onclick = () => socket.emit('next', state.round);
for (const button of choices) {
  button.onclick = () => {
    for (const choice of choices) choice.disabled = true;
    socket.emit('move', state.round, button.dataset.choice);
  };
}
