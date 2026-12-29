import type * as Y from 'yjs';
import type { PageScope } from '../pages';

export type RpcArgs = Record<string, unknown>;
export type RpcHandler = (ydoc: Y.Doc, args: RpcArgs) => unknown | Promise<unknown>;
export type PageRpcHandler = (page: PageScope, args: RpcArgs) => unknown | Promise<unknown>;
