import { Alert, Platform } from 'react-native';

/**
 * Asks "are you sure?" before a destructive action. Native: an Alert with Cancel and a red confirm button.
 * Web: `window.confirm`, because react-native-web's Alert.alert does nothing (the action would never run).
 */
export function confirmDestructive(title: string, message: string, confirmText: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Anuluj', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
}
