import * as ImagePicker from 'expo-image-picker';

import type { LocalImage } from '../api/client';
import { parseExif, type PhotoExif } from './exif';

// Mirrors ImageStorageService on the API (10 MB, JPG/PNG/WEBP).
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const EXTENSION_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.8, // keeps phone photos well under the 10 MB limit
  exif: true, // camera settings and capture time for the add-spot form (utils/exif.ts)
  // iOS: hand HEIC photos over as JPEG, which the API accepts.
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

export type PhotoSource = 'camera' | 'library';

/** A photo picked on the phone, ready for `spotsApi.uploadImage` / `spotsApi.replaceImage`. */
export interface PickedPhoto extends LocalImage {
  width: number;
  height: number;
  /** Usable EXIF metadata, if the photo has any (screenshots and web picks usually don't). */
  exif?: PhotoExif;
}

/** `photo` when one was picked, `error` (Polish) when it can't be used; both empty when cancelled. */
export interface PickResult {
  photo?: PickedPhoto;
  error?: string;
}

/** Validates a picker asset against the API rules and names it with an extension matching its content. */
function toPickedPhoto(asset: ImagePicker.ImagePickerAsset): PickResult {
  const uriExtension = (asset.fileName ?? asset.uri).split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? '';
  const mimeType = asset.mimeType?.toLowerCase() ?? EXTENSION_MIME[uriExtension];
  const extension = mimeType ? IMAGE_EXTENSIONS[mimeType] : undefined;
  if (!mimeType || !extension) return { error: 'Nieobsługiwany format zdjęcia. Wybierz plik JPG, PNG lub WEBP.' };
  if (asset.fileSize && asset.fileSize > MAX_IMAGE_BYTES) {
    return { error: 'Zdjęcie jest za duże (maksymalnie 10 MB).' };
  }
  return {
    photo: {
      uri: asset.uri,
      fileName: `photo.${extension}`,
      mimeType: EXTENSION_MIME[extension],
      width: asset.width,
      height: asset.height,
      exif: parseExif(asset.exif),
    },
  };
}

/** Opens the camera (asking for permission) or the system photo picker. Never throws. */
export async function pickPhoto(source: PhotoSource): Promise<PickResult> {
  try {
    let result: ImagePicker.ImagePickerResult;
    if (source === 'camera') {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) {
        return { error: 'Brak zgody na aparat. Włącz ją w ustawieniach telefonu albo wybierz zdjęcie z galerii.' };
      }
      result = await ImagePicker.launchCameraAsync(PICKER_OPTIONS);
    } else {
      // The system photo picker needs no runtime permission.
      result = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
    }
    if (result.canceled || !result.assets[0]) return {};
    return toPickedPhoto(result.assets[0]);
  } catch {
    return { error: source === 'camera' ? 'Nie udało się uruchomić aparatu.' : 'Nie udało się otworzyć galerii.' };
  }
}
