# Hosting

Aplikacja potrzebuje serwera z Node.js i trwałego dysku. GitHub Pages, Vercel i Netlify się nie nadają: nie zachowają pliku bazy. Na serwerze użyj Node.js 22.13 lub nowszego.

**Zawsze ustaw `APP_PASSWORD`.** Bez niego każdy, kto zna adres, może zmieniać stany.

## Porównanie

| | Na komputerze (teraz) | Własny serwer (VPS) | Render, Railway, Fly.io | Później: kilka serwerów |
| --- | --- | --- | --- | --- |
| Baza | SQLite | SQLite | SQLite na płatnym trwałym dysku | PostgreSQL, np. Neon lub Supabase |
| Gdzie są dane | `dane/magazynek.db` | ścieżka w `DATA_DIR` | dysk podłączony do usługi | w usłudze bazodanowej |
| HTTPS | niepotrzebny | Caddy | jest | jest |
| Zmiany w kodzie | nie | nie | nie | tak: `src/storage.js` |

SQLite to jeden plik obsługiwany przez samą aplikację, więc nie trzeba instalować ani opłacać serwera bazy. Wystarcza, dopóki aplikacja działa w jednej kopii.

## Opcja A: własny serwer (VPS)

1. Wgraj projekt do `/opt/magazynek` i przygotuj katalog na dane:

```bash
sudo useradd --system magazynek
cd /opt/magazynek
sudo cp .env.example .env
sudo chmod 600 .env
sudo mkdir -p dane
sudo chown -R magazynek: dane
```

2. W `.env` wpisz `APP_PASSWORD`. Resztę zostaw. `HOST` musi mieć wartość `0.0.0.0`, bo przy `127.0.0.1` aplikacja odrzuca wejścia przez domenę.

`npm start` nie czyta pliku `.env`. Wczytuje go usługa z kolejnego kroku, a ręcznie `node --env-file=.env src/server.js`.

3. Utwórz `/etc/systemd/system/magazynek.service`, żeby aplikacja startowała razem z serwerem:

```ini
[Unit]
Description=Magazynek
After=network.target

[Service]
User=magazynek
WorkingDirectory=/opt/magazynek
EnvironmentFile=/opt/magazynek/.env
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

5. Zablokuj w zaporze port `3456` i zostaw otwarte tylko `80`, `443` oraz SSH. Bez HTTPS hasło idzie przez sieć jawnie.

## Opcja B: Render, Railway lub Fly.io

1. Utwórz usługę Node.js: budowanie `npm install`, start `npm start`.
2. Podłącz trwały dysk, np. pod `/var/data`. Bez niego baza zniknie po restarcie.
3. Ustaw `NODE_ENV=production`, `DATA_DIR=/var/data` i `APP_PASSWORD`.
4. Adres do sprawdzania stanu: `/api/health`.

HTTPS zapewnia platforma.

## Logowanie

Przeglądarka zapyta o login i hasło. Login może być dowolny, hasło to `APP_PASSWORD`. Jest jedno wspólne dla wszystkich.

## Przeniesienie danych

Na komputerze pobierz z menu kopię do pliku `.json`, a na serwerze wybierz **Wczytaj kopię z pliku**.

## Kopie zapasowe

Kopie dzienne trafiają do podkatalogu `kopie` w katalogu danych, czyli na ten sam dysk. Regularnie pobieraj kopię `.json` i trzymaj ją poza serwerem.
