import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const { Light, Medium, Rigid } = Haptics.ImpactFeedbackStyle;

// Only a phone can do any of this. One that can't, or has it switched off, is no reason to fail.
const phone = Platform.OS !== 'web';
const quietly = (feel: Promise<void>) => void feel.catch(() => {});
const impact = (style: Haptics.ImpactFeedbackStyle) => {
  if (phone) quietly(Haptics.impactAsync(style));
};

/** The faint tick for choosing, opening and most buttons. */
export function tapFeedback() {
  if (phone) quietly(Haptics.selectionAsync());
}

/** Switching on is felt more than switching off. */
export const switchFeedback = (on: boolean) => impact(on ? Medium : Light);

/** For the one button on a screen that matters most. */
export const pressFeedback = () => impact(Medium);

/** When a slider is let go and its value is sent. */
export const dropFeedback = () => impact(Light);

/** While a slider moves: a tick at each notch passed, and a stop at either end. */
export function slideFeedback(from: number, to: number, { min, max, notch }: { min: number; max: number; notch: number }) {
  if (from === to) return;
  if (to === min || to === max) impact(Rigid);
  else if (Math.floor(from / notch) !== Math.floor(to / notch)) tapFeedback();
}

export function failureFeedback() {
  if (phone) quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}
