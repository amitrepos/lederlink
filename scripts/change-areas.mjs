// Decides which reviewers a change needs and whether a person must approve it.
import { pathToFileURL } from 'node:url';

// Only files matched here count as normal. Everything else, including any file type
// nobody thought of, is sensitive: login, data, settings, packages, pipeline [Q4].
const NORMAL = [
  /^(docs|mock)\/[^\n]+\.(md|html|css|js)$/,
  /^README\.md$/,
  /^public\/[^\n]+\.(png|jpe?g|webp|avif|svg|ico)$/,
  /^src\/app\/[^\n]+\.(tsx|css)$/,
  /^src\/components\/[^\n]+\.(tsx|css)$/,
  /^src\/domain\/[^\n]+\.ts$/,
  /^tests\/(unit|integration|browser)\/[^\n]+\.(ts|tsx)$/,
];
const ALWAYS_SENSITIVE = [
  /(^|\/)(CLAUDE|AGENTS)[^/]*\.md$/i,
  /(^|\/)[^/]*(auth|login|session|password|access|permission|invit|user)[^/]*(\/|$)/i,
];
const SCREEN = /^src\/(app|components)\/|^public\//;
const NO_CODE = /^(docs|mock|public)\/|^README\.md$/;

const isSensitive = (file) =>
  !NORMAL.some((pattern) => pattern.test(file)) ||
  ALWAYS_SENSITIVE.some((pattern) => pattern.test(file));

export function changeAreas(files) {
  const sensitive = files.some(isSensitive);
  const reviewers = [];
  if (sensitive || files.some((file) => !NO_CODE.test(file))) reviewers.push('daniel', 'priya');
  if (sensitive) reviewers.push('security');
  if (files.some((file) => SCREEN.test(file))) reviewers.push('aditya');
  return { sensitive, reviewers };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  // Names come one per line or separated by NUL (git diff -z), which keeps unusual names intact.
  console.log(JSON.stringify(changeAreas(input.split(/[\0\n]/).filter(Boolean))));
}
