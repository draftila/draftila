# MCP Architecture: Server-Side Canvas Operations

## Overview

All canvas operations (shape creation, updates, layout, rendering) run on the API server against the draft's live Yjs document. The server authenticates the request, validates draft access, runs the shared engine handler for the tool, and the collaboration service broadcasts the resulting document changes to every connected editor.

This ensures:

- No editor tab has to be open for a tool to run
- Users with the draft open see changes in real time as the AI agent works
- Text measurement, auto-layout, and PNG export use the same engine code as the editor

## Flow

```
AI Agent (Claude Code)
    |
    | MCP protocol (HTTP)
    v
API Server (Hono + Bun)
    |
    | 1. Authenticate via API key
    | 2. Validate tool arguments and draft access
    | 3. Download and store referenced images
    v
serverRpcHandler (server-rpc.ts)
    |
    | 4. Get the draft's collaboration room, loading it if needed
    | 5. Ensure the draft has at least one page
    | 6. Register the fonts needed for text measurement
    | 7. Run the engine handler on the room's Yjs document
    v
Collaboration Service
    |
    | Broadcasts Yjs updates to connected editors and persists them
    v
AI Agent receives the handler's result
```

Each HTTP request gets its own MCP server and transport. There is no session, and nothing is remembered between calls.

## Tools

### Page-scoped: `draftId` and `pageId` required

| Group           | Tools                                                                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shapes          | `create_shape`, `get_shape`, `update_shape`, `delete_shapes`, `list_shapes`, `duplicate_shapes`, `find_shapes`                                                        |
| Batch           | `batch_create_shapes`, `batch_update_shapes`                                                                                                                          |
| Layout          | `group_shapes`, `ungroup_shapes`, `frame_selection`, `align_shapes`, `distribute_shapes`, `apply_auto_layout`                                                         |
| Transform       | `nudge_shapes`, `flip_shapes`, `move_in_stack`, `move_by_drop`, `boolean_operation`                                                                                   |
| Components      | `create_component`, `create_instance`                                                                                                                                 |
| Variables       | `bind_variable`, `unbind_variable`                                                                                                                                    |
| Icons           | `insert_icon`                                                                                                                                                         |
| Export          | `export_svg`, `export_png`, `export_html`, `export_css`, `export_css_all_layers`, `export_tailwind`, `export_tailwind_all_layers`, `export_swiftui`, `export_compose` |
| Import          | `import_svg`, `import_html`                                                                                                                                           |
| Guides          | `list_guides`, `add_guide`, `remove_guide`                                                                                                                            |
| Page management | `remove_page`, `rename_page`, `set_page_background`                                                                                                                   |

### Draft-level: `draftId` only

| Group      | Tools                                               |
| ---------- | --------------------------------------------------- |
| Pages      | `list_pages`, `add_page`                            |
| Components | `list_components`, `remove_component`               |
| Variables  | `list_variables`, `set_variable`, `delete_variable` |
| Icons      | `list_icons`                                        |

### Neither ID

`list_drafts` and `list_fonts`. They query the database and do not touch a document.

## Page Addressing

- `onPage` wraps every page-scoped handler. It resolves `args.pageId` to a `PageScope` (`{ ydoc, pageId }`) immediately before the handler runs, and the handler passes that scope to the engine.
- Engine functions that take a `SceneTarget` accept either a `PageScope` or a plain `Y.Doc`. The editor passes a `Y.Doc`, which resolves to its own active page. MCP calls never read or write the active page.
- `requireShapes` checks every argument that names a shape before anything is written, so a rejected call changes nothing.
- Components and variables belong to the document. A component created from one page can be placed on another.
- Handlers apply their document changes synchronously, so calls on the same draft run one after another. Exports take their copy of the shapes before waiting for fonts or images.
- Two agents editing the same property of the same shape follow Yjs semantics: the last write wins. Use one page per agent for parallel work.

## MCP Tool Architecture (API side)

Each MCP tool follows this pattern. `sendToolRpc` checks draft access, stores referenced images, and dispatches to `serverRpcHandler`:

```typescript
defineTool(
  server,
  'get_shape',
  'description',
  draftAndShape,
  async ({ draftId, pageId, shapeId }) => {
    const result = await sendToolRpc(draftId as string, getUserId(), 'get_shape', {
      pageId,
      shapeId,
    });
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
  },
);
```

For `export_png`, the response uses MCP's image content type:

```typescript
return { content: [{ type: 'image', data: result.base64, mimeType: 'image/png' }] };
```

## Error Handling

- **Missing `pageId`**: rejected by the tool's input schema
- **Unknown `pageId`**: `Page "<id>" not found in this draft. Call list_pages for valid page IDs.`
- **Shape not on the page**: `Shape "<id>" not found on page "<pageId>"`. `batch_update_shapes` reports this per item and still applies the valid updates
- **Guide not on the page**: `Guide "<id>" not found on page "<pageId>"`
- **Handler throws**: the message is returned to the AI agent with `isError: true`
