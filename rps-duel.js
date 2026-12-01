const select = id => document.getElementById(id);
const status = select('status');
const choices = [...document.querySelectorAll('[data-choice]')];
const names = { scissors: '剪刀', rock: '石頭', paper: '布' };
const server = document.querySelector('main').dataset.server;
let socket;
let state;
let connecting = false;
let selectedGear = 'none';
let renderedRound;
let revealedRound;
const gearButtons = [...document.querySelectorAll('[data-gear]')];
const gearDescriptions = {
  none: '本回合空手出拳。',
  glove: '幸運手套：輸拳時對手不加分，仍記一敗。',
  glasses: '洞察眼鏡：平手時自己加一勝。',
  hammer: '狂暴之錘：連敗至少兩次才能使用。輸拳時對手不加分，平手時自己加一勝。'
};
const symbols = { rock: '✊', paper: '✋', scissors: '✌️' };

function canPlay() {
  return state?.count === 2 && !state.ready[state.seat] && !state.result;
}

function showClash(result, seat, round) {
  const clash = select('clash');
  clash.hidden = !result;
  if (!result || revealedRound === round) return;
  revealedRound = round;
  clash.classList.remove('clashing');
  clash.classList.toggle('champion', result.final);
  clash.firstElementChild.textContent = symbols[result.moves[seat]];
  clash.lastElementChild.textContent = symbols[result.moves[1 - seat]];
  void clash.offsetWidth;
  clash.classList.add('clashing');
}

function render() {
  select('lobby').hidden = Boolean(state);
  select('arena').hidden = !state;
  if (!canPlay()) stopGestureCamera();
  if (!state) {
    renderedRound = undefined;
    revealedRound = undefined;
    return;
  }
  const { code, seat, count, score, ready, next, result, round } = state;
  const opponent = 1 - seat;
  select('room').textContent = '房間 ' + code;
  select('score').textContent = '你 ' + score[seat] + '：' + score[opponent] + ' 對手';
  if (renderedRound !== round) {
    selectedGear = 'none';
    renderedRound = round;
  }
  select('equipment').hidden = !state.streaks;
  for (const button of gearButtons) {
    const gear = button.dataset.gear;
    button.disabled = !canPlay() || (gear === 'hammer' && (state.streaks?.[seat] ?? 0) < 2);
    button.setAttribute('aria-pressed', String(gear === selectedGear));
  }
  select('gearHint').textContent = gearDescriptions[selectedGear] + ' 目前連敗 ' + (state.streaks?.[seat] ?? 0) + ' 次。';
  for (const button of choices) button.disabled = !canPlay();
  select('cameraButton').disabled = !canPlay();
  showClash(result, seat, round);
  const advance = select('next');
  advance.hidden = !result;
  advance.disabled = next[seat];
  advance.textContent = result?.final ? '再玩一局' : '下一回合';

  if (result) {
    const moveText = '你出' + names[result.moves[seat]] + '，對手出' + names[result.moves[opponent]] + '。';
    const outcome = result.winner === null ? '平手。' : result.winner === seat ? '你贏拳。' : '對手贏拳。';
    const points = result.points ? '本回合你 +' + result.points[seat] + '，對手 +' + result.points[opponent] + '。' : '';
    const champion = result.final ? ((result.champion ?? result.winner) === seat ? '你贏得整場對戰！' : '對手贏得整場對戰！') : '';
    select('result').textContent = moveText + outcome + points + champion;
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
for (const button of gearButtons) {
  button.onclick = () => {
    selectedGear = button.dataset.gear;
    render();
  };
}

function submitMove(hand) {
  if (!canPlay()) return;
  stopGestureCamera();
  for (const button of [...choices, ...gearButtons, select('cameraButton')]) button.disabled = true;
  socket.emit('move', state.round, hand, selectedGear);
}

for (const button of choices) button.onclick = () => submitMove(button.dataset.choice);

const cameraButton = document.querySelector('#cameraButton');
const preview = document.querySelector('#gesturePreview');
const feedback = document.querySelector('#gestureFeedback');
let cameraSession = 0, cameraActive = false, enginePromise;
function stopGestureCamera(message = '') {
  cameraSession++;
  cameraActive = false;
  preview.srcObject?.getTracks().forEach(track => track.stop());
  preview.srcObject = null;
  preview.hidden = true;
  cameraButton.textContent = '📷 開啟手勢出拳';
  feedback.textContent = message;
}
async function loadGestureEngine() {
  const root = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const {FilesetResolver,GestureRecognizer} = await import(root+'/vision_bundle.mjs');
  const model = await GestureRecognizer.createFromOptions(await FilesetResolver.forVisionTasks(root+'/wasm'),{
    baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task'},
    runningMode:'VIDEO'
  });
  const gestureToHand = { Closed_Fist: "rock", Open_Palm: "paper", Victory: "scissors" };
  return () => {
    const result = model.recognizeForVideo(preview,performance.now()).gestures[0]?.[0];
    return result?.score >= .75 ? gestureToHand[result.categoryName] : '';
  };
}
cameraButton.onclick = async () => {
  if (cameraActive) return stopGestureCamera();
  if (!canPlay()) return;
  const session = ++cameraSession;
  cameraActive = true;
  cameraButton.textContent = '關閉攝影機';
  feedback.textContent = '請允許使用攝影機';
  const embedded = window.self !== window.top;
  const policy = document.permissionsPolicy || document.featurePolicy;
  if (policy?.allowsFeature && !policy.allowsFeature('camera')) {
    return stopGestureCamera('C1｜這個頁面的權限政策封鎖了相機。請用 Chrome 獨立開啟已發布的 HTTPS 遊戲頁。');
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return stopGestureCamera('C2｜目前的開啟方式無法呼叫相機。請用 Chrome 開啟已發布的 HTTPS 遊戲頁。');
  }
  let stage = 'camera';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:480}},audio:false});
    if (session !== cameraSession) { stream.getTracks().forEach(track=>track.stop()); return; }
    preview.srcObject = stream;
    preview.hidden = false;
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (session === cameraSession) stopGestureCamera("攝影機已中斷。請重新開啟，或使用按鈕出拳。");
    }, { once: true });
    stage = 'preview';
    await preview.play();
    if (session !== cameraSession) return;
    feedback.textContent = '正在載入 MediaPipe 手勢模型…';
    stage = 'model';
    enginePromise ??= loadGestureEngine().catch(error=>{enginePromise=null;throw error});
    const predict = await enginePromise;
    if (session !== cameraSession) return;
    feedback.textContent = "請握拳出石頭、張開手掌出布，或比 V 字出剪刀。";
    let previous = "";
    let count = 0;
    let lastVideoTime = -1;
    while (session === cameraSession && canPlay()) {
      if (preview.readyState >= 2 && preview.currentTime !== lastVideoTime) {
        lastVideoTime = preview.currentTime;
        const hand = predict() || "";
        count = hand && hand === previous ? count + 1 : 1;
        previous = hand;
        if (hand && count >= 3) {
          submitMove(hand);
          return;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 140));
    }
  } catch(error) {
    if (session !== cameraSession) return;
    let message;
    if (stage === 'model') message = 'M1｜相機已啟動，但辨識模型載入或執行失敗。請確認網路連線後重試。';
    else if (stage === 'preview') message = 'V1｜相機已授權，但影像預覽播放失敗。請關閉其他相機程式後重試。';
    else if (error.name === 'NotAllowedError' && embedded) message = 'C3｜相機請求在內嵌頁中遭拒。請用 Chrome 獨立開啟已發布的 HTTPS 遊戲頁。';
    else if (error.name === 'NotAllowedError') message = 'C4｜瀏覽器拒絕這次相機請求。請檢查手機的相機存取開關、Chrome 的相機權限及此網站權限。';
    else if (error.name === 'NotFoundError') message = 'C5｜找不到可用的攝影機。';
    else if (error.name === 'NotReadableError') message = 'C6｜攝影機無法啟動。請關閉可能占用相機的程式後重試。';
    else message = 'C7｜相機啟動失敗。';
    stopGestureCamera(message + '（' + error.name + '）');
  }
};
window.addEventListener('pagehide',()=>stopGestureCamera());

document.addEventListener("visibilitychange", () => {
  if (document.hidden && cameraActive) {
    stopGestureCamera("攝影機已關閉。回到遊戲後可重新開啟。");
  }
});
