# Magazynek

Aplikacja do prowadzenia małego magazynu z widokiem regałów: od razu widać, na której półce i w której przegródce leży towar.

![Widok regałów](docs/screenshot.png)

## Funkcje

- **Półki:** regały, półki i przegródki z kreatorem układu, przenoszenie towarów myszą
- **Ruchy:** `−` i `+` na karcie towaru, dostawy i sprzedaż z notatką, cofanie
- **Lista:** sortowanie, filtry, suma sztuk i wartości
- **Inwentaryzacja:** spis półka po półce, różnice, archiwum miesięcy
- **Eksport do Excela:** stan, mapa półek, historia i raporty
- **Wygoda:** jasny i ciemny motyw, widok kompaktowy, wyszukiwarka (`/`), wydruk mapy półek

## Uruchomienie

Wymaga Node.js 22.5 lub nowszego. Niczego więcej nie trzeba instalować.

```bash
npm start    # http://localhost:3456
```

W Windows wystarczy dwuklik na `Uruchom.bat`. Testy: `npm test`.

## Konfiguracja

Wzór: [`.env.example`](.env.example).

| Zmienna | Domyślnie | Opis |
| --- | --- | --- |
| `NODE_ENV` | brak | `production` na serwerze |
| `HOST` | `127.0.0.1` | Adres nasłuchu (`0.0.0.0` w produkcji) |
| `PORT` | `3456` | Port HTTP |
| `DATA_DIR` | `./dane` | Katalog danych |
| `APP_PASSWORD` | brak | Hasło dostępu do całej aplikacji |

## Hosting

| | Gdzie | Baza | Co trzeba zrobić |
| --- | --- | --- | --- |
| **Teraz** | Na komputerze | SQLite | `npm start` |
| **Może być** | Własny serwer (VPS) | SQLite | Node.js, domena i HTTPS (Caddy) |
| **Może być** | Render, Railway, Fly.io | SQLite | podłączyć repozytorium i płatny trwały dysk |
| **Później** | Kilka serwerów | PostgreSQL, np. Neon lub Supabase | zmiany w kodzie zapytań do bazy |

Na serwerze ustaw `NODE_ENV=production`, `DATA_DIR` na trwałym dysku i `APP_PASSWORD`. Stan serwera: `GET /api/health`.

Krok po kroku (HTTPS, przeniesienie danych, kopie): [docs/hosting.md](docs/hosting.md).

## Bezpieczeństwo

Jedno hasło do całej aplikacji, kontrola adresu hosta, blokada osadzania w ramkach, a serwer udostępnia tylko pliki z `public/`. Nie ma jeszcze limitu prób logowania ani ochrony CSRF, więc przed wystawieniem do internetu zobacz [TODO.md](TODO.md).

## Budowa

Node.js bez zewnętrznych bibliotek, wbudowane SQLite, interfejs w czystym JavaScript.

```
src/server.js    serwer HTTP
src/storage.js   baza i kopie zapasowe
public/          interfejs, eksport do Excela
tests/           testy
dane/            baza i kopie (poza gitem)
```

Plany rozwoju: [TODO.md](TODO.md).

## Autor

[Kamil](https://github.com/kkamilll)
