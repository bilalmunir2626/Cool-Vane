// The words of a report in one language. The PDF can be in another language than the app, so these do not
// come from useI18n.
import { translate } from '../../i18n/I18nProvider.jsx';
import { OPTION_KINDS } from '../../lib/options.js';
import { methodKey } from '../invoices/InvoiceBits.jsx';

/** options: the company's own sources, services and categories. country: where the company is ("KW"). */
export function reportWords(lang, { options, country }) {
  const t = (key, vars) => translate(lang, key, vars);
  const own = new Map(options.map((o) => [o.id, o.label]));
  return {
    t,
    lang,
    /** The name of a source, service or category: a built-in one, or one the company added itself. */
    label(kind, value) {
      const { group, builtIn } = OPTION_KINDS[kind];
      return builtIn.includes(value) ? t(`${group}.${value}`) : own.get(value) || '—';
    },
    method: (method) => t(`invoices.methods.${methodKey(method, country)}`),
  };
}
