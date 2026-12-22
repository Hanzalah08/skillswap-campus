import { useEffect, useRef, useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { useToast } from '../context/ToastContext.tsx';
import { Button } from './ui/index.tsx';

interface VoiceRecorderProps {
  onCancel: () => void;
  onSend: (blob: Blob, seconds: number) => void;
}

// Check decoded samples, not file size. Opus can encode minutes of silence.
async function audibleDuration(blob: Blob) {
  if (!blob.size) return 0;
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const audio = await decoder.decodeAudioData(await blob.arrayBuffer());
  const windowSize = Math.round(audio.sampleRate * 0.02);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    let audible = 0;
    for (let offset = 0; offset + windowSize <= samples.length; offset += windowSize) {
      let energy = 0;
      for (let i = offset; i < offset + windowSize; i++) energy += samples[i] ** 2;
      if (energy / windowSize > 0.000001 && ++audible >= 4) return audio.duration;
    }
  }
  return 0;
}

export function VoiceRecorder({ onCancel, onSend }: VoiceRecorderProps) {
  const { showToast } = useToast();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [phase, setPhase] = useState<'starting' | 'recording' | 'checking'>('starting');
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const finish = useRef<(() => void) | null>(null);

  useEffect(() => {
    let disposed = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let recorder: MediaRecorder | undefined;
    let timer: number | undefined;
    const chunks: Blob[] = [];

    const release = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (context && context.state !== 'closed') void context.close();
      context = undefined;
    };

    function fail(message: string) {
      if (disposed) return;
      showToast(message, 'error');
      onCancel();
    }

    async function start() {
      setPhase('starting');
      setLevel(0);
      setHeard(false);
      setSeconds(0);
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        fail('Voice recording needs a supported browser and HTTPS or localhost.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            channelCount: 1,
            autoGainControl: true,
            echoCancellation: false,
            noiseSuppression: false,
          },
        });
        if (disposed) return release();
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState !== 'live') throw new Error('No audio track');
        track.onended = () => fail('Microphone disconnected. Reconnect it and record again.');
        void navigator.mediaDevices.enumerateDevices().then(list => {
          if (!disposed) setDevices(list.filter(d => d.kind === 'audioinput' && d.deviceId));
        }).catch(() => { /* Recording still works with the default input. */ });

        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 4096;
        context.createMediaStreamSource(stream).connect(analyser);
        void context.resume().catch(() => {});
        const samples = new Float32Array(analyser.fftSize);
        const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
          .find(type => MediaRecorder.isTypeSupported(type));
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
        const active = recorder;
        active.ondataavailable = event => {
          if (event.data.size) chunks.push(event.data);
        };
        active.onerror = () => fail('Recording failed. Check your microphone and try again.');
        active.onstop = async () => {
          release();
          if (disposed) return;
          const blob = new Blob(chunks, { type: chunks[0]?.type || active.mimeType });
          try {
            const duration = await audibleDuration(blob);
            if (disposed) return;
            if (!duration) {
              fail('No sound recorded. Unmute your mic or choose another input and try again.');
              return;
            }
            onSend(blob, Math.max(1, Math.round(duration)));
          } catch {
            fail('Could not read the recording. Try recording for a little longer.');
          }
        };
        active.start();
        finish.current = () => {
          if (active.state !== 'recording') return;
          setPhase('checking');
          active.stop();
        };
        const started = performance.now();
        setPhase('recording');
        timer = window.setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          let energy = 0;
          for (const sample of samples) energy += sample * sample;
          const rms = Math.sqrt(energy / samples.length);
          setLevel(Math.min(1, Math.sqrt(rms * 5)));
          if (rms > 0.001) setHeard(true);
          const elapsed = Math.floor((performance.now() - started) / 1000);
          setSeconds(elapsed);
          if (elapsed >= 600) fail('Recording limit reached. Please record a shorter message.');
        }, 80);
      } catch (error) {
        release();
        fail(error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Allow microphone access in your browser to record a voice message.'
          : 'Could not start the microphone. Check your audio input and try again.');
      }
    }

    void start();
    return () => {
      disposed = true;
      finish.current = null;
      if (recorder?.state === 'recording') recorder.stop();
      release();
    };
  }, [deviceId]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
      <div className="min-w-0 flex-1 basis-48 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="size-2 rounded-full bg-rose-500" />
          {phase === 'starting' ? 'Starting microphone...' : phase === 'checking' ? 'Checking audio...'
            : !heard && seconds >= 2 ? 'No sound yet. Check your mic.' : 'Recording'}
          <span className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
        </div>
        <meter aria-label="Microphone level" className="block h-3 w-full" value={level} />
        {devices.length > 0 && (
          <label className="block text-xs text-[var(--text-secondary)]">
            {devices.length > 1 ? 'Switching microphones restarts recording' : 'Microphone'}
            <select aria-label="Recording microphone" value={deviceId}
              disabled={phase !== 'recording'} onChange={event => setDeviceId(event.target.value)}
              className="mt-1 block w-full truncate rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
              <option value="">System default</option>
              {devices.map((device, index) => (
                <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone ' + (index + 1)}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          <Trash2 className="size-3.5" /> Cancel
        </Button>
        <Button type="button" size="sm" disabled={phase !== 'recording'} onClick={() => finish.current?.()}>
          <Send className="size-3.5" /> Send Voice
        </Button>
      </div>
    </div>
  );
}
