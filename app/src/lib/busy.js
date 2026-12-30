// Is the person in the middle of something? A pop-up that comes by itself waits until they are not.
export const isBusy = () =>
  document.visibilityState !== 'visible' || Boolean(document.querySelector('.sheet, .menu__list, .toast, .skeleton')) || Boolean(document.activeElement?.closest('input, textarea, select'));
