import { useSyncExternalStore } from 'react';
import { getLanguage, setLanguage, subscribeLanguage, translate } from './translate.js';

/** Current language, a setter, and `t`. Subscribing here redraws the component when the language changes. */
export const useI18n = () => {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  return { language, setLanguage, t: translate };
};
