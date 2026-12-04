# Design Studio image workflow: tools

All tools are local. Nothing here uploads to Cloudinary, touches MongoDB/the live API, commits, pushes or deploys.
Assets live outside the repos in `../design-studio-assets/` (override with `DS_ASSETS_ROOT`).

| Tool | What it does | Writes |
|---|---|---|
| `manifest.mjs`, `prompts.mjs` | live structure -> 149 slots -> prompt batches (Handwork excluded) | `manifest.json`, `prompts/` |
| `import.mjs` | **ZIP / folder / URL / rclone / ChatGPT export -> inbox -> intake -> contact sheet + report** | `inbox/`, `preview/`, `retry/`, `import-reports/` |
| `intake.mjs` | validate, crop 4:5, 1200x1500 WebP <= 400 KB, duplicate check, contact sheet | `final/` (only on accept) |
| `generate.mjs` | OPTIONAL paid image API (off by default, spend-capped) | `inbox/`, `_state/spend-ledger.json` |
| `status.mjs` | progress board | nothing |
| `apply.mjs`, `trending.mjs` | assign accepted images in dev / curate Trending; dry-run unless `CONFIRM_*` env is set | dev only |

## Everyday flow

```bash
# 1. get the images in (any ONE of these)
node scripts/design-studio-images/import.mjs ~/Downloads/03-neck-designs-2-images.zip
node scripts/design-studio-images/import.mjs ~/Downloads/some-folder
node scripts/design-studio-images/import.mjs --drop                      # reads design-studio-assets/drop/ (or DS_DROP_DIR)
node scripts/design-studio-images/import.mjs --drop --watch              # keeps watching; stages every new ZIP/image (never accepts)
node scripts/design-studio-images/import.mjs https://host/batch.zip      # DS_IMPORT_TOKEN=... for an authenticated link
node scripts/design-studio-images/import.mjs rclone:mydrive:designs/03   # Drive/Dropbox/OneDrive/S3 you logged in to with `rclone config`
node scripts/design-studio-images/import.mjs chatgpt-export:~/export.zip # official ChatGPT "Export data" ZIP, matched by prompt

# 2. look at preview/batch-<id>.jpg (and retry/<id>.md for anything that failed)

# 3. approve (writes final/ for passing images only; --hold keeps failed ones out)
node scripts/design-studio-images/import.mjs --batch 03-neck-designs-2 --accept [--hold neck-designs/cape-neck]
```

What `import.mjs` does for you: safe extraction (no path escapes, size/count limits, non-images ignored), finds the batch (from `--batch`,
the ZIP/folder name such as `02-neck-designs-1-images.zip`, or the file names themselves), matches names tolerantly
(`name (1).png`, `name_2.png`, wrong case, `category/style`, a unique bare style slug), copies into `inbox/<batch>/`, runs `intake.mjs`
(staged = `--dry`, so **no final image is written until `--accept`**), writes the contact sheet, the report, and a ready-to-paste
`retry/<batch>.md` containing the prompt plus a fix hint for each failed image (green background, duplicate of another style, ...).

Safety rules (all covered by `tests/design-studio-import.unit.test.mjs`):
- A file already accepted in `final/` is skipped; it changes only if you pass `--replace <slot>`. After every run the tool re-checks that all
  previously accepted images are byte-identical and restores any that are not (exit code 2).
- Replaced inbox files are moved to `inbox/<batch>/_replaced/`, never deleted. The source ZIP/folder is never modified.
- Handwork (`handwork-designs__*`, Zardosi, Handwork Sleeves) is rejected with a reason.
- Ambiguous names (`heavy-dupatta` exists in Bridal and Dupatta) and conflicting duplicates are reported, never guessed (`--prefer newest|largest`).
- `--by-order` (for untouched `ChatGPT Image ...` names; needs a batch) maps files to the still-missing slots in creation order. It is labelled
  on the report and `--accept` is refused until you check the sheet and add `--confirm-order`.
- URL tokens are only sent to the first host, never printed or stored; query strings are stripped from output.

## Optional image-generation API (future, disabled by default)

`generate.mjs` needs everything stated explicitly; nothing has a spending default:

```
DS_IMAGE_PROVIDER=openai  DS_IMAGE_MODEL=<model id>  DS_IMAGE_COST_PER_IMAGE_USD=<price from the provider's pricing page>
DS_IMAGE_MAX_SPEND_USD=<lifetime cap>  DS_IMAGE_API_KEY=<key>   [DS_IMAGE_MAX_PER_RUN=10  DS_IMAGE_SIZE=1024x1536  DS_IMAGE_QUALITY=...]
node scripts/design-studio-images/generate.mjs --batch 03-neck-designs-2            # plan + cost estimate only
DS_IMAGE_CONFIRM_SPEND=YES node scripts/design-studio-images/generate.mjs --batch 03-neck-designs-2 --execute
```

The cost is reserved in `_state/spend-ledger.json` before each request and never refunded, so the cap is a ceiling. It stops at the first
failure, does not retry, skips accepted images and existing inbox files, and validates what it generated through the normal staged import.
Only the OpenAI-compatible Images endpoint is implemented (`providers/openai.mjs`; add `providers/<name>.mjs` exporting `generate()` for others).
It has been tested against a local mock server only, never against the live API.

## Why there is no "fetch from ChatGPT" step

A ChatGPT conversation's images are not public links: they are served to the logged-in browser session. Scraping them with a session token
would be fragile and against the terms of use, so it is deliberately not built. The legitimate routes are: download (single images or the
ZIP ChatGPT can pack for you), the official data export, a synced/shared folder, or a paid API.
