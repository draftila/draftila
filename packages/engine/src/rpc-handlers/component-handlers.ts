import { createComponent, createInstance, listComponents, removeComponent } from '../components';
import { getExpandedShapeIds } from '../scene-graph';
import { toAbsoluteProps, onPage, requireShapes, optionalShapeId } from './utils';
import type { RpcHandler } from './types';

export function componentHandlers(): Record<string, RpcHandler> {
  return {
    create_component: onPage((page, args) => {
      requireShapes(page, args['shapeIds'] as string[]);
      const shapeIds = getExpandedShapeIds(page, args['shapeIds'] as string[]);
      return {
        componentId: createComponent(page, shapeIds, args['name'] as string),
      };
    }),

    create_instance: onPage((page, args) => {
      requireShapes(page, optionalShapeId(args['parentId']));
      const props = toAbsoluteProps(page, {
        x: args['x'],
        y: args['y'],
        parentId: args['parentId'],
      });
      return {
        rootIds: createInstance(
          page,
          args['componentId'] as string,
          props['x'] as number,
          props['y'] as number,
          args['parentId'] as string | undefined,
        ),
      };
    }),

    list_components(ydoc) {
      return { components: listComponents(ydoc) };
    },

    remove_component(ydoc, args) {
      return { ok: removeComponent(ydoc, args['componentId'] as string) };
    },
  };
}
