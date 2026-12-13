import { Linking, Pressable, StyleSheet, Text } from 'react-native';

import { colors, spacing } from '../theme';
import { notify } from '../utils/confirm';

/** The hosted privacy policy (GET /privacy on the production API), also given in Google Play Console. */
export const PRIVACY_POLICY_URL = 'https://goldenspot-api.onrender.com/privacy';

/** A small, unobtrusive "Polityka prywatności" link that opens the policy in the browser. */
export default function PrivacyPolicyLink() {
  const open = async () => {
    try {
      await Linking.openURL(PRIVACY_POLICY_URL);
    } catch {
      notify('Nie udało się otworzyć przeglądarki', PRIVACY_POLICY_URL);
    }
  };

  return (
    <Pressable
      accessibilityRole="link"
      onPress={open}
      hitSlop={8}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.text}>Polityka prywatności</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: 'center', paddingVertical: spacing.xs },
  text: { color: colors.textMuted, fontSize: 12, textDecorationLine: 'underline' },
});
