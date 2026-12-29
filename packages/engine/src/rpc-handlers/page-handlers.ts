import { getPages, addPage, deletePage, renamePage, setPageBackgroundColor } from '../pages';
import type { RpcHandler } from './types';
import { onPage } from './utils';

export function pageHandlers(): Record<string, RpcHandler> {
  return {
    list_pages(ydoc) {
      return { pages: getPages(ydoc) };
    },

    add_page(ydoc, args) {
      return { pageId: addPage(ydoc, args['name'] as string | undefined) };
    },

    remove_page: onPage((page) => {
      deletePage(page.ydoc, page.pageId);
      return { ok: true };
    }),

    rename_page: onPage((page, args) => {
      renamePage(page.ydoc, page.pageId, args['name'] as string);
      return { ok: true };
    }),

    set_page_background: onPage((page, args) => {
      setPageBackgroundColor(page.ydoc, page.pageId, args['color'] as string | null);
      return { ok: true };
    }),
  };
}
