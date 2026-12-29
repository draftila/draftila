import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import {
  addGuide,
  addPage,
  addShape,
  createComponent,
  ensureFirstPage,
  getActivePageId,
  setActivePage,
  setVariable,
} from '@draftila/engine';
import { app } from '../../src/app';
import { resetRateLimitStore } from '../../src/common/middleware/rate-limit';
import * as apiKeysService from '../../src/modules/api-keys/api-keys.service';
import * as collaborationService from '../../src/modules/collaboration/collaboration.service';
import * as draftsService from '../../src/modules/drafts/drafts.service';
import * as projectsService from '../../src/modules/projects/projects.service';
import { initServerRpc } from '../../src/modules/mcp/server-rpc';
import { cleanApiKeys, cleanDatabase, createTestUser } from '../helpers';

const PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

interface PageContent {
  marker: string;
  color: string;
  width: number;
  height: number;
  guide: number;
}

const CONTENT_A: PageContent = {
  marker: 'yankee',
  color: '#AA1111',
  width: 640,
  height: 480,
  guide: 1111,
};
const CONTENT_B: PageContent = {
  marker: 'zulu',
  color: '#11BB22',
  width: 500,
  height: 700,
  guide: 2222,
};

interface PageFixture {
  pageId: string;
  backgroundId: string;
  firstId: string;
  secondId: string;
  thirdId: string;
  frameId: string;
  groupId: string;
  guideId: string;
  componentId: string;
}

interface DraftFixture {
  draftId: string;
  ydoc: Y.Doc;
  pageA: PageFixture;
  pageB: PageFixture;
}

interface ToolContent {
  type: string;
  text?: string;
  data?: string;
}

interface ToolResult {
  content: ToolContent[];
  isError: boolean;
  text: string;
}

type ToolArgs = Record<string, unknown>;
type ArgsBuilder = (page: PageFixture) => ToolArgs;

const pair: ArgsBuilder = (page) => ({ shapeIds: [page.firstId, page.secondId] });
const trio: ArgsBuilder = (page) => ({ shapeIds: [page.firstId, page.secondId, page.thirdId] });
const nothing: ArgsBuilder = () => ({});

const TEXT_EXPORT_TOOLS = [
  'export_svg',
  'export_html',
  'export_css',
  'export_css_all_layers',
  'export_tailwind',
  'export_tailwind_all_layers',
  'export_swiftui',
  'export_compose',
];

const READ_TOOLS: Record<string, ArgsBuilder> = {
  get_shape: (page) => ({ shapeId: page.firstId }),
  list_shapes: nothing,
  find_shapes: () => ({ type: 'rectangle' }),
  list_guides: nothing,
  export_png: nothing,
  ...Object.fromEntries(TEXT_EXPORT_TOOLS.map((tool) => [tool, nothing])),
};

const WRITE_TOOLS: Record<string, ArgsBuilder> = {
  create_shape: () => ({ type: 'rectangle', props: { width: 10, height: 10 } }),
  update_shape: (page) => ({ shapeId: page.firstId, props: { width: 77 } }),
  delete_shapes: pair,
  duplicate_shapes: pair,
  batch_create_shapes: () => ({
    shapes: [
      {
        type: 'frame',
        props: { width: 50, height: 50 },
        children: [{ type: 'rectangle', props: { width: 10, height: 10 } }],
      },
    ],
  }),
  batch_update_shapes: (page) => ({ updates: [{ shapeId: page.firstId, props: { width: 77 } }] }),
  group_shapes: pair,
  ungroup_shapes: (page) => ({ shapeIds: [page.groupId] }),
  frame_selection: pair,
  align_shapes: (page) => ({ ...pair(page), alignment: 'left' }),
  distribute_shapes: (page) => ({ ...trio(page), direction: 'horizontal' }),
  apply_auto_layout: (page) => ({ frameId: page.frameId }),
  nudge_shapes: (page) => ({ ...pair(page), dx: 3, dy: 4 }),
  flip_shapes: (page) => ({ ...pair(page), axis: 'horizontal' }),
  move_in_stack: (page) => ({ shapeIds: [page.firstId], direction: 'to-front' }),
  move_by_drop: (page) => ({
    shapeIds: [page.firstId],
    targetId: page.frameId,
    placement: 'inside',
  }),
  boolean_operation: (page) => ({ ...pair(page), operation: 'union' }),
  create_component: (page) => ({ ...pair(page), name: 'Pair' }),
  create_instance: (page) => ({ componentId: page.componentId, x: 5, y: 5 }),
  bind_variable: (page) => ({ shapeId: page.firstId, target: 'fill', variableId: 'brand' }),
  unbind_variable: (page) => ({ shapeId: page.thirdId, target: 'fill' }),
  insert_icon: () => ({ name: 'search' }),
  import_svg: () => ({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#123456"/></svg>',
  }),
  import_html: () => ({ html: '<div class="w-8 h-8 bg-white"></div>' }),
  add_guide: () => ({ axis: 'x', position: 42 }),
  remove_guide: (page) => ({ guideId: page.guideId }),
  remove_page: nothing,
  rename_page: () => ({ name: 'Renamed' }),
  set_page_background: () => ({ color: '#123456' }),
};

const PAGE_TOOLS: Record<string, ArgsBuilder> = { ...READ_TOOLS, ...WRITE_TOOLS };

const DRAFT_TOOLS = [
  'list_pages',
  'add_page',
  'list_components',
  'remove_component',
  'list_variables',
  'set_variable',
  'delete_variable',
  'list_icons',
];

const GLOBAL_TOOLS = ['list_drafts', 'list_fonts'];

function pngDimensions(result: ToolResult): { width: number; height: number } {
  const bytes = Buffer.from(result.content[0]?.data ?? '', 'base64');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function pageSnapshot(ydoc: Y.Doc, pageId: string): unknown {
  const page = (ydoc.getMap('pages') as Y.Map<Y.Map<unknown>>).get(pageId);
  return page ? page.toJSON() : null;
}

function expectOnlyMarker(text: string, present: PageContent, absent: PageContent) {
  const output = text.toLowerCase();
  const isPresent = [present.marker, present.color.toLowerCase()].some((m) => output.includes(m));
  expect(isPresent).toBe(true);
  expect(output).not.toContain(absent.marker);
  expect(output).not.toContain(absent.color.toLowerCase());
}

function populatePage(ydoc: Y.Doc, pageId: string, content: PageContent): PageFixture {
  const scope = { ydoc, pageId };
  const { marker, color } = content;
  const fills = [{ color, opacity: 1, visible: true }];
  const add = (type: 'rectangle' | 'text' | 'frame' | 'group', name: string, props: ToolArgs) =>
    addShape(scope, type, { name: `${marker}-${name}`, ...props } as Partial<Shape>);

  const backgroundId = add('rectangle', 'background', {
    x: 0,
    y: 0,
    width: content.width,
    height: content.height,
    fills,
  });
  const firstId = add('rectangle', 'first', { x: 10, y: 10, width: 40, height: 40, fills });
  const secondId = add('rectangle', 'second', { x: 30, y: 30, width: 40, height: 40, fills });
  const thirdId = add('rectangle', 'third', {
    x: 200,
    y: 10,
    width: 40,
    height: 40,
    fills: [{ color, colorVar: 'brand', opacity: 1, visible: true }],
  });
  add('text', 'text', {
    x: 10,
    y: 100,
    width: 100,
    height: 20,
    content: `${marker} text`,
    fontFamily: 'sans-serif',
    fills,
  });
  const frameId = add('frame', 'frame', {
    x: 10,
    y: 150,
    width: 200,
    height: 100,
    layoutMode: 'horizontal',
    layoutGap: 8,
    fills,
  });
  add('rectangle', 'framed', { x: 90, y: 200, width: 20, height: 20, parentId: frameId, fills });
  const groupId = add('group', 'group', { x: 10, y: 300, width: 40, height: 40 });
  add('rectangle', 'grouped', { x: 10, y: 300, width: 40, height: 40, parentId: groupId, fills });

  return {
    pageId,
    backgroundId,
    firstId,
    secondId,
    thirdId,
    frameId,
    groupId,
    guideId: addGuide(ydoc, pageId, 'x', content.guide),
    componentId: createComponent(scope, [firstId], `${marker}-component`),
  };
}

describe('mcp page targeting', () => {
  let userId: string;
  let validApiKey: string;
  let projectId: string;
  const seededDrafts: string[] = [];

  beforeAll(async () => {
    await cleanDatabase();
    resetRateLimitStore('sign-in');
    resetRateLimitStore('sign-up');
    const result = await createTestUser();
    userId = result.user.id;
    const project = await projectsService.create({ name: 'Targeting Project', ownerId: userId });
    projectId = project.id;
  });

  afterAll(() => {
    for (const id of seededDrafts) collaborationService.destroyRoom(id);
    collaborationService.setRpcInterceptor(null);
  });

  beforeEach(async () => {
    await cleanApiKeys();
    resetRateLimitStore('mcp');
    resetRateLimitStore('api-general');
    const { key } = await apiKeysService.create(userId, 'Targeting Test Key');
    validApiKey = key;
    initServerRpc();
  });

  async function rpc<T>(method: string, params: ToolArgs): Promise<T> {
    const res = await app.request('/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validApiKey}`,
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: '1' }),
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { result: T }).result;
  }

  async function callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    const result = await rpc<{ content?: ToolContent[]; isError?: boolean }>('tools/call', {
      name,
      arguments: args,
    });
    const content = result.content ?? [];
    return { content, isError: result.isError ?? false, text: content[0]?.text ?? '' };
  }

  async function callJson<T>(name: string, args: ToolArgs): Promise<T> {
    const result = await callTool(name, args);
    if (result.isError) throw new Error(result.text);
    return JSON.parse(result.text) as T;
  }

  async function createDraft(): Promise<string> {
    const draft = await draftsService.create({ name: 'Targeting Draft', projectId });
    seededDrafts.push(draft.id);
    return draft.id;
  }

  async function seedDraft(): Promise<DraftFixture> {
    const draftId = await createDraft();
    const { ydoc } = await collaborationService.getOrCreateRoom(draftId);
    setVariable(ydoc, 'brand', 'Brand', '#777777');
    const pageAId = ensureFirstPage(ydoc);
    const pageBId = addPage(ydoc, 'Second');
    const pageA = populatePage(ydoc, pageAId, CONTENT_A);
    const pageB = populatePage(ydoc, pageBId, CONTENT_B);
    setActivePage(ydoc, pageAId);
    return { draftId, ydoc, pageA, pageB };
  }

  async function shapeNames(draftId: string, pageId: string): Promise<string[]> {
    const { shapes } = await callJson<{ shapes: Shape[] }>('list_shapes', { draftId, pageId });
    return shapes.map((shape) => shape.name);
  }

  describe('drafts without pages', () => {
    interface PageList {
      pages: Array<{ id: string }>;
    }

    test('list_pages returns one page with a stable ID on a new draft', async () => {
      const draftId = await createDraft();
      const first = await callJson<PageList>('list_pages', { draftId });
      const second = await callJson<PageList>('list_pages', { draftId });

      expect(first.pages).toHaveLength(1);
      expect(second.pages).toEqual(first.pages);
    });

    test('concurrent first calls agree on the page', async () => {
      const draftId = await createDraft();
      const results = await Promise.all(
        Array.from({ length: 5 }, () => callJson<PageList>('list_pages', { draftId })),
      );

      const ids = results.flatMap(({ pages }) => pages.map((page) => page.id));
      expect(ids).toHaveLength(5);
      expect(new Set(ids).size).toBe(1);
    });

    test('legacy top-level shapes are moved onto the first page', async () => {
      const draftId = await createDraft();
      const legacy = new Y.Doc();
      addShape(legacy, 'rectangle', { name: 'legacy' });
      await draftsService.saveYjsState(draftId, Buffer.from(Y.encodeStateAsUpdate(legacy)));

      const { pages } = await callJson<PageList>('list_pages', { draftId });

      expect(pages).toHaveLength(1);
      expect(await shapeNames(draftId, pages[0]!.id)).toEqual(['legacy']);
    });
  });

  test('every tool is classified and declares the IDs it needs', async () => {
    const { tools } = await rpc<{
      tools: Array<{ name: string; inputSchema: { required?: string[] } }>;
    }>('tools/list', {});
    const required = new Map(tools.map((tool) => [tool.name, tool.inputSchema.required ?? []]));

    expect(Object.keys(PAGE_TOOLS)).toHaveLength(42);
    expect([...required.keys()].sort()).toEqual(
      [...Object.keys(PAGE_TOOLS), ...DRAFT_TOOLS, ...GLOBAL_TOOLS].sort(),
    );
    for (const name of Object.keys(PAGE_TOOLS)) {
      expect(required.get(name)).toContain('draftId');
      expect(required.get(name)).toContain('pageId');
    }
    for (const name of DRAFT_TOOLS) {
      expect(required.get(name)).toContain('draftId');
      expect(required.get(name)).not.toContain('pageId');
    }
    for (const name of GLOBAL_TOOLS) {
      expect(required.get(name)).not.toContain('draftId');
      expect(required.get(name)).not.toContain('pageId');
    }
    expect(required.has('set_active_page')).toBe(false);
  });

  describe('concurrent calls', () => {
    async function expectInterleavedCallsToStayApart(drafts: DraftFixture[]) {
      const targets = drafts.flatMap(({ draftId, pageA, pageB }, draftIndex) => [
        { draftId, page: pageA, label: `d${draftIndex}-a` },
        { draftId, page: pageB, label: `d${draftIndex}-b` },
      ]);
      const before = await Promise.all(
        targets.map(({ draftId, page }) => shapeNames(draftId, page.pageId)),
      );

      const calls: Array<Promise<unknown>> = [];
      for (let round = 0; round < 5; round++) {
        for (const { draftId, page, label } of targets) {
          const target = { draftId, pageId: page.pageId };
          calls.push(
            callJson('create_shape', {
              ...target,
              type: 'rectangle',
              props: { name: `${label}-${round}`, width: 10, height: 10 },
            }),
            callJson('update_shape', {
              ...target,
              shapeId: page.backgroundId,
              props: { name: `${label}-background` },
            }),
          );
        }
      }
      await Promise.all(calls);

      for (const [index, { draftId, page, label }] of targets.entries()) {
        const created = Array.from({ length: 5 }, (_, round) => `${label}-${round}`);
        const kept = before[index]!.filter((name) => !name.endsWith('-background'));
        expect((await shapeNames(draftId, page.pageId)).sort()).toEqual(
          [...kept, `${label}-background`, ...created].sort(),
        );
      }
    }

    test('interleaved writes to two pages of one draft stay on their own page', async () => {
      await expectInterleavedCallsToStayApart([await seedDraft()]);
    });

    test('interleaved writes to two drafts stay in their own draft', async () => {
      await expectInterleavedCallsToStayApart([await seedDraft(), await seedDraft()]);
    });

    test('an export keeps its page while another page is written to', async () => {
      const { draftId, ydoc, pageA, pageB } = await seedDraft();
      addShape({ ydoc, pageId: pageB.pageId }, 'image', {
        x: 20,
        y: 20,
        width: 10,
        height: 10,
        src: PNG_DATA_URI,
      } as Partial<Shape>);

      const [image] = await Promise.all([
        callTool('export_png', { draftId, pageId: pageB.pageId }),
        ...Array.from({ length: 10 }, (_, index) =>
          callJson('create_shape', {
            draftId,
            pageId: pageA.pageId,
            type: 'rectangle',
            props: { x: 1000 + index * 100, y: 0, width: 50, height: 50 },
          }),
        ),
      ]);

      expect(pngDimensions(image)).toEqual({ width: CONTENT_B.width, height: CONTENT_B.height });
    });
  });

  describe('writes', () => {
    test.each(Object.keys(WRITE_TOOLS))('%s changes only the given page', async (tool) => {
      const { draftId, ydoc, pageA, pageB } = await seedDraft();
      const beforeA = pageSnapshot(ydoc, pageA.pageId);
      const beforeB = pageSnapshot(ydoc, pageB.pageId);

      const result = await callTool(tool, {
        draftId,
        pageId: pageB.pageId,
        ...WRITE_TOOLS[tool]!(pageB),
      });

      expect(result).toMatchObject({ isError: false });
      expect(pageSnapshot(ydoc, pageA.pageId)).toEqual(beforeA);
      expect(getActivePageId(ydoc)).toBe(pageA.pageId);
      if (tool === 'create_component') {
        expect(pageSnapshot(ydoc, pageB.pageId)).toEqual(beforeB);
      } else {
        expect(pageSnapshot(ydoc, pageB.pageId)).not.toEqual(beforeB);
      }
    });

    test('an empty optional parent ID means no parent', async () => {
      const { draftId, pageB } = await seedDraft();
      const target = { draftId, pageId: pageB.pageId };
      const calls: Array<[string, ToolArgs]> = [
        ['create_shape', { type: 'rectangle', props: { parentId: '' } }],
        ['update_shape', { shapeId: pageB.firstId, props: { parentId: '' } }],
        ['batch_create_shapes', { shapes: [{ type: 'rectangle', props: { parentId: '' } }] }],
        ['list_shapes', { parentId: '' }],
        ['find_shapes', { type: 'rectangle', parentId: '' }],
        ['create_instance', { ...WRITE_TOOLS['create_instance']!(pageB), parentId: '' }],
        ['insert_icon', { name: 'search', parentId: '' }],
        ['import_svg', { ...WRITE_TOOLS['import_svg']!(pageB), targetParentId: '' }],
        ['import_html', { ...WRITE_TOOLS['import_html']!(pageB), targetParentId: '' }],
      ];
      for (const [tool, args] of calls) {
        const result = await callTool(tool, { ...target, ...args });
        expect({ tool, ...result }).toMatchObject({ tool, isError: false });
      }

      const batch = await callJson<{ ok: boolean }>('batch_update_shapes', {
        ...target,
        updates: [{ shapeId: pageB.secondId, props: { parentId: '' } }],
      });
      expect(batch.ok).toBe(true);
      expect((await callTool('get_shape', { ...target, shapeId: '' })).isError).toBe(true);
    });

    test('create_component captures shapes from the given page', async () => {
      const { draftId, pageB } = await seedDraft();
      const { componentId } = await callJson<{ componentId: string }>('create_component', {
        draftId,
        pageId: pageB.pageId,
        shapeIds: [pageB.frameId],
        name: 'Captured',
      });

      const { components } = await callJson<{
        components: Array<{ id: string; shapes: Array<{ name: string }> }>;
      }>('list_components', { draftId });
      const captured = components.find((component) => component.id === componentId);
      expect(captured?.shapes.map((shape) => shape.name)).toEqual(['zulu-frame', 'zulu-framed']);
    });

    test('a component made on one page can be placed on another', async () => {
      const { draftId, pageA, pageB } = await seedDraft();
      const { rootIds } = await callJson<{ rootIds: string[] }>('create_instance', {
        draftId,
        pageId: pageB.pageId,
        componentId: pageA.componentId,
        x: 0,
        y: 0,
      });

      const placed = await callJson<Shape>('get_shape', {
        draftId,
        pageId: pageB.pageId,
        shapeId: rootIds[0],
      });
      expect(placed.name).toBe('yankee-first');
    });
  });

  describe('reads', () => {
    test.each(['get_shape', 'list_shapes', 'find_shapes', ...TEXT_EXPORT_TOOLS])(
      '%s returns only content from the given page',
      async (tool) => {
        const { draftId, pageB } = await seedDraft();
        const result = await callTool(tool, {
          draftId,
          pageId: pageB.pageId,
          ...READ_TOOLS[tool]!(pageB),
        });

        expect(result.isError).toBe(false);
        expectOnlyMarker(result.text, CONTENT_B, CONTENT_A);
      },
    );

    test('list_variables reports each bound shape under its own page', async () => {
      const { draftId, pageA, pageB } = await seedDraft();
      const { variables } = await callJson<{
        variables: Array<{ shapeIds: string[]; shapes: unknown[]; pageIds: string[] }>;
      }>('list_variables', { draftId, variableId: 'brand' });

      expect(variables).toHaveLength(1);
      expect(variables[0]!.shapes).toHaveLength(2);
      expect(variables[0]!.shapes).toContainEqual({
        pageId: pageA.pageId,
        shapeIds: [pageA.thirdId],
      });
      expect(variables[0]!.shapes).toContainEqual({
        pageId: pageB.pageId,
        shapeIds: [pageB.thirdId],
      });
      expect([...variables[0]!.shapeIds].sort()).toEqual([pageA.thirdId, pageB.thirdId].sort());
      expect(variables[0]!.pageIds).toEqual([]);
    });

    test('list_guides returns only guides from the given page', async () => {
      const { draftId, pageB } = await seedDraft();
      const { guides } = await callJson<{ guides: Array<{ position: number }> }>('list_guides', {
        draftId,
        pageId: pageB.pageId,
      });
      expect(guides.map((guide) => guide.position)).toEqual([CONTENT_B.guide]);
    });

    test('export_png renders the given page', async () => {
      const { draftId, pageB } = await seedDraft();
      const image = await callTool('export_png', { draftId, pageId: pageB.pageId });
      expect(pngDimensions(image)).toEqual({ width: CONTENT_B.width, height: CONTENT_B.height });
    });
  });

  describe('errors', () => {
    test('every page-scoped tool rejects an unknown page', async () => {
      const { draftId, pageB } = await seedDraft();
      for (const [tool, buildArgs] of Object.entries(PAGE_TOOLS)) {
        const result = await callTool(tool, {
          draftId,
          pageId: 'missing-page',
          ...buildArgs(pageB),
        });
        expect({ tool, ...result }).toMatchObject({
          tool,
          isError: true,
          text: 'Page "missing-page" not found in this draft. Call list_pages for valid page IDs.',
        });
      }
    });

    test('every page-scoped tool rejects a missing pageId', async () => {
      const { draftId, pageB } = await seedDraft();
      for (const [tool, buildArgs] of Object.entries(PAGE_TOOLS)) {
        const result = await callTool(tool, { draftId, ...buildArgs(pageB) });
        expect({ tool, isError: result.isError }).toEqual({ tool, isError: true });
        expect(result.text).toContain('pageId');
      }
    });

    test('a shape from another page is rejected for every argument that names a shape', async () => {
      const { draftId, ydoc, pageA, pageB } = await seedDraft();
      const foreign = pageA.firstId;
      const cases: Array<[string, ToolArgs]> = [];

      for (const [tool, buildArgs] of Object.entries(PAGE_TOOLS)) {
        const args = buildArgs(pageB);
        if (Array.isArray(args['shapeIds']) || tool.startsWith('export_')) {
          cases.push([tool, { ...args, shapeIds: [foreign] }]);
          cases.push([tool, { ...args, shapeIds: [pageB.firstId, foreign] }]);
        }
        for (const key of ['shapeId', 'frameId', 'targetId']) {
          if (key in args) cases.push([tool, { ...args, [key]: foreign }]);
        }
      }
      for (const tool of ['list_shapes', 'find_shapes', 'create_instance', 'insert_icon']) {
        cases.push([tool, { ...PAGE_TOOLS[tool]!(pageB), parentId: foreign }]);
      }
      for (const tool of ['import_svg', 'import_html']) {
        cases.push([tool, { ...PAGE_TOOLS[tool]!(pageB), targetParentId: foreign }]);
      }
      cases.push(
        ['create_shape', { type: 'rectangle', props: { parentId: foreign } }],
        ['update_shape', { shapeId: pageB.firstId, props: { parentId: foreign } }],
        [
          'batch_create_shapes',
          {
            shapes: [{ type: 'rectangle' }, { type: 'rectangle', props: { parentId: foreign } }],
          },
        ],
        [
          'batch_create_shapes',
          {
            shapes: [
              {
                type: 'frame',
                children: [{ type: 'rectangle', props: { parentId: foreign } }],
              },
            ],
          },
        ],
      );
      const beforeA = pageSnapshot(ydoc, pageA.pageId);
      const beforeB = pageSnapshot(ydoc, pageB.pageId);

      for (const [index, [tool, args]] of cases.entries()) {
        if (index % 50 === 0) resetRateLimitStore('mcp');
        const result = await callTool(tool, { draftId, pageId: pageB.pageId, ...args });
        expect({ tool, ...result }).toMatchObject({
          tool,
          isError: true,
          text: `Shape "${foreign}" not found on page "${pageB.pageId}"`,
        });
      }

      expect(pageSnapshot(ydoc, pageA.pageId)).toEqual(beforeA);
      expect(pageSnapshot(ydoc, pageB.pageId)).toEqual(beforeB);
    });

    test('every missing shape is listed', async () => {
      const { draftId, pageA, pageB } = await seedDraft();
      const result = await callTool('delete_shapes', {
        draftId,
        pageId: pageB.pageId,
        shapeIds: [pageA.firstId, pageB.firstId, pageA.secondId],
      });
      expect(result.text).toBe(
        `Shapes "${pageA.firstId}", "${pageA.secondId}" not found on page "${pageB.pageId}"`,
      );
    });

    test('batch_update_shapes fails only the items that name an off-page shape', async () => {
      const { draftId, ydoc, pageA, pageB } = await seedDraft();
      const beforeA = pageSnapshot(ydoc, pageA.pageId);
      const error = (id: string) => `Shape "${id}" not found on page "${pageB.pageId}"`;

      const result = await callJson<{ ok: boolean; results: unknown[] }>('batch_update_shapes', {
        draftId,
        pageId: pageB.pageId,
        updates: [
          { shapeId: pageA.firstId, props: { width: 99 } },
          { shapeId: pageB.firstId, props: { width: 99, parentId: pageA.frameId } },
          { shapeId: pageB.secondId, props: { width: 99, parentId: null } },
        ],
      });

      expect(result).toEqual({
        ok: false,
        results: [
          { shapeId: pageA.firstId, ok: false, error: error(pageA.firstId) },
          { shapeId: pageB.firstId, ok: false, error: error(pageA.frameId) },
          { shapeId: pageB.secondId, ok: true },
        ],
      });
      const widthOf = async (shapeId: string) =>
        (await callJson<Shape>('get_shape', { draftId, pageId: pageB.pageId, shapeId })).width;
      expect(await widthOf(pageB.firstId)).toBe(40);
      expect(await widthOf(pageB.secondId)).toBe(99);
      expect(pageSnapshot(ydoc, pageA.pageId)).toEqual(beforeA);
    });

    test('remove_guide rejects a guide from another page', async () => {
      const { draftId, ydoc, pageA, pageB } = await seedDraft();
      const beforeA = pageSnapshot(ydoc, pageA.pageId);
      const result = await callTool('remove_guide', {
        draftId,
        pageId: pageB.pageId,
        guideId: pageA.guideId,
      });
      expect(result.isError).toBe(true);
      expect(result.text).toBe(`Guide "${pageA.guideId}" not found on page "${pageB.pageId}"`);
      expect(pageSnapshot(ydoc, pageA.pageId)).toEqual(beforeA);
    });

    test('a removed page is unknown to later calls and other pages still work', async () => {
      const { draftId, pageA, pageB } = await seedDraft();
      await callJson('remove_page', { draftId, pageId: pageB.pageId });

      const removed = await callTool('list_shapes', { draftId, pageId: pageB.pageId });
      expect(removed.isError).toBe(true);
      expect(removed.text).toContain(`Page "${pageB.pageId}" not found`);
      expect(await shapeNames(draftId, pageA.pageId)).toContain('yankee-first');
    });
  });
});
