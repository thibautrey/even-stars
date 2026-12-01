// UI Module - Public API
// Container management and info panel for Even glasses

// Container management
export {
  CONTAINER_IDS,
  GLASSES_WIDTH,
  GLASSES_HEIGHT,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  SKY_IMAGE_WIDTH,
  SKY_IMAGE_HEIGHT,
  INFO_PANEL_WIDTH,
  INFO_PANEL_HEIGHT,
  SKY_IMAGE_X,
  SKY_IMAGE_Y,
  INFO_PANEL_X,
  INFO_PANEL_Y,
  MENU_HEIGHT,
  MENU_Y_POSITION,
  SINGLE_MENU_WIDTH,
  createBootstrapStartupConfig,
  createSafeModeStartupConfig,
  createSingleImageSafeModeStartupConfig,
  createDirectStartupSingleImageConfig,
  createDirectStartupDualImageConfig,
  createMinimalImageStartupConfig,
  createTextOnlyStartupConfig,
  createSimplifiedStartupConfig,
  createSimplifiedRebuildConfig,
  createSingleImageTransportConfig,
  createTinyImageTransportConfig,
  createConnectionTestConfig,
  canvasToBase64,
  createImageUpdate,
  generateInfoText,
} from './containers';

export {
  createFrameCanvases,
  prepareFrame,
  sendPreparedFrame,
  type FrameRenderState,
  type PreparedFrame,
} from './imagePipeline';

// Transport pipeline (Doom-inspired)
export {
  initTransportPipeline,
  sendTransportFrame,
  isTransportBusy,
  getTransportStats,
  sendTransportTestPattern,
  updateTransportConfig,
  resetTransportStats,
  type TransportStats,
  type MinimalFrameState,
} from './minimalTransportPipeline';

// Transport configuration
export {
  DEFAULT_TRANSPORT_CONFIG,
  MINIMAL_TRANSPORT_CONFIG,
  BMP_TRANSPORT_CONFIG,
  RESOLUTION_PRESETS,
  FPS_PRESETS,
  getTransportConfig,
  setTransportConfig,
  applyTransportPreset,
  estimateBandwidth,
  isConfigSafeForBle,
  type TransportConfig,
  type TransportMode,
  type TransportPresetName,
} from './transportConfig';

// Simple menu
export {
  getMenuItemNames,
  handleMenuSelect,
  cycleMode,
  SIMPLE_MENU_ITEMS,
  type SimpleMenuItem,
} from './simpleMenu';

// Horizontal Menu state helpers
export {
  createMenuState,
  selectNextItem,
  selectPreviousItem,
  selectItemByIndex,
  getSelectedItem,
  getSelectedLabel,
  renderHorizontalMenu,
  type HorizontalMenuItem,
  type HorizontalMenuState,
} from './horizontalMenu';

// Info Panel
export {
  InfoPanelManager,
  getInfoPanelManager,
  disposeInfoPanelManager,
  updateInfoPanel,
  formatForSDK,
  InfoPanelState,
  type InfoPanelLayout,
  type InfoPanelContent,
  type InfoPanelStyle,
  type InfoPanelConfig,
  DEFAULT_INFO_PANEL_LAYOUT,
  DEFAULT_INFO_PANEL_STYLE,
  DEFAULT_INFO_PANEL_CONFIG,
} from './infoPanel';
