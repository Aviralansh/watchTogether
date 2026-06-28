import React, { useState, useEffect, useRef } from 'react';
import { Peer } from 'peerjs';
import { Film, Video, Users, Play, Copy, ShieldCheck, Loader2, Mic, MicOff, Camera, CameraOff, Maximize, Settings } from 'lucide-react';
import './index.css';

function App() {
  const [peer, setPeer] = useState(null);
  const [myId, setMyId] = useState('');
  const [role, setRole] = useState(null); // 'host' or 'guest'
  const [guestInputId, setGuestInputId] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('disconnected'); // disconnected, waiting, connected
  const [copied, setCopied] = useState(false);
  const [hasMovie, setHasMovie] = useState(false);

  // AV Toggles
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);

  // Streams
  const [myCamStream, setMyCamStream] = useState(null);
  
  // Refs
  const localCamRef = useRef(null);
  const remoteCamRef = useRef(null);
  const moviePlayerRef = useRef(null);
  const peerInstance = useRef(null);
  const dataConnection = useRef(null);
  const movieCallRef = useRef(null);

  useEffect(() => {
    if (myCamStream && localCamRef.current) {
      localCamRef.current.srcObject = myCamStream;
    }
  }, [myCamStream, role, connectionStatus]);

  const toggleCam = () => {
    if (myCamStream) {
      myCamStream.getVideoTracks().forEach(t => t.enabled = !camEnabled);
      setCamEnabled(!camEnabled);
    }
  };

  const toggleMic = () => {
    if (myCamStream) {
      myCamStream.getAudioTracks().forEach(t => t.enabled = !micEnabled);
      setMicEnabled(!micEnabled);
    }
  };

  const toggleFullscreen = () => {
    if (moviePlayerRef.current) {
      if (!document.fullscreenElement) {
        moviePlayerRef.current.requestFullscreen().catch(err => console.error(err));
      } else {
        document.exitFullscreen();
      }
    }
  };

  const changeQuality = (e) => {
    const bitrate = parseInt(e.target.value);
    if (dataConnection.current) {
      dataConnection.current.send({ type: 'quality', bitrate });
    }
  };

  const initPeer = (isHost, onOpenCallback) => {
    const newPeer = new Peer();
    
    newPeer.on('open', (id) => {
      setMyId(id);
      setRole(isHost ? 'host' : 'guest');
      setConnectionStatus(isHost ? 'waiting' : 'disconnected');
      if (onOpenCallback) onOpenCallback(newPeer);
    });

    newPeer.on('connection', (conn) => {
      if (isHost) {
        setConnectionStatus('connected');
        dataConnection.current = conn;

        // Host requests media AFTER connection is made
        navigator.mediaDevices.getUserMedia({ video: true, audio: true })
          .then(stream => {
            setMyCamStream(stream);
            if (localCamRef.current) localCamRef.current.srcObject = stream;
            
            const call = newPeer.call(conn.peer, stream, { metadata: { type: 'cam' } });
            call.on('stream', (remoteStream) => {
              if (remoteCamRef.current) remoteCamRef.current.srcObject = remoteStream;
            });
          })
          .catch(err => console.error("Host cam error", err));

        // Listen for quality change requests from guest
        conn.on('data', (data) => {
          if (data.type === 'quality' && movieCallRef.current) {
            const sender = movieCallRef.current.peerConnection.getSenders().find(s => s.track && s.track.kind === 'video');
            if (sender) {
              const params = sender.getParameters();
              if (!params.encodings) params.encodings = [{}];
              params.encodings[0].maxBitrate = data.bitrate;
              sender.setParameters(params).catch(e => console.error(e));
            }
          }
        });
      }
    });

    newPeer.on('call', (call) => {
      const type = call.metadata?.type;
      
      if (type === 'cam') {
        // Guest requests media AFTER receiving cam call
        navigator.mediaDevices.getUserMedia({ video: true, audio: true })
          .then(stream => {
            setMyCamStream(stream);
            if (localCamRef.current) localCamRef.current.srcObject = stream;
            
            call.answer(stream);
            call.on('stream', (remoteStream) => {
              if (remoteCamRef.current) remoteCamRef.current.srcObject = remoteStream;
            });
          })
          .catch(err => {
            console.error("Guest cam error", err);
            call.answer(); // answer without stream if denied
          });
      } else if (type === 'movie') {
        call.answer();
        call.on('stream', (remoteStream) => {
          if (moviePlayerRef.current) {
            moviePlayerRef.current.srcObject = remoteStream;
            moviePlayerRef.current.muted = false;
            setHasMovie(true);
          }
        });
      }
    });

    newPeer.on('disconnected', () => {
      setConnectionStatus('disconnected');
    });

    setPeer(newPeer);
    peerInstance.current = newPeer;
  };

  const joinRoom = () => {
    if (!guestInputId.trim()) return;
    initPeer(false, (openedPeer) => {
      const conn = openedPeer.connect(guestInputId);
      conn.on('open', () => {
        setConnectionStatus('connected');
        dataConnection.current = conn;
      });
    });
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    if (moviePlayerRef.current) {
      moviePlayerRef.current.src = url;
      moviePlayerRef.current.play();
      setHasMovie(true);

      moviePlayerRef.current.onloadedmetadata = () => {
        const stream = moviePlayerRef.current.captureStream ? moviePlayerRef.current.captureStream() : moviePlayerRef.current.mozCaptureStream();
        if (stream && dataConnection.current && peerInstance.current) {
           movieCallRef.current = peerInstance.current.call(dataConnection.current.peer, stream, { metadata: { type: 'movie' } });
        }
      };
    }
  };

  const copyId = () => {
    navigator.clipboard.writeText(myId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!role) {
    return (
      <div className="app-container">
        <div className="landing-page">
          <div className="landing-header">
            <h1 className="text-gradient">Sync & Watch</h1>
            <p>Stream movies directly from your device and watch together with flawless sync. Serverless, secure, and purely peer-to-peer.</p>
          </div>
          
          <div className="landing-actions">
            <div className="glass-panel action-card">
              <Film size={40} className="text-gradient" />
              <div>
                <h3>Host a Movie Night</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
                  Select a video file from your laptop and stream it in real-time.
                </p>
              </div>
              <button className="btn btn-primary" onClick={() => initPeer(true)}>
                <Play size={20} /> Create Room
              </button>
            </div>

            <div className="glass-panel action-card">
              <Users size={40} className="text-gradient" />
              <div>
                <h3>Join a Partner</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
                  Enter your partner's Room ID to connect and watch together.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Enter Room ID" 
                  value={guestInputId}
                  onChange={(e) => setGuestInputId(e.target.value)}
                />
                <button className="btn btn-primary" onClick={joinRoom}>
                  Join
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      {copied && <div className="copy-toast">Room ID Copied!</div>}
      
      <div className="room-container">
        {/* Main Stage */}
        <div className="glass-panel main-stage">
          <video ref={moviePlayerRef} className="movie-player" controls autoPlay />
          
          {!hasMovie && (
             <div className="empty-state">
               {role === 'host' ? (
                 <>
                   <Video size={48} opacity={0.5} />
                   <h2>Select a Movie to Stream</h2>
                   <div className="file-upload-wrapper mt-4">
                     <button className="btn btn-primary">Choose File</button>
                     <input type="file" accept="video/*" onChange={handleFileUpload} />
                   </div>
                 </>
               ) : (
                 <>
                   <Loader2 size={48} opacity={0.5} className="lucide-spin" />
                   <h2>Waiting for Host to Stream...</h2>
                   <p>Grab your popcorn, the movie is starting soon.</p>
                 </>
               )}
             </div>
          )}

          <div className="status-bar">
            <div className="status-indicator">
              <div className={`dot ${connectionStatus}`}></div>
              <span>
                {connectionStatus === 'connected' ? 'Connected & Secured' : 
                 connectionStatus === 'waiting' ? 'Waiting for partner...' : 'Disconnected'}
              </span>
              {connectionStatus === 'connected' && <ShieldCheck size={16} color="#10b981" />}
            </div>
            
            {hasMovie && (
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                {role === 'guest' && (
                  <div className="quality-selector">
                    <Settings size={16} />
                    <select onChange={changeQuality} className="quality-select">
                      <option value="4000000">High (1080p+)</option>
                      <option value="2000000">Medium (720p)</option>
                      <option value="800000">Low (480p)</option>
                    </select>
                  </div>
                )}
                <button className="icon-btn" onClick={toggleFullscreen} title="Fullscreen">
                  <Maximize size={20} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Side Panel */}
        <div className="side-panel">
          {role === 'host' && connectionStatus === 'waiting' && (
            <div className="glass-panel connection-details">
              <h3 style={{ fontSize: '1.125rem' }}>Your Room ID</h3>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Share this code with your partner so they can join you.
              </p>
              <div className="code-box" onClick={copyId}>
                {myId || 'Generating...'}
              </div>
              <button className="btn btn-secondary" onClick={copyId}>
                <Copy size={16} /> Copy ID
              </button>
            </div>
          )}

          <div className="cam-container">
            <video ref={localCamRef} className="cam-video" autoPlay muted playsInline />
            <div className="cam-label">You</div>
            {myCamStream && (
              <div className="cam-controls">
                <button className={`icon-btn ${!micEnabled ? 'muted' : ''}`} onClick={toggleMic}>
                  {micEnabled ? <Mic size={16}/> : <MicOff size={16}/>}
                </button>
                <button className={`icon-btn ${!camEnabled ? 'muted' : ''}`} onClick={toggleCam}>
                  {camEnabled ? <Camera size={16}/> : <CameraOff size={16}/>}
                </button>
              </div>
            )}
          </div>

          <div className="cam-container">
            {connectionStatus === 'connected' ? (
               <>
                 <video ref={remoteCamRef} className="cam-video" autoPlay playsInline />
                 <div className="cam-label">Partner</div>
               </>
            ) : (
               <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.5)', color: 'var(--text-secondary)' }}>
                 <Users size={32} opacity={0.5} />
               </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
