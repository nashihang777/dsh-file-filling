# File filling workbench (DSH plugin)

[中文](README.md) · [GitHub](https://github.com/nashihang777/dsh-file-filling) · [Gitee](https://gitee.com/shijiehanghai/dsh-file-filling)

A local-first filing workflow plugin for DeepSeek Harness: one icon in the left sidebar opens a dedicated main-column page that manages fill-in profiles, per-category skills, template recognition and filling tasks. A **render column** on the right always shows the file the agent is editing; versions live on a **single timeline** that can fork from any past version.

**Templates are never imported as a library or modified**: a task remembers the absolute path you picked, copies it once into a task working file, and the agent always rewrites that working file in place instead of producing a new document. Your original template stays at the start of the timeline and the file you pointed at is never touched.

## What it does

- **Filling tasks**: one task per deliverable. Inside a task: choose a profile → templates and requirements → references and intent → generate. A two-entry switcher (Materials / Versions & review) jumps straight to either area.
- **Task management** (its own tab): a table lists every task (category, profile, versions, open marks, status, last update) with search, category filter and sorting by time, version count or open marks; click any row to open that task and keep working.
- **Batch archive / batch delete**: tick rows (the header ticks the whole filtered result) to act on several tasks. Archiving only hides a task from the table and the sidebar — data, versions and files stay untouched, and restoring brings it back; "Show archived" reveals them. Batch delete runs per task and reports the ones it refused (a task still generating is skipped); deleting removes the task and its history while generated files stay on disk.
- **Profiles**: background, role, organization, responsibilities, writing style and constraints. Keep several; they live only in the local database. Fill them in field by field, **import from a standard JSON file** (so they move cleanly between machines and plugin versions), or **duplicate** one and tweak the copy; any profile can be exported as JSON.
- **Templates by path**: pick a `.docx` / `.xlsx` with the built-in file browser (or type a path); the plugin reads its structure and lists placeholders on the spot but copies nothing. Editing the template takes effect on the next generation; moving or deleting it marks the task and asks you to point at the file again.
- **Agent parsing**: requirement and reference files are parsed into a summary, explicit requirements, usable facts and figures, formatting conventions, constraints and open risks. The analysis is stored; your original files stay where they are.
- **Render column (always on)**: the right column renders the current file; click any version on the timeline to switch to it, and drag the splitter to resize. While the agent works, it shows the very file being edited.
- **One timeline, with forks**: every filling round rewrites the working file and snapshots the result as a new version (each version is written to disk and never deleted). The timeline always runs to the newest version of the current branch — clicking an older version only browses it, so newer ones stay visible; only the other side of a fork is hidden. Every version shows its date and time. Fork points are highlighted, and clicking one lists its branches so you can switch; one timeline may contain several fork points.
- **Branch comparison**: the fork chooser lists, per branch, the **requirement files, reference files and intent** that branch was filled with (each version records that snapshot), so you can see why the two branches differ rather than just their version numbers.
- **Template recognition**: separate from filling tasks. A photo, scan or badly laid out document is read by local OCR (Windows OCR, offline), then the agent rebuilds a usable `.docx` starting template. Edit it in another app or use it as-is; results render in the same right-hand column.
- **Generation**: the category skill drives the agent, and all three template kinds work:
  - **With placeholders** (`{{field}}`): replaced item by item, everything else preserved;
  - **With no placeholders at all** (how most real down-stream forms look): the agent receives the template's addressable structure — every paragraph and table cell id, with blanks flagged as likely fill targets — and fills strictly by position: appending after a "填报单位：" label, replacing an empty paragraph, writing blank cells, adding table rows and inserting paragraphs when the form has too few; headings, sections, table headers, notes and layout are never rewritten;
  - **Excel**: cells written in place, styles, merges and formulas preserved.
  DOCX, DOC and PDF are attached by default (XLSX and PDF for Excel).
- **Review**: select text in the preview, mark it as wrong fact, needs work, remove, formatting, table, image, missing or other, with a note. PDF can be opened for layout checking.
- **Skill memory**: a skill-maintenance agent generalizes the marks into transferable rules and writes a new version of that category's skill; older versions can be restored. Categories are editable; built-in ones are General, Daily statistics and Task book writing.
- **Iteration**: point at a different template, add requirements or references, or switch the profile, then generate again; the working file stays the same and history accumulates on the timeline.
- **Change history**: profile edits, skill versions, task actions, version generation, review marks and skill applications are all recorded in the local database.

## Install

**From npm (recommended)**:

```text
plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.3
```

The version is optional (defaults to `latest`); pin it with `@x.y.z` when you need to.

**From source** (when you want to change the code):

```bash
git clone https://github.com/nashihang777/dsh-file-filling.git
```

Then use **Plugins → add plugin** in DSH and point it at the directory holding `package.json`.

The workbench then appears in the left sidebar. On first use, open the Guide button at the
top right and follow the highlights, or create a profile under Profiles first.

Releasing (trusted publishing, tags, troubleshooting) is documented in [RELEASING.md](RELEASING.md).

## Data and privacy

Everything lives under `<DSH_PROFILE_DIR>/file-filling/` (see [docs/DETAIL.md](docs/DETAIL.md)). The database keeps profiles, skills and their versions, tasks, the **paths** of templates and material files, parsing results, version metadata, review marks and change history; generated files sit in `tasks/<id>/outputs/v<N>/`.

The plugin itself collects and uploads nothing, and never copies your templates or reference files — they stay where you pointed.

Be clear about one thing, though: **both filling and parsing run through the agent calling a model API**. Pressing Parse or Generate sends the relevant content to the model provider configured in DSH — for parsing, that file's text plus the task name and category; for generating, the profile fields, the template structure and text, parsed material, your intent, and the previous version text with its review marks. Whether that provider retains or trains on the content is governed by their terms and is outside the plugin's control.

**To keep everything on this machine, point DSH at a model served locally** (for example an OpenAI-compatible inference server on localhost configured as a DSH provider). Then the agent's model calls never leave the host. The status badge in the top-right corner opens this explanation.

The local HTTP API accepts loopback requests only, checks the origin for mutations, and returns no CORS headers.

## Model and converters

Generation and parsing use the current DSH default model, or a fixed provider/model set in Settings. PDF and DOC need Microsoft Word/Excel (Windows COM) or LibreOffice; without either, DOCX/XLSX are still produced with a clear note, and DOC falls back to Word-openable HTML `.doc`.

## Agent tool

The plugin registers `file_filling`: `overview`, `list_tasks`, `get_task`, `list_skills`, `create_task`, `start_generation`, `job_status`, `submit_version`. `get_task` returns the task brief (including the template path and its structure) plus an output directory; after writing files the main agent calls `submit_version` to register them as a new version. Category skills are registered as `file-filling-*`.

## Development checks

```powershell
node --check index.js
node --check client.js
node dev\docx-smoke.mjs
node dev\xlsx-smoke.mjs
node dev\pdf-smoke.mjs
node dev\service-smoke.mjs
node dev\timeline-smoke.mjs   # working copy, timeline, forking
node dev\migrate-smoke.mjs    # upgrading an older database
node dev\leftover-smoke.mjs   # cleaning leftover data
node dev\render-smoke.mjs     # renders every component for real
node dev\ocr-smoke.mjs        # local Windows OCR
node dev\scope-check.cjs      # unresolved identifiers
node dev\scan-unbound-t.cjs   # unbound t()
```

Manual-test templates, profiles and files are generated into `manual-test/` (ignored, never committed):

```powershell
node dev\make-manual-test.mjs        # templates, data, scans and the test guide
node dev\fixtures-smoke.mjs          # proves those files open
```

Then open the workbench and follow `manual-test/README-手动测试指南.md`.

## License

[MIT](LICENSE)
