/**
 * OpenFreeMap stores a place's name in the local language as `name`, and translations
 * as `name_pl` / `name:pl`. Road numbers stay on `ref` and are not translated.
 */
const EXTRA_KEYS = Object.freeze({
  nb: ['name_no', 'name:no'],
  zh: ['name_zh-Hans', 'name:zh-Hans'],
});

export const mapLabelExpression = (language) => {
  const id = language || 'en';
  const keys = [`name_${id}`, `name:${id}`, ...(EXTRA_KEYS[id] ?? []), 'name_en', 'name:en', 'name'];
  return ['coalesce', ...[...new Set(keys)].map((key) => ['get', key])];
};

export const isRoadRefLabel = (textField) =>
  Array.isArray(textField) &&
  textField[0] === 'to-string' &&
  Array.isArray(textField[1]) &&
  textField[1][0] === 'get' &&
  textField[1][1] === 'ref';

/** Points every place label at the chosen language, then English, then the local name. */
export const applyMapLanguage = (map, language) => {
  const expression = mapLabelExpression(language);
  for (const layer of map.getStyle()?.layers ?? []) {
    const field = layer.layout?.['text-field'];
    if (layer.type !== 'symbol' || !field || isRoadRefLabel(field)) continue;
    map.setLayoutProperty(layer.id, 'text-field', expression);
  }
};
