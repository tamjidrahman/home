// Recording in a browser, and in the desktop app, which shows the same page.
import { useRef } from 'react';
import type { Recorder } from './recorder';

const RATE = 16000;

// A browser hides the microphone from a page that didn't come over https.
export const canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** The server hears only WAV, and browsers record anything but. */
async function toWav(recorded: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const context = new OfflineAudioContext(1, 1, RATE);
  // Decoding also brings it to the context's rate.
  const sound = await context.decodeAudioData(await recorded.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, n) => sound.getChannelData(n));
  const file = new DataView(new ArrayBuffer(44 + sound.length * 2));
  const text = (at: number, value: string) => [...value].forEach((letter, n) => file.setUint8(at + n, letter.charCodeAt(0)));
  text(0, 'RIFF');
  file.setUint32(4, 36 + sound.length * 2, true);
  text(8, 'WAVEfmt ');
  file.setUint32(16, 16, true);
  file.setUint16(20, 1, true);
  file.setUint16(22, 1, true);
  file.setUint32(24, RATE, true);
  file.setUint32(28, RATE * 2, true);
  file.setUint16(32, 2, true);
  file.setUint16(34, 16, true);
  text(36, 'data');
  file.setUint32(40, sound.length * 2, true);
  for (let n = 0; n < sound.length; n++) {
    const level = channels.reduce((sum, channel) => sum + channel[n], 0) / channels.length;
    file.setInt16(44 + n * 2, Math.max(-1, Math.min(1, level)) * 0x7fff, true);
  }
  return new Uint8Array(file.buffer as ArrayBuffer);
}

export function useRecorder(): Recorder {
  const recording = useRef<{ recorder: MediaRecorder; parts: Blob[] } | null>(null);
  const end = async () => {
    const current = recording.current;
    recording.current = null;
    if (!current) return null;
    const { recorder, parts } = current;
    if (recorder.state !== 'inactive') {
      await new Promise((done) => {
        recorder.addEventListener('stop', done, { once: true });
        recorder.stop();
      });
    }
    // Turns off the browser's sign that it is listening.
    recorder.stream.getTracks().forEach((track) => track.stop());
    return new Blob(parts, { type: recorder.mimeType });
  };
  return {
    start: async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        throw new Error((e as Error).name === 'NotAllowedError' ? 'Allow the microphone for this page to ask out loud.' : "Can't find a microphone.");
      }
      const recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      recorder.addEventListener('dataavailable', ({ data }) => parts.push(data));
      recorder.start();
      recording.current = { recorder, parts };
    },
    stop: async () => {
      const recorded = await end();
      try {
        if (recorded?.size) return await toWav(recorded);
      } catch {
        // Too short to hold any sound.
      }
      throw new Error("That didn't record. Try again.");
    },
    cancel: async () => void (await end()),
  };
}
