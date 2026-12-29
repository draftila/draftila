import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { sendToolRpc } from '../mcp.auth';
import { draftAndShapes, defineTool } from './schemas';

export function registerTransformTools(server: McpServer, getUserId: () => string) {
  defineTool(
    server,
    'nudge_shapes',
    'Move shapes by a relative offset (dx, dy)',
    {
      ...draftAndShapes,
      dx: z.number().describe('Horizontal offset in pixels'),
      dy: z.number().describe('Vertical offset in pixels'),
    },
    async ({ draftId, pageId, shapeIds, dx, dy }) => {
      const result = await sendToolRpc(draftId as string, getUserId(), 'nudge_shapes', {
        pageId,
        shapeIds,
        dx,
        dy,
      });
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    },
  );

  defineTool(
    server,
    'flip_shapes',
    'Flip shapes horizontally or vertically',
    {
      ...draftAndShapes,
      axis: z.enum(['horizontal', 'vertical']).describe('Flip axis'),
    },
    async ({ draftId, pageId, shapeIds, axis }) => {
      const result = await sendToolRpc(draftId as string, getUserId(), 'flip_shapes', {
        pageId,
        shapeIds,
        axis,
      });
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    },
  );

  defineTool(
    server,
    'move_in_stack',
    'Move shapes in the layer stack (z-order). Use "to-front" to bring a shape to the top (renders above all siblings) or "to-back" to send it behind everything. Use "forward"/"backward" for one-step adjustments. Avoid this on children of an auto-layout frame: sibling order is what the layout follows, so this silently changes their arrangement, and because no relayout is triggered the shift only surfaces at the next change to that frame. Use move_by_drop with "before"/"after" placement there instead — it repositions the children immediately.',
    {
      ...draftAndShapes,
      direction: z
        .enum(['forward', 'backward', 'to-front', 'to-back'])
        .describe('Stack movement direction'),
    },
    async ({ draftId, pageId, shapeIds, direction }) => {
      const result = await sendToolRpc(draftId as string, getUserId(), 'move_in_stack', {
        pageId,
        shapeIds,
        direction,
      });
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    },
  );

  defineTool(
    server,
    'move_by_drop',
    'Move shapes into or next to a target shape. Use this to reparent shapes (placement: "inside") or reorder siblings within a parent (placement: "before"/"after"). Works for reordering children inside auto-layout frames — e.g. move a child before/after another child to change the layout order.',
    {
      ...draftAndShapes,
      targetId: z.string().describe('Target shape ID'),
      placement: z
        .enum(['inside', 'before', 'after'])
        .describe('Where to place relative to target'),
    },
    async ({ draftId, pageId, shapeIds, targetId, placement }) => {
      const result = await sendToolRpc(draftId as string, getUserId(), 'move_by_drop', {
        pageId,
        shapeIds,
        targetId,
        placement,
      });
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    },
  );

  defineTool(
    server,
    'boolean_operation',
    'Apply a boolean operation on overlapping shapes',
    {
      ...draftAndShapes,
      operation: z
        .enum(['union', 'subtract', 'intersect', 'exclude'])
        .describe('Boolean operation type'),
    },
    async ({ draftId, pageId, shapeIds, operation }) => {
      const result = await sendToolRpc(draftId as string, getUserId(), 'boolean_operation', {
        pageId,
        shapeIds,
        operation,
      });
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    },
  );
}
