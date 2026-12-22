# Читательский сайт БиблиоУчёт

[Vercel](https://bibliouchet-api.vercel.app/site/) и [GitHub Pages](https://dizzy-go.github.io/project_library/) работают с общим API на Vercel. Брони и данные читателя доступны на обеих площадках. Войти нужно отдельно на каждом сайте.

## Локальный запуск

Из корня репозитория в PowerShell 7 при запущенном Docker Desktop выполните `./backend/portal.ps1 -Build`. Откройте [локальную библиотеку](http://127.0.0.1:3000/site/). Эта версия использует базу Docker. [Инструкция и тесты](../docs/portal.md).

## Сборка

В папке `frontend` выполните `npm ci`. Обе команды ниже запускают проверку TypeScript.

| Команда | Результат | Пример ссылки |
| --- | --- | --- |
| `npm run build` | `backend/public/site` для Express и Vercel | [Книга на Vercel](https://bibliouchet-api.vercel.app/site/books/B0004) |
| `npm run build:pages` | `frontend/dist` для GitHub Pages | [Книга на Pages](https://dizzy-go.github.io/project_library/#/books/B0004) |

На Pages адрес после `#` обрабатывает React. При обновлении страницы браузер загружает тот же `index.html`. В корне ветки `gh-pages` публикуются только содержимое `dist` и пустой файл `.nojekyll`. При обновлении замените старые файлы сборки в этой ветке и сохраните новый коммит. Изменения исходников отдельно в Pages не попадают.

[Цвета, типографика, компоненты и адаптивное меню](DESIGN.md)
