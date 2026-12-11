// EXIF from expo-image-picker (`asset.exif`) differs per platform: Android gives strings and rationals
// ("35/1", "0.004", "100"), iOS numbers, ISO as an array and the camera model in a nested "{TIFF}"
// dictionary; the web gives nothing. Everything here is defensive: any odd value just becomes undefined.

/** What the add-spot form can use from a photo. Every field is optional. */
export interface PhotoExif {
  /** "26mm (ekw.)" (35 mm equivalent, phones) or "50mm". */
  focalLength?: string;
  /** "f/1.8". */
  aperture?: string;
  /** "1/250s", "2s". */
  exposure?: string;
  /** "ISO 100". */
  iso?: string;
  /** "iPhone 15 Pro", "Canon EOS R6". */
  camera?: string;
  /** When the photo was taken (DateTimeOriginal; the phone's time zone unless the photo stores an offset). */
  takenAt?: Date;
}

type Raw = Record<string, unknown>;

/** A positive finite number from a number, "1.8", "35/1", "1/250" or the first element of an array. */
function toNumber(value: unknown): number | undefined {
  if (Array.isArray(value)) return toNumber(value[0]);
  let n: number | undefined;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string') {
    const text = value.trim();
    const rational = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(text);
    if (rational) n = Number(rational[2]) === 0 ? undefined : Number(rational[1]) / Number(rational[2]);
    else if (/^-?\d+(?:\.\d+)?$/.test(text)) n = Number(text);
  }
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined;
}

function toText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\0/g, '').trim();
  return text ? text : undefined;
}

/** Looks a tag up at the top level and in iOS's nested dictionaries ("{Exif}", "{TIFF}"). */
function pick(raw: Raw, ...keys: string[]): unknown {
  const sources: Raw[] = [raw];
  for (const nested of ['{Exif}', '{TIFF}']) {
    const value = raw[nested];
    if (value && typeof value === 'object' && !Array.isArray(value)) sources.push(value as Raw);
  }
  for (const key of keys) {
    for (const source of sources) {
      const value = source[key];
      if (value !== undefined && value !== null && value !== '') return value;
    }
  }
  return undefined;
}

const trim1 = (n: number) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');

function focalLength(raw: Raw): string | undefined {
  const equivalent = toNumber(pick(raw, 'FocalLengthIn35mmFilm', 'FocalLenIn35mmFilm'));
  if (equivalent && equivalent < 2000) return `${Math.round(equivalent)}mm (ekw.)`;
  const actual = toNumber(pick(raw, 'FocalLength'));
  return actual && actual < 2000 ? `${trim1(actual)}mm` : undefined;
}

function aperture(raw: Raw): string | undefined {
  let f = toNumber(pick(raw, 'FNumber'));
  if (!f) {
    const apex = toNumber(pick(raw, 'ApertureValue'));
    if (apex) f = Math.pow(2, apex / 2); // APEX: Av = 2·log2(N)
  }
  return f && f < 128 ? `f/${trim1(f)}` : undefined;
}

function exposure(raw: Raw): string | undefined {
  const seconds = toNumber(pick(raw, 'ExposureTime'));
  if (!seconds || seconds > 3600) return undefined;
  if (seconds >= 1) return `${trim1(seconds)}s`;
  // 0.004 -> 1/250; 0.0333 -> 1/30
  return `1/${Math.round(1 / seconds)}s`;
}

function iso(raw: Raw): string | undefined {
  const value = toNumber(pick(raw, 'ISOSpeedRatings', 'PhotographicSensitivity', 'ISO', 'ISOSpeed'));
  return value && value < 1_000_000 ? `ISO ${Math.round(value)}` : undefined;
}

function camera(raw: Raw): string | undefined {
  const model = toText(pick(raw, 'Model'));
  const make = toText(pick(raw, 'Make'));
  if (!model) return make;
  return make && !model.toLowerCase().includes(make.toLowerCase().split(' ')[0]) ? `${make} ${model}` : model;
}

/** "2026:06:01 19:45:12" (+ OffsetTimeOriginal "+02:00") -> Date; null for missing or impossible dates. */
function takenAt(raw: Raw): Date | undefined {
  const text = toText(pick(raw, 'DateTimeOriginal', 'DateTimeDigitized', 'DateTime'));
  const match = text && /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(text);
  if (!match) return undefined;
  const [, y, mo, d, h, mi, s] = match.map(Number);
  if (y < 1990 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return undefined;

  const offset = toText(pick(raw, 'OffsetTimeOriginal', 'OffsetTimeDigitized', 'OffsetTime'));
  const offsetMatch = offset && /^([+-])(\d{2}):?(\d{2})$/.exec(offset);
  let date: Date;
  if (offsetMatch) {
    const sign = offsetMatch[1] === '-' ? -1 : 1;
    const offsetMinutes = sign * (Number(offsetMatch[2]) * 60 + Number(offsetMatch[3]));
    date = new Date(Date.UTC(y, mo - 1, d, h, mi, s || 0) - offsetMinutes * 60_000);
  } else {
    date = new Date(y, mo - 1, d, h, mi, s || 0); // the phone's time zone
  }
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 86_400_000) return undefined;
  return date;
}

/** Reads what the form can use; undefined when the photo has no usable EXIF. Never throws. */
export function parseExif(raw: unknown): PhotoExif | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Raw;
  const result: PhotoExif = {};
  const readers: [keyof PhotoExif, (r: Raw) => PhotoExif[keyof PhotoExif]][] = [
    ['focalLength', focalLength],
    ['aperture', aperture],
    ['exposure', exposure],
    ['iso', iso],
    ['camera', camera],
    ['takenAt', takenAt],
  ];
  for (const [key, read] of readers) {
    try {
      const value = read(source);
      if (value !== undefined) (result as Record<string, unknown>)[key] = value;
    } catch {
      // One odd tag doesn't spoil the others.
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * "26mm (ekw.), f/1.8, 1/120s, ISO 100 · iPhone 15 Pro" for the camera settings field; empty when the
 * photo has none of the four exposure values (the model alone says nothing about the shot).
 */
export function formatCameraSettings(exif: PhotoExif | undefined): string {
  if (!exif) return '';
  const settings = [exif.focalLength, exif.aperture, exif.exposure, exif.iso].filter(Boolean);
  if (settings.length === 0) return '';
  return exif.camera ? `${settings.join(', ')} · ${exif.camera}` : settings.join(', ');
}
