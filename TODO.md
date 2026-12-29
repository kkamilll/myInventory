# TODO

## Hosting

Kroki: [docs/hosting.md](docs/hosting.md).

- [ ] Wybrać platformę hostingową (np. Render, Railway, Fly.io, Coolify lub VPS)
- [ ] Podpiąć stały wolumen / dysk na dane i ustawić zmienną `DATA_DIR`
- [ ] Ustawić zmienne środowiskowe: `NODE_ENV=production` oraz `APP_PASSWORD`
- [ ] Dodać `Dockerfile` (ułatwi przenoszenie między serwerami)
- [ ] Skonfigurować automatyczny backup bazy `dane/magazynek.db` poza serwer (np. S3 / Google Drive)

## Przed produkcją

- [ ] Limit nieudanych prób logowania (teraz hasło można zgadywać bez ograniczeń)
- [ ] Ochrona CSRF: odrzucanie zmian wysyłanych z innych stron

## Pomysły

- [ ] System kont użytkowników i logowania (zamiast jednego hasła `APP_PASSWORD`) + zapis w historii, kto wykonał ruch
- [ ] Własne kategorie produktów (dodawanie i edycja kategorii z poziomu UI)
- [ ] Skanowanie i drukowanie kodów kreskowych / QR dla towarów i półek
- [ ] Import towarów z pliku CSV / Excel
- [ ] Widok listy zakupów (automatyczne zestawienie towarów z niskim stanem lub 0 szt. do zamówienia)
- [ ] Testy E2E interfejsu w przeglądarce (np. Playwright)

## Zrobione

- [x] Naprawić filtrowanie i wyszukiwanie w zakładce Lista
- [x] Naprawić utratę fokusu przy wpisywaniu ilości w inwentaryzacji
- [x] Zastąpić systemowe `prompt()` / `confirm()` własnymi oknami dialogowymi
- [x] Podzielić kod na moduły (`src/` i `public/`) oraz usunąć zbędne pliki
- [x] Dodać jasny i ciemny motyw, sortowanie tabeli oraz KPI wartości magazynu
- [x] Ujednolicić nazwę projektu na **Magazynek**
- [x] Przygotować serwer pod hosting (`HOST`, `PORT`, `DATA_DIR`, `APP_PASSWORD`, `/api/health`)
- [x] Dodać testy jednostkowe i integracyjne (`npm test`)
- [x] Przejście z pliku JSON na bazę danych SQLite (`dane/magazynek.db`, WAL, transakcje, auto-migracja z JSON)
