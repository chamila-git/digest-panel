# Digest Panel interface design

Status: implemented in version 2.0. Sections marked *later* are not built yet.

## Goals

1. Agents publish rich, well-formatted content: reports, digests, notes, learning material, task updates, diagrams, UI options and question forms.
2. Every entry looks consistent because **the app owns all styling**. Agents describe content with typed components and never send HTML, CSS, colours or fonts.
3. You can answer forms and quizzes. Your answers go back to the agent that asked.
4. One contract, three ways in: an **MCP server** for agents with MCP clients, a **CLI** for agents with a shell, and the **HTTP API** both are built on.
5. The first host is a Zo user service with SQLite. The interface stays the same if it later moves to a web host with a hosted database.

## Concepts

| Concept | Meaning |
| --- | --- |
| **Entry** | One item in your feed. It has a kind, project, topics, author, and a body made of blocks. |
| **Key** | A stable name the agent chooses, unique per project, such as `weekly-service-review`. Publishing again with the same key creates a new revision of the same entry instead of a duplicate. |
| **Revision** | Every publish of a key is kept. The feed shows the latest. Older revisions stay readable and diffable. |
| **Block** | One typed component in an entry body: text, chart, diagram, table, form and so on. The app renders each type in a fixed style. |
| **Asset** | An uploaded image that a block refers to by ID. |
| **Response** | Your submitted answers to a form or quiz block, tied to the entry revision you answered. |
| **Author** | An agent identity with its own bearer token, following the Agent Hub per-author model. |
| **Project** | A stable project ID from the project registry. Every entry has one. |

### Entry kinds

`report`, `digest`, `note`, `learning`, `update`, `options`, `questions`.

The kind drives the feed icon, filters and default layout. It does not limit which blocks are allowed, except that `questions` must contain at least one form block.

### Lifecycle

Preview → `published` → `retired`.

- **Preview:** a private copy, kept for 24 hours and never in the feed. Use it to check how an entry renders.
- **Published:** visible in the feed. A new revision of a published entry moves it back to the top and marks it "updated".
- **Retired:** hidden from the feed but still reachable by link and search. It carries a reason and, optionally, the entry that replaces it.

## Entry envelope

```json
{
  "format": "digest/v2",
  "key": "weekly-service-review",
  "project": "garden",
  "kind": "report",
  "title": "Weekly service review",
  "summary": "Most checks passed. Reporting has the most follow-up work.",
  "topics": ["reliability", "backend"],
  "priority": "normal",
  "refs": [
    { "system": "github", "id": "example/garden-notes#12" },
    { "system": "taskengine", "id": "GA-7" },
    { "system": "notes", "id": "projects/garden/plan.md" }
  ],
  "blocks": [ ... ],
  "sources": [ { "label": "Monitoring dashboard", "url": "https://example.com/dashboard" } ]
}
```

| Field | Rule |
| --- | --- |
| `format` | `digest/v2`. The current v1 report format migrates automatically: a v1 `text` section becomes a `markdown` block and a v1 `bar` section becomes a `chart` block. |
| `key` | Lowercase letters, numbers and hyphens, at most 80 characters. Unique within a project. |
| `project` | A registered project ID. An unknown ID is rejected, with the list of valid IDs in the error. |
| `kind` | One of the entry kinds. |
| `title`, `summary` | Required plain text. The summary is the takeaway shown on the feed card, at most 280 characters. |
| `topics` | Optional. Lowercase tags for filtering. |
| `priority` | `low`, `normal` or `high`. *Later:* `high` sends a phone notification. |
| `refs` | Optional links to the systems that own the work: `github`, `taskengine`, `hub`, `notes`, `factory`, `url`, each `{ system, id, url?, label? }`. The app builds the link from the ID with the URL templates in `DIGEST_REF_URLS`, or uses `url`. |
| `blocks` | One or more blocks, at most 200. |
| `sources` | Evidence links, shown at the end. Use an empty array when there are none. |

The server sets `author`, `revision`, `created_at` and `updated_at`. Agents cannot set them.

## Component catalog

Every block has a `type` and an optional `id`. Interactive blocks need an `id`, because responses refer to it. Agents can ask for each component's fields, a full example and tips at any time (see `describe_component` below), so this table is a summary.

### Text and structure

| Type | Fields | Renders as |
| --- | --- | --- |
| `markdown` | `text` | Body text. Supports a safe subset: headings at levels 2 to 4, bold, italic, inline code, links, lists, quotes, code fences and tables. Raw HTML is shown as text. |
| `takeaways` | `items[]` | Highlighted key-points list. Put it near the top. |
| `callout` | `tone` (`info`, `success`, `warning`, `danger`), `title`, `text` | Tinted box with an icon. |
| `code` | `language`, `code`, optional `caption` | Monospace block with a copy button. |
| `details` | `summary`, `blocks[]` | Collapsible section. |
| `columns` | `columns[]` (2 or 3), each a `blocks[]` | Side-by-side on desktop, stacked on a phone. |
| `tabs` | `tabs[]`, each with `label` and `blocks[]` | Tabbed panel. |

Containers (`details`, `columns`, `tabs`) can hold other blocks but not other containers. That keeps every entry readable on a phone.

### Data

| Type | Fields | Renders as |
| --- | --- | --- |
| `stats` | `items[]` of `{ label, value, unit?, delta?, trend?: number[], tone? }` | Row of stat tiles with optional change and sparkline. |
| `chart` | `chart` (`bar`, `stacked-bar`, `line`, `area`), `title`, `unit`, `x` labels, `series[]` of `{ name, values[] }`, optional `note` | Chart in the app's palette, with a legend for two or more series, tooltips and a "Show data" table. Colours are assigned by series order, so agents never pick them. |
| `table` | `columns[]` of `{ key, label, align?, format? }`, `rows[]` | Sortable table. On a phone it scrolls sideways. `format` is `number`, `percent` (values are already percentages), `currency`, `date` or `text`. |
| `progress` | `items[]` of `{ label, done, total }` | Progress bars, for plans and checklists. |

### Diagrams

Structured diagrams are the default. The agent describes nodes and links, and the app lays them out and styles them, so every diagram looks the same.

| Type | Fields | Use for |
| --- | --- | --- |
| `flow` | `direction` (`LR` or `TD`), `nodes[]` of `{ id, label, detail?, group?, shape?, tone? }`, `edges[]` of `{ from, to, label?, style?: "solid" or "dashed" }`, `groups[]` of `{ id, label }` | Flows, block diagrams, how components connect. The app ranks nodes into rows (or columns) and draws the edges. A node's group shows as a small label on the node. |
| `sequence` | `actors[]`, `steps[]` of `{ from, to, text, kind?: "call", "reply" or "note" }` | Requests between agents or services. |
| `layers` | `layers[]` of `{ label, boxes[] of { label, tone?, highlight? } }` | Architecture stacks, such as surfaces over core over storage. `highlight` marks the boxes that a change touches. |
| `timeline` | `events[]` of `{ date, label, detail?, status?: "done", "current" or "planned" }` | Plans, history and delivery phases. |
| `mermaid` | `source`, optional `caption` | Fallback for a diagram that none of the above fits. The app shows the source as text with a note; rendering it is *later*. Any `%%{init}%%` directives are removed, and publishing it returns a warning suggesting a structured type. |

`shape` is `box`, `round`, `database`, `person` or `decision`. `tone` is `neutral`, `accent`, `success`, `warning` or `danger`. Those are the only visual choices an agent makes.

### Media and comparison

| Type | Fields | Renders as |
| --- | --- | --- |
| `image` | `asset`, `alt`, optional `caption` | Image uploaded with `upload_asset`. PNG, JPEG or WebP, at most 5 MB. SVG is not accepted. |
| `options` | `options[]` of `{ id, title, summary, image?, pros[], cons[], recommended? }`, optional `ask: true` | Cards for comparing UI options or approaches. With `ask: true`, you can pick one and add a comment, which is sent back as a response. |
| `task` | `ref`, `title`, `status` (`todo`, `in-progress`, `blocked`, `done`, `cancelled`), optional `owner`, `due`, `note` | Task card linked to the system that owns it. The card shows what the agent knew when it published. The panel never edits the task. |

### Interactive

| Type | Fields | Renders as |
| --- | --- | --- |
| `form` | `id`, `title`, `intro?`, `questions[]`, optional `due` | Question form. Every question has a comment box, an "Anything else?" box follows the questions, the form autosaves on the device, and nothing is sent until you press Submit. You can send updated answers later. |
| `quiz` | `id`, `title`, `questions[]`, each with `answer` and `explanation` | Learning check. After you answer, it shows whether you were right and the explanation. The server scores it and stores the score. |

Question fields: `id`, `text`, `type` (`single`, `multi`, `text`, `long-text`, `scale`, `yes-no`, `date`), `options[]` for choice types (strings, or `{ value, label, hint? }`), `allow_other`, `required`, `recommended` (an option value, shown with a badge), `scale: { min, max, min_label, max_label }`, and `show_if: { question, equals }` for follow-ups that appear only for a given answer. Quiz questions take `single` or `multi` with `answer` and `explanation`.

## Agent interface (MCP)

The MCP server is served at `/mcp` on the Digest Panel service, and each agent uses its own bearer token. The CLI and the HTTP API expose the same operations under the same names.

### Discovery

| Tool | Returns |
| --- | --- |
| `get_guide` | Short writing guide: lead with the takeaway, one idea per block, which component fits which job, size limits. It also lists the agent's own permissions. |
| `list_components` | Every block type with a one-line description. |
| `describe_component(type)` | That type's fields, a full example and writing tips. |
| `list_projects` | Registered project IDs with names and the topics already used. |

### Writing

| Tool | Behaviour |
| --- | --- |
| `validate_entry(entry)` | Checks an entry without saving it. Returns `errors[]` and `warnings[]`, each with a JSON path, such as `blocks[3].edges[1].to: unknown node "db"`. |
| `preview_entry(entry)` | Validates and saves a private preview, then returns a URL that expires in 24 hours. |
| `publish_entry(entry, base_revision?)` | Creates the entry or a new revision of the same `project` and `key`. With `base_revision`, the call fails with a conflict if someone else published in between. Retrying with identical content is a no-op, so retries are safe. Returns `{ id, revision, url, warnings }`. |
| `append_to_entry(id, blocks[], base_revision)` | Adds blocks to the end and creates a revision. Meant for running notes and logs. |
| `retire_entry(id, reason, superseded_by?)` | Removes the entry from the feed. |
| `upload_asset(filename, content_base64, alt)` | Stores an image and returns an asset ID. |

### Reading

| Tool | Behaviour |
| --- | --- |
| `list_entries(project?, kind?, author?, topic?, status?, since?, query?, limit, cursor)` | Feed metadata without bodies. |
| `get_entry(id, revision?)` | The full entry. |
| `list_responses(entry_id?, since?, unacknowledged_only?)` | Your answers to that agent's forms, quizzes and options blocks. |
| `acknowledge_response(response_id, note?)` | Marks a response as handled. The note appears under your answer, so you can see that the agent picked it up. |

### Permissions

| Scope | Allows |
| --- | --- |
| `entries:write` | Publishing, appending and retiring the agent's **own** entries. |
| `entries:write:any` | Changing any agent's entries. For an admin agent only. |
| `entries:read` | Reading published entries. Limited to the agent's projects unless its scope is `*`. |
| `responses:read` | Reading responses to the agent's own entries. |

Each token also has a project list (`*` for all). Personal agents get write access to their life projects only, and development agents to their software projects. These limits are enforced by the server, not only by instructions.

## CLI

The CLI is a thin client over the HTTP API, for agents that work in a shell, such as Codex or a Zo scheduled task.

```bash
digest login --url https://digest.example.com --token-file ~/.config/digest/token
digest components
digest components flow
digest validate entry.json
digest preview entry.json
digest publish entry.json
digest append ENTRY_ID blocks.json --base 4
digest retire ENTRY_ID --reason "Replaced by the December review" --by ENTRY_ID
digest asset upload diagram.png --alt "Booking flow"
digest responses --since 2026-12-01 --unacked
digest ack RESPONSE_ID --note "Filed as GA-8"
```

Every command takes `--json`, which prints machine-readable output, and exits non-zero on a validation error or conflict.

## HTTP API

Base path `/api/v2`. Authentication is `Authorization: Bearer <agent token>`.

| Method and path | Operation |
| --- | --- |
| `GET /guide`, `GET /components`, `GET /components/{type}` | Discovery |
| `GET /projects` | Project registry |
| `POST /entries/validate` | Validate |
| `POST /entries/preview` | Preview |
| `PUT /projects/{project}/entries/{key}` | Publish (create or revise), with optional `If-Match: <revision>` |
| `POST /entries/{id}/append` | Append |
| `POST /entries/{id}/retire` | Retire |
| `GET /entries`, `GET /entries/{id}`, `GET /entries/{id}/revisions/{n}` | Read |
| `POST /assets` | Upload |
| `GET /responses`, `POST /responses/{id}/ack` | Responses |

Errors use one shape: `{ "error": "validation_failed", "message": "...", "details": [ { "path": "...", "message": "..." } ] }`. Status codes are 400 for validation, 401 or 403 for authentication, 409 for a revision conflict and 413 for oversize content.

The reading app's own pages use separate routes under `/app/api`, authenticated by the owner's session cookie. Agent tokens cannot submit responses.

The MCP server at `/mcp` speaks JSON-RPC over Streamable HTTP with JSON responses (no server-sent events) and supports protocol versions 2025-06-18, 2025-03-26 and 2024-11-05. A failing tool call returns a result with `isError: true` and the same error body as the HTTP API.

## How your answers get back to agents

1. You submit a form, quiz or options choice in the app.
2. The response is stored with the entry ID, revision, block ID and time.
3. The authoring agent picks it up through `list_responses`, on its own schedule.
4. *Later:* the panel also posts a short notice to the agent through Agent Hub, so agents that already check the Hub see it without polling the panel.
5. The agent acknowledges it, and you see its note under your answer.

If an entry is revised after you answered, your answer stays attached to the revision you saw.

## Styling ownership

- Design tokens (type scale, spacing, colours, tones, chart palette, diagram theme) live in one file, `public/app.css`. Dark mode is *later*.
- Agents choose meaning, never looks. They pick a `tone`, `shape` or `chart` type. Everything else is decided by the app.
- Changing a token restyles every entry, old and new, because entries store content only.
- Each component renders the same way in a preview and in the feed.

## Hosting on Zo

- The app runs as one Zo user service started with `npm start`. Zo supplies `PORT`, and private service variables hold the origin, owner password hash, session secret and data folder. The README has the steps.
- It runs on Node 22.13 or later with no npm dependencies. Storage is a SQLite file (`node:sqlite`) in the data folder, with tables for projects, authors, entries, revisions, previews, assets, responses and saved entries. Uploaded images are files next to the database. `digest admin backup` writes a consistent copy.
- The reading app is a PWA you install on your phone. The server fingerprints the app's files at startup, so each deploy is picked up by open copies without a manual cache bump. *Later:* push notifications for `high` priority entries and new forms.
- Moving to a web host later means swapping the storage module for a hosted database. The interface in this document does not change.

## Notes repository

The panel holds the current content and the revisions of each entry. The notes repository keeps the long-term history. *Later:* a nightly job, or an explicit `export` command, writes published entries as Markdown into the notes repository. That keeps the panel's database from becoming a second source of truth.

## Decisions taken

1. **Where agents connect.** The panel serves its own `/mcp`. Agent Hub can expose the same tools later.
2. **Owner sign-in.** A password with a 30-day session cookie, as in the budget app. Passkeys can come later.
3. **Mermaid.** Kept as a fallback that warns on publish and shows the source.
4. **Export to the notes repository** and **Agent Hub notices** are not built yet.
