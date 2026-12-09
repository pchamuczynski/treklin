import { useEffect, useMemo, useState } from 'react';
import { countriesAlong, countryReached, localizedCountryName } from '../domain/countries';
import { useI18n } from '../i18n/useI18n';
import { getProgress } from '../domain/route';
import './RouteBadges.css';

const flagLoaders = new Map(
  Object.entries(
    import.meta.glob('../../node_modules/flag-icons/flags/4x3/*.svg', {
      query: '?url',
      import: 'default',
    }),
  ).map(([path, loader]) => [path.split('/').pop().replace('.svg', ''), loader]),
);

export const CountryFlag = ({ code, name, reached }) => {
  const { t } = useI18n();
  const [url, setUrl] = useState(null);

  useEffect(() => {
    const loader = flagLoaders.get(code.toLowerCase());
    if (!loader) return undefined;
    let cancelled = false;
    Promise.resolve(loader()).then((next) => {
      if (!cancelled) setUrl(next);
    });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const shown = localizedCountryName(code, name);
  const label = t(reached ? 'route.reached' : 'route.ahead', { name: shown });
  return (
    <span className={`route-flag ${reached ? 'reached' : 'ahead'}`} role="img" aria-label={label} title={shown}>
      {url ? <img src={url} alt="" /> : code}
    </span>
  );
};

/** Flags for every country on the route. Unreached flags stay pale. */
const RouteBadges = ({ route, placement = 'list' }) => {
  const { t } = useI18n();
  const coordinates = route?.coordinates;
  const countries = useMemo(() => countriesAlong(coordinates), [coordinates]);
  const progress = route ? getProgress(route) : 0;
  if (countries.length === 0) return null;

  const flags = (
    <ul className="route-badges" aria-label={t('route.countries')}>
      {countries.map((country) => (
        <li key={country.code}>
          <CountryFlag code={country.code} name={country.name} reached={countryReached(country, progress)} />
        </li>
      ))}
    </ul>
  );

  if (placement === 'map') return <div className="map-badges">{flags}</div>;
  return flags;
};

export default RouteBadges;
