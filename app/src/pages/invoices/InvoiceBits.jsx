// Small pieces shared by the Invoices page, the invoice panels and the Jobs page.
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Badge } from '../../components/ui/index.js';
import { formatMoney } from '../../lib/money.js';
import { STATE_TONE, basisToString, daysBetween, vatBasis } from '../../lib/invoices.js';
import { shortDate } from '../leads/LeadBits.jsx';

const pluralRules = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

/** "1 day", "7 days" / "يوم واحد", "يومين", "7 أيام", "15 يوماً" (Arabic has six plural forms). */
export function useDaysLabel() {
  const { t, lang } = useI18n();
  return (count) => t(`invoices.days.${(pluralRules[lang] || pluralRules.en).select(count)}`, { count });
}

export function StateBadge({ state }) {
  const { t } = useI18n();
  return (
    <Badge tone={STATE_TONE[state]} dot>
      {t(`invoiceStates.${state}`)}
    </Badge>
  );
}

/** When the money is due: red once late, amber on the day itself. */
export function DueLabel({ inv, state, today }) {
  const { t, lang } = useI18n();
  const daysLabel = useDaysLabel();
  if (state === 'void' || state === 'paid') return <span className="muted">—</span>;
  const late = daysBetween(inv.due_on, today);
  if (late > 0) return <Badge tone="red">{t('invoices.due.late', { days: daysLabel(late) })}</Badge>;
  if (late === 0) return <Badge tone="amber">{t('invoices.due.today')}</Badge>;
  return <span>{shortDate(inv.due_on, lang, today)}</span>;
}

/** The name of a payment method in invoices.methods. A card is "KNET / card" in Kuwait and "mada / card" in Saudi Arabia, the way people say it there. */
export function methodKey(method, country) {
  if (method !== 'card') return method;
  return { KW: 'cardKW', SA: 'cardSA' }[country] || 'card';
}

export function useMethodLabel() {
  const { t } = useI18n();
  const { company } = useAuth();
  return (method) => t(`invoices.methods.${methodKey(method, company?.country)}`);
}

/** VAT rate as a plain number, e.g. "5" or "7.5" (the "%" is in the translation). */
export function vatLabel(rate) {
  return basisToString(vatBasis(rate ?? 0) ?? 0);
}

/** Subtotal, VAT, total, paid and what is still owed, the way an accountant writes it. Amounts in minor units. */
export function InvoiceLedger({ money, vatRate, currency, showPaid = true, tax = false }) {
  const { t, lang } = useI18n();
  const fmt = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  const hasVat = tax || money.vat > 0;
  return (
    <dl className="ledger profit-box invoice-ledger">
      {hasVat && (
        <>
          <div className="ledger__row">
            <dt>{t('invoices.money.subtotal')}</dt>
            <dd className="num">{fmt(money.subtotal)}</dd>
          </div>
          <div className="ledger__row">
            <dt>{t('invoices.money.vat', { rate: vatLabel(vatRate) })}</dt>
            <dd className="num">{fmt(money.vat)}</dd>
          </div>
        </>
      )}
      <div className="ledger__row">
        <dt className="cell-strong">{t('invoices.money.total')}</dt>
        <dd className="num cell-strong">{fmt(money.total)}</dd>
      </div>
      {showPaid && (
        <>
          <div className="ledger__row">
            <dt>{t('invoices.money.paid')}</dt>
            <dd className="num">
              {money.paid > 0 && <span className="ledger__sign">−</span>}
              {fmt(money.paid)}
            </dd>
          </div>
          <div className="ledger__row ledger__row--total">
            <dt>{t('invoices.money.balance')}</dt>
            <dd className={`num${money.balance > 0 ? ' invoice-ledger__owed' : ' invoice-ledger__clear'}`}>{fmt(money.balance)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

/** The WhatsApp message for an invoice, in the language given. t: a translate function for that language. */
export function shareText(inv, { t, lang, currency, companyName, money, formatDate }) {
  const vars = {
    name: inv.bill_name,
    number: `INV-${String(inv.number).padStart(4, '0')}`,
    company: inv.seller?.name || companyName,
    total: formatMoney(money.total, currency, lang),
    balance: formatMoney(money.balance, currency, lang),
    due: formatDate(inv.due_on),
  };
  if (money.balance === 0) return t('invoices.share.paid', vars);
  if (money.paid > 0) return t('invoices.share.partial', vars);
  return t('invoices.share.unpaid', vars);
}
