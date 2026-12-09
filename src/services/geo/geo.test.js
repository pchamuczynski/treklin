import { describe, expect, it } from 'vitest';
import { toSuggestion } from './index';

describe('place suggestions', () => {
  it('builds a readable label from a city', () => {
    const place = { id: 3099434, name: 'Gdańsk', admin1: 'Pomerania', country: 'Poland' };
    expect(toSuggestion(place)).toEqual({
      id: '3099434',
      description: 'Gdańsk, Pomerania, Poland',
      mainText: 'Gdańsk',
      secondaryText: 'Pomerania, Poland',
    });
  });

  it('drops an admin area that repeats the city name', () => {
    const place = { id: 2950159, name: 'Berlin', admin1: 'Berlin', country: 'Germany' };
    expect(toSuggestion(place)).toMatchObject({ mainText: 'Berlin', secondaryText: 'Germany' });
  });
});
