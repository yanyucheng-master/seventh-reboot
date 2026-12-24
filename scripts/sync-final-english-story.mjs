/**
 * Aligns en-US/story.json with the current story topology.
 *
 * Existing translations are kept by node and choice ID and never rewritten here; entries whose node
 * is gone are dropped. New nodes must be translated in en-US/story.json first: the script lists
 * what is missing and stops, so an untranslated line can never ship as a Chinese fallback.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storyNodes } from '../src/game/story.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const enPath = path.join(root, 'src/i18n/locales/en-US/story.json');
const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));

const nextNodes = {};
const missing = [];
const cjkLeaks = [];

function take(key, value, chinese) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    missing.push(`${key}  ${chinese.replace(/\n/g, ' / ')}`);
    return undefined;
  }
  if (/\p{Script=Han}/u.test(value)) cjkLeaks.push(key);
  return value;
}

for (const node of storyNodes) {
  const previous = en.nodes?.[node.id] ?? {};
  const localized = {};
  if (node.content.trim().length > 0) {
    localized.content = take(`${node.id}.content`, previous.content, node.content);
  }
  if (node.choices?.length) {
    localized.choices = Object.fromEntries(node.choices.map(choice => [
      choice.id,
      take(`${node.id}.choices.${choice.id}`, previous.choices?.[choice.id], choice.text),
    ]));
  }
  if (Object.keys(localized).length > 0) nextNodes[node.id] = localized;
}

if (missing.length > 0) {
  throw new Error(`English story is missing ${missing.length} current-topology translations:\n${missing.join('\n')}`);
}
if (cjkLeaks.length > 0) {
  throw new Error(`English story contains Chinese fallback text:\n${cjkLeaks.join('\n')}`);
}

const removed = Object.keys(en.nodes ?? {}).filter(id => !(id in nextNodes)).length;
fs.writeFileSync(enPath, `${JSON.stringify({ ...en, version: 'V1.0', nodes: nextNodes }, null, 2)}\n`, 'utf8');
console.log(`English topology synchronized: ${Object.keys(nextNodes).length} localized nodes, ${removed} obsolete entries removed.`);
