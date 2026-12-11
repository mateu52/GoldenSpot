namespace GoldenSpot.Api.Validation;

/// <summary>
/// Shared username/password rules and their Polish messages, used by the DataAnnotations on the auth and
/// profile DTOs (attribute arguments must be constants). The mobile app mirrors them in utils/validation.ts.
/// </summary>
public static class AuthRules
{
    public const int UsernameMinLength = 3;
    public const int UsernameMaxLength = 50;
    public const string UsernamePattern = "^[a-zA-Z0-9_.-]+$";
    public const string UsernameRequired = "Podaj nazwę użytkownika.";
    public const string UsernameTooShort = "Nazwa użytkownika musi mieć co najmniej 3 znaki.";
    public const string UsernameTooLong = "Nazwa użytkownika może mieć najwyżej 50 znaków.";
    public const string UsernameInvalid = "Nazwa użytkownika może zawierać tylko litery, cyfry oraz znaki _ . -";
    public const string UsernameTaken = "Ta nazwa użytkownika jest już zajęta.";

    public const int PasswordMinLength = 8;
    public const int PasswordMaxLength = 100;
    public const string PasswordPattern = @"^(?=.*\p{L})(?=.*\d).+$";
    public const string PasswordRequired = "Podaj hasło.";
    public const string PasswordTooShort = "Hasło musi mieć co najmniej 8 znaków.";
    public const string PasswordTooLong = "Hasło może mieć najwyżej 100 znaków.";
    public const string PasswordWeak = "Hasło musi zawierać co najmniej jedną literę i jedną cyfrę.";
}
