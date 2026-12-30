import {
  impactAsync,
  ImpactFeedbackStyle,
  notificationAsync,
  NotificationFeedbackType,
  selectionAsync,
} from "expo-haptics";

/** A choice moved: a segment, a key, a day under the finger. */
export const tick = () => void selectionAsync();
/** Something was picked up or opened. */
export const tap = () => void impactAsync(ImpactFeedbackStyle.Light);
export const succeeded = () => void notificationAsync(NotificationFeedbackType.Success);
export const refused = () => void notificationAsync(NotificationFeedbackType.Error);
