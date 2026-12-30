// Phones and tablets, after signing in: "Add CoolVane to your home screen". It waits until the page has loaded and the
// person is not busy with something. "Not now" is a no for 3 days (lib/install.js).
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { canOffer, closeInstall, installState, isHomeScreenApp, isInstalled, lastAnswer, onInstallChange, rememberAdded, shouldAsk, thisDevice } from '../../lib/install.js';
import { isBusy } from '../../lib/busy.js';
import InstallSheet from './InstallSheet.jsx';

const LOOK_EVERY = 600;
const CALM = 2_400; // nothing open and nobody typing for this long
const WAIT_FOR_OFFER = 45_000; // the browser's own offer comes after about 30 seconds in the app

export default function InstallPrompt() {
  const install = useSyncExternalStore(onInstallChange, installState);
  const [device] = useState(thisDevice);
  const [asking, setAsking] = useState(false);
  const applies = device.system !== 'computer' && !isHomeScreenApp();
  const open = applies && (asking || install.open);

  useEffect(() => {
    if (!applies || open) return undefined;
    // Only browsers that can offer it, and only where we use that offer.
    const mayOffer = device.system === 'android' && device.guide !== 'openChrome' && canOffer();
    let calm = 0;
    let waited = 0;
    let timer = null;

    async function look() {
      if (isBusy()) {
        calm = 0;
        return;
      }
      calm += LOOK_EVERY;
      if (calm < CALM) return;
      const { offer, asked } = installState();
      if (!asked && !shouldAsk(lastAnswer(), Date.now(), Boolean(offer))) {
        stop();
        return;
      }
      if (mayOffer && !offer) {
        waited += LOOK_EVERY;
        if (waited < WAIT_FOR_OFFER) return;
        stop();
        if (await isInstalled()) {
          rememberAdded();
          return;
        }
      }
      stop();
      setAsking(true);
    }
    function stop() {
      clearInterval(timer);
      timer = null;
    }
    function start() {
      if (document.visibilityState === 'visible' && !timer) {
        calm = 0;
        timer = setInterval(look, LOOK_EVERY);
      }
    }
    start();
    // A page can stay open for days: when the person comes back to it, the 3 days may be over.
    document.addEventListener('visibilitychange', start);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', start);
    };
  }, [applies, open, device]);

  const close = useCallback(() => {
    setAsking(false);
    closeInstall();
  }, []);

  return applies ? <InstallSheet open={open} device={device} install={install} onClose={close} /> : null;
}
