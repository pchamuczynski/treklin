import { useCallback, useEffect, useRef, useState } from 'react';
import { countriesAlong, countriesEnteredBetween } from '../domain/countries';
import { getProgress } from '../domain/route';

/**
 * Notices for countries the progress marker enters after the page has loaded.
 * The countries already reached when a route first appears are not announced.
 */
export const useCountryArrivals = (routes, status) => {
  const seen = useRef(null);
  const [arrivals, setArrivals] = useState([]);

  useEffect(() => {
    if (status !== 'ready') {
      seen.current = null;
      setArrivals((current) => (current.length === 0 ? current : []));
      return;
    }

    const current = routes.map((route) => ({
      id: route.id,
      name: route.name,
      progress: getProgress(route),
      countries: countriesAlong(route.coordinates),
    }));
    const previous = seen.current;
    seen.current = current;
    if (!previous) return;

    const previousById = new Map(previous.map((route) => [route.id, route]));
    const next = [];
    for (const route of current) {
      const prior = previousById.get(route.id);
      if (!prior) continue;
      const sameBorders =
        prior.countries.length === route.countries.length &&
        prior.countries.every((country, index) => country.code === route.countries[index].code && country.at === route.countries[index].at);
      if (!sameBorders) continue;
      for (const country of countriesEnteredBetween(route.countries, prior.progress, route.progress)) {
        next.push({
          id: `${route.id}:${country.code}`,
          routeName: route.name,
          code: country.code,
          name: country.name,
        });
      }
    }
    if (next.length > 0) {
      setArrivals((current) => {
        const known = new Set(current.map((arrival) => arrival.id));
        const added = next.filter((arrival) => !known.has(arrival.id));
        return added.length > 0 ? [...current, ...added] : current;
      });
    }
  }, [routes, status]);

  const dismissArrival = useCallback((id) => {
    setArrivals((current) => current.filter((arrival) => arrival.id !== id));
  }, []);
  const dismissArrivals = useCallback(() => setArrivals([]), []);

  return { arrivals, dismissArrival, dismissArrivals };
};
