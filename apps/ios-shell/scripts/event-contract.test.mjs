// node --test apps/ios-shell/scripts/event-contract.test.mjs
// The CoreMIDI plugin's bridge contract is written three times: in Swift (CoreMidiPlugin.swift and
// MidiSession.swift, what the app sends), in TypeScript (plugins/core-midi/src/definitions.ts,
// what it promises) and in the web app (apps/web/src/input/native-midi-input.ts and
// midi-message.ts, what it reads). Nothing compiles them against each other, so a renamed event or
// payload key would only show on an iPad with a keyboard plugged in. This reads the three sources
// and compares the plugin name, the methods, the events, their payload keys and what each method
// resolves with. Every set it extracts must be non-empty, so a refactor that moves the code out of
// reach of these patterns fails here instead of passing with nothing to compare.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
/** A source without its comments (their apostrophes and examples would confuse the patterns). */
const read = (path) =>
  readFileSync(join(root, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/ .*$/gm, '');

const swiftPlugin = read(
  'apps/ios-shell/plugins/core-midi/ios/Sources/CoreMidiPlugin/CoreMidiPlugin.swift',
);
const swiftSession = read(
  'apps/ios-shell/plugins/core-midi/ios/Sources/CoreMidiPlugin/MidiSession.swift',
);
const definitions = read('apps/ios-shell/plugins/core-midi/src/definitions.ts');
const pluginIndex = read('apps/ios-shell/plugins/core-midi/src/index.ts');
const webInput = read('apps/web/src/input/native-midi-input.ts');
const webMessages = read('apps/web/src/input/midi-message.ts');

const sorted = (values) => [...new Set(values)].sort();
const all = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
const nonEmpty = (values, what) => {
  assert.ok(values.length > 0, `found no ${what}: the pattern no longer matches the source`);
  return values;
};

/** The text between the bracket at `open` and its partner (nested brackets of any kind). */
function balanced(text, open) {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const stack = [];
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = text.indexOf(c, i + 1);
      continue;
    }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack.at(-1)) {
      stack.pop();
      if (stack.length === 0) return text.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced bracket at ${open}`);
}

/**
 * Keys of the Swift dictionary literals in `text` ("key": value, the colon straight after the
 * key as the Swift style has it; a ternary's colon has a space before it).
 */
const swiftKeys = (text) => sorted(all(text, /"(\w+)":/g));

/** The body of a Swift function, from its declaration to its closing brace. */
function swiftFunction(text, declaration) {
  const at = text.indexOf(declaration);
  assert.ok(at >= 0, `no ${declaration}`);
  return balanced(text, text.indexOf('{', at));
}

// ---- Swift: what the app sends ----

function swiftEvents() {
  const events = new Map();
  // Events emitted with a literal name: emit("devicesChanged", ["sources": …]).
  for (const m of swiftPlugin.matchAll(/emit\("(\w+)",\s*\[/g)) {
    const dict = balanced(swiftPlugin, m.index + m[0].length - 1);
    events.set(m[1], swiftKeys(dict));
  }
  // Notes go through noteEvent(_:time:): its names are the literals that are not keys.
  const note = swiftFunction(swiftPlugin, 'static func noteEvent(');
  assert.match(swiftPlugin, /emit\(event\.name, event\.data\)/, 'notes are emitted via noteEvent');
  const keys = swiftKeys(note);
  for (const name of all(note, /"(\w+)"(?!:)/g)) events.set(name, keys);
  return events;
}

/** The keys of one source or destination in a list (MidiSourceInfo.json). */
const swiftEndpointKeys = () => swiftKeys(swiftFunction(swiftSession, 'var json: [String: Any]'));

const swiftMethods = () =>
  sorted(nonEmpty(all(swiftPlugin, /CAPPluginMethod\(name: "(\w+)"/g), 'Swift plugin methods'));

/** What each @objc method resolves with: the keys of its call.resolve([…]) (none for resolve()). */
function swiftResolves() {
  const out = new Map();
  for (const name of swiftMethods()) {
    const body = swiftFunction(swiftPlugin, `@objc func ${name}(_ call: CAPPluginCall)`);
    const keys = [];
    for (const m of body.matchAll(/call\.resolve\(/g)) {
      keys.push(...swiftKeys(balanced(body, m.index + m[0].length - 1)));
    }
    out.set(name, sorted(keys));
  }
  return out;
}

// ---- TypeScript definitions: what the plugin promises ----

function tsInterfaces() {
  const out = new Map();
  for (const m of definitions.matchAll(/export interface (\w+) \{/g)) {
    const body = balanced(definitions, m.index + m[0].length - 1);
    // Fields only: methods have a parameter list before their colon.
    out.set(m[1], sorted(all(body, /^\s*(\w+)\??:/gm)));
  }
  for (const m of definitions.matchAll(/export type (\w+) = (\w+);/g)) out.set(m[1], out.get(m[2]));
  return out;
}

/** The fields of a TypeScript type: an interface name, an inline { a: …; b: … } or void. */
function tsFields(type, interfaces) {
  const trimmed = type.trim();
  if (trimmed === 'void') return [];
  if (trimmed.startsWith('{')) return sorted(all(trimmed, /(\w+)\??:/g));
  const fields = interfaces.get(trimmed);
  assert.ok(fields, `unknown type ${trimmed} in definitions.ts`);
  return fields;
}

function tsPlugin() {
  const at = definitions.indexOf('export interface CoreMidiPlugin {');
  const body = balanced(definitions, definitions.indexOf('{', at));
  const interfaces = tsInterfaces();
  const events = new Map();
  for (const m of body.matchAll(/eventName: '(\w+)',\s*listener: \(event: (\w+)\)/g)) {
    events.set(m[1], tsFields(m[2], interfaces));
  }
  const resolves = new Map();
  for (const m of body.matchAll(/^\s*(\w+)\([^)]*\): Promise<([^>]+)>;/gm)) {
    if (m[1] !== 'removeAllListeners') resolves.set(m[1], tsFields(m[2], interfaces));
  }
  return { events, resolves, interfaces };
}

// ---- The web app: what it reads ----

const webListens = () =>
  sorted(nonEmpty(all(webInput, /CoreMidi\.addListener\('(\w+)'/g), 'web listeners'));

const webCalls = () =>
  sorted(
    nonEmpty(
      all(webInput, /(?:CoreMidi|plugin|this\.plugin\??)\.(\w+)\(/g).filter(
        (name) => name !== 'addListener',
      ),
      'web plugin calls',
    ),
  );

/** The keys a web parser destructures from a payload: const { a, b } = <name> as …. */
function webDestructured(source, from) {
  const re = new RegExp(`const \\{ ([\\w, ]+) \\} = ${from} as`, 'g');
  return sorted(
    nonEmpty(all(source, re), `destructuring of ${from}`).flatMap((s) => s.split(/,\s*/)),
  );
}

// ---- The checks ----

test('the plugin has one name on every side', () => {
  const swift = swiftPlugin.match(/jsName = "(\w+)"/)?.[1];
  assert.ok(swift, 'no jsName in CoreMidiPlugin.swift');
  assert.equal(pluginIndex.match(/registerPlugin<\w+>\('(\w+)'\)/)?.[1], swift);
  assert.equal(webInput.match(/PLUGIN_NAME = '(\w+)'/)?.[1], swift);
});

test('Swift registers exactly the methods definitions.ts declares', () => {
  const ts = sorted([...tsPlugin().resolves.keys()].filter((m) => m !== 'addListener'));
  assert.deepEqual(swiftMethods(), nonEmpty(ts, 'TypeScript methods'));
});

test('the web app calls only methods the plugin has', () => {
  const methods = new Set(swiftMethods());
  for (const name of webCalls()) assert.ok(methods.has(name), `the web app calls ${name}()`);
});

test('Swift emits exactly the events and payload keys definitions.ts declares', () => {
  const swift = swiftEvents();
  const ts = tsPlugin().events;
  nonEmpty([...swift.keys()], 'Swift events');
  assert.deepEqual(sorted([...swift.keys()]), sorted([...ts.keys()]));
  for (const [name, keys] of swift) {
    assert.deepEqual(nonEmpty(keys, `${name} payload keys`), ts.get(name), `payload of '${name}'`);
  }
});

test('every method resolves with the fields definitions.ts declares', () => {
  const swift = swiftResolves();
  const ts = tsPlugin().resolves;
  assert.ok(
    [...swift.values()].some((keys) => keys.length > 0),
    'no resolve keys found',
  );
  for (const [name, keys] of swift) assert.deepEqual(keys, ts.get(name), `${name}() resolves`);
});

test('a source or destination has the fields definitions.ts declares', () => {
  const { interfaces } = tsPlugin();
  assert.deepEqual(nonEmpty(swiftEndpointKeys(), 'endpoint keys'), interfaces.get('MidiSource'));
  assert.deepEqual(interfaces.get('MidiDestination'), interfaces.get('MidiSource'));
});

test('the web app listens only to events the plugin emits, and reads only keys it sends', () => {
  const swift = swiftEvents();
  for (const name of webListens()) assert.ok(swift.has(name), `the web app listens to '${name}'`);

  const noteKeys = new Set(swift.get('noteOn'));
  for (const key of webDestructured(webMessages, 'payload')) {
    assert.ok(noteKeys.has(key), `parseNativeNote reads '${key}', which noteOn does not send`);
  }
  const endpointKeys = new Set(swiftEndpointKeys());
  for (const key of webDestructured(webMessages, 's')) {
    assert.ok(endpointKeys.has(key), `parseNativeSources reads '${key}' of a source`);
  }
  // parseNativeSources(payload, key): the lists it can be asked for.
  const lists = all(webMessages, /key: ((?:'\w+'(?: \| )?)+)/g).flatMap((u) => all(u, /'(\w+)'/g));
  const sent = new Set([...swift.get('devicesChanged'), ...swift.get('destinationsChanged')]);
  for (const list of nonEmpty(lists, 'source list keys')) {
    assert.ok(sent.has(list), `parseNativeSources reads '${list}', which no event sends`);
  }
  // getTime() is read as { time }.
  assert.match(webInput, /const \{ time \} = await plugin\.getTime\(\)/);
  assert.deepEqual(swiftResolves().get('getTime'), ['time']);
});
