import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { lightAccent, lightInk, lightPaper, useTheme } from './theme';

/**
 * The Bangla letter bo, which begins "basha" (home), with its top bar bent into a
 * roof and light in its bowl. assets/logo.svg is the same drawing, for the icons,
 * whose colours are stronger because they stand among other apps' icons.
 * White never touches the yellow, so on a dark screen it keeps its white tile.
 */
export function Logo({ size }: { size: number }) {
  const dark = lightInk !== useTheme().text;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="basha"
      style={dark && { width: size, height: size, borderRadius: size * 0.225, backgroundColor: lightPaper, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={dark ? size * 0.76 : size} height={dark ? size * 0.76 : size} viewBox="7 7 86 86">
        <Path d="M13 43L50 17L87 43" fill="none" stroke={lightInk} strokeWidth={10.5} strokeLinejoin="round" />
        <Path d={BOWL} fill={lightAccent} transform={PLACE} />
        <Path d={LETTER + BOWL} fill={lightInk} fillRule="evenodd" transform={PLACE} />
      </Svg>
    </View>
  );
}

const PLACE = 'translate(74 34.5) scale(1.02 1.04)';
const LETTER = 'M0 -3V52H-8.5C-14 43 -24 36.5 -37.5 33.5Q-39.5 33 -40.3 31L-42.2 26.5Q-43 24.5 -41.3 23C-32 15 -21 9 -11 6V-3Z';
const BOWL = 'M-11 15.5C-19 17.5 -26 21 -31.5 25.5C-23 28.5 -16 33.5 -11 40.5Z';
