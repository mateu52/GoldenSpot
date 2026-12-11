import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';

import { getErrorMessage, getFieldErrors, spotsApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SpotFormFields, spotToForm, useSpotForm, type SpotFieldErrors, type SpotFormState } from '../components/SpotForm';
import { Button, ErrorBox } from '../components/ui';
import { refreshSpotsList } from '../navigation/refreshSpotsList';
import type { EditSpotScreenProps } from '../navigation/types';
import { colors, spacing } from '../theme';

const FORM_FIELDS: (keyof SpotFormState)[] = ['title', 'description', 'cameraSettings', 'bestTimeOfDay', 'tags', 'latitude', 'longitude'];

/**
 * Edits a spot's fields (author or admin). The photo is not changed here: SpotDetails has its own
 * buttons for that, so the current `imageUrl` is sent back unchanged.
 */
export default function EditSpotScreen({ route, navigation }: EditSpotScreenProps) {
  const { spot } = route.params;
  const { session } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const spotForm = useSpotForm({ initial: spotToForm(spot), onError: setError });

  const editingAsAdmin = !!session && session.userId !== spot.authorId;

  const submit = async () => {
    if (submitting) return;
    setError(null);
    const request = spotForm.validateForm();
    if (!request) {
      setError('Popraw zaznaczone pola.');
      return;
    }
    request.imageUrl = spot.imageUrl;

    setSubmitting(true);
    try {
      const updated = await spotsApi.update(spot.id, request);
      refreshSpotsList(navigation);
      // Back to the details screen, which shows the saved spot from the params at once.
      navigation.popTo('SpotDetails', { spotId: spot.id, spot: updated }, { merge: true });
    } catch (e) {
      // Field errors from the server (ValidationProblemDetails) go under their fields.
      const server = getFieldErrors(e);
      const known: SpotFieldErrors = {};
      for (const key of FORM_FIELDS) if (server[key]) known[key] = server[key];
      if (Object.keys(known).length > 0) {
        spotForm.setFieldErrors(known);
        setError('Popraw zaznaczone pola.');
      } else {
        setError(getErrorMessage(e)); // e.g. 403 "Nie masz uprawnień…", 404 when the spot was deleted
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={spotForm.scrollEnabled}
      >
        {editingAsAdmin && (
          <Text style={styles.adminNote}>
            Edytujesz spot użytkownika @{spot.authorUsername} jako administrator.
          </Text>
        )}

        <SpotFormFields controller={spotForm} disabled={submitting} />

        <Text style={styles.hint}>Zdjęcie zmienisz przyciskami na ekranie spotu.</Text>

        {error && <ErrorBox message={error} />}

        <Button
          title={submitting ? 'Zapisywanie…' : 'Zapisz zmiany'}
          icon="checkmark-circle-outline"
          onPress={submit}
          loading={submitting}
          disabled={spotForm.locating}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  adminNote: { color: colors.gold, fontSize: 13 },
  hint: { color: colors.textFaint, fontSize: 12 },
});
