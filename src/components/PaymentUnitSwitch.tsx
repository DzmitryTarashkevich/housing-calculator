import { usePaymentUnit } from './paymentUnit';

export function PaymentUnitSwitch({ label, className }: { label: string; className: string }) {
  const [unit, setUnit] = usePaymentUnit();
  return <div role="group" aria-label={label} className={`segments flex-nowrap ${className}`}>
    {([['money', 'PLN'], ['burden', '% of income']] as const).map(([key, text]) =>
      <button type="button" key={key} className="segment min-h-7 whitespace-nowrap px-1.5 text-xs"
        aria-pressed={unit === key} onClick={() => setUnit(key)}>{text}</button>)}
  </div>;
}
