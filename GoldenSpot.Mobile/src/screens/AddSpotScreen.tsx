import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, spotsApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SpotFormFields, useSpotForm } from '../components/SpotForm';
import { Button, CenteredMessage, ErrorBox, Section } from '../components/ui';
import type { RootTabScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { pickPhoto, type PhotoSource, type PickedPhoto } from '../utils/photoPicker';

/** The picked photo; `uploadedUrl` is set once the API has it, so a retry doesn't re-upload. */
interface UploadablePhoto extends PickedPhoto {
  uploadedUrl?: string;
}

export default function AddSpotScreen({ navigation }: RootTabScreenProps<'AddSpotTab'>) {
  const { session, restoring, sessionExpired } = useAuth();

  if (restoring) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (!session) {
    return (
      <CenteredMessage
        icon="lock-closed-outline"
        title={sessionExpired ? 'Sesja wygasła' : 'Zaloguj się, aby dodać spot'}
        message={
          sessionExpired
            ? 'Zaloguj się ponownie w zakładce Profil, aby dodać spot.'
            : 'Dodawanie miejsc jest dostępne tylko dla zalogowanych użytkowników. Zaloguj się lub załóż konto w zakładce Profil.'
        }
        action={
          <Button
            title="Przejdź do profilu"
            icon="person-circle-outline"
            onPress={() => navigation.navigate('ProfileTab')}
          />
        }
      />
    );
  }

  return <AddSpotForm navigation={navigation} />;
}

function AddSpotForm({ navigation }: Pick<RootTabScreenProps<'AddSpotTab'>, 'navigation'>) {
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [photo, setPhoto] = useState<UploadablePhoto | null>(null);
  const [submitStage, setSubmitStage] = useState<'upload' | 'save' | null>(null);
  // The spot's fields (shared with EditSpotScreen); the photo is handled here.
  const spotForm = useSpotForm({ onError: setError });

  const choosePhoto = async (source: PhotoSource) => {
    setError(null);
    const picked = await pickPhoto(source);
    if (picked.error) setError(picked.error);
    else if (picked.photo) {
      setPhoto(picked.photo);
      // Camera settings (and a time-of-day hint) from the photo's EXIF; nothing happens without EXIF.
      spotForm.applyPhotoExif(picked.photo.exif);
    }
  };

  const submit = async () => {
    setError(null);
    const request = spotForm.validateForm();
    if (!request) {
      setError('Popraw zaznaczone pola.');
      return;
    }

    setSubmitting(true);
    let uploading = false;
    try {
      if (photo) {
        let imageUrl = photo.uploadedUrl;
        if (!imageUrl) {
          setSubmitStage('upload');
          uploading = true;
          imageUrl = (await spotsApi.uploadImage(photo)).imageUrl;
          uploading = false;
          // Remember it, so if creating the spot fails the retry doesn't upload the photo again.
          const uploadedUrl = imageUrl;
          setPhoto((prev) => (prev && prev.uri === photo.uri ? { ...prev, uploadedUrl } : prev));
        }
        request.imageUrl = imageUrl;
      }
      setSubmitStage('save');
      await spotsApi.create(request);
      spotForm.reset();
      setPhoto(null);
      // Back to the root of the Spots stack and force a reload so the new spot shows up at once.
      navigation.navigate('SpotsTab', { screen: 'SpotsList', params: { refreshAt: Date.now() }, pop: true });
    } catch (e) {
      // A 401 logs out globally (AuthContext), which swaps this form for the "log in" message.
      const message = getErrorMessage(e);
      setError(uploading ? `Nie udało się wysłać zdjęcia: ${message}` : message);
    } finally {
      setSubmitting(false);
      setSubmitStage(null);
    }
  };

  const photoSection = (
    <Section title="Zdjęcie" icon="image-outline">
      {photo ? (
        <View style={styles.photoWrap}>
          <Image
            source={{ uri: photo.uri }}
            style={[styles.photo, { aspectRatio: photo.width && photo.height ? photo.width / photo.height : 4 / 3 }]}
            resizeMode="cover"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Usuń zdjęcie"
            onPress={() => {
              setPhoto(null);
              spotForm.applyPhotoExif(undefined);
            }}
            disabled={submitting}
            hitSlop={8}
            style={({ pressed }) => [styles.photoRemove, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="close" size={20} color={colors.text} />
          </Pressable>
        </View>
      ) : (
        <Text style={styles.hint}>Opcjonalnie. JPG, PNG lub WEBP, maksymalnie 10 MB.</Text>
      )}
      <View style={styles.photoButtons}>
        <View style={styles.photoButton}>
          <Button
            title={photo ? 'Nowe zdjęcie' : 'Zrób zdjęcie'}
            icon="camera"
            variant="outline"
            onPress={() => choosePhoto('camera')}
            disabled={submitting}
          />
        </View>
        <View style={styles.photoButton}>
          <Button
            title={photo ? 'Zmień z galerii' : 'Wybierz z galerii'}
            icon="images-outline"
            variant="outline"
            onPress={() => choosePhoto('library')}
            disabled={submitting}
          />
        </View>
      </View>
    </Section>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={spotForm.scrollEnabled}
      >
        <Text style={styles.intro}>Podziel się miejscem, w którym światło robi robotę.</Text>

        <SpotFormFields controller={spotForm} disabled={submitting} photoSection={photoSection} />

        {error && <ErrorBox message={error} />}

        <Button
          title={submitStage === 'upload' ? 'Wysyłanie zdjęcia…' : submitStage === 'save' ? 'Zapisywanie…' : 'Dodaj spot'}
          icon="add-circle-outline"
          onPress={submit}
          loading={submitting}
          disabled={spotForm.locating}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  intro: { color: colors.textMuted, fontSize: 14 },
  hint: { color: colors.textFaint, fontSize: 12, marginTop: -spacing.xs },
  photoWrap: { position: 'relative', borderRadius: radius.md, overflow: 'hidden' },
  photo: { width: '100%', maxHeight: 360, backgroundColor: colors.surfaceRaised },
  photoRemove: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  photoButtons: { flexDirection: 'row', gap: spacing.md },
  photoButton: { flex: 1 },
});
