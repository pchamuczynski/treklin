import { describe, expect, it } from 'vitest';
import {
  germanUmlautQuery,
  joinLegs,
  labelFromPhoton,
  legFromResponse,
  matchesUmlautQuery,
  mergePlaceChoices,
  mergeUmlautHits,
  photonLanguage,
  toSuggestion,
} from './index';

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

  it('names a map point from the city and skips a postcode', () => {
    expect(
      labelFromPhoton({
        properties: {
          osm_key: 'place',
          osm_value: 'postcode',
          name: '00-024',
          city: 'Warsaw',
          state: 'Masovian Voivodeship',
          country: 'Poland',
        },
      }),
    ).toBe('Warsaw, Poland');
    expect(
      labelFromPhoton({
        properties: { street: 'Marszałkowska', name: 'Marszałkowska', city: 'Warsaw', country: 'Poland' },
      }),
    ).toBe('Marszałkowska, Warsaw, Poland');
  });

  it('treats German ae, oe and ue as umlauts and keeps a real spelling ahead of a lookalike', () => {
    expect(germanUmlautQuery('goetti')).toBe('götti');
    expect(germanUmlautQuery('Goettingen')).toBe('Göttingen');
    expect(germanUmlautQuery('KOELN')).toBe('KÖLN');
    expect(germanUmlautQuery('Duesseldorf')).toBe('Düsseldorf');
    expect(germanUmlautQuery('Aachen')).toBeNull();

    const cologne = { id: 1, name: 'Kolonia', admin4: 'Köln', population: 1_000_000 };
    const village = { id: 2, name: 'Koelnoah', population: 0 };
    const baena = { id: 3, name: 'Baena', population: 20_000 };
    const banan = { id: 4, name: 'Banan', population: 500_000 };
    expect(matchesUmlautQuery(cologne, 'Köln')).toBe(true);
    expect(matchesUmlautQuery({ id: 5, name: 'Getynga', admin4: 'Göttingen' }, 'götti')).toBe(true);
    expect(matchesUmlautQuery(banan, 'Bäna')).toBe(false);
    expect(mergeUmlautHits([village], [cologne], 'Köln').map((place) => place.id)).toEqual([1, 2]);
    expect(mergeUmlautHits([baena], [banan], 'Bäna').map((place) => place.id)).toEqual([3]);
  });

  it('offers every distinct city when a name matches more than one place', () => {
    const italy = { id: 'it', name: 'Cologne', country: 'Italy', latitude: 45.58, longitude: 9.94, population: 7000 };
    const germany = { id: 'de', name: 'Cologne', country: 'Germany', latitude: 50.94, longitude: 6.96, population: 1_000_000, kind: 'city' };
    const vienna = { id: 'vie', name: 'Vienna', country: 'Austria', latitude: 48.21, longitude: 16.37, population: 500_000, kind: 'city' };
    const vientiane = { id: 'vte', name: 'Wientian', country: 'Laos', latitude: 17.97, longitude: 102.6, population: 840_000 };
    const beijing = { id: 'bj', name: 'Pekin', country: 'Chiny', latitude: 39.91, longitude: 116.4, population: 10_000_000 };
    expect(mergePlaceChoices([italy], [], [germany]).map((place) => place.id)).toEqual(['de', 'it']);
    expect(mergePlaceChoices([vientiane], [], [vienna]).map((place) => place.id)).toEqual(['vie', 'vte']);
    expect(mergePlaceChoices([beijing], [], [{ ...beijing, id: 'photon-bj', kind: 'city' }]).map((place) => place.id)).toEqual(['bj']);
    const villages = Array.from({ length: 6 }, (_, index) => ({
      id: `village-${index}`,
      name: 'Cologne',
      country: 'France',
      latitude: 43 + index * 0.4,
      longitude: 1,
      population: 1000,
    }));
    expect(mergePlaceChoices(villages, [germany], []).map((place) => place.id)[0]).toBe('de');
    const localScript = { id: 'local', name: '北京市', country: '中国', latitude: 39.91, longitude: 116.4, population: 1 };
    const latin = { id: 'latin', name: 'Beijing', country: 'China', latitude: 39.91, longitude: 116.4, population: 500_000, kind: 'city' };
    expect(mergePlaceChoices([localScript], [], [latin], { latinNames: true })[0].name).toBe('Beijing');
  });

  it('asks Photon only for a language it accepts', () => {
    expect(photonLanguage('de')).toBe('de');
    expect(photonLanguage('en')).toBe('en');
    expect(photonLanguage('fr')).toBe('fr');
    expect(photonLanguage('pl')).toBe('default');
    expect(photonLanguage('ja')).toBe('default');
  });

  it('drops an admin area that repeats the city name', () => {
    const place = { id: 2950159, name: 'Berlin', admin1: 'Berlin', country: 'Germany' };
    expect(toSuggestion(place)).toMatchObject({ mainText: 'Berlin', secondaryText: 'Germany' });
  });
});
