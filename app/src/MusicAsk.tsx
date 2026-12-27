import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View } from 'react-native';
import { askForMusic, type Answer, type Asking, type Group } from './api';
import { failureFeedback } from './haptics';
import { canRecord, useRecorder } from './recorder';
import { font, RADIUS, useTheme } from './theme';
import { IconButton, Txt } from './ui';

// Long enough for any request, and the server takes no more than 20.
const LONGEST_MS = 15_000;

/** Asking for music in words, typed or spoken. */
export function MusicAsk({ group, onChanged }: { group: Group; onChanged: () => void }) {
  const theme = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const recorder = useRecorder();
  const [words, setWords] = useState('');
  const [focused, setFocused] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'listening' | 'busy'>('idle');
  const [asked, setAsked] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const idle = phase === 'idle';
  const listening = phase === 'listening';

  const fail = (e: unknown) => {
    setFailure((e as Error).message);
    failureFeedback();
  };

  const ask = async (asking: () => Promise<Asking>) => {
    setPhase('busy');
    setAnswer(null);
    setFailure(null);
    try {
      const next = await askForMusic(await asking(), group.leader);
      if (next.heard !== undefined) setAsked(next.heard);
      setAnswer(next);
      setWords('');
    } catch (e) {
      fail(e);
    } finally {
      setPhase('idle');
      // A failure may come after part of it was done.
      onChanged();
    }
  };

  const send = () => {
    const said = words.trim();
    if (!said || !idle) return;
    // Ends dictation, which would write into the box after it is emptied.
    input.current?.blur();
    setAsked(said);
    void ask(async () => ({ words: said }));
  };

  const listen = async () => {
    setPhase('starting');
    setAsked('');
    setAnswer(null);
    setFailure(null);
    try {
      await recorder.start();
      if (gone.current) return void recorder.cancel().catch(() => {});
      setPhase('listening');
    } catch (e) {
      fail(e);
      setPhase('idle');
    }
  };

  const finish = () => void ask(async () => ({ recording: await recorder.stop() }));

  const cancel = () => {
    setPhase('idle');
    recorder.cancel().catch(() => {});
  };

  const gone = useRef(false);
  const latest = useRef({ finish, cancel });
  latest.current = { finish, cancel };
  useEffect(() => {
    if (!listening) return;
    const timer = setTimeout(() => latest.current.finish(), LONGEST_MS);
    return () => clearTimeout(timer);
  }, [listening]);
  // Leaving the screen, or turning to other speakers, must not leave the microphone on.
  const open = useRef(false);
  open.current = listening;
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (open.current) latest.current.cancel();
    };
  }, []);

  return (
    <View style={styles.ask}>
      <View style={[styles.box, { backgroundColor: theme.card, borderColor: focused || listening ? theme.text : theme.card }]}>
        <Ionicons name={listening ? 'mic' : 'chatbubble-outline'} size={20} color={listening ? theme.text : theme.muted} />
        <TextInput
          ref={input}
          value={words}
          onChangeText={setWords}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={send}
          editable={idle}
          placeholder={listening ? 'Listening' : 'Ask for music'}
          placeholderTextColor={listening ? theme.text : theme.muted}
          accessibilityLabel="Ask for music"
          returnKeyType="send"
          maxLength={500}
          style={[styles.input, { color: theme.text }]}
        />
        {listening ? (
          <>
            <IconButton icon="close" label="Cancel" onPress={cancel} />
            <IconButton icon="arrow-up" label="Ask" onPress={finish} />
          </>
        ) : !idle ? (
          <ActivityIndicator color={theme.muted} style={styles.busy} />
        ) : words.trim() !== '' ? (
          <IconButton icon="arrow-up" label="Ask" onPress={send} />
        ) : (
          canRecord && <IconButton icon="mic-outline" label="Ask out loud" onPress={listen} />
        )}
      </View>
      {((phase === 'busy' && asked) || answer || failure) && (
        <View style={styles.answer} accessibilityLiveRegion="polite">
          {asked !== '' && <Txt variant="detail">{`“${asked}”`}</Txt>}
          {failure ? (
            <Txt color={theme.destructive} accessibilityRole="alert">{failure}</Txt>
          ) : (
            answer && <Txt>{answer.said}</Txt>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { marginBottom: 20, gap: 10 },
  // The box shows the focus, so the field in it draws no ring of its own.
  box: { minHeight: 52, borderRadius: RADIUS, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 4 },
  input: { flex: 1, minHeight: 52, fontFamily: font.medium, fontSize: 18, ...(Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 0, minWidth: 0 }) },
  busy: { width: 44 },
  answer: { paddingHorizontal: 16, gap: 2 },
});
