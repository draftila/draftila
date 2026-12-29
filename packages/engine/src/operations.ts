import type * as Y from 'yjs';
import type { Shape, ShapeType } from '@draftila/shared';
import { getSceneDoc, type SceneTarget } from './pages';
import {
  addShape,
  updateShape,
  deleteShapes,
  getShape,
  getAllShapes,
  getChildShapes,
  groupShapes,
  ungroupShapes,
  frameSelection,
  nudgeShapes,
  flipShapes,
  moveShapesInStack,
  moveShapesByDrop,
  applyAutoLayout,
  applyAutoLayoutForAncestors,
  applyAutoLayoutForShapes,
  applyBooleanOperation,
} from './scene-graph';
import type { StackMoveDirection, LayerDropPlacement } from './scene-graph/types';
import type { BooleanOperation } from './boolean-ops';
import { isAutoLayoutFrame } from './auto-layout';
import { applyTextAutoResize } from './text-measure';
import { alignShapes, distributeShapes } from './selection';
import {
  duplicateShapesInPlace,
  pasteShapes,
  cutShapes,
  pasteStyle,
  type PasteOptions,
} from './clipboard';

export function opCreateShape(
  scene: SceneTarget,
  type: ShapeType,
  props?: Partial<Shape>,
  childIndex?: number,
): string {
  const id = addShape(scene, type, props, childIndex);
  if (type === 'text') {
    const shape = getShape(scene, id);
    if (shape) {
      const patch = applyTextAutoResize(shape);
      if (patch) {
        updateShape(scene, id, patch);
      }
    }
  }
  applyAutoLayoutForAncestors(scene, id);
  return id;
}

export interface BatchCreateItem {
  type: ShapeType;
  props: Partial<Shape>;
  childIndex?: number;
  parentRef?: number;
}

export function opBatchCreateShapes(scene: SceneTarget, items: BatchCreateItem[]): string[] {
  const ids: string[] = [];
  getSceneDoc(scene).transact(() => {
    for (const item of items) {
      let props = item.props;
      if (item.parentRef !== undefined) {
        const parentId = ids[item.parentRef];
        if (parentId) {
          props = { ...props, parentId };
          const parent = getShape(scene, parentId);
          if (parent) {
            if (typeof props.x === 'number') props.x = props.x + parent.x;
            if (typeof props.y === 'number') props.y = props.y + parent.y;
          }
        }
      }
      const id = addShape(scene, item.type, props, item.childIndex);
      if (item.type === 'text') {
        const shape = getShape(scene, id);
        if (shape) {
          const patch = applyTextAutoResize(shape);
          if (patch) {
            updateShape(scene, id, patch);
          }
        }
      }
      ids.push(id);
    }
    applyAutoLayoutForShapes(scene, ids);
  });
  return ids;
}

export function opUpdateShape(scene: SceneTarget, shapeId: string, props: Partial<Shape>): void {
  const before = getShape(scene, shapeId);
  updateShape(scene, shapeId, props);

  if (
    before &&
    before.type !== 'frame' &&
    (typeof props.x === 'number' || typeof props.y === 'number')
  ) {
    const after = getShape(scene, shapeId);
    if (after) {
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      if (dx !== 0 || dy !== 0) {
        const children = getChildShapes(scene, shapeId);
        if (children.length > 0) {
          nudgeShapes(
            scene,
            children.map((c) => c.id),
            dx,
            dy,
          );
        }
      }
    }
  }

  const updated = getShape(scene, shapeId);
  if (updated && isAutoLayoutFrame(updated)) {
    applyAutoLayout(scene, shapeId);
  }
  applyAutoLayoutForAncestors(scene, shapeId);
}

export function opBatchUpdateShapes(
  scene: SceneTarget,
  updates: Array<{ shapeId: string; props: Partial<Shape> }>,
): void {
  const affectedIds = new Set<string>();

  for (const update of updates) {
    const before = getShape(scene, update.shapeId);
    updateShape(scene, update.shapeId, update.props);

    if (
      before &&
      before.type !== 'frame' &&
      (typeof update.props.x === 'number' || typeof update.props.y === 'number')
    ) {
      const after = getShape(scene, update.shapeId);
      if (after) {
        const dx = after.x - before.x;
        const dy = after.y - before.y;
        if (dx !== 0 || dy !== 0) {
          const children = getChildShapes(scene, update.shapeId);
          if (children.length > 0) {
            nudgeShapes(
              scene,
              children.map((c) => c.id),
              dx,
              dy,
            );
          }
        }
      }
    }

    affectedIds.add(update.shapeId);
  }

  for (const id of affectedIds) {
    const updated = getShape(scene, id);
    if (updated && isAutoLayoutFrame(updated)) {
      applyAutoLayout(scene, id);
    }
    applyAutoLayoutForAncestors(scene, id);
  }
}

export function opDeleteShapes(scene: SceneTarget, shapeIds: string[]): void {
  const parentIds = shapeIds
    .map((id) => getShape(scene, id)?.parentId)
    .filter((id): id is string => !!id);
  const uniqueParents = [...new Set(parentIds)];

  deleteShapes(scene, shapeIds);

  for (const parentId of uniqueParents) {
    const parent = getShape(scene, parentId);
    if (parent && isAutoLayoutFrame(parent)) {
      applyAutoLayout(scene, parentId);
    }
    applyAutoLayoutForAncestors(scene, parentId);
  }
}

export function opNudgeShapes(
  scene: SceneTarget,
  shapeIds: string[],
  dx: number,
  dy: number,
): void {
  nudgeShapes(scene, shapeIds, dx, dy);
  for (const id of shapeIds) {
    applyAutoLayoutForAncestors(scene, id);
  }
}

export function opFlipShapes(
  scene: SceneTarget,
  shapeIds: string[],
  axis: 'horizontal' | 'vertical',
): void {
  flipShapes(scene, shapeIds, axis);
}

export function opGroupShapes(scene: SceneTarget, shapeIds: string[]): string | null {
  const groupId = groupShapes(scene, shapeIds);
  if (groupId) {
    applyAutoLayoutForAncestors(scene, groupId);
  }
  return groupId;
}

export function opUngroupShapes(scene: SceneTarget, shapeIds: string[]): string[] {
  const childIds = ungroupShapes(scene, shapeIds);
  for (const id of childIds) {
    applyAutoLayoutForAncestors(scene, id);
  }
  return childIds;
}

export function opFrameSelection(scene: SceneTarget, shapeIds: string[]): string | null {
  const frameId = frameSelection(scene, shapeIds);
  if (frameId) {
    applyAutoLayoutForAncestors(scene, frameId);
  }
  return frameId;
}

export function opMoveInStack(
  scene: SceneTarget,
  shapeIds: string[],
  direction: StackMoveDirection,
): string[] {
  return moveShapesInStack(scene, shapeIds, direction);
}

export function opMoveByDrop(
  scene: SceneTarget,
  shapeIds: string[],
  targetId: string,
  placement: LayerDropPlacement,
): string[] {
  const oldParentIds = shapeIds
    .map((id) => getShape(scene, id)?.parentId)
    .filter((id): id is string => !!id);
  const uniqueOldParents = [...new Set(oldParentIds)];

  const movedIds = moveShapesByDrop(scene, shapeIds, targetId, placement);

  for (const parentId of uniqueOldParents) {
    const parent = getShape(scene, parentId);
    if (parent && isAutoLayoutFrame(parent)) {
      applyAutoLayout(scene, parentId);
    }
  }

  for (const id of movedIds) {
    applyAutoLayoutForAncestors(scene, id);
  }
  return movedIds;
}

export function opAlignShapes(
  scene: SceneTarget,
  shapeIds: string[],
  alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom',
): void {
  const allShapes = getAllShapes(scene);
  const shapeSet = new Set(shapeIds);
  const shapes = allShapes.filter((s) => shapeSet.has(s.id));
  const updates = alignShapes(shapes, alignment);
  for (const [id, pos] of updates) {
    opUpdateShape(scene, id, pos as Partial<Shape>);
  }
}

export function opDistributeShapes(
  scene: SceneTarget,
  shapeIds: string[],
  direction: 'horizontal' | 'vertical',
): void {
  const allShapes = getAllShapes(scene);
  const shapeSet = new Set(shapeIds);
  const shapes = allShapes.filter((s) => shapeSet.has(s.id));
  const updates = distributeShapes(shapes, direction);
  for (const [id, pos] of updates) {
    opUpdateShape(scene, id, pos as Partial<Shape>);
  }
}

export function opBooleanOperation(
  scene: SceneTarget,
  shapeIds: string[],
  operation: BooleanOperation,
): string | null {
  const resultId = applyBooleanOperation(scene, shapeIds, operation);
  if (resultId) {
    applyAutoLayoutForAncestors(scene, resultId);
  }
  return resultId;
}

export function opDuplicateShapesInPlace(
  scene: SceneTarget,
  shapeIds: string[],
): Map<string, string> {
  const idMap = duplicateShapesInPlace(scene, shapeIds);
  for (const newId of idMap.values()) {
    applyAutoLayoutForAncestors(scene, newId);
  }
  return idMap;
}

export function opPasteShapes(ydoc: Y.Doc, options?: PasteOptions): string[] {
  const newIds = pasteShapes(ydoc, options);
  for (const id of newIds) {
    applyAutoLayoutForAncestors(ydoc, id);
  }
  return newIds;
}

export function opCutShapes(ydoc: Y.Doc, shapeIds: string[]): Shape[] {
  const parentIds = shapeIds
    .map((id) => getShape(ydoc, id)?.parentId)
    .filter((id): id is string => !!id);
  const uniqueParents = [...new Set(parentIds)];

  const shapes = cutShapes(ydoc, shapeIds);

  for (const parentId of uniqueParents) {
    const parent = getShape(ydoc, parentId);
    if (parent && isAutoLayoutFrame(parent)) {
      applyAutoLayout(ydoc, parentId);
    }
    applyAutoLayoutForAncestors(ydoc, parentId);
  }

  return shapes;
}

export function opPasteStyle(ydoc: Y.Doc, shapeIds: string[]): string[] {
  const updatedIds = pasteStyle(ydoc, shapeIds);
  for (const id of updatedIds) {
    applyAutoLayoutForAncestors(ydoc, id);
  }
  return updatedIds;
}
