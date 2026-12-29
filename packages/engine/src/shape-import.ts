import type * as Y from 'yjs';
import type { Point, Shape } from '@draftila/shared';
import { getSceneDoc, type SceneTarget } from './pages';
import { addShape, getShape, updateShape, applyAutoLayoutForShapes } from './scene-graph';
import { applyTextAutoResize } from './text-measure';
import {
  initializeDefaultAdapters,
  detectImportAdapter,
  shapesToInterchange,
  interchangeToShapeData,
  generateSvg,
  parseHtml,
} from './interchange';
import type { ImportData, InterchangeDocument } from './interchange';
import { stripShapeColorVars } from './variables';
import { getDocId } from './clipboard-vars';

export interface ExternalPasteOptions {
  targetParentId?: string | null;
  cursorPosition?: Point | null;
}

function computeShapesOffset(
  shapes: { x: number; y: number; width: number; height: number }[],
  cursorPosition: Point | null | undefined,
): { offsetX: number; offsetY: number } {
  if (!cursorPosition || shapes.length === 0) return { offsetX: 0, offsetY: 0 };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of shapes) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x + s.width);
    maxY = Math.max(maxY, s.y + s.height);
  }
  return {
    offsetX: cursorPosition.x - (minX + maxX) / 2,
    offsetY: cursorPosition.y - (minY + maxY) / 2,
  };
}

interface InterchangeInsertResult {
  rootIds: string[];
  allIds: string[];
}

function addInterchangeDocToYdoc(
  scene: SceneTarget,
  doc: InterchangeDocument,
  options?: ExternalPasteOptions,
): InterchangeInsertResult {
  const shapeData = interchangeToShapeData(doc);
  if (shapeData.length === 0) return { rootIds: [], allIds: [] };

  const targetParentId = options?.targetParentId ?? null;
  const boundsItems = shapeData.map((s) => ({
    x: (s.props['x'] as number) ?? 0,
    y: (s.props['y'] as number) ?? 0,
    width: (s.props['width'] as number) ?? 100,
    height: (s.props['height'] as number) ?? 100,
  }));

  let parentAbsoluteX = 0;
  let parentAbsoluteY = 0;
  let cursorPosition = options?.cursorPosition ?? null;
  if (targetParentId) {
    const parentShape = getShape(scene, targetParentId);
    if (parentShape) {
      parentAbsoluteX = parentShape.x;
      parentAbsoluteY = parentShape.y;
      if (!cursorPosition) {
        cursorPosition = {
          x: parentShape.width / 2,
          y: parentShape.height / 2,
        };
      } else {
        let bboxW = 0;
        let bboxH = 0;
        if (boundsItems.length > 0) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const s of boundsItems) {
            minX = Math.min(minX, s.x);
            minY = Math.min(minY, s.y);
            maxX = Math.max(maxX, s.x + s.width);
            maxY = Math.max(maxY, s.y + s.height);
          }
          bboxW = maxX - minX;
          bboxH = maxY - minY;
        }
        cursorPosition = {
          x: cursorPosition.x + bboxW / 2,
          y: cursorPosition.y + bboxH / 2,
        };
      }
    }
  }
  const { offsetX, offsetY } = computeShapesOffset(boundsItems, cursorPosition);

  const indexToId = new Map<number, string>();
  const rootIds: string[] = [];
  const allIds: string[] = [];

  getSceneDoc(scene).transact(() => {
    for (let i = 0; i < shapeData.length; i++) {
      const item = shapeData[i]!;
      const parentId =
        item.parentIndex !== null
          ? (indexToId.get(item.parentIndex) ?? targetParentId)
          : targetParentId;

      const id = addShape(scene, item.type, {
        ...item.props,
        x: ((item.props['x'] as number) ?? 0) + offsetX + parentAbsoluteX,
        y: ((item.props['y'] as number) ?? 0) + offsetY + parentAbsoluteY,
        parentId,
      });
      indexToId.set(i, id);
      allIds.push(id);

      if (item.parentIndex === null) {
        rootIds.push(id);
      }
    }
  });

  return { rootIds, allIds };
}

export function importSvgShapes(
  scene: SceneTarget,
  svg: string,
  options?: ExternalPasteOptions,
): string[] {
  initializeDefaultAdapters();
  const adapter = detectImportAdapter({ html: svg }) ?? detectImportAdapter({ text: svg });
  if (!adapter) return [];

  const doc = adapter.import(svg.trim().startsWith('<svg') ? { text: svg } : { html: svg });
  return addInterchangeDocToYdoc(scene, doc, options).rootIds;
}

export interface HtmlImportResult {
  rootIds: string[];
  allIds: string[];
  warnings: string[];
}

export function importHtmlShapes(
  scene: SceneTarget,
  html: string,
  options?: ExternalPasteOptions,
): HtmlImportResult {
  const { doc, warnings } = parseHtml(html);
  const inserted: InterchangeInsertResult = { rootIds: [], allIds: [] };

  getSceneDoc(scene).transact(() => {
    const { rootIds, allIds } = addInterchangeDocToYdoc(scene, doc, options);
    inserted.rootIds = rootIds;
    inserted.allIds = allIds;

    applyAutoLayoutForShapes(scene, allIds);
    for (const id of allIds) {
      const shape = getShape(scene, id);
      if (shape && shape.type === 'text') {
        const patch = applyTextAutoResize(shape);
        if (patch) {
          updateShape(scene, id, patch);
        }
      }
    }
    applyAutoLayoutForShapes(scene, allIds);
  });

  return { rootIds: inserted.rootIds, allIds: inserted.allIds, warnings };
}

export type PasteSource = 'svg' | 'draftila' | 'text' | 'unknown';

export function detectPasteSource(html: string | null, text: string | null): PasteSource {
  initializeDefaultAdapters();
  const data: ImportData = { html, text };
  const adapter = detectImportAdapter(data);

  if (adapter) {
    if (adapter.platform === 'draftila') return 'draftila';
    if (adapter.platform === 'svg') return 'svg';
  }

  if (text) return 'text';
  return 'unknown';
}

function tryPasteDraftilaShapes(
  ydoc: Y.Doc,
  html: string | null,
  text: string | null,
  options?: ExternalPasteOptions,
): string[] | null {
  let shapesJson: string | null = null;

  if (html) {
    const match = html.match(/<!-- draftila:([A-Za-z0-9+/=]+) -->/);
    if (match?.[1]) {
      try {
        shapesJson = atob(match[1]);
      } catch {
        // invalid base64
      }
    }
  }

  if (!shapesJson && text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed.type === 'draftila/shapes') {
        shapesJson = text;
      }
    } catch {
      // not JSON
    }
  }

  if (!shapesJson) return null;

  try {
    const parsed = JSON.parse(shapesJson);
    const rawShapes = parsed.shapes as Shape[];
    if (!Array.isArray(rawShapes) || rawShapes.length === 0) return null;

    const sourceDocId = typeof parsed.sourceDocId === 'string' ? parsed.sourceDocId : null;
    const targetDocId = getDocId(ydoc);
    const shapes =
      sourceDocId !== null && sourceDocId === targetDocId
        ? rawShapes
        : rawShapes.map(stripShapeColorVars);

    const targetParentId = options?.targetParentId ?? null;
    const { offsetX, offsetY } = computeShapesOffset(shapes, options?.cursorPosition);
    const oldToNewIds = new Map<string, string>();
    const topLevelIds: string[] = [];
    const shapeById = new Map(shapes.map((s) => [s.id, s]));

    for (const shape of shapes) {
      const isTopLevel = !shape.parentId || !shapeById.has(shape.parentId);
      const parentId = isTopLevel
        ? targetParentId
        : (oldToNewIds.get(shape.parentId!) ?? targetParentId);
      const { id: _id, ...rest } = shape;
      const newId = addShape(ydoc, shape.type, {
        ...rest,
        parentId,
        x: shape.x + offsetX,
        y: shape.y + offsetY,
        name: shape.name,
      });
      oldToNewIds.set(shape.id, newId);
      if (isTopLevel) topLevelIds.push(newId);
    }

    return topLevelIds;
  } catch {
    return null;
  }
}

export function handlePaste(
  ydoc: Y.Doc,
  html: string | null,
  text: string | null,
  options?: ExternalPasteOptions,
): string[] {
  const draftilaIds = tryPasteDraftilaShapes(ydoc, html, text, options);
  if (draftilaIds && draftilaIds.length > 0) return draftilaIds;

  initializeDefaultAdapters();
  const data: ImportData = { html, text };
  const adapter = detectImportAdapter(data);

  if (adapter && adapter.platform !== 'draftila') {
    const doc = adapter.import(data);
    const { rootIds } = addInterchangeDocToYdoc(ydoc, doc, options);
    if (rootIds.length > 0) return rootIds;
  }

  if (text) {
    const textX = options?.cursorPosition?.x ?? 100;
    const textY = options?.cursorPosition?.y ?? 100;
    const id = addShape(ydoc, 'text', {
      x: textX,
      y: textY,
      width: 200,
      height: 24,
      content: text,
      parentId: options?.targetParentId ?? null,
    });
    return [id];
  }

  return [];
}

export function shapesToSvg(shapes: Shape[]): string {
  const doc = shapesToInterchange(shapes);
  return generateSvg(doc);
}
