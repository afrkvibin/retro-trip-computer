import type { Units } from '../store/appStore';

const KM_TO_MI = 0.621371;
const L_PER_100KM_TO_MPG = 235.215;

export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  return [hh, mm, ss].map((part) => String(part).padStart(2, '0')).join(':');
}

export function displaySpeed(kmh: number, units: Units): number {
  return units === 'metric' ? kmh : kmh * KM_TO_MI;
}

export function formatSpeed(kmh: number, units: Units): string {
  return displaySpeed(kmh, units).toFixed(0).padStart(3, '0');
}

export function speedUnit(units: Units): string {
  return units === 'metric' ? 'km/h' : 'mph';
}

export function displayDistance(km: number, units: Units): { value: string; unit: string } {
  const converted = units === 'metric' ? km : km * KM_TO_MI;
  return {
    value: converted.toFixed(1).padStart(5, '0'),
    unit: units === 'metric' ? 'km' : 'mi',
  };
}

export function displayTemp(celsius: number, units: Units): number {
  return units === 'metric' ? celsius : (celsius * 9) / 5 + 32;
}

export function tempUnit(units: Units): string {
  return units === 'metric' ? '°C' : '°F';
}

export function displayFuel(
  litresPer100km: number,
  units: Units,
): { value: string; unit: string } {
  if (units === 'metric') {
    return { value: litresPer100km.toFixed(1), unit: 'L/100km' };
  }
  if (!(litresPer100km > 0.05)) {
    return { value: '0.0', unit: 'mpg' };
  }
  return { value: (L_PER_100KM_TO_MPG / litresPer100km).toFixed(1), unit: 'mpg' };
}
