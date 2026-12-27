// Stops Claude from going around the checks. Exit code 2 blocks; code 1 would only warn.
// This catches mistakes, not a determined attacker. GitHub is the real gate.
const block = (reason) => {
  console.error(`BLOCKED: ${reason}`);
  process.exit(2);
};
const ask = (reason) => {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
};

const GATES =
  /(^|[\s/"'=>])(\.githooks\/|\.github\/|\.claude\/(hooks|agents|settings)|scripts\/|vitest\.config|stryker\.config|eslint\.config|playwright\.config|\.secretlintrc|RULES\.md|CLAUDE\.md|IMAGE_SOURCES\.md)/;
const GATE_REASON =
  'This changes a safety check or rule of the project. Allow it only if you asked for that.';

let input;
try {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  input = JSON.parse(text).tool_input;
  if (!input) throw new Error('no input');
} catch {
  block('the guard could not read this action.');
}

if (input.file_path || input.notebook_path) {
  if (GATES.test(input.file_path ?? input.notebook_path)) ask(GATE_REASON);
  process.exit(0);
}

// Text inside quotes and here-documents is content, such as a commit message.
const command = String(input.command ?? '')
  .replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1(?=\n|$)/g, '$2')
  .replace(/'[^']*'|"[^"]*"/g, (text) => (/\s/.test(text) ? '""' : text.slice(1, -1)));

const RULES = [
  [
    /\bgit\b[^;&|]*\s--no-verify\b|\bgit\b[^;&|]*\bcommit\b[^;&|]*\s-[a-z]*n[a-z]*\b/,
    'checks may not be skipped.',
  ],
  [/core\.hooksPath/i, 'the checks may not be switched off.'],
  [/\bgit\b[^;&|]*\bpush\b[^;&|]*(\s--force\b|\s-f\b|\s\+)/, 'a forced push can erase work.'],
  [/\bgit\b[^;&|]*\bpush\b[^;&|]*[\s:]main\b/, 'main changes only through a pull request.'],
  [/\bgh\b[^;&|]*\bmerge\b[^;&|]*--admin\b/, 'the GitHub rules may not be bypassed.'],
  [/owner-approved/, 'only a person may give the approval for a sensitive change.'],
  [
    /\bcompose\b[^;&|]*\bdown\b[^;&|]*(\s-v\b|--volumes)|\bvolume\s+(rm|prune)\b/,
    'this deletes the local database.',
  ],
];
for (const [pattern, reason] of RULES) if (pattern.test(command)) block(reason);

const writes = /(^|[\s;&|])(rm|mv|cp|tee|truncate|chmod|patch)\s|\bsed\b[^;&|]*\s-i|>/;
if (command.split(/[;&|\n]+/).some((part) => writes.test(part) && GATES.test(part)))
  ask(GATE_REASON);
