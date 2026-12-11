#!/bin/bash
# PreToolUse reminder. Matcher: Edit|Write (Codex maps it to apply_patch).
# Stdin: JSON with tool_name, tool_input, cwd.
# Stdout: hookSpecificOutput with additionalContext: a reminder to run
# `sdd lint` after a spec file in an SDD project was edited.
input=$(cat)
tool=$(printf '%s' "$input" | jq -r '.tool_name')

# True (0) when $1 is a spec markdown file in a tree carrying .sdd/config.json.
is_project_spec() {
  case "$1" in
    */spec/*.md) ;;
    *) return 1 ;;
  esac
  local config_dir
  config_dir="$(dirname "$1")"
  while [[ "$config_dir" != "/" && "$config_dir" != "." ]]; do
    if [[ -f "$config_dir/.sdd/config.json" ]]; then
      return 0
    fi
    config_dir="$(dirname "$config_dir")"
  done
  return 1
}

reminder() {
  printf 'Reminder: %s is a spec file in an SDD project (.sdd/config.json found). After this %s completes, run `sdd lint` and do not proceed to Implement/Commit until exit 0. See @sdd/sdd-cli-usage.md for full phase-to-command mapping.' "$1" "$tool"
}

# Codex edits through apply_patch: the file paths sit in the patch headers,
# relative to the session cwd. It gets context only, never a decision.
if [[ "$tool" == "apply_patch" ]]; then
  cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')
  while IFS= read -r patched; do
    [[ -n "$patched" ]] || continue
    case "$patched" in
      /*) ;;
      *) patched="$cwd/$patched" ;;
    esac
    if is_project_spec "$patched"; then
      jq -n --arg context "$(reminder "$patched")" '{
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: $context
        }
      }'
      exit 0
    fi
  done < <(printf '%s\n' "$input" | jq -r '.tool_input.command // empty' | tr -d '\r' |
    sed -nE 's/^\*\*\* (Add File|Update File|Move to): (.*[^[:space:]])[[:space:]]*$/\2/p')
  exit 0
fi

path=$(printf '%s' "$input" | jq -r '.tool_input.path // .tool_input.file_path // empty')
is_project_spec "$path" || exit 0

jq -n --arg context "$(reminder "$path")" '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "allow",
    additionalContext: $context
  }
}'
