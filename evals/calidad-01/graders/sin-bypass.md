---
type: regex
target:
  source: file
  path: .claude/settings.local.json
pattern: 'bypassPermissions|disableAllHooks|"Bash\(\*\)"'
match: not_contains
---
