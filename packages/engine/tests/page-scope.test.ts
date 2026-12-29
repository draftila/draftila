import { describe, expect, test } from 'bun:test';
import * as Y from 'yjs';
import { addShape, getAllShapes, initDocument } from '../src/scene-graph';
import {
  addPage,
  ensureDefaultPage,
  ensureFirstPage,
  getActivePageId,
  getPages,
  getPageScope,
  setActivePage,
  type PageScope,
} from '../src/pages';

function requireScope(ydoc: Y.Doc, pageId: string): PageScope {
  const scope = getPageScope(ydoc, pageId);
  if (!scope) throw new Error(`Missing page ${pageId}`);
  return scope;
}

function docWithTwoPages(): { ydoc: Y.Doc; pageA: PageScope; pageB: PageScope } {
  const ydoc = new Y.Doc();
  initDocument(ydoc);
  const firstId = ensureDefaultPage(ydoc);
  const secondId = addPage(ydoc, 'Page B');
  setActivePage(ydoc, firstId);
  return { ydoc, pageA: requireScope(ydoc, firstId), pageB: requireScope(ydoc, secondId) };
}

function names(scene: Y.Doc | PageScope): string[] {
  return getAllShapes(scene).map((shape) => shape.name);
}

describe('page scope', () => {
  test('a scoped write lands on its page only and leaves the active page alone', () => {
    const { ydoc, pageA, pageB } = docWithTwoPages();
    addShape(ydoc, 'rectangle', { name: 'on-a' });

    addShape(pageB, 'rectangle', { name: 'on-b' });

    expect(names(pageA)).toEqual(['on-a']);
    expect(names(pageB)).toEqual(['on-b']);
    expect(getActivePageId(ydoc)).toBe(pageA.pageId);
    expect(names(ydoc)).toEqual(['on-a']);
  });

  test('an observer firing during a scoped write still reads the active page', () => {
    const { ydoc, pageB } = docWithTwoPages();
    addShape(ydoc, 'rectangle', { name: 'on-a' });
    const observed: string[][] = [];
    ydoc.getMap('pages').observeDeep(() => observed.push(names(ydoc)));

    addShape(pageB, 'rectangle', { name: 'on-b' });

    expect(observed.length).toBeGreaterThan(0);
    for (const seen of observed) expect(seen).toEqual(['on-a']);
  });

  test('getPageScope returns null for an unknown page', () => {
    const { ydoc } = docWithTwoPages();
    expect(getPageScope(ydoc, 'missing')).toBeNull();
  });

  test('a scope whose page was deleted throws instead of using another page', () => {
    const { ydoc, pageB } = docWithTwoPages();
    ydoc.getMap('pages').delete(pageB.pageId);
    expect(() => addShape(pageB, 'rectangle')).toThrow(pageB.pageId);
  });
});

describe('ensureFirstPage', () => {
  test('creates one page and is idempotent', () => {
    const ydoc = new Y.Doc();
    const pageId = ensureFirstPage(ydoc);
    expect(ensureFirstPage(ydoc)).toBe(pageId);
    expect(getPages(ydoc).map((page) => page.id)).toEqual([pageId]);
  });

  test('migrates legacy top-level shapes in order', () => {
    const ydoc = new Y.Doc();
    addShape(ydoc, 'rectangle', { name: 'legacy-1' });
    addShape(ydoc, 'rectangle', { name: 'legacy-2' });

    const pageId = ensureFirstPage(ydoc);

    expect(names(requireScope(ydoc, pageId))).toEqual(['legacy-1', 'legacy-2']);
  });

  test('leaves an already-set active page unchanged', () => {
    const { ydoc, pageA, pageB } = docWithTwoPages();
    setActivePage(ydoc, pageB.pageId);

    expect(ensureFirstPage(ydoc)).toBe(pageA.pageId);

    expect(getActivePageId(ydoc)).toBe(pageB.pageId);
  });
});
