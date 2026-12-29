import { beforeEach, describe, expect, test } from 'bun:test';
import * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import { DEFAULT_CAMERA } from '../src/camera';
import { addShape, getAllShapes, initDocument } from '../src/scene-graph';
import { SpatialIndex } from '../src/spatial-index';
import { configureToolStore, type ToolContext, type ToolStore } from '../src/tools/base-tool';
import { MoveTool } from '../src/tools/move-tool';

interface RecordingStore extends ToolStore {
  selectedIds: string[];
  enteredGroupId: string | null;
  selectionCalls: string[][];
}

function createStore(): RecordingStore {
  return {
    selectedIds: [],
    enteredGroupId: null,
    selectionCalls: [],
    camera: DEFAULT_CAMERA,
    setSelectedIds(ids) {
      this.selectedIds = ids;
      this.selectionCalls.push(ids);
    },
    toggleSelection(id) {
      this.selectedIds = this.selectedIds.includes(id)
        ? this.selectedIds.filter((selectedId) => selectedId !== id)
        : [...this.selectedIds, id];
    },
    clearSelection() {
      this.selectedIds = [];
    },
    setEnteredGroupId(id) {
      this.enteredGroupId = id;
    },
    setActiveTool: () => {},
    setIsDrawing: () => {},
    setIsPanning: () => {},
    setHoveredId: () => {},
    setCamera: () => {},
    getGuides: () => [],
    getCanvasGuides: () => [],
    setSelectedGuideId: () => {},
    getActivePageId: () => null,
  };
}

function makeShape(overrides: Partial<Shape> & { id: string; type: Shape['type'] }): Shape {
  return {
    x: 0,
    y: 0,
    width: 50,
    height: 50,
    rotation: 0,
    visible: true,
    locked: false,
    name: '',
    opacity: 1,
    parentId: null,
    fills: [],
    strokes: [],
    ...overrides,
  } as Shape;
}

function createContextFactory(ydoc: Y.Doc, shapes: Shape[]) {
  const shapeMap = new Map(shapes.map((shape) => [shape.id, shape]));
  const spatialIndex = new SpatialIndex();
  spatialIndex.rebuild(shapes);

  return (x: number, y: number, modifiers: Partial<ToolContext> = {}): ToolContext => ({
    ydoc,
    camera: DEFAULT_CAMERA,
    canvasPoint: { x, y },
    screenPoint: { x, y },
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    button: 0,
    shapes,
    shapeMap,
    spatialIndex,
    ...modifiers,
  });
}

const GROUPED_SHAPES: Shape[] = [
  makeShape({ id: 'outer', type: 'group', x: 100, y: 100, width: 200, height: 50 }),
  makeShape({
    id: 'inner',
    type: 'group',
    x: 100,
    y: 100,
    width: 120,
    height: 50,
    parentId: 'outer',
  }),
  makeShape({ id: 'leaf', type: 'rectangle', x: 100, y: 100, parentId: 'inner' }),
  makeShape({ id: 'sibling', type: 'rectangle', x: 250, y: 100, parentId: 'outer' }),
  makeShape({ id: 'loose', type: 'rectangle', x: 400, y: 100 }),
];

let store: RecordingStore;
let tool: MoveTool;

beforeEach(() => {
  store = createStore();
  configureToolStore(store);
  tool = new MoveTool();
});

describe('marquee selection', () => {
  test('selects the outermost group from the shape map without reading the document', () => {
    const contextAt = createContextFactory(new Y.Doc(), GROUPED_SHAPES);

    tool.onPointerDown(contextAt(50, 50));
    tool.onPointerMove(contextAt(500, 200));

    expect(store.selectedIds).toEqual(['outer', 'loose']);
  });

  test('selects children of the entered group', () => {
    const contextAt = createContextFactory(new Y.Doc(), GROUPED_SHAPES);

    tool.onPointerDown(contextAt(50, 50));
    store.enteredGroupId = 'outer';
    tool.onPointerMove(contextAt(320, 200));

    expect(store.selectedIds).toEqual(['outer', 'inner', 'sibling']);
  });

  test('keeps the earlier selection while shift is held', () => {
    const contextAt = createContextFactory(new Y.Doc(), GROUPED_SHAPES);
    store.selectedIds = ['loose'];

    tool.onPointerDown(contextAt(50, 50, { shiftKey: true }));
    tool.onPointerMove(contextAt(320, 200, { shiftKey: true }));

    expect(store.selectedIds).toEqual(['loose', 'outer']);
  });

  test('publishes only when the hit shapes change', () => {
    const contextAt = createContextFactory(new Y.Doc(), GROUPED_SHAPES);

    tool.onPointerDown(contextAt(50, 50));
    tool.onPointerMove(contextAt(60, 60));
    expect(store.selectionCalls).toHaveLength(0);

    tool.onPointerMove(contextAt(320, 200));
    tool.onPointerMove(contextAt(321, 201));
    expect(store.selectionCalls).toEqual([['outer']]);

    tool.onPointerMove(contextAt(500, 200));
    expect(store.selectionCalls).toEqual([['outer'], ['outer', 'loose']]);

    tool.onPointerMove(contextAt(60, 60));
    expect(store.selectedIds).toEqual([]);
  });

  test('pointer up publishes the final selection once, after the marquee has ended', () => {
    const contextAt = createContextFactory(new Y.Doc(), GROUPED_SHAPES);
    tool.onPointerDown(contextAt(50, 50));
    tool.onPointerMove(contextAt(500, 200));
    const marqueeIds = store.selectedIds;
    store.selectionCalls = [];

    let marqueeActiveOnPublish: boolean | null = null;
    const publish = store.setSelectedIds;
    store.setSelectedIds = function (ids) {
      marqueeActiveOnPublish = tool.marqueeRect !== null;
      publish.call(this, ids);
    };
    tool.onPointerUp(contextAt(500, 200));

    expect(store.selectionCalls).toEqual([['outer', 'loose']]);
    expect(store.selectedIds).not.toBe(marqueeIds);
    expect(marqueeActiveOnPublish).toBe(false);
  });
});

describe('pointer down with a selection', () => {
  test('grabs the resize handle of a multi-shape selection', () => {
    const contextAt = createContextFactory(new Y.Doc(), [
      makeShape({ id: 'a', type: 'rectangle' }),
      makeShape({ id: 'b', type: 'rectangle', x: 150, y: 150 }),
    ]);
    store.selectedIds = ['a', 'b'];

    tool.onPointerDown(contextAt(200, 200));
    tool.onPointerMove(contextAt(300, 300));

    expect(tool.isManipulating).toBe(true);
    expect([...(tool.getResizePreview()?.keys() ?? [])]).toEqual(['a', 'b']);
  });

  test('drags a selected frame and its children from inside the frame', () => {
    const ydoc = new Y.Doc();
    initDocument(ydoc);
    const frameId = addShape(ydoc, 'frame', {
      x: 0,
      y: 0,
      width: 400,
      height: 400,
      fills: [],
    } as Partial<Shape>);
    const childId = addShape(ydoc, 'rectangle', {
      x: 20,
      y: 20,
      width: 40,
      height: 40,
      parentId: frameId,
    } as Partial<Shape>);
    const contextAt = createContextFactory(ydoc, getAllShapes(ydoc));
    store.selectedIds = [frameId];

    tool.onPointerDown(contextAt(200, 100));
    tool.onPointerMove(contextAt(230, 140));

    expect([...(tool.getDragPositions()?.keys() ?? [])]).toEqual([frameId, childId]);
    expect(store.selectedIds).toEqual([frameId]);
  });
});
