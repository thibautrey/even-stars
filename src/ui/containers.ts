import {
  CreateStartUpPageContainer,
  RebuildPageContainer,
  ImageContainerProperty,
  ListContainerProperty,
  ListItemContainerProperty,
  TextContainerProperty,
} from '@evenrealities/even_hub_sdk';

export const CONTAINER_IDS = {
  SKY_VIEW: 1,
  INFO_PANEL: 2,
  EVENT_CAPTURE: 3,
  HEADER: 4,
  MENU: 5,
} as const;

const EVENT_CAPTURE_CONTAINER_NAME = 'events';

export const GLASSES_WIDTH = 576;
export const GLASSES_HEIGHT = 288;
export const CANVAS_WIDTH = 576;
export const CANVAS_HEIGHT = 288;

// Match the documented SDK image limit.
export const SKY_IMAGE_WIDTH = 288;
export const SKY_IMAGE_HEIGHT = 144;
export const INFO_PANEL_WIDTH = 288;
export const INFO_PANEL_HEIGHT = 144;

export const SKY_IMAGE_X = 144;
export const SKY_IMAGE_Y = 56;
export const INFO_PANEL_X = 440;
export const INFO_PANEL_Y = 56;

// Legacy full-width menu defaults are still used by the older entrypoint.
export const MENU_HEIGHT = 32;
export const MENU_Y_POSITION = 248;
export const SINGLE_MENU_WIDTH = 560;

export interface ImageContainerUpdate {
  containerID: number;
  containerName: string;
  imageData: string;
}

function createImageContainer(
  containerID: number,
  containerName: string,
  xPosition: number,
  yPosition: number,
  width: number,
  height: number,
): ImageContainerProperty {
  return new ImageContainerProperty({
    xPosition,
    yPosition,
    width,
    height,
    containerID,
    containerName,
  });
}

export function createSkyViewContainer(): ImageContainerProperty {
  return createImageContainer(
    CONTAINER_IDS.SKY_VIEW,
    'sky-view',
    SKY_IMAGE_X,
    SKY_IMAGE_Y,
    SKY_IMAGE_WIDTH,
    SKY_IMAGE_HEIGHT,
  );
}

export function createInfoPanelContainer(): ImageContainerProperty {
  return createImageContainer(
    CONTAINER_IDS.INFO_PANEL,
    'info-panel',
    INFO_PANEL_X,
    INFO_PANEL_Y,
    INFO_PANEL_WIDTH,
    INFO_PANEL_HEIGHT,
  );
}

export function createEventCaptureContainer(content = ''): TextContainerProperty {
  return new TextContainerProperty({
    xPosition: 0,
    yPosition: 0,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    borderWidth: 0,
    borderColor: 0,
    borderRadius: 0,
    paddingLength: 0,
    containerID: CONTAINER_IDS.EVENT_CAPTURE,
    containerName: EVENT_CAPTURE_CONTAINER_NAME,
    content,
    isEventCapture: 1,
  });
}

export function createSafeModeStartupConfig(
  content = 'Even Stars\nSafe mode\nText only',
): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 1,
    textObject: [createEventCaptureContainer(content)],
  });
}

export function createSingleImageSafeModeStartupConfig(
  content = 'Even Stars\nSafe mode\n1 image, no update',
): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 144,
        width: CANVAS_WIDTH,
        height: 144,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: EVENT_CAPTURE_CONTAINER_NAME,
        content,
        isEventCapture: 1,
      }),
    ],
    imageObject: [
      createImageContainer(
        CONTAINER_IDS.SKY_VIEW,
        'sky-view',
        0,
        0,
        100,
        80,
      ),
    ],
  });
}

export function createDirectStartupSingleImageConfig(): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 144,
        width: CANVAS_WIDTH,
        height: 144,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: EVENT_CAPTURE_CONTAINER_NAME,
        content: 'Even Stars\nDirect startup\n1 image test',
        isEventCapture: 1,
      }),
    ],
    imageObject: [
      createImageContainer(
        CONTAINER_IDS.SKY_VIEW,
        'sky-view',
        238,
        24,
        100,
        80,
      ),
    ],
  });
}

export function createDirectStartupDualImageConfig(): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 3,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 144,
        width: CANVAS_WIDTH,
        height: 144,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: EVENT_CAPTURE_CONTAINER_NAME,
        content: 'Even Stars\nDirect startup\nCompact real render',
        isEventCapture: 1,
      }),
    ],
    imageObject: [
      createImageContainer(
        CONTAINER_IDS.SKY_VIEW,
        'sky-view',
        0,
        0,
        100,
        80,
      ),
      createImageContainer(
        CONTAINER_IDS.INFO_PANEL,
        'info-panel',
        120,
        0,
        100,
        80,
      ),
    ],
  });
}

export function createMinimalImageStartupConfig(menuItems: string[] = ['Find Target', 'Explain', 'Time']): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 4,
    imageObject: [
      createImageContainer(
        CONTAINER_IDS.SKY_VIEW,
        'sky-view',
        SKY_IMAGE_X,
        SKY_IMAGE_Y,
        SKY_IMAGE_WIDTH,
        SKY_IMAGE_HEIGHT,
      ),
    ],
    textObject: [
      new TextContainerProperty({
        xPosition: 144,
        yPosition: 0,
        width: 288,
        height: 44,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.HEADER,
        containerName: 'header',
        content: 'Even Stars',
        isEventCapture: 0,
      }),
      new TextContainerProperty({
        xPosition: 440,
        yPosition: 56,
        width: 136,
        height: 144,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.INFO_PANEL,
        containerName: 'info-panel',
        content: 'Waiting for sky render',
        isEventCapture: 0,
      }),
    ],
    listObject: [
      new ListContainerProperty({
        xPosition: 0,
        yPosition: 248,
        width: 576,
        height: 40,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.MENU,
        containerName: 'menu',
        itemContainer: new ListItemContainerProperty({
          itemCount: menuItems.length,
          itemWidth: 0,
          isItemSelectBorderEn: 1,
          itemName: menuItems,
        }),
        isEventCapture: 1,
      }),
    ],
  });
}

export function createTextOnlyStartupConfig(menuItems: string[] = ['Find Target', 'Explain', 'Time']): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 3,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 0,
        width: CANVAS_WIDTH,
        height: 44,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.HEADER,
        containerName: 'header',
        content: 'Even Stars',
        isEventCapture: 0,
      }),
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 56,
        width: CANVAS_WIDTH,
        height: 176,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.INFO_PANEL,
        containerName: 'info-panel',
        content: 'Sky chart disabled\nTesting text and menu only',
        isEventCapture: 0,
      }),
    ],
    listObject: [
      new ListContainerProperty({
        xPosition: 0,
        yPosition: 248,
        width: 576,
        height: 40,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.MENU,
        containerName: 'menu',
        itemContainer: new ListItemContainerProperty({
          itemCount: menuItems.length,
          itemWidth: 0,
          isItemSelectBorderEn: 1,
          itemName: menuItems,
        }),
        isEventCapture: 1,
      }),
    ],
  });
}

export function createBootstrapStartupConfig(): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 1,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 0,
        width: 1,
        height: 1,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: EVENT_CAPTURE_CONTAINER_NAME,
        content: '',
        isEventCapture: 1,
      }),
    ],
  });
}

export function createSimplifiedStartupConfig(
  _menuItemNames: string[] = ['Find Target', 'Explain', 'Time'],
): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 3,
    textObject: [createEventCaptureContainer()],
    imageObject: [
      createSkyViewContainer(),
      createInfoPanelContainer(),
    ],
  });
}

export function createSimplifiedRebuildConfig(
  menuItemNames: string[] = ['Find Target', 'Explain', 'Time'],
): RebuildPageContainer {
  return new RebuildPageContainer(createSimplifiedStartupConfig(menuItemNames));
}

export function canvasToBase64(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}

export function createImageUpdate(
  containerID: number,
  containerName: string,
  canvas: HTMLCanvasElement,
): ImageContainerUpdate {
  return {
    containerID,
    containerName,
    imageData: canvasToBase64(canvas),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Transport-optimized container configurations
// Used by the Doom-inspired minimal transport pipeline
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Create a single-image transport config optimized for the transport pipeline.
 * 
 * This configuration:
 * - Uses only 1 image container (sky-view) for maximum compatibility
 * - Uses event capture for touch/ring input
 * - Optimized for BMP 1-bit transport at 144x72 resolution
 * 
 * @param width - Image width (default 144)
 * @param height - Image height (default 72)
 */
export function createSingleImageTransportConfig(
  width: number = 144,
  height: number = 72,
): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 0,
        width: 1,
        height: 1,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: EVENT_CAPTURE_CONTAINER_NAME,
        content: '',
        isEventCapture: 1,
      }),
    ],
    imageObject: [
      createImageContainer(
        CONTAINER_IDS.SKY_VIEW,
        'sky-view',
        0,           // Centered horizontally
        0,
        width,
        height,
      ),
    ],
  });
}

/**
 * Create a tiny image transport config for hardware testing.
 * 
 * Uses 72x36 resolution - very fast to transmit, good for
 * verifying that the transport pipeline works at all.
 */
export function createTinyImageTransportConfig(): CreateStartUpPageContainer {
  return createSingleImageTransportConfig(72, 36);
}

/**
 * Create a test container that just sends a simple text to verify
 * the SDK connection is working.
 */
export function createConnectionTestConfig(): CreateStartUpPageContainer {
  return new CreateStartUpPageContainer({
    containerTotalNum: 1,
    textObject: [
      new TextContainerProperty({
        xPosition: 0,
        yPosition: 0,
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        borderWidth: 0,
        borderColor: 0,
        borderRadius: 0,
        paddingLength: 0,
        containerID: CONTAINER_IDS.EVENT_CAPTURE,
        containerName: EVENT_CAPTURE_CONTAINER_NAME,
        content: 'Even Stars\nTransport Test\nIf you see this,\nconnection works!',
        isEventCapture: 1,
      }),
    ],
  });
}

export function generateInfoText(
  objectName: string,
  magnitude?: number,
  constellation?: string,
): string {
  let text = objectName;
  if (magnitude !== undefined) {
    text += ` | Mag: ${magnitude.toFixed(1)}`;
  }
  if (constellation) {
    text += ` | ${constellation}`;
  }
  return text;
}
