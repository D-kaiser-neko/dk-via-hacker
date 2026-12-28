#!/usr/bin/env node
/* 层2 index.json 生成器（CI 在 push 时运行；客户端只读）。
   读取 _lib/*\/lib.json 与 modules/*\/module.json（层1，手写），合并为稳定契约 index.json。 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = {};
const aliasIndex = {};

function collect(baseDir, metaFile) {
  if (!existsSync(baseDir)) return;
  for (const dir of readdirSync(baseDir)) {
    const p = join(baseDir, dir, metaFile);
    if (!existsSync(p)) continue;
    const map = JSON.parse(readFileSync(p, 'utf8'));
    for (const [id, m] of Object.entries(map)) {
      const rel = baseDir.endsWith('_lib') ? `_lib/${dir}` : `modules/${dir}`;
      modules[id] = {
        version: m.version, type: m.type || 'js', entry: m.entry, ui: m.ui || null,
        load: m.load || 'lazy', scope: m.scope || ['*://*/*'], depends: m.depends || [],
        aliases: m.aliases || [], description: m.description || '', path: rel,
        order: m.order || 0, internal: !!m.internal, config: m.config || {}
      };
      for (const a of m.aliases || []) {
        if (aliasIndex[a] && aliasIndex[a] !== id) throw new Error(`别名冲突：${a} → ${aliasIndex[a]} / ${id}`);
        aliasIndex[a] = id;
      }
    }
  }
}
collect(join(root, '_lib'), 'lib.json');
collect(join(root, 'modules'), 'module.json');

const boot = readFileSync(join(root, 'bootstrap.user.js'), 'utf8');
const bv = (boot.match(/@version\s+([\d.]+)/) || [])[1] || '0.0.0';
const index = {
  generated_at: new Date().toISOString(),
  channel: 'stable',
  modules,
  alias_index: aliasIndex,
  bootstrap: { version: bv, url: 'https://raw.githubusercontent.com/D-kaiser-neko/dk-via-hacker/main/bootstrap.user.js' }
};
writeFileSync(join(root, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`index.json: ${Object.keys(modules).length} modules, ${Object.keys(aliasIndex).length} aliases, bootstrap v${bv}`);
