import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";

/** Has VoiceOver say what appeared away from its cursor. React Native's live regions do nothing on iOS. */
export function useAnnounce(text: string) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
}
