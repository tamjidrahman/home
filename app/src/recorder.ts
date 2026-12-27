// Recording on a phone. The web build uses recorder.web.ts in place of this file.
import { AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export type Recorder = {
  start: () => Promise<void>;
  /** Ends it, and gives the recording as a WAV file. */
  stop: () => Promise<Uint8Array<ArrayBuffer>>;
  /** Ends it and keeps nothing. */
  cancel: () => Promise<void>;
};

// Android can't record a WAV file, the only kind the server hears.
export const canRecord = Platform.OS === 'ios';

const WAV: RecordingOptions = {
  // One name, so that a recording left behind by a crash is written over by the next.
  fileName: 'asked',
  extension: '.wav',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 256000,
  ios: { outputFormat: IOSOutputFormat.LINEARPCM, audioQuality: AudioQuality.HIGH, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  android: { outputFormat: 'default', audioEncoder: 'default' },
  web: {},
};

export function useRecorder(): Recorder {
  const recorder = useAudioRecorder(WAV);
  const end = async () => {
    try {
      await recorder.stop();
    } finally {
      // Left on, it sends the phone's other sounds to the earpiece.
      await setAudioModeAsync({ allowsRecording: false });
    }
    return recorder.uri ? new File(recorder.uri) : null;
  };
  return {
    start: async () => {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) throw new Error('Allow the microphone in Settings to ask out loud.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    },
    stop: async () => {
      const file = await end();
      if (!file) throw new Error("That didn't record. Try again.");
      try {
        return await file.bytes();
      } finally {
        file.delete();
      }
    },
    cancel: async () => {
      const file = await end();
      if (file?.exists) file.delete();
    },
  };
}
