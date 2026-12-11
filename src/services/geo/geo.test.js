import { describe, expect, it } from 'vitest';
import { joinLegs, legFromResponse, toSuggestion } from './index';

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

  it('joins a ferry gap onto the first leg and ignores a router miss', () => {
    const direct = {
      coordinates: [
        [52, 21],
        [37, 130],
      ],
      distance: 100,
      duration: 10,
    };
    const rest = {
      coordinates: [
        [37, 130],
        [35.6, 139.7],
      ],
      distance: 50,
      duration: 5,
    };
    expect(joinLegs(direct, rest)).toEqual({
      coordinates: [
        [52, 21],
        [37, 130],
        [35.6, 139.7],
      ],
      distance: 150,
      duration: 15,
    });
    expect(legFromResponse({ code: 'NoRoute' })).toBeNull();
    expect(
      legFromResponse({
        code: 'Ok',
        routes: [{ geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', distance: 1, duration: 1 }],
        waypoints: [{ distance: 10 }, { distance: 4, location: [-120.2, 38.5] }],
      }).snaps,
    ).toEqual([10, 4]);
  });

  it('drops an admin area that repeats the city name', () => {
    const place = { id: 2950159, name: 'Berlin', admin1: 'Berlin', country: 'Germany' };
    expect(toSuggestion(place)).toMatchObject({ mainText: 'Berlin', secondaryText: 'Germany' });
  });
});
