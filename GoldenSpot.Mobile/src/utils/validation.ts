// Client-side checks with the same rules and Polish messages as the API (Validation/AuthRules.cs),
// so most mistakes are shown at the field before any request. Each returns an error message or undefined.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_.-]+$/;

/** A character with upper/lower case forms, i.e. a letter in any alphabet (the API checks \p{L}). */
const hasLetter = (s: string) => [...s].some((c) => c.toLowerCase() !== c.toUpperCase());
const hasDigit = (s: string) => /\d/.test(s);

export function validateEmail(value: string): string | undefined {
  const email = value.trim();
  if (!email) return 'Podaj adres e-mail.';
  if (!EMAIL_RE.test(email)) return 'Podaj poprawny adres e-mail.';
  return undefined;
}

export function validateUsername(value: string): string | undefined {
  const username = value.trim();
  if (!username) return 'Podaj nazwę użytkownika.';
  if (username.length < 3) return 'Nazwa użytkownika musi mieć co najmniej 3 znaki.';
  if (username.length > 50) return 'Nazwa użytkownika może mieć najwyżej 50 znaków.';
  if (!USERNAME_RE.test(username)) return 'Dozwolone są tylko litery, cyfry oraz znaki _ . -';
  return undefined;
}

/** Rules for a new password (registration, password change); logging in only needs a non-empty one. */
export function validateNewPassword(value: string): string | undefined {
  if (value.length < 8) return 'Hasło musi mieć co najmniej 8 znaków.';
  if (value.length > 100) return 'Hasło może mieć najwyżej 100 znaków.';
  if (!hasLetter(value) || !hasDigit(value)) return 'Hasło musi zawierać co najmniej jedną literę i jedną cyfrę.';
  return undefined;
}

export function validateConfirmation(password: string, confirmation: string): string | undefined {
  return confirmation === password ? undefined : 'Hasła nie są takie same.';
}

/** Drops undefined entries, so `Object.keys(errors).length` tells whether the form has errors. */
export function compactErrors<T extends Record<string, string | undefined>>(errors: T): Partial<T> {
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v !== undefined)) as Partial<T>;
}
