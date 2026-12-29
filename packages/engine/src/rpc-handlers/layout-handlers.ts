import type { StackMoveDirection, LayerDropPlacement } from '../scene-graph/types';
import type { BooleanOperation } from '../boolean-ops';
import { applyAutoLayout } from '../scene-graph/layout-ops';
import {
  opNudgeShapes,
  opFlipShapes,
  opGroupShapes,
  opUngroupShapes,
  opFrameSelection,
  opMoveInStack,
  opMoveByDrop,
  opAlignShapes,
  opDistributeShapes,
  opBooleanOperation,
} from '../operations';
import type { RpcHandler } from './types';
import { onPage, requireShapes } from './utils';

export function layoutHandlers(): Record<string, RpcHandler> {
  return {
    group_shapes: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      return { groupId: opGroupShapes(page, args['shapeIds'] as string[]) };
    }),

    ungroup_shapes: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      return { childIds: opUngroupShapes(page, args['shapeIds'] as string[]) };
    }),

    frame_selection: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      return { frameId: opFrameSelection(page, args['shapeIds'] as string[]) };
    }),

    align_shapes: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      type Alignment = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom';
      opAlignShapes(page, args['shapeIds'] as string[], args['alignment'] as Alignment);
      return { ok: true };
    }),

    distribute_shapes: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      type Direction = 'horizontal' | 'vertical';
      opDistributeShapes(page, args['shapeIds'] as string[], args['direction'] as Direction);
      return { ok: true };
    }),

    apply_auto_layout: onPage((page, args) => {
      requireShapes(page, [args['frameId'] as string]);
      applyAutoLayout(page, args['frameId'] as string);
      return { ok: true };
    }),

    nudge_shapes: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      opNudgeShapes(page, args['shapeIds'] as string[], args['dx'] as number, args['dy'] as number);
      return { ok: true };
    }),

    flip_shapes: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      opFlipShapes(page, args['shapeIds'] as string[], args['axis'] as 'horizontal' | 'vertical');
      return { ok: true };
    }),

    move_in_stack: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      const movedIds = opMoveInStack(
        page,
        args['shapeIds'] as string[],
        args['direction'] as StackMoveDirection,
      );
      return { movedIds };
    }),

    move_by_drop: onPage((page, args) => {
      requireShapes(page, [...(args['shapeIds'] as string[]), args['targetId'] as string]);
      const rawPlacement = args['placement'] as LayerDropPlacement;
      const enginePlacement: LayerDropPlacement =
        rawPlacement === 'before' ? 'after' : rawPlacement === 'after' ? 'before' : rawPlacement;
      const movedIds = opMoveByDrop(
        page,
        args['shapeIds'] as string[],
        args['targetId'] as string,
        enginePlacement,
      );
      return { movedIds };
    }),

    boolean_operation: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      return {
        resultId: opBooleanOperation(
          page,
          args['shapeIds'] as string[],
          args['operation'] as BooleanOperation,
        ),
      };
    }),
  };
}
