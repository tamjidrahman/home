import { View } from 'react-native';
import { isPage } from './page';
import { useTheme } from './theme';
import { Button, Txt } from './ui';
import { install, useUpdate } from './update';

/** The version, and a button once there is a newer one. Nothing where neither is known. */
export function Updates({ quiet }: { quiet?: boolean }) {
  const theme = useTheme();
  const { version, ready, next, busy, failure } = useUpdate();
  if (!ready && (quiet || !version)) return null;
  return (
    <View style={{ marginTop: 16, gap: 8 }}>
      <View>
        <Txt>{ready ? 'Update available' : 'Version'}</Txt>
        <Txt variant="detail">
          {isPage ? 'This page has changed since you opened it.' : ready ? `You have ${version}. The newest is ${next}.` : version}
        </Txt>
      </View>
      {ready && <Button primary label={isPage ? 'Reload' : 'Update and restart'} busy={busy} onPress={install} />}
      {failure && <Txt variant="detail" color={theme.destructive} accessibilityRole="alert">{failure}</Txt>}
    </View>
  );
}
