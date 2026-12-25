import { kgToLb } from '@balancelab/signal';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../app/settingsContext.ts';

/** Formats a value in kg with one decimal, in the unit and language of the settings. */
export function useWeightFormat(): (kg: number) => string {
  const { i18n } = useTranslation();
  const unit = useSettings((s) => s.weightUnit);
  const number = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'negative', // an empty board reads 0.0, never -0.0
  });
  return (kg) => `${number.format(unit === 'lb' ? kgToLb(kg) : kg)} ${unit}`;
}
