# Hosting

## Porównanie

| | GitHub Pages (demo) | Na komputerze | Własny serwer (VPS) | Render, Railway, Fly.io | Później: kilka serwerów |
| --- | --- | --- | --- | --- | --- |
| Baza | brak | SQLite | SQLite | SQLite na płatnym trwałym dysku | PostgreSQL, np. Neon lub Supabase |
| Gdzie są dane | w przeglądarce | `dane/magazynek.db` | ścieżka w `DATA_DIR` | dysk podłączony do usługi | w usłudze bazodanowej |
| HTTPS | jest | niepotrzebny | Caddy | jest | zależy od serwerów |
| Zmiany w kodzie | nie | nie | nie | nie | tak: `src/storage.js` |

SQLite to jeden plik obsługiwany przez samą aplikację, więc nie trzeba instalować ani opłacać serwera bazy. Wystarcza, dopóki aplikacja działa w jednej kopii.

## Demo na GitHub Pages

1. W repozytorium wybierz **Settings > Pages > Source: GitHub Actions**. Wystarczy raz.
2. Wypchnij zmiany na `main`. Po udanych testach katalog `public/` publikuje się sam ([testy.yml](../.github/workflows/testy.yml)).

Demo nie ma serwera: pokazuje fikcyjne dane, a zmiany zostają w przeglądarce odwiedzającego. Do prawdziwej pracy potrzebny jest serwer z Node.js 22.13 lub nowszym i trwałym dyskiem.

## Opcja A: własny serwer (VPS)

1. Wgraj projekt do `/opt/magazynek` i przygotuj katalog na dane:

```bash
sudo useradd --system magazynek
cd /opt/magazynek
sudo cp .env.example .env
sudo chmod 600 .env
sudo mkdir -p dane
sudo chown -R magazynek: dane .env
```

2. W `.env` wpisz długie, losowe `APP_PASSWORD`, np. z `openssl rand -hex 24`. Bez hasła aplikacja nie wystartuje. Resztę zostaw. `HOST` musi mieć wartość `0.0.0.0`, bo przy `127.0.0.1` aplikacja odrzuca wejścia przez domenę.

3. Utwórz `/etc/systemd/system/magazynek.service`, żeby aplikacja startowała razem z serwerem:

```ini
[Unit]
Description=Magazynek
After=network.target

[Service]
User=magazynek
WorkingDirectory=/opt/magazynek
ExecStart=/usr/bin/env node src/server.js
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now magazynek
```

4. HTTPS zapewni [Caddy](https://caddyserver.com/), który sam pobiera certyfikat. W `Caddyfile`:

```
magazyn.example.pl {
  reverse_proxy 127.0.0.1:3456
}
```

5. Zablokuj w zaporze port `3456` i zostaw otwarte tylko `80`, `443` oraz SSH. Bez HTTPS hasło idzie przez sieć jawnie, a otwarty port pozwala ominąć limit logowań.

## Opcja B: Render, Railway lub Fly.io

1. Utwórz usługę Node.js: budowanie `npm install`, start `npm start`.
2. Podłącz trwały dysk, np. pod `/var/data`. Bez niego baza zniknie po restarcie.
3. Ustaw `NODE_ENV=production`, `DATA_DIR=/var/data`, `TRUST_PROXY=1` i `APP_PASSWORD`.
4. Adres do sprawdzania stanu: `/api/health`.

HTTPS zapewnia platforma.

## Logowanie

Przeglądarka zapyta o login i hasło. Login może być dowolny, hasło to `APP_PASSWORD`. Jest jedno wspólne dla wszystkich. Po 10 błędnych próbach adres IP czeka 15 minut (restart aplikacji zdejmuje blokadę).

## Przeniesienie danych

Na komputerze pobierz z menu kopię do pliku `.json`, a na serwerze wybierz **Wczytaj kopię z pliku**.

## Kopie zapasowe

Kopie dzienne trafiają do podkatalogu `kopie` w katalogu danych, czyli na ten sam dysk. Regularnie pobieraj kopię `.json` i trzymaj ją poza serwerem.
