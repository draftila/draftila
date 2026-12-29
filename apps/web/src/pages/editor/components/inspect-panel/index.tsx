import { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import { observeShapes } from '@draftila/engine/scene-graph';
import { observeVariables } from '@draftila/engine';
import { useEditorStore } from '@/stores/editor-store';
import { useSelectedShapes } from '../../hooks/use-selected-shapes';
import { InspectTransform } from './inspect-transform';
import { InspectAppearance } from './inspect-appearance';
import { InspectFill } from './inspect-fill';
import { InspectStroke } from './inspect-stroke';
import { InspectTypography } from './inspect-typography';
import { InspectEffects } from './inspect-effects';
import { InspectLayout } from './inspect-layout';
import { InspectConstraints } from './inspect-constraints';
import { InspectCode } from './inspect-code';

interface InspectPanelProps {
  ydoc: Y.Doc;
}

const INSPECT_ROW_HEIGHT = 45;

const SHAPE_TYPE_LABELS: Record<string, string> = {
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  frame: 'Frame',
  text: 'Text',
  path: 'Path',
  line: 'Line',
  polygon: 'Polygon',
  star: 'Star',
  image: 'Image',
  svg: 'SVG',
  group: 'Group',
};

function hasFills(shape: Shape): boolean {
  return 'fills' in shape;
}

function hasStrokes(shape: Shape): boolean {
  return 'strokes' in shape;
}

export function InspectPanel({ ydoc }: InspectPanelProps) {
  const activePageId = useEditorStore((s) => s.activePageId);
  const activeTab = useEditorStore((s) => s.inspectTab);
  const setActiveTab = useEditorStore((s) => s.setInspectTab);
  const [revision, setRevision] = useState(0);
  const shapes = useSelectedShapes(ydoc, revision);

  useEffect(() => {
    const bump = () => setRevision((r) => r + 1);
    const unobserveShapes = observeShapes(ydoc, bump);
    const unobserveVariables = observeVariables(ydoc, bump);
    bump();
    return () => {
      unobserveShapes();
      unobserveVariables();
    };
  }, [ydoc, activePageId]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-end border-b px-3 py-1.5">
        <div className="flex items-center gap-1">
          <TabButton active={activeTab === 'list'} onClick={() => setActiveTab('list')}>
            List
          </TabButton>
          <TabButton active={activeTab === 'code'} onClick={() => setActiveTab('code')}>
            Code
          </TabButton>
        </div>
      </div>
      {activeTab === 'code' ? (
        <div className="min-h-0 flex-1">
          <InspectCode ydoc={ydoc} shapes={shapes} />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <InspectListView shapes={shapes} />
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`h-7 px-2.5 text-[11px] font-medium transition-colors ${
        active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      {children}
    </button>
  );
}

function InspectListView({ shapes }: { shapes: Shape[] }) {
  if (shapes.length === 0) {
    return (
      <div className="px-3 py-3">
        <p className="text-muted-foreground text-[11px]">
          Select a layer to inspect its properties
        </p>
      </div>
    );
  }

  if (shapes.length > 1) {
    return <MultiShapeInspect shapes={shapes} />;
  }

  const shape = shapes[0]!;

  return (
    <div>
      <div className="border-b px-3 py-2">
        <p className="text-[11px] font-medium">
          {shape.name || SHAPE_TYPE_LABELS[shape.type] || shape.type}
        </p>
        <p className="text-muted-foreground text-[10px]">{SHAPE_TYPE_LABELS[shape.type]}</p>
      </div>
      <InspectTransform shape={shape} />
      <InspectAppearance shape={shape} />
      {shape.type === 'frame' && <InspectLayout shape={shape} />}
      {shape.type === 'text' && <InspectTypography shape={shape} />}
      {hasFills(shape) && <InspectFill shape={shape} />}
      {hasStrokes(shape) && <InspectStroke shape={shape} />}
      <InspectEffects shape={shape} />
      <InspectConstraints shape={shape} />
    </div>
  );
}

function MultiShapeInspect({ shapes }: { shapes: Shape[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: shapes.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => INSPECT_ROW_HEIGHT,
    overscan: 12,
    getItemKey: (index) => shapes[index]?.id ?? index,
  });

  return (
    <div ref={scrollRef} className="h-full overflow-auto px-3 py-3">
      <p className="text-xs font-medium">{shapes.length} layers selected</p>
      <div className="relative mt-2" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const shape = shapes[virtualRow.index];
          if (!shape) return null;
          return (
            <div
              key={shape.id}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 top-0 w-full"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              <SingleShapeInspect shape={shape} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SingleShapeInspect({ shape }: { shape: Shape }) {
  return (
    <div className="border-b py-1.5">
      <p className="text-[11px] font-medium">{shape.name || SHAPE_TYPE_LABELS[shape.type]}</p>
      <p className="text-muted-foreground text-[10px]">
        {Math.round(shape.width)} × {Math.round(shape.height)}
      </p>
    </div>
  );
}
