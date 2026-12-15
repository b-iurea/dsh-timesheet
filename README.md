# dsh-timesheet

One-screen [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/) plugin that replaces the
Excel timesheet: capture work time **live** (start/stop timer) or **manually** (fill in what/when/why), browse
it through **Projects / Tasks / Duration** views with a **Day/Week/Month** filter, export **CSV per project**
or a **multi-sheet XLSX** (one sheet per project + Summary), and get **browser reminders** to log inside your
work window.

Bundle id `timesheet` · UI language: English · Data: `~/.dsh/timesheet/timesheet.json` (single JSON file, yours).

## Install (dev)

Add as a profile bundle, same as the sibling plugins: in a DSH profile `package.json`
`dependencies: { "@local/dsh-timesheet": "link:/home/biurea/plugins/timesheet-plugin" }` and
`dsh.profile.bundles: [..., "@local/dsh-timesheet"]`, then restart/reload the host.
Or via the plugin manager: `plugin_manager install_bundle <path>`.
