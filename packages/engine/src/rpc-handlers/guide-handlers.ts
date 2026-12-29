import { getPageGuides, addGuide, removeGuide } from '../guides';
import type { RpcHandler } from './types';
import { onPage } from './utils';

export function guideHandlers(): Record<string, RpcHandler> {
  return {
    list_guides: onPage((page) => {
      return { guides: getPageGuides(page.ydoc, page.pageId) };
    }),

    add_guide: onPage((page, args) => {
      return {
        guideId: addGuide(
          page.ydoc,
          page.pageId,
          args['axis'] as 'x' | 'y',
          args['position'] as number,
        ),
      };
    }),

    remove_guide: onPage((page, args) => {
      const guideId = args['guideId'] as string;
      if (!getPageGuides(page.ydoc, page.pageId).some((guide) => guide.id === guideId)) {
        throw new Error(`Guide "${guideId}" not found on page "${page.pageId}"`);
      }
      removeGuide(page.ydoc, page.pageId, guideId);
      return { ok: true };
    }),
  };
}
