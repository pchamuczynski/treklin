import { describe, expect, it } from 'vitest';
import { isRoadRefLabel, mapLabelExpression } from './mapLanguage';

describe('map labels', () => {
  it('asks for the chosen language before English and the local name', () => {
    expect(mapLabelExpression('pl')).toEqual([
      'coalesce',
      ['get', 'name_pl'],
      ['get', 'name:pl'],
      ['get', 'name_en'],
      ['get', 'name:en'],
      ['get', 'name'],
    ]);
    expect(mapLabelExpression('zh')).toContainEqual(['get', 'name:zh-Hans']);
    expect(mapLabelExpression('nb')).toContainEqual(['get', 'name:no']);
  });

  it('leaves road numbers alone', () => {
    expect(isRoadRefLabel(['to-string', ['get', 'ref']])).toBe(true);
    expect(isRoadRefLabel(['coalesce', ['get', 'name_en'], ['get', 'name']])).toBe(false);
  });
});
