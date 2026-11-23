# File filling workbench (DSH plugin)

[中文](README.md) · [GitHub](https://github.com/nashihang777/dsh-file-filling) · [Gitee](https://gitee.com/shijiehanghai/dsh-file-filling)

A local-first filing workflow plugin for DeepSeek Harness: one icon in the left sidebar opens a dedicated main-column page that manages fill-in profiles, a Word/Excel template library, per-category skills, and filling tasks. It generates DOCX/DOC/PDF (XLSX/PDF for Excel templates), lets you select text in the in-page preview and mark problems, and turns those marks into new skill versions. Every version and file is kept forever.

## What it does

- **Filling tasks**: one task per deliverable. Inside a task: choose a profile → templates and requirements → references and intent → generate. A two-entry switcher (Materials / Versions & review) jumps straight to either area.
- **Profiles**: background, role, organization, responsibilities, writing style and constraints. Keep several; they live only in the local database.
- **Template library**: register Word/Excel templates and reference them from tasks; the first template is the primary one and defines layout and placeholders.
- **Agent parsing**: requirement and reference files are parsed into a summary, explicit requirements, usable facts and figures, formatting conventions, constraints and open risks.
- **Version generation**: the category skill drives the filling agent. Word templates with placeholders are filled per placeholder (formatting preserved), Excel templates are written cell by cell (styles, merges and formulas preserved), and documents without a template get a full structure. Default outputs are DOCX, DOC and PDF; Excel tasks produce XLSX and PDF. Old versions and files are never deleted.
- **Review**: select text in the preview, mark it as wrong fact, needs work, remove, formatting, table, image, missing or other, with a note. PDF can be opened for layout checking.
- **Skill memory**: a skill-maintenance agent generalizes the marks into transferable rules and writes a new version of that category's skill; older versions can be restored. Categories are editable; built-in ones are General, Daily statistics and Task book writing.
- **Iteration**: add templates, requirements or references, or switch the profile, then generate again to get the next version.
- **Change history**: profile edits, skill versions, task actions, version generation, review marks and skill applications are all recorded in the local database.

## Install

In DSH open **Plugins** → **Add plugin** and point it at this repository directory (the one containing `package.json`):

```bash
git clone https://github.com/nashihang777/dsh-file-filling.git
# or, when GitHub is unreachable: git clone https://gitee.com/shijiehanghai/dsh-file-filling.git
```

Then open **File filling workbench** from the left rail. Create a profile first.

> The package name is `@local/dsh-file-filling`: this bundle is installed as a linked local directory and does not claim an npm namespace.

## Data and privacy

Everything lives under `<DSH_PROFILE_DIR>/file-filling/` (see [docs/DETAIL.md](docs/DETAIL.md)). Profiles, skills and their versions, tasks, versions, review marks and file history are stored in `db.json`; generated files stay in `tasks/<id>/outputs/v<N>/` and survive every iteration.

Profiles and skills never leave the machine. Only pressing Parse or Generate sends the relevant content to the model provider configured in DSH. The local HTTP API accepts loopback requests only, checks the origin for mutations, and returns no CORS headers.

## Model and converters

Generation and parsing use the current DSH default model, or a fixed provider/model set in Settings. PDF and DOC need Microsoft Word/Excel (Windows COM) or LibreOffice; without either, DOCX/XLSX are still produced with a clear note, and DOC falls back to Word-openable HTML `.doc`.

## Agent tool

The plugin registers `file_filling`: `overview`, `list_tasks`, `get_task`, `list_skills`, `create_task`, `start_generation`, `job_status`, `submit_version`. `get_task` returns the task brief plus an output directory; after writing files the main agent calls `submit_version` to register them as a new version. Category skills are registered as `file-filling-*`.

## Development checks

```powershell
node --check index.js
node --check client.js
node dev\docx-smoke.mjs
node dev\xlsx-smoke.mjs
node dev\pdf-smoke.mjs
node dev\service-smoke.mjs
```

## License

[MIT](LICENSE)
