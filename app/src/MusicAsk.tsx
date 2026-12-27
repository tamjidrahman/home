import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View } from 'react-native';
import { askForMusic, type Answer, type Group } from './api';
import { failureFeedback } from './haptics';
import { font, RADIUS, useTheme } from './theme';
import { IconButton, Txt } from './ui';

/** Asking for music in words, typed or spoken with the keyboard's own microphone. */
export function MusicAsk({ group, onChanged }: { group: Group; onChanged: () => void }) {
  const theme = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [words, setWords] = useState('');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const ready = words.trim() !== '';

  const ask = async () => {
    const said = words.trim();
    if (!said || busy) return;
    // Ends dictation, which would write into the box after it is emptied.
    input.current?.blur();
    setBusy(true);
    setAsked(said);
    setAnswer(null);
    setFailure(null);
    try {
      const next = await askForMusic(said, group.leader);
      setAnswer(next);
      setWords('');
    } catch (e) {
      setFailure((e as Error).message);
      failureFeedback();
    } finally {
      setBusy(false);
      // A failure may come after part of it was done.
      onChanged();
    }
  };

  return (
    <View style={styles.ask}>
      <View style={[styles.box, { backgroundColor: theme.card, borderColor: focused ? theme.text : theme.card }]}>
        <Ionicons name="chatbubble-outline" size={20} color={theme.muted} />
        <TextInput
          ref={input}
          value={words}
          onChangeText={setWords}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={ask}
          editable={!busy}
          placeholder="Ask for music"
          placeholderTextColor={theme.muted}
          accessibilityLabel="Ask for music"
          returnKeyType="send"
          maxLength={500}
          style={[styles.input, { color: theme.text }]}
        />
        {busy ? (
          <ActivityIndicator color={theme.muted} style={styles.busy} />
        ) : (
          ready && <IconButton icon="arrow-up" label="Ask" onPress={ask} />
        )}
      </View>
      {(busy || answer || failure) && (
        <View style={styles.answer} accessibilityLiveRegion="polite">
          <Txt variant="detail">{`“${asked}”`}</Txt>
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
