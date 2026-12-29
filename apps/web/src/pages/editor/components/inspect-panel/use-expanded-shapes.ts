import { useMemo } from 'react';
import type * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import { getExpandedShapeIds } from '@draftila/engine/scene-graph';
import { getResolvedShapes } from '@draftila/engine';
import { useVariables } from '../../hooks/use-variables';

export function useExpandedShapes(ydoc: Y.Doc, shapes: Shape[]): Shape[] {
  const { table } = useVariables();

  return useMemo(() => {
    void table;
    if (shapes.length === 0) return [];
    const ids = shapes.map((s) => s.id);
    const expandedIds = new Set(getExpandedShapeIds(ydoc, ids));
    return getResolvedShapes(ydoc).filter((s) => expandedIds.has(s.id));
  }, [ydoc, shapes, table]);
}
