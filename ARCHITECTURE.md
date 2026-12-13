# Архитектура Housing Calculator

## 1. Обзор

Приложение построено как **Client-Side SPA** (Single Page Application).  
Бэкенд отсутствует. Вся бизнес-логика выполняется в браузере.

**Стек:**
- Runtime: React 19
- Build: Vite 8; `npm run build` напрямую запускает TypeScript 7 из `typescript-compiler`, чтобы не зависеть от выбора `tsc` в `.bin`
- Lint: ESLint 10, API TypeScript 6 через `typescript` → `@typescript/typescript6`
- Styling: TailwindCSS 4
- Charts: Recharts 3
- Tests: Vitest 5

---

## 2. Слои приложения

```
┌─────────────────────────────────────────────────────────┐
│                    UI Components                        │
│              (src/components/*.tsx)                     │
│   InputPanel, Charts, ComparisonBreakdown, etc.         │
└─────────────────────┬───────────────────────────────────┘
                      │ User Input / Display Data
                      ▼
┌─────────────────────────────────────────────────────────┐
│                    App State                            │
│                   (App.tsx)                             │
│   input → validateInput → debounce → debouncedInput     │
└─────────────────────┬───────────────────────────────────┘
                      │ SimulationInput
                      ▼
┌─────────────────────────────────────────────────────────┐
│               Simulation Engine                         │
│            (src/logic/engine.ts)                        │
│   runSimulation(): Pure function, no side effects       │
└─────────────────────┬───────────────────────────────────┘
                      │ SimulationResult
                      ▼
┌─────────────────────────────────────────────────────────┐
│              Visualization Layer                        │
│   Charts.tsx, DetailedTable.tsx, ScenarioDeepDive.tsx   │
└─────────────────────────────────────────────────────────┘
```

---

## 3. Ключевые модули

### 3.1. Presentation Layer (`src/components/`)

**Ответственность:** отображение данных и ошибок, сбор ввода. Правила применимости и проверка значений — в движке.

| Компонент | Назначение |
|-----------|------------|
| `Hero.tsx` | Методология, фактический бюджет и чистая ставка из результата |
| `InputPanel.tsx`, `ScenarioAvailability.tsx` | Форма по зависимостям полей, ошибки ввода отдельно от причин недоступности |
| `ComparisonBreakdown.tsx` | Итоги, убытки и результат сравнения из `metrics`, открытие имеющихся историй |
| `Charts.tsx` | Графики Net Worth и Sunk Costs |
| `DetailedTable.tsx` | Таблица с годовой/месячной разбивкой |
| `ScenarioDeepDive.tsx` | Модальное окно глубокого анализа |
| `PeriodBreakdown.tsx` | Каскадная диаграмма изменения капитала или реальных платежей |
| `CalculationBreakdown.tsx` | Фактические месячные строки выбранного шага и итог интервала |
| `ui/Modal.tsx` | Общий нативный `dialog.showModal()` для методологии и детализации; браузер ограничивает навигацию фокусом внутри окна и возвращает его при закрытии |

**Инвариант:** Компоненты **не содержат** финансовой математики. Отображают `SimulationResult`, срезы движка и параметры принятого снимка.

### 3.2. Business Logic Layer (`src/logic/`)

**Расположение:** `src/logic/engine.ts`

**Ключевая функция:**
```ts
export function runSimulation(input: SimulationInput): SimulationResult
```

`validateInput(input: SimulationInput): InputIssue | undefined` проверяет ID и ссылки, затем поля сверху вниз по [SPEC §3](SPEC.md#3-структуры-входных-данных). Первая ошибка содержит `field` для перехода к полю и `message`. `applicableSettings(input)` задаёт используемые объекты и видимость зависимых полей для проверки и формы. Вызывающая сторона проверяет типизированный ввод до симуляции; это не декодер произвольного JSON. Нехватка средств — часть результата конкретной стратегии, а не ошибка ввода.

**Характеристики:**
- **Pure function** — детерминирована, без побочных эффектов
- Не зависит от React-контекста
- Тесты движка, границ, периодов и переменного набора стратегий (`engine.test.ts`, `finance.test.ts`, `periods.test.ts`, `scenarios.test.ts`)

**Порядок расчёта:**

1. `runSimulation` индексирует объекты по ID. `prepare` для каждого включённого предложения определяет затраты на старте и базу Auto. `prepareLoan` готовит параметры конкретного кредита и его доплаты. На входе каждый раз одинаковые накопления. Точка `t=0` существует только при доступном старте.
2. `user.maxHousingBudget ?? automaticBudget` ограничивается чистым доходом один раз. В Auto участвуют только стартовавшие варианты; явное число, включая ноль, не зависит от их состава. `Lock budget` переносит `budgetBase` без округления.
3. `simulate` выполняет один и тот же месячный цикл для каждого ряда, со своими остатками и вычетами. Временная аренда берётся из `temporaryRent`, срок — из объекта. Проверка покрытия предшествует вычету и добавлению точки во все массивы. При `shortfall` другие истории продолжаются с той же базой.
4. `finalMetrics` ранжирует завершённые истории, сохраняя порядок при равенстве. Для каждой пары начавших ищет смену лидера на общем отрезке. Функции срезов 2б по-прежнему получают один ряд.

**Вспомогательные функции:**
- `annuityPayment()` — расчёт аннуитетного платежа
- `linearPaymentPrincipal()` — расчёт фиксированного тела для дифф. платежа
- `maintenanceRate()` — интерполяция кривой обслуживания
- `calculateOwnershipCosts()` — расчёт расходов владельца с CPI inflation и задержкой заселения
- `calculateEquity()` — расчёт equity с учётом налогов
- `annualFactor()` — общий годовой множитель для постоянной и временной аренды, а также CPI владельцев; меняется после 12, 24, 36… платежей
- `cappedPrincipal()` — ограничение тела и совокупной доплаты доступным остатком
- `cents()`, `roundMoney()` — сравнения и вывод с точностью до гроша без помесячного округления рядов; `getAffordabilityStatus()` — пороги нагрузки

### 3.3. Domain Models (`src/models/types.ts`)

Определяет контракты данных:
- `SimulationInput` — общие `user`, `horizonYears`, `macro`, `tax`, `temporaryRent`, объекты `properties[]` и упорядоченные `scenarios[]`.
- `Scenario` — `id`, `name`, `enabled`, `investmentDiscipline` и поля по `kind`. Mortgage и Cash ссылаются на `PropertyInputs.id` через `propertyId`; Rent не требует объекта. `kind` задаёт условия, а не идентичность.
- `SimulationResult.scenarioList` — проекция `{id, kind, name}[]` принятого снимка в порядке ввода. `availability`, `housingBurden`, `scenarios` и итоговые суммы индексируются по `ScenarioId`; участники рейтинга и пересечений тоже ID. Общие данные: `horizonMonths`, `historyLength` (0 без историй), `requestedBudget`, `budgetBase`, `incomeLimited`, `effectiveInvestmentRate`, `metrics`.
- `ScenarioAvailability` — `disabled` / `insufficient` / `shortfall` / `complete`. При нехватке — `required` и `missing`, при остановке — ещё и номер первого неоплаченного месяца `month` с единицы
- `ScenarioTimeSeries` — синхронные массивы одного сценария от сделки до последней оплаты, включая `depositAsset` отдельно от ликвидного портфеля
- `FinalMetrics` — `finalNetWorth`, `totalSunk`, `loss`, `ranking` только для полных горизонтов. `comparison` отсутствует при менее чем двух, иначе `leader` с отрывом и соперниками или `tie`. `crossovers` могут принадлежать неполным историям
- `MonthlyBreakdown` — платежи, переоценки и фактически применённые ставки кредита и обслуживания, дисциплина, остаток бюджета перед взносом, годовая база вычета и поправка при ограничении портфеля нулём
- `PeriodSnapshot` — границы в месяцах, начальный и конечный `PeriodBalance`, составляющие `changes`, оттоки `payments`, расходы `sunk` и итоги. Знаки и правила — [SPEC §4.2](SPEC.md#42-объяснение-периода).

**Срезы в `engine.ts`** не зависят от типа, названия и числа стратегий:

- `periodSnapshot(series, horizonMonths, monthEnd, granularity, mode = 'period')` возвращает конкретный срез, включая сделку при `monthEnd = 0`, либо `undefined` за пределами истории. `granularity` — `monthly` или `yearly`; `cumulative` начинает суммы с первого платежа при стартовом капитале после сделки. `horizonMonths` нужен только для справочного показателя §7.3.
- `aggregatePeriodSnapshots(series, horizonMonths, granularity, mode)` строит из таких срезов данные графика одной стратегии. Неполный год заканчивается последним оплаченным месяцем; без ряда или при одном старте — пустой массив.
- `waterfallSteps(snapshot, group, mode)` выдаёт шаги `key`, `from`, `to`, `value` для `changes` или `payments`. Итог берётся из среза, не из суммы высот. В UI остаётся перевод координат в проценты. Для раскрытия шага `CalculationBreakdown` использует месячные срезы и `breakdown[t]` только в выбранных границах; итог берётся из исходного шага.

### 3.4. Configuration (`src/config/`)

| Файл | Назначение |
|------|------------|
| `defaults.ts` | `POLAND_DEFAULTS` — нейтральный старт и сброс: один объект, Mortgage и Rent, фиксированный бюджет. `newProperty` и `newScenario` создают независимые настройки |
| `migrateInput.ts` | Чистое преобразование известного `LegacyInput` в `SimulationInput`; актуальный ввод возвращается без изменений |
| `browserStore.ts` | Конверт `{ version, input }` в `localStorage`: структурная проверка, вызов `migrateInput` и `validateInput`, отдельный флаг запоминания. Не пишет демоданные сам и не трогает ключ `theme` |
| `tooltipFormulas.ts` | Подписи и текст формул с параметрами принятого ввода и результата, без повторного расчёта |
| `constants.ts` | Цвет по ID, различимые подписи при одинаковых названиях, цвета составляющих периода |

`LegacyInput` нужен только адаптеру и синтетическим тестам. Старые условия остаются у соответствующих предложений; владельцы получают общий объект, ставка за м² переходит в `tax`, сумма и рост аренды однократно копируются в `temporaryRent`. Приложение не читает старый файл, не хранит параллельную модель и не отправляет ввод на сервер.

---

## 4. Поток данных

1. `App` читает `localStorage` до первого кадра. При включённом запоминании корректный конверт `{ version, input }` становится начальным вводом; иначе используется `initialInput` или нейтральный пример. `InputPanel` обновляет `input` без мутаций, создаёт ID только при добавлении и копировании. Копия предложения независима, но сохраняет `propertyId`. Копия объекта вместе с кривой обслуживания добавляется и назначается одному покупателю за одно изменение. Удаление объекта с любыми ссылками запрещено.
2. Пустое числовое поле (`valueAsNumber` → `NaN`) отображается пустым. `App` вызывает `validateInput`; новое изменение отменяет старый таймер. При ошибке таймер не ставится. Переход к полю открывает нужный блок `More`. Значения скрытых неактивных полей не участвуют в расчёте.
3. `debouncedInput` — последний корректный снимок или `null`, если его ещё нет. Начальный корректный снимок принимается сразу; последующие — через 300 мс. Сохранение в браузер эту паузу не ждёт: в очередь на одну макрозадачу попадает уже корректный снимок. Пустое или нечисловое поле туда не ставится и не заменяет последнюю успешную запись.
4. `useMemo` вызывает `runSimulation` только для принятого снимка. Пока черновик отличается, предыдущие результаты явно отмечены, нагрузка, причины недоступности у полей, фиксация бюджета и экспорт временно недоступны. В детализацию всегда попадают согласованные `result` и `debouncedInput`.
5. `ComparisonBreakdown` загружает отдельный модуль `ScenarioDeepDive` при первом выборе и монтирует окно по ID заголовка. Столбец Recharts и список периодов выбирают один срез. Накопление сохраняет конец интервала; смена стратегии и гранулярности возвращает первый период. Новый результат закрывает предыдущую детализацию и скрывает прежнюю подсказку. Графики строятся в порядке `scenarioList` только для начатых историй, одновременные обгоны объединяются по месяцу.
6. `timelineMonths(result, timeUnit)` и `timelineLabel()` в `utils/helpers.ts` задают общие точки и подписи таблицы и графиков, включая конец неполного года каждой истории. Подсказка ячейки получает `periodSnapshot` на дату строки. Нет значения — `null` на графике, «—» в таблице, пустое поле в `exportToCSV(result)`. CSV группирует колонки по ID и имени, включая стоимость каждого объекта и долг каждой ипотеки, до `historyLength − 1`. Без историй блок Timeline скрыт; при одном `t=0` доступны таблица и CSV, но не графики.

---

## 5. Архитектурные паттерны

### 5.1. Separation of Concerns
- Движок не зависит от React. Расчёты симуляции и агрегация для интерфейса сосредоточены в `engine.ts`. Форматирование, выбор ряда и отрисовка выполняются в UI.

### 5.2. Immutable Data
- Результаты симуляции не мутируются
- Каждый пересчёт создаёт новый объект

### 5.3. Configuration as Code
- Параметры рынка вынесены в конфиги
- Легко добавить поддержку других стран
- Глобальные функции (PMI, Tax Deduction) отключены по умолчанию для PL

### 5.4. Single Source of Truth
- `SPEC.md` — требования и формулы
- `types.ts` — контракты данных
- `engine.ts` — реализация логики
- `WORKFLOW_STATE.md` — текущее состояние, решения, расхождения и открытые вопросы
- Локальный каталог промптов и правила редактора остаются на диске владельца и в публикуемый набор не входят

Правило разработки (от пользователя): переиспользовать существующие компоненты и хелперы, константы и цвета — в одном месте (`constants.ts`), из вариантов выбирать самый простой.

---

## 6. Нефункциональные характеристики

### 6.1. Privacy
- Расчёты и формирование CSV выполняются в браузере. Для них не нужны сервер приложений или аналитика.
- Серверной записи и кнопки Save нет. `src/config/poland.ts` оставлен локально без импорта. Его исключают `.gitignore`, TypeScript, ESLint, Tailwind и наблюдение Vite. Vite отклоняет импорт при сборке и разработке и закрывает HTTP-путь. Не распространять рабочую папку целиком.
- Корректный ввод по умолчанию хранится в `localStorage` этого origin: ключи `housing-calculator.input` и `housing-calculator.remember`. Версия схемы — поле `version` внутри конверта (`INPUT_SCHEMA_VERSION` в `types.ts`), а не часть ключа. Неизвестная более новая версия и нечитаемые данные не перезаписываются. Запись откладывается на одну макрозадачу и отменяется при сбросе и отказе от запоминания. Это не синхронизация и не учётная запись: другой сайт того же origin может прочитать числа, а смена адреса публикации их не переносит. Тема остаётся в ключе `theme`.
- Текущий статус публичного репозитория и GitHub Pages — в [WORKFLOW_STATE.md](WORKFLOW_STATE.md#release-status).
- В публикуемый набор не входят личный профиль, локальный отчёт, каталог промптов, правила редактора, `.env`, CSV, PDF, резервные копии, каталоги IDE, логи и `dist`. Сборка не импортирует личный профиль. Артефакт Pages — только `dist`.
- `vite` и `vite preview` используют `base: '/'`. Сборка без параметров использует относительный `base: './'`, поэтому одни и те же файлы открываются в корне сайта и во вложенном пути. `PAGES_BASE` или `vite build --base` подставляют явный префикс, в том числе `base_path` из GitHub Pages. Имя репозитория в исходниках не записано.
- [`.github/workflows/pages.yml`](.github/workflows/pages.yml) запускается только вручную. Он выполняет `npm ci`, `npm audit --audit-level=high`, тесты, lint и сборку, загружает артефакт из `dist` и затем вызывает `deploy-pages`. Push сайт не обновляет.
- [`ci.yml`](.github/workflows/ci.yml) выполняет те же проверки на push и pull request. Защита `release` требует зелёный статус `check` от GitHub Actions без обязательных ревью. Dependabot ([`.github/dependabot.yml`](.github/dependabot.yml)) еженедельно предлагает обновления npm и GitHub Actions; уведомления и PR с исправлениями известных уязвимостей включены. Версия Node — [`.node-version`](.node-version), зависимости — в `package-lock.json`.
- Оригинальный код проекта под [GPL-3.0-only](LICENSE). Vite включает копию GPL и генерирует `third-party-licenses.txt` для собранных зависимостей. `public/build-tool-notices.txt` сохраняет уведомления о лицензиях шаблона, bootstrap-кода и CSS. Workflow передаёт `VITE_SOURCE_URL` со ссылкой на точный SHA сборки; все ссылки находятся внизу страницы.

### 6.2. Performance
- Debounce 300ms на ввод
- useMemo для кэширования результатов
- Для `n` начавших предложений и `m` месяцев поиск пересечений занимает до `O(n² × m)`. Жёсткого лимита вариантов нет.

### 6.3. Testability
- Vitest и jsdom используют синтетические данные `src/logic/testInput.ts` и нейтральный старт. Тесты UI передают `initialInput`, подменяют `localStorage` и размеры контейнера, но используют настоящий React и Recharts. Подробнее — [SPEC §12](SPEC.md#12-автотесты).

---

## 7. Известные ограничения и технический долг

### 7.1. Хранение ввода
Финансовый ввод живёт в `localStorage` одного origin и не переживает смену браузера, профиля или адреса сайта. `browserStore.ts` отдельно от движка проверяет структуру JSON, затем вызывает `validateInput`. Неполный черновик с `NaN` не записывается и не затирает последнюю корректную копию. См. [SPEC §10](SPEC.md#10-пресеты-для-польши--варшавы).

### 7.2. Разные объекты
Общие ставки применяются ко всем объектам. Коммунальные расходы не моделируются. Ограничение обозначено в интерфейсе; изменение требует решения пользователя.

### 7.3. Справочный Net Cash Flow
Сохранённая до решения пользователя метрика `netCashFlow` с неденежными составляющими вычисляется только в `periodSnapshot`. Её условный `legacyDepositReturn` на полном горизонте не меняет остатки, капитал, платежи или сравнение. Реальные выплаты показывают положительный `cashFlow` и его представление как отрицательного оттока `housingOutflow`. См. [открытые вопросы](WORKFLOW_STATE.md#open-questions).

### 7.4. Нет серверного рендеринга
- Полностью client-side
- SEO ограничено статическим HTML
- Для SSR потребуется миграция на Next.js

---

## 8. Структура директорий

В корне также лежат `index.html`, `package.json`, `package-lock.json`, `.node-version`, `vite.config.ts`, ручной workflow `.github/workflows/pages.yml`, CI `.github/workflows/ci.yml` и `.github/dependabot.yml`. `dist` создаётся сборкой и в репозиторий не входит.

```
src/
├── components/           # React UI components
│   ├── ui/              # Reusable primitives (Input, HelpTooltip, ThemeToggle)
│   ├── Hero.tsx
│   ├── InputPanel.tsx
│   ├── Charts.tsx
│   ├── ComparisonBreakdown.tsx
│   ├── DetailedTable.tsx
│   ├── ScenarioDeepDive.tsx
│   ├── PeriodBreakdown.tsx
│   ├── CalculationBreakdown.tsx
│   └── ScenarioAvailability.tsx
├── logic/               # Business logic (NO React)
│   ├── engine.ts        # Core simulation
│   ├── engine.test.ts   # Unit tests
│   ├── finance.test.ts  # Financial invariants and regression cases
│   ├── scenarios.test.ts # Ordered alternatives, properties, migration and CSV
│   ├── periods.test.ts  # Period reconciliation and waterfall steps
│   ├── validation.test.ts # Input and tooltip regressions
│   ├── testInput.ts     # Synthetic fixture
│   └── export.ts        # CSV export
├── models/              # TypeScript types
│   └── types.ts
├── config/              # Configuration
│   ├── defaults.ts
│   ├── migrateInput.ts
│   ├── browserStore.ts
│   ├── constants.ts
│   └── tooltipFormulas.ts
├── utils/               # Helpers
│   └── helpers.ts
├── App.tsx              # Root component + state
├── App.test.tsx         # React + jsdom regressions
├── main.tsx             # Entry point
└── index.css            # Global styles
```

