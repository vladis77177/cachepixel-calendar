# CachePixel: тексты для публикации

Черновики поста и страницы релиза. Ничего не публикуется автоматически: владелец
берёт готовый блок, проверяет факты и размещает сам. Числа проверок и размеры файлов
сверять с последним релизом (см. `PROJECT_PASSPORT.md`, раздел «Инфраструктура»).

## Что показать (медиа)

- `assets/demo.gif` — обзор: месяц, тема «Лесная ночь», настройки тем, окно дня, виджет, год.
- `assets/screenshots/month-day.png`, `month-night.png`, `theme-forest.png`, `settings.png`.
- Английская версия — `assets/screenshots/en/*`.

Снимки синтетические (дела вымышлены), реальные данные в них не попадают.

## Текст поста (русский)

> **CachePixel — милый пиксельный календарь с делами по дням**
>
> Сделал календарь, которым сам пользуюсь: дела по дням, повторяющиеся серии, поиск,
> напоминания в Android, виджет «Сегодня», синхронизация телефона с компьютером по
> домашней сети. Без аккаунтов, облаков и телеметрии — данные остаются у вас.
>
> Что внутри:
> - чистый HTML/CSS/JS, работает офлайн и ставится как приложение (PWA);
> - два языка (русский и английский) и темы: две встроенные, «Лесная ночь» и свои —
>   тему можно собрать самому из JSON-палитры, есть инструкция и проверка контраста;
> - Android-сборка с системными напоминаниями, виджетом и числом дня на значке.
>
> Честные ограничения:
> - напоминания работают только в APK, в браузере их нет;
> - синхронизация — только в своей локальной сети, без облака и общего аккаунта;
> - демо на GitHub Pages: данные хранятся в браузере, синхронизация в нём недоступна.
>
> Демо: https://vladis77177.github.io/cachepixel-calendar/
> Код: https://github.com/vladis77177/cachepixel-calendar (MIT)
> Android: https://github.com/vladis77177/cachepixel-calendar/releases/latest

## Post text (English)

> **CachePixel — a cute pixel calendar with day-by-day tasks**
>
> A calendar I built and use myself: tasks per day, repeating series, search, Android
> reminders, a "Today" widget, and phone-to-computer sync over your home network.
> No accounts, no cloud, no telemetry — your data stays with you.
>
> Inside:
> - plain HTML/CSS/JS, works offline, installs as a PWA;
> - two languages (Russian and English) and themes: two built-in, "Forest Night", and
>   your own — build one from a JSON palette with the guide and a contrast check;
> - an Android build with system reminders, a widget, and the day number on the icon.
>
> Honest limitations:
> - reminders work in the APK only; the browser has no system notifications;
> - sync is local-network only, no cloud or shared accounts;
> - the GitHub Pages demo keeps data in the browser and cannot sync.
>
> Demo: https://vladis77177.github.io/cachepixel-calendar/
> Source: https://github.com/vladis77177/cachepixel-calendar (MIT)
> Android: https://github.com/vladis77177/cachepixel-calendar/releases/latest

## Перед публикацией

1. Проверить правила выбранного сабреддита о самопрезентации (в разных сабах разные).
2. Убедиться, что в кадре нет личных дел: снимки синтетические, но демо-версию перед
   постом открыть с чистым хранилищем.
3. Форма обратной связи: создать Google/Yandex-форму и добавить ссылку в раздел
   «Помощь и поддержка» рядом с GitHub Issues и почтой (сейчас там Issues и почта).
4. Релиз: тег `vX.Y.Z` публикует APK автоматически; в описании релиза — состав и
   причина выбора патча/минора (см. `PROJECT_PASSPORT.md`).
