import { getShape } from '../scene-graph';
import { getResolvedShapes } from '../variables';
import { isAutoLayoutFrame } from '../auto-layout';
import { applyAutoLayout, applyAutoLayoutForAncestors } from '../scene-graph/layout-ops';
import { exportToSvgAsync } from '../export';
import {
  generateCss,
  generateCssAllLayers,
  generateTailwind,
  generateTailwindAllLayers,
  generateSwiftUI,
  generateCompose,
  generateHtmlCss,
  generateHtmlTailwind,
} from '../codegen';
import { importSvgShapes, importHtmlShapes } from '../shape-import';
import type { RpcHandler } from './types';
import { collectShapesWithDescendants, onPage, requireShapes, optionalShapeId } from './utils';

export function interchangeHandlers(): Record<string, RpcHandler> {
  return {
    export_svg: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      // No `assetBaseUrl`: over budget this degrades to a comment rather than megabytes of
      // base64 in a JSON-RPC response.
      return exportToSvgAsync(shapes, { maxEmbedBytes: 3 * 1024 * 1024 });
    }),

    export_css: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      return generateCss(shapes);
    }),

    export_css_all_layers: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      return generateCssAllLayers(shapes);
    }),

    export_tailwind: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      return generateTailwind(shapes);
    }),

    export_tailwind_all_layers: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      return generateTailwindAllLayers(shapes);
    }),

    export_swiftui: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      return generateSwiftUI(shapes);
    }),

    export_compose: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      return generateCompose(shapes);
    }),

    import_svg: onPage((page, args) => {
      requireShapes(page, optionalShapeId(args['targetParentId']));
      const targetParentId = (args['targetParentId'] as string | undefined) ?? undefined;
      const shapeIds = importSvgShapes(page, args['svg'] as string, {
        targetParentId,
        cursorPosition:
          args['x'] !== undefined && args['y'] !== undefined
            ? { x: args['x'] as number, y: args['y'] as number }
            : undefined,
      });
      if (targetParentId) {
        const parent = getShape(page, targetParentId);
        if (parent && isAutoLayoutFrame(parent)) {
          applyAutoLayout(page, targetParentId);
        }
      }
      const firstShapeId = shapeIds[0];
      if (firstShapeId) {
        applyAutoLayoutForAncestors(page, firstShapeId);
      }
      return { shapeIds };
    }),

    import_html: onPage((page, args) => {
      requireShapes(page, optionalShapeId(args['targetParentId']));
      const targetParentId = (args['targetParentId'] as string | undefined) ?? undefined;
      const result = importHtmlShapes(page, args['html'] as string, {
        targetParentId,
        cursorPosition:
          args['x'] !== undefined && args['y'] !== undefined
            ? { x: args['x'] as number, y: args['y'] as number }
            : undefined,
      });

      if (targetParentId) {
        const parent = getShape(page, targetParentId);
        if (parent && isAutoLayoutFrame(parent)) {
          applyAutoLayout(page, targetParentId);
        }
      }
      const firstShapeId = result.rootIds[0];
      if (firstShapeId) {
        applyAutoLayoutForAncestors(page, firstShapeId);
      }

      return { shapeIds: result.rootIds, count: result.allIds.length, warnings: result.warnings };
    }),

    export_html: onPage((page, args) => {
      const ids = args['shapeIds'] as string[] | undefined;
      requireShapes(page, ids ?? []);
      const allShapes = getResolvedShapes(page);
      const shapes =
        ids && ids.length > 0 ? collectShapesWithDescendants(allShapes, ids) : allShapes;
      const format = (args['format'] as string | undefined) ?? 'tailwind';
      return format === 'css' ? generateHtmlCss(shapes) : generateHtmlTailwind(shapes);
    }),
  };
}
