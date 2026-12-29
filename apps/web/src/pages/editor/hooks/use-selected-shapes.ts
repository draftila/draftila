import { useMemo } from 'react';
import type * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import { getShape } from '@draftila/engine/scene-graph';
import { useEditorStore } from '@/stores/editor-store';

export function useSelectedShapes(ydoc: Y.Doc, revision: number): Shape[] {
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const activePageId = useEditorStore((s) => s.activePageId);

  return useMemo(() => {
    void revision;
    void activePageId;
    return selectedIds
      .map((id) => getShape(ydoc, id))
      .filter((shape): shape is Shape => shape !== null);
  }, [ydoc, selectedIds, activePageId, revision]);
}
