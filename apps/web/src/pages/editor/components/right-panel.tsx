import type * as Y from 'yjs';
import { useEditorStore } from '@/stores/editor-store';

import { ZoomControls } from './right-panel/zoom-controls';
import { VersionHistoryPanel } from './version-history-panel';
import { InspectPanel } from './inspect-panel';
import { PropertiesPanel } from './properties-panel';

interface RightPanelProps {
  ydoc: Y.Doc;
  draftId: string;
}

export function RightPanel({ ydoc, draftId }: RightPanelProps) {
  const rightPanelOpen = useEditorStore((s) => s.rightPanelOpen);
  const rightPanelView = useEditorStore((s) => s.rightPanelView);
  const setRightPanelView = useEditorStore((s) => s.setRightPanelView);
  const versionHistoryOpen = useEditorStore((s) => s.versionHistoryOpen);

  if (!rightPanelOpen) return null;

  if (versionHistoryOpen) {
    return (
      <div className="flex h-full w-60 shrink-0 flex-col border-l">
        <VersionHistoryPanel draftId={draftId} />
      </div>
    );
  }

  return (
    <div className="flex h-full w-72 shrink-0 flex-col border-l">
      <ZoomControls ydoc={ydoc} />
      <div className="flex items-center gap-1 border-b px-3 py-1.5">
        <PanelViewTab
          active={rightPanelView === 'properties'}
          onClick={() => setRightPanelView('properties')}
        >
          Properties
        </PanelViewTab>
        <PanelViewTab
          active={rightPanelView === 'inspect'}
          onClick={() => setRightPanelView('inspect')}
        >
          Inspect
        </PanelViewTab>
      </div>
      {rightPanelView === 'inspect' ? (
        <div className="min-h-0 flex-1">
          <InspectPanel ydoc={ydoc} />
        </div>
      ) : (
        <div className="flex-1 overflow-auto">
          <PropertiesPanel ydoc={ydoc} />
        </div>
      )}
    </div>
  );
}

function PanelViewTab({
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
      type="button"
      className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
        active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
