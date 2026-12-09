/** Languages offered in the user menu. Labels stay in each language. */
export const LANGUAGES = Object.freeze([
  { id: 'en', label: 'English', locale: 'en-US', geocoder: 'en' },
  { id: 'pl', label: 'Polski', locale: 'pl-PL', geocoder: 'pl' },
  { id: 'fr', label: 'Français', locale: 'fr-FR', geocoder: 'fr' },
  { id: 'de', label: 'Deutsch', locale: 'de-DE', geocoder: 'de' },
  { id: 'es', label: 'Español', locale: 'es-ES', geocoder: 'es' },
  { id: 'nb', label: 'Norsk', locale: 'nb-NO', geocoder: 'no', google: 'no' },
  { id: 'pt', label: 'Português', locale: 'pt-PT', geocoder: 'pt' },
  { id: 'uk', label: 'Українська', locale: 'uk-UA', geocoder: 'uk' },
  { id: 'ja', label: '日本語', locale: 'ja-JP', geocoder: 'ja' },
  { id: 'zh', label: '中文', locale: 'zh-CN', geocoder: 'zh', google: 'zh-CN' },
]);

export const LANGUAGE_IDS = Object.freeze(LANGUAGES.map((language) => language.id));

export const languageById = (id) => LANGUAGES.find((language) => language.id === id) ?? LANGUAGES[0];

/** Locale Google uses for its own sign-in button. */
export const googleLocale = (id) => {
  const language = languageById(id);
  return language.google ?? language.id;
};
