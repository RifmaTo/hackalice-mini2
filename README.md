# HackAlice Mini 2

HackAlice Mini 2 добавляет разговор с Gemini или GPT-OSS в Яндекс Станцию Мини 2 с часами, чтобы с одной колонки можно было и поболтать с памятью о предыдущих репликах, и управлять музыкой и умным домом. Вы обращаетесь к Алисе как обычно. Яндекс распознаёт речь, Quasar Bridge на колонке передаёт бытовую команду штатной Алисе, а разговорный вопрос — через адаптер Vercel выбранной модели. Яндекс озвучивает ответ, а Bridge сохраняет модель и историю для следующей реплики.

**[Путь установки: доступ root → YAM → Bridge → проверка голосом](docs/setup.ru.md)** · [English](#english)

**История разработки и проверенные результаты:** [русский журнал проекта](docs/project-history.ru.md) · [FckCensor: состояние исследования](docs/fckcensor-status.ru.md)

### Как устроен разговор

Яндекс распознаёт речь. Quasar Bridge на колонке выбирает маршрут. Музыка, громкость, время, таймеры и команды устройствам остаются у Алисы. Для умного дома используются общие правила по действию и классификатор, поэтому перечислять каждую розетку или кондиционер по имени не требуется. Для знакомства по голосу предусмотрен отдельный режим передачи реплик Яндексу.

Разговорные запросы идут через адаптер на Vercel. Первая успешно ответившая модель закрепляется за диалогом. Если спросить время у Алисы и вернуться к предыдущей теме, Bridge передаст историю той же модели. В испытанной конфигурации окно памяти составляет до 10 пар реплик и 12 000 символов, срок бездействия — 30 минут. Фраза «Начни новый разговор» сбрасывает контекст. Перезапуск Bridge также очищает оперативную память. Локальный журнал разговоров включается отдельно.

Во время ответа Gemini кольцо красное, GPT-OSS — жёлтое. Для Алисы подготовлен рисунок «Северное сияние», для часов — пульс двоеточия и говорящий смайлик. Для вопросов о свежих событиях адаптер поддерживает поиск через Groq. В закреплённом диалоге Gemini получает найденные сведения и сама формулирует ответ.

Версия с часами имеет шесть RGB-зон на кольце и отдельный сегментный дисплей. Для сверки модели и периферии см. [описание Мини 2 в HackAlice](https://github.com/Marker284/yandex-station-extended/blob/main/docs/devices/station-mini2.md).

### Из чего собрать

| Каталог | Содержимое |
| --- | --- |
| [bridge](bridge/) | Исходники Quasar Bridge 0.4.2 с доработками Mini 2, тесты, лицензия и сведения об авторах |
| [adapter](adapter/) | Код функций Vercel, настройки характера речи и тесты на Node.js |
| [routing](routing/) | Правила быстрых команд и политика умного дома для объединения с рабочей конфигурацией |
| [led](led/) | Рисунки кольца и два сжатых шаблона часов для Мини 2 |

Исходное условие — Мини 2 с уже работающей связкой YAM и Quasar Bridge. Перед заменой Bridge сохраните свой бинарник и конфигурацию. Команды ниже собирают программу на компьютере. Для Go используйте версию из upstream go.mod, для тестов адаптера — Node.js 20 или новее.

### English

HackAlice Mini 2 lets a Yandex Station Mini 2 with a clock carry on a conversation with Gemini or GPT-OSS while Alice handles music and smart-home controls. Yandex recognizes speech, Quasar Bridge on the speaker routes each request, and a Vercel adapter calls the selected model. Yandex reads the answer aloud. Bridge keeps the model and recent turns together so you can continue the conversation.

[Setup guide for owners](docs/setup.en.md)

Development history and verified results are documented in Russian: [project history](docs/project-history.ru.md) and [FckCensor research status](docs/fckcensor-status.ru.md).

Yandex provides speech recognition and synthesis. Quasar Bridge runs on the speaker and routes music, volume, time, timers and device controls to Alice. Action rules and a classifier handle smart-home commands without a list of device names. A dedicated mode passes voice-profile enrollment turns to Yandex.

A Vercel adapter handles conversational requests. The first model to answer stays with the conversation, including after a native command such as asking the time. The tested setup keeps up to 10 question–answer pairs and 12,000 characters for 30 minutes of inactivity. “Начни новый разговор” (“start a new conversation”) clears the session. Restarting Bridge also clears this in-memory context. The local conversation journal is a separate feature.

The ring turns red while Gemini speaks and yellow for GPT-OSS. The included patterns add an aurora for Alice, a pulsing clock colon and a talking smile. For questions needing current information, the adapter can search through Groq and return the evidence to the pinned Gemini model.

The [Bridge source](bridge/) includes Quasar Bridge 0.4.2 and the Mini 2 modifications. The [adapter](adapter/) contains the Vercel functions, voice persona and Node.js tests. Merge the [routing rules](routing/) with your existing configuration. The [LED assets](led/) are for the Mini 2 with a clock. Start with a working YAM and Bridge installation and back up the installed binary and configuration before replacing either.

The clock edition has six RGB ring zones and a separate segmented display. See the [HackAlice hardware reference](https://github.com/Marker284/yandex-station-extended/blob/main/docs/devices/station-mini2.md) for board and peripheral details.

### Сборка / Build

Run in a POSIX shell, using the upstream Go version and Node.js 20+.

```sh
git clone https://github.com/RifmaTo/hackalice-mini2.git
cd hackalice-mini2
(cd bridge && GOEXPERIMENT=jsonv2 go test ./internal/bridge ./internal/dialogue ./internal/llm)
(cd bridge && GOEXPERIMENT=jsonv2 CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -o quasar-bridge-mini2 ./cmd/quasar-bridge)
(cd adapter && npm test)
```

Для Vercel корневой каталог проекта — `adapter/`. Задайте серверные переменные `GROQ_API_KEY`, `GEMINI_API_KEY`, отдельный `PROXY_TOKEN` и `PERSONA_ENABLED=true` для разговорного стиля. В Bridge укажите базовый URL своего развёртывания с путём `/api/v1` и используйте `PROXY_TOKEN` как ключ адаптера. История активного диалога передаётся облачному провайдеру вместе с текущим вопросом.

Set the Vercel project root to `adapter/`. Configure server-side `GROQ_API_KEY`, `GEMINI_API_KEY`, a separate `PROXY_TOKEN`, and `PERSONA_ENABLED=true` for the Russian conversational persona. Point Bridge at your deployment’s `/api/v1` base URL and authenticate with the proxy token. Active conversation history is sent to the cloud provider with each question.

### Проверка / Verification

На Мини 2 в текстовой проверке с реальным API Gemini вспомнила контрольное число после команды времени. Для проверки голосом назовите вымышленное имя робота, спросите время, затем спросите имя робота. Полное голосовое прохождение этого сценария после последней сборки ожидает подтверждения.

In an on-device text test with the live API, Gemini recalled a code after a native time command. To check the entire voice path, give a robot a made-up name, ask for the time, then ask for the name. Owner confirmation of this voice sequence on the latest build is pending.

Основа проекта / Credits — [Quasar Bridge](https://github.com/skrashevich/quasar-bridge) и [Yandex Station Extended](https://github.com/Marker284/yandex-station-extended).

Bridge base revision: [8c14382](https://github.com/skrashevich/quasar-bridge/commit/8c1438269232171464d80b8b8fa50795cbf8c177). Mini 2 changes include dialogue pinning, provider-specific ring colours, voice enrollment routing and follow-up listening. [License](bridge/LICENSE) · [Notice](bridge/NOTICE) · [Third-party notices](bridge/THIRD_PARTY_NOTICES).
