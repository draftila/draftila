import { useCallback, useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import { getAllShapes, getExpandedShapeIds, observeShapes } from '@draftila/engine/scene-graph';
import { getComponentById, getInstanceComponentId, observeComponents } from '@draftila/engine';
import {
  opUpdateShape,
  opBatchUpdateShapes,
  opAlignShapes,
  opDistributeShapes,
} from '@draftila/engine/operations';
import {
  getResolvedPageBackgroundColor,
  getPageBackgroundColorVar,
  setPageBackgroundColor,
  setPageBackgroundColorVar,
  observePages,
  observeVariables,
  buildVariableTable,
  resolveShapesColors,
  stripShapeColorVars,
  DEFAULT_PAGE_BACKGROUND,
} from '@draftila/engine';
import { useEditorStore } from '@/stores/editor-store';

import { filterEffectivelyVisibleShapes, createCanvasScopeShape } from './right-panel-utils';
import { useSelectedShapes } from '../hooks/use-selected-shapes';
import type { ColorChangeMeta } from './color-picker';
import { RightPanelCanvas } from './right-panel-canvas';
import { RightPanelMultiSelect } from './right-panel-multi-select';
import { getSectionsForShape } from './right-panel/section-registry';

interface PropertiesPanelProps {
  ydoc: Y.Doc;
}

function readPageBackgroundColor(ydoc: Y.Doc, pageId: string | null): string {
  return pageId ? getResolvedPageBackgroundColor(ydoc, pageId) : DEFAULT_PAGE_BACKGROUND;
}

function readPageBackgroundColorVar(ydoc: Y.Doc, pageId: string | null): string | undefined {
  return pageId ? getPageBackgroundColorVar(ydoc, pageId) : undefined;
}

export function PropertiesPanel({ ydoc }: PropertiesPanelProps) {
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const activePageId = useEditorStore((s) => s.activePageId);
  const [revision, setRevision] = useState(0);
  const [pageBgColor, setPageBgColor] = useState(() => readPageBackgroundColor(ydoc, activePageId));
  const [pageBgColorVar, setPageBgColorVar] = useState(() =>
    readPageBackgroundColorVar(ydoc, activePageId),
  );

  useEffect(() => {
    const refresh = () => {
      const currentPageId = useEditorStore.getState().activePageId ?? activePageId;
      setPageBgColor(readPageBackgroundColor(ydoc, currentPageId));
      setPageBgColorVar(readPageBackgroundColorVar(ydoc, currentPageId));
    };

    refresh();
    const unobservePages = observePages(ydoc, refresh);
    const unobserveVariables = observeVariables(ydoc, refresh);

    return () => {
      unobservePages();
      unobserveVariables();
    };
  }, [ydoc, activePageId]);

  const handlePageBgColorChange = useCallback(
    (color: string, meta?: ColorChangeMeta) => {
      if (!activePageId) return;
      ydoc.transact(() => {
        setPageBackgroundColorVar(ydoc, activePageId, meta?.colorVar ?? null);
        setPageBackgroundColor(ydoc, activePageId, color);
      });
    },
    [ydoc, activePageId],
  );

  const selectedShapes = useSelectedShapes(ydoc, revision);
  const multiSelected = selectedShapes.length > 1;
  const singleSelected = selectedIds.length === 1;
  const selectedShape = singleSelected ? (selectedShapes[0] ?? null) : null;

  const pageShapes = useMemo(() => {
    void revision;
    void activePageId;
    if (multiSelected) return [];
    return resolveShapesColors(
      buildVariableTable(ydoc),
      filterEffectivelyVisibleShapes(getAllShapes(ydoc)),
    );
  }, [ydoc, multiSelected, activePageId, revision]);

  const canvasShape = useMemo(() => createCanvasScopeShape(pageShapes), [pageShapes]);

  const shapeScope = useMemo(() => {
    if (multiSelected) return selectedShapes;
    if (!singleSelected) return pageShapes;
    if (!selectedShape) return [];
    const scopeIds = new Set(getExpandedShapeIds(ydoc, [selectedShape.id]));
    return pageShapes.filter((candidate) => scopeIds.has(candidate.id));
  }, [ydoc, multiSelected, singleSelected, selectedShape, selectedShapes, pageShapes]);

  const instanceLabel = useMemo(() => {
    void revision;
    if (!selectedShape) return null;
    const componentId = getInstanceComponentId(ydoc, selectedShape.id);
    if (!componentId) return null;
    return getComponentById(ydoc, componentId)?.name ?? 'Component';
  }, [ydoc, selectedShape, revision]);

  useEffect(() => {
    const bump = () => setRevision((r) => r + 1);
    const unobserve = observeShapes(ydoc, bump);
    const unobserveVariables = observeVariables(ydoc, bump);
    bump();
    return () => {
      unobserve();
      unobserveVariables();
    };
  }, [ydoc, activePageId]);

  useEffect(() => {
    return observeComponents(ydoc, () => {
      setRevision((r) => r + 1);
    });
  }, [ydoc]);

  const handleUpdate = useCallback(
    (props: Partial<Shape>) => {
      if (selectedIds.length !== 1) return;
      opUpdateShape(ydoc, selectedIds[0]!, props);
    },
    [ydoc, selectedIds],
  );

  const handleBatchUpdate = useCallback(
    (props: Partial<Shape>) => {
      const strippedProps = stripShapeColorVars(props as Shape) as Partial<Shape>;
      opBatchUpdateShapes(
        ydoc,
        selectedShapes.map((s, index) => ({
          shapeId: s.id,
          props: index === 0 ? props : strippedProps,
        })),
      );
      setRevision((r) => r + 1);
    },
    [ydoc, selectedShapes],
  );

  const handleAlign = useCallback(
    (alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => {
      if (selectedShapes.length < 2) return;
      opAlignShapes(
        ydoc,
        selectedShapes.map((s) => s.id),
        alignment,
      );
      setRevision((r) => r + 1);
    },
    [ydoc, selectedShapes],
  );

  const handleDistribute = useCallback(
    (direction: 'horizontal' | 'vertical') => {
      if (selectedShapes.length < 3) return;
      opDistributeShapes(
        ydoc,
        selectedShapes.map((s) => s.id),
        direction,
      );
      setRevision((r) => r + 1);
    },
    [ydoc, selectedShapes],
  );

  const sections = selectedShape ? getSectionsForShape(selectedShape.type) : [];

  return (
    <>
      {!selectedShape && !multiSelected && (
        <RightPanelCanvas
          ydoc={ydoc}
          pageBgColor={pageBgColor}
          pageBgColorVar={pageBgColorVar}
          canvasShape={canvasShape}
          shapeScope={shapeScope}
          onPageBgColorChange={handlePageBgColorChange}
        />
      )}
      {!selectedShape && multiSelected && (
        <RightPanelMultiSelect
          ydoc={ydoc}
          selectedShapes={selectedShapes}
          shapeScope={shapeScope}
          onAlign={handleAlign}
          onDistribute={handleDistribute}
          onBatchUpdate={handleBatchUpdate}
        />
      )}
      {selectedShape && (
        <div>
          {instanceLabel && (
            <div className="border-b px-3 py-2">
              <p className="text-muted-foreground text-[11px] uppercase tracking-wide">Instance</p>
              <p className="text-xs font-medium">of {instanceLabel}</p>
            </div>
          )}
          {sections.map((Section, index) => (
            <div key={Section.name || index} className="border-b px-3 py-3">
              <Section
                ydoc={ydoc}
                shape={selectedShape}
                shapeScope={shapeScope}
                onUpdate={handleUpdate}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
