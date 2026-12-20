// Countries, phone codes and currencies.
// Country names come from the browser's built-in translations (English and Arabic),
// phone codes and phone checks come from libphonenumber-js (the same data Google uses).
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  getExampleNumber,
} from 'libphonenumber-js/min';
import examples from 'libphonenumber-js/mobile/examples';

export const GULF = ['KW', 'SA', 'AE', 'QA', 'BH', 'OM'];

// A few names read better than the official long form.
const NAME_OVERRIDES = {
  en: { PS: 'Palestine', HK: 'Hong Kong', MO: 'Macau', MM: 'Myanmar' },
  ar: { PS: 'فلسطين', HK: 'هونغ كونغ', MO: 'ماكاو', MM: 'ميانمار' },
};

const nameCache = {};
export function countryName(code, lang = 'en') {
  const override = NAME_OVERRIDES[lang]?.[code];
  if (override) return override;
  nameCache[lang] ??= new Intl.DisplayNames([lang], { type: 'region' });
  return nameCache[lang].of(code) || code;
}

export const ALL_COUNTRIES = getCountries();

export function callingCode(code) {
  return getCountryCallingCode(code);
}

/** Gulf countries first (in a fixed order), then every other country A to Z in the chosen language. */
export function countryGroups(lang = 'en') {
  const collator = new Intl.Collator(lang);
  const rest = ALL_COUNTRIES.filter((c) => !GULF.includes(c)).sort((a, b) =>
    collator.compare(countryName(a, lang), countryName(b, lang)),
  );
  return { gulf: GULF, rest };
}

/**
 * Check a phone number typed for a country.
 * Returns { ok: true, e164: '+96550012345', country: 'KW' } or { ok: false }.
 */
export function checkPhone(country, typed) {
  const digits = String(typed || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
  if (!/^[+\d\s().-]{4,24}$/.test(digits)) return { ok: false };
  const parsed = parsePhoneNumberFromString(digits, country);
  if (!parsed || !parsed.isValid()) return { ok: false };
  // If someone pastes a full number like +966..., the country follows the number.
  return { ok: true, e164: parsed.number, country: parsed.country || country };
}

/** A saved number shown to people: "+96550012345" -> "+965 5001 2345". */
export function formatPhone(e164) {
  if (!e164) return '';
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}

/** Example number for the placeholder, e.g. "500 12345" for Kuwait. */
export function examplePhone(country) {
  try {
    return getExampleNumber(country, examples)?.formatNational() || '';
  } catch {
    return '';
  }
}

// Each country's everyday currency (ISO 4217).
const COUNTRY_CURRENCY = Object.fromEntries(
  [
  'AC:SHP AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR',
  'AU:AUD AW:AWG AX:EUR AZ:AZN BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF',
  'BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD',
  'CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF CN:CNY CO:COP',
  'CR:CRC CU:CUP CV:CVE CW:XCG CX:AUD CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP',
  'DZ:DZD EC:USD EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD',
  'FO:DKK FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK GM:GMD',
  'GN:GNF GP:EUR GQ:XAF GR:EUR GT:GTQ GU:USD GW:XOF GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG',
  'HU:HUF ID:IDR IE:EUR IL:ILS IM:GBP IN:INR IO:USD IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP',
  'JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW KR:KRW KW:KWD',
  'KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR',
  'LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT',
  'MO:MOP MP:USD MQ:EUR MR:MRU MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN',
  'NA:NAD NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR NR:AUD NU:NZD NZ:NZD',
  'OM:OMR PA:PAB PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PR:USD PS:ILS PT:EUR',
  'PW:USD PY:PYG QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG',
  'SE:SEK SG:SGD SH:SHP SI:EUR SJ:NOK SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP',
  'ST:STN SV:USD SX:XCG SY:SYP SZ:SZL TA:SHP TC:USD TD:XAF TG:XOF TH:THB TJ:TJS TK:NZD',
  'TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX US:USD',
  'UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND VU:VUV WF:XPF WS:WST XK:EUR',
  'YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG',
  ]
    .join(' ')
    .split(' ')
    .map((pair) => pair.split(':')),
);

export function currencyOfCountry(code) {
  return COUNTRY_CURRENCY[code] || null;
}
