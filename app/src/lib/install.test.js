import { describe, it, expect } from 'vitest';
import { ASK_AGAIN, GUIDES, chromeLink, readDevice, readRecord, safariLink, shouldAsk } from './install.js';
import en from '../i18n/en.js';
import ar from '../i18n/ar.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
const phone = (ua, more) => readDevice({ ua, touchPoints: 5, coarse: true, shortSide: 390, language: 'en-US', ...more });
const tablet = (ua, more) => phone(ua, { shortSide: 820, ...more });

describe('which phone and browser', () => {
  const cases = [
    ['Safari on iOS 27', phone(`${IPHONE} Version/27.1 Mobile/15E148 Safari/604.1`), 'iphone', 'safari27'],
    ['Safari on a later iOS', phone(`${IPHONE} Version/28.0 Mobile/15E148 Safari/604.1`), 'iphone', 'safari27'],
    ['Safari on iOS 26', phone(`${IPHONE} Version/26.4 Mobile/15E148 Safari/604.1`), 'iphone', 'safari26'],
    ['Safari on iOS 18', phone(`${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`), 'iphone', 'safariOld'],
    ['Safari on iOS 16', phone(`${IPHONE} Version/16.6 Mobile/15E148 Safari/604.1`), 'iphone', 'safariOld'],
    ['iPhone asked for the desktop site', phone(`${IPAD} Version/27.0 Safari/605.1.15`), 'iphone', 'safari27'],
    ['Chrome on iPhone', phone(`${IPHONE} CriOS/148.0.7000.10 Mobile/15E148 Safari/604.1`), 'iphone', 'appleShare'],
    ['Firefox on iPhone', phone(`${IPHONE} FxiOS/150.0 Mobile/15E148 Safari/605.1.15`), 'iphone', 'appleShare'],
    ['Edge on iPhone', phone(`${IPHONE} Version/18.0 EdgiOS/148.0 Mobile/15E148 Safari/605.1.15`), 'iphone', 'appleOther'],
    ['Instagram on iPhone', phone(`${IPHONE} Mobile/22F76 Instagram 380.0.0.28.109 (iPhone15,2; iOS 18_5; en_US)`), 'iphone', 'openSafari'],
    ['Facebook on iPhone', phone(`${IPHONE} Mobile/22F76 [FBAN/FBIOS;FBAV/512.0;FBDV/iPhone15,2]`), 'iphone', 'openSafari'],
    ['Google app on iPhone', phone(`${IPHONE} GSA/370.0 Mobile/15E148 Safari/604.1`), 'iphone', 'openSafari'],
    ['another app on iPhone', phone(`${IPHONE} Mobile/15E148`), 'iphone', 'openSafari'],
    ['iPad', tablet(`${IPAD} Version/27.0 Safari/605.1.15`), 'ipad', 'ipad'],
    ['older iPad', tablet(`${IPAD} Version/18.3 Safari/605.1.15`), 'ipad', 'ipadOld'],
    ['iPad, mobile site', tablet('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'), 'ipad', 'ipadOld'],
    ['Chrome on Android', phone(`${ANDROID} Chrome/148.0.0.0 Mobile Safari/537.36`), 'android', 'chrome'],
    ['Chrome on a large Android tablet', tablet('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36'), 'android', 'chrome'],
    ['Samsung Internet', phone(`${ANDROID} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`), 'android', 'openChrome'],
    ['Instagram on Android', phone('Mozilla/5.0 (Linux; Android 15; SM-S921B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/148.0.0.0 Mobile Safari/537.36 Instagram 380.0'), 'android', 'openChrome'],
    ['Firefox on Android', phone('Mozilla/5.0 (Android 15; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0'), 'android', 'firefox'],
    ['Edge on Android', phone(`${ANDROID} Chrome/148.0.0.0 Mobile Safari/537.36 EdgA/148.0.0.0`), 'android', 'androidOther'],
    ['Opera on Android', phone(`${ANDROID} Chrome/148.0.0.0 Mobile Safari/537.36 OPR/95.0`), 'android', 'androidOther'],
    ['Huawei', phone('Mozilla/5.0 (Linux; Android 12; ALN-LX9; HMSCore 6.13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.196 HuaweiBrowser/15.0 Mobile Safari/537.36'), 'android', 'androidOther'],
    ['Huawei without Android', phone('Mozilla/5.0 (Phone; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1 Mobile HuaweiBrowser/5.0'), 'android', 'androidOther'],
    ['Xiaomi', phone(`${ANDROID} Version/4.0 Chrome/123.0.0.0 Mobile Safari/537.36 XiaoMi/MiuiBrowser/14.20`), 'android', 'androidOther'],
    ['Windows', phone('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36', { touchPoints: 10, shortSide: 1080 }), 'computer', null],
    ['Mac', tablet(`${IPAD} Version/27.0 Safari/605.1.15`, { touchPoints: 0, coarse: false }), 'computer', null],
    ['Linux computer', tablet('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36', { coarse: false }), 'computer', null],
  ];
  it.each(cases)('%s', (_, device, system, guide) => {
    expect(device.system).toBe(system);
    expect(device.guide).toBe(guide);
  });

  it('knows the language and direction of the phone', () => {
    const at = (language) => phone(`${IPHONE} Version/27.0 Mobile/15E148 Safari/604.1`, { language });
    expect(at('ar-KW')).toMatchObject({ language: 'ar', rtl: true });
    expect(at('en-AE')).toMatchObject({ language: 'en', rtl: false });
    expect(at('hi-IN')).toMatchObject({ language: null, rtl: false });
    expect(at('ur-PK')).toMatchObject({ language: null, rtl: true });
    expect(at('arn')).toMatchObject({ language: null, rtl: false });
    expect(at(undefined)).toMatchObject({ language: null, rtl: false });
  });
});

describe('when to ask', () => {
  const at = Date.UTC(2026, 11, 27, 9);
  const no = { at, added: false };
  it('asks the first time', () => expect(shouldAsk(null, at)).toBe(true));
  it('"Not now" is a no for exactly 3 days, then it asks again, every time', () => {
    expect(ASK_AGAIN).toBe(72 * 3_600_000);
    expect(shouldAsk(no, at)).toBe(false);
    expect(shouldAsk(no, at + ASK_AGAIN - 1, true)).toBe(false);
    expect(shouldAsk(no, at + ASK_AGAIN)).toBe(true);
    expect(shouldAsk({ at: at + ASK_AGAIN, added: false }, at + 2 * ASK_AGAIN)).toBe(true);
  });
  it('never asks again once added, unless the phone says it was removed', () => {
    const yes = { at, added: true };
    expect(shouldAsk(yes, at + 400 * ASK_AGAIN)).toBe(false);
    expect(shouldAsk(yes, at + 1000, true)).toBe(false);
    expect(shouldAsk(yes, at + ASK_AGAIN, true)).toBe(true);
  });
  it('reads what was saved, also when it is damaged or from a clock that was wrong', () => {
    expect(readRecord(null, at)).toBe(null);
    expect(readRecord('nonsense', at)).toBe(null);
    expect(readRecord('{"at":"x"}', at)).toBe(null);
    expect(readRecord('null', at)).toBe(null);
    expect(readRecord(JSON.stringify({ at, added: true }), at + 5)).toEqual({ at, added: true });
    expect(readRecord(JSON.stringify({ at: at + 9e11, added: false }), at)).toEqual(no);
  });
});

describe('guides', () => {
  it('every step has a sentence in both languages', () => {
    for (const { install } of [en, ar]) {
      for (const step of new Set(Object.values(GUIDES).flat())) expect(install.steps[step], step).toBeTruthy();
    }
  });
  it('links that open the page in another browser', () => {
    const page = { host: 'app.example.com', pathname: '/jobs', search: '?a=1' };
    expect(safariLink(page)).toBe('x-safari-https://app.example.com/jobs?a=1');
    expect(chromeLink(page)).toMatch(/^intent:\/\/app\.example\.com\/jobs\?install#Intent;scheme=https;package=com\.android\.chrome;S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com.*;end$/);
  });
});
