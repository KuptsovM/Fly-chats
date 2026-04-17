# FlyMessenger RTC (Laravel + WebRTC)

Минимальный аналог Discord для локальной разработки:
- голос/видео звонки в комнатах через WebRTC;
- текстовый чат в комнате через WebSocket;
- backend/UI на Laravel;
- signaling-сервер на Node.js (`ws`);
- весь запуск через `docker compose`;
- без обязательного HTTPS (работает по `http://localhost`).

## Быстрый старт

```bash
docker compose up --build
```

После запуска:
- Laravel UI: `http://localhost:8000`
- Signaling WebSocket: `ws://localhost:6001`

## Как проверить

1. Открой `http://localhost:8000` в двух вкладках (или двух браузерах).
2. Введи разные `Nickname`, одинаковый `Room`.
3. Нажми `Join Room` в обеих вкладках.
4. Разреши доступ к камере/микрофону.
5. Проверь:
   - появляется удаленное видео;
   - ходит текстовый чат;
   - работают `Mute` и `Camera Off`.

## Конфиг

Основные переменные (`.env.docker`):
- `SIGNALING_HOST=localhost`
- `SIGNALING_PORT=6001`
- `DEFAULT_ROOM=general`

При первом старте контейнер `app`:
- копирует `.env.docker` в `.env` (если `.env` еще нет),
- ставит `composer` зависимости (если нет `vendor`),
- создает SQLite БД,
- делает `php artisan migrate`,
- запускает Laravel server на `0.0.0.0:8000`.

## Ограничения MVP

- Нет полноценной авторизации и прав ролей;
- Нет SFU/MCU (P2P mesh, подходит для малых комнат);
- Текстовые сообщения не сохраняются в БД (только realtime).
