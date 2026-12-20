// Small pop-ups for one invoice: record a payment, and void the invoice.
import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { ChipGroup, DateField, MoneyField, TextAreaField, TextField } from '../../components/Fields.jsx';
import { Button, Modal } from '../../components/ui/index.js';
import { formatMoney } from '../../lib/money.js';
import { PAYMENT_METHODS, emptyPaymentForm, invoiceMoney, invoiceNumber, validatePayment } from '../../lib/invoices.js';
import { useMethodLabel } from './InvoiceBits.jsx';

/** onSave(invoice, row) returns true when saved (the sheet then closes). */
export function PaymentSheet({ open, invoice, today, onClose, onSave }) {
  const { t, lang } = useI18n();
  const { company } = useAuth();
  const methodLabel = useMethodLabel();
  const formId = useId();
  const currency = company.currency;
  const balance = invoice ? invoiceMoney(invoice, currency).balance : 0;
  const [form, setForm] = useState(() => emptyPaymentForm(0, currency, today));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const invoiceId = invoice?.id;
  useEffect(() => {
    if (!open || !invoiceId) return;
    setForm(emptyPaymentForm(balance, currency, today));
    setErrors({});
    setSaving(false);
  }, [open, invoiceId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!invoice) return null;

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validatePayment(form, { balance, currency, today });
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    const ok = await onSave(invoice, result.row);
    if (!ok) setSaving(false);
  }

  const err = (key) => errors[key] && t(errors[key]);
  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissable={!saving}
      size="sm"
      title={t('invoices.payment.title')}
      description={`${invoiceNumber(invoice.number)} · ${invoice.bill_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {t('invoices.payment.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <MoneyField
          label={t('invoices.payment.amount')}
          hint={t('invoices.payment.owed', { value: formatMoney(balance, currency, lang) })}
          currency={currency}
          value={form.amount}
          onChange={(e) => set('amount', e.target.value)}
          error={err('amount')}
          data-autofocus
        />
        <DateField label={t('invoices.payment.paidOn')} max={today} value={form.paidOn} onChange={(e) => set('paidOn', e.target.value)} error={err('paidOn')} />
        <ChipGroup
          label={t('invoices.payment.method')}
          options={PAYMENT_METHODS.map((m) => ({ value: m, label: methodLabel(m) }))}
          value={form.method}
          onChange={(v) => set('method', v)}
          error={err('method')}
        />
        <TextField
          label={t('invoices.payment.reference')}
          extra={<span className="field__optional">{t('leads.fields.optional')}</span>}
          placeholder={t('invoices.payment.referencePlaceholder')}
          maxLength={120}
          autoComplete="off"
          value={form.reference}
          onChange={(e) => set('reference', e.target.value)}
          error={err('reference')}
        />
      </form>
    </Modal>
  );
}

/** onConfirm(invoice, reason) returns true when voided. */
export function VoidSheet({ open, invoice, onClose, onConfirm }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const invoiceId = invoice?.id;
  useEffect(() => {
    if (!open) return;
    setReason('');
    setBusy(false);
  }, [open, invoiceId]);
  if (!invoice) return null;

  async function confirm() {
    if (busy) return;
    setBusy(true);
    const ok = await onConfirm(invoice, reason.trim());
    if (!ok) setBusy(false);
  }

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissable={!busy}
      size="sm"
      title={t('invoices.void.title', { number: invoiceNumber(invoice.number) })}
      description={t('invoices.void.text')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={confirm} loading={busy}>
            {t('invoices.void.confirm')}
          </Button>
        </>
      }
    >
      <div className="form">
        <TextAreaField
          label={t('invoices.void.reason')}
          extra={<span className="field__optional">{t('leads.fields.optional')}</span>}
          placeholder={t('invoices.void.reasonPlaceholder')}
          maxLength={300}
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          data-autofocus
        />
      </div>
    </Modal>
  );
}
