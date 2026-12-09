import { LANGUAGE_IDS, languageById } from './languages.js';
import { messages } from './messages/index.js';

const STORAGE_KEY = 'mapRunner:v2:language';

const listeners = new Set();

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

const browserLanguage = () => {
  const tag = globalThis.navigator?.language?.toLowerCase() ?? '';
  if (tag.startsWith('no') || tag.startsWith('nb') || tag.startsWith('nn')) return 'nb';
  const code = tag.slice(0, 2);
  return LANGUAGE_IDS.includes(code) ? code : 'en';
};

const readStoredLanguage = () => {
  const stored = storage()?.getItem(STORAGE_KEY);
  if (LANGUAGE_IDS.includes(stored)) return stored;
  return browserLanguage();
};

let current = readStoredLanguage();

const applyDocumentLanguage = (id) => {
  const root = globalThis.document?.documentElement;
  if (root) root.lang = id;
  const description = globalThis.document?.querySelector('meta[name="description"]');
  if (description) description.setAttribute('content', translate('meta.description'));
};

export const getLanguage = () => current;

export const getLocale = () => languageById(current).locale;

export const getGeocoderLanguage = () => languageById(current).geocoder;

export const subscribeLanguage = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const setLanguage = (id) => {
  if (!LANGUAGE_IDS.includes(id) || id === current) return;
  current = id;
  storage()?.setItem(STORAGE_KEY, id);
  applyDocumentLanguage(id);
  listeners.forEach((listener) => listener());
};

export const translate = (key, vars = {}) => {
  const template = messages[current]?.[key] ?? messages.en[key] ?? key;
  return String(template).replace(/\{(\w+)\}/g, (_, name) => (vars[name] == null ? '' : String(vars[name])));
};

/** Known English sentences produced outside the interface, shown in the current language. */
const SENTENCES = {
  'Enter a start location': 'sentence.enterStart',
  'Enter a destination': 'sentence.enterDestination',
  'Select at least one activity': 'sentence.selectActivity',
  'Select at least one workout type to import': 'sentence.importTypes',
  'Enter a valid date': 'sentence.validDate',
  'Date cannot be in the future': 'sentence.futureDate',
  'Select an activity': 'sentence.selectOneActivity',
  'Distance must be greater than 0': 'sentence.distancePositive',
  'Distance is unrealistically large': 'sentence.distanceLarge',
  'Enter a valid date range.': 'sentence.dateRange',
  'The end date cannot be in the future.': 'sentence.endFuture',
  'Choose a period of at most a year.': 'sentence.oneYear',
  'Your session has ended. Please sign in again.': 'auth.sessionEnded',
  'That confirmation link is no longer valid.': 'auth.linkInvalid',
  'Name saved.': 'account.nameSaved',
  'Password saved.': 'account.passwordSaved',
  'Password saved. You can sign in with it.': 'account.passwordSet',
  'Saved.': 'common.saved',
  'Could not save your name.': 'account.nameFailed',
  'Could not save your password.': 'account.passwordFailed',
  'Could not save this setting.': 'account.saveFailed',
  'Could not delete your account.': 'account.deleteFailed',
  'Enter the same password twice.': 'account.passwordMismatch',
  'Could not send this invitation.': 'community.inviteFailed',
  'Could not accept this invitation.': 'community.acceptFailed',
  'Could not reject this invitation.': 'community.rejectFailed',
  'Could not cancel this invitation.': 'community.cancelFailed',
  'Could not end this friendship.': 'community.unfriendFailed',
  'Could not sign out. Check your connection.': 'menu.logOutFailed',
  'Could not close the notifications.': 'notifications.closeFailed',
  'Connect Strava or Garmin from the account menu first.': 'past.connectFirst',
  'Choose a service to import from.': 'past.chooseService',
  "No workouts of this route's activity types in that period.": 'past.noneInPeriod',
  'Could not load workouts.': 'past.loadFailed',
  'Select at least one workout.': 'past.selectOne',
};

export const translateText = (text) => {
  if (!text) return '';
  const prefix = 'Location not found: ';
  if (String(text).startsWith(prefix)) return translate('route.notFound', { place: String(text).slice(prefix.length) });
  const passwordShort = String(text).match(/^Password must be at least (\d+) characters$/);
  if (passwordShort) return translate('account.passwordShort', { count: passwordShort[1] });
  if (messages.en[text]) return translate(text);
  const key = SENTENCES[text];
  return key ? translate(key) : String(text);
};

export const activityName = (activity) => {
  const key = `activity.${activity}`;
  const text = translate(key);
  return text === key ? String(activity ?? '') : text;
};

applyDocumentLanguage(current);
