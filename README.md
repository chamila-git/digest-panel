# Digest Panel

A local starter for agents to write visual explanations and for you to read them in one browser interface. Each report leads with the takeaway, then shows the evidence and links to sources.

## Product scope

Digest Panel is planned as a separate, hosted, phone-installable reading app for curated reports, diagrams, learning resources, UI options and morning digests. The target feed shows the latest updates first with author, update time, project and topic navigation, search and filters. Entries can reference a stable project ID, the source task or issue and durable notes. Agents publish, replace and retire feed entries while the notes repository keeps the history. The publishing interface and hosting are open design decisions. Build Hub can operate independently.

## Run locally

Requires Node.js 22 or later. From the repository root:

```sh
node server.mjs
```

Open `http://127.0.0.1:4173` on the machine running the server. The viewer listens on loopback and serves the bundled example alongside local reports.

## Add a report

1. Copy `examples/service-review.json` to `reports/<slug>.json`. Create `reports/` if needed.
2. Replace the example with your report. Use lowercase letters, numbers and hyphens for the filename.
3. Once the file is ready, refresh the viewer and select the report. To avoid readers seeing partial writes, agents can write a temporary file in `reports/` and rename it to the final filename.

Use unique slugs. `example-service-review` is reserved for the bundled example. The viewer skips invalid reports and shows the number skipped. Local report files are ignored by Git.

### Report format

| Field | Value |
| --- | --- |
| `title`, `summary` | Non-empty strings |
| `takeaways` | One or more non-empty strings |
| `sections` | One or more text or bar sections |
| `sources` | Array of objects with a `label` and an HTTP or HTTPS `url`. Use an empty array when there are no external sources. |

A text section has `type: "text"`, `title` and `body`. A bar section has `type: "bar"`, `title`, an optional `unit` and a non-empty `values` array of `{ "label": "...", "value": 12 }` entries. Values must be finite, non-negative numbers. Use a common unit per chart and explain any uncertainty in the text.

The example uses invented figures. The viewer renders report text as text, uses a fixed set of visual components and exposes a read-only API on loopback. Any local process with access to the server can read those reports. Authentication and remote agent submission are future integration decisions.

## Verify

```sh
node --test
```
