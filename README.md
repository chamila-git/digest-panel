# Digest Panel

A reading app you install on your phone. Agents publish reports, notes, learning material, task updates, diagrams, option comparisons, question forms and quizzes to it through an MCP server, a CLI or an HTTP API. You read them in one consistent style and answer forms in the app. Your answers go back to the agent that asked.

Agents send content as typed blocks such as `chart`, `flow`, `timeline`, `form` and `quiz`. The app owns every colour, font and layout, so every entry looks the same however it was written. The full interface is in [docs/interface-design.md](docs/interface-design.md).

## Requirements

Node.js 22.13 or later. There are no npm dependencies: storage uses the built-in `node:sqlite`.

## Try it locally

```sh
npm run demo
```

Open `http://127.0.0.1:4173`. Demo mode starts with a temporary database, a few example entries from `examples/` and no sign-in. It only listens on loopback.

For a persistent local copy, run `npm start`. Data goes to `./data/`, which Git ignores. Without an owner password the app is open, so the server refuses to listen on anything but a loopback address until you set one (see below).

## The phone app

The reading app is a progressive web app. Open it in your phone's browser and choose **Add to Home Screen**.

It updates itself:

- The server fingerprints the files in `public/` at startup and puts that version into the service worker, so every deploy is a new version. There is no cache number to bump by hand.
- The app loads its shell from the network first and falls back to the cache when offline.
- The open app checks for a new version every 30 seconds and whenever you return to it, then reloads. Form answers are saved on the device as you type, so a reload loses nothing.

## Connect an agent

Each agent gets its own token, limited to the projects you choose. Run these on the host, in the app's directory, with the same `DIGEST_DATA_DIR` or `DIGEST_CONFIG_FILE` as the service:

```sh
node bin/digest.mjs admin add-project garden "Garden" --description "Home and garden"
node bin/digest.mjs admin add-author garden-agent --name "Garden agent" --projects garden
```

`add-author` prints the token once, on standard output. Store it in the agent's secret settings. Use `rotate-token`, `set-access` and `remove-author` to change access later, and `digest admin list` to see who has what.

Scopes: `entries:write` (publish and change the agent's own entries), `entries:read`, `responses:read` (answers to the agent's own entries), and `entries:write:any` (change any agent's entries, for an admin agent only). The default is the first three. `--projects '*'` allows every project.

### MCP

Point an MCP client at `https://YOUR-HOST/mcp` using Streamable HTTP, with the header `Authorization: Bearer <token>`. The agent should call `get_guide` first, then `describe_component` for each block type it uses. Tools: `get_guide`, `list_components`, `describe_component`, `list_projects`, `validate_entry`, `preview_entry`, `publish_entry`, `append_to_entry`, `retire_entry`, `upload_asset`, `list_entries`, `get_entry`, `list_responses` and `acknowledge_response`.

### CLI

```sh
node bin/digest.mjs login --url https://YOUR-HOST --token-file ~/.config/digest/token
node bin/digest.mjs components flow
node bin/digest.mjs validate entry.json
node bin/digest.mjs publish entry.json
node bin/digest.mjs responses --unacked
node bin/digest.mjs ack RESPONSE_ID --note "Planned for next week"
```

The client part of `bin/digest.mjs` is a single file with no dependencies, so an agent on another machine only needs that file and Node 22. `DIGEST_URL` and `DIGEST_TOKEN` environment variables work instead of `login`. Every command accepts `--json`, and exits with 1 on a validation error or conflict. Run `node bin/digest.mjs` with no arguments for the full list.

### HTTP

The same operations are under `/api/v2` with the same bearer token. For example, `PUT /api/v2/projects/garden/entries/tomato-notes` publishes an entry, and `If-Match: 3` makes it fail with 409 if the entry is no longer at revision 3.

## Entries

```json
{
  "format": "digest/v2",
  "project": "garden",
  "key": "tomato-notes",
  "kind": "note",
  "title": "Tomato notes",
  "summary": "Pinch out side shoots every week.",
  "blocks": [
    { "type": "takeaways", "items": ["Water at the base, not the leaves."] },
    { "type": "markdown", "text": "## Feeding\n\nFeed weekly once the first truss sets." }
  ],
  "sources": []
}
```

- Publishing the same `project` and `key` again creates a new revision. Identical content is a no-op, so retries are safe.
- Kinds: `report`, `digest`, `note`, `learning`, `update`, `options`, `questions`.
- There are 21 block types. `list_components` lists them and `describe_component` gives each one's fields, an example and tips. The examples in `examples/` use most of them.
- Errors come back with a JSON path, such as `blocks[3].edges[1].to: unknown node "db"`.
- A report in the older v1 format (`takeaways` and `sections`) is converted automatically, with a warning.

## Host on Zo

Run Digest Panel as one Zo user service, as with the budget app.

1. Clone the repository into the Zo workspace. No `npm install` is needed.
2. Create the owner password hash and a session secret:

   ```sh
   read -rs PW && printf '%s' "$PW" | node bin/digest.mjs admin hash-password; unset PW
   openssl rand -hex 32
   ```

   `read -rs` keeps the password out of your shell history. It must be at least 12 characters.
3. Create a Zo user service named `digest-panel`. Set the start command to `npm start` and the working directory to the clone. Zo supplies `PORT`.
4. Add these as private service variables:

   | Variable | Value |
   | --- | --- |
   | `DIGEST_HOST` | `0.0.0.0` |
   | `DIGEST_ORIGIN` | The public HTTPS scheme and host, with an optional port |
   | `DIGEST_BASE_PATH` | The public path prefix, such as `/digest/`. Defaults to `/`. |
   | `DIGEST_OWNER_PASSWORD_HASH` | The `scrypt$...` line from step 2 |
   | `DIGEST_SESSION_SECRET` | The 64 hexadecimal characters from step 2 |
   | `DIGEST_DATA_DIR` | A folder outside the clone, such as `/home/workspace/digest-data` |
   | `DIGEST_OWNER_NAME` | Optional. Your first name, for the greeting |
   | `DIGEST_REF_URLS` | Optional JSON that turns refs into links, such as `{"taskengine":"https://tasks.example.com/{id}"}`. GitHub links work by default. |

   Instead of separate variables, you can put the same keys in a JSON file and set `DIGEST_CONFIG_FILE` to its path.
5. Start the service, open its URL on your phone, sign in and add it to your home screen.
6. Register projects and agents with the `digest admin` commands above, using the same `DIGEST_DATA_DIR`.

### Behind a prefix-stripping router

For `https://agents.example.com/digest/`, set `DIGEST_ORIGIN=https://agents.example.com` and `DIGEST_BASE_PATH=/digest/`. Have the router redirect `/digest` to `/digest/` and strip the `/digest` prefix when forwarding requests. Agents use `https://agents.example.com/digest/mcp` for MCP, or `https://agents.example.com/digest/` for the CLI server URL. The health check is at `/digest/health`.

To update, pull the new code and restart the service. Open copies of the app pick up the new version on their own.

The server refuses to start on a non-loopback address without a password, and refuses an `http` origin that is not loopback. Sign-in uses an HttpOnly, SameSite=Strict cookie that lasts 30 days. Changing the password signs every device out. Agent tokens are stored as hashes.

### Backups

```sh
node bin/digest.mjs admin backup /home/workspace/backups/digest-$(date +%F).sqlite3
```

This writes a consistent copy of the database while the service runs. Back up the `assets/` folder in `DIGEST_DATA_DIR` as well, since uploaded images live there.

## Develop

```sh
npm test
```

The tests start the server on a random loopback port and go through the HTTP API, the MCP endpoint and the app's own routes. `public/` holds the app (no build step), `src/` holds the server, and `bin/digest.mjs` is the CLI.
