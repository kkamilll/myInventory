# Magazynek

Aplikacja do prowadzenia małego magazynu z widokiem regałów: od razu widać, na której półce i w której przegródce leży towar.

**[Zobacz demo](https://kkamilll.github.io/myInventory/)** (fikcyjne dane, zmiany zostają tylko w Twojej przeglądarce)

![Widok regałów](docs/screenshot.png)

## Funkcje

- **Plan regału:** sumy i braki w każdym miejscu, po kliknięciu lista towarów, które tam leżą
- **Układ:** własne regały, półki i przegródki, przenoszenie towarów myszą
- **Ruchy:** `−` i `+` na karcie towaru, dostawy i sprzedaż z notatką, cofanie
- **Lista:** sortowanie, filtry, suma sztuk i wartości
- **Inwentaryzacja:** liczenie prosto na planie regału, różnice od razu, archiwum miesięcy
- **Eksport do Excela:** stan, mapa półek, historia i raporty
- **Kilka urządzeń naraz:** zmiany z komputera i telefonu łączą się same, wspólny widok odświeża się co kilka sekund
- **Wygoda:** jasny i ciemny motyw, widok kompaktowy, wyszukiwarka (`/`), wydruk spisu półek z miejscem na policzony stan

## Uruchomienie

Wymaga Node.js 22.13 lub nowszego. Niczego więcej nie trzeba instalować.

```bash
npm start    # http://localhost:3456
npm test     # testy
```

W Windows wystarczy dwuklik na `Uruchom.bat`.

## Konfiguracja

Na komputerze niepotrzebna. Na serwerze skopiuj [`.env.example`](.env.example) do `.env`, aplikacja wczyta go przy starcie.

| Zmienna | Domyślnie | Opis |
| --- | --- | --- |
| `NODE_ENV` | brak | `production` na serwerze |
| `HOST` | `127.0.0.1` | Adres nasłuchu (`0.0.0.0` w produkcji) |
| `PORT` | `3456` | Port HTTP |
| `DATA_DIR` | `./dane` | Katalog danych |
| `APP_PASSWORD` | brak | Hasło do aplikacji, wymagane poza `127.0.0.1` |
| `TRUST_PROXY` | brak | `1` za proxy (Caddy, Render) |

## Hosting

| | Gdzie | Baza | Co trzeba zrobić |
| --- | --- | --- | --- |
| **Teraz** | GitHub Pages (demo) | brak, dane w przeglądarce | nic, publikuje się po wypchnięciu na `main` |
| **Teraz** | Na komputerze | SQLite | `npm start` |
| **Może być** | Własny serwer (VPS) | SQLite | Node.js, domena i HTTPS (Caddy) |
| **Może być** | Render, Railway, Fly.io | SQLite | podłączyć repozytorium i płatny trwały dysk |
| **Później** | Kilka serwerów | PostgreSQL, np. Neon lub Supabase | zmiany w kodzie zapytań do bazy |

Krok po kroku: [docs/hosting.md](docs/hosting.md).

## Bezpieczeństwo

- Jedno wspólne hasło. Bez niego aplikacja nie wystartuje na adresie dostępnym z sieci.
- Po 10 błędnych hasłach adres IP jest blokowany na 15 minut.
- Zapis tylko ze strony aplikacji (ochrona CSRF), zabezpieczenia przed XSS i osadzaniem w ramkach.
- Serwer udostępnia tylko pliki z `public/`. Baza, kopie i `.env` są poza gitem.

W internecie używaj wyłącznie z HTTPS.

## Budowa

Node.js bez zewnętrznych bibliotek, wbudowane SQLite, interfejs w czystym JavaScript.

```
src/server.js        serwer HTTP i logowanie
src/login-limit.js   limit prób logowania
src/storage.js       baza i kopie zapasowe
public/              interfejs, eksport do Excela, łączenie zmian z urządzeń
tests/               testy (uruchamiane też na GitHub Actions)
dane/                baza i kopie (poza gitem)
```

Plany rozwoju: [TODO.md](TODO.md).

## Autor i licencja

[Kamil](https://github.com/kkamilll). Licencja [MIT](LICENSE).
