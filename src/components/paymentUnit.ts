import { createContext, useContext, type Dispatch, type SetStateAction } from 'react';
import type { PaymentUnit } from './overview/paymentData';

export const PaymentUnitContext = createContext<[PaymentUnit, Dispatch<SetStateAction<PaymentUnit>>] | null>(null);

export function usePaymentUnit() {
  const state = useContext(PaymentUnitContext);
  if (!state) throw new Error('Payment units require PaymentUnitContext');
  return state;
}
