/* MiniChat — frontend-only demo using BroadcastChannel
   - Works realtime across tabs/windows of the same origin
   - Supports rooms, username choice, message formatting, timestamps, presence
*/

const channel = new BroadcastChannel('minichat_channel_v1');
const STORAGE_KEY = 'minichat_rooms_v1';

let username = null;
let currentRoom = null;
let usersInRoom = new Set();
let rooms = loadRooms(); // {roomName: {createdAt, messages: [...] }}

// DOM refs
const usernameInput = document.getElementById('usernameInput');
const joinBtn = document.getElementById('joinBtn');
const authError = document.getElementById('authError');
const roomsList = document.getElementById('roomsList');
const roomTitle = document.getElementById('roomTitle');
const roomMeta = document.getElementById('roomMeta');
const messagesEl = document.getElementById('messages');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const createRoomBtn = document.getElementById('createRoomBtn');
const roomCreateBox = document.getElementById('roomCreateBox');
const newRoomName = document.getElementById('newRoomName');
const addRoomConfirm = document.getElementById('addRoomConfirm');
const addRoomCancel = document.getElementById('addRoomCancel');
const usersInRoomEl = document.getElementById('usersInRoom');
const searchMsgs = document.getElementById('searchMsgs');
const anonymousToggle = document.getElementById('anonymousToggle');

// basic audio ping
const ping = document.getElementById('ping');
ping.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA='; // tiny beep

// initialize UI
renderRooms();

// join action
joinBtn.addEventListener('click', () => {
  const name = usernameInput.value.trim();
  if (!name) return showAuthError('Please choose a username.');
  if (name.length < 2) return showAuthError('Name too short.');
  // check if name exists in room (we'll check later when joining a room)
  username = name;
  authError.textContent = '';
  usernameInput.disabled = true;
  joinBtn.disabled = true;
  announcePresence('joined');
  showToast(`Welcome, ${username}! Select or create a room.`);
});

// create room
createRoomBtn.addEventListener('click', () => {
  roomCreateBox.hidden = false; newRoomName.focus();
});
addRoomCancel.addEventListener('click', () => { roomCreateBox.hidden = true; newRoomName.value=''; });
addRoomConfirm.addEventListener('click', () => {
  const r = (newRoomName.value || '').trim();
  if (!r) return;
  if (rooms[r]) { alert('Room already exists'); return; }
  rooms[r] = { createdAt: Date.now(), messages: [] };
  saveRooms(); renderRooms(); newRoomName.value=''; roomCreateBox.hidden=true;
  // optionally join new room automatically:
  joinRoom(r);
});

// room click
roomsList.addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const r = li.dataset.room;
  joinRoom(r);
});

// send message
sendBtn.addEventListener('click', sendMessage);
messageInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } });

// search messages
searchMsgs.addEventListener('input', () => renderMessages());

// formatting toolbar (simple)
document.querySelectorAll('.format-toolbar button').forEach(btn => {
  btn.addEventListener('click', () => {
    const f = btn.dataset.format;
    const sel = messageInput;
    if (!sel) return;
    const start = sel.selectionStart, end = sel.selectionEnd;
    const val = sel.value;
    if (f === 'bold') wrapSelection('**');
    if (f === 'italic') wrapSelection('*');
    if (f === 'link') {
      const url = prompt('Enter URL (include https://)');
      if (url) wrapSelection('[' + '','' + '](' + url + ')');
    }
    function wrapSelection(tag) {
      const s = sel.selectionStart, e = sel.selectionEnd;
      sel.value = val.slice(0,s) + tag + val.slice(s,e) + tag + val.slice(e);
      sel.focus();
      sel.selectionStart = s + tag.length; sel.selectionEnd = e + tag.length;
    }
  });
});

// BroadcastChannel messages handling
channel.onmessage = (ev) => {
  const d = ev.data;
  if (!d || !d.type) return;
  switch (d.type) {
    case 'room_message':
      if (!rooms[d.room]) rooms[d.room] = {createdAt:Date.now(), messages:[]};
      rooms[d.room].messages.push(d.payload);
      saveRooms();
      if (d.room === currentRoom) renderMessages(true);
      // show notification
      if (d.payload.sender !== username) {
        ping.play().catch(()=>{});
        showTitleNotification(`${d.payload.sender}: ${truncate(d.payload.text,30)}`);
      }
      break;
    case 'presence':
      handlePresence(d);
      break;
    case 'room_created':
      if (!rooms[d.room]) { rooms[d.room] = {createdAt:Date.now(), messages:[]}; saveRooms(); renderRooms(); }
      break;
  }
};

// presence handling (join/leave)
function announcePresence(action) {
  channel.postMessage({ type:'presence', action, username, room: currentRoom, ts: Date.now() });
}
// when closing tab
window.addEventListener('beforeunload', () => {
  channel.postMessage({ type:'presence', action:'left', username, room: currentRoom, ts: Date.now()});
});

// handle presence
function handlePresence(d) {
  if (d.action === 'joined') {
    // if in same room, add
    if (d.room === currentRoom) {
      usersInRoom.add(d.username);
      renderUsers();
    }
  } else if (d.action === 'left') {
    usersInRoom.delete(d.username);
    renderUsers();
  }
}

// join a room
function joinRoom(room) {
  if (!username) return showAuthError('Choose username first.');
  if (currentRoom === room) return;
  // enforce username uniqueness per room:
  // request current occupants via presence ping (simple approach)
  // we'll broadcast a "whois" and wait briefly — but for demo keep it simple:
  // if rooms[room].messages contains a "sys:join" by same name and not left recently, warn (best-effort)
  currentRoom = room;
  roomTitle.textContent = `# ${room}`;
  roomMeta.textContent = `Created: ${new Date(rooms[room].createdAt).toLocaleString()}`;
  // notify others
  announcePresence('joined');
  // rebuild usersInRoom from messages (best-effort)
  usersInRoom = new Set();
  // find all senders recently
  rooms[room].messages.slice(-100).forEach(m => { if (m.sender) usersInRoom.add(m.sender); });
  usersInRoom.add(username);
  renderUsers();
  // render messages
  renderRooms();
  renderMessages(true);
}

// send message
function sendMessage() {
  if (!username || !currentRoom) { showToast('Choose username & room first'); return; }
  let text = messageInput.value.trim();
  if (!text) return;
  // sanitize & format
  const anon = anonymousToggle.checked;
  const sender = anon ? 'Anonymous' : username;
  const payload = {
    id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2,9),
    sender, text, ts: Date.now()
  };
  // store locally and broadcast
  rooms[currentRoom].messages.push(payload);
  saveRooms();
  channel.postMessage({ type:'room_message', room:currentRoom, payload });
  messageInput.value = '';
  renderMessages(true);
}

// render rooms list
function renderRooms() {
  roomsList.innerHTML = '';
  const keys = Object.keys(rooms).sort((a,b)=>rooms[a].createdAt - rooms[b].createdAt);
  if (keys.length === 0) {
    roomsList.innerHTML = '<li class="empty">No rooms yet. Create one!</li>';
    return;
  }
  keys.forEach(r => {
    const li = document.createElement('li');
    li.dataset.room = r;
    li.innerHTML = `<span>${r}</span><small>${rooms[r].messages.length} msgs</small>`;
    if (r === currentRoom) li.classList.add('active');
    roomsList.appendChild(li);
  });
}

// render messages for current room
function renderMessages(scroll = false) {
  messagesEl.innerHTML = '';
  if (!currentRoom) { messagesEl.innerHTML = '<div class="empty">Select or create a room to start chatting.</div>'; return; }
  const term = searchMsgs.value.trim().toLowerCase();
  const msgs = (rooms[currentRoom].messages || []).slice(-500);
  msgs.forEach(m => {
    const txtLower = m.text.toLowerCase();
    if (term && !txtLower.includes(term) && !m.sender.toLowerCase().includes(term)) return;
    const div = document.createElement('div');
    div.className = 'msg' + (m.sender === username && !anonymousToggle.checked ? ' me' : '');
    const who = document.createElement('div');
    who.className = 'who';
    who.innerHTML = `<span class="who">${escapeHtml(m.sender)}</span> <span class="time">${new Date(m.ts).toLocaleTimeString()}</span>`;
    const p = document.createElement('p');
    p.innerHTML = formatText(escapeHtml(m.text));
    div.appendChild(who);
    div.appendChild(p);
    messagesEl.appendChild(div);
  });
  if (scroll) messagesEl.scrollTop = messagesEl.scrollHeight;
}

// render users in room
function renderUsers() {
  usersInRoomEl.innerHTML = '';
  Array.from(usersInRoom).sort().forEach(u=> {
    const li = document.createElement('li'); li.textContent = u; usersInRoomEl.appendChild(li);
  });
}

// helpers
function loadRooms(){
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch(e){ return {}; }
}
function saveRooms(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms)); }
function showAuthError(t){ authError.textContent = t; setTimeout(()=> authError.textContent='',3000); }
function showToast(t){ /* minimal toast using alert replacement */ console.log('TOAST:',t) }
function truncate(s,n) { return s.length>n ? s.slice(0,n-1)+'…' : s; }

// escape HTML
function escapeHtml(str){
  return str.replace(/[&<>"']/g, (m)=> ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

// simple formatting: **bold**, *italic*, [text](url)
function formatText(s){
  // bold
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // italic
  s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
  // links
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // auto-link plain urls
  s = s.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  return s;
}

// title notifications
let titleTimer = null, origTitle = document.title;
function showTitleNotification(text){
  document.title = text + ' • MiniChat';
  clearTimeout(titleTimer);
  titleTimer = setTimeout(()=> document.title = origTitle, 3500);
}

// quick demo: create a default room if none exists
if (Object.keys(rooms).length === 0) {
  rooms['general'] = { createdAt: Date.now(), messages: [] };
  saveRooms();
  renderRooms();
}
