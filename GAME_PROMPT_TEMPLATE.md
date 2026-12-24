# Шаблон промпта для создания игр под хаб NEXUS PLAY

Скопируй весь блок ниже, вставь в **новый чат Google AI Studio**, а в самом конце допиши своими словами, какую игру нужно сделать.

---

```text
Ты создаешь отдельную веб-игру (React + Vite + TypeScript + Tailwind CSS), которая будет размещена на отдельном домене (Cloudflare Pages / Workers) и открываться внутри iframe игрового хаба **NEXUS PLAY** (`https://gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev`).

## 1. Главное правило про базу данных и монеты
- **Не подключай базу данных (Cloudflare D1, Firebase и т. д.), авторизацию или кошелёк внутри игры.**
- Все профили, балансы монет/Stars, инвентарь, скины, достижения и рейтинги хранит **ТОЛЬКО хаб** (на Cloudflare Worker + D1).
- Игра общается с хабом **исключительно** через `window.parent.postMessage` по протоколу `HUB_BRIDGE_V1`.
- Игра не начисляет монеты сама — она отправляет в хаб итог партии (`GAME_FINISH`) или запрос достижения (`UNLOCK_ACHIEVEMENT`), а хаб сам проверяет результат античитом на сервере, начисляет монеты/XP, обновляет рекорд в Cloudflare D1 и показывает результат игроку.

## 2. Формат всех сообщений (`HUB_BRIDGE_V1`)
Каждое сообщение в обе стороны имеет вид:
{
  "protocol": "HUB_BRIDGE_V1",
  "type": "ИМЯ_СОБЫТИЯ",
  "requestId": "уникальная_строка",
  "payload": { ... }
}

Разрешённый домен родительского хаба: `https://gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev` (в режиме локальной разработки допускай `document.referrer` origin, но НЕ доверяй чужим доменам).

## 3. Автономный режим (если игра открыта без хаба)
- Проверяй `const isInsideHub = window.parent !== window;`.
- Если игра открыта напрямую в браузере (для теста в превью), она должна полноценно работать без ошибок и зависаний с тестовым игроком (`id: 10001`, `soundEnabled: true`).

## 4. Сообщения, которые ИГРА отправляет В ХАБ
Создай отдельный модуль `src/services/hubBridge.ts`, который отправляет:

1. **`GAME_READY`** — один раз при полной загрузке игры:
   payload: `{ gameId: "ID_ИГРЫ", version: "1.0.0" }`

2. **`GAME_HEARTBEAT`** — каждые 15 секунд, пока идёт активная партия:
   payload: `{ sessionToken }`

3. **`GAME_FINISH`** — один раз в конце партии (победа, поражение или выход):
   payload: `{ sessionToken, score, result: "win" | "loss" | "abort", durationSec, telemetry: { cheatFlag: false } }`
   *Важно для античита хаба:*
   - `sessionToken` приходит из `GAME_INIT`, используется один раз на партию.
   - `durationSec` — реальное прошедшее время партии в секундах (не меньше 1).
   - `score` — реалистичное целое число ≥ 0, не превышающее лимит очков/сек (ориентир: до 100–150 очк/с).
   - Если `result === "abort"`, очки не засчитываются.

4. **`REQUEST_PURCHASE`** — если игрок нажимает кнопку покупки предмета/бустера прямо внутри игры (окно оплаты откроет сам хаб):
   payload: `{ itemId: "ID_ТОВАРА", context: "Короткая подпись зачем нужна покупка" }`
   Доступные `itemId` в магазине хаба:
   - Расходники: `cons_coin_x2` (удвоитель монет ×2), `cons_xp_boost` (буст XP +50%), `cons_prank_kit` (набор ловушек)
   - Скины (для игры `neighbor`): `skin_classic_sneak`, `skin_night_electric`, `skin_cobalt_agent`, `skin_golden_prankster`

5. **`UNLOCK_ACHIEVEMENT`** — когда игрок выполнил условие достижения:
   payload: `{ achievementId: "ID_ДОСТИЖЕНИЯ" }`
   Уже существующие достижения в хабе (хаб сам начисляет монеты и XP):
   - `neighbor_first_prank` (для игры `neighbor`)
   - `g2048_gold_tile` (для игры `g2048`, 1024+ очков)
   - `hub_first_win` (общая первая победа — хаб открывает сам при победе)

6. **`SAVE_GAME_STATE`** — облачное сохранение прогресса игры в хаб (уровни, выбранный фон/тема, открытые предметы, настройки):
   payload: `{ state: { /* любой компактный JSON-объект до 16 КБ */ } }`
   *Важно:* отправляй только при реальном изменении прогресса (прохождение уровня, смена темы, новый рекорд), не чаще 1 раза в 1–2 секунды, и дублируй в `localStorage` для автономного режима.

7. **`GAME_ERROR`** — при критической ошибке:
   payload: `{ code: "ERROR_CODE", message: "Описание ошибки" }`

## 5. Сообщения, которые ИГРА слушает ОТ ХАБА
Проверяй `event.source === window.parent` и `event.data?.protocol === "HUB_BRIDGE_V1"`:

- **`GAME_INIT`** — ответ на `GAME_READY`:
  `payload`: `{ sessionToken, gameId, user: { id, username, avatarUrl, equippedSkins }, locale, soundEnabled, theme, gameState }`
  Сохрани `sessionToken`, примени `soundEnabled`, проверь `user.equippedSkins` и **если `gameState` не `null`**, восстанови из него прогресс игрока (текущий/открытые уровни, фон/тему, лучший счёт, внутренние настройки).
- **`GAME_STATE_SAVED`** — `{ ok: true, updatedAt, synced }` — подтверждение, что прогресс сохранён.
- **`GAME_STATE_ERROR`** — `{ reason }` — ошибка сохранения (можно оставить локальную копию в `localStorage`).
- **`HUB_PAUSE`** — поставить игру и таймеры на паузу (открылось окно хаба/покупки).
- **`HUB_RESUME`** — снять паузу.
- **`AUDIO_TOGGLE`** — `{ soundEnabled: boolean }` — включить/выключить звук в игре.
- **`PURCHASE_GRANTED`** — `{ itemId, grantedAt }` — выдать купленный бустер/скин в текущей партии.
- **`PURCHASE_FAILED`** — `{ itemId, reason }` — показать аккуратное уведомление (покупка отменена или не хватило монет).
- **`ACHIEVEMENT_UNLOCKED`** — `{ achievementId, title?, rewardCoins?, rewardXp?, alreadyUnlocked? }` — можно показать лёгкий тост.

## 6. Настройки для Cloudflare Pages / iframe и экрана телефона
- Игра должна идеально помещаться в вертикальный экран телефона (`100dvh`, без прокрутки страницы, удобные крупные кнопки для пальцев, учёт `viewport`).
- Обязательно создай файл `public/_headers` с содержимым:
/*
  Content-Security-Policy: frame-ancestors 'self' https://gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev https://web.telegram.org;
- Не используй `window.alert`, `window.confirm`, `window.open` и `X-Frame-Options: DENY`.
- Внешний стиль по умолчанию: тёмный графит `#0B0E14`, акцент электрический синий `#00D2FF`, золото `#F5B942`, русский интерфейс.

---

Теперь сделай игру: [ОПИШИ СВОЮ ИГРУ ЗДЕСЬ — НАПРИМЕР: жанр, цель, управление, за что даются очки и когда наступает победа]
```
