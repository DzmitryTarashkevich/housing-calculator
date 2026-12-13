# Спецификация калькулятора «Ипотека vs Аренда vs Покупка за наличные»

Основано на аналитическом отчёте о трёх стратегиях распределения капитала в жилой недвижимости (ипотека, аренда, покупка за кэш). Сам отчёт остаётся только на диске владельца и в публикуемый набор не входит: права на его распространение не решены. Реализованные по нему правила — PMI, CPI, линейный платёж и налоговый вычет (§5.4–5.7).

---

## 1. Цель и ключевые сценарии

### 1.1. Цель

Создать веб‑калькулятор (лендинг), который:

- сравнивает произвольный набор предложений трёх типов при равном месячном бюджете на жильё и инвестиции:
  1. Ипотека + инвестирование свободного капитала
  2. Аренда + инвестирование разницы
  3. Покупка за наличные + инвестирование остатка
- строит **динамику во времени** (месячный шаг) по:
  - чистой стоимости (Net Worth),
  - невозвратным затратам (sunk costs),
  - структуре денежных потоков,
- даёт **простое для неспециалиста** резюме («что выгоднее»),
- и **подробный drill‑down** для продвинутых пользователей.

**Прозрачность:** пользователь должен видеть **все** составляющие расчёта (доходы и расходы) и понимать, как получено каждое значение, чтобы проверить результат end-to-end сам.

**Новое сравнение и сброс:** один объект, Mortgage и Rent. Cash добавляется по желанию. Можно добавлять однотипные предложения и разные объекты, дублировать, переименовывать, отключать, переставлять и удалять варианты. Минимум один вариант; для сравнения нужны две полные истории. [Архив внедрения](docs/archive/2026-12-12-scenarios.md).

### 1.2. Единый бюджет на жильё

Каждый вариант — альтернатива, а не одновременная сделка. Начальные накопления, чистый доход, горизонт и месячная сумма на жильё и инвестиции общие. Накопления не делятся и не складываются. Доход ограничивает бюджет, остаток зарплаты вне бюджета не инвестируется.

- Определяем `BudgetBase` (базовый бюджет на жильё).
- Если расходы меньше бюджета, разница инвестируется с учётом дисциплины. Перерасход покрывается только ликвидным портфелем (§5.10).

Это устраняет основной источник перекоса между «дорогой ипотекой» и «дешёвой арендой».

### 1.3. Границы модели

- **Номинальная модель:** CPI не вычитается из доходности инвестиций и роста цены жилья, результаты — в будущих деньгах. Реальная модель и переключатель «Show in real terms» отклонены (CPI индексирует только расходы владельца, §5.5).
- **Коммунальные платежи не моделируются.** При сравнении разных квартир предупреждать: различия этих расходов не учтены.
- Тема хранится отдельно. Корректный ввод калькулятора по умолчанию запоминается в этом браузере между визитами (§10). Финансовых данных в URL нет.
- Страхование жизни заёмщика не моделируется.

---

## 2. Временная модель

- Шаг: **месяц**.
- Горизонт: `horizonYears` (3–30 лет; дефолт — §10).
- Индекс шага: `t = 0..N`, где `N = horizonYears * 12`. Точка `0` — сделка, а не месячный платёж. Граница фактической истории — §4.1.

---

## 3. Структуры входных данных

### 3.1. Проверка перед запуском из интерфейса

Ввод редактируется отдельно от последнего корректного расчёта. Пустое поле не равно нулю. В расчёте используются только применимые поля с конечными числами в допустимых диапазонах:

- Горизонт — целое число 3–30 лет; ипотека — положительное целое число лет; вводный период — целое число от нуля до срока кредита. При положительном периоде нужно явно задать ставку (можно 0%); отсутствующую ставку не показывать как нулевую. При нулевом периоде действует обычная ставка. Освобождение от налога — неотрицательное целое число лет; задержка — целое число 0–24 месяцев. Номер месяца разового платежа положительный и целый.
- Цена и площадь положительны. Доход, накопления, аренда, расходы, погашения и лимиты неотрицательны. Нулевой доход не означает нулевую нагрузку: доля не определена, показывать `N/A`. Нулевые ставки, нулевые расходы и отсутствие задержки допустимы. Нехватка денег и дефицит — отдельные вопросы модели, не ошибки формата.
- Доли и ставки — 0–100%, если не задан более узкий диапазон: первый взнос 10–80%, покупка и продажа 0–10%, скидка 0–15%, издержки оборота 0–2%. Изменения цен, аренды, доходности и CPI допускают отрицательный сценарий (от −100 до 100%). Залог 0–3, комиссия агента 0–2 месячных арендных платы; это множители, допустимы дробные значения.
- Некорректный ввод отменяет ожидающий пересчёт. Показать причину и отметить предыдущий результат. До пересчёта нагрузка скрыта, детализация использует данные предыдущего расчёта, экспорт CSV отключён. Если валидного расчёта ещё нет, показать только форму с ошибкой. После исправления всех полей пересчитать через 300 мс.
- Технические ограничения: суммы, площадь и периоды не превышают `Number.MAX_SAFE_INTEGER`. Положительная ипотечная ставка, настолько малая, что `1 + ставка / 12` округляется до `1`, вызывает ошибку ввода; ноль обрабатывается отдельно.

### 3.2. Контракт

Стабильные ID уникальны в своих списках (латиница, цифры, `_`, `-`, без имён свойств `Object.prototype`); ни тип, ни название, ни позиция не служат ключом. Одинаковые подписи различать при отображении. У каждого покупателя обязательна существующая ссылка на объект. Валидация после проверки ID и ссылок идёт сверху вниз: профиль → применимые общие допущения → используемые объекты → временная аренда при задержке → включённые варианты. Показывать первую ошибку с переходом к полю, не блокировать расчёт неприменимыми полями.

Копия предложения получает новый ID и независимые условия, включая досрочные платежи, но ссылается на тот же объект. У объекта показывать связанные варианты. Изменение объекта действует на все ссылки; для отдельной квартиры выбрать другой объект либо создать независимую копию со своей кривой обслуживания и переключить только выбранного покупателя. Не удалять используемый объект (даже при выключенном варианте) и не удалять его вместе со сценарием.

```ts
export type ScenarioId = string;
export type PropertyId = string;
export type ScenarioKind = 'mortgage' | 'rent' | 'cash';

export interface UserProfile {
  monthlyNetIncome: number;        // чистый доход, PLN/мес
  initialSavings: number;          // доступные накопления, PLN
  maxHousingBudget?: number;       // целевой бюджет на жильё, PLN/мес (опционально)
}

export interface PropertyInputs {
  id: PropertyId;
  name: string;
  maintenance: MaintenanceCurveConfig;
  propertyPrice: number;         // базовая цена, PLN
  locationLabel?: string;        // напр. "Warszawa, Bemowo"
  sizeSqm: number;
  hoaMonthly: number;            // оседле / wspólnota
  buyClosingCostsPct: number;    // 0.0–0.1
  sellClosingCostsPct: number;   // 0.0–0.1
  moveInDelayMonths: number;     // месяцы между сделкой и заселением (0-24)
}

export interface MortgageInputs {
  mortgageRateNominal: number;   // годовая ставка, напр. 0.065
  mortgageTermYears: number;     // срок, напр. 30
  downPaymentPct: number;        // 0.1–0.8
  introductoryRate?: number;     // льготная ставка (напр. 0.02 для BK2%)
  introductoryTermYears?: number;// срок льготной ставки (напр. 10)
  extraMonthlyPrincipal: number; // доп. погашение тела, PLN/мес
  lumpSumPrepayments: { monthIndex: number; amount: number }[];
  ownerInsuranceYear: number;    // страховка недвижимости (требуется банком)
  // Payment type
  paymentType: 'annuity' | 'linear'; // annuity = equal payments, linear = decreasing
  // PMI (Private Mortgage Insurance) - global support
  pmiEnabled: boolean;
  pmiRateAnnual: number;         // annual rate, e.g. 0.005-0.015
  pmiCancelLtvThreshold: number; // LTV threshold to cancel PMI, e.g. 0.80
}

export interface RentInputs {
  renterInsuranceYear: number;
  initialMonthlyRent: number;
  rentInflationAnnual: number; // напр. 0.05
  rentDepositMonths: number;   // 0–3
  rentAgentFeeMonths: number;  // 0–2
  depositReturnRate: number;   // 0..1, часть депозита, возвращаемая в конце
}

export interface MacroInputs {
  cpiAnnual: number;                   // инфляция, применяется к расходам (налоги, HOA, страховка)
  homeAppreciationAnnual: number;      // рост стоимости жилья
  investmentReturnAnnualPreTax: number;// доходность портфеля до налогов
  taxDragTurnoverPct: number;          // снижение доходности из-за оборота, 0–0.02
}

export interface TaxInputs {
  countryCode: 'PL' | 'OTHER';
  taxRateInvestments: number;      // эффективная ставка по инвестициям, напр. 0.19
  capitalGainsTaxRate: number;     // для продажи недвижимости
  capitalGainsExemptionAfterYears: number; // напр. 5
  propertyTaxMode: 'perSqm' | 'pctOfPrice';
  propertyTaxPerSqmYear: number;
  propertyTaxPctOfPrice?: number;
  // Mortgage interest deduction (tax benefit) - varies by country
  mortgageInterestDeductionEnabled: boolean;
  mortgageInterestDeductionRate: number;    // rate of deduction, e.g. 0.19
  mortgageInterestDeductionCapYear?: number; // annual cap (optional)
}

export interface MaintenanceCurveConfig {
  // ставка обслуживания в зависимости от возраста
  points: { ageYears: number; annualRate: number }[]; // напр. [{0,0.005},{5,0.01},{15,0.02}]
}

export type Scenario = {
  id: ScenarioId; name: string; enabled: boolean; investmentDiscipline: number;
} & (
  | ({kind: 'mortgage'; propertyId: PropertyId} & MortgageInputs)
  | ({kind: 'rent'} & RentInputs)
  | {kind: 'cash'; propertyId: PropertyId; cashDiscountPct: number}
);

export interface SimulationInput {
  user: UserProfile;
  properties: PropertyInputs[];
  scenarios: Scenario[];
  temporaryRent: Pick<RentInputs, 'initialMonthlyRent' | 'rentInflationAnnual'>;
  macro: MacroInputs;
  tax: TaxInputs;
  horizonYears: number;
}
```

---

## 4. Выходные данные

### 4.1. Временные ряды по сценариям

Движок возвращает `availability` для каждой стратегии: `disabled`, `insufficient` (старт: `required`, `missing`), `shortfall` (неоплаченный `month`, сумма платежа `required` и нехватка `missing`) либо `complete`. Ряд появляется только при доступном старте. Все его массивы содержат `t=0` и только полностью оплаченные месяцы (§5.10). `historyLength` — длина самого длинного ряда, 0 при отсутствии рядов. `horizonMonths` — исходная цель, а не длина истории. Контракт — в `src/models/types.ts`.

```ts
// Детальная помесячная разбивка для прозрачности расчётов
export interface MonthlyBreakdown {
  mortgageRate: number;         // годовая ставка, применённая к долгу в этом месяце
  maintenanceRate: number;      // фактическая годовая ставка обслуживания
  investmentDiscipline: number; // доля положительного остатка, направляемая в портфель
  surplus: number;              // общий бюджет минус фактические платежи за жильё
  portfolioRounding: number;    // коррекция отрицательной доли гроша до нуля (§5.10)
  // Компоненты денежного потока (что платим в этом месяце)
  mortgagePayment: number;      // PMT (тело + проценты)
  principalPaid: number;        // часть, идущая на тело
  interestPaid: number;         // часть, идущая на проценты
  extraPrincipal: number;       // дополнительное погашение
  pmiPaid: number;              // PMI (§5.4)
  deductibleInterest: number;   // годовая база после лимита в месяц вычета, иначе 0
  interestDeduction: number;    // налоговый вычет по процентам (§5.7)
  rentPaid: number;             // арендная плата
  propertyTax: number;          // месячный налог на недвижимость
  insurance: number;            // месячная страховка (владельца или арендатора)
  hoa: number;                  // месячная плата за обслуживание (HOA)
  maintenanceCost: number;      // месячные расходы на ремонт

  // Компоненты портфеля
  portfolioStart: number;       // стоимость портфеля на начало месяца
  investmentGain: number;       // инвестиционный доход за месяц
  contribution: number;         // сумма добавленная/снятая с портфеля

  // Компоненты недвижимости
  homeValueStart: number;       // стоимость дома на начало месяца
  homeAppreciation: number;     // прирост стоимости дома за месяц

  // Налоговые компоненты (при продаже)
  capitalGainsTax: number;      // налог на прирост капитала при продаже
  sellClosingCosts: number;     // расходы на продажу

  // Начальные расходы (только t=0)
  buyClosingCosts: number;      // расходы на покупку
  downPayment: number;          // первоначальный взнос
  depositPaid: number;          // залог за аренду
  agentFee: number;             // комиссия агента
}

export interface ScenarioTimeSeries {
  cashFlow: number[];           // CF_x[t]: ежемесячный out-of-pocket на жильё
  investContribution: number[]; // сколько инвестируется в портфель
  portfolioValue: number[];     // стоимость инвестпортфеля
  homeValue: number[];          // рыночная стоимость жилья (если есть)
  mortgageBalance: number[];    // остаток по ипотеке (0 для аренды и кэша)
  equity: number[];             // собственный капитал в недвижимости
  depositAsset: number[];       // возвратная доля залога, не доступная для платежей
  netWorth: number[];           // equity + portfolio + depositAsset
  sunkCosts: number[];          // накопительные невозвратные затраты
  
  // Детальная разбивка по месяцам для прозрачности
  breakdown: MonthlyBreakdown[];
}

export interface CrossoverPoint {
  year: number;    // дробный год (t / 12)
  winner: ScenarioId;
  loser: ScenarioId;
}

export interface FinalMetrics {
  finalNetWorth: Partial<Record<ScenarioId, number>>;
  totalSunk: Partial<Record<ScenarioId, number>>;
  loss: Partial<Record<ScenarioId, number>>;
  ranking: ScenarioId[];
  comparison?: Comparison; // §7
  crossovers: CrossoverPoint[];
}

export interface SimulationResult {
  horizonMonths: number;
  historyLength: number;
  availability: Record<ScenarioId, ScenarioAvailability>;
  housingBurden: Partial<Record<ScenarioId, number>>;
  requestedBudget: number;
  budgetBase: number;
  incomeLimited: boolean;
  effectiveInvestmentRate: number;
  scenarioList: Pick<Scenario, 'id' | 'kind' | 'name'>[];
  scenarios: Partial<Record<ScenarioId, ScenarioTimeSeries>>;
  metrics: FinalMetrics;
}
```

---

### 4.2. Объяснение периода

`PeriodSnapshot` описывает одну историю. Для конца периода `b` начальная граница `a` — предыдущий месяц, конец предыдущего полного года или `0` в накопительном режиме. Берём платежи **с `a+1` по `b` включительно** и остатки в `a` и `b`. Для неполного года показываем фактические месяцы. Дополнительная строка таблицы из-за остановки другой стратегии не сдвигает начало года. `t=0` — отдельная сделка: накопления, взнос или цена покупки, сборы, залог и комиссия агента, остаток портфеля, ликвидационное equity и возвратный залог. Месячного платежа и прироста за период в этой точке нет.

Влияние на капитал со знаком, до округления для вывода:

`NW[b] − NW[a] = Σ(доход портфеля + фактический взнос + вычет + коррекция округления) + (цена[b] − цена[a]) + (долг[a] − долг[b]) + (комиссия продажи[a] − комиссия продажи[b]) + (налог продажи[a] − налог продажи[b]) + (залог[b] − залог[a])`.

Уменьшение долга включает фактически списанные плановое тело и доплаты один раз. Прекращение налога при достижении срока освобождения увеличивает капитал. Залог уже учтён при старте. Коррекция — только фактическое ограничение `max(0, remaining)` из §5.10 при дефиците менее половины гроша, а не балансирующая разница. Платежи уже уменьшают взнос: расходы повторно из капитала не вычитать.

Фактические расходы за жильё `cashFlow = Σ платежей` положительны в рядах и CSV, в диаграмме выплат показаны со знаком минус. Категории невозвратных расходов периода в сумме дают `sunkCosts[b] − sunkCosts[a]`; в точке сделки показываются только стартовые сборы. Удерживаемая часть залога не добавляется в sunk.

До решения по `Net Cash Flow` сохраняется **только для справки** прежнее выражение: доход портфеля + изменение цены жилья + плановое тело + возвратная часть залога на полном горизонте − проценты − аренда − налог на недвижимость − страховка − HOA − обслуживание. Это смешанный показатель с неденежными изменениями, не сумма платежей, не изменение капитала и не взнос в портфель. В него исторически не входят PMI, досрочное тело и вычет. Этот условный возврат залога не входит повторно в капитал или реальные выплаты.

---

## 5. Базовая математика и алгоритм

### 5.1. Вспомогательные функции

**Аннуитетный платёж по ипотеке:**

```ts
function annuityPayment(loan: number, rateAnnual: number, termMonths: number): number {
  const r = rateAnnual / 12;
  const n = termMonths;
  if (r === 0) return loan / n;
  return loan * r / -Math.expm1(-n * Math.log1p(r));
}
```

**Рост стоимости жилья:**

```ts
homeValue[t] = price0 * (1 + homeAppreciationAnnual / 12) ** t;
```

**Общий годовой шаг аренды и CPI:** первые 12 платежей — базовые. Индексация с 13-го, 25-го, 37-го месяца и т.д. Дата сделки `t=0` не считается платежом. Это не сдвигает годовой вычет, границу освобождения от налога или смену ипотечной ставки.

```ts
const annualFactor = (rate, t) => (1 + rate) ** Math.floor((t - 1) / 12); // t >= 1
rent[t] = initialMonthlyRent * annualFactor(rentInflationAnnual, t);
```

**Кривая обслуживания (ремонтов):**

```ts
function maintenanceRate(ageYears: number, cfg: MaintenanceCurveConfig): number {
  // линейная интерполяция между точками; за пределами — крайние значения
}
```

**Эффективная доходность портфеля:**

```ts
R_after_tax = investmentReturnAnnualPreTax * (1 - taxRateInvestments) - taxDragTurnoverPct;
```

---

### 5.2. Расчёт базового бюджета (BudgetBase)

База едина и фиксируется на весь горизонт, даже если одна из стратегий позже остановилась. Автоматическая база — максимум обязательных месячных расходов только **включённых и доступных на старте** стратегий (§6), либо 0, если начать нельзя ни одну. Для Rent — исходная аренда и страховка; для владельцев — налог, HOA и обслуживание по исходной рыночной цене и возрасту 0, как при немедленном заселении. Для Mortgage добавить страховку, первый плановый платёж по выбранным типу и начальной ставке и PMI первого месяца. Временная аренда и добровольные доплаты базу не повышают, но входят в фактический платёж (§5.10).

```ts
requestedBudget = user.maxHousingBudget ?? automaticBudget;
budgetBase = Math.min(requestedBudget, user.monthlyNetIncome);
```

По умолчанию бюджет явный, включая допустимый 0. Изменение набора конкурентов не меняет его или историю прежних вариантов. Только при явном выборе «Авто» база зависит от состава сравнения. «Зафиксировать» записывает применённый `budgetBase` актуального расчёта без округления. До пересчёта действие недоступно. При ограничении доходом показывать обе суммы, не менять запрос. Нагрузка и доступность — разные показатели. Бюджет и чистая ставка берутся из результата.

---

### 5.3. Денежные потоки по сценариям

В `t=0` из накоплений вычитаются стартовые затраты (§6). У владельцев `sunk[0]` — расходы на покупку без самой цены и взноса; у арендатора — комиссия агента. Цена жилья для оценки обоих владельцев до роста равна `propertyPrice`. В каждом месяце `t≥1` инвестиции, покрытие дефицита и проверка остановки одинаковы по §5.10. В формулах ниже `monthlyPropertyTax`, `monthlyInsurance`, `monthlyHoa` и обслуживание учитывают индексацию и заселение (§5.5, §5.9).

#### 5.3.1. Ипотека (A)

**На шаге t:**

```ts
interest[t]  = mortgageBalance[t-1] * rateAnnual / 12;
principal[t] = min(mortgageBalance[t-1], scheduledPrincipal);
extraPrincipal[t] = min(mortgageBalance[t-1] - principal[t], requestedExtra);
PMT = principal[t] + interest[t];
mortgageBalance[t] = mortgageBalance[t-1] - principal[t] - extraPrincipal[t];
```

Плановое тело — фиксированная часть (§5.6) или неотрицательная разница аннуитета и процентов; в последний договорный месяц — весь остаток. `requestedExtra` складывается из:

- `extraMonthlyPrincipal`,
- сумм из `lumpSumPrepayments`, попадающих в месяц `t`.

Если остаток после планового или досрочного погашения равен нулю с точностью до гроша, закрыть его этим платежом. В следующем месяце не должно быть даже дробного остатка. Обычные платежи и проценты не округляются каждый месяц.

**Out‑of‑pocket:**

```ts
propertyTaxYear = propertyTaxMode === 'perSqm'
  ? propertyTaxPerSqmYear * sizeSqm
  : (propertyTaxPctOfPrice ?? 0) * propertyPrice;
maintenanceCost[t] = homeValue[t] * maintenanceRate(ageYears, cfg) / 12;

CF_mortgage[t] = PMT + extraPrincipal[t] + pmiPaid[t] + rentDuringDelay[t]
  + monthlyPropertyTax + monthlyInsurance + monthlyHoa + maintenanceCost[t];
```

PMI — §5.4, возврат налога по процентам в портфель — §5.7. Страховка собственника продолжает начисляться после закрытия кредита.

**Equity и Net Worth (с налогом на прирост капитала):**

```ts
// Equity = ликвидационная стоимость (сколько получим при продаже)
function calculateEquity(homeValue, mortgageBalance, purchasePrice, yearsElapsed, tax, sellClosingCostsPct) {
  const grossProceeds = homeValue * (1 - sellClosingCostsPct);
  
  // Modelled tax on positive gains before the exemption
  let capitalGainsTax = 0;
  if (yearsElapsed < tax.capitalGainsExemptionAfterYears) {
    const taxableGain = Math.max(0, grossProceeds - purchasePrice);
    capitalGainsTax = taxableGain * tax.capitalGainsTaxRate;
  }
  
  return grossProceeds - mortgageBalance - capitalGainsTax;
}

equity[t] = calculateEquity(homeValue[t], mortgageBalance[t], purchasePrice, t/12, tax, sellClosingCostsPct);
netWorth[t] = equity[t] + portfolio[t];
```

**Невозвратные затраты (sunk):**

Проценты и эксплуатация:

```ts
sunkIncrement[t] = CF_mortgage[t] - principal[t] - extraPrincipal[t];

sunk[t] = sunk[t-1] + sunkIncrement[t];
```

---

#### 5.3.2. Аренда (B)

**Out‑of‑pocket:**

```ts
CF_rent[t] = rent[t] + renterInsuranceYear / 12;
```

В `t = 0`:

```ts
deposit = rent[0] * rentDepositMonths;
agentFee = rent[0] * rentAgentFeeMonths;

depositAsset[0] = deposit * depositReturnRate;
portfolio[0] = initialSavings - deposit - agentFee;
```

**Net Worth:**

Возвратная часть залога уже является активом с `t=0` и не меняется до конца оплаченной истории. Она не приносит дохода и не зачисляется повторно в капитал.

```ts
depositAsset[t] = depositAsset[0];
netWorth[t] = portfolio[t] + depositAsset[t];
```

**Sunk costs:**

```ts
sunkIncrement[t] = rent[t] + renterInsuranceYear / 12;
sunk[t] = sunk[t-1] + sunkIncrement[t];
```

---

#### 5.3.3. Покупка за кэш (C)

**Входные данные:**

```ts
priceCash = propertyPrice * (1 - cashDiscountPct);
buyClosing = priceCash * buyClosingCostsPct;
totalCashOut = priceCash + buyClosing;
```

Если не хватает накоплений с точностью до гроша (§6), сценарий помечается как «недоступен».

**Out‑of‑pocket:**

```ts
// Owner Insurance не входит: страховка требуется банком только при ипотеке (§5.9)
CF_cash[t] = monthlyPropertyTax + monthlyHoa + maintenanceCost[t] + rentDuringDelay[t];
```

**Инвестиции:**

В `t = 0`:

```ts
portfolio[0] = initialSavings - totalCashOut;
```

**Net Worth (с налогом на прирост капитала):**

```ts
// priceCash — цена покупки со скидкой (cost basis для налога)
equity[t] = calculateEquity(homeValue[t], 0, priceCash, t/12, tax, sellClosingCostsPct);
netWorth[t] = equity[t] + portfolio[t];
```

**Sunk costs:**

```ts
sunkIncrement[t] = CF_cash[t];

sunk[t] = sunk[t-1] + sunkIncrement[t];
```

---

## 5.4. PMI (Private Mortgage Insurance)

Поддержка страхования ипотеки при высоком LTV (низком первоначальном взносе):

Сравнивать долг **на начало** месяца с порогом, вычисленным по стоимости жилья **на конец** этого месяца, в грошах. Равенство не влечёт списания. То же правило для PMI в автоматическом бюджете.

```ts
pmiPaid = pmiEnabled && cents(mortgageBalance[t-1]) > cents(homeValue[t] * pmiCancelLtvThreshold)
  ? mortgageBalance[t-1] * pmiRateAnnual / 12 : 0;
```

**Глобальная совместимость:**
- США: PMI обязателен при взносе < 20%, ставка 0.5-1.5%
- Европа/Польша: редко используется, по умолчанию отключен

---

## 5.5. CPI Inflation для расходов владельца

Применение инфляции (`cpiAnnual`) к регулярным расходам:

**Формула:**

```ts
const cpiMultiplier = annualFactor(cpiAnnual, t);

monthlyPropertyTax = (basePropertyTaxYear * cpiMultiplier) / 12;
monthlyInsurance = (baseOwnerInsuranceYear * cpiMultiplier) / 12;
monthlyHoa = t > moveInDelayMonths ? baseHoaMonthly * cpiMultiplier : 0;
```

Отсчёт от сделки, а не от заселения. Налог и страховка собственника индексируются и до заселения; HOA при заселении сразу берётся с индексом текущего года. Страховка арендатора остаётся фиксированной, обслуживание зависит от возраста и стоимости жилья.

---

## 5.6. Дифференцированный (линейный) платёж

Альтернатива аннуитетному платежу — тело кредита фиксировано, проценты уменьшаются:

**Формула:**

```ts
// Linear payment
const fixedPrincipal = loanAmount / termMonths;
const interest = currentBalance * rateAnnual / 12;
const payment = fixedPrincipal + interest;
```

**Сравнение:**
- Аннуитетный: равные платежи, больше процентов в начале
- Линейный: убывающие платежи, меньше общих процентов, но выше начальная нагрузка

---

## 5.7. Налоговый вычет по ипотечным процентам

Tax deduction — возврат части уплаченных процентов:

**Логика:**

```ts
// Накапливаем проценты за год
yearlyInterestAccumulator += interest;

// В конце года рассчитываем вычет
if (mortgageInterestDeductionEnabled && t % 12 === 0) {
  const deductibleInterest = mortgageInterestDeductionCapYear 
    ? Math.min(yearlyInterestAccumulator, mortgageInterestDeductionCapYear)
    : yearlyInterestAccumulator;
  interestDeduction = deductibleInterest * mortgageInterestDeductionRate;
  // Добавляется к портфелю как бонус
}
```

**Глобальная совместимость:**
- США: вычет по ставке marginal tax rate (22-37%), cap на mortgage до $750k
- Нидерланды: полный вычет (hypotheekrenteaftrek)
- Польша: ограниченно применимо, по умолчанию отключен

---

## 5.8. Льготные ипотечные программы (Introductory Rate)

Поддержка программ типа «Безопасный кредит 2%» (BK2%) или «Кредит на старт»:

**Логика:**

```ts
// Определяем начальную ставку
const initialRate = (introductoryTermYears && introductoryTermYears > 0 && introductoryRate !== undefined)
  ? introductoryRate
  : mortgageRateNominal;

// Начальный платёж по льготной ставке
let currentPmt = annuityPayment(loanAmount, initialRate, mortgageTermYears * 12);

// При переходе с льготной на обычную ставку (t = introductoryTermYears * 12 + 1)
if (t === (introductoryTermYears * 12) + 1) {
  currentRate = mortgageRateNominal;
  const remainingMonths = (mortgageTermYears * 12) - (t - 1);
  currentPmt = annuityPayment(currentBalance, currentRate, remainingMonths);
}
```

**Пример:**
- Цена: 900 000 PLN, Взнос: 20%, Кредит: 720 000 PLN
- Льготная ставка: 2% на 10 лет → платёж ~2 650 PLN/мес
- Обычная ставка: 6.5% после 10 лет → платёж ~4 100 PLN/мес

Пример пересчёта PMT выше относится к аннуитету. При линейном платеже (§5.6) ставка меняется в том же месяце, плановое тело остаётся фиксированным.

---

## 5.9. Задержка заселения (Move-in Delay)

Учёт периода между сделкой и фактическим заселением. Базовый случай — **новостройка**: до заселения HOA и обслуживание покрывает застройщик. Моделируются только две даты: сделка (t = 0) и заселение (прекращается аренда). Вариант «HOA с даты сделки» отклонён (2025-12-09).

**Параметр:** `moveInDelayMonths` (0-24 месяцев)

**Логика распределения расходов:**

| Расход | До заселения (t ≤ delay) | После заселения (t > delay) |
|--------|--------------------------|------------------------------|
| Ипотека | ✅ платится | ✅ платится |
| Налог на недвижимость | ✅ платится | ✅ платится |
| Owner Insurance | ✅ платится (только Mortgage) | ✅ платится (только Mortgage) |
| HOA | ❌ отложен | ✅ платится |
| Maintenance | ❌ отложен | ✅ платится |
| Аренда (temp) | ✅ платится | ❌ прекращается |

**Код:**

```ts
// В calculateOwnershipCosts:
const isMovedIn = t > moveInDelayMonths;
const monthlyHoa = isMovedIn ? baseHoaMonthly * cpiMultiplier : 0;
const maintenanceCost = isMovedIn ? homeValue * maintenanceRate(t / 12, maintenance) / 12 : 0;

rentDuringDelay[t] = t <= moveInDelayMonths
  ? temporaryRent.initialMonthlyRent * annualFactor(temporaryRent.rentInflationAnnual, t) : 0;
```

**Особенности:**
- Owner Insurance применяется **только к Mortgage** (банковское требование)
- Cash сценарий не включает Owner Insurance (страховка необязательна без ипотеки). Отклонены: страховка в обоих сценариях и галочка «Include owner insurance» для Cash
- До заселения Mortgage и Cash платят общую временную аренду с собственной суммой и индексацией с месяца 13, независимо от наличия, условий и порядка Rent. При задержке 24 месяца последняя временная аренда — в месяце 24, с месяца 25 вместо неё HOA и обслуживание. При задержке 12 месяцев повышения временной аренды нет.
- Временная аренда входит в платёж и sunk costs, но не повышает общий бюджет. Выключение самостоятельной стратегии Rent не отменяет этот расход; страховка арендатора и новый депозит владельцам не добавляются.

---

## 5.10. Дефицитное расходование (Deficit Spending)

Отрицательный **взнос** — снятие с портфеля, но отрицательный **портфель** запрещён. Для каждой стратегии отдельно берётся её `investmentDiscipline` (для Mortgage и Cash по умолчанию 1). Неинвестированная часть профицита в капитал не входит.

```ts
const surplus = BudgetBase - cashFlow;
let contribution;
if (surplus >= 0) {
  contribution = surplus * investmentDiscipline;
} else {
  contribution = surplus; // Полный дефицит снимается с портфеля
}

available = portfolio[t-1] * (1 + R_after_tax / 12);
missing = max(0, -contribution - available);
```

Если денег не хватает с точностью до гроша, остановить только эту стратегию **до записи** месяца `t` (нумерация с 1), показать номер и нехватку. Залог, недвижимость и будущие вычеты не оплачивают этот платёж. Иначе записать `max(0, available + contribution)` плюс положенный вычет в конце оплаченного месяца (§5.7). Ровно нулевой остаток допустим. Запрошенные досрочные платежи обязательны для выбранной траектории, но ограничены остатком кредита. Нет автоматического кредита, пополнения сверх бюджета или возобновления после остановки.

---

## 6. Учёт дохода от работы и доступности сценариев

На старте сравниваем накопления с требуемой суммой: Mortgage — взнос + расходы покупки, Rent — весь залог + агент, Cash — цена со скидкой + расходы покупки от этой цены. Равенство допустимо. Недостаток средств — не ошибка ввода: не запускать только эту стратегию. В соответствующей секции настроек показать причину, требуемую сумму, сколько не хватает и какие параметры изменить. При остановке позже показать месяц и недостающую сумму там же. Доход ограничивает только общий бюджет (§5.2); превышение месячного дохода не исключает оплату из портфеля. Нагрузка — §11.2.

---

## 7. Финальные метрики и точки пересечения

Только для дошедших до `N`:

```ts
finalNetWorth[id] = scenarios[id].netWorth[N];
totalSunk[id] = scenarios[id].sunkCosts[N];
```

`ranking` упорядочивает завершённые стратегии по итоговому капиталу, включая нулевой и отрицательный. При равенстве сохраняется порядок ввода. При менее чем двух нет `comparison`; при равенстве лучших — ничья без единоличного победителя. Иначе показать лидера, отрыв от ближайших соперников и их названия. `loss` — отдельное снижение капитала относительно **исходных накоплений до сделки**, только если оно есть. Убыточная стратегия остаётся в рейтинге; минимальный убыток не называть прибылью.

Суммы сравниваются с точностью до 0,01 PLN без округления рядов на каждом шаге. При сравнении и выводе половина гроша округляется от нуля, с поправкой на вычислительный шум до 0,00000001 PLN. Для `crossovers` учитывать смену знака разницы оценок в грошах на общем участке двух историй; равенство само по себе не обгон. После ничьей сравнить с последним строгим лидером. Сохранять все смены по возрастанию `t / 12`, включая предшествующие остановке.

---

## 8. UX / UI (лендинг)

**Принцип:** минимум отдельных блоков и сущностей, детали скрыты до раскрытия; при выборе решения — самое простое (объединять, а не добавлять блоки). Без UX-вложенности: никаких кнопок внутри тултипов и лишних expand — детализация появляется по клику. Все поля вводятся единым `Input` (слайдеры отклонены); доли 0–1 вводятся в процентах 0–100. Отдельной секции Taxes нет: налоговые поля разнесены по тематическим секциям.

### 8.1. Per-Section Advanced Toggles

Каждая секция имеет собственный переключатель "More/Less" для показа дополнительных параметров:

| Секция | Basic | Advanced (More) |
|--------|-------|-----------------|
| Profile | Savings, Income, Horizon, Monthly Budget / Auto | — |
| Общие допущения | Investment Return, Home Appreciation | Investment Tax, Tax Drag, CPI, Property Tax, Capital Gains Tax, Tax Exemption, Interest Tax Deduction |
| Объект | Название, Price, Buy Costs, Size, HOA, Move-in Delay | Location, Sell Costs, Maintenance |
| Mortgage | Объект, Down Payment, Term, Interest Rate | Payment Type, Extra Payment, Prepayments, Intro Period, Intro Rate, PMI, Property Insurance |
| Rent | Rent, Rent Growth | Deposit, Agent Fee, Deposit Return, Renter Insurance |
| Cash | Объект, Cash Discount | — |

Toggle располагается **внизу секции** (после basic полей), что обеспечивает интуитивный UX — контент раскрывается сразу под кнопкой.

У каждого варианта — своё название и Investment Discipline. Показывать поля покупки только при наличии покупателя, вычета — для ипотеки, временной аренды — при задержке. Скидка только для Cash (0 без скидки). Редактирование рыночных предположений и налоговых правил общее.

### 8.2. Блоки интерфейса

1. **Hero**: краткое объяснение задачи и призыв к действию.
   - Заголовок: "Housing comparison"
   - Подзаголовок: "Compare housing options with one monthly budget"
   - **Кнопка "How it works"** (справа):
     - При клике открывается модальное окно с подробной методологией
     - Полноэкранный оверлей с закрытием по клику вне окна
     - **Simulation Details** (синий блок сверху):
       - Объяснение BudgetBase концепции
       - Применённый бюджет и доходность после налога и издержек оборота (§5.1–5.2). Различать автоматический и явный бюджет, реальную оплату, вклад с учётом дисциплины, вычет и неденежные изменения
     - Содержит все разделы методологии: Budget-Based Comparison, Net Worth Calculation, Cash Flow Components, Investment Growth

2. **Input panel** (слева, sticky):
   - Секции по §8.1, дополнительные поля под **"More/Less"**
   - Toggle внизу секции — контент раскрывается сразу под кнопкой
   - Все поля с tooltips (иконка вопроса в кружке)
   - **Debounce 300ms** после корректного ввода (§3.1). До пересчёта предыдущие значения помечены явно.
   - Валидация с цветовыми индикаторами:
     - Housing burden: green < 30%, yellow 30–<40%, red ≥ 40%; без дохода `N/A`
   - Предупреждения §6 у каждого предложения видны и при закрытом More. Из них можно перейти к накоплениям и к цене связанного объекта или залогу конкретной аренды при нехватке на старте, к бюджету при остановке. Ограничение бюджета — в Profile.
   - Reset с подтверждением и отменой возвращает нейтральный старт (§10) и удаляет только сохранённый ввод калькулятора. Тема не меняется.

   Переключатель темы Dark/Light — в правом верхнем углу страницы; выбор хранится в localStorage, по умолчанию берётся системная тема. Тултипы графиков следуют теме (исключение — нативный `<title>` маркеров пересечения, п. 4).

3. **Comparison Breakdown с Winner Badge** (справа, объединенный блок):
   - **Winner Badge** (сверху, цветной блок):
     - Сравнение по §7; не показывать победу, если сравнение невозможно, ничья или у всех убыток
     - Убыток относительно начальных накоплений и его размер показывать для каждой завершённой стратегии с убытком, в том числе при единственной стратегии
     - Цветовой фон соответствует победившему сценарию
   - **Компактная таблица с Net Worth** в порядке сценариев:
     - В свёрнутом виде (по умолчанию):
       - Заголовки — различимые названия вариантов (с трофеем у победителя)
       - Строка Net Worth с крупными значениями (24px)
       - Winner выделен цветной подчёркиванием колонки
     - **Expandable detailed breakdown** (кнопка "Show detailed breakdown" внизу):
       - Плавное разъезжание таблицы (0.4s animation)
       - Строки компонентов: Home Equity, Investment Portfolio, Recoverable Deposit, Total Sunk Costs
       - Net Worth уменьшается до 18px и становится итоговой строкой (не дублируется строкой Total)
       - При недостатке места — горизонтальная прокрутка
     - Total Sunk Costs — справочная строка, в сумму Net Worth не входит (Net Worth = Equity + Portfolio + Deposit)
     - Initial monthly payment в таблице не показывается (отклонено: нет ценности для пользователя)
     - Сравнение — одна общая таблица, не отдельные карточки сценариев

4. **Timeline Analysis** (справа, единый блок): нет историй — нет графиков и экспорта. Для отсутствующих месяцев — пропуски, а не нули. Длина определяется самой длинной историей. Годовой режим сохраняет последнюю оплаченную точку неполного года с явным указанием месяца.
   - **Заголовок с переключателем Years/Months**:
     - Тумблер в правом верхнем углу
     - Применяется ко всем графикам и таблице одновременно
   - **Line chart Net Worth vs Time** (Wealth Race):
     - **Маркеры всех пересечений** (`crossovers`, §7): пунктирная вертикальная линия + маркер ⇄ у верхней границы графика, без текста на графике; близкие маркеры смещаются по вертикали
     - Совпадающие по месяцу обгоны объединять в один маркер со списком всех пар. Цвет — по ID первого обгоняющего варианта месяца.
     - Подробности («Month 54: Mortgage overtakes Rent», точный месяц) — в нативном SVG `<title>` при наведении. Выбран ради простоты; компромисс: такой тултип не следует тёмной теме и появляется с задержкой браузера
     - Маркеры корректно масштабируются при переключении на месяцы
   - **Area chart Sunk Costs** по сценариям
   - **Yearly/Monthly Breakdown Table** (детальная таблица):
     - Колонки: `Period` (Start / Year / Month), затем `NetWorth` и `Sunk` по списку сценариев
     - Заголовок таблицы: "Yearly Breakdown" или "Monthly Breakdown"
     - **Подсказки при наведении и фокусе** — показывают разбивку:
       - Net Worth: разбивка на Equity, Portfolio, компоненты каждого
       - Sunk: все фактические категории за период, включая PMI и временную аренду, при старте — комиссии
       - Секция "Changes This Period" — подписанные составляющие и итог Δ за период (§4.2)
     - **Кнопка Export to CSV** (справа в заголовке)

5. **Scenario Deep Dive** (модальное окно):
   - Каждый клик по заголовку сценария с историей в Comparison Breakdown открывает именно его, начиная с первого периода. Для прерванного сценария явно указывать границу расчёта, не называть последний известный капитал итоговым, не считать остановку возвратом залога. Если доступен только старт, не строить интервалы. Закрытие сбрасывает выбор. Клик по столбцу выбирает период по его индексу в данных графика.
   - Код окна загружается при первом запросе. Пока он загружается, показывать статус; при сбое загрузки остальные функции калькулятора остаются доступны. Если за время загрузки расчёт сменился, не открывать детализацию старого результата.
   - **Переключатель сценариев** в шапке (только стратегии с историей)
   - **Summary Cards** (4 карточки):
     - Final Net Worth, Home Equity (для аренды — Recoverable Deposit), Portfolio, Total Sunk
     - Цвета соответствуют сценарию
   - **Cashflow & Capital Chart** (интерактивный график):
     - **Переключатели режимов**:
       - Per Period / Cumulative — показ значений за период или нарастающим итогом
       - Yearly / Monthly — гранулярность отображения
     - **ComposedChart** (Bar + Line):
       - Общий выбор Net Worth / Cash Flow для графика и разбивки. Столбцы одной группы складываются в значение сплошной линии: изменение капитала либо отток за жильё. Отрицательные составляющие идут вниз, положительные — вверх. Период и суммы одинаковы на всех уровнях.
       - В режиме выплат отдельно обозначить справочный `Net Cash Flow` как показатель с неденежными изменениями (§4.2), не как остаток денег.
     - **Выбор**: по столбцу или списку периодов (в том числе при нуле). Переключение стратегии и гранулярности начинает с первого периода, смена режима накопления или типа разбивки сохраняет месяц окончания.
     - **Подсветка**: выбранный период выделяется рамкой
   - **Period Breakdown** (под графиком):
     - Заголовок с названием периода ("Year 5" / "Month 12")
     - **Переключатель режима**: Net Worth / Cash Flow общий с графиком
     - **Мини-waterfall chart**: визуализация компонентов изменения
       - **Net Worth режим**: показывает компоненты изменения чистой стоимости
         - Составляющие по §4.2 → Δ Net Worth. Начальный и конечный капитал доступны для сверки.
         - Contribution = BudgetBase − CF_x с учётом дисциплины (§5.10): положительный = добавление в портфель, отрицательный = расходы превысили бюджет
         - Инвариант: расхождение суммы компонентов с Δ Net Worth за период не превышает 0,01 PLN до форматирования.
         - Per Period: начало = 0, показывает только изменения за период
         - Cumulative: начало = startNetWorth, показывает накопленные значения
       - **Cash Flow режим**: показывает детализацию денежных потоков
         - Реальные выплаты: плановое и досрочное тело, проценты, PMI, постоянная или временная аренда, налог, страховка, HOA, обслуживание. Итог — отток за жильё. Взнос в портфель, вычет и переоценка активов не являются платежами за жильё.
       - **Connection lines**: соединительные линии между барами показывают поток значений
         - Линия идёт от конца предыдущего бара к началу текущего
         - Для доходов: линия от верха предыдущего бара
         - Для расходов: линия от низа предыдущего бара (каскад вычитаний)
         - Первый бар не имеет линии слева
         - Итоговый бар total имеет линию от предыдущего компонента; бар End Net Worth (Cumulative) — без линии
       - **Подписи**: полные названия компонентов отображаются в несколько строк при необходимости
     - **Двухуровневая система детализации расчётов**:
       - **Уровень 1 - Tooltip** (при наведении на компонент waterfall):
         - Заголовок с названием компонента
         - Краткое описание компонента
         - Абстрактная формула расчёта (без подстановки значений)
         - Итоговое значение компонента
       - **Уровень 2 - Detail Panel** (при клике на компонент waterfall):
         - Клик на любой бар waterfall показывает детализацию под графиком
         - Выбранный бар подсвечивается синей рамкой
         - **Для compound расчётов** — таблица с помесячной детализацией:
           - Investment Gain: начальный и конечный портфель, доходность в формуле, взнос, вычет, поправка и результат
           - Home Appreciation: начальная и конечная стоимость, прирост или снижение
           - Interest и погашение: начальный и конечный долг, применённая ставка, платёж, проценты, плановое и дополнительное тело
           - Maintenance: стоимость на конец месяца, применённая ставка и расход
           - Заголовок с формулой и итоговой суммой
         - **Для прочих расчётов** — описание, формула и реальные остатки или помесячные суммы. Не умножать исходную цену на весь период при индексации, задержке и смене ставок.
         - Повторный клик на тот же бар скрывает детализацию
         - Данные берутся напрямую из `scenario.breakdown[]` (единый источник правды), а не восстанавливаются из `input`
         - Отклонено: тултипы без формул — без формул пользователь не может проверить расчёт
     - Отдельной легенды нет: подписи под колонками со значениями, waterfall на всю ширину
     - Итоговые показатели: Δ Net Worth, платежи за жильё и фактический взнос. Справочный показатель — §4.2.
     - Отклонено: waterfall в hover-тултипе графика и слайдер выбора периода (выбор — клик по столбцу)
   - **Parameters Used** (справочная секция):
     - Показывает основные входные параметры, применённый бюджет и доходность после налогов и издержек
     - Включая дисциплину стратегии, оборотные издержки, вводную ставку и срок при наличии, условия индексации и фактически применимые расходы.

### 8.3. Дополнительные UX фичи

1. **Tooltips**: все поля с иконкой (?) и полными информативными пояснениями
   - Структура: Что это + откуда берется + как влияет на расчеты
   - Типичные значения где применимо (для контекста)
   - Емко и по делу, без разночтений
   - Иконка — отдельная именованная кнопка. Подсказка появляется при наведении, фокусе или нажатии и закрывается по Escape или уходу фокуса. Портал удерживает подсказку в пределах экрана.
2. **Компактная форма**: 
   - Короткие labels (макс 15-20 символов), детали в tooltips
   - Уменьшенные отступы (gap-3 вместо gap-4)
   - Мелкие параметры в grid-cols-2
   - Единообразный Input компонент для всех полей
   - Эффективное использование пространства
3. **Enhanced Interactive Tooltips в таблицах**:
   - Hover на значения в Yearly/Monthly Breakdown показывает полную разбивку компонентов
   - Секционная структура: Net Worth Components, Home Equity Breakdown, Changes This Period
   - Для Sunk Costs: This Period Sunk (разбивка по категориям) + Cumulative Total
   - Цветовое кодирование: негативные значения красным
   - Автоматически скрываются при скролле
   - Позиционируются с учётом границ экрана
4. **Плавные анимации**:
   - Раскрытие breakdown: 0.4s cubic-bezier с синхронизацией размера шрифта
   - Slide-down анимация для новых элементов
   - Transition на все интерактивные элементы
5. **Модальные окна**:
   - Methodology из Hero и Scenario Deep Dive из Comparison Breakdown — именованные диалоги
   - Полноэкранный затемненный оверлей
   - Фокус при открытии внутри диалога, фон недоступен для Tab; при закрытии фокус возвращается к открывшей кнопке
   - Закрытие по Escape, по клику вне окна или на крестик
   - Sticky заголовок при скролле
6. **Time Unit Toggle**:
   - Переключатель Years/Months применяется глобально к Timeline Analysis
   - Синхронное обновление графиков и таблицы
   - Маркеры пересечений корректно масштабируются
7. **Responsive**: адаптивная версия для мобильных устройств
8. **Debounce**: пересчет с задержкой 300ms для плавности работы

---

## 9. Техническая архитектура

Стек, модули и потоки данных описаны в [ARCHITECTURE.md](ARCHITECTURE.md). Единый результат `engine.ts` определяет доступность, бюджет, нагрузку, доходность и сравнение. Интерфейс и CSV не пересчитывают эти показатели.

Публичная страница — та же статическая сборка клиента, без сервера расчётов и без отправки ввода. Локальная разработка и предпросмотр открываются от корня `/`. Сборка без параметров использует относительные пути к файлам, поэтому одна `dist` открывается и в корне сайта, и во вложенном каталоге. Явный префикс задаётся только на время сборки аргументом `--base` или переменной `PAGES_BASE` и формулы не меняет.

Изменения в публичной ветке `main` требуют успешной проверки CI. Push в `main` публикует сборку того же коммита на GitHub Pages только после проверки зависимостей, тестов, lint и сборки. Запуски для pull request и других веток ничего не публикуют. Ручной запуск из `main` выполняет те же проверки перед повторной выкладкой.

Внизу страницы указана лицензия GNU GPL v3 без гарантии. Опубликованная сборка ссылается на исходники именно того коммита, из которого она собрана, и на уведомления о лицензиях зависимостей. В репозитории и сборке — только демонстрационный ввод. Состояние публикации — в [WORKFLOW_STATE.md](WORKFLOW_STATE.md#release-status).

Ключевая функция:

```ts
export function runSimulation(input: SimulationInput): SimulationResult { /* ... */ }
```

---

## 10. Пресеты для Польши / Варшавы

`POLAND_DEFAULTS` в `src/config/defaults.ts` — нейтральный `SimulationInput` для старта и сброса. Старый личный `poland.ts` не загружается и не перезаписывается. Перенос прежнего формата сохраняет варианты и их условия, связывает владельцев с одним объектом, однократно копирует сумму и рост Rent в `temporaryRent`. Автоматического переноса личных данных нет.

- Серверного Save нет и финансовых значений в URL нет. Локальная разработка и публичная страница используют один путь: `localStorage` этого браузера, без сети, файла профиля и шифрования.
- По умолчанию корректный ввод запоминается между визитами. Ключ калькулятора стабилен и не содержит номер версии приложения; версия лежит в конверте `{ version, input }`. Прежний объект без конверта и старый формат переносятся существующим `migrateInput`: сохраняются пережившие поля, порядок, связи с объектами, режим бюджета (явная сумма, включая 0, или «Авто») и отключение варианта. Запись новой формы — только после структурной и финансовой проверки. Неизвестная более новая версия, повреждённый JSON и данные, не прошедшие проверку, не перезаписываются. Пользователь видит объяснение, форма остаётся пригодной на нейтральном вводе в памяти, а удалить такую запись можно явным сбросом или выключением запоминания.
- У формы на английском: переключатель «Remember on this device» и статус. «Saved in this browser» показывается только когда запись действительно есть. Выключение удаляет сохранённый ввод, не записывает текущие несохранённые правки и оставляет форму в памяти; сам выбор сохраняется отдельно и не включается обратно сбросом. Сброс — отдельное действие с подтверждением, отменой и отменой уже выполненного сброса. Он возвращает демопару и удаляет только ключ ввода. Тема и чужие ключи этого origin не трогаются. Сразу после открытия и сразу после сброса демоданные сами не записываются. Некорректный или неполный черновик не записывается и не затирает последнюю успешную копию; для уже корректной правки не нужно ждать паузу пересчёта. Отложенная запись отменяется при сбросе и выключении, чтобы не вернуть удалённые данные.
- Если хранилище недоступно, бросает исключение, переполнено или не удаляет ключ, калькулятор остаётся рабочим в памяти и не сообщает об успехе. Недоступное хранилище не роняет чтение темы и не стирает её.
- Данные ограничены одним origin: схема, домен и порт. Они не синхронизируются между устройствами и браузерами и не являются учётной записью. Другая страница того же origin в этом профиле может их прочитать. Новый адрес публикации сам старые записи не переносит.
- Глобальные функции, нехарактерные для PL, по умолчанию выключены: `pmiEnabled: false`, `mortgageInterestDeductionEnabled: false`. Движок не зависит от страны; любая страна задаётся входными данными.
- `ownerInsuranceYear` хранится в ипотечном предложении, `moveInDelayMonths` — в объекте.
- Параметры расчёта редактируются в форме; `countryCode` — метка рынка, не переключатель формул.

---

## 11. Критические багфиксы

### 11.1. Закрытие ипотеки

По §5.3.1 в каждом оплаченном месяце `balanceStart − balanceEnd = principalPaid + extraPrincipal`. После выплаты кредита плановый платёж, тело, проценты, доплата и PMI равны нулю. Остальные расходы владельца сохраняются.

### 11.2. Validation: Housing Burden

Индикаторы вариантов используют первое фактическое ежемесячное списание `cashFlow[1] / monthlyNetIncome × 100%`, а не момент сделки. При нулевом доходе или отсутствии первого оплаченного месяца показать `N/A`. Пороги — §8.2. Это не фильтр доступности (§6).

### 11.3. Performance: Debounce

Пауза 300 мс применяется только к корректному вводу по правилам §3.1.

---

## 12. Автотесты

`npm test` запускает Vitest. Тесты используют независимый [синтетический пример](src/logic/testInput.ts), а не профиль из `poland.ts`.

- [Движок](src/logic/engine.test.ts) и [контрольные расчёты](src/logic/finance.test.ts): платежи, смена ставки, налоги, страхование, заселение, доступность, бюджет, остановка, сравнения и границы истории.
- [Настраиваемое сравнение](src/logic/scenarios.test.ts): новый и перенесённый ввод, независимые расчёты по ID при смене порядка и состава, фиксация Auto, скрытые параметры, несколько объектов, пересечения однотипных вариантов, CSV.
- [Срезы и каскадная диаграмма](src/logic/periods.test.ts): сведение Δ капитала с остатками, реальных выплат и невозвратных затрат с месячными рядами, знаки, освобождение от налога, залог и неполный год.
- [Проверка ввода и подсказок](src/logic/validation.test.ts): границы, пустые и неконечные числа, допустимые нули, ипотечная страховка.
- [Интерфейс в jsdom](src/App.test.tsx): действия с вариантами и объектами, сброс, легенда, переходы к полям, порядок и проверка ввода, причины недоступности, ограничение доходом, ноль, убытки, ничьи, неполные ряды, выбор стратегии и периода в Recharts, накопительные таблицы, годовые подсказки и ставки. Это не визуальная проверка в браузере.
- [Память браузера](src/config/browserStore.test.ts) и [повторный визит в jsdom](src/App.persistence.test.tsx): конверт и перенос старого ввода, несколько вариантов и объектов, отказ от запоминания, сброс без темы, битые и более новые данные без перезаписи, некорректный черновик, переполнение и недоступное хранилище. Это не проверка двух настоящих профилей браузера.

---

## 13. Экспорт данных (CSV)

### 13.1. Функция экспорта

`exportToCSV(result)` выгружает месяцы `0..historyLength−1` с годом и месяцем внутри года. По порядку вариантов — группы колонок с ID и именем: капитал, платёж, невозвратные расходы, долг для ипотек и стоимость конкретного жилья для каждого владельца. Недоступные значения и суммы после остановки — пустые поля, фактические нули — `0.00`. Без историй остаётся только заголовок.

### 13.2. Download helper

```ts
function downloadCSV(csvContent: string, filename: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
```

---

## 14. Мини‑чеклист реализации

✅ = Реализовано, 🔄 = В процессе, ⏳ = Запланировано

- ✅ Реализовать `runSimulation`
- ✅ Упорядоченные предложения и объекты по ID, фиксированный бюджет или Auto, независимая временная аренда
- ✅ Хранение и миграции настроек в браузере (§10)
- ✅ Покрыть юнит‑тестами (§12):
  - ✅ простые кейсы с нулевой инфляцией
  - ✅ кейсы с выплатой ипотеки
  - ✅ точки пересечения (crossovers)
  - ✅ покрытие дефицита из портфеля и остановка без заимствований
  - ✅ индексация аренды, включая временную у обоих владельцев, и CPI после каждых 12 платежей
  - ✅ налог на прирост капитала при ранней продаже
  - ✅ льготная ипотечная ставка
- ✅ Подключить UI и графики
- ✅ **Bugfixes**:
  - ✅ досрочные платежи до, в месяц и после закрытия
  - ✅ Debounce на inputs (300ms)
- ✅ **Улучшения логики расчётов**:
  - ✅ единый бюджет, доступность на старте и при ежемесячной оплате
  - ✅ Налог на прирост капитала (Capital Gains Tax)
  - ✅ Льготные ипотечные программы (Introductory Rate)
  - ✅ Годовой шаг инфляции аренды и CPI с месяца 13
  - ✅ PMI (Private Mortgage Insurance) не списывается при LTV ≤ порога
  - ✅ CPI Inflation для расходов владельца (налоги, HOA, страховка)
  - ✅ Дифференцированный (линейный) платёж как альтернатива аннуитетному
  - ✅ Налоговый вычет по ипотечным процентам (Tax Deduction)
  - ✅ Задержка заселения (Move-in Delay); Owner Insurance только для Mortgage
- ✅ **UX improvements**:
  - ✅ Переключатель темы Dark/Light
  - ✅ Нейтральный старт и сброс без серверного Save
  - ✅ Hero секция с модальной методологией
  - ✅ сравнение завершённых стратегий, ничьи и абсолютные убытки
  - ✅ Housing burden indicators
  - ✅ Маркеры всех пересечений (crossovers)
  - ✅ Tooltips с иконками (portal-based)
  - ✅ Per-section More/Less toggles (replaced global Advanced mode)
  - ✅ Interactive table tooltips
  - ✅ Time Unit Toggle (Years/Months)
  - ✅ Simulation Details в модальном окне «How it works»
  - ✅ Плавные анимации (0.4s cubic-bezier)
  - ✅ Поля для льготной ставки в Advanced mode
- ✅ Экспорт результата в CSV
- ✅ Обновленные дефолты для Польши
- ✅ **Transparency & Deep Dive** (прозрачность расчётов):
  - ✅ MonthlyBreakdown структура с полной детализацией всех компонентов
  - ✅ Подсказки Net Worth, Sunk Costs и Changes This Period: сведение годовых категорий
  - ✅ Scenario Deep Dive модальное окно
  - ✅ Диаграмма капитала или платежей с выбором периода кликом и из списка
  - ✅ Секция Parameters Used с входными данными
- ✅ **End-to-end Calculation Verification** (проверка расчётов):
  - ✅ Двухуровневая система тултипов (simple tooltip + detail panel)
  - ✅ Подстановки заменены фактическими платежами с индексацией и задержкой
  - ✅ Compound формулы: помесячная таблица `CalculationBreakdown` по клику на бар waterfall
  - ✅ Остатки и `scenario.breakdown[]` — единый источник детализации ΔNW и агрегации периодов

