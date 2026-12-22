import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useSocket } from './SocketContext.tsx';
import { useToast } from './ToastContext.tsx';
import type { User } from '../types/index.ts';
import { Avatar, Button } from '../components/ui/index.tsx';

type CallType = 'audio' | 'video';
type CallStatus = 'idle' | 'calling' | 'ringing' | 'connected';

interface IncomingCallPayload {
  callerId: string;
  callerName: string;
  callerAvatar: string;
  callType: CallType;
  offer: RTCSessionDescriptionInit;
}

interface ActivePeerInfo {
  id: string;
  name: string;
  avatarUrl?: string;
}

interface CallContextValue {
  callStatus: CallStatus;
  startCall: (partner: User, type: CallType) => Promise<void>;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

function buildRtcConfig(): RTCConfiguration {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;
  if (turnUrl && turnUrl.trim()) {
    servers.push({
      urls: turnUrl.trim(),
      username: turnUsername?.trim() || undefined,
      credential: turnCredential?.trim() || undefined,
    });
  }
  return { iceServers: servers };
}

const RTC_CONFIG = buildRtcConfig();

async function openDevice(kind: 'camera' | 'microphone'): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Open SkillSwap over HTTPS or localhost to use your camera and microphone.');
  }
  const video = kind === 'camera';
  const capture = (defaults: boolean) => navigator.mediaDevices.getUserMedia({
    audio: !video,
    video: video && (defaults || { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } }),
  });
  try {
    try {
      return await capture(false);
    } catch (error) {
      if (!(error instanceof DOMException) ||
          !['NotReadableError', 'AbortError', 'OverconstrainedError'].includes(error.name)) throw error;
      // Give a recently released device time to close before trying the default format.
      await new Promise(resolve => window.setTimeout(resolve, 450));
      return await capture(true);
    }
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new Error(`Allow the ${kind} in the site settings next to the address bar, then try again.`);
    }
    if (name === 'NotFoundError') {
      throw new Error(`No ${kind} found. Check your device settings.`);
    }
    if (name === 'NotReadableError' || name === 'AbortError') {
      throw new Error(video
        ? 'Camera busy. Turn off the camera in the other browser or close the app using it, then retry.'
        : 'Microphone busy. Close other apps using it, then retry.');
    }
    throw new Error(`Could not start your ${kind}. Check your selected device.`);
  }
}

async function openCallMedia(type: CallType, cancelled: () => boolean) {
  if (type === 'audio') return openDevice('microphone');
  const stream = await openDevice('camera');
  try {
    if (cancelled()) throw new Error('Call ended.');
    const audio = await openDevice('microphone');
    audio.getAudioTracks().forEach(track => stream.addTrack(track));
    return stream;
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    throw error;
  }
}

async function addCandidate(pc: RTCPeerConnection, ice: RTCIceCandidateInit) {
  try {
    await pc.addIceCandidate(ice);
  } catch {
    // A delayed candidate from an earlier connection must not abort the current call.
  }
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { socket } = useSocket();
  const { showToast } = useToast();

  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [callType, setCallType] = useState<CallType>('audio');
  const [peer, setPeer] = useState<ActivePeerInfo | null>(null);
  const [incomingOffer, setIncomingOffer] = useState<IncomingCallPayload | null>(null);
  const [muted, setMuted] = useState(false);
  const [remoteCameraOn, setRemoteCameraOn] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [opening, setOpening] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const attempt = useRef(0);
  const [elapsed, setElapsed] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const peerRef = useRef<ActivePeerInfo | null>(null);

  useEffect(() => {
    peerRef.current = peer;
  }, [peer]);

  const cleanupCall = useCallback(() => {
    attempt.current++;
    setOpening(false);
    setMediaError('');
    setAudioPlaybackBlocked(false);
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    setCallStatus('idle');
    setPeer(null);
    setIncomingOffer(null);
    setMuted(false);
    setCameraOff(false);
    setRemoteCameraOn(false);
    setElapsed(0);
  }, []);

  useEffect(() => () => cleanupCall(), [cleanupCall, socket]);

  useEffect(() => {
    if (callStatus !== 'connected') return;
    const timer = window.setInterval(() => {
      setElapsed((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callStatus]);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, [callStatus, callType]);

  const setupPeerConnection = useCallback(
    (targetId: string, stream: MediaStream) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        remoteStream.addTrack(event.track);
        if (event.track.kind === 'video') {
          const updateCamera = () => {
            if (pcRef.current === pc) setRemoteCameraOn(!event.track.muted && event.track.readyState === 'live');
          };
          event.track.onmute = updateCamera;
          event.track.onunmute = updateCamera;
          event.track.onended = updateCamera;
          updateCamera();
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play().then(() => {
            setAudioPlaybackBlocked(false);
          }).catch(() => {
            setAudioPlaybackBlocked(true);
          });
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('call:ice', { targetId, candidate: event.candidate.toJSON() });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        if (pc.connectionState === 'connected') {
          setCallStatus('connected');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (pc.connectionState === 'failed') showToast('Call connection failed. Check both networks and retry.', 'error');
          cleanupCall();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [socket, cleanupCall, showToast]
  );

  const enableRemoteAudio = () => {
    const audio = remoteAudioRef.current;
    if (!audio) return;
    void audio.play().then(() => {
      setAudioPlaybackBlocked(false);
      setMediaError('');
    }).catch(() => {
      setMediaError('Could not play incoming audio. Check this tab’s sound and browser permissions.');
    });
  };

  const startCall = async (partner: User, type: CallType) => {
    if (!socket?.connected) {
      showToast('Real-time connection is offline. Please wait a moment.', 'error');
      return;
    }
    if (opening || callStatus !== 'idle') {
      showToast('Finish your current call first.', 'info');
      return;
    }

    const id = ++attempt.current;
    setOpening(true);
    try {
      const stream = await openCallMedia(type, () => attempt.current !== id);
      if (attempt.current !== id) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      setOpening(false);
      localStreamRef.current = stream;
      setCallType(type);
      const info: ActivePeerInfo = {
        id: partner._id,
        name: partner.name,
        avatarUrl: partner.avatarUrl,
      };
      setPeer(info);
      setCallStatus('calling');

      const pc = setupPeerConnection(partner._id, stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (attempt.current !== id) return;
      socket.emit('call:offer', {
        receiverId: partner._id,
        callType: type,
        offer,
      });
    } catch (error) {
      if (attempt.current !== id) return;
      const message = !localStreamRef.current && error instanceof Error
        ? error.message : 'Could not start the call connection. Please retry.';
      cleanupCall();
      showToast(message, 'error');
    }
  };

  const acceptIncomingCall = async (withoutCamera = false) => {
    if (!incomingOffer || !socket || opening) return;
    const id = ++attempt.current;
    setOpening(true);
    setMediaError('');
    const type = withoutCamera ? 'audio' : incomingOffer.callType;
    let stream: MediaStream;
    try {
      stream = await openCallMedia(type, () => attempt.current !== id);
    } catch (error) {
      if (attempt.current !== id) return;
      setOpening(false);
      setMediaError(error instanceof Error ? error.message : 'Unable to open the selected devices.');
      return;
    }
    if (attempt.current !== id) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    localStreamRef.current = stream;
    setOpening(false);
    try {
      const pc = setupPeerConnection(incomingOffer.callerId, stream);
      await pc.setRemoteDescription(incomingOffer.offer);
      if (withoutCamera) {
        // Reserve the outgoing video slot so the user can enable the camera later.
        const video = pc.getTransceivers().find(t => t.receiver.track.kind === 'video');
        if (video) video.direction = 'sendrecv';
      }
      for (const ice of pendingIceRef.current.splice(0)) await addCandidate(pc, ice);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (attempt.current !== id) return;
      socket.emit('call:answer', { targetId: incomingOffer.callerId, answer });
      setCallType(incomingOffer.callType);
      setCameraOff(withoutCamera);
      setIncomingOffer(null);
      setCallStatus('connected');
    } catch {
      if (attempt.current !== id) return;
      socket.emit('call:reject', { targetId: incomingOffer.callerId });
      cleanupCall();
      showToast('Could not establish the call connection. Please call again.', 'error');
    }
  };

  const declineIncomingCall = () => {
    if (incomingOffer && socket) {
      socket.emit('call:reject', { targetId: incomingOffer.callerId });
    }
    cleanupCall();
  };

  const endCall = () => {
    if (peerRef.current && socket) {
      socket.emit('call:end', { targetId: peerRef.current.id });
    }
    cleanupCall();
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = muted;
    });
    setMuted((m) => !m);
  };

  const toggleCamera = async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    const sender = pc?.getTransceivers().find(t => t.receiver.track.kind === 'video')?.sender;
    if (!stream || !pc || !sender || opening) return;
    setOpening(true);
    let newTrack: MediaStreamTrack | undefined;
    try {
      if (!cameraOff) {
        await sender.replaceTrack(null);
        stream.getVideoTracks().forEach(track => {
          track.stop();
          stream.removeTrack(track);
        });
      } else {
        newTrack = (await openDevice('camera')).getVideoTracks()[0];
        if (pcRef.current !== pc) {
          newTrack.stop();
          return;
        }
        await sender.replaceTrack(newTrack);
        if (pcRef.current !== pc) {
          newTrack.stop();
          return;
        }
        stream.addTrack(newTrack);
      }
      if (pcRef.current === pc) setCameraOff(!cameraOff);
    } catch (error) {
      newTrack?.stop();
      if (pcRef.current === pc) showToast(error instanceof Error ? error.message : 'Unable to change camera.', 'error');
    } finally {
      if (pcRef.current === pc) setOpening(false);
    }
  };

  useEffect(() => {
    if (!socket) return;

    const onIncoming = (payload: IncomingCallPayload) => {
      if (opening || callStatus !== 'idle') {
        socket.emit('call:reject', { targetId: payload.callerId });
        return;
      }
      setIncomingOffer(payload);
      setCallType(payload.callType);
      setPeer({
        id: payload.callerId,
        name: payload.callerName,
        avatarUrl: payload.callerAvatar,
      });
      setCallStatus('ringing');
    };

    const onAnswered = async (payload: { answererId: string; answer: RTCSessionDescriptionInit }) => {
      const pc = pcRef.current;
      if (!pc || payload.answererId !== peerRef.current?.id) return;
      try {
        await pc.setRemoteDescription(payload.answer);
        for (const ice of pendingIceRef.current.splice(0)) await addCandidate(pc, ice);
        if (pcRef.current === pc) setCallStatus('connected');
      } catch {
        if (pcRef.current !== pc) return;
        cleanupCall();
        showToast('Could not connect to the other caller. Please try again.', 'error');
      }
    };

    const onIce = async (payload: { fromId: string; candidate: RTCIceCandidateInit }) => {
      if (!payload.candidate || (peerRef.current && payload.fromId !== peerRef.current.id)) return;
      if (pcRef.current?.remoteDescription) await addCandidate(pcRef.current, payload.candidate);
      else pendingIceRef.current.push(payload.candidate);
    };

    const onRejected = (payload?: { reason?: string }) => {
      showToast(payload?.reason || 'Call was declined.', 'info');
      cleanupCall();
    };

    const onEnded = () => {
      showToast('Call ended.', 'info');
      cleanupCall();
    };

    socket.on('call:incoming', onIncoming);
    socket.on('call:answered', onAnswered);
    socket.on('call:ice', onIce);
    socket.on('call:rejected', onRejected);
    socket.on('call:ended', onEnded);

    return () => {
      socket.off('call:incoming', onIncoming);
      socket.off('call:answered', onAnswered);
      socket.off('call:ice', onIce);
      socket.off('call:rejected', onRejected);
      socket.off('call:ended', onEnded);
    };
  }, [socket, callStatus, opening, cleanupCall, showToast]);

  return (
    <CallContext.Provider value={{ callStatus, startCall }}>
      {children}

      {/* Use one audio output for both video and audio calls. */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <AnimatePresence>
        {callStatus !== 'idle' && peer && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-violet-500/30 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl"
            >
              {callType === 'video' && callStatus !== 'ringing' ? (
                <div className="relative aspect-video w-full bg-black text-white">
                  <video
                    ref={remoteVideoRef}
                    muted
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover"
                  />
                  {!remoteCameraOn && (
                    <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-black">
                      <Avatar src={peer.avatarUrl} name={peer.name} size="lg" />
                      <span className="text-sm text-white/80">{callStatus === 'calling' ? 'Waiting for answer' : 'Camera off'}</span>
                    </div>
                  )}
                  <div className="absolute bottom-4 right-4 h-28 w-40 overflow-hidden rounded-2xl border-2 border-cyan-400/50 bg-slate-900 shadow-lg">
                    {cameraOff && <span className="absolute inset-0 grid place-items-center bg-black text-sm text-white">Camera off</span>}
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="absolute left-4 top-4 rounded-xl bg-slate-950/75 px-3 py-1.5 backdrop-blur-sm border border-white/10">
                    <p className="text-sm font-semibold">{peer.name}</p>
                    <p className="font-mono text-xs text-cyan-300 tabular-nums">
                      {callStatus === 'calling' ? 'Calling...' : formatDuration(elapsed)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="relative flex flex-col items-center justify-center px-6 py-14 text-center">
                  <div className="relative">
                    <motion.div
                      animate={{ scale: [1, 1.15, 1], opacity: [0.45, 0.15, 0.45] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="absolute -inset-3 rounded-full bg-gradient-to-tr from-[var(--brand-fill,#6950D9)] via-fuchsia-500 to-cyan-400 blur-md"
                    />
                    <Avatar src={peer.avatarUrl} name={peer.name} size="xl" />
                  </div>
                  <h2 className="mt-5 font-display text-xl font-bold">{peer.name}</h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
                    {callStatus === 'ringing'
                      ? `Incoming ${callType === 'video' ? 'video' : 'audio'} call...`
                      : callStatus === 'calling'
                      ? `Calling (${callType})...`
                      : formatDuration(elapsed)}
                  </p>
                </div>
              )}

              {mediaError && (
                <p role="alert" className="bg-[var(--accent-soft)] px-5 py-3 text-center text-sm text-[var(--text-primary)]">{mediaError}</p>
              )}
              {audioPlaybackBlocked && (
                <div className="bg-[var(--accent-soft)] px-5 py-3 text-center text-sm text-[var(--text-primary)]">
                  <p>Browser blocked incoming audio playback.</p>
                  <Button className="mt-2" onClick={enableRemoteAudio}>Enable audio</Button>
                </div>
              )}

              {/* Call Controls Bar */}
              <div className="flex flex-wrap items-center justify-center gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-4">
                {callStatus === 'ringing' ? (
                  <>
                    <Button variant="danger" onClick={declineIncomingCall}>
                      <PhoneOff className="h-4 w-4" />
                      Decline
                    </Button>
                    <Button
                      onClick={() => acceptIncomingCall()}
                      disabled={opening}
                    >
                      {callType === 'video' ? (
                        <Video className="h-4 w-4" />
                      ) : (
                        <Phone className="h-4 w-4" />
                      )}
                      {opening ? 'Opening devices...' : mediaError ? 'Try again' : 'Accept Call'}
                    </Button>
                    {callType === 'video' && !opening && (
                      <Button variant="outline" onClick={() => acceptIncomingCall(true)}>
                        Join without camera
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                      className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors cursor-pointer ${
                        muted ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                    </button>

                    {callType === 'video' && (
                      <button
                        type="button"
                        disabled={opening}
                        onClick={toggleCamera}
                        aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                        className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors cursor-pointer ${
                          cameraOff
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {cameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                      </button>
                    )}

                    <Button variant="danger" onClick={endCall} className="rounded-full px-6">
                      <PhoneOff className="h-4 w-4" />
                      End Call
                    </Button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </CallContext.Provider>
  );
}

export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used within CallProvider');
  return ctx;
}
