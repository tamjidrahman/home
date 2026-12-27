import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { fetchQueue, type Group, type Queue, type QueuedSong, type Speaker } from './api';
import { tapFeedback } from './haptics';
import { useHome } from './home';
import { useTheme } from './theme';
import { Button, IconButton, SectionHeading, Txt } from './ui';

// Enough to see what is coming without pushing the page down.
const FEW = 8;

/** What the group plays after this song: tap one to jump to it. */
export function UpNext({ group, speaker }: { group: Group; speaker: Speaker }) {
  const theme = useTheme();
  const { run } = useHome();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [changes, setChanges] = useState(0);
  const { queue_position: position, queue_size: size, shuffle } = speaker;
  const queueing = position != null;

  // Read again when the reading of the house says it moved, whoever moved it.
  useEffect(() => {
    if (!queueing) return setQueue(null);
    let stale = false;
    fetchQueue(group.leader).then(
      (next) => {
        if (stale) return;
        setQueue(next);
        setFailure(null);
      },
      (e: Error) => {
        if (!stale) setFailure(e.message);
      },
    );
    return () => {
      stale = true;
    };
  }, [group.leader, queueing, position, size, shuffle, changes]);

  const send = async (command: string, { index, uri }: QueuedSong, set?: Record<string, string>) => {
    await run(
      'the queue',
      [{ kind: 'speaker', command, names: [group.leader], params: { index, uri } }],
      set && { kind: 'speaker', names: group.names, set },
    );
    // Worked or not: a refusal means it had changed.
    setChanges((n) => n + 1);
  };

  const remove = (song: QueuedSong) => {
    setQueue(
      (old) =>
        old && {
          total: old.total - 1,
          songs: old.songs.filter((s) => s !== song).map((s) => (s.index > song.index ? { ...s, index: s.index - 1 } : s)),
        },
    );
    send('queue_remove', song);
  };

  const songs = queue?.songs ?? [];
  const shown = all ? songs : songs.slice(0, FEW);
  const beyond = queue ? queue.total - songs.length : 0;
  return (
    <View>
      <SectionHeading title="Up next" />
      {!queueing ? (
        <Txt variant="detail">
          {speaker.status === 'playing' ? "This wasn't started from a queue. Search for something to start one." : 'Search for something to play.'}
        </Txt>
      ) : failure ? (
        <Txt variant="detail" color={theme.destructive} accessibilityRole="alert">{failure}</Txt>
      ) : !queue ? (
        <ActivityIndicator color={theme.muted} style={{ alignSelf: 'flex-start' }} />
      ) : !songs.length ? (
        <Txt variant="detail">Nothing after this song.</Txt>
      ) : (
        <>
          {shuffle && <Txt variant="detail" style={{ marginBottom: 4 }}>Shuffle is on, so the order may differ.</Txt>}
          {shown.map((song) => (
            <View key={`${song.index} ${song.uri}`} style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Skip to ${song.title}${song.by && ` by ${song.by}`}`}
                onPress={() => {
                  tapFeedback();
                  send('queue_play', song, { status: 'playing', media_title: song.title, media_artist: song.by });
                }}
                style={({ pressed }) => [styles.song, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Txt numberOfLines={1}>{song.title}</Txt>
                {song.by !== '' && <Txt variant="detail" numberOfLines={1}>{song.by}</Txt>}
              </Pressable>
              <IconButton icon="close" label={`Remove ${song.title}`} size={20} onPress={() => remove(song)} />
            </View>
          ))}
          {songs.length > FEW && (
            <View style={{ marginTop: 8 }}>
              <Button label={all ? 'Show fewer' : `Show ${songs.length - FEW} more`} onPress={() => setAll(!all)} />
            </View>
          )}
          {all && beyond > 0 && <Txt variant="detail" style={{ marginTop: 8 }}>{`And ${beyond} more after these.`}</Txt>}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginRight: -10 },
  song: { flex: 1, minHeight: 56, justifyContent: 'center' },
});
