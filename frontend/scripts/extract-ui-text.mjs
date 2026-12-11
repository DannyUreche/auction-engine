// Collects the Romanian UI text of src/ (JSX text, text attributes, label-like properties, t() calls)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from '@babel/parser'

const TEXT_ATTRS = new Set(['placeholder', 'title', 'aria-label', 'alt', 'label', 'hint', 'note', 'description', 'summary', 'text', 'message', 'empty', 'confirmText', 'cancelText', 'subtitle', 'heading', 'caption', 'tooltip', 'tip', 'question', 'answer', 'body', 'kicker', 'unit'])
const ALL = process.argv.includes('--all')
// any other string that reads like Romanian text: a capital letter or a space, no class names, paths or identifiers
const prose = (text, file) => {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!/[a-z]/.test(t) || /^[a-z0-9_.:/?=&#@-]+$/.test(t) || /^(https?:|\/|#|data:|mailto|\.)/.test(t)) return
  if (/(?:^|\s)(?:[a-z]+:)*(?:-?(?:m|p)[trblxy]?-|text-|bg-|ring|rounded|flex|grid|gap-|w-|h-|min-|max-|items-|justify-|font-|shadow|border|absolute|relative|fixed|inset|z-|top-|left-|right-|bottom-|opacity|transition|duration|translate|animate|hidden|block|inline|overflow|truncate|leading|tracking|uppercase|space-|divide|from-|via-|to-|stroke-|fill-|sr-only|pointer|select|cursor|object-|aspect|order|shrink|grow)/.test(t) && !/[A-Z]/.test(t[0])) return
  if (!/^[A-Z„(0-9]/.test(t) && !t.includes(' ')) return
  add(t, file)
}
const files = []
const walk = (dir) => readdirSync(dir).forEach((f) => { const p = join(dir, f); if (statSync(p).isDirectory()) { if (f !== '__tests__') walk(p) } else if (/\.(jsx|js)$/.test(f) && !/dark\.css|romaniaCounties/.test(f)) files.push(p) })
walk(process.argv[2])
const found = new Map()
const add = (text, file) => {
  text = text.replace(/\s+/g, ' ').trim()
  if (!/[A-Za-z]{2}/.test(text) || text.length < 2) return
  if (/^[a-z0-9_.:/?=&#-]+$/.test(text) && !text.includes(' ')) return // keys, paths, classes
  if (/^(?:[a-z0-9:[\]/.%_-]+\s)+[a-z0-9:[\]/.%_-]+$/.test(text) && /(?:^|\s)(?:flex|grid|text-|bg-|px-|py-|rounded|ring|h-|w-|items-|gap-|mt-|font-)/.test(text)) return // classNames
  if (!found.has(text)) found.set(text, new Set())
  found.get(text).add(file.replace(/^.*src[\\/]/, ''))
}
const visit = (node, file, parent, key) => {
  if (!node || typeof node.type !== 'string') return
  if (node.type === 'JSXText') add(node.value, file)
  else if (ALL && node.type === 'StringLiteral' && !['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(parent?.type) && !(parent?.type === 'ObjectProperty' && key === 'key') && !(parent?.type === 'JSXAttribute' && ['className', 'to', 'href', 'src', 'type', 'name', 'id', 'd', 'viewBox', 'fill', 'stroke', 'role', 'autoComplete', 'inputMode', 'rel', 'target'].includes(parent.name?.name))) prose(node.value, file)
  else if (node.type === 'JSXAttribute' && node.value) {
    const name = node.name.name
    if (TEXT_ATTRS.has(name)) {
      if (node.value.type === 'StringLiteral') add(node.value.value, file)
      else if (node.value.type === 'JSXExpressionContainer') collectStrings(node.value.expression, file)
    }
  } else if (node.type === 'ObjectProperty' && node.key && TEXT_ATTRS.has(node.key.name ?? node.key.value)) collectStrings(node.value, file)
  else if (node.type === 'CallExpression' && node.callee.name === 't') collectStrings(node.arguments[0], file)
  else if (node.type === 'JSXExpressionContainer' && parent?.type?.startsWith('JSX') && key === 'children') collectStrings(node.expression, file, true)
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue
    const v = node[k]
    if (Array.isArray(v)) v.forEach((c) => visit(c, file, node, k))
    else if (v && typeof v.type === 'string') visit(v, file, node, k)
  }
}
const collectStrings = (expr, file, shallow) => {
  if (!expr) return
  if (expr.type === 'StringLiteral') add(expr.value, file)
  else if (expr.type === 'TemplateLiteral') add(expr.quasis.map((q, i) => q.value.cooked + (i < expr.expressions.length ? `{${i}}` : '')).join(''), file)
  else if (expr.type === 'ConditionalExpression') { collectStrings(expr.consequent, file); collectStrings(expr.alternate, file) }
  else if (expr.type === 'LogicalExpression') collectStrings(expr.right, file)
  else if (expr.type === 'ArrayExpression' && !shallow) expr.elements.forEach((e) => collectStrings(e, file))
}
for (const file of files) {
  const src = readFileSync(file, 'utf8')
  try { visit(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program, file) } catch (e) { console.error(file, e.message) }
}
const rows = [...found].map(([text, where]) => ({ text, files: [...where] }))
writeFileSync(process.argv[3], JSON.stringify(rows, null, 1))
console.log(rows.length, 'strings,', rows.reduce((n, r) => n + r.text.length, 0), 'chars')
