import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import { Copy, Check, Download, ChevronDown, ExternalLink } from 'lucide-react';
import type { Shape } from '@draftila/shared';
import {
  generateCss,
  generateCssAllLayers,
  generateTailwind,
  generateTailwindAllLayers,
  generateSwiftUI,
  generateCompose,
  generateHtmlCss,
  generateHtmlTailwind,
  generateHtmlCssParts,
  assembleHtmlWithCssLink,
  TAILWIND_CDN_URL,
} from '@draftila/engine/codegen';
import { buildEmbeddedFontCss, collectUsedCustomVariants } from '@draftila/engine/custom-fonts';
import { getPageBackgroundColor, getPageBackgroundColorVar } from '@draftila/engine/pages';
import { useVariables } from '../../hooks/use-variables';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useEditorStore } from '@/stores/editor-store';
import { CodeHighlight } from './code-highlight';
import { useExpandedShapes } from './use-expanded-shapes';

type CodeLanguage =
  | 'css'
  | 'css-all-layers'
  | 'tailwind'
  | 'tailwind-all-layers'
  | 'swiftui'
  | 'compose'
  | 'html-css'
  | 'html-tailwind';

const LANGUAGE_LABELS: Record<CodeLanguage, string> = {
  css: 'CSS',
  'css-all-layers': 'CSS (All)',
  tailwind: 'Tailwind',
  'tailwind-all-layers': 'Tailwind (All)',
  swiftui: 'SwiftUI',
  compose: 'Compose',
  'html-css': 'HTML + CSS',
  'html-tailwind': 'HTML + Tailwind',
};

const SHIKI_LANG_MAP: Record<CodeLanguage, 'css' | 'html' | 'swift' | 'kotlin'> = {
  css: 'css',
  'css-all-layers': 'css',
  tailwind: 'css',
  'tailwind-all-layers': 'css',
  swiftui: 'swift',
  compose: 'kotlin',
  'html-css': 'html',
  'html-tailwind': 'html',
};

let tailwindScriptCache: string | null = null;
let tailwindScriptPromise: Promise<string> | null = null;

function fetchTailwindScript(): Promise<string> {
  if (tailwindScriptCache) return Promise.resolve(tailwindScriptCache);
  if (!tailwindScriptPromise) {
    tailwindScriptPromise = fetch(TAILWIND_CDN_URL)
      .then((res) => res.text())
      .then((text) => {
        tailwindScriptCache = text;
        return text;
      })
      .catch((err) => {
        tailwindScriptPromise = null;
        throw err;
      });
  }
  return tailwindScriptPromise;
}

function useTailwindScript(): string | null {
  const [script, setScript] = useState(tailwindScriptCache);

  useEffect(() => {
    if (tailwindScriptCache) {
      setScript(tailwindScriptCache);
      return;
    }
    fetchTailwindScript()
      .then(setScript)
      .catch(() => {});
  }, []);

  return script;
}

function downloadFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function openPreviewInNewTab(html: string, tab: Window | null) {
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  if (tab) tab.location.href = url;
  else window.open(url, '_blank');
}

interface InspectCodeProps {
  ydoc: Y.Doc;
  shapes: Shape[];
}

export function InspectCode({ ydoc, shapes }: InspectCodeProps) {
  const [language, setLanguage] = useState<CodeLanguage>('css');
  const [copied, setCopied] = useState(false);
  const deferredShapes = useDeferredValue(shapes);
  const expandedShapes = useExpandedShapes(ydoc, deferredShapes);
  const tailwindScript = useTailwindScript();
  const activePageId = useEditorStore((state) => state.activePageId);
  const { table, resolve } = useVariables();
  const pageBackgroundColor = useMemo(() => {
    if (!activePageId) return null;
    void table;
    return (
      resolve(
        getPageBackgroundColor(ydoc, activePageId),
        getPageBackgroundColorVar(ydoc, activePageId),
      ) ?? null
    );
  }, [ydoc, activePageId, table, resolve]);

  const isHtmlMode = language === 'html-css' || language === 'html-tailwind';

  const customFontCount = useMemo(
    () => new Set(collectUsedCustomVariants(expandedShapes).map((u) => u.family)).size,
    [expandedShapes],
  );

  const code = useMemo(() => {
    if (expandedShapes.length === 0) return '';
    // The panel is rendered WITHOUT font CSS on purpose: shiki tokenizes this string on the main
    // thread, and base64 font payloads would stall it. The HTML targets get a note instead; the
    // other targets already carry the generators' `Custom fonts required:` header.
    const note =
      customFontCount > 0
        ? `\n<!-- ${customFontCount} custom font(s) will be embedded in downloads -->`
        : '';
    switch (language) {
      case 'css':
        return generateCss(expandedShapes);
      case 'css-all-layers':
        return generateCssAllLayers(expandedShapes);
      case 'tailwind':
        return generateTailwind(expandedShapes);
      case 'tailwind-all-layers':
        return generateTailwindAllLayers(expandedShapes);
      case 'swiftui':
        return generateSwiftUI(expandedShapes);
      case 'compose':
        return generateCompose(expandedShapes);
      case 'html-css':
        return generateHtmlCss(expandedShapes, pageBackgroundColor) + note;
      case 'html-tailwind':
        return (
          generateHtmlTailwind(expandedShapes, tailwindScript ?? undefined, pageBackgroundColor) +
          note
        );
    }
  }, [expandedShapes, language, tailwindScript, pageBackgroundColor, customFontCount]);

  const buildFontCss = useCallback(
    () => buildEmbeddedFontCss(expandedShapes, { assetBaseUrl: window.location.origin }),
    [expandedShapes],
  );

  /** The download/preview flavour of `code`: same generators, with the font CSS embedded. */
  const buildEmbeddedCode = useCallback(async () => {
    if (expandedShapes.length === 0) return '';
    const fontCss = await buildFontCss();
    if (language === 'html-tailwind') {
      return generateHtmlTailwind(
        expandedShapes,
        tailwindScript ?? undefined,
        pageBackgroundColor,
        fontCss,
      );
    }
    return generateHtmlCss(expandedShapes, pageBackgroundColor, fontCss);
  }, [expandedShapes, language, tailwindScript, pageBackgroundColor, buildFontCss]);

  // Deliberately SYNC and unembedded: a clipboard write cannot await network fetches without
  // risking `NotAllowedError` from lost user activation. The note appended to `code` tells the
  // user what the copied snippet omits.
  const handleCopy = useCallback(async () => {
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [code]);

  const handleOpenPreview = useCallback(async () => {
    // The tab MUST be opened synchronously from the click: transient user activation expires while
    // a cold-cache family is fetched, and a later `window.open` is silently popup-blocked.
    const tab = window.open('about:blank', '_blank');
    const html = await buildEmbeddedCode();
    if (html) openPreviewInNewTab(html, tab);
    else tab?.close();
  }, [buildEmbeddedCode]);

  const handleDownloadCombined = useCallback(async () => {
    const html = await buildEmbeddedCode();
    if (html) downloadFile(html, 'preview.html', 'text/html');
  }, [buildEmbeddedCode]);

  // No font CSS here: only `parts.html` is used, and the rules live in `parts.css`.
  const handleDownloadHtmlOnly = useCallback(() => {
    if (expandedShapes.length === 0) return;
    const parts = generateHtmlCssParts(expandedShapes);
    downloadFile(assembleHtmlWithCssLink(parts.html, 'styles.css'), 'index.html', 'text/html');
  }, [expandedShapes]);

  const handleDownloadCssOnly = useCallback(async () => {
    if (expandedShapes.length === 0) return;
    const parts = generateHtmlCssParts(expandedShapes, await buildFontCss());
    downloadFile(parts.css, 'styles.css', 'text/css');
  }, [expandedShapes, buildFontCss]);

  if (shapes.length === 0) {
    return (
      <div className="px-3 py-3">
        <p className="text-muted-foreground text-[11px]">Select a layer to view code</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-3 py-1.5">
        <Select value={language} onValueChange={(v) => setLanguage(v as CodeLanguage)}>
          <SelectTrigger className="bg-muted h-7 w-auto gap-1 rounded-none border-none px-2 text-[11px] shadow-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(LANGUAGE_LABELS).map(([key, label]) => (
              <SelectItem key={key} value={key} className="text-[11px]">
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <TooltipProvider>
          <div className="flex items-center gap-0.5">
            {isHtmlMode && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={handleOpenPreview}
                    className="text-muted-foreground hover:text-foreground flex h-7 items-center px-1.5 transition-colors"
                  >
                    <ExternalLink size={12} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Preview</TooltipContent>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleCopy}
                  className="text-muted-foreground hover:text-foreground flex h-7 items-center px-1.5 transition-colors"
                >
                  {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{copied ? 'Copied' : 'Copy'}</TooltipContent>
            </Tooltip>
            {isHtmlMode && (
              <HtmlDownloadMenu
                language={language}
                onDownloadCombined={handleDownloadCombined}
                onDownloadHtml={handleDownloadHtmlOnly}
                onDownloadCss={handleDownloadCssOnly}
              />
            )}
          </div>
        </TooltipProvider>
      </div>
      <div className="min-h-0 flex-1">
        <CodeHighlight code={code} language={SHIKI_LANG_MAP[language]} className="h-full" />
      </div>
    </div>
  );
}

function HtmlDownloadMenu({
  language,
  onDownloadCombined,
  onDownloadHtml,
  onDownloadCss,
}: {
  language: CodeLanguage;
  onDownloadCombined: () => void;
  onDownloadHtml: () => void;
  onDownloadCss: () => void;
}) {
  if (language === 'html-tailwind') {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onDownloadCombined}
            className="text-muted-foreground hover:text-foreground flex h-7 items-center px-1.5 transition-colors"
          >
            <Download size={12} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Download</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button className="text-muted-foreground hover:text-foreground flex h-7 items-center gap-0.5 px-1.5 transition-colors">
              <Download size={12} />
              <ChevronDown size={10} />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Download</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="text-[11px]">
        <DropdownMenuItem onClick={onDownloadCombined}>Combined (.html)</DropdownMenuItem>
        <DropdownMenuItem onClick={onDownloadHtml}>HTML only (.html)</DropdownMenuItem>
        <DropdownMenuItem onClick={onDownloadCss}>CSS only (.css)</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
