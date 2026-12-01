import type { GeoLocation, HeadOrientation } from '../types';
import { DEFAULT_LOCATION } from '../location/geolocation';

export interface DebugSkyOverride {
  location: GeoLocation;
  orientation: HeadOrientation;
  date: Date;
}

// Temporary debug override used while IMU support is unavailable on device.
// Disable by flipping this to false once hardware orientation is working.
const ENABLE_DEBUG_SKY_VIEW = true;

const DEBUG_LOCATION: GeoLocation = {
  ...DEFAULT_LOCATION,
  latitude: 51.4769,
  longitude: 0.0005,
};

const DEBUG_ORIENTATION: HeadOrientation = {
  azimuth: 210,
  pitch: 28,
  roll: 0,
};

// Winter evening sky above Greenwich with Orion / Taurus / Gemini well placed.
const DEBUG_DATE = new Date('2026-01-15T21:00:00Z');

export function getDebugSkyOverride(): DebugSkyOverride | null {
  if (!ENABLE_DEBUG_SKY_VIEW) {
    return null;
  }

  return {
    location: { ...DEBUG_LOCATION },
    orientation: { ...DEBUG_ORIENTATION },
    date: new Date(DEBUG_DATE.getTime()),
  };
}
