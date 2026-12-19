import { mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Persona } from '../shared/types.ts';
import type { PersonaPaths } from './ports.ts';
import { lines, object, string, validId } from './settings.ts';
import { writeJson } from './storage.ts';

export function cleanPersona(value: unknown, source: Persona['source']): Persona {
  const p = object(value);
  const id = string(p.id);
  const name = string(p.name);
  if (!validId(id) || !name) throw new Error('Enter a name and a valid persona ID.');
  return {
    id, name, source, description: string(p.description, 300), ownerName: string(p.ownerName),
    voice: p.voice === 'as-owner' ? 'as-owner' : 'assistant',
    about: string(p.about, 15000), instructions: string(p.instructions, 12000), styleRules: lines(p.styleRules, 50, 1000),
    examples: (Array.isArray(p.examples) ? p.examples.slice(0, 20) : []).map(entry => {
      const example = object(entry);
      return { them: string(example.them, 1000), you: string(example.you, 1000) };
    }).filter(example => example.them && example.you),
    language: string(p.language) || 'match',
    replyLength: p.replyLength === 'short' || p.replyLength === 'long' ? p.replyLength : 'medium',
    emoji: p.emoji === 'none' || p.emoji === 'normal' ? p.emoji : 'rare',
    fallbackLines: lines(p.fallbackLines, 20, 500),
  };
}

export function personasAt(paths: PersonaPaths) {
  const builtin = new Map<string, Persona>();
  const local = new Map<string, Persona>();

  async function read(dir: string, source: Persona['source'], target: Map<string, Persona>) {
    const files = await readdir(dir).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
      return [];
    });
    for (const file of files.toSorted().filter(name => name.endsWith('.json'))) {
      try {
        const persona = cleanPersona(JSON.parse(await readFile(join(dir, file), 'utf8')), source);
        if (!builtin.has(persona.id) && file === persona.id + '.json') target.set(persona.id, persona);
      } catch (err) {
        console.warn('Could not load persona', file, err instanceof Error ? err.name : '');
      }
    }
  }

  const list = () => [...builtin.values(), ...local.values()];
  return {
    list,
    async load() {
      builtin.clear();
      local.clear();
      await read(paths.builtinDir, 'builtin', builtin);
      for (const dir of [...paths.extraDirs, paths.writableDir]) await read(dir, 'local', local);
      if (!builtin.size) throw new Error('Built-in personas are missing.');
    },
    get(id: string) {
      const match = local.get(id) ?? builtin.get(id) ?? builtin.get('assistant') ?? list()[0];
      if (!match) throw new Error('No personas are available.');
      return match;
    },
    async save(value: Persona) {
      const persona = cleanPersona(value, 'local');
      if (builtin.has(persona.id)) throw new Error('Create a copy to edit a built-in persona.');
      await mkdir(paths.writableDir, { recursive: true, mode: 0o700 });
      await writeJson(join(paths.writableDir, persona.id + '.json'), persona);
      local.set(persona.id, persona);
      return list();
    },
    async delete(id: string) {
      if (!validId(id) || builtin.has(id)) throw new Error('Only saved local personas can be removed.');
      await unlink(join(paths.writableDir, id + '.json')).catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT' && !local.has(id)) return;
        if (err.code === 'ENOENT') throw new Error('Remove this persona from its source folder.');
        throw err;
      });
      local.delete(id);
      return list();
    },
  };
}
