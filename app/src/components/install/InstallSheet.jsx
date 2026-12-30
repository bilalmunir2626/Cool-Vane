// The pop-up "Add to home screen". One tap where the browser can do it, and moving pictures of the steps where it can't.
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, BadgeCheck, Check, ChevronDown, Compass, Copy, Ellipsis, EllipsisVertical, ExternalLink, Maximize, Menu, Pointer, Share, SquarePlus } from 'lucide-react';
import { BRAND } from '../../config.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { translate, useI18n } from '../../i18n/I18nProvider.jsx';
import { prefersReducedMotion } from '../../lib/hooks.js';
import { GUIDES, askBrowser, chromeLink, lastAnswer, rememberAdded, rememberNotNow, safariLink } from '../../lib/install.js';
import { Button, Modal } from '../ui/index.js';
import PhoneDemo, { HomeScreen } from './PhoneDemo.jsx';

const STEP_TIME = 2_800;
const LAST_TIME = 3_600;

const ICONS = {
  pageMenu: Menu,
  moreMenu: Ellipsis,
  androidMenu: EllipsisVertical,
  anyMenu: EllipsisVertical,
  viewMore: ChevronDown,
  addToHome: SquarePlus,
  addInList: SquarePlus,
  addAny: SquarePlus,
};
// The words on the phone for each step. Where a browser changed them, the older ones too.
const LABELS = {
  share: ['share'],
  viewMore: ['viewMore'],
  addToHome: ['addToHome'],
  addInList: ['addToHome'],
  addAny: ['addToHome'],
  add: ['add'],
  chromeInstall: ['chromeInstall', 'androidAdd'],
  androidAdd: ['androidAdd', 'install'],
  confirm: ['install', 'add'],
};
// Where the real button is, on the browsers that have it at the bottom of the screen.
const REAL_BUTTON = { safari27: 'start', safari26: 'end', safariOld: 'middle' };

const Key = ({ icon: Icon }) => (
  <span className="install-key">
    <Icon size={16} strokeWidth={2.1} aria-hidden="true" />
  </span>
);

/** A sentence with pictures and words of the phone in the middle: "Tap {icon} next to the address". */
function Sentence({ text, parts }) {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    // eslint-disable-next-line react/no-array-index-key
    return <Fragment key={i}>{name ? parts[name] : piece}</Fragment>;
  });
}
const Word = ({ children }) => (
  <strong>
    <bdi>{children}</bdi>
  </strong>
);

/** The pop-up grows and shrinks smoothly when something else comes in it. */
function useSmoothHeight(view) {
  const boxRef = useRef(null);
  const before = useRef(null);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const from = before.current;
    const to = box.scrollHeight;
    if (from && from !== to && !prefersReducedMotion() && box.animate) {
      box.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 360, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    }
    return () => {
      before.current = box.offsetHeight;
    };
  }, [view]);
  return boxRef;
}

function Intro({ titleId, headRef, device, oneTap, again, onAsk, onGuide, onAdded, onNotNow, busy }) {
  const { t } = useI18n();
  const { access } = useAuth();
  const [copied, setCopied] = useState(false);
  const app = BRAND.name;
  const { guide } = device;
  const text = { openChrome: 'install.chromeText', openSafari: 'install.safariText' }[guide] ?? (access.isTechnician ? 'install.textTechnician' : 'install.text');

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <div className="install-hero">
        <div className="demo demo--hero" aria-hidden="true" dir={device.rtl ? 'rtl' : 'ltr'}>
          <div className="demo__phone">
            <div className="demo__screen">
              <HomeScreen />
            </div>
          </div>
        </div>
      </div>
      <h2 className="install__title" id={titleId} tabIndex={-1} ref={headRef} data-autofocus>
        {t('install.title', { app })}
      </h2>
      <p className="install__text">{t(text, { app })}</p>
      {GUIDES[guide].length > 0 && (
        <ul className="install-good">
          {[
            [Pointer, 'tap'],
            [Maximize, 'full'],
            [BadgeCheck, 'store'],
          ].map(([Icon, key]) => (
            <li key={key}>
              <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
              {t(`install.good.${key}`)}
            </li>
          ))}
        </ul>
      )}
      <div className="install__buttons">
        {guide === 'openChrome' && (
          <a className="btn btn--primary btn--lg btn--block" href={chromeLink(window.location)}>
            <ExternalLink size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon flip-rtl" />
            <span className="btn__label">{t('install.openChrome')}</span>
          </a>
        )}
        {guide === 'openSafari' && (
          <>
            <a className="btn btn--primary btn--lg btn--block" href={safariLink(window.location)}>
              <Compass size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('install.openSafari')}</span>
            </a>
            <Button variant="secondary" size="lg" block icon={copied ? Check : Copy} onClick={copy}>
              {t(copied ? 'install.copied' : 'install.copy')}
            </Button>
          </>
        )}
        {GUIDES[guide].length > 0 && (
          <Button size="lg" block icon={oneTap ? SquarePlus : undefined} loading={busy} onClick={oneTap ? onAsk : onGuide}>
            {t(oneTap ? 'install.add' : 'install.how')}
          </Button>
        )}
        <Button variant="ghost" size="lg" block onClick={onNotNow} disabled={busy}>
          {t('install.notNow')}
        </Button>
        {again && !oneTap && (
          <button type="button" className="install__already" onClick={onAdded}>
            {t('install.already')}
          </button>
        )}
      </div>
    </>
  );
}

/** The steps. The picture plays them one after the other, and a tap on a line shows that step. */
function Guide({ titleId, headRef, device, oneTap, busy, onAsk, onAdded }) {
  const { t, lang } = useI18n();
  const { guide, rtl } = device;
  const steps = GUIDES[guide];
  const [at, setAt] = useState(0); // steps.length: the icon is on the home screen
  const words = device.language ?? lang;
  const label = (key) => translate(words, `install.labels.${key}`);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const timer = setTimeout(() => setAt((at + 1) % (steps.length + 1)), at === steps.length ? LAST_TIME : STEP_TIME);
    return () => clearTimeout(timer);
  }, [at, steps.length]);

  // What to do when the button is not there. Both have their place, so nothing moves when they change.
  const hints = { safari27: ['hintMenu', 'hintMore'], safari26: ['hintMenu'] }[guide] ?? [];
  const hint = { 0: hints[0], [steps.indexOf('addToHome')]: hints[1] }[at];
  const side = REAL_BUTTON[guide];
  // On a phone in Arabic the button is on the other side of the screen, also when the app is in English.
  const physical = side === 'middle' ? side : { start: rtl ? 'right' : 'left', end: rtl ? 'left' : 'right' }[side];

  return (
    <>
      <h2 className="install__title install__title--guide" id={titleId} tabIndex={-1} ref={headRef} data-autofocus>
        {t('install.guideTitle')}
      </h2>
      <div className="install-guide">
        <PhoneDemo guide={guide} step={steps[at] ?? 'done'} label={label} rtl={rtl} />
        <div>
          <ol className="install-steps">
            {steps.map((step, i) => {
              const [first, second] = LABELS[step] ?? [];
              return (
                <li key={step}>
                  <button type="button" className={`install-step${i === at ? ' is-on' : ''}${i < at ? ' is-done' : ''}`} aria-current={i === at ? 'step' : undefined} onClick={() => setAt(i)}>
                    <span className="install-step__no num" aria-hidden="true">
                      {i < at ? <Check size={14} strokeWidth={3} /> : new Intl.NumberFormat('en').format(i + 1)}
                    </span>
                    <span className="install-step__text">
                      <Sentence
                        text={t(`install.steps.${step}`)}
                        parts={{ icon: <Key icon={ICONS[step] ?? Share} />, label: first && <Word>{label(first)}</Word>, label2: second && <Word>{label(second)}</Word> }}
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {hints.length > 0 && (
            <div className="install-hints">
              {hints.map((key) => (
                <p key={key} className={key === hint ? 'is-on' : undefined}>
                  <Sentence text={t(`install.${key}`)} parts={{ icon: <Key icon={key === 'hintMenu' ? ICONS[steps[0]] : ChevronDown} />, share: <Key icon={Share} />, label: <Word>{label('viewMore')}</Word> }} />
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="install__foot">
        {oneTap ? (
          <Button size="lg" block icon={SquarePlus} loading={busy} onClick={onAsk}>
            {t('install.add')}
          </Button>
        ) : (
          <Button variant="secondary" size="lg" block onClick={onAdded}>
            {t('install.done')}
          </Button>
        )}
        {side && device.system === 'iphone' && (
          <p className={`install-here install-here--${physical}`} aria-hidden="true">
            <ArrowDown size={20} strokeWidth={2.4} />
            <span>{t('install.here')}</span>
          </p>
        )}
      </div>
    </>
  );
}

function Added({ titleId, headRef, device, onClose }) {
  const { t } = useI18n();
  return (
    <div className="install-added">
      <span className="install-added__icon" aria-hidden="true">
        <img src="/icons/apple-touch-icon.png" alt="" width="84" height="84" />
        <i>
          <Check size={18} strokeWidth={3.2} />
        </i>
      </span>
      <h2 className="install__title" id={titleId} tabIndex={-1} ref={headRef} data-autofocus>
        {t('install.addedTitle', { app: BRAND.name })}
      </h2>
      <p className="install__text">{t(device.system === 'android' ? 'install.addedAndroid' : 'install.addedApple')}</p>
      <div className="install__buttons">
        <Button size="lg" block onClick={onClose}>
          {t('install.ok')}
        </Button>
      </div>
    </div>
  );
}

/** install: what the browser offers (lib/install.js). Opened from Settings, the steps come at once. */
export default function InstallSheet({ open, device, install, onClose }) {
  const titleId = useId();
  const headRef = useRef(null);
  const [view, setView] = useState('intro');
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);
  const steps = GUIDES[device.guide].length > 0;
  const oneTap = Boolean(install.offer) && steps;

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setAgain(lastAnswer() !== null);
      setView(install.open && steps && !oneTap ? 'guide' : 'intro');
    }
  }
  // Added from the menu of the browser while this is open.
  if (open && install.added && view !== 'added') setView('added');

  const boxRef = useSmoothHeight(view);
  const lastView = useRef(view);
  useEffect(() => {
    if (open && lastView.current !== view) headRef.current?.focus({ preventScroll: true });
    lastView.current = view;
  }, [open, view]);

  function close() {
    if (view !== 'added') rememberNotNow();
    onClose();
  }
  const closeRef = useRef(close);
  closeRef.current = close;

  // The back button of an Android phone closes this, instead of leaving the page.
  useEffect(() => {
    if (!open || !('CloseWatcher' in window)) return undefined;
    const watcher = new window.CloseWatcher();
    watcher.onclose = () => closeRef.current();
    return () => {
      watcher.onclose = null;
      watcher.destroy();
    };
  }, [open]);

  async function ask() {
    setBusy(true);
    const answer = await askBrowser();
    setBusy(false);
    if (answer === 'accepted') added();
    else if (answer === 'dismissed') close();
    else showGuide();
  }
  function added() {
    rememberAdded();
    setView('added');
  }
  function showGuide() {
    rememberNotNow(); // they leave this page now to do it: when they come back, don't ask right away
    setView('guide');
  }

  const shared = { titleId, headRef, device, oneTap, busy, onAsk: ask, onAdded: added };
  return (
    <Modal open={open} onClose={close} dismissable={!busy} size="sm" className="sheet--install" labelledBy={titleId}>
      <div className="install" ref={boxRef}>
        <div className="install__view" key={view}>
          {view === 'intro' && <Intro {...shared} again={again} onGuide={showGuide} onNotNow={close} />}
          {view === 'guide' && <Guide {...shared} />}
          {view === 'added' && <Added {...shared} onClose={close} />}
        </div>
      </div>
    </Modal>
  );
}
