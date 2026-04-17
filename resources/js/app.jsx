import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import Auth from './components/Auth';

const ICE_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

function App({ signalUrl, csrfToken }) {
    const [user, setUser] = useState(null);
    const [authChecking, setAuthChecking] = useState(true);

    const [servers, setServers] = useState([]);
    const [activeServer, setActiveServer] = useState(null);
    const [channels, setChannels] = useState([]);
    const [activeTextChannel, setActiveTextChannel] = useState(null);

    const [room, setRoom] = useState('');
    const [status, setStatus] = useState("Disconnected");
    const [connected, setConnected] = useState(false);
    
    const [isMuted, setIsMuted] = useState(false);
    const [isCameraOff, setIsCameraOff] = useState(false);
    const [mediaMode, setMediaMode] = useState("none");
    
    const [currentVoiceChannel, setCurrentVoiceChannel] = useState(null);
    const [roomPeers, setRoomPeers] = useState([]);
    
    const [messages, setMessages] = useState([]);
    const [chatInput, setChatInput] = useState("");

    const [micLevel, setMicLevel] = useState(0);
    const [micStateText, setMicStateText] = useState("silent");

    const wsRef = useRef(null);
    const localStreamRef = useRef(null);
    const peersRef = useRef(new Map());
    const peerIdRef = useRef(null);
    const localVideoRef = useRef(null);
    const remoteVideosRef = useRef({});

    const audioContextRef = useRef(null);
    const analyserRef = useRef(null);
    const analyserDataRef = useRef(null);
    const micAnimationRef = useRef(null);

    const messagesEndRef = useRef(null);

    // Fetch user on mount
    useEffect(() => {
        fetch('/api/user', {
            headers: {
                'Accept': 'application/json',
                'X-CSRF-TOKEN': csrfToken
            }
        })
        .then(res => {
            if (res.ok) return res.json();
            throw new Error('Not authenticated');
        })
        .then(data => {
            setUser(data);
        })
        .catch(() => setUser(null))
        .finally(() => setAuthChecking(false));
    }, [csrfToken]);

    // Fetch servers when user is authenticated
    useEffect(() => {
        if (user) {
            fetch('/api/servers', { headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrfToken } })
            .then(res => res.json())
            .then(data => {
                setServers(data);
                if (data.length > 0) {
                    handleSelectServer(data[0]);
                }
            });
        }
    }, [user, csrfToken]);

    // Fetch messages when active text channel changes
    useEffect(() => {
        if (user && activeTextChannel) {
            fetch(`/api/channels/${activeTextChannel.id}/messages`, { headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrfToken } })
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data)) {
                    setMessages(data.map(m => ({ author: m.user.name, text: m.content })));
                }
            });
        }
    }, [user, activeTextChannel, csrfToken]);

    const handleLogout = async () => {
        await fetch('/api/logout', {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'X-CSRF-TOKEN': csrfToken
            }
        });
        setUser(null);
        leaveRoom();
    };

    const handleCreateServer = async () => {
        const name = prompt("Enter server name:");
        if (!name) return;
        const res = await fetch('/api/servers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrfToken },
            body: JSON.stringify({ name })
        });
        if (res.ok) {
            const newServer = await res.json();
            setServers([...servers, newServer]);
            handleSelectServer(newServer);
        }
    };

    const handleSelectServer = (server) => {
        setActiveServer(server);
        setChannels(server.channels || []);
        const textChannels = (server.channels || []).filter(c => c.type === 'text');
        if (textChannels.length > 0) setActiveTextChannel(textChannels[0]);
        else setActiveTextChannel(null);
        
        setRoom(`server-${server.id}`);
        leaveRoom(); // Disconnect from previous server room if connected
    };

    const handleCreateChannel = async (type) => {
        if (!activeServer) return;
        const name = prompt(`Enter ${type} channel name:`);
        if (!name) return;
        const res = await fetch(`/api/servers/${activeServer.id}/channels`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrfToken },
            body: JSON.stringify({ name, type })
        });
        if (res.ok) {
            const newChannel = await res.json();
            const updatedChannels = [...channels, newChannel];
            setChannels(updatedChannels);
            
            const updatedServers = servers.map(s => s.id === activeServer.id ? {...s, channels: updatedChannels} : s);
            setServers(updatedServers);
        }
    };

    const addMessage = useCallback((author, text) => {
        setMessages((prev) => [...prev, { author, text }]);
    }, []);

    const sendSignal = useCallback((payload) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            return false;
        }
        wsRef.current.send(JSON.stringify({
            ...payload,
            room,
            nickname: user?.name || "User",
            from: peerIdRef.current,
        }));
        return true;
    }, [room, user]);

    const attachRemoteStream = useCallback((peerId, stream) => {
        if (remoteVideosRef.current[peerId]) {
            remoteVideosRef.current[peerId].srcObject = stream;
        } else {
            setTimeout(() => {
                if (remoteVideosRef.current[peerId]) {
                    remoteVideosRef.current[peerId].srcObject = stream;
                }
            }, 100);
        }
    }, []);

    const removeRemoteStream = useCallback((peerId) => {
        const pc = peersRef.current.get(peerId);
        if (pc) {
            pc.close();
            peersRef.current.delete(peerId);
        }
        if (remoteVideosRef.current[peerId]) {
            delete remoteVideosRef.current[peerId];
        }
        // Force state update to re-render video grid
        setRoomPeers(prev => [...prev]);
    }, []);

    const createPeerConnection = useCallback((remotePeerId) => {
        let pc = peersRef.current.get(remotePeerId);
        if (pc) return pc;

        pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

        if (localStreamRef.current && localStreamRef.current.getTracks().length > 0) {
            localStreamRef.current.getTracks().forEach((track) => {
                pc.addTrack(track, localStreamRef.current);
            });
        } else {
            pc.addTransceiver("audio", { direction: "recvonly" });
            pc.addTransceiver("video", { direction: "recvonly" });
        }

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                sendSignal({
                    type: "ice-candidate",
                    to: remotePeerId,
                    candidate: event.candidate,
                });
            }
        };

        pc.ontrack = (event) => {
            attachRemoteStream(remotePeerId, event.streams[0]);
        };

        pc.onconnectionstatechange = () => {
            if (["closed", "failed", "disconnected"].includes(pc.connectionState)) {
                removeRemoteStream(remotePeerId);
            }
        };

        peersRef.current.set(remotePeerId, pc);
        return pc;
    }, [sendSignal, attachRemoteStream, removeRemoteStream]);

    const createOfferFor = useCallback(async (peerId) => {
        const pc = createPeerConnection(peerId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal({
            type: "offer",
            to: peerId,
            offer: pc.localDescription,
        });
    }, [createPeerConnection, sendSignal]);

    const handleOffer = useCallback(async (message) => {
        const pc = createPeerConnection(message.from);
        await pc.setRemoteDescription(new RTCSessionDescription(message.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({
            type: "answer",
            to: message.from,
            answer: pc.localDescription,
        });
    }, [createPeerConnection, sendSignal]);

    const handleAnswer = useCallback(async (message) => {
        const pc = peersRef.current.get(message.from);
        if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(message.answer));
        }
    }, []);

    const handleIceCandidate = useCallback(async (message) => {
        const pc = peersRef.current.get(message.from);
        if (pc && message.candidate) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(message.candidate));
            } catch (e) {
                console.error("Error adding ice candidate", e);
            }
        }
    }, []);

    const applyTrackStates = useCallback(() => {
        if (!localStreamRef.current) return;
        localStreamRef.current.getAudioTracks().forEach((track) => {
            track.enabled = !isMuted;
        });
        localStreamRef.current.getVideoTracks().forEach((track) => {
            track.enabled = !isCameraOff;
        });
    }, [isMuted, isCameraOff]);

    useEffect(() => {
        applyTrackStates();
    }, [applyTrackStates]);

    const stopMicMonitor = useCallback(() => {
        if (micAnimationRef.current) {
            cancelAnimationFrame(micAnimationRef.current);
            micAnimationRef.current = null;
        }
        if (audioContextRef.current) {
            audioContextRef.current.close().catch(() => {});
            audioContextRef.current = null;
        }
        analyserRef.current = null;
        analyserDataRef.current = null;
        setMicLevel(0);
        setMicStateText("silent");
    }, []);

    const startMicMonitor = useCallback(async () => {
        stopMicMonitor();
        if (!localStreamRef.current || localStreamRef.current.getAudioTracks().length === 0) {
            setMicStateText("no mic");
            return;
        }

        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            audioContextRef.current = new AudioCtx();
            const source = audioContextRef.current.createMediaStreamSource(localStreamRef.current);
            analyserRef.current = audioContextRef.current.createAnalyser();
            analyserRef.current.fftSize = 2048;
            analyserRef.current.smoothingTimeConstant = 0.82;
            analyserDataRef.current = new Uint8Array(analyserRef.current.fftSize);
            source.connect(analyserRef.current);

            const tick = () => {
                if (!analyserRef.current || !analyserDataRef.current) return;
                analyserRef.current.getByteTimeDomainData(analyserDataRef.current);
                let sum = 0;
                for (let i = 0; i < analyserDataRef.current.length; i++) {
                    const centered = (analyserDataRef.current[i] - 128) / 128;
                    sum += centered * centered;
                }
                const rms = Math.sqrt(sum / analyserDataRef.current.length);
                const volume = Math.min(100, rms * 300);
                
                setMicLevel(volume);
                setMicStateText(volume > 12 ? "speaking" : "silent");
                
                micAnimationRef.current = requestAnimationFrame(tick);
            };
            micAnimationRef.current = requestAnimationFrame(tick);
        } catch (e) {
            setMicStateText("monitor unavailable");
        }
    }, [stopMicMonitor]);

    useEffect(() => {
        if (isMuted && micStateText !== "no mic" && micStateText !== "monitor unavailable") {
            setMicStateText("muted");
            setMicLevel(0);
        }
    }, [isMuted, micStateText]);

    const ensureLocalMedia = async () => {
        if (localStreamRef.current) return;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error("Browser does not support getUserMedia");
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
            localStreamRef.current = stream;
            setMediaMode("audio-video");
            applyTrackStates();
            if (localVideoRef.current) localVideoRef.current.srcObject = stream;
            startMicMonitor();
            return;
        } catch (e) {}

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            localStreamRef.current = stream;
            setMediaMode("audio-only");
            setIsCameraOff(true);
            applyTrackStates();
            startMicMonitor();
            return;
        } catch (e) {}

        localStreamRef.current = new MediaStream();
        setMediaMode("receive-only");
        setIsMuted(true);
        setIsCameraOff(true);
        startMicMonitor();
    };

    const clearPeerConnections = useCallback(() => {
        for (const peerId of Array.from(peersRef.current.keys())) {
            removeRemoteStream(peerId);
        }
    }, [removeRemoteStream]);

    const connectWebSocket = useCallback(() => {
        if (!room) {
            setStatus("Please select a server first");
            return;
        }

        wsRef.current = new WebSocket(signalUrl);
        wsRef.current.onopen = () => {
            setStatus(`Connected to server`);
            setConnected(true);
            wsRef.current.send(JSON.stringify({ type: "join", room, nickname: user?.name, from: peerIdRef.current }));
        };
        wsRef.current.onclose = () => {
            setStatus("Disconnected");
            setConnected(false);
            setCurrentVoiceChannel(null);
        };
        wsRef.current.onerror = () => {
            setStatus("WebSocket error");
        };

        wsRef.current.onmessage = async (event) => {
            const message = JSON.parse(event.data);
            try {
                switch (message.type) {
                    case "joined":
                        peerIdRef.current = message.peerId;
                        setStatus(`Connected to server`);
                        break;
                    case "room-state":
                        setRoomPeers(message.peers || []);
                        break;
                    case "peer-left":
                        removeRemoteStream(message.peerId);
                        break;
                    case "voice-joined":
                        setCurrentVoiceChannel(message.channel);
                        setStatus(`Voice: ${channels.find(c => c.id.toString() === message.channel)?.name || 'Channel'}`);
                        clearPeerConnections();
                        for (const peer of message.peers || []) {
                            await createOfferFor(peer.peerId);
                        }
                        break;
                    case "voice-left":
                        setCurrentVoiceChannel(null);
                        setStatus(`Connected to server (not in voice)`);
                        clearPeerConnections();
                        break;
                    case "voice-peer-joined":
                        break;
                    case "voice-peer-left":
                        removeRemoteStream(message.peerId);
                        break;
                    case "offer":
                        await handleOffer(message);
                        break;
                    case "answer":
                        await handleAnswer(message);
                        break;
                    case "ice-candidate":
                        await handleIceCandidate(message);
                        break;
                    case "chat":
                        if (activeTextChannel && message.channelId === activeTextChannel.id) {
                            addMessage(message.nickname || "peer", message.text || "");
                        }
                        break;
                    default:
                        break;
                }
            } catch (e) {
                setStatus(`Error: ${e.message}`);
            }
        };
    }, [signalUrl, room, user, addMessage, removeRemoteStream, clearPeerConnections, currentVoiceChannel, createOfferFor, handleOffer, handleAnswer, handleIceCandidate, activeTextChannel, channels]);

    const joinRoom = async () => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            setStatus("Already connected");
            return;
        }
        try {
            setStatus("Requesting mic/camera access...");
            await ensureLocalMedia();
            connectWebSocket();
        } catch (error) {
            setStatus(`Cannot access media: ${error.message}`);
        }
    };

    const leaveRoom = () => {
        if (wsRef.current) {
            wsRef.current.close();
            wsRef.current = null;
        }
        clearPeerConnections();
        stopMicMonitor();
        peerIdRef.current = null;
        setRoomPeers([]);
        setCurrentVoiceChannel(null);
        setStatus("Disconnected");
        setConnected(false);
    };

    const joinVoiceChannel = (channelId) => {
        const chIdStr = channelId.toString();
        if (!sendSignal({ type: "join-voice", channel: chIdStr })) {
            setStatus("Connect to server first");
        }
    };

    const leaveVoiceChannel = () => {
        if (!sendSignal({ type: "leave-voice" })) {
            setStatus("Connect to server first");
        }
    };

    const toggleMute = () => {
        if (!localStreamRef.current || localStreamRef.current.getAudioTracks().length === 0) {
            setStatus("Microphone device not found");
            return;
        }
        setIsMuted(!isMuted);
    };

    const toggleCamera = () => {
        if (!localStreamRef.current || localStreamRef.current.getVideoTracks().length === 0) {
            setStatus("Camera device not found");
            return;
        }
        setIsCameraOff(!isCameraOff);
    };

    const sendChat = async () => {
        if (!chatInput.trim() || !activeTextChannel) return;
        const text = chatInput.trim();
        
        setChatInput("");
        
        const res = await fetch(`/api/channels/${activeTextChannel.id}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrfToken },
            body: JSON.stringify({ content: text })
        });
        
        if (res.ok) {
            addMessage(user.name, text);
            sendSignal({ type: "chat", text: text, channelId: activeTextChannel.id });
        }
    };

    useEffect(() => {
        if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
        }
    }, [messages]);

    if (authChecking) {
        return <div style={{ color: 'white', padding: '20px' }}>Loading...</div>;
    }

    if (!user) {
        return <Auth onAuthSuccess={(userData) => setUser(userData)} csrfToken={csrfToken} />;
    }

    const textChannels = channels.filter(c => c.type === 'text');
    const voiceChannels = channels.filter(c => c.type === 'voice');
    const inVoicePeers = roomPeers.filter(p => p.voiceChannel === currentVoiceChannel && p.peerId !== peerIdRef.current);

    return (
        <div className="app">
            <aside className="guilds">
                {servers.map(server => (
                    <button 
                        key={server.id} 
                        className={`guild-btn ${activeServer?.id === server.id ? 'active' : ''}`}
                        onClick={() => handleSelectServer(server)}
                        title={server.name}
                    >
                        {server.name.substring(0, 2).toUpperCase()}
                    </button>
                ))}
                <button className="guild-btn" onClick={handleCreateServer} style={{ background: 'var(--discord-success)' }}>+</button>
            </aside>

            <aside className="sidebar">
                <div className="server-header">{activeServer ? activeServer.name : "Select a Server"}</div>
                <div className="sidebar-scroll">
                    {!connected ? (
                        <button onClick={joinRoom} className="base primary" disabled={!activeServer}>Connect Server Services</button>
                    ) : (
                        <button onClick={leaveRoom} className="base danger">Disconnect Server Services</button>
                    )}

                    <div className="section-title">
                        Text Channels
                        <button onClick={() => handleCreateChannel('text')} style={{float: 'right', background: 'none', border: 'none', color: 'var(--discord-muted)', cursor: 'pointer'}}>+</button>
                    </div>
                    <div className="channel-list">
                        {textChannels.map(ch => (
                            <div key={ch.id} className="channel-item">
                                <button
                                    onClick={() => setActiveTextChannel(ch)}
                                    className={activeTextChannel?.id === ch.id ? "active" : ""}
                                >
                                    # {ch.name}
                                </button>
                            </div>
                        ))}
                    </div>

                    <div className="section-title">
                        Voice Channels
                        <button onClick={() => handleCreateChannel('voice')} style={{float: 'right', background: 'none', border: 'none', color: 'var(--discord-muted)', cursor: 'pointer'}}>+</button>
                    </div>
                    <div className="channel-list">
                        {voiceChannels.map(ch => (
                            <div key={ch.id} className="channel-item">
                                <button
                                    onClick={() => joinVoiceChannel(ch.id)}
                                    disabled={!connected}
                                    className={currentVoiceChannel === ch.id.toString() ? "active" : ""}
                                >
                                    🔊 {ch.name}
                                </button>
                            </div>
                        ))}
                    </div>
                    {currentVoiceChannel && (
                        <button onClick={leaveVoiceChannel} className="base" style={{marginBottom: '20px'}}>Leave Voice Channel</button>
                    )}

                    <div className="section-title">Microphone Monitor</div>
                    <div className="mic-card">
                        <div className="mic-head">
                            <span>Local Mic</span>
                            <span className="mic-state">
                                <span className={`dot ${micStateText === 'speaking' ? 'speaking' : micStateText === 'muted' ? 'muted' : ''}`}></span>
                                <span>{micStateText}</span>
                            </span>
                        </div>
                        <div className="meter">
                            <div className="meter-fill" style={{ width: `${micLevel}%` }}></div>
                        </div>
                        <div className="meter-label">Level: {Math.round(micLevel)}%</div>
                    </div>
                </div>

                <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column' }}>
                    <div className="row" style={{ marginBottom: '8px' }}>
                        <button onClick={toggleMute} className="base" style={{marginBottom: 0}}>{isMuted ? "Unmute" : "Mute"}</button>
                        <button onClick={toggleCamera} className="base" style={{marginBottom: 0}}>{isCameraOff ? "Camera On" : "Camera Off"}</button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <div className="footer-name">{user.name}</div>
                            <div className="footer-sub" style={{cursor: 'pointer'}} onClick={handleLogout}>Log Out</div>
                        </div>
                    </div>
                </div>
            </aside>

            <main className="main">
                <div className="topbar">
                    <h3># {activeTextChannel ? activeTextChannel.name : "welcome"}</h3>
                    <span className="badge">mode: {mediaMode}</span>
                </div>

                <div className="content-wrap">
                    <section className="videos-panel">
                        <div className="videos">
                            <div className="video-card">
                                <video ref={localVideoRef} autoPlay playsInline muted></video>
                                <div className="meta">
                                    <span>You</span>
                                    <span className="pill">local</span>
                                </div>
                            </div>
                            {inVoicePeers.map(peer => (
                                <div key={peer.peerId} className="video-card">
                                    <video 
                                        autoPlay 
                                        playsInline 
                                        ref={(el) => {
                                            if (el && !remoteVideosRef.current[peer.peerId]) {
                                                remoteVideosRef.current[peer.peerId] = el;
                                                const pc = peersRef.current.get(peer.peerId);
                                                if (pc) {
                                                    const receivers = pc.getReceivers();
                                                    const tracks = receivers.map(r => r.track).filter(Boolean);
                                                    if (tracks.length > 0) {
                                                        el.srcObject = new MediaStream(tracks);
                                                    }
                                                }
                                            }
                                        }}
                                    ></video>
                                    <div className="meta">
                                        <span>{peer.nickname}</span>
                                        <span className="pill">remote</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="chat-panel" style={{ display: 'flex', flexDirection: 'column' }}>
                        <div className="messages" style={{ flex: 1, overflowY: 'auto' }}>
                            {messages.map((msg, idx) => (
                                <div key={idx} className="message">
                                    <b>{msg.author}:</b> {msg.text}
                                </div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>
                        <div className="row" style={{ marginTop: 'auto' }}>
                            <input
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && sendChat()}
                                placeholder={`Message #${activeTextChannel ? activeTextChannel.name : ''}`}
                                disabled={!activeTextChannel}
                            />
                            <button onClick={sendChat} className="base success" style={{ width: 'auto', padding: '0 20px' }} disabled={!activeTextChannel}>
                                Send
                            </button>
                        </div>
                    </section>
                </div>
            </main>

            <aside className="members">
                <div className="section-title" style={{ marginTop: 0 }}>Members</div>
                <div className="member-list">
                    {roomPeers.length === 0 ? (
                        <p className="muted-text">No users connected</p>
                    ) : (
                        roomPeers.map(peer => (
                            <p key={peer.peerId}>
                                {peer.peerId === peerIdRef.current ? "you" : peer.nickname} 
                                <span className="muted-text">
                                    ({peer.voiceChannel ? `🔊 ${channels.find(c => c.id.toString() === peer.voiceChannel)?.name || peer.voiceChannel}` : "not in voice"})
                                </span>
                            </p>
                        ))
                    )}
                </div>
            </aside>
        </div>
    );
}

const rootEl = document.getElementById("root");
if (rootEl) {
    const root = createRoot(rootEl);
    root.render(
        <App 
            signalUrl={rootEl.dataset.signalUrl} 
            csrfToken={rootEl.dataset.csrfToken}
        />
    );
}
