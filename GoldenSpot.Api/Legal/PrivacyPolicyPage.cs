using System.Net;

namespace GoldenSpot.Api.Legal;

/// <summary>
/// The public privacy policy page (GET /privacy), linked from the Google Play listing and the app.
/// Static Polish HTML; the contact e-mail comes from the <c>Privacy:ContactEmail</c> setting
/// (e.g. <c>Privacy__ContactEmail</c>). Without it the page points to the e-mail on the store listing.
/// </summary>
public static class PrivacyPolicyPage
{
    public const string ContactEmailSetting = "Privacy:ContactEmail";
    public const string LastUpdated = "13 grudnia 2026";

    public static string Render(string? contactEmail)
    {
        var contact = string.IsNullOrWhiteSpace(contactEmail)
            ? "na adres e-mail dewelopera podany na karcie aplikacji GoldenSpot w Google Play"
            : $"""na adres <a href="mailto:{WebUtility.HtmlEncode(contactEmail.Trim())}">{WebUtility.HtmlEncode(contactEmail.Trim())}</a>""";

        return Template
            .Replace("{{CONTACT}}", contact)
            .Replace("{{UPDATED}}", LastUpdated);
    }

    private const string Template = """
<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="index, follow">
<title>Polityka prywatności – GoldenSpot</title>
<style>
  :root {
    --bg: #0B0B0D; --surface: #16161A; --border: #2A2A31;
    --text: #F2EFE9; --muted: #9A968F; --gold: #F2B544; --gold-deep: #D9822B;
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0; background: var(--bg); color: var(--text);
    font: 16px/1.65 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }
  main { max-width: 760px; margin: 0 auto; padding: 40px 20px 64px; }
  header { border-bottom: 1px solid var(--border); padding-bottom: 24px; margin-bottom: 8px; }
  .brand { display: flex; align-items: center; gap: 12px; color: var(--gold); font-weight: 800; font-size: 20px; letter-spacing: -0.3px; }
  .sun { width: 28px; height: 28px; border-radius: 50%; background: radial-gradient(circle at 50% 60%, var(--gold), var(--gold-deep)); box-shadow: 0 0 18px rgba(242,181,68,.45); }
  h1 { font-size: clamp(26px, 5vw, 34px); line-height: 1.2; margin: 18px 0 6px; letter-spacing: -0.5px; }
  .meta { color: var(--muted); font-size: 14px; margin: 0; }
  h2 { font-size: 19px; color: var(--gold); margin: 36px 0 10px; }
  p, li { color: var(--text); }
  ul { padding-left: 22px; margin: 8px 0; }
  li { margin: 6px 0; }
  li::marker { color: var(--gold); }
  strong { color: #fff; }
  a { color: var(--gold); text-underline-offset: 3px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px 18px; margin: 14px 0; }
  .card p { margin: 0; }
  footer { margin-top: 48px; padding-top: 20px; border-top: 1px solid var(--border); color: var(--muted); font-size: 14px; }
  @media (max-width: 480px) { main { padding: 28px 16px 48px; } body { font-size: 15px; } }
</style>
</head>
<body>
<main>
<header>
  <div class="brand"><span class="sun" aria-hidden="true"></span>GoldenSpot</div>
  <h1>Polityka prywatności</h1>
  <p class="meta">Ostatnia aktualizacja: {{UPDATED}}</p>
</header>

<p>GoldenSpot to aplikacja do dzielenia się miejscami do fotografowania („spotami”) i planowania zdjęć w złotej godzinie. Ta polityka opisuje, jakie dane przetwarzamy, w jakim celu i jak możesz je usunąć. Nie wyświetlamy reklam, nie używamy narzędzi analitycznych ani śledzących i nie sprzedajemy danych.</p>

<h2>1. Administrator danych i kontakt</h2>
<p>Administratorem danych jest twórca aplikacji GoldenSpot. W sprawach dotyczących prywatności i danych osobowych napisz {{CONTACT}}.</p>

<h2>2. Konto użytkownika</h2>
<ul>
  <li><strong>Adres e-mail</strong> – służy do logowania i identyfikacji konta. Nie jest nigdzie publicznie wyświetlany.</li>
  <li><strong>Nazwa użytkownika</strong> – jest publiczna: widać ją przy Twoich spotach, komentarzach i na Twoim profilu.</li>
  <li><strong>Hasło</strong> – przechowujemy wyłącznie jego skrót (BCrypt), nigdy samo hasło.</li>
  <li>Datę założenia konta oraz statystyki profilu (np. liczbę dodanych spotów).</li>
</ul>
<p>Token sesji jest przechowywany na Twoim urządzeniu w bezpiecznym magazynie systemu. Podstawą przetwarzania jest wykonanie usługi, z której korzystasz (art. 6 ust. 1 lit. b RODO).</p>

<h2>3. Lokalizacja GPS</h2>
<p>Aplikacja prosi o dostęp do lokalizacji tylko podczas jej używania (nigdy w tle) i tylko po Twojej zgodzie. Lokalizacja służy do:</p>
<ul>
  <li><strong>wyszukiwania spotów</strong> – pokazania odległości, sortowania „Najbliższe” i filtra promienia; w tym celu przybliżona pozycja (zaokrąglona do ok. 100 m) jest wysyłana do naszego serwera z zapytaniem i <strong>nie jest zapisywana</strong>;</li>
  <li><strong>dodawania spotu</strong> – uzupełnienia współrzędnych nowego miejsca. Współrzędne zapisanego spotu są publiczne, tak jak cały spot;</li>
  <li>wyśrodkowania mapy i planera światła na Twojej pozycji.</li>
</ul>
<p>Możesz w każdej chwili cofnąć zgodę w ustawieniach telefonu – aplikacja działa dalej, a współrzędne spotu można wskazać ręcznie na mapie.</p>

<h2>4. Zdjęcia i metadane EXIF</h2>
<ul>
  <li>Zdjęcie wybrane z galerii lub zrobione aparatem jest przesyłane na nasz serwer i <strong>przechowywane w usłudze Cloudinary</strong> (Cloudinary Ltd.), skąd jest wyświetlane innym użytkownikom razem ze spotem. Dostęp do aparatu i galerii następuje tylko wtedy, gdy sam dodajesz lub zmieniasz zdjęcie.</li>
  <li>Aplikacja odczytuje na urządzeniu <strong>metadane EXIF</strong> zdjęcia (model aparatu, obiektyw, ogniskową, przysłonę, czas naświetlania, ISO i czas wykonania), aby zaproponować uzupełnienie pola „Ustawienia aparatu” i pory dnia. Trafiają one na serwer tylko wtedy, gdy zapiszesz je w spocie. <strong>Aplikacja nie odczytuje współrzędnych GPS z EXIF.</strong></li>
  <li>Przesłany plik może zawierać metadane zapisane przez aparat. Jeśli nie chcesz ich udostępniać, usuń je przed dodaniem zdjęcia.</li>
</ul>

<h2>5. Treści, które publikujesz</h2>
<p>Spoty (tytuł, opis, tagi, współrzędne, zdjęcie, ustawienia aparatu), komentarze i polubienia są widoczne dla innych użytkowników razem z Twoją nazwą użytkownika.</p>

<h2>6. Usługi zewnętrzne</h2>
<ul>
  <li><strong>Render</strong> (hosting serwera) i <strong>Neon</strong> (baza danych PostgreSQL) – przechowywanie danych konta i spotów.</li>
  <li><strong>Cloudinary</strong> – przechowywanie i wyświetlanie zdjęć.</li>
  <li><strong>Open-Meteo</strong> – prognoza pogody; serwer wysyła tylko współrzędne spotu lub punktu w planerze, bez danych konta.</li>
  <li><strong>OpenStreetMap Nominatim</strong> i <strong>Wikipedia</strong> – wyszukiwanie miejsc w planerze światła (wysyłana jest wpisana nazwa miejsca).</li>
  <li><strong>Mapy Google</strong> (Android) i <strong>Mapy Apple</strong> (iOS) – wyświetlanie map, zgodnie z polityką prywatności ich dostawców.</li>
</ul>

<h2>7. Usunięcie konta i danych</h2>
<div class="card">
  <p>Możesz samodzielnie usunąć konto i wszystkie swoje dane w aplikacji: <strong>Profil → Usuń konto</strong> (wymaga podania hasła). Usuwane są natychmiast i trwale: konto, wszystkie Twoje spoty wraz ze zdjęciami, komentarze i polubienia.</p>
</div>
<p>Jeśli nie masz dostępu do aplikacji, poproś o usunięcie konta {{CONTACT}}, z adresu e-mail przypisanego do konta. Zrealizujemy prośbę w ciągu 30 dni.</p>

<h2>8. Jak długo przechowujemy dane</h2>
<p>Dane przechowujemy do czasu usunięcia konta. Pojedyncze spoty, zdjęcia i komentarze możesz usunąć wcześniej w aplikacji.</p>

<h2>9. Twoje prawa</h2>
<p>Zgodnie z RODO masz prawo dostępu do swoich danych, ich sprostowania (np. zmiana nazwy użytkownika w aplikacji), usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu. Przysługuje Ci też skarga do Prezesa Urzędu Ochrony Danych Osobowych.</p>

<h2>10. Dzieci</h2>
<p>Aplikacja nie jest skierowana do dzieci poniżej 13 roku życia i nie zbieramy świadomie ich danych.</p>

<h2>11. Zmiany polityki</h2>
<p>O istotnych zmianach poinformujemy, aktualizując tę stronę i datę na jej początku.</p>

<footer>© GoldenSpot · Ta strona: <a href="/privacy">/privacy</a></footer>
</main>
</body>
</html>
""";
}
