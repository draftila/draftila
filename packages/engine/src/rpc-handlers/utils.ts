import type { Shape } from '@draftila/shared';
import { getPageScope, getPageShapesMap, type PageScope, type SceneTarget } from '../pages';
import type { PageRpcHandler, RpcHandler } from './types';
import { getShape } from '../scene-graph';
import type * as Y from 'yjs';

export function onPage(handler: PageRpcHandler): RpcHandler {
  return (ydoc, args) => {
    const page = getPageScope(ydoc, args['pageId'] as string);
    if (!page) {
      throw new Error(
        `Page "${args['pageId']}" not found in this draft. Call list_pages for valid page IDs.`,
      );
    }
    return handler(page, args);
  };
}

export function optionalShapeId(id: unknown): string[] {
  return id ? [id as string] : [];
}

export function describeMissingShapes(page: PageScope, ids: string[]): string | null {
  const shapes = getPageShapesMap(page);
  const missing = [...new Set(ids)].filter((id) => !shapes.has(id));
  if (missing.length === 0) return null;
  const label = missing.length === 1 ? 'Shape' : 'Shapes';
  return `${label} ${missing.map((id) => `"${id}"`).join(', ')} not found on page "${page.pageId}"`;
}

export function requireShapes(page: PageScope, ids: string[]): void {
  const error = describeMissingShapes(page, ids);
  if (error) throw new Error(error);
}

export function requireShape(page: PageScope, id: string): Shape {
  const shape = getShape(page, id);
  if (!shape) throw new Error(`Shape "${id}" not found on page "${page.pageId}"`);
  return shape;
}

export function sortByDepth(ydoc: Y.Doc, parentIds: Set<string>): string[] {
  const depths = new Map<string, number>();
  for (const id of parentIds) {
    let depth = 0;
    let current = getShape(ydoc, id);
    while (current?.parentId) {
      depth++;
      current = getShape(ydoc, current.parentId);
    }
    depths.set(id, depth);
  }
  return [...parentIds].sort((a, b) => (depths.get(b) ?? 0) - (depths.get(a) ?? 0));
}

export function collectShapesWithDescendants(allShapes: Shape[], rootIds: string[]): Shape[] {
  const rootSet = new Set(rootIds);
  const collected = new Set<string>();

  function addDescendants(id: string) {
    if (collected.has(id)) return;
    collected.add(id);
    for (const s of allShapes) {
      if (s.parentId === id) {
        addDescendants(s.id);
      }
    }
  }

  for (const id of rootIds) {
    addDescendants(id);
  }

  return allShapes.filter((s) => collected.has(s.id) || rootSet.has(s.id));
}

export function toAbsoluteProps(
  scene: SceneTarget,
  props: Record<string, unknown>,
): Record<string, unknown> {
  const parentId = props['parentId'] as string | undefined;
  if (!parentId) return props;
  const parent = getShape(scene, parentId);
  if (!parent) return props;
  const out = { ...props };
  if (typeof out['x'] === 'number') out['x'] = (out['x'] as number) + parent.x;
  if (typeof out['y'] === 'number') out['y'] = (out['y'] as number) + parent.y;
  return out;
}

export function applyTextDefaults(props: Record<string, unknown>): Record<string, unknown> {
  const out = { ...props };
  if (out['textAutoResize'] === undefined) out['textAutoResize'] = 'width';
  if (out['textAlign'] === undefined) out['textAlign'] = 'center';
  const fontSize = (out['fontSize'] as number) ?? 16;
  const lineHeight = (out['lineHeight'] as number) ?? 1.2;
  const lineHeightPx = fontSize * lineHeight;
  const glyphHeight = fontSize * 1.2;
  const vOverflow = Math.max(0, glyphHeight - lineHeightPx);
  if (out['height'] === undefined) out['height'] = Math.ceil(lineHeightPx + vOverflow);
  if (out['width'] === undefined) out['width'] = 200;
  return out;
}

const COLOR_VAR_ARRAY_KEYS = ['fills', 'strokes', 'shadows', 'guides', 'segments'];

export function sanitizeColorVars(props: Record<string, unknown>): Record<string, unknown> {
  const clean = (item: unknown): unknown => {
    if (!item || typeof item !== 'object') return item;
    const record = item as Record<string, unknown>;
    let next = record;
    if ('colorVar' in record && typeof record['colorVar'] !== 'string') {
      const { colorVar: _drop, ...rest } = record;
      next = rest;
    }
    const gradient = next['gradient'];
    if (gradient && typeof gradient === 'object') {
      const g = gradient as Record<string, unknown>;
      if (Array.isArray(g['stops'])) {
        next = { ...next, gradient: { ...g, stops: (g['stops'] as unknown[]).map(clean) } };
      }
    }
    return next;
  };

  let out = props;
  for (const key of COLOR_VAR_ARRAY_KEYS) {
    const value = props[key];
    if (!Array.isArray(value)) continue;
    if (out === props) out = { ...props };
    out[key] = value.map(clean);
  }
  return out;
}

export function toRelativeShape(scene: SceneTarget, shape: Shape): Shape {
  if (!shape.parentId) return shape;
  const parent = getShape(scene, shape.parentId);
  if (!parent) return shape;
  return { ...shape, x: shape.x - parent.x, y: shape.y - parent.y };
}
