/**
 * Checks the relative links in the repository's markdown: every linked file
 * exists, and every `#anchor` matches a heading in the linked file (or in the
 * same file), using GitHub's heading IDs.
 *
 * External links (http, https, mailto) are not checked.
 */
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const repoDir = path.join(__dirname, '..', '..')

// Tracked markdown only, so local notes and node_modules are left out.
const files = execFileSync('git', ['ls-files', '*.md'], {
  cwd: repoDir,
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)
  .filter((file) => !file.startsWith('package/nitrogen/'))

function stripCode(markdown) {
  // Fenced blocks first, then inline code, so links inside code are ignored.
  return markdown
    .replace(/^\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\1[^\S\n]*$/gm, '')
    .replace(/`[^`\n]*`/g, '')
}

function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-')
}

const anchorCache = new Map()
function anchorsOf(file) {
  if (anchorCache.has(file)) return anchorCache.get(file)
  const markdown = fs
    .readFileSync(file, 'utf8')
    .replace(/^\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\1[^\S\n]*$/gm, '')
  const seen = new Map()
  const anchors = new Set()
  for (const match of markdown.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = slug(match[1])
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    anchors.add(count === 0 ? base : `${base}-${count}`)
  }
  for (const match of markdown.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) {
    anchors.add(match[1])
  }
  anchorCache.set(file, anchors)
  return anchors
}

const problems = []
for (const file of files) {
  const absolute = path.join(repoDir, file)
  const markdown = stripCode(fs.readFileSync(absolute, 'utf8'))
  const targets = [
    ...[...markdown.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map(
      (match) => match[1]
    ),
    ...[...markdown.matchAll(/\b(?:href|src)="([^"]+)"/g)].map(
      (match) => match[1]
    ),
  ]
  for (const target of targets) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue
    const [rawPath, anchor] = target.split('#')
    const linked = rawPath
      ? path.resolve(path.dirname(absolute), decodeURI(rawPath))
      : absolute
    if (!fs.existsSync(linked)) {
      problems.push(`${file}: ${target} (no such file)`)
      continue
    }
    if (
      anchor &&
      linked.endsWith('.md') &&
      !anchorsOf(linked).has(decodeURIComponent(anchor).toLowerCase())
    ) {
      problems.push(`${file}: ${target} (no such heading)`)
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} broken link(s)`)
  process.exit(1)
}
console.log(`Checked links in ${files.length} markdown files`)
