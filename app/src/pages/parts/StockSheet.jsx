// Pop-up for one part: add stock you bought, take stock out without a job, or correct the count.
import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { DateField, MoneyField, TextField } from '../../components/Fields.jsx';
import { Alert } from '../../components/Ui.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { formatMoney, toMinor } from '../../lib/money.js';
import { monthOf } from '../../lib/months.js';
import { formatMonth } from '../../lib/time.js';
import { emptyStockForm, formatQty, partNumbers, stockPreview, validateStock } from '../../lib/parts.js';
import { useUnitShort } from './PartBits.jsx';

const TEXT = {
  in: { title: 'parts.stock.inTitle', hint: 'parts.stock.inHint', save: 'parts.stock.inSave', qty: 'parts.stock.inQuantity' },
  out: { title: 'parts.stock.outTitle', hint: 'parts.stock.outHint', save: 'parts.stock.outSave', qty: 'parts.stock.outQuantity' },
  count: { title: 'parts.stock.countTitle', hint: 'parts.stock.countHint', save: 'parts.stock.countSave', qty: 'parts.stock.countQuantity' },
};

/** onSave(part, row) returns true when saved (the pop-up then closes). */
export default function StockSheet({ open, mode, part, today, onClose, onSave }) {
  const { t, lang } = useI18n();
  const { company, monthStart } = useAuth();
  const unitShort = useUnitShort();
  const formId = useId();
  const currency = company.currency;
  const [form, setForm] = useState(() => emptyStockForm(mode || 'in', part, currency, today));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const partId = part?.id;
  useEffect(() => {
    if (!open || !partId || !mode) return;
    setForm(emptyStockForm(mode, part, currency, today));
    setErrors({});
    setSaving(false);
  }, [open, partId, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!part || !mode) return null;

  const text = TEXT[mode];
  const n = partNumbers(part, currency);
  const unit = unitShort(part.unit);
  const qty = (h) => `${formatQty(h, lang)} ${unit}`;
  const preview = form.mode === mode ? stockPreview(form, part, currency) : null;
  const money = (v) => formatMoney(v, currency, lang);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validateStock(form, { currency, today });
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    const ok = await onSave(part, result.row);
    if (!ok) setSaving(false);
  }

  const err = (key) => errors[key] && t(errors[key]);
  const optional = <span className="field__optional">{t('leads.fields.optional')}</span>;
  const typed = preview && preview.valid && String(form.quantity).trim() !== '';
  const sameCount = mode === 'count' && typed && preview.diff === 0;
  // Offer to update the part's cost only when the price paid is different.
  const typedCost = mode === 'in' && String(form.unitCost).trim() ? toMinor(form.unitCost, currency) : null;
  const costChanged = typedCost !== null && typedCost >= 0 && typedCost !== n.cost;

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      size="sm"
      title={t(text.title)}
      description={part.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving} disabled={sameCount}>
            {t(text.save)}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <p className="field__hint stock-sheet__hint">{t(text.hint)}</p>
        <div className="stock-sheet__now">
          <span>{t('parts.stock.now', { qty: qty(n.inStock) })}</span>
          {typed && !sameCount && (
            <span className={`stock-sheet__after${preview.after < 0 ? ' is-neg' : ''}`}>{t('parts.stock.after', { qty: qty(preview.after) })}</span>
          )}
        </div>
        <div className="field">
          <div className="field__top">
            <label className="field__label" htmlFor={`${formId}-qty`}>
              {t(text.qty)}
            </label>
          </div>
          <div className="money-input" dir="ltr">
            <input
              id={`${formId}-qty`}
              className="input num"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              aria-invalid={errors.quantity ? 'true' : undefined}
              value={form.quantity}
              onChange={(e) => set('quantity', e.target.value)}
              data-autofocus
            />
            <span className="money-input__code" aria-hidden="true">
              {unit}
            </span>
          </div>
          {err('quantity') && <p className="field__error">{err('quantity')}</p>}
          {mode === 'count' && typed && (
            <p className="field__hint">{sameCount ? t('parts.stock.countSame') : t('parts.stock.countDiff', { qty: `${preview.diff > 0 ? '+' : ''}${qty(preview.diff)}` })}</p>
          )}
        </div>

        {mode === 'in' && (
          <>
            <MoneyField
              label={t('parts.stock.inUnitCost')}
              hint={typed ? t('parts.stock.inTotal', { value: money(preview.money) }) : null}
              currency={currency}
              value={form.unitCost}
              onChange={(e) => set('unitCost', e.target.value)}
              error={err('unitCost')}
            />
            {costChanged && (
              <label className="stock-sheet__check">
                <input type="checkbox" checked={form.setCost} onChange={(e) => set('setCost', e.target.checked)} />
                <span>
                  <span className="stock-sheet__check-title">{t('parts.stock.setCost')}</span>
                  <span className="field__hint">{t('parts.stock.setCostHint', { value: money(n.cost) })}</span>
                </span>
              </label>
            )}
            <TextField
              label={t('parts.stock.supplier')}
              extra={optional}
              placeholder={t('parts.stock.supplierPlaceholder')}
              maxLength={120}
              autoComplete="off"
              value={form.supplier}
              onChange={(e) => set('supplier', e.target.value)}
              error={err('supplier')}
            />
          </>
        )}

        {mode === 'out' && typed && (
          <Alert kind="info">
            {t('parts.stock.outCost', {
              value: money(preview.money),
              month: /^\d{4}-\d{2}-\d{2}$/.test(form.movedOn) ? formatMonth(monthOf(form.movedOn, monthStart), lang) : '',
            })}
          </Alert>
        )}

        <DateField label={t('parts.stock.movedOn')} max={today} value={form.movedOn} onChange={(e) => set('movedOn', e.target.value)} error={err('movedOn')} />
        <TextField
          label={t('parts.stock.note')}
          extra={optional}
          placeholder={t('parts.stock.notePlaceholder')}
          maxLength={300}
          autoComplete="off"
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
          error={err('note')}
        />
      </form>
    </Modal>
  );
}
