import type * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import { DEFAULT_CAMERA } from '@draftila/engine/camera';
import { getAllShapes } from '@draftila/engine/scene-graph';
import { SpatialIndex } from '@draftila/engine/spatial-index';
import {
  configureToolStore,
  type ToolContext,
  type ToolStore,
} from '@draftila/engine/tools/base-tool';
import { MoveTool } from '@draftila/engine/tools/move-tool';
import { DEFAULT_GEN, generateDoc } from './lib/gen-doc';
import { formatTable, measure, type Timing } from './lib/stats';

const SIZES = [500, 1000, 2500, 5000, 10000];
const MARQUEE_RUNS = 3;
const POINTER_DOWN_RUNS = 20;
const MARQUEE_START = { x: -100, y: -100 };
const MARQUEE_END = { x: DEFAULT_GEN.spread + 2000, y: DEFAULT_GEN.spread + 2000 };
const EMPTY_POINT = { x: -5000, y: -5000 };

interface BenchStore extends ToolStore {
  selectedIds: string[];
}

function createBenchStore(): BenchStore {
  return {
    selectedIds: [],
    enteredGroupId: null,
    camera: DEFAULT_CAMERA,
    setSelectedIds(ids) {
      this.selectedIds = ids;
    },
    toggleSelection(id) {
      this.selectedIds = this.selectedIds.includes(id)
        ? this.selectedIds.filter((selectedId) => selectedId !== id)
        : [...this.selectedIds, id];
    },
    clearSelection() {
      this.selectedIds = [];
    },
    setActiveTool: () => {},
    setIsDrawing: () => {},
    setIsPanning: () => {},
    setHoveredId: () => {},
    setCamera: () => {},
    setEnteredGroupId: () => {},
    getGuides: () => [],
    getCanvasGuides: () => [],
    setSelectedGuideId: () => {},
    getActivePageId: () => null,
  };
}

function createContextFactory(ydoc: Y.Doc, shapes: Shape[]) {
  const shapeMap = new Map(shapes.map((shape) => [shape.id, shape]));
  const spatialIndex = new SpatialIndex();
  spatialIndex.rebuild(shapes);

  return (point: { x: number; y: number }): ToolContext => ({
    ydoc,
    camera: DEFAULT_CAMERA,
    canvasPoint: point,
    screenPoint: point,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    button: 0,
    shapes,
    shapeMap,
    spatialIndex,
  });
}

function assertAllSelected(label: string, store: BenchStore, expected: number) {
  if (store.selectedIds.length !== expected) {
    throw new Error(`${label}: selected ${store.selectedIds.length} of ${expected} shapes`);
  }
}

async function main() {
  const store = createBenchStore();
  configureToolStore(store);
  const rows: Timing[] = [];

  for (const size of SIZES) {
    const { ydoc } = generateDoc({ shapeCount: size, ...DEFAULT_GEN });
    const shapes = getAllShapes(ydoc);
    const allIds = shapes.map((shape) => shape.id);
    const contextAt = createContextFactory(ydoc, shapes);

    const marqueeTool = new MoveTool();
    store.selectedIds = [];
    marqueeTool.onPointerDown(contextAt(MARQUEE_START));
    rows.push(
      measure('marquee step, every shape hit', size, MARQUEE_RUNS, () =>
        marqueeTool.onPointerMove(contextAt(MARQUEE_END)),
      ),
    );
    assertAllSelected('marquee', store, size);

    const pointerDownTool = new MoveTool();
    rows.push(
      measure('pointer down on empty canvas, all selected', size, POINTER_DOWN_RUNS, () => {
        store.selectedIds = allIds;
        pointerDownTool.onPointerDown(contextAt(EMPTY_POINT));
      }),
    );
    assertAllSelected('pointer down', store, 0);

    ydoc.destroy();
  }

  console.log('\n=== SELECTION HOT PATHS ===');
  console.log(formatTable(rows));

  const json = { generatedAt: new Date().toISOString(), rows };
  await Bun.write(`${import.meta.dir}/results/selection.json`, JSON.stringify(json, null, 2));
}

await main();
