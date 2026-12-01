# File Filling Workbench · `@nashihang777/dsh-file-filling`

[![topic: dsh-plugin](https://img.shields.io/badge/topic-dsh--plugin-0b7285)](https://github.com/topics/dsh-plugin)
[![npm](https://img.shields.io/npm/v/@nashihang777/dsh-file-filling?label=npm)](https://www.npmjs.com/package/@nashihang777/dsh-file-filling)
[![license: MIT](https://img.shields.io/badge/license-MIT-green)](https://github.com/nashihang777/dsh-file-filling/blob/main/LICENSE)

[中文](README.md) · **English** · [GitHub](https://github.com/nashihang777/dsh-file-filling) · [npm](https://www.npmjs.com/package/@nashihang777/dsh-file-filling)

![File Filling Workbench for DeepSeek Harness](https://raw.githubusercontent.com/nashihang777/dsh-file-filling/main/assets/social-preview.png)

> **A DeepSeek Harness plugin**: turns “the form I have to fill in again every month” into a pipeline — the agent always **rewrites the very template you supplied, in place**, and every version lives on one forkable, fully browsable timeline.
> 本地优先的填写工作流插件：智能体原地改写你给的那份模板，版本排成一条可回溯、可分叉的时间轴。

A left-sidebar entry with its own main page, keeping your **fill-in profiles**, per-category **writing skills**, **template recognition** and **filling tasks** in one place. A **render column** on the right always shows the file the agent is editing; versions live on a **single timeline** you can fork from any past version.

**Templates are never imported, copied into the plugin, or stored**: a task only records the absolute path you picked. The plugin then makes the template the task's **working copy**, and the agent rewrites that copy in place (never a new file). Your original template stays at the start of the timeline, and the file you pointed at is never modified.

## Install

### Installing inside DeepSeek Harness (Windows desktop app)

1. Open **DeepSeek Harness**.
2. Open **Plugins** at the bottom of the left sidebar (or from **Settings**).
3. Click **Add plugin**.
4. Enter the package name:

   ```text
   @nashihang777/dsh-file-filling
   ```

5. Click **Install** and wait for it to finish.
6. A **File Filling Workbench** icon appears in the left sidebar — click it to open.

On first entry, click **Guide** at the top right and follow the highlights (about two minutes). It walks you through: create a profile → create a task → point at the template → add requirements and references → write the intent → generate → the render column and the timeline.

### Other ways to install

**Command line / agent tool**:

```text
plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.4
```

The version is optional (defaults to `latest`); pin it with `@x.y.z`.

**From source** (when you want to change the code):

```bash
git clone https://github.com/nashihang777/dsh-file-filling.git
# mirror: git clone https://gitee.com/shijiehanghai/dsh-file-filling.git
```

Then use **Plugins → Add plugin** and point it at the directory holding `package.json`.

### Requirements

- **Windows 10/11** (template recognition uses Windows OCR; PDF / DOC conversion uses local Microsoft Office or LibreOffice, and DOCX/XLSX are still produced without either).
- A model provider configured in DSH — filling and parsing both call a model.

Releases are handled by the maintainer locally (a tag triggers GitHub Actions → npm Trusted Publishing); installing and using the plugin does not involve it.

## What it does

- **Filling tasks**: one task is one deliverable. Four steps inside a task: choose a profile → template and requirements → references and intent → generate; the two-entry switcher (“Materials & generation / Versions & review”) jumps straight to either area.
- **Task management** (its own tab): every task with its category, profile, version count, open marks, status and last update; search, filter by category, sort by update time, version count or open marks. Click any row to open that task and continue.
- **Batch archive / batch delete**: tick rows on the left (the header ticks the current filtered result). Archiving only hides a task from the table and the sidebar — data, versions and files stay untouched, and restoring brings it back; “Show archived” reveals them. Batch delete runs per task and reports the ones it refused (a task still generating is skipped); deleting removes the task and its history while generated files stay on disk.
- **Profile**: background, role, organization, responsibilities, writing style and constraints. Keep several; they live only in the local database. Fill them in field by field, **import from a standard JSON file** (so they move cleanly between machines and plugin versions), or **duplicate** one and tweak the copy; any profile can be exported as JSON.
- **Templates are referenced by path**: clicking Browse opens the system file dialog and takes effect immediately (an absolute path works too). The plugin reads the structure and lists placeholders on the spot, but never copies the file. Template edits apply to the next generation; if the template is moved or deleted the task is flagged and asks you to point at it again.
- **Agent parsing**: requirement and reference files are parsed into a summary, explicit requirements, usable facts and figures, format conventions, constraints and risks. The parse result is stored; the original file stays where it is.
- **Render column (always present)**: the right-hand column renders the current file, and clicking any version on the timeline switches it; drag the splitter to resize. While the agent is working, that column shows exactly the working copy.
- **One timeline, with forks**: every round rewrites the working file in place and snapshots the result as a new version on the timeline (each version is written to disk and never deleted). The timeline always runs to the newest version of the current branch — clicking an older version only browses it, so newer ones stay visible; only the other side of a fork is hidden. Every version shows its date and time. Opening a fork point lists its branches so you can switch; one timeline may hold several fork points.
- **Branch comparison**: the fork chooser lists, per branch, the **requirement files, reference files and intent** that branch was filled with (each version records that snapshot), so you can see why two branches differ rather than just their version numbers.
- **Template recognition**: independent of filling tasks. Images, scans or documents with broken layout are read by **local OCR** (Windows OCR, offline), then the agent rebuilds a usable `.docx` starting template — keep editing it elsewhere, or use it directly as a template. The result is previewed in the same render column.
- **Generation**: the category skill drives it, and all three template kinds work —
  - **With placeholders** (`{{field}}`): replaced item by item, everything else preserved;
  - **With no placeholders at all** (how most real down-stream forms look): the agent receives the template's addressable structure (every paragraph and table cell id, blanks flagged as likely fill targets) and fills strictly by position — appending after a “填报单位：” label, replacing an empty paragraph, writing blank cells, adding table rows and inserting paragraphs when the form has too few; headings, sections, table headers, notes and layout are never rewritten;
  - **Excel**: cells written in place, styles, merges and formulas preserved.

  Outputs are DOCX, DOC and PDF by default (XLSX and PDF for Excel).
- **Review**: select text in the in-page preview and mark it as information error, needs work, delete, formatting, table, image, missing or other, with a note; open the PDF to check layout.
- **Skill distillation**: marks are distilled by a skill-maintenance agent into reusable rules, written as a new version of that category's skill; older versions stay browsable. Categories can be created; “General filling”, “Daily statistics” and “Task book writing” ship built in.
- **Iteration**: change the template location, add requirements or references, swap the profile and generate again; the working file is always the same one, and history accumulates on the timeline.
- **Change history**: profile edits, skill versions, task operations, generations, reviews and skill applications are all recorded in the local database.

## Data and privacy

Default location `<DSH_PROFILE_DIR>/file-filling/`; the layout is in [docs/DETAIL.md](docs/DETAIL.md). The database stores only: profiles, skills and their versions, tasks, the **paths** of templates and materials, parse results, version metadata, review marks and change history. Generated files live in `tasks/<id>/outputs/v<N>/`.

The plugin collects nothing and uploads nothing, and never copies your templates or reference files — they stay where you put them.

One thing to be clear about: **filling and parsing are done by the agent calling a model API**. When you click Parse or Generate, the relevant content is sent to the model provider configured in DSH — for parsing, the text of that file plus the task name and category; for generation, the profile fields, the template structure and text, the parsed materials, your intent, and the previous version's text and review marks. Whether the provider retains it or trains on it is governed by their terms, which the plugin cannot control.

**If you need data to stay on this machine, point DSH at a locally served model** (for example an OpenAI-compatible inference server on localhost, configured as that provider). Then even model calls never leave the machine. The status badge at the top right of the page opens this same explanation.

The local HTTP route only accepts loopback requests, mutations are same-origin checked, and no CORS headers are sent.

## Model and converters

Generation and parsing use DSH's current default model; a provider/model can be pinned in Settings. PDF and DOC need local Microsoft Word/Excel (Windows COM) or LibreOffice; without a converter the plugin still produces DOCX/XLSX and says so, and DOC degrades to an HTML `.doc` that Word opens.

## Development and architecture

`index.js` is the host half (service, HTTP route, the `file_filling` tool); `client.js` is the Web client half (sidebar entry, main page, render column); `lib/` holds dependency-free implementations: `docx.js` / `xlsx.js` / `zip.js` for OOXML, `docx-edit.js` for in-place edits by paragraph and cell id, `pdf-text.js` for PDF text, `ocr.js` for Windows OCR, `convert.js` for Office COM or LibreOffice, `history.js` for the version DAG, `store.js` for the local store and migrations.

## Agent tool

The plugin registers a `file_filling` tool: `overview`, `list_tasks`, `get_task`, `list_skills`, `create_task`, `start_generation`, `job_status`, `submit_version`. `get_task` returns a task brief (template path and structure) plus the output directory; after writing, the main agent calls `submit_version` to register the file as a new version. Category skills are registered as `file-filling-*`.

## Development checks

```powershell
node --check index.js
node --check client.js
node dev\docx-smoke.mjs
node dev\xlsx-smoke.mjs
node dev\pdf-smoke.mjs
node dev\service-smoke.mjs
node dev\timeline-smoke.mjs      # working copy, timeline, forking
node dev\timeline-view-smoke.mjs # browsing history keeps newer versions visible
node dev\migrate-smoke.mjs       # upgrading an older database
node dev\leftover-smoke.mjs      # cleaning leftover data
node dev\render-smoke.mjs        # renders every component for real
node dev\ocr-smoke.mjs           # local Windows OCR
node dev\dialog-smoke.mjs        # system file dialog and Chinese paths
node dev\docx-edit-smoke.mjs     # filling a template with no placeholders
node dev\batch-smoke.mjs         # batch archive / delete
node dev\branch-info-smoke.mjs   # branch material comparison
node dev\profile-smoke.mjs       # profile JSON import and export
node dev\scope-check.cjs         # unresolved identifiers
node dev\scan-unbound-t.cjs      # unbound t()
node dev\structure-check.cjs     # render tree structure and bracing
node dev\depth.cjs <from> <to>   # print brace depth for a line range (debugging)
node dev\i18n-check.cjs          # every string in both languages
node dev\layout-check.cjs        # type scale floor and control visibility
node dev\tutorial-check.cjs      # guide content and order
node dev\tour-fit-check.cjs      # the guide survives any window size
node dev\privacy-check.cjs       # privacy and leak audit
node dev\pack-check.cjs          # nothing private in the published tarball
```

Manual-test templates, profiles and files are generated into `manual-test/` (ignored, never committed):

```powershell
node dev\make-manual-test.mjs        # templates, data, scans and the test guide
node dev\fixtures-smoke.mjs          # proves those files open
```

Then open the workbench and follow `manual-test/README-手动测试指南.md`.

The illustrations and render previews in this repository are generated too (needs local Chrome or Edge; output lands in `dev/out/`):

```powershell
node dev\make-social-preview.mjs   # the social preview at the top of this README → assets/
node dev\art-preview.mjs           # the guide illustrations
node dev\tour-preview.mjs          # the guide card layout
node dev\tour-sizes.mjs            # the guide at four window sizes
```

## License

[MIT](LICENSE)
