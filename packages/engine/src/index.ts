export {
  MIN_ZOOM,
  MAX_ZOOM,
  DEFAULT_CAMERA,
  screenToCanvas,
  canvasToScreen,
  getViewportBounds,
  clampZoom,
  zoomAtPoint,
  panCamera,
  zoomToFit,
  getZoomPercentage,
} from './camera';

export {
  initDocument,
  getShapesMap,
  getZOrder,
  addShape,
  updateShape,
  deleteShape,
  deleteShapes,
  groupShapes,
  ungroupShapes,
  moveShapesInStack,
  moveShapesByDrop,
  getLayerTree,
  getTopLevelSelectedShapeIds,
  getExpandedShapeIds,
  resolveGroupTarget,
  getDescendantShapeIds,
  nudgeShapes,
  flipShapes,
  frameSelection,
  getShape,
  getAllShapes,
  getShapeCount,
  findContainerAtPoint,
  getSelectedContainer,
  type LayerTreeNode,
  type StackMoveDirection,
  type LayerDropPlacement,
  observeShapes,
  type ShapeChangeCallback,
  getChildShapes,
  applyAutoLayout,
  applyAutoLayoutForAncestors,
  applyBooleanOperation,
} from './scene-graph';

export {
  type HandlePosition,
  type SelectionHandle,
  type SelectionBounds,
  getSelectionBounds,
  isEndpointShape,
  hitTestHandle,
  getResizeCursor,
  computeResize,
  computeRotation,
  alignShapes,
  distributeShapes,
  HANDLE_SIZE_PX,
} from './selection';

export {
  type RenderStyle,
  type RenderTransform,
  type TextRenderOptions,
  type Renderer,
  simpleStyle,
  solidFill,
  solidStroke,
} from './renderer/types';

export { Canvas2DRenderer } from './renderer/canvas2d-renderer';

export {
  type ArrowheadGeometry,
  computeArrowheadGeometry,
  generatePolygonPoints,
  generateStarPoints,
  getCornerRadii,
} from './shape-geometry';

export { renderShape, renderSelectionForShape } from './shape-renderer';

export { hitTestPoint, hitTestRect } from './hit-test';

export { type ShapeBBox, SpatialIndex } from './spatial-index';

export {
  type SnapLine,
  type DistanceIndicator,
  type SnapResult,
  type ParentFrameRect,
  type ResizeSnapEdges,
  type ResizeSnapResult,
  type GuideSnapTarget,
  snapPosition,
  snapResize,
} from './snap';

export { initUndoManager, undo, redo, canUndo, canRedo, destroyUndoManager } from './history';

export {
  copyShapes,
  pasteShapes,
  cutShapes,
  duplicateShapes,
  duplicateShapesInPlace,
  copyStyle,
  pasteStyle,
  hasClipboardContent,
  hasStyleClipboardContent,
  type PasteOptions,
} from './clipboard';

export {
  opCreateShape,
  opBatchCreateShapes,
  type BatchCreateItem,
  opUpdateShape,
  opBatchUpdateShapes,
  opDeleteShapes,
  opNudgeShapes,
  opFlipShapes,
  opGroupShapes,
  opUngroupShapes,
  opFrameSelection,
  opMoveInStack,
  opMoveByDrop,
  opAlignShapes,
  opDistributeShapes,
  opBooleanOperation,
  opDuplicateShapesInPlace,
  opPasteShapes,
  opCutShapes,
  opPasteStyle,
} from './operations';

export {
  type PasteSource,
  type ExternalPasteOptions,
  type HtmlImportResult,
  importSvgShapes,
  importHtmlShapes,
  detectPasteSource,
  handlePaste,
  shapesToSvg,
} from './shape-import';

export {
  type BooleanOperation,
  type BooleanResult,
  computePathBoolean,
  rectIntersects,
  rectUnion,
  rectIntersection,
} from './boolean-ops';

export {
  type ImageLoader,
  type PreloadImagesOptions,
  type PreloadImagesResult,
  getCachedImage,
  preloadImage,
  preloadImages,
  registerImage,
  onImageLoaded,
  clearImageCache,
  collectImageSources,
  setImageLoader,
  setImageCacheLimit,
  svgToDataUri,
} from './image-cache';

export { addImageFromFile, addImageFromUrl, handleFileDrop } from './image-manager';

export {
  type LayoutChild,
  type LayoutResult,
  isAutoLayoutFrame,
  getAutoLayoutConfig,
  computeAutoLayout,
} from './auto-layout';

export {
  type HorizontalConstraint,
  type VerticalConstraint,
  type Constraints,
  DEFAULT_CONSTRAINTS,
  applyConstraints,
} from './constraints';

export {
  type ComponentDefinition,
  type ComponentInstanceInfo,
  getComponentsMap,
  getComponentInstancesMap,
  createComponent,
  createInstance,
  listComponents,
  removeComponent,
  renameComponent,
  getComponentById,
  getInstanceComponentId,
  isComponentInstance,
  listComponentInstances,
  observeComponents,
} from './components';

export {
  type PageData,
  type PageScope,
  getPageScope,
  ensureFirstPage,
  initPages,
  ensureDefaultPage,
  getPages,
  addPage,
  removePage,
  renamePage,
  setActivePage,
  getActivePageId,
  observePages,
  setPageBackgroundColor,
  getPageBackgroundColor,
  setPageBackgroundColorVar,
  getPageBackgroundColorVar,
  DEFAULT_PAGE_BACKGROUND,
} from './pages';

export {
  getPageGuides,
  addGuide,
  updateGuidePosition,
  removeGuide,
  removeAllGuides,
  observeGuides,
  hitTestGuide,
  setActivePageForGuides,
  getActivePageGuidesArray,
} from './guides';

export {
  type CommentPin,
  getCommentPin,
  getCommentPins,
  addCommentPin,
  updateCommentPin,
  deleteCommentPin,
  observeCommentPins,
  getCommentPinCanvasPosition,
  setCommentPinParent,
  bumpCommentRevision,
  observeCommentRevision,
} from './comments';

export {
  renderWithClipping,
  exportToPng,
  exportToSvg,
  exportToSvgAsync,
  downloadBlob,
  downloadSvg,
  exportAndDownloadPng,
  exportAndDownloadSvg,
  exportAndDownloadSvgAsync,
} from './export';

export {
  type ToolStore,
  type ToolContext,
  type ToolResult,
  BaseTool,
  configureToolStore,
  getToolStore,
} from './tools/base-tool';

export {
  getTool,
  getMoveTool,
  getCommentTool,
  getRectangleTool,
  getEllipseTool,
  getFrameTool,
  getPenTool,
  getNodeTool,
  getLineTool,
  getArrowTool,
  getPolygonTool,
  getStarTool,
  getTextTool,
  setTextToolCallback,
  setCommentToolCallback,
} from './tools/tool-manager';

export { type ResizePreviewEntry, MoveTool } from './tools/move-tool';
export { HandTool } from './tools/hand-tool';
export { ShapeDrawTool } from './tools/shape-draw-tool';
export { RectangleTool } from './tools/rectangle-tool';
export { EllipseTool } from './tools/ellipse-tool';
export { FrameTool } from './tools/frame-tool';
export { TextTool } from './tools/text-tool';
export { type CommentPlacement, CommentTool } from './tools/comment-tool';
export { PenTool } from './tools/pen-tool';
export { type SelectedNode, type DragTarget, NodeTool } from './tools/node-tool';
export { LineTool } from './tools/line-tool';
export { ArrowTool } from './tools/arrow-tool';
export { PolygonTool } from './tools/polygon-tool';
export { StarTool } from './tools/star-tool';

export {
  ensureFontsLoaded,
  ensureFontsLoadedAsync,
  onFontsLoaded,
  collectFontFamilies,
  resolveCanvasFontFamily,
  requiresCustomFontRegistry,
  isFontLoaded,
  loadCustomFontPreview,
} from './font-manager';

export {
  type CustomFontVariant,
  type CustomFontFamily,
  type RegistryChange,
  toNameKey,
  canonicalVariantKey,
  markCustomFontsReady,
  registerCustomFonts,
  isCustomFontsReady,
  whenCustomFontsReady,
  onCustomFontsChange,
  getCustomFontFamilies,
  getCustomFontFamilyRecord,
  isCustomFontFamily,
  getAvailableVariants,
  nearestAvailableVariant,
  setCustomFontDataProvider,
  getCustomFontData,
  quoteCssFamily,
  mapDtoToEngine,
  buildEmbeddedFontCss,
} from './custom-fonts';

export {
  type GoogleFont,
  ALL_FONTS,
  loadFontPreviews,
  isFontPreviewReady,
  subscribePreviewLoads,
  isGoogleFontFamily,
} from './google-fonts';

export {
  rectToPath,
  ellipseToPath,
  polygonToPath,
  starToPath,
  lineToPath,
  arrowToPath,
  transformPath,
  getPathBounds,
  normalizePathToOrigin,
} from './path-gen';

export {
  svgPathToVectorNodes,
  vectorNodesToSvgPath,
  updateVectorNode,
  addNodeToSubpath,
  deleteNodeFromSubpath,
} from './vector-nodes';

export {
  computeTextAutoResizeDimensions,
  applyTextAutoResize,
  setTextMeasureEnabled,
} from './text-measure';

export {
  type Variable,
  type VariableTable,
  getVariables,
  getVariable,
  createVariable,
  setVariable,
  setVariableValue,
  renameVariable,
  normalizeVariableValue,
  observeVariables,
  buildVariableTable,
  resolveColorRef,
  resolveShapeColors,
  resolveShapesColors,
  stripShapeColorVars,
  collectShapeVariableRefs,
  collectVariableRefs,
  getResolvedShape,
  getResolvedShapes,
  getResolvedPageBackgroundColor,
} from './variables';

export { getDocId, setDocId, stripStyleColorVars } from './clipboard-vars';

export {
  type BindTarget,
  type BindResult,
  bindShapeColorVar,
  unbindShapeColorVar,
  collectVariableUsage,
  forEachShapeAcrossPages,
  detachVariableFromShape,
  countVariableUsage,
  detachVariable,
  deleteVariable,
} from './variable-scan';

export { getIconNames, searchIcons, getIconSvg } from './icons';

export { objectToYMap, ymapToObject, valueToYjs } from './scene-graph/yjs-utils';
