// The invoice as a clean A4 page: print it or save it as PDF (the browser's "Save as PDF").
// The invoice can be in English, in Arabic, or in both at once, whatever language the app is in.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Printer } from 'lucide-react';
import { translate, useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Button, EmptyState, Segmented, Skeleton } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { formatPhone } from '../../lib/countries.js';
import { toMinor } from '../../lib/money.js';
import { formatDateKey, todayKey } from '../../lib/time.js';
import { hundredthsToString, jobNumber, toHundredths } from '../../lib/jobs.js';
import { formatAmount, invoiceMoney, invoiceNumber, isTaxInvoice, paymentState, whatsappShare } from '../../lib/invoices.js';
import { fetchInvoice, fetchInvoiceLines, fetchInvoiceSettings, logoUrl } from '../../lib/invoicesApi.js';
import { shareText, vatLabel } from './InvoiceBits.jsx';
import '../../styles/invoices.css';

const DOC_LANGS = ['en', 'ar', 'both'];
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };

/** Labels for the document: one language, or English with Arabic under it. */
function useDocText(docLang) {
  return useMemo(() => {
    const one = docLang === 'both' ? 'en' : docLang;
    const text = (key, vars) => translate(one, `invoiceDoc.${key}`, vars);
    const label = (key, vars) => {
      if (docLang !== 'both') return text(key, vars);
      return (
        <span className="bi">
          <span>{translate('en', `invoiceDoc.${key}`, vars)}</span>
          <span className="bi__ar" lang="ar" dir="rtl">
            {translate('ar', `invoiceDoc.${key}`, vars)}
          </span>
        </span>
      );
    };
    return { text, label, numLang: one };
  }, [docLang]);
}

function PrintSkeleton() {
  return (
    <div className="invoice-doc invoice-doc--loading" aria-hidden="true">
      <div className="doc-head">
        <div style={{ display: 'grid', gap: 10 }}>
          <Skeleton width={200} height={24} />
          <Skeleton width={160} height={12} />
          <Skeleton width={140} height={12} />
        </div>
        <div style={{ display: 'grid', gap: 10, justifyItems: 'end' }}>
          <Skeleton width={120} height={28} />
          <Skeleton width={150} height={12} />
          <Skeleton width={150} height={12} />
        </div>
      </div>
      <Skeleton width="100%" height={160} radius={8} />
      <Skeleton width="40%" height={90} radius={8} style={{ marginInlineStart: 'auto' }} />
    </div>
  );
}

export default function InvoicePrint() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { t, lang } = useI18n();
  const { company, role, timeZone } = useAuth();
  const currency = company.currency;
  const canSee = role === 'owner' || role === 'admin' || role === 'office';
  const docLang = DOC_LANGS.includes(params.get('lang')) ? params.get('lang') : lang;
  const { text, label, numLang } = useDocText(docLang);

  const [state, setState] = useState({ invoice: null, lines: null, logo: null, error: null });
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    if (!canSee) return undefined;
    let alive = true;
    // The company's current logo is shown on every invoice, old ones too. No logo is fine.
    const logo = fetchInvoiceSettings(company.id)
      .then((s) => logoUrl(s?.invoice_logo))
      .catch(() => null);
    Promise.all([fetchInvoice(id), fetchInvoiceLines(id), logo])
      .then(([invoice, lines, logoSrc]) => alive && setState({ invoice, lines, logo: logoSrc, error: null }))
      .catch((err) => alive && setState({ invoice: null, lines: null, logo: null, error: errorKey(err) }));
    return () => {
      alive = false;
    };
  }, [id, canSee, company.id]);

  const inv = state.invoice;
  // The PDF gets a clear file name, e.g. "INV-0003 Al Noor Air Conditioning".
  useEffect(() => {
    if (!inv) return undefined;
    const before = document.title;
    document.title = `${invoiceNumber(inv.number)} ${inv.seller?.name || company.name}`;
    return () => {
      document.title = before;
    };
  }, [inv, company.name]);

  const backTo = `/invoices?invoice=${id}`;
  const toolbar = (
    <div className="print-bar">
      <Link className="btn btn--ghost btn--md" to={backTo}>
        <ArrowLeft size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon flip-rtl" />
        <span className="btn__label">{t('invoices.print.back')}</span>
      </Link>
      {inv && (
        <div className="print-bar__end">
          <Segmented
            size="sm"
            label={t('invoices.print.language')}
            value={docLang}
            onChange={(v) => setParams({ lang: v }, { replace: true })}
            options={[
              { value: 'en', label: 'English', lang: 'en' },
              { value: 'ar', label: 'العربية', lang: 'ar' },
              { value: 'both', label: t('invoices.print.both') },
            ]}
          />
          {inv.status !== 'void' && (
            <a
              className="btn btn--secondary btn--md btn--whatsapp"
              target="_blank"
              rel="noopener noreferrer"
              href={whatsappShare(
                inv.bill_phone,
                shareText(inv, {
                  t: (k, v) => translate(numLang, k, v),
                  lang: numLang,
                  currency,
                  companyName: company.name,
                  money: invoiceMoney(inv, currency),
                  formatDate: (k) => formatDateKey(k, numLang, LONG),
                }),
              )}
            >
              <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('invoices.details.whatsapp')}</span>
            </a>
          )}
          <Button icon={Printer} onClick={() => window.print()}>
            {t('invoices.print.print')}
          </Button>
        </div>
      )}
    </div>
  );

  if (!canSee || state.error) {
    return (
      <div className="print-page">
        {toolbar}
        <EmptyState title={canSee ? t('invoices.loadFailed') : t('invoices.officeOnlyTitle')} text={canSee ? t(state.error) : t('invoices.officeOnly')} />
      </div>
    );
  }
  if (!inv || !state.lines) {
    return (
      <div className="print-page" role="status" aria-live="polite">
        <span className="sr-only">{t('common.loading')}</span>
        {toolbar}
        <PrintSkeleton />
      </div>
    );
  }

  const money = invoiceMoney(inv, currency);
  const today = todayKey(timeZone);
  const pay = paymentState(inv, today, currency);
  const tax = isTaxInvoice(inv);
  const seller = inv.seller || {};
  const amount = (minor) => <bdi>{formatAmount(minor, currency, numLang)}</bdi>;
  const date = (key) => formatDateKey(key, numLang, LONG);
  const dir = docLang === 'ar' ? 'rtl' : 'ltr';
  const docLangAttr = docLang === 'ar' ? 'ar' : 'en';

  return (
    <div className="print-page">
      {toolbar}
      <article className={`invoice-doc invoice-doc--${docLang}`} dir={dir} lang={docLangAttr}>
        <header className="doc-head">
          <div className="doc-seller">
            {state.logo && !logoFailed && <img className="doc-logo" src={state.logo} alt={seller.name || company.name} onError={() => setLogoFailed(true)} />}
            <p className="doc-seller__name">{seller.name || company.name}</p>
            {seller.address && <p className="doc-seller__line">{seller.address}</p>}
            {(seller.phone || seller.email) && (
              <p className="doc-seller__line">
                {seller.phone && <bdi dir="ltr">{seller.phone}</bdi>}
                {seller.phone && seller.email && ' · '}
                {seller.email && <bdi dir="ltr">{seller.email}</bdi>}
              </p>
            )}
            {seller.vat_number && (
              <p className="doc-seller__line">
                {text('vatNumber')}: <bdi dir="ltr">{seller.vat_number}</bdi>
              </p>
            )}
          </div>
          <div className="doc-title">
            <h1 className="doc-title__name">{label(tax ? 'taxInvoice' : 'invoice')}</h1>
            <dl className="doc-meta">
              <div>
                <dt>{label('number')}</dt>
                <dd className="num">
                  <bdi dir="ltr">{invoiceNumber(inv.number)}</bdi>
                </dd>
              </div>
              <div>
                <dt>{label('issued')}</dt>
                <dd>{date(inv.issued_on)}</dd>
              </div>
              <div>
                <dt>{label('due')}</dt>
                <dd>{inv.due_on === inv.issued_on ? text('onReceipt') : date(inv.due_on)}</dd>
              </div>
              {inv.job && (
                <div>
                  <dt>{label('job')}</dt>
                  <dd className="num">
                    <bdi dir="ltr">{jobNumber(inv.job.number)}</bdi>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </header>

        <section className="doc-bill">
          {pay === 'paid' && <div className="doc-stamp doc-stamp--paid">{label('paidStamp')}</div>}
          {pay === 'void' && <div className="doc-stamp doc-stamp--void">{label('voidStamp')}</div>}
          <h2 className="doc-label">{label('billTo')}</h2>
          <p className="doc-bill__name">{inv.bill_name}</p>
          {inv.bill_phone && (
            <p className="doc-bill__line">
              <bdi dir="ltr">{formatPhone(inv.bill_phone)}</bdi>
            </p>
          )}
          {inv.bill_address && <p className="doc-bill__line">{inv.bill_address}</p>}
        </section>

        <table className="doc-lines">
          <thead>
            <tr>
              <th scope="col" className="doc-lines__n">
                #
              </th>
              <th scope="col">{label('description')}</th>
              <th scope="col" className="is-end">
                {label('qty')}
              </th>
              <th scope="col" className="is-end">
                {label('unitPrice')}
              </th>
              <th scope="col" className="is-end">
                {label('amount', { currency })}
              </th>
            </tr>
          </thead>
          <tbody>
            {state.lines.map((l, i) => (
              <tr key={l.id}>
                <td className="doc-lines__n num">{i + 1}</td>
                <td className="doc-lines__desc">{l.description}</td>
                <td className="is-end num">{hundredthsToString(toHundredths(String(l.quantity)) ?? 100)}</td>
                <td className="is-end num">{amount(toMinor(l.unit_price, currency) ?? 0)}</td>
                <td className="is-end num">{amount(toMinor(l.line_total, currency) ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="doc-bottom">
          <div className="doc-notes">
            {inv.notes && (
              <>
                <h2 className="doc-label">{label('notes')}</h2>
                <p className="doc-notes__text">{inv.notes}</p>
              </>
            )}
          </div>
          <dl className="doc-totals">
            {tax && (
              <>
                <div>
                  <dt>{label('subtotal')}</dt>
                  <dd className="num">{amount(money.subtotal)}</dd>
                </div>
                <div>
                  <dt>{label('vat', { rate: vatLabel(inv.vat_rate) })}</dt>
                  <dd className="num">{amount(money.vat)}</dd>
                </div>
              </>
            )}
            <div className="doc-totals__total">
              <dt>{label('total', { currency })}</dt>
              <dd className="num">{amount(money.total)}</dd>
            </div>
            {pay !== 'void' && money.paid > 0 && (
              <div>
                <dt>{label('paid')}</dt>
                <dd className="num">{amount(money.paid)}</dd>
              </div>
            )}
            {pay !== 'void' && (
              <div className="doc-totals__balance">
                <dt>{label('balance', { currency })}</dt>
                <dd className="num">{amount(money.balance)}</dd>
              </div>
            )}
          </dl>
        </div>

        <footer className="doc-foot">
          {seller.footer && <p className="doc-foot__text">{seller.footer}</p>}
          <p className="doc-foot__thanks">{label('thanks')}</p>
        </footer>
      </article>
    </div>
  );
}
