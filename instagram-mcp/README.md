# Instagram MCP для Claude

Личный коннектор: Claude видит статистику твоего Instagram, публикует и планирует посты, отвечает на
комментарии. Работает отдельно от Garmin MCP из корня репозитория, на той же основе: Cloudflare Worker и
вход через GitHub только для тебя.

## Что умеет

| Инструменты | Что делают |
|---|---|
| `get_profile`, `list_posts`, `get_post_insights`, `get_account_insights` | Профиль, посты, статистика |
| `get_content_report` | Сравнивает посты по сохранениям и репостам на 1000 охвата |
| `create_upload_link`, `get_upload` | Личная ссылка на час для загрузки фото и видео |
| `create_draft`, `list_queue`, `cancel_post` | Черновики и очередь (в коннекторе, не в приложении Instagram) |
| `publish_now`, `schedule_post` | Публикация сейчас или по расписанию, до 75 дней вперёд |
| `list_comments`, `reply_to_comment` | Комментарии и ответы |
| `get_publishing_limit` | Сколько публикаций осталось на сутки |

Форматы: фото, карусель (2–10), Reels, пробный Reel, сторис.

**Ограничения.** Музыку добавить нельзя, больше 10 слайдов тоже. Видео через ссылку загрузки: до 24 МБ;
большее можно передать прямой публичной ссылкой. Удаления постов нет.

## Установка

Нужен профессиональный аккаунт Instagram (автор или бизнес). Названия кнопок у Meta иногда меняются.

### 1. Токен Instagram
1. [developers.facebook.com/apps](https://developers.facebook.com/apps) → **Create App** → сценарий для Instagram.
2. Подключи к приложению бизнес-портфолио: без него настройка единого входа не открывается.
3. В приложении: **Сценарии использования → Instagram → API setup with Unified login**. Создай конфигурацию с
   правами `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`,
   `instagram_manage_comments` (`instagram_manage_messages` Meta включает сама). Права на рекламу убери.
4. **Добавить аккаунт** → роль **Тестировщик Instagram** → прими приглашение в Instagram:
   Настройки → Приложения и сайты → Приглашения для тестировщиков.
5. **Сгенерировать маркер** → скопируй, его показывают один раз. Никому не отправляй, в чат тоже.

Имя аккаунта указано в `wrangler.jsonc` (`INSTAGRAM_USERNAME`): с другими аккаунтами коннектор не работает.

### 2. Cloudflare
**Workers & Pages → Create → Import a repository** → этот репозиторий:
- Project name: `instagram-mcp`
- Root directory (Path): `instagram-mcp`
- Deploy command: `npx wrangler deploy`

Открой адрес Worker'а: там показаны callback URL и connector URL.

### 3. GitHub OAuth App
GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**. Нужно новое приложение, не то,
что у Garmin. Callback URL возьми со страницы Worker'а. Скопируй Client ID и создай Client secret.

### 4. Секреты
Cloudflare → `instagram-mcp` → **Settings → Variables and Secrets**, тип **Secret**:

| Имя | Значение |
|---|---|
| `INSTAGRAM_TOKEN` | из шага 1 |
| `ALLOWED_GITHUB_LOGIN` | твой логин GitHub |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | из шага 3 |

### 5. Claude
[claude.ai/customize/connectors](https://claude.ai/customize/connectors) → **Add custom connector** →
connector URL (адрес + `/mcp`) → **Connect**. Проверка: «Покажи мой профиль Instagram».

## Как это работает

- **Расписание** живёт в Cloudflare (Durable Object с будильником), Claude может быть закрыт.
- **Без дублей.** Команда публикации отправляется один раз. Если Instagram не подтвердил её, пост получает
  статус `failed` с просьбой проверить аккаунт вручную.
- **Токен** бессрочный (системный пользователь). Если Meta его отзовёт, создай новый и замени секрет.
- **Файлы** лежат по длинным случайным адресам 90 дней: Instagram забирает их только по публичной ссылке.
- Отключить доступ: удали коннектор в Claude и приложение в настройках Instagram.

Документация Meta: [публикация](https://developers.facebook.com/documentation/instagram-platform/content-publishing),
[единый вход](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started),
[статистика](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights).

## Разработка

```bash
npm install
npm run typecheck
npm test        # локально, с поддельным Instagram; около 3 минут
```
