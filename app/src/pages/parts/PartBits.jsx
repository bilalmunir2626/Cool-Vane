// Small pieces shared by the Parts screens and the job form.
import { useCallback } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Badge } from '../../components/ui/index.js';
import { STATE_TONE, formatQty, stockState } from '../../lib/parts.js';

/** Short unit for numbers: "pcs", "m", "kg" (Arabic: "قطعة", "م", "كغ"). */
export function useUnitShort() {
  const { t } = useI18n();
  return useCallback((unit) => t(`parts.unitShort.${unit || 'piece'}`), [t]);
}

/** "12 pcs", "-2.5 m". h = hundredths. */
export function useQtyLabel() {
  const { lang } = useI18n();
  const unitShort = useUnitShort();
  return useCallback((h, unit) => `${formatQty(h, lang)} ${unitShort(unit)}`, [lang, unitShort]);
}

export function StockBadge({ part }) {
  const { t } = useI18n();
  const state = stockState(part);
  if (state === 'ok') return null;
  return <Badge tone={STATE_TONE[state]}>{t(`parts.states.${state}`)}</Badge>;
}
