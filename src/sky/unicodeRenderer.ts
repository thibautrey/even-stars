import type { CompassState, HorizontalCoords } from '../types';
import type { SearchableObject } from '../types/search';
import { AppMode } from '../types';
import { getStarHorizontalCoords, gnomonicProject, normalizeDegrees } from './calculator';
import { BRIGHT_STARS } from './stars';

interface UnicodeSkyRenderOptions {
  state: CompassState;
  date: Date;
  menuLabels: string[];
  selectedMenuIndex: number;
  finderTarget?: SearchableObject | null;
}

interface UnicodeSkyLayout {
  info: string;
  sky: string;
  footer: string;
}

const SKY_COLS = 34;
const SKY_ROWS = 6;
const SKY_FOV = {
  horizontal: 25,
  vertical: 25 * (200 / 640),
};

function createGrid(cols: number, rows: number): string[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
}

function setGrid(grid: string[][], x: number, y: number, ch: string): void {
  if (y < 0 || y >= grid.length) return;
  if (x < 0 || x >= grid[0].length) return;
  grid[y][x] = ch;
}

function fitLine(text: string, width: number): string {
  if (text.length <= width) return text;
  if (width <= 3) return text.slice(0, width);
  return `${text.slice(0, width - 3)}...`;
}

function wrapText(text: string, width: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= width) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines).map((line) => fitLine(line, width));
}

function glyphForMagnitude(magnitude: number): string {
  if (magnitude <= 0) return '*';
  if (magnitude <= 1.5) return '+';
  if (magnitude <= 3) return 'o';
  return '.';
}

function cardinalLabel(azimuth: number): string {
  const az = normalizeDegrees(azimuth);
  if (az >= 337.5 || az < 22.5) return 'N';
  if (az < 67.5) return 'NE';
  if (az < 112.5) return 'E';
  if (az < 157.5) return 'SE';
  if (az < 202.5) return 'S';
  if (az < 247.5) return 'SW';
  if (az < 292.5) return 'W';
  return 'NW';
}

function projectToPanel(
  coords: HorizontalCoords,
  state: CompassState,
  width: number,
  height: number,
): { x: number; y: number } | null {
  const proj = gnomonicProject(coords, state.orientation, SKY_FOV, width, height);
  if (!proj.visible) return null;
  return {
    x: Math.max(0, Math.min(width - 1, Math.round(proj.x))),
    y: Math.max(0, Math.min(height - 1, Math.round(proj.y))),
  };
}

function modeSummary(state: CompassState): string {
  switch (state.appMode) {
    case AppMode.TargetFinder:
      return 'Find target';
    case AppMode.ConstellationHints:
      return 'Explain visible object';
    case AppMode.Time:
      return 'Time mode';
    default:
      return 'Sky';
  }
}

function renderSkyPanel(state: CompassState, date: Date): { text: string; visibleStars: number; featuredName: string } {
  const grid = createGrid(SKY_COLS, SKY_ROWS);
  let visibleStars = 0;
  let featuredName = 'Sky';
  let featuredMag = Number.POSITIVE_INFINITY;

  for (const star of BRIGHT_STARS) {
    const coords = getStarHorizontalCoords(star, state.location!, date);
    if (coords.altitude < -2) continue;
    const pos = projectToPanel(coords, state, SKY_COLS, SKY_ROWS);
    if (!pos) continue;

    setGrid(grid, pos.x, pos.y, glyphForMagnitude(star.magnitude));
    visibleStars += 1;

    if (star.magnitude < featuredMag) {
      featuredMag = star.magnitude;
      featuredName = star.name || `HR${star.hr}`;
    }
  }

  setGrid(grid, Math.floor(SKY_COLS / 2), Math.floor(SKY_ROWS / 2), 'O');

  return {
    text: grid.map((row) => row.join('')).join('\n'),
    visibleStars,
    featuredName,
  };
}

function renderFooter(menuLabels: string[], selectedMenuIndex: number): string {
  const menu = menuLabels.slice(0, 3).map((label, index) => {
    const short = fitLine(label, 14);
    return index === selectedMenuIndex ? `[${short}]` : short;
  }).join('   ');

  return `${menu}\nScroll to change  Click to select`;
}

export function renderUnicodeSky(options: UnicodeSkyRenderOptions): UnicodeSkyLayout {
  const { state, date, menuLabels, selectedMenuIndex, finderTarget } = options;

  if (!state.location) {
    return {
      info: 'Waiting for location',
      sky: '',
      footer: '',
    };
  }

  const skyPanel = renderSkyPanel(state, date);
  const infoLines = [
    fitLine(
      `AZ ${Math.round(normalizeDegrees(state.orientation.azimuth))} ${cardinalLabel(state.orientation.azimuth)} ALT ${Math.round(state.orientation.pitch)}`,
      64,
    ),
    fitLine(finderTarget?.name ?? skyPanel.featuredName, 64),
    ...wrapText(modeSummary(state), 64, 2),
    `Visible stars: ${skyPanel.visibleStars}`,
  ];

  return {
    info: infoLines.join('\n'),
    sky: skyPanel.text,
    footer: renderFooter(menuLabels, selectedMenuIndex),
  };
}
