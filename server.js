// requires: npm install ws
const WebSocket = require('ws');
const wss = new WebSocket.Server({ port: 8080 });
const rooms = {}; // { roomName: Set of clients }

wss.on('connection', (ws) => {
  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg);
      if (data.type === 'join') {
        ws.room = data.room;
        rooms[ws.room] = rooms[ws.room] || new Set();
        rooms[ws.room].add(ws);
      } else if (data.type === 'message') {
        const payload = JSON.stringify({ type:'message', room: data.room, payload: data.payload });
        (rooms[data.room] || []).forEach(client => {
          if (client.readyState === WebSocket.OPEN) client.send(payload);
        });
      }
    } catch (e) { console.error(e); }
  });

  ws.on('close', () => {
    if (ws.room && rooms[ws.room]) { rooms[ws.room].delete(ws); }
  });
});

console.log('WebSocket server running on ws://localhost:8080');
