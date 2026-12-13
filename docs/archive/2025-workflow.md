# Архив: история изменений 2025 года

Перенесено 2026-12-12 из раздела «Недавние изменения» [WORKFLOW_STATE.md](../../WORKFLOW_STATE.md). Это историческая справка, не действующие требования. Актуальное поведение — в [SPEC.md](../../SPEC.md).

**Задержка заселения (Move-in Delay)**
- `moveInDelayMonths` (0–24) в `PropertyInputs`; до заселения платится аренда (`rent.initialMonthlyRent`), HOA и обслуживание отложены
- Owner Insurance перенесена в `MortgageInputs` и секцию Mortgage, из Cash убрана
- Логика: [SPEC §5.9](../../SPEC.md#59-задержка-заселения-move-in-delay)

**InputPanel: per-section advanced toggles**
- Убран глобальный переключатель "Advanced Mode"
- Добавлены индивидуальные переключатели "More/Less" в каждой секции
- Объединены секции: Property Details → Property, Rent Details → Rent
- Секции: Profile (без advanced), Property, Mortgage, Rent, Investments
- State: `expanded: Record<SectionKey, boolean>` вместо `advancedMode: boolean`
- UX: toggle внизу секции (после basic полей), без разделителей между basic/advanced
- Home Appreciation → Property (basic), CPI → Property (advanced)
- Rent + Rent Growth в одной строке (grid-cols-2)

**Исправлены маркеры пересечения на графике**
- Маркеры в верхней части графика (на уровне maxY)
- Используется `ReferenceDot` с простым `shape` компонентом
- Нативный SVG `<title>` вместо кастомного тултипа
- Логика offset для предотвращения наложения близких маркеров
- Цвета маркеров через `getScenarioColor()` (без дублирования)

**Формат workspace rules**
- `.cursor/rules/main.mdc` начинается с блока MANDATORY: после любого изменения кода обновить WORKFLOW_STATE.md, а SPEC.md/ARCHITECTURE.md — при изменении логики/структуры
- Прежний STOP-чеклист в конце файла и таблица условий в текущей версии отсутствуют

**Переключатель темы (Dark/Light mode)**
- Добавлен компонент `ThemeToggle` в `src/components/ui/ThemeToggle.tsx`
- Кнопка в правом верхнем углу с иконками солнца/луны
- Сохраняет выбор в localStorage, учитывает системные настройки
- Tailwind v4: использует `@custom-variant dark` в `index.css`

**Dev-режим: сохранение дефолтов кнопкой Save**
- Кнопка Save в InputPanel сохраняет ВСЕ параметры в `src/config/poland.ts`
- Включает user, property, horizonYears и все остальные секции
- Работает через Vite dev server API (`/api/save-defaults`)
- Для однопользовательской версии 2025 года сохранение финансового ввода через localStorage было отклонено. 2026-12-12 это решение заменено требованием запоминать корректные изменения в браузере по умолчанию с возможностью отключения. Фактическое состояние реализации — [SPEC §10](../../SPEC.md#10-пресеты-для-польши--варшавы), переход — [этап 3](2026-12-12-sharing.md#3-хранение-финансового-ввода-в-браузере-выполнено-локально-2026-12-12).
- App.tsx использует `POLAND_DEFAULTS` напрямую как initial state

**Добавлены глобальные факторы из PDF-документа:**
- PMI (Private Mortgage Insurance) — страхование при LTV > threshold
- CPI Inflation — индексация расходов владельца
- Linear Payment — дифференцированный платёж как альтернатива аннуитетному
- Mortgage Interest Tax Deduction — налоговый вычет по процентам
