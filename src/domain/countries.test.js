import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/translate';
import {
  countriesAlong,
  countriesEnteredBetween,
  countryReached,
  describeCountryArrival,
  localizedCountryName,
} from './countries';

const line = (lngFrom, lngTo, step = 0.005) => {
  const path = [];
  const direction = lngTo >= lngFrom ? 1 : -1;
  for (let lng = lngFrom; direction > 0 ? lng <= lngTo : lng >= lngTo; lng += direction * step) {
    path.push([50, Number(lng.toFixed(5))]);
  }
  return path;
};

describe('countriesAlong', () => {
  const zones = (lng) => {
    if (lng < 0.05) return 'AA';
    if (lng < 0.15) return 'BB';
    if (lng < 0.2) return null;
    if (lng < 0.26) return 'AA';
    return 'CC';
  };

  it('lists each country once, at the first point the route enters it', () => {
    const visits = countriesAlong(line(0, 0.35), zones);
    expect(visits.map((visit) => visit.code)).toEqual(['AA', 'BB', 'CC']);
    expect(visits.map((visit) => visit.name)).toEqual(['AA', 'BB', 'CC']);
    expect(visits[0].at).toBe(0);
    expect(visits[1].at).toBeGreaterThan(0.1);
    expect(visits[1].at).toBeLessThan(0.2);
    expect(visits[2].at).toBeGreaterThan(visits[1].at);
  });

  it('returns nothing for a path that never touches land', () => {
    expect(countriesAlong(line(0, 0.1), () => null)).toEqual([]);
    expect(countriesAlong([[50, 10]])).toEqual([]);
  });

  it('finds Poland and then Germany on the road from Warsaw toward Berlin', () => {
    const path = line(21.01, 13.4, 0.05).map(([, lng]) => [52.2 + (lng - 21.01) * -0.04, lng]);
    const visits = countriesAlong(path);
    expect(visits[0]).toMatchObject({ code: 'PL', name: 'Poland' });
    expect(visits.map((visit) => visit.code)).toContain('DE');
    const germany = visits.find((visit) => visit.code === 'DE');
    expect(germany.at).toBeGreaterThan(0);
    expect(germany.name).toBe('Germany');
  });
});

describe('reaching a country', () => {
  const countries = [
    { code: 'PL', name: 'Poland', at: 0 },
    { code: 'DE', name: 'Germany', at: 0.4 },
    { code: 'DK', name: 'Denmark', at: 0.7 },
  ];

  it('keeps every flag unreached until the marker moves', () => {
    expect(countries.filter((country) => countryReached(country, 0))).toEqual([]);
    expect(countries.filter((country) => countryReached(country, 0.2)).map((country) => country.code)).toEqual(['PL']);
    expect(countries.filter((country) => countryReached(country, 0.4)).map((country) => country.code)).toEqual(['PL', 'DE']);
  });

  it('reports only the borders crossed by an increase in progress', () => {
    expect(countriesEnteredBetween(countries, 0, 0.5).map((country) => country.code)).toEqual(['PL', 'DE']);
    expect(countriesEnteredBetween(countries, 0.5, 0.8).map((country) => country.code)).toEqual(['DK']);
    expect(countriesEnteredBetween(countries, 0.8, 0.5)).toEqual([]);
    expect(countriesEnteredBetween(countries, 0.5, 0.5)).toEqual([]);
  });
});

describe('describeCountryArrival', () => {
  afterEach(() => setLanguage('en'));

  it('names the country and the route', () => {
    expect(describeCountryArrival({ routeName: 'Nordcap', name: 'Germany' })).toBe('You entered Germany on Nordcap.');
  });

  it('names the country in the language chosen in the menu', () => {
    setLanguage('pl');
    expect(localizedCountryName('DE', 'Germany')).toBe('Niemcy');
    expect(describeCountryArrival({ routeName: 'Nordcap', code: 'DE', name: 'Germany' })).toBe(
      'Wjechałeś do kraju Niemcy na trasie Nordcap.',
    );
  });
});
