# Читательский сайт БиблиоУчёт

[Vercel](https://bibliouchet-api.vercel.app/site/) и [GitHub Pages](https://dizzy-go.github.io/project_library/) работают с общим API на Vercel. Брони и данные читателя доступны на обеих площадках. Войти нужно отдельно на каждом сайте.

[Размеры, ISBN, фотографии сторон и список неподтверждённых макетов для 48 книг](EDITIONS.md)

## Локальный запуск

Из корня репозитория в PowerShell 7 при запущенном Docker Desktop выполните `./backend/portal.ps1 -Build`. Откройте [локальную библиотеку](http://127.0.0.1:3000/site/). Эта версия использует базу Docker. [Инструкция и тесты](../docs/portal.md).

## Проверка интерфейса

После `npm run build` запустите `npm test` из `frontend`. Нужен установленный Google Chrome. Playwright открывает локальную сборку с перехватом всех запросов. Личные данные, сеть и рабочая БД для этого не нужны. Тест проверяет клавиатуру, восстановление после ошибки 3D, обновление доступности, разделение черновиков и истечение сеанса.

## Сборка

В папке `frontend` выполните `npm ci`. Обе команды ниже запускают проверку TypeScript.

| Команда | Результат | Пример ссылки |
| --- | --- | --- |
| `npm run build` | `backend/public/site` для Express и Vercel | [Книга на Vercel](https://bibliouchet-api.vercel.app/site/books/B0004) |
| `npm run build:pages` | `frontend/dist` для GitHub Pages | [Книга на Pages](https://dizzy-go.github.io/project_library/#/books/B0004) |

На Pages адрес после `#` обрабатывает React. При обновлении страницы браузер загружает тот же `index.html`. При обновлении main GitHub Actions проверяет временную базу и публикует frontend/dist. Шаг проверки запрашивает страницу, сверяет имена JavaScript и CSS текущей сборки и проверяет доступность каталога и отзывов. Не обновляйте ветку gh-pages вручную. Настройка публикации описана в [руководстве](../docs/portal.md#публикация).

После сборки с той же платформы можно запустить `node ../backend/tests/published.mjs vercel` или `node ../backend/tests/published.mjs pages`. Скрипт выполняет только запросы на чтение. Имена файлов могут различаться в сборках Linux и Windows.

[Цвета, типографика, компоненты и адаптивное меню](DESIGN.md)
