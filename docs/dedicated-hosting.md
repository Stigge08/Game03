# Game03 dedicated hosting

Use the independent Game03-host checkout on hosting/dedicated. Install locked
dependencies with npm ci. Start production hosting with these PowerShell settings:

    $env:HOST = '127.0.0.1'
    $env:PORT = '18703'
    $env:BOTS = '16'
    $env:MAP = 'valley'
    $env:TRUST_PROXY = '1'
    npm start

Check http://127.0.0.1:18703/healthz before publishing. The loopback origin
serves HTTPS and WebSocket clients through a reverse tunnel. A temporary
Cloudflare test tunnel can target http://127.0.0.1:18703 with cloudflared tunnel
--url http://127.0.0.1:18703. The public URL changes when that tunnel restarts.

The previous session used below-normal priority and a watchdog that restarted
the game and tunnel independently. A game-only crash test recovered while
retaining the public URL. Hosting was then stopped. The local session folder
and its watchdog and launch scripts were unavailable when this note was saved.

A permanent public hostname requires a named tunnel and control of the
hostname. Keep tunnel credentials and machine-local state outside Git.
