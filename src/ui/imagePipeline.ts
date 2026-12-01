import {
  ImageRawDataUpdate,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk';

import type { GeoLocation, HeadOrientation } from '../types';
import type { SearchableObject } from '../types/search';
import { getEffectiveDate } from '../time';
import { renderSkyToBuffer } from '../sky/renderer';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  CONTAINER_IDS,
  INFO_PANEL_HEIGHT,
  INFO_PANEL_WIDTH,
  SKY_IMAGE_HEIGHT,
  SKY_IMAGE_WIDTH,
} from './containers';
import { renderHorizontalMenu, type HorizontalMenuState } from './horizontalMenu';
import type { InfoPanelContent } from './infoPanel';
import type { ExplainDisplay } from '../explain';
import { isFindTargetActive, renderFindTargetOverlay, getFindTargetOverlay } from '../speech';
import { isTimeMenuOpen, renderTimeMenuOverlay } from '../time';
import { AppMode } from '../types';

export interface FrameRenderState {
  location: GeoLocation;
  orientation: HeadOrientation;
  appMode: AppMode;
  infoContent: InfoPanelContent | null;
  explainDisplay: ExplainDisplay | null;
  menuState: HorizontalMenuState;
  finderTarget: SearchableObject | null;
}

export interface PreparedFrame {
  skyBytes: Uint8Array;
  infoBytes: Uint8Array;
  textContent: string;
}

interface FrameCanvases {
  skyRenderCanvas: HTMLCanvasElement;
  skyRenderCtx: CanvasRenderingContext2D;
  skyTransportCanvas: HTMLCanvasElement;
  skyTransportCtx: CanvasRenderingContext2D;
  infoCanvas: HTMLCanvasElement;
  infoCtx: CanvasRenderingContext2D;
}

export function createFrameCanvases(): FrameCanvases {
  const skyRenderCanvas = document.createElement('canvas');
  skyRenderCanvas.width = CANVAS_WIDTH;
  skyRenderCanvas.height = CANVAS_HEIGHT;
  const skyRenderCtx = skyRenderCanvas.getContext('2d', { willReadFrequently: true });

  const skyTransportCanvas = document.createElement('canvas');
  skyTransportCanvas.width = SKY_IMAGE_WIDTH;
  skyTransportCanvas.height = SKY_IMAGE_HEIGHT;
  const skyTransportCtx = skyTransportCanvas.getContext('2d', { willReadFrequently: true });

  const infoCanvas = document.createElement('canvas');
  infoCanvas.width = INFO_PANEL_WIDTH;
  infoCanvas.height = INFO_PANEL_HEIGHT;
  const infoCtx = infoCanvas.getContext('2d', { willReadFrequently: true });

  if (!skyRenderCtx || !skyTransportCtx || !infoCtx) {
    throw new Error('Could not initialize rendering canvases');
  }

  return {
    skyRenderCanvas,
    skyRenderCtx,
    skyTransportCanvas,
    skyTransportCtx,
    infoCanvas,
    infoCtx,
  };
}

export async function prepareFrame(
  canvases: FrameCanvases,
  state: FrameRenderState,
): Promise<PreparedFrame> {
  const {
    skyRenderCanvas,
    skyRenderCtx,
    skyTransportCanvas,
    skyTransportCtx,
    infoCanvas,
    infoCtx,
  } = canvases;

  renderSkyToBuffer({
    ctx: skyRenderCtx,
    location: state.location,
    orientation: state.orientation,
    viewMode: 'Stars' as any,
    date: getEffectiveDate(),
    finderTarget: state.finderTarget as any,
  });

  if (state.explainDisplay && state.appMode === AppMode.ConstellationHints) {
    const { renderExplainOverlay } = await import('../explain');
    renderExplainOverlay(skyRenderCtx, state.explainDisplay);
  }

  if (state.appMode === AppMode.TargetFinder && isFindTargetActive()) {
    renderFindTargetOverlay(skyRenderCtx, getFindTargetOverlay());
  }

  if (state.appMode === AppMode.Time && isTimeMenuOpen()) {
    renderTimeMenuOverlay(skyRenderCtx);
  }

  renderHorizontalMenu(skyRenderCtx, state.menuState);
  renderHudPanelImage(infoCtx, state.infoContent, state.explainDisplay, state.menuState);

  scaleCanvas(skyRenderCanvas, skyTransportCtx, SKY_IMAGE_WIDTH, SKY_IMAGE_HEIGHT);

  const [skyBytes, infoBytes] = await Promise.all([
    canvasToPngBytes(skyTransportCanvas),
    canvasToPngBytes(infoCanvas),
  ]);

  return {
    skyBytes,
    infoBytes,
    textContent: formatInfoContent(state.infoContent),
  };
}

export async function sendPreparedFrame(bridge: any, frame: PreparedFrame): Promise<void> {
  const updates = [
    new ImageRawDataUpdate({
      containerID: CONTAINER_IDS.SKY_VIEW,
      containerName: 'sky-view',
      imageData: frame.skyBytes,
    }),
    new ImageRawDataUpdate({
      containerID: CONTAINER_IDS.INFO_PANEL,
      containerName: 'info-panel',
      imageData: frame.infoBytes,
    }),
  ];

  for (const update of updates) {
    await bridge.updateImageRawData(update);
  }

  if (frame.textContent) {
    await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: 'events',
        contentOffset: 0,
        contentLength: 1024,
        content: frame.textContent,
      }),
    );
  }
}

function renderHudPanelImage(
  ctx: CanvasRenderingContext2D,
  infoContent: InfoPanelContent | null,
  explainDisplay: ExplainDisplay | null,
  menuState: HorizontalMenuState,
): void {
  ctx.clearRect(0, 0, INFO_PANEL_WIDTH, INFO_PANEL_HEIGHT);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, INFO_PANEL_WIDTH, INFO_PANEL_HEIGHT);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  let y = 10;
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(menuState.items[menuState.selectedIndex]?.label ?? 'Even Stars', 10, y);
  y += 24;

  const primary = explainDisplay?.banner?.name ? `${explainDisplay.banner.symbol} ${explainDisplay.banner.name}` : infoContent?.primary;
  const secondary = explainDisplay?.banner?.stats ?? infoContent?.secondary;
  const tertiary = explainDisplay?.isLocked ? 'LOCKED' : infoContent?.tertiary;

  if (primary) {
    ctx.font = 'bold 14px sans-serif';
    wrapText(ctx, primary, 10, y, INFO_PANEL_WIDTH - 20, 16);
    y += 34;
  }

  if (secondary) {
    ctx.font = '12px sans-serif';
    y = wrapText(ctx, secondary, 10, y, INFO_PANEL_WIDTH - 20, 14);
    y += 6;
  }

  if (tertiary) {
    ctx.font = '11px sans-serif';
    wrapText(ctx, tertiary, 10, y, INFO_PANEL_WIDTH - 20, 13);
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;

  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = word;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }

  if (line) {
    ctx.fillText(line, x, currentY);
  }

  return currentY;
}

function scaleCanvas(
  source: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  targetCtx.clearRect(0, 0, width, height);
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(source, 0, 0, width, height);
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) resolve(value);
      else reject(new Error('Canvas toBlob failed'));
    }, 'image/png');
  });

  return new Uint8Array(await blob.arrayBuffer());
}

function formatInfoContent(content: InfoPanelContent | null): string {
  if (!content) return '';
  return [content.primary, content.secondary, content.tertiary].filter(Boolean).join('\n');
}
