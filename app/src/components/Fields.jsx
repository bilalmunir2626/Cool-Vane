// Form fields used on the sign-in, sign-up and settings pages.
import { useId, useMemo, useState } from 'react';
import { ChevronDown, Eye, EyeOff, Lock, Phone, Search, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { callingCode, countryGroups, countryName, examplePhone } from '../lib/countries.js';
import { GULF_CURRENCIES, OTHER_CURRENCIES } from '../lib/money.js';
import { GULF_TIME_ZONES, allTimeZones, formatDateTime, offsetLabel } from '../lib/time.js';

function Wrap({ label, error, hint, htmlFor, extra, children }) {
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <div className="field__top">
        <label className="field__label" htmlFor={htmlFor}>
          {label}
        </label>
        {extra}
      </div>
      {children}
      {error ? (
        <p className="field__error" id={`${htmlFor}-msg`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={`${htmlFor}-msg`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Text input with an icon at the start. ltr=true keeps emails/passwords left-to-right in Arabic too. */
export function TextField({ label, icon: Icon, error, hint, extra, ltr = false, id, ...input }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} htmlFor={fieldId} extra={extra}>
      <div className={`control${Icon ? ' control--icon' : ''}`} dir={ltr ? 'ltr' : undefined}>
        {Icon && <Icon className="control__icon" size={18} strokeWidth={1.75} aria-hidden="true" />}
        <input
          id={fieldId}
          className="input"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || hint ? `${fieldId}-msg` : undefined}
          {...input}
        />
      </div>
    </Wrap>
  );
}

/** Password with a show/hide eye button. */
export function PasswordField({ label, error, hint, extra, id, ...input }) {
  const { t } = useI18n();
  const autoId = useId();
  const fieldId = id || autoId;
  const [visible, setVisible] = useState(false);
  const EyeIcon = visible ? EyeOff : Eye;
  return (
    <Wrap label={label} error={error} hint={hint} htmlFor={fieldId} extra={extra}>
      <div className="control control--icon control--end" dir="ltr">
        <Lock className="control__icon" size={18} strokeWidth={1.75} aria-hidden="true" />
        <input
          id={fieldId}
          className="input"
          type={visible ? 'text' : 'password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck="false"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || hint ? `${fieldId}-msg` : undefined}
          {...input}
        />
        <button
          type="button"
          className="control__end"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
          aria-pressed={visible}
          aria-controls={fieldId}
        >
          <EyeIcon size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </Wrap>
  );
}

function CountryOptions({ withCode }) {
  const { t, lang } = useI18n();
  const { gulf, rest } = countryGroups(lang);
  const label = (c) => (withCode ? `${countryName(c, lang)} (‎+${callingCode(c)}‎)` : countryName(c, lang));
  return (
    <>
      <optgroup label={t('countryGroups.gulf')}>
        {gulf.map((c) => (
          <option key={c} value={c}>
            {label(c)}
          </option>
        ))}
      </optgroup>
      <optgroup label={t('countryGroups.all')}>
        {rest.map((c) => (
          <option key={c} value={c}>
            {label(c)}
          </option>
        ))}
      </optgroup>
    </>
  );
}

/** Phone number: country code picker (all countries) + the number. */
export function PhoneField({ label, country, onCountryChange, value, onChange, error, extra, id }) {
  const { t } = useI18n();
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} extra={extra} htmlFor={fieldId}>
      <div className="phone" dir="ltr">
        <div className="phone__code">
          <span className="phone__iso">{country}</span>
          <span className="phone__dial">+{callingCode(country)}</span>
          <ChevronDown size={15} aria-hidden="true" className="phone__chev" />
          <select
            className="phone__select"
            value={country}
            onChange={(e) => onCountryChange(e.target.value)}
            aria-label={t('auth.countryCode')}
          >
            <CountryOptions withCode />
          </select>
        </div>
        <div className="control control--icon phone__num">
          <Phone className="control__icon" size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            id={fieldId}
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={examplePhone(country)}
            value={value}
            onChange={onChange}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? `${fieldId}-msg` : undefined}
          />
        </div>
      </div>
    </Wrap>
  );
}

/** Country dropdown: Gulf first, then every country. */
export function CountrySelect({ label, hint, error, id, ...select }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} htmlFor={fieldId}>
      <select id={fieldId} className="input" {...select}>
        <CountryOptions />
      </select>
    </Wrap>
  );
}

/** Currency dropdown: Gulf currencies first, then other common ones. */
export function CurrencySelect({ label, hint, error, id, ...select }) {
  const { t } = useI18n();
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} htmlFor={fieldId}>
      <select id={fieldId} className="input" {...select}>
        <optgroup label={t('currencyGroups.gulf')}>
          {GULF_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {t(`currencies.${c}`)}
            </option>
          ))}
        </optgroup>
        <optgroup label={t('currencyGroups.other')}>
          {OTHER_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {t(`currencies.${c}`)}
            </option>
          ))}
        </optgroup>
      </select>
    </Wrap>
  );
}

/** Multi-line text, e.g. notes. */
export function TextAreaField({ label, error, hint, extra, id, rows = 3, ...input }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} extra={extra} htmlFor={fieldId}>
      <textarea
        id={fieldId}
        className="input textarea"
        rows={rows}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error || hint ? `${fieldId}-msg` : undefined}
        {...input}
      />
    </Wrap>
  );
}

/** Dropdown. options: [{ value, label }] */
export function SelectField({ label, error, hint, id, options, placeholder, ...select }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} htmlFor={fieldId}>
      <select id={fieldId} className="input" aria-invalid={error ? 'true' : undefined} {...select}>
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrap>
  );
}

/** Search box for lists. Shows a clear (×) button when there is text. */
export function SearchField({ value, onChange, placeholder, label }) {
  const { t } = useI18n();
  return (
    <div className="control control--icon control--end search">
      <Search className="control__icon" size={18} strokeWidth={1.75} aria-hidden="true" />
      <input
        className="input"
        type="search"
        enterKeyHint="search"
        aria-label={label || placeholder || t('common.search')}
        placeholder={placeholder || t('common.search')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="control__end" onClick={() => onChange('')} aria-label={t('common.clear')}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Time zone dropdown: Gulf first (by city name), then every zone, each with its offset from GMT. */
export function TimeZoneSelect({ label, error, id, value, showNow = true, ...select }) {
  const { t, lang } = useI18n();
  const autoId = useId();
  const fieldId = id || autoId;
  // About 400 zones: build the list once, not on every key press.
  const zones = useMemo(() => allTimeZones().map((tz) => [tz, `\u200E${tz.replaceAll('_', ' ')} (${offsetLabel(tz)})\u200E`]), []);
  // A saved zone that is not in this browser's list still shows correctly.
  const missing = value && !GULF_TIME_ZONES.includes(value) && !zones.some(([tz]) => tz === value);
  const now = showNow && value ? formatDateTime(new Date(), value, lang, { timeStyle: 'short' }) : null;
  return (
    <Wrap label={label} error={error} hint={now ? t('setup.timezoneHint', { time: now }) : null} htmlFor={fieldId}>
      <select id={fieldId} className="input" value={value} {...select}>
        <optgroup label={t('timeZoneGroups.gulf')}>
          {GULF_TIME_ZONES.map((tz) => (
            <option key={tz} value={tz}>
              {`${t(`timeZoneNames.${tz}`)} (\u200E${offsetLabel(tz)}\u200E)`}
            </option>
          ))}
        </optgroup>
        <optgroup label={t('timeZoneGroups.all')}>
          {missing && <option value={value}>{`\u200E${value.replaceAll('_', ' ')}\u200E`}</option>}
          {zones.map(([tz, text]) => (
            <option key={tz} value={tz}>
              {text}
            </option>
          ))}
        </optgroup>
      </select>
    </Wrap>
  );
}

/**
 * One choice from a few, shown as tappable chips (faster than a dropdown on phones).
 * options: [{ value, label }].  allowClear: tapping the chosen chip again clears it.
 */
export function ChipGroup({ label, hint, error, options, value, onChange, allowClear = false, name }) {
  const autoName = useId();
  const groupName = name || autoName;
  return (
    <fieldset className={`field chips-field${error ? ' field--error' : ''}`}>
      <legend className="field__label">{label}</legend>
      <div className="chips">
        {options.map((o) => (
          <label key={o.value} className={`chip${value === o.value ? ' is-on' : ''}`}>
            <input
              type="radio"
              className="chip__input"
              name={groupName}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              onClick={() => {
                if (allowClear && value === o.value) onChange('');
              }}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {error ? <p className="field__error">{error}</p> : hint ? <p className="field__hint">{hint}</p> : null}
    </fieldset>
  );
}

/** Amount of money in the company currency. Accepts Arabic digits too. */
export function MoneyField({ label, hint, error, extra, currency, id, ...input }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} extra={extra} htmlFor={fieldId}>
      <div className="money-input" dir="ltr">
        <input
          id={fieldId}
          className="input num"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || hint ? `${fieldId}-msg` : undefined}
          {...input}
        />
        <span className="money-input__code" aria-hidden="true">
          {currency}
        </span>
      </div>
    </Wrap>
  );
}

/** A calendar day (no time). */
export function DateField({ label, hint, error, extra, id, ...input }) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <Wrap label={label} error={error} hint={hint} extra={extra} htmlFor={fieldId}>
      <input id={fieldId} className="input input--date" type="date" aria-invalid={error ? 'true' : undefined} {...input} />
    </Wrap>
  );
}
