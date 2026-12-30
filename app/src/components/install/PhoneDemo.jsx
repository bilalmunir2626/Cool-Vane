// A small phone that shows the steps like a film: the button to tap, the menu that opens, the icon on the home screen.
// Only a picture, made of boxes and icons. The same steps are written under it, also for screen readers.
import { BookOpen, Bookmark, ChevronDown, ChevronLeft, ChevronRight, Copy, Ellipsis, EllipsisVertical, Menu, Plus, RotateCw, Search, Share, SquarePlus, Star, X } from 'lucide-react';
import { BRAND } from '../../config.js';
import { LogoMark } from '../Logo.jsx';

const ICON = { strokeWidth: 2, 'aria-hidden': true };
const host = () => window.location.host;

/** Where the finger comes down. */
const Tap = ({ on }) => (on ? <i className="demo-tap" /> : null);

const Lines = ({ widths }) => widths.map((width, i) => <i key={i} className="demo-line" style={{ width: `${width}em` }} />); // eslint-disable-line react/no-array-index-key

/** The app in the browser, as a sketch. */
function AppPage() {
  return (
    <div className="demo-page">
      <div className="demo-page__top">
        <LogoMark size="1.9em" />
        <Lines widths={[6]} />
      </div>
      {[8, 6.5, 7.5, 6].map((width) => (
        <div className="demo-card" key={width}>
          <i className="demo-card__bar" />
          <span>
            <Lines widths={[width, width - 2.5]} />
          </span>
        </div>
      ))}
    </div>
  );
}

const Address = ({ icon, tap }) => (
  <span className="demo-address">
    <bdi dir="ltr">{host()}</bdi>
    {icon && (
      <span className="demo-address__end">
        {icon}
        <Tap on={tap} />
      </span>
    )}
  </span>
);

/** The bar of the browser, with the button of the first step. */
function Bar({ kind, tap }) {
  if (kind === 'floating27' || kind === 'floating26') {
    const first = kind === 'floating27';
    return (
      <div className="demo-bar demo-bar--floating">
        <span className="demo-round">
          {first ? <Menu {...ICON} /> : <ChevronLeft {...ICON} className="flip-rtl" />}
          <Tap on={tap && first} />
        </span>
        <Address />
        <span className="demo-round">
          {first ? <Copy {...ICON} className="demo-tabs" /> : <Ellipsis {...ICON} />}
          <Tap on={tap && !first} />
        </span>
      </div>
    );
  }
  if (kind === 'toolbar') {
    return (
      <div className="demo-bar demo-bar--toolbar">
        <Address />
        <div className="demo-tools">
          <ChevronLeft {...ICON} className="flip-rtl" />
          <ChevronRight {...ICON} className="flip-rtl demo-faint" />
          <span className="demo-tool">
            <Share {...ICON} />
            <Tap on={tap} />
          </span>
          <BookOpen {...ICON} />
          <Copy {...ICON} className="demo-tabs" />
        </div>
      </div>
    );
  }
  return (
    <div className="demo-bar demo-bar--top">
      {kind === 'inAddress' && <Address icon={<Share {...ICON} />} tap={tap} />}
      {kind === 'beside' && (
        <>
          <Address />
          <span className="demo-tool">
            <Share {...ICON} />
            <Tap on={tap} />
          </span>
          <Plus {...ICON} />
        </>
      )}
      {kind === 'dots' && (
        <>
          <Address />
          <span className="demo-tool">
            <EllipsisVertical {...ICON} />
            <Tap on={tap} />
          </span>
        </>
      )}
    </div>
  );
}

/** The small menu that opens from the button. */
function PopMenu({ on, className, children }) {
  return <div className={`demo-pop ${className}${on ? ' is-on' : ''}`}>{children}</div>;
}
function PopRow({ icon: Icon, label, width = 8, tap }) {
  return (
    <span className={`demo-pop__row${tap ? ' is-target' : ''}`}>
      {Icon ? <Icon {...ICON} /> : <i className="demo-dot" />}
      {label ? <b>{label}</b> : <Lines widths={[width]} />}
      <Tap on={tap} />
    </span>
  );
}

function RoundAction({ icon: Icon, label, tap }) {
  return (
    <span className="demo-action">
      <span className="demo-action__icon">
        <Icon {...ICON} />
        <Tap on={tap} />
      </span>
      {label ? <b>{label}</b> : <Lines widths={[3.4]} />}
    </span>
  );
}

function ListRow({ icon: Icon, label, width = 9, tap }) {
  return (
    <span className={`demo-list__row${tap ? ' is-target' : ''}`}>
      {label ? <b>{label}</b> : <Lines widths={[width]} />}
      <Icon {...ICON} />
      <Tap on={tap} />
    </span>
  );
}

/** Apple's share sheet: a row of round buttons (iOS 26 and later) or a list to scroll (before). */
function ShareSheet({ on, step, label, round }) {
  const open = step === 'addInList' || step === 'addAny' || (step === 'addToHome' && round === 'more');
  return (
    <div className={`demo-sheet demo-sheet--share${on ? ' is-on' : ''}${open ? ' is-list' : ''}`}>
      <div className="demo-sheet__site">
        <LogoMark size="2.6em" />
        <span>
          <b>{BRAND.name}</b>
          <Lines widths={[7]} />
        </span>
        <span className="demo-close">
          <X {...ICON} />
        </span>
      </div>
      <div className="demo-sheet__view">
        <div className="demo-sheet__scroll">
          <div className="demo-apps">
            {['#34c759', '#38a3e8', '#8b5cf6', '#f59e0b'].map((color) => (
              <i key={color} style={{ background: color }} />
            ))}
          </div>
          {open ? (
            <div className="demo-list">
              <ListRow icon={Copy} width={5} />
              <ListRow icon={Bookmark} width={9} />
              <ListRow icon={Star} width={7.5} />
              <ListRow icon={SquarePlus} label={label('addToHome')} tap={on} />
            </div>
          ) : (
            <div className="demo-actions">
              <RoundAction icon={Copy} />
              {round === 'row' ? <RoundAction icon={SquarePlus} label={label('addToHome')} tap={step === 'addToHome'} /> : <RoundAction icon={BookOpen} />}
              <RoundAction icon={Bookmark} />
              <RoundAction icon={ChevronDown} label={round === 'more' && label('viewMore')} tap={step === 'viewMore'} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AppName() {
  return (
    <div className="demo-app">
      <LogoMark size="4em" />
      <span>
        <b>{BRAND.name}</b>
        <bdi dir="ltr">{host()}</bdi>
      </span>
    </div>
  );
}

function AppleAdd({ on, label }) {
  return (
    <div className={`demo-sheet demo-sheet--add${on ? ' is-on' : ''}`}>
      <div className="demo-sheet__head">
        <span className="demo-close">
          <X {...ICON} />
        </span>
        <b>{label('addToHome')}</b>
        <span className="demo-add">
          {label('add')}
          <Tap on={on} />
        </span>
      </div>
      <AppName />
      <div className="demo-toggle">
        <Lines widths={[9]} />
        <i />
      </div>
    </div>
  );
}

function AndroidAdd({ on, label }) {
  return (
    <div className={`demo-dialog${on ? ' is-on' : ''}`}>
      <AppName />
      <div className="demo-dialog__end">
        <Lines widths={[4]} />
        <span className="demo-add">
          {label('install')}
          <Tap on={on} />
        </span>
      </div>
    </div>
  );
}

const APPS = ['#34c759', '#fbbf24', '#f472b6', '#38a3e8', '#a78bfa', null, '#fb7185', '#2dd4bf'];

/** The home screen, with the new icon. Also the picture at the top of the pop-up. */
export function HomeScreen({ on = true }) {
  return (
    <div className={`demo-home${on ? ' is-on' : ''}`}>
      <div className="demo-home__grid">
        {APPS.map((color) =>
          color ? (
            <span key={color}>
              <i style={{ '--app': color }} />
              <Lines widths={[3]} />
            </span>
          ) : (
            <span key="app" className="demo-home__new">
              <LogoMark size="4.4em" />
              <b>{BRAND.name}</b>
            </span>
          ),
        )}
      </div>
    </div>
  );
}

// What each guide looks like. edge: which end of the phone is in the picture.
const LOOKS = {
  safari27: { edge: 'bottom', bar: 'floating27', round: 'row' },
  safari26: { edge: 'bottom', bar: 'floating26', round: 'more' },
  safariOld: { edge: 'bottom', bar: 'toolbar' },
  ipad: { edge: 'top', bar: 'beside', round: 'more', wide: true },
  ipadOld: { edge: 'top', bar: 'beside', wide: true },
  appleShare: { edge: 'top', bar: 'inAddress' },
  appleOther: { edge: 'top', bar: 'inAddress' },
  chrome: { edge: 'top', bar: 'dots', android: true },
  firefox: { edge: 'top', bar: 'dots', android: true },
  androidOther: { edge: 'top', bar: 'dots', android: true },
};
const SHARE_STEPS = ['viewMore', 'addToHome', 'addInList', 'addAny'];
const ANDROID_MENU = ['chromeInstall', 'androidAdd'];

/** step: a step of the guide, or 'done'. label(key): the words as they are on this phone. rtl: the direction of the phone. */
export default function PhoneDemo({ guide, step, label, rtl }) {
  const { edge, bar, round, wide, android } = LOOKS[guide];
  const later = !['pageMenu', 'moreMenu', 'shareBottom', 'shareTop', 'shareBar', 'shareAny', 'androidMenu', 'anyMenu'].includes(step);
  const classes = ['demo', `demo--${edge}`, wide && 'demo--wide', android && 'demo--android'].filter(Boolean).join(' ');
  return (
    <div className={classes} aria-hidden="true" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="demo__phone">
        <div className="demo__screen">
          {edge === 'top' && (
            <div className="demo-status" dir="ltr">
              <b>9:41</b>
              <i />
            </div>
          )}
          {edge === 'top' && <Bar kind={bar} tap={!later} />}
          <AppPage />
          <i className={`demo-shade${later && step !== 'done' ? ' is-on' : ''}`} />
          {edge === 'bottom' && <Bar kind={bar} tap={!later} />}
          {(bar === 'floating27' || bar === 'floating26') && (
            <PopMenu on={step === 'share'} className={bar === 'floating27' ? 'demo-pop--start' : 'demo-pop--end'}>
              <PopRow icon={Share} label={label('share')} tap={step === 'share'} />
              <PopRow icon={Bookmark} width={8.5} />
              <PopRow icon={Search} width={7} />
              <PopRow icon={BookOpen} width={9} />
            </PopMenu>
          )}
          {android ? (
            <>
              <PopMenu on={ANDROID_MENU.includes(step)} className="demo-pop--dots">
                <PopRow width={6} />
                <PopRow width={8} />
                <PopRow icon={SquarePlus} label={label(guide === 'chrome' ? 'chromeInstall' : 'androidAdd')} tap={ANDROID_MENU.includes(step)} />
                <PopRow width={7} />
              </PopMenu>
              <AndroidAdd on={step === 'confirm'} label={label} />
            </>
          ) : (
            <>
              <ShareSheet on={SHARE_STEPS.includes(step)} step={step} label={label} round={round} />
              <AppleAdd on={step === 'add'} label={label} />
            </>
          )}
          <HomeScreen on={step === 'done'} />
        </div>
      </div>
    </div>
  );
}
