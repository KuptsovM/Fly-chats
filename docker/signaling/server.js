const { WebSocketServer, WebSocket } = require("ws");
const { randomUUID } = require("crypto");

const wss = new WebSocketServer({ port: 8080 });
const rooms = new Map();

function send(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(roomName, payload, exceptPeerId = null) {
  const room = rooms.get(roomName);
  if (!room) {
    return;
  }

  for (const [peerId, peer] of room.entries()) {
    if (peerId === exceptPeerId) {
      continue;
    }
    send(peer.ws, payload);
  }
}

function broadcastVoiceChannel(roomName, channel, payload, exceptPeerId = null) {
  const room = rooms.get(roomName);
  if (!room) {
    return;
  }

  for (const [peerId, peer] of room.entries()) {
    if (peerId === exceptPeerId) {
      continue;
    }
    if (peer.voiceChannel !== channel) {
      continue;
    }
    send(peer.ws, payload);
  }
}

function ensureRoom(roomName) {
  if (!rooms.has(roomName)) {
    rooms.set(roomName, new Map());
  }
  return rooms.get(roomName);
}

function getVoicePeers(roomName, channel, exceptPeerId = null) {
  const room = rooms.get(roomName);
  if (!room) {
    return [];
  }

  const peers = [];
  for (const [peerId, peer] of room.entries()) {
    if (peerId === exceptPeerId) {
      continue;
    }
    if (peer.voiceChannel !== channel) {
      continue;
    }
    peers.push({ peerId, nickname: peer.nickname });
  }
  return peers;
}

function buildRoomSnapshot(roomName) {
  const room = rooms.get(roomName);
  if (!room) {
    return [];
  }

  const list = [];
  for (const [peerId, peer] of room.entries()) {
    list.push({
      peerId,
      nickname: peer.nickname,
      voiceChannel: peer.voiceChannel,
    });
  }
  return list;
}

function emitRoomSnapshot(roomName) {
  broadcastRoom(roomName, {
    type: "room-state",
    peers: buildRoomSnapshot(roomName),
  });
}

function leaveVoice(ws, shouldEmitSnapshot = true) {
  if (!ws.room || !ws.voiceChannel) {
    return;
  }

  const oldChannel = ws.voiceChannel;
  ws.voiceChannel = null;

  broadcastVoiceChannel(ws.room, oldChannel, {
    type: "voice-peer-left",
    peerId: ws.peerId,
    channel: oldChannel,
  }, ws.peerId);

  send(ws, { type: "voice-left", channel: oldChannel });

  if (shouldEmitSnapshot) {
    emitRoomSnapshot(ws.room);
  }
}

function cleanupPeer(ws) {
  const roomName = ws.room;
  const peerId = ws.peerId;

  if (!roomName || !peerId) {
    return;
  }

  const room = rooms.get(roomName);
  if (!room) {
    return;
  }

  leaveVoice(ws, false);

  room.delete(peerId);
  broadcastRoom(roomName, { type: "peer-left", peerId }, peerId);
  emitRoomSnapshot(roomName);

  if (room.size === 0) {
    rooms.delete(roomName);
  }
}

wss.on("connection", (ws) => {
  ws.peerId = randomUUID();
  ws.room = null;
  ws.nickname = "Anonymous";
  ws.voiceChannel = null;

  ws.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch (error) {
      return;
    }

    const { type, room, nickname, to } = message;

    if (type === "join") {
      const roomName = room || "general";
      ws.room = roomName;
      ws.nickname = nickname || "Anonymous";

      const peers = ensureRoom(roomName);
      peers.set(ws.peerId, {
        ws,
        nickname: ws.nickname,
        voiceChannel: null,
      });

      send(ws, { type: "joined", peerId: ws.peerId, room: roomName });
      broadcastRoom(roomName, {
        type: "peer-joined",
        peerId: ws.peerId,
        nickname: ws.nickname,
      }, ws.peerId);
      emitRoomSnapshot(roomName);

      return;
    }

    const roomPeers = rooms.get(ws.room);
    if (!roomPeers) {
      return;
    }

    if (type === "join-voice") {
      const peer = roomPeers.get(ws.peerId);
      if (!peer) {
        return;
      }

      const nextChannel = message.channel || "General";
      if (peer.voiceChannel === nextChannel) {
        send(ws, {
          type: "voice-joined",
          channel: nextChannel,
          peers: getVoicePeers(ws.room, nextChannel, ws.peerId),
        });
        return;
      }

      if (peer.voiceChannel) {
        leaveVoice(ws, false);
      }

      ws.voiceChannel = nextChannel;
      peer.voiceChannel = nextChannel;

      const peersInChannel = getVoicePeers(ws.room, nextChannel, ws.peerId);
      send(ws, {
        type: "voice-joined",
        channel: nextChannel,
        peers: peersInChannel,
      });

      broadcastVoiceChannel(ws.room, nextChannel, {
        type: "voice-peer-joined",
        peerId: ws.peerId,
        nickname: ws.nickname,
        channel: nextChannel,
      }, ws.peerId);

      emitRoomSnapshot(ws.room);
      return;
    }

    if (type === "leave-voice") {
      const peer = roomPeers.get(ws.peerId);
      if (!peer || !peer.voiceChannel) {
        return;
      }
      leaveVoice(ws);
      peer.voiceChannel = null;
      return;
    }

    if (["offer", "answer", "ice-candidate"].includes(type) && to) {
      const sender = roomPeers.get(ws.peerId);
      const target = roomPeers.get(to);
      if (!target || !sender) {
        return;
      }

      if (!sender.voiceChannel || sender.voiceChannel !== target.voiceChannel) {
        return;
      }

      send(target.ws, {
        ...message,
        from: ws.peerId,
        nickname: ws.nickname,
      });
      return;
    }

    if (type === "chat") {
      broadcastRoom(ws.room, {
        type: "chat",
        text: message.text || "",
        channelId: message.channelId,
        from: ws.peerId,
        nickname: ws.nickname,
      }, ws.peerId);
    }
  });

  ws.on("close", () => cleanupPeer(ws));
  ws.on("error", () => cleanupPeer(ws));
});

console.log("Signaling server started on ws://0.0.0.0:8080");
