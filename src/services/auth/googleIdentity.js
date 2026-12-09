/**
 * Google Identity Services (GIS) - renders Google's "Sign in with Google" button and
 * hands the resulting ID token to a callback. The token is only sent to our server,
 * which verifies it; it is never stored in the browser.
 * https://developers.google.com/identity/gsi/web
 */
import { config } from '../../config/env';

const GIS_SRC = 'https://accounts.google.com/gsi/client';

let gisPromise = null;
let loadedLocale = null;
let generation = 0;

const dropGis = () => {
  document.querySelector('script[data-gis]')?.remove();
  try {
    delete window.google;
  } catch {
    window.google = undefined;
  }
  gisPromise = null;
  loadedLocale = null;
  initialized = false;
};

/** Google's button follows the `hl` on the script, not the page language. */
const loadGis = (locale) => {
  if (gisPromise && loadedLocale === locale) return gisPromise;
  const mine = ++generation;
  dropGis();
  loadedLocale = locale;
  gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${GIS_SRC}?hl=${encodeURIComponent(locale)}`;
    script.async = true;
    script.dataset.gis = locale;
    script.onload = () => {
      if (mine !== generation) return;
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else reject(new Error('Google sign-in failed to load'));
    };
    script.onerror = () => {
      if (mine !== generation) return;
      dropGis();
      reject(new Error('Google sign-in failed to load'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
};

let currentHandler = null;
let initialized = false;

/**
 * Renders the Google button into `element`. `onCredential` receives the ID token.
 * @returns {Promise<void>}
 */
export const renderGoogleButton = async (element, { onCredential, text = 'continue_with', locale = 'en' }) => {
  const gis = await loadGis(locale);
  if (!element?.isConnected) return;
  currentHandler = onCredential;
  if (!initialized) {
    gis.initialize({
      client_id: config.googleClientId,
      callback: (response) => currentHandler?.(response.credential),
      ux_mode: 'popup',
      use_fedcm_for_button: true,
    });
    initialized = true;
  }
  element.replaceChildren();
  const width = Math.max(200, Math.min(400, Math.floor(element.clientWidth) || 280));
  gis.renderButton(element, { type: 'standard', theme: 'outline', size: 'large', text, shape: 'rectangular', width });
};

/** Stops Google from auto-selecting the account after the user signs out. */
export const disableGoogleAutoSelect = () => window.google?.accounts?.id?.disableAutoSelect();
