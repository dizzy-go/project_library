# БиблиоУчёт — выдача книг и контроль просрочек

Учебный проект по дисциплине «Основы проектной деятельности», МИРЭА — Российский технологический университет, кейс № 8.

Читатель выбирает книгу и оформляет бронь в [каталоге React](https://bibliouchet-api.vercel.app/site/). Библиотекарь видит её в обработке «Брони сайта» в 1С 8.5. Выдача и возврат проходят через общий API Node.js и PostgreSQL. При входе, после операции и раз в минуту открытая форма автоматически переносит выдачи и возвраты по броням в документы 1С. В отчёте «Просрочки» выберите вариант «Все выдачи и возвраты», чтобы увидеть и своевременные возвраты.

**[Короткая демонстрация от сайта до 1С](docs/portal.md#короткая-демонстрация)** · [База с обработкой (.dt)](docs/release/portal/BiblioUchet-Portal.dt) · [Исходники React](frontend/) · [Сайт на GitHub Pages](https://dizzy-go.github.io/project_library/)

В [каталоге](https://bibliouchet-api.vercel.app/site/catalog) можно поделиться поиском и фильтрами. При возврате из карточки в той же вкладке сохраняется место в списке. Подробности в [инструкции читателя](frontend/README.md). Для сотрудников есть [сверка полки и печать этикеток](docs/portal.md#сверка-полки-и-печать-этикеток). Команды поиска, просмотра броней и уведомлений собраны в разделе [Telegram](docs/portal.md#telegram).

| Задача | С чего начать |
|---|---|
| Проверить проект без настройки базы и паролей | [Автоматическая проверка](#автоматическая-проверка) |
| Запустить API и войти под своей ролью | [Запуск через Docker Compose](#запуск-через-docker-compose) |
| Установить сервер на Windows без Docker | [Локальная установка](backend/README.md#windows-и-powershell) |
| Подключить фронтенд | [OpenAPI](backend/openapi.json), [пример каталога](backend/mocks/books.json), [пример отчёта](backend/mocks/overdue.json) |
| Установить 1С для работы с сайтом | [БиблиоУчёт — синхронизация](docs/portal.md). В PowerShell выполните `pwsh -File .\1c\install-portal.ps1` |
| Открыть архивную базу 1С | [Инструкция для 1С](docs/06-user-guide.md) |

## Структура репозитория

| Каталог | Содержимое |
|---|---|
| [1c](1c/) | [Конфигурация](1c/config/), [схема отчёта с бронями](1c/config/Reports/Просрочки/Templates/ОсновнаяСхема/Ext/Template.xml), [базовый запрос просрочек](1c/report-query.txt), [скрипты исходной деморедакции](1c/scripts/) и [тесты 1С](1c/tests/) |
| [backend](backend/) | [Код API](backend/src/), [миграции PostgreSQL](backend/migrations/), [контракт](backend/openapi.json) и [тесты HTTP](backend/tests/) |
| [data](data/) | [Правила обмена](data/schemas/), [генератор и валидатор](data/scripts/), ранние наборы [T1](data/T1/) и [T2](data/T2/), [эталоны](data/golden/) |
| [docs](docs/) | [Техническое задание](docs/ТЗ_Библиотека.docx), [руководство](docs/06-user-guide.md), [деморедакция с данными](docs/release/demo-2026-12-01/) и [протоколы](docs/release/evidence/) |

Единственный каталог исходников 1С — [1c/config](1c/config/). Для архивной сверки без онлайн-брони откройте [готовую базу DT](docs/release/demo-2026-12-01/BiblioUchet-Demo.dt). Для пустой базы используйте [конфигурацию CF](docs/release/demo-2026-12-01/BiblioUchet-Demo.cf). Обе выгрузки пересобраны 14 декабря 2026 года. В отчёт входят операции до конца контрольного дня.

[Протокол сверки 1С и REST API](docs/release/demo-2026-12-01/verification.md) содержит результаты проверки обоих файлов, всех шести вариантов СКД и контрольные суммы SHA-256.

## Автоматическая проверка

Для Windows нужны Git, PowerShell 7.2 или новее и Docker Desktop с запущенным Linux-движком. Устанавливать Node.js, PostgreSQL и 1С отдельно для этой проверки не требуется. При первом запуске нужен интернет для загрузки образов и зависимостей.

```powershell
git clone https://github.com/dizzy-go/project_library.git
Set-Location project_library/backend
docker --context desktop-linux version
./check-compose.ps1
```

Команда `docker version` должна показать версии клиента и сервера. Если виден только клиент, запустите Docker Desktop и дождитесь готовности движка. Если WSL 2 сообщает о недоступной виртуализации после включения компонентов Windows, перезагрузите компьютер и повторите проверку.

[Скрипт проверки](backend/check-compose.ps1) создаёт отдельный проект Compose с временными паролями, собирает API, запускает PostgreSQL, применяет миграции и загружает демоданные. Тесты обращаются к API по HTTP в изолированной среде. Скрипт не занимает порт 3000 и после проверки удаляет созданные им контейнеры, сеть и том. Для работы с API после тестов выполните следующий раздел.

В успешном прогоне вы увидите `HTTP operations, permissions, rollback OK` и `T1 golden 235 T2 8/8 + 150/150 OK`. Повторный импорт даст статус `repeat` для всех трёх файлов. Тесты проверяют в том числе одновременную выдачу, лимит книг, повторный возврат, изменение срока, аудит отказов и совпадение отчётов с 1С.

## Запуск через Docker Compose

Все дальнейшие команды выполняйте из `project_library/backend`. Для новой установки один раз создайте локальные секреты. Команда останавливается, если файл уже существует. Если вы ранее настроили локальную PostgreSQL, сохраните её параметры и используйте для Compose отдельную копию проекта. Файл `.env` содержит секреты и исключён из Git.

```powershell
if (Test-Path .env) { throw 'Файл .env уже существует. Сохраните текущие настройки.' }
function New-BiblioKey {
    [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
}
@(
    "COMPOSE_PROJECT_NAME=bibliouchet"
    "POSTGRES_PASSWORD=$(New-BiblioKey)"
    "JWT_SECRET=$(New-BiblioKey)"
    "DEMO=true"
) | Set-Content -Encoding ascii .env
```

Запустите сервер. Порт 3000 должен быть свободен. Скрипт создания пользователей предложит задать пароли длиной 10–128 символов. Сохраните их в менеджере паролей.

```powershell
docker compose config -q
docker compose build api
docker compose up -d --wait db
docker compose run --rm api npm run migrate
docker compose run --rm api npm run demo
./users.ps1 -Docker
docker compose up -d api
docker compose ps
```

| Логин | Что можно проверить |
|---|---|
| `librarian` | Поиск, карточки, выдача, возврат, текущие просрочки и экспорт |
| `head` | Все операции библиотекаря, произвольные периоды, KPI и ТОП-5 |
| `admin` | Импорт и обмен с 1С, справочники, пользователи, политика и аудит |

Для повторного запуска достаточно `docker compose up -d`. Для остановки используйте `docker compose down`. Данные сохраняются в именованном томе. Не добавляйте `-v`, если хотите сохранить базу. Логи API доступны через `docker compose logs --tail 50 api`. [Резервное копирование и восстановление](backend/README.md#копия-и-восстановление) описаны отдельно.

## Проверка API вручную

Войдите под `head` и получите сводку. Пароль вводится скрыто, токен остаётся в переменной текущего сеанса PowerShell. Если открыть защищённый маршрут без авторизации, ожидается HTTP 401.

```powershell
$api = 'http://127.0.0.1:3000/api/v1'
$cred = Get-Credential -UserName head -Message 'Пароль заведующего'
$body = @{login=$cred.UserName; password=$cred.GetNetworkCredential().Password} | ConvertTo-Json
$session = Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json; charset=utf-8' -Body $body
Remove-Variable body, cred
$headers = @{Authorization="Bearer $($session.token)"}
Invoke-RestMethod "$api/auth/me" -Headers $headers
Invoke-RestMethod "$api/reports/kpi" -Headers $headers |
    Select-Object count, active, active_overdue, share, average, median
Invoke-RestMethod "$api/reports/overdue?mode=active&limit=5" -Headers $headers |
    Select-Object -ExpandProperty items
```

Чтобы проверить выдачу и возврат, выполните следующий блок один раз на свежем демонаборе. Он добавит запись в историю. Сначала убедитесь, что читатель и экземпляр подходят для выдачи.

```powershell
$reader = Invoke-RestMethod "$api/readers/R0001" -Headers $headers
$book = (Invoke-RestMethod "$api/books?status=available&limit=1" -Headers $headers).items[0]
$issue = @{reader_id=$reader.reader_id; book_code=$book.book_code} | ConvertTo-Json
$loan = Invoke-RestMethod "$api/loans" -Method Post -Headers $headers -ContentType 'application/json' -Body $issue
$loan | Select-Object loan_id, book_code, status, due_date
Invoke-RestMethod "$api/loans/$($loan.loan_id)/return" -Method Post -Headers $headers -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$api/auth/logout" -Method Post -Headers $headers
Remove-Variable session, headers
```

Ожидаемый переход статуса — от `active` к `returned`. Срок по умолчанию составляет 14 календарных дней, лимит — 5 открытых выдач. Повторный возврат даёт HTTP 409.

## Контрольные результаты

При `DEMO=true` дата библиотеки зафиксирована на **1 декабря 2026 года**. В исходной базе 48 произведений, 500 физических экземпляров, 300 читателей и 2 000 выдач. Из 80 открытых выдач просрочены все 80. Для обычной работы установите `DEMO=false` и пересоздайте контейнер API командой `docker compose up -d api`.

| Срез | Строк | Среднее дней | Медиана |
|---|---:|---:|---:|
| [Все опоздания](docs/release/demo-2026-12-01/Просрочки-01.csv) | 565 | 5,33 | 4 |
| [Только открытые](docs/release/demo-2026-12-01/Просрочки-02.csv) | 80 | 10,09 | 10 |
| [Группа 03, ноябрь, до 7 дней](docs/release/demo-2026-12-01/Просрочки-03.csv) | 4 | 3,50 | 3,5 |
| [Лев Толстой](docs/release/demo-2026-12-01/Просрочки-04.csv) | 42 | 5,12 | 4 |

Просрочка начинается на следующий день после срока. В общем отчёте сохраняются опоздания по уже возвращённым книгам. [Сводка и рейтинги 1С](docs/release/demo-2026-12-01/Отчёты.html) доступны для просмотра после скачивания. [Ранний T1](data/T1) используется только в отдельной регрессии. Контрольные 55 строк из ТЗ относятся к другому сценарию.

## Работа с 1С

1. Установите 1С:Предприятие 8.5. Деморедакция проверена на версии 8.5.1.1150.
2. Создайте **новую пустую файловую базу**. В Конфигураторе выберите «Администрирование → Загрузить информационную базу» и укажите [BiblioUchet-Demo.dt](docs/release/demo-2026-12-01/BiblioUchet-Demo.dt). Загрузка заменяет всё содержимое выбранной базы.
3. Откройте режим «1С:Предприятие» и сформируйте отчёт «Просрочки» за контрольную дату. Для установки без данных используйте [BiblioUchet-Demo.cf](docs/release/demo-2026-12-01/BiblioUchet-Demo.cf).

Для файлового обмена загружайте `books.csv`, затем `readers.csv` и `loans.csv`. В демокаталоге 400 экземпляров датированы ранее 1900 года. Их загружает специальная команда `npm run demo`. Обычный импорт принимает годы 1900–2100. Для экспорта выбирайте новую папку, чтобы сохранить оригиналы.

- [Техническое задание](docs/ТЗ_Библиотека.docx) · [Руководство по 1С](docs/06-user-guide.md) · [Исходники 1С](1c/README.md)
- [Форматы CSV](data/schemas/README.md) · [Ранние проверки 1С на T1](docs/release/verification-1c.md) · [Архив отчётов](https://github.com/dizzy-go/project_library/raw/1fb46e6011017e0df9efc5f7cf4618123f65d2f2/docs/release/demo-2026-12-01/BiblioUchet-Reports.zip)
- [Руководство по API и обмену](backend/README.md) · [Миграции](backend/migrations) · [Тесты](backend/tests)

## Команда

- Тихомиров Иван Русланович — разработчик 1С (P1, платформенные решения). Отвечает за справочники «Книги» и «Читатели», документы выдачи и возврата, регистр «Выдачи», отчёт «Просрочки», импорт и экспорт CSV и инструкцию по запуску.
- Бораев Борис Александрович — аналитик (BA/SA) и руководитель проекта (Project Lead). Отвечает за карточку проекта, приоритизацию MoSCoW, User Story Map, BPMN выдачи и возврата, ERD, критерии приёмки, реестр рисков и план защиты.
- Оздоев Магомед-Басир Юнусович — Full-stack (FS-UI, P2) с фокусом на UI/UX. Отвечает за пользовательские потоки, кликабельный прототип, веб-интерфейс каталога, карточек и отчёта, а также сценарий демонстрации.

## Материалы этапа 1

- [Анализ исходных материалов](docs/00-source-analysis.md). Правила кейса, контрольные точки, исходные требования и вопросы для согласования.
- [Единый реестр артефактов](docs/release/readiness.csv). Целевые файлы, предлагаемые владельцы, критерии проверки и оставшиеся действия.
