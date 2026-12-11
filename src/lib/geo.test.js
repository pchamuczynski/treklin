import { describe, expect, it } from 'vitest';
import { cumulativeDistances, decodePolyline, haversineDistance, isValidCoordinate, limitPathPoints, pointAtFraction } from './geo';

describe('geo', () => {
  it('computes haversine distance', () => {
    // Warsaw -> Krakow is ~252 km as the crow flies
    expect(haversineDistance([52.2297, 21.0122], [50.0647, 19.945]) / 1000).toBeCloseTo(252, 0);
  });

  it('validates coordinates', () => {
    expect(isValidCoordinate([52, 21])).toBe(true);
    expect(isValidCoordinate([91, 0])).toBe(false);
    expect(isValidCoordinate(['52', 21])).toBe(false);
    expect(isValidCoordinate([NaN, 21])).toBe(false);
  });

  it('places the progress point by distance, not by vertex index', () => {
    // One short segment followed by one long segment: vertex index 1 is at ~9% of the length.
    const path = [
      [0, 0],
      [0, 0.1],
      [0, 1.1],
    ];
    const cumulative = cumulativeDistances(path);
    const [lat, lng] = pointAtFraction(path, cumulative, 0.5);
    expect(lat).toBeCloseTo(0, 6);
    expect(lng).toBeCloseTo(0.55, 3);
  });

  it('decodes an OSRM polyline and keeps both ends when thinning a long path', () => {
    const decoded = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decoded).toHaveLength(3);
    expect(decoded[0][0]).toBeCloseTo(38.5, 2);
    expect(decoded[0][1]).toBeCloseTo(-120.2, 2);
    expect(decoded[2][0]).toBeCloseTo(43.252, 2);
    expect(decoded[2][1]).toBeCloseTo(-126.453, 2);

    const path = Array.from({ length: 10 }, (_, index) => [index, index]);
    const limited = limitPathPoints(path, 4);
    expect(limited).toHaveLength(4);
    expect(limited[0]).toEqual(path[0]);
    expect(limited.at(-1)).toEqual(path.at(-1));
    expect(limitPathPoints(path, 20)).toBe(path);
  });

  it('clamps fractions to the path ends', () => {
    const path = [
      [0, 0],
      [0, 1],
    ];
    const cumulative = cumulativeDistances(path);
    expect(pointAtFraction(path, cumulative, -1)).toEqual([0, 0]);
    expect(pointAtFraction(path, cumulative, 2)).toEqual([0, 1]);
  });
});
