import { describe, test, expect, beforeEach } from 'bun:test';
import * as Y from 'yjs';
import type { Shape } from '@draftila/shared';
import {
  clearImageCache,
  collectImageSources,
  getCachedImage,
  preloadImage,
  preloadImages,
  registerImage,
  resolveImage,
  setImageCacheLimit,
  setImageLoader,
  onImageLoaded,
  svgToDataUri,
} from '../src/image-cache';
import { ensureDefaultPage } from '../src/pages';
import { createRpcHandlers } from '../src/rpc-handlers';
import { getAllShapes, initDocument } from '../src/scene-graph';

const SVG_NAMESPACE = 'xmlns="http://www.w3.org/2000/svg"';

function fakeImage(size = 1): HTMLImageElement {
  return { naturalWidth: size, naturalHeight: size } as unknown as HTMLImageElement;
}

function shape(props: Record<string, unknown>): Shape {
  return {
    id: 'shape',
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    ...props,
  } as unknown as Shape;
}

describe('image-cache', () => {
  beforeEach(() => {
    clearImageCache();
    setImageCacheLimit(Number.POSITIVE_INFINITY);
    setImageLoader((src) => Promise.resolve(fakeImage(src.length)));
  });

  test('caches loaded images and reuses them', async () => {
    let loads = 0;
    setImageLoader(() => {
      loads++;
      return Promise.resolve(fakeImage());
    });

    await preloadImage('a.png');
    await preloadImage('a.png');

    expect(loads).toBe(1);
    expect(getCachedImage('a.png')).not.toBeNull();
  });

  test('deduplicates concurrent loads of the same source', async () => {
    let loads = 0;
    setImageLoader(() => {
      loads++;
      return Promise.resolve(fakeImage());
    });

    await Promise.all([preloadImage('a.png'), preloadImage('a.png')]);

    expect(loads).toBe(1);
  });

  test('does not cache images that fail to load', async () => {
    setImageLoader(() => Promise.reject(new Error('boom')));

    await expect(preloadImage('broken.png')).rejects.toThrow('boom');
    expect(getCachedImage('broken.png')).toBeNull();
  });

  test('resolveImage requests a missing image once and stops retrying after failure', async () => {
    let loads = 0;
    setImageLoader(() => {
      loads++;
      return Promise.reject(new Error('boom'));
    });

    expect(resolveImage('broken.png')).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    expect(resolveImage('broken.png')).toBeNull();
    expect(resolveImage('broken.png')).toBeNull();

    expect(loads).toBe(1);
  });

  test('resolveImage returns the image once it is loaded', async () => {
    await preloadImage('a.png');
    expect(resolveImage('a.png')).not.toBeNull();
  });

  test('registerImage makes an image available without loading it', () => {
    setImageLoader(() => Promise.reject(new Error('should not load')));
    registerImage('local.png', fakeImage());

    expect(resolveImage('local.png')).not.toBeNull();
  });

  test('evicts least recently used images once the byte limit is exceeded', async () => {
    setImageCacheLimit(8);
    setImageLoader(() => Promise.resolve(fakeImage()));

    await preloadImage('a.png');
    await preloadImage('b.png');
    getCachedImage('a.png');
    await preloadImage('c.png');

    expect(getCachedImage('b.png')).toBeNull();
    expect(getCachedImage('a.png')).not.toBeNull();
    expect(getCachedImage('c.png')).not.toBeNull();
  });

  test('keeps a single image cached even when it exceeds the limit', async () => {
    setImageCacheLimit(1);
    setImageLoader(() => Promise.resolve(fakeImage(100)));

    await preloadImage('big.png');

    expect(getCachedImage('big.png')).not.toBeNull();
  });

  test('preloadImages loads every source and swallows failures', async () => {
    const loaded: string[] = [];
    setImageLoader((src) => {
      loaded.push(src);
      return src === 'bad.png' ? Promise.reject(new Error('boom')) : Promise.resolve(fakeImage());
    });

    const result = await preloadImages(['a.png', 'b.png', 'bad.png', 'a.png'], { concurrency: 2 });

    expect(loaded.toSorted()).toEqual(['a.png', 'b.png', 'bad.png']);
    expect(getCachedImage('b.png')).not.toBeNull();
    expect(getCachedImage('bad.png')).toBeNull();
    expect(result).toEqual({ requested: 3, loaded: 2, failed: 1, skipped: 0 });
  });

  test('preloadImages stops at the source limit and reports the remainder as skipped', async () => {
    const loaded: string[] = [];
    setImageLoader((src) => {
      loaded.push(src);
      return Promise.resolve(fakeImage());
    });

    const result = await preloadImages(['a.png', 'b.png', 'c.png'], { concurrency: 1, limit: 2 });

    expect(loaded).toEqual(['a.png', 'b.png']);
    expect(result).toEqual({ requested: 3, loaded: 2, failed: 0, skipped: 1 });
  });

  test('preloadImages abandons remaining sources once the deadline passes', async () => {
    const loaded: string[] = [];
    setImageLoader((src) => {
      loaded.push(src);
      return new Promise((resolve) => setTimeout(() => resolve(fakeImage()), 20));
    });

    const result = await preloadImages(['a.png', 'b.png', 'c.png'], {
      concurrency: 1,
      timeoutMs: 10,
    });

    expect(loaded).toEqual(['a.png']);
    expect(result).toEqual({ requested: 3, loaded: 1, failed: 0, skipped: 2 });
  });

  test('collects image sources from image shapes, svg shapes and image fills', () => {
    const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>';
    const sources = collectImageSources([
      shape({ id: 'a', type: 'image', src: 'https://example.com/a.png' }),
      shape({ id: 'b', type: 'svg', svgContent }),
      shape({ id: 'c', fills: [{ imageSrc: 'https://example.com/b.png', visible: true }] }),
      shape({ id: 'd', fills: [{ color: '#ffffff', opacity: 1, visible: true }] }),
      shape({ id: 'e', type: 'image', src: 'https://example.com/a.png' }),
    ]);

    expect(sources).toEqual([
      'https://example.com/a.png',
      svgToDataUri(svgContent),
      'https://example.com/b.png',
    ]);
  });

  test('ignores shapes without image sources', () => {
    expect(
      collectImageSources([shape({ type: 'image', src: '' }), shape({ type: 'svg' })]),
    ).toEqual([]);
  });

  test('notifies subscribers with the loaded src when an image is registered', () => {
    const loaded: string[] = [];
    const unsubscribe = onImageLoaded((src) => loaded.push(src));

    registerImage('https://example.com/a.png', fakeImage());

    expect(loaded).toEqual(['https://example.com/a.png']);
    unsubscribe();
  });

  test('notifies subscribers when a preloaded image resolves', async () => {
    const loaded: string[] = [];
    const unsubscribe = onImageLoaded((src) => loaded.push(src));

    await preloadImage('https://example.com/b.png');

    expect(loaded).toEqual(['https://example.com/b.png']);
    unsubscribe();
  });

  test('stops notifying after unsubscribe', () => {
    const loaded: string[] = [];
    const unsubscribe = onImageLoaded((src) => loaded.push(src));

    registerImage('https://example.com/a.png', fakeImage());
    unsubscribe();
    registerImage('https://example.com/b.png', fakeImage());

    expect(loaded).toEqual(['https://example.com/a.png']);
  });
});

function decodeSvgUri(uri: string): string {
  return decodeURIComponent(uri.slice(uri.indexOf(',') + 1));
}

describe('svgToDataUri', () => {
  test('declares the namespace once on a root without it', () => {
    expect(decodeSvgUri(svgToDataUri('<svg width="1"><path d="M0 0"/></svg>'))).toBe(
      `<svg ${SVG_NAMESPACE} width="1"><path d="M0 0"/></svg>`,
    );
  });

  test.each([
    ['double-quoted', '<svg width="1" xmlns="http://www.w3.org/2000/svg"></svg>'],
    ['single-quoted', "<svg xmlns='http://www.w3.org/2000/svg' width='1'></svg>"],
  ])('leaves a root with a %s namespace unchanged', (_quoting, svg) => {
    expect(decodeSvgUri(svgToDataUri(svg))).toBe(svg);
  });

  test('does not treat xmlns:xlink as the default namespace', () => {
    expect(
      decodeSvgUri(svgToDataUri('<svg xmlns:xlink="http://www.w3.org/1999/xlink"></svg>')),
    ).toBe(`<svg ${SVG_NAMESPACE} xmlns:xlink="http://www.w3.org/1999/xlink"></svg>`);
  });

  test('ignores namespace-like text and tag ends inside quoted attribute values', () => {
    expect(decodeSvgUri(svgToDataUri('<svg aria-label="a > b xmlns=c"></svg>'))).toBe(
      `<svg ${SVG_NAMESPACE} aria-label="a > b xmlns=c"></svg>`,
    );

    const declaredAfterTagEnd = `<svg aria-label="a > b" ${SVG_NAMESPACE}></svg>`;
    expect(decodeSvgUri(svgToDataUri(declaredAfterTagEnd))).toBe(declaredAfterTagEnd);
  });

  test('changes only the root when an svg is nested', () => {
    expect(decodeSvgUri(svgToDataUri('<svg><svg width="1"></svg></svg>'))).toBe(
      `<svg ${SVG_NAMESPACE}><svg width="1"></svg></svg>`,
    );

    const declaredRoot = `<svg ${SVG_NAMESPACE}><svg width="1"></svg></svg>`;
    expect(decodeSvgUri(svgToDataUri(declaredRoot))).toBe(declaredRoot);
  });

  test('leaves a prefixed root unchanged', () => {
    const svg = '<svg:svg xmlns:svg="http://www.w3.org/2000/svg"></svg:svg>';
    expect(decodeSvgUri(svgToDataUri(svg))).toBe(svg);
  });
});

describe('svg written over RPC without a namespace', () => {
  const bareSvg = '<svg width="24" height="24"><rect width="24" height="24" fill="red"/></svg>';
  const originalSvg = `<svg ${SVG_NAMESPACE} width="24" height="24"></svg>`;
  const handlers = createRpcHandlers();

  function newDoc(): { ydoc: Y.Doc; pageId: string } {
    const ydoc = new Y.Doc();
    initDocument(ydoc);
    return { ydoc, pageId: ensureDefaultPage(ydoc) };
  }

  async function createSvg(ydoc: Y.Doc, pageId: string, svgContent: string): Promise<string> {
    const created = (await handlers['create_shape']!(ydoc, {
      pageId,
      type: 'svg',
      props: { width: 24, height: 24, svgContent },
    })) as { shapeId: string };
    return created.shapeId;
  }

  function expectNamespacedSource(ydoc: Y.Doc, pageId: string) {
    const sources = collectImageSources(getAllShapes({ ydoc, pageId })).map(decodeSvgUri);
    expect(sources).toHaveLength(1);
    expect(sources[0]).toStartWith(`<svg ${SVG_NAMESPACE} `);
    expect(sources[0]).toContain('fill="red"');
  }

  test('import_html', async () => {
    const { ydoc, pageId } = newDoc();
    await handlers['import_html']!(ydoc, { pageId, html: `<div class="p-4">${bareSvg}</div>` });
    expectNamespacedSource(ydoc, pageId);
  });

  test('create_shape', async () => {
    const { ydoc, pageId } = newDoc();
    await createSvg(ydoc, pageId, bareSvg);
    expectNamespacedSource(ydoc, pageId);
  });

  test('batch_create_shapes', async () => {
    const { ydoc, pageId } = newDoc();
    await handlers['batch_create_shapes']!(ydoc, {
      pageId,
      shapes: [{ type: 'svg', props: { width: 24, height: 24, svgContent: bareSvg } }],
    });
    expectNamespacedSource(ydoc, pageId);
  });

  test('update_shape', async () => {
    const { ydoc, pageId } = newDoc();
    const shapeId = await createSvg(ydoc, pageId, originalSvg);
    await handlers['update_shape']!(ydoc, { pageId, shapeId, props: { svgContent: bareSvg } });
    expectNamespacedSource(ydoc, pageId);
  });

  test('batch_update_shapes', async () => {
    const { ydoc, pageId } = newDoc();
    const shapeId = await createSvg(ydoc, pageId, originalSvg);
    await handlers['batch_update_shapes']!(ydoc, {
      pageId,
      updates: [{ shapeId, props: { svgContent: bareSvg } }],
    });
    expectNamespacedSource(ydoc, pageId);
  });
});
