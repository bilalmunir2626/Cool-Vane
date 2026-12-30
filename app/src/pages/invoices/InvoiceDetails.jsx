// One invoice: what is owed, payments, print or send it, and (for the owner) void it.
import { Ban, MessageCircle, Pencil, Plus, Printer, Trash2, UserRound, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { AddedBy } from '../../components/RecordNotes.jsx';
import { Button, Drawer } from '../../components/ui/index.js';
import { formatPhone } from '../../lib/countries.js';
import { isAppleApp } from '../../lib/install.js';
import { formatMoney, toMinor } from '../../lib/money.js';
import { formatDateKey } from '../../lib/time.js';
import { jobNumber } from '../../lib/jobs.js';
import { invoiceMoney, invoiceNumber, isTaxInvoice, paymentState, whatsappShare } from '../../lib/invoices.js';
import { useTeamNames } from '../../lib/useTeamNames.js';
import { DueLabel, InvoiceLedger, StateBadge, shareText, useMethodLabel } from './InvoiceBits.jsx';

const LONG = { day: 'numeric', month: 'long', year: 'numeric' };

export default function InvoiceDetails({ open, invoice, today, canManage, onClose, onEdit, onPay, onDeletePayment, onVoid, onOpenJob, onOpenCustomer }) {
  const { t, lang } = useI18n();
  const { company, can } = useAuth();
  const methodLabel = useMethodLabel();
  const nameOf = useTeamNames((invoice?.payments || []).map((p) => p.created_by));
  if (!invoice) return null;

  const currency = company.currency;
  const money = invoiceMoney(invoice, currency);
  const state = paymentState(invoice, today, currency);
  const isVoid = invoice.status === 'void';
  const fmt = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  const date = (key) => formatDateKey(key, lang, LONG);
  const payments = invoice.payments || [];
  const lastPaid = payments.length ? payments[payments.length - 1].paid_on : null;

  const printUrl = `/invoices/${invoice.id}/print?lang=${lang}`;
  const message = shareText(invoice, { t, lang, currency, companyName: company.name, money, formatDate: date });
  const wa = whatsappShare(invoice.bill_phone || invoice.customer?.phone, message);

  let note = null;
  if (isVoid) note = <p className="lead-detail__note invoice-note--void">{invoice.void_reason ? t('invoices.details.voidReason', { reason: invoice.void_reason }) : t('invoices.details.voided')}</p>;
  else if (state === 'paid') note = <p className="lead-detail__note">{t('invoices.details.paidNote', { date: date(lastPaid || invoice.issued_on) })}</p>;
  else if (state === 'overdue') note = <p className="lead-detail__note invoice-note--late">{t('invoices.details.lateNote', { value: formatMoney(money.balance, currency, lang), date: date(invoice.due_on) })}</p>;
  else note = <p className="lead-detail__note invoice-note--owed">{t('invoices.details.owedNote', { value: formatMoney(money.balance, currency, lang), date: date(invoice.due_on) })}</p>;

  // Only the owner or an admin can void, and only before any payment is recorded.
  const voidable = canManage && !isVoid;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${invoiceNumber(invoice.number)} · ${invoice.bill_name}`}
      description={`${t(`invoiceStates.${state}`)} · ${formatMoney(money.total, currency, lang)}`}
      footer={
        <>
          {voidable && (
            <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={Ban} onClick={() => onVoid(invoice)} disabled={money.paid > 0} title={money.paid > 0 ? t('invoices.details.voidHasPayments') : undefined}>
              {t('invoices.void.button')}
            </Button>
          )}
          {invoice.job_id && can('jobs') ? (
            <Button variant="secondary" icon={Wrench} onClick={() => onOpenJob(invoice.job_id)}>
              {t('invoices.details.job')}
            </Button>
          ) : (
            <Button variant="secondary" icon={UserRound} onClick={() => onOpenCustomer(invoice.customer_id)}>
              {t('jobs.details.customer')}
            </Button>
          )}
          {!isVoid && (
            <Button variant="secondary" icon={Pencil} onClick={() => onEdit(invoice)}>
              {t('common.edit')}
            </Button>
          )}
        </>
      }
    >
      <div className="lead-detail">
        <div className="invoice-actions">
          {/* The app on an iPhone's home screen has no tabs: there it opens in the same place, and has a way back. */}
          <Link className="btn btn--secondary btn--md" to={printUrl} target={isAppleApp() ? undefined : '_blank'} rel="noopener noreferrer">
            <Printer size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
            <span className="btn__label">{t('invoices.details.print')}</span>
          </Link>
          {!isVoid && (
            <a className="btn btn--secondary btn--md btn--whatsapp" href={wa} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('invoices.details.whatsapp')}</span>
            </a>
          )}
        </div>
        {!isVoid && <p className="field__hint invoice-actions__hint">{t('invoices.details.pdfTip')}</p>}

        <section className="lead-detail__section">
          <div className="invoice-state">
            <StateBadge state={state} />
            <DueLabel inv={invoice} state={state} today={today} />
          </div>
          {note}
          {voidable && money.paid > 0 && <p className="field__hint">{t('invoices.details.voidHasPayments')}</p>}
        </section>

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('invoices.details.money')}</h3>
          <InvoiceLedger money={money} vatRate={invoice.vat_rate} currency={currency} tax={isTaxInvoice(invoice)} showPaid={!isVoid} />
        </section>

        {!isVoid && (
          <section className="lead-detail__section">
            <div className="section-head">
              <h3 className="lead-detail__label">{t('invoices.details.payments')}</h3>
              {money.balance > 0 && (
                <Button size="sm" icon={Plus} onClick={() => onPay(invoice)}>
                  {t('invoices.payment.title')}
                </Button>
              )}
            </div>
            {payments.length === 0 ? (
              <p className="history-empty">{t('invoices.details.noPayments')}</p>
            ) : (
              <ul className="payments">
                {payments.map((p) => (
                  <li key={p.id} className="payment-row">
                    <span className="payment-row__main">
                      <span className="cell-strong">{methodLabel(p.method)}</span>
                      <span className="payment-row__meta">
                        {formatDateKey(p.paid_on, lang, { day: 'numeric', month: 'short', year: 'numeric' })}
                        {p.reference && <> · <bdi>{p.reference}</bdi></>}
                        {nameOf(p.created_by) && <> · <bdi>{nameOf(p.created_by)}</bdi></>}
                      </span>
                    </span>
                    <span className="payment-row__amount num">{fmt(toMinor(p.amount, currency) ?? 0)}</span>
                    {canManage && (
                      <button type="button" className="icon-btn payment-row__delete" onClick={() => onDeletePayment(invoice, p)} aria-label={t('invoices.payment.delete')}>
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('leads.details.info')}</h3>
          <dl className="ledger ledger--plain">
            <div className="ledger__row">
              <dt>{t('invoices.form.issuedOn')}</dt>
              <dd>{date(invoice.issued_on)}</dd>
            </div>
            <div className="ledger__row">
              <dt>{t('invoices.form.dueOn')}</dt>
              <dd>{invoice.due_on === invoice.issued_on ? t('invoices.form.onReceipt') : date(invoice.due_on)}</dd>
            </div>
            {invoice.job && (
              <div className="ledger__row">
                <dt>{t('jobs.columns.job')}</dt>
                <dd className="num">{jobNumber(invoice.job.number)}</dd>
              </div>
            )}
            {!invoice.job_id && (
              <div className="ledger__row">
                <dt>{t('invoices.form.countsInProfit')}</dt>
                <dd>{t(invoice.counts_in_profit === false ? 'invoices.form.countsNo' : 'invoices.form.countsYes')}</dd>
              </div>
            )}
            {invoice.bill_phone && (
              <div className="ledger__row">
                <dt>{t('leads.fields.phone')}</dt>
                <dd>
                  <bdi dir="ltr">{formatPhone(invoice.bill_phone)}</bdi>
                </dd>
              </div>
            )}
          </dl>
          {[
            ['customers.fields.address', invoice.bill_address],
            ['invoices.form.notes', invoice.notes],
          ]
            .filter(([, v]) => v)
            .map(([key, v]) => (
              <div className="lead-detail__notes" key={key}>
                <p className="lead-detail__sublabel">{t(key)}</p>
                <p>{v}</p>
              </div>
            ))}
        </section>
        <AddedBy record={invoice} />
      </div>
    </Drawer>
  );
}
