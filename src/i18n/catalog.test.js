import { describe, expect, it } from 'vitest';
import { LANGUAGE_IDS } from './languages.js';
import { messages } from './messages/index.js';

describe('language catalogs', () => {
  const english = Object.keys(messages.en).sort();

  it('covers every language in the menu', () => {
    expect(Object.keys(messages).sort()).toEqual([...LANGUAGE_IDS].sort());
  });

  it('gives every language the same keys as English', () => {
    for (const id of LANGUAGE_IDS) {
      const keys = Object.keys(messages[id]).sort();
      expect(keys, id).toEqual(english);
      for (const key of keys) {
        expect(String(messages[id][key]).trim(), `${id}:${key}`).not.toBe('');
      }
    }
  });
});
