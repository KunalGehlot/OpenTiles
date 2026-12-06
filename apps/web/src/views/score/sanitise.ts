// The engraver turns text from the user's own file (title, composer, lyrics, marks) into SVG that
// is inserted into the page. Verovio escapes that text, and the Content-Security-Policy forbids
// inline scripts, so this is a second layer: it removes anything in the SVG that could run code or
// load something. Pure string work, so it is unit-tested in Node.
//
// It reads the SVG once, front to back, the way a browser's HTML parser reads tags and attributes,
// and never goes back over what it has written. Running patterns over the whole page until nothing
// changed cost a pass for every layer of crafted text, each pass over the whole page, which took
// seconds for a title of a few kilobytes.
//
// Removing an element joins the text on either side of it, and the join can spell a blocked element
// (`<scr<script></script>ipt>`) or attribute. So a `<` always starts a new tag, even inside one
// that is still open (but not in a quoted value, where it is part of the value), and the open one
// waits: if the new tag is removed, the open one goes on with what follows, as if the removed tag
// had never been there, and is judged whole; if it stays, the open one is text. Every `<` that
// does not start a tag that is kept is written `&lt;`, so a browser finds a tag exactly where this
// reading found one, and reads it the same way.

// Elements that run code, embed a page or load something; they go with everything up to their
// closing tag or the next `/>`, or to the end. A name that only starts with one of these words
// (`script-x`) counts too.
const BLOCKED =
  /^(?:script|foreignObject|iframe|object|embed|link|meta|base|audio|video|set|animate\w*)(?!\w)/i;
const BLOCKED_END = /\/\s*>|<\s*\/\s*(\w+)\s*>/gi;
const STYLE = /^style(?!\w)/i;
// Engraved SVG only links inside itself (`<use xlink:href="#E0A4"/>`), so every link that does not
// start with `#` goes. That is stricter than listing script schemes, which spelling tricks such as
// `java&#x73;cript:` get past.
const LINK = /^(?:xlink:)?href$/i;
// Only the start of a name decides anything (the longest blocked word is 13 letters).
const NAME_LIMIT = 32;

// CSS that fetches something: a url() or src() whose address is not inside the drawing (`#id`)
// or the data itself (`data:`; Verovio embeds its music font that way), any image() or
// image-set() (they list several addresses, so the first one says nothing of the rest), an
// @import, or a CSS escape or character reference, which can spell any of these (`u\72l(`,
// `u&#114;l(`) in ways a pattern cannot follow. Verovio writes none of them; the five references
// it escapes text with (`&amp;` and so on) spell nothing CSS reads, so text keeps them. Any
// attribute can hold CSS (style, fill, filter, mask, cursor, ...), so an attribute whose value
// fetches something goes, whatever its name, and a style sheet that does is dropped whole.
const FETCHES = String.raw`\\|&(?!(?:amp|lt|gt|quot|apos);)|@import|\bimage(?:-set)?\s*\(|\b(?:url|src)\s*\((?![\s'"]*(?:#|data:))`;
const CSS_FETCH = new RegExp(FETCHES, 'i');

// Where a tag or attribute is read. The attribute ones follow the HTML tokeniser.
const HEAD = 0; // after `<` or `</`
const TAG_NAME = 1;
const BEFORE_NAME = 2;
const ATTR_NAME = 3;
const AFTER_NAME = 4;
const BEFORE_VALUE = 5;
const QUOTED = 6;
const UNQUOTED = 7;

const LT = 0x3c;
const GT = 0x3e;
const SLASH = 0x2f;
const EQUALS = 0x3d;
const WHITE = /\s/;

// White space as the HTML tokeniser knows it. Wider white space (`\s`) would split an attribute
// where a browser does not, and the two would then disagree about where a quoted value starts.
const isSpace = (c: number): boolean =>
  c === 0x20 || c === 0x0a || c === 0x09 || c === 0x0c || c === 0x0d;
const isLetter = (c: number): boolean => (c | 0x20) >= 0x61 && (c | 0x20) <= 0x7a;

/** A place in the output: a number of parts, then a number of characters into the next one. */
interface Mark {
  part: number;
  offset: number;
}

interface Attribute {
  phase: number;
  start: Mark;
  /** The first characters of the name, and its length. */
  name: string;
  length: number;
  /** Whether the name is `on` and letters so far. */
  handler: boolean;
  value: Mark;
  quote: number;
}

interface Tag {
  /** The part that holds its `<`. */
  lt: number;
  /** `<a` or `</a`; a browser reads `< a` or `</ a` as text. */
  raw: boolean;
  end: boolean;
  name: string;
  attribute: Attribute;
}

const START: Mark = { part: 0, offset: 0 };

function attribute(phase: number): Attribute {
  return { phase, start: START, name: '', length: 0, handler: false, value: START, quote: 0 };
}

class Reader {
  private readonly parts: string[] = [];
  /** Where the input not yet copied to `parts` starts. */
  private from = 0;
  /** What waits for the tag being read; `at` is the part that holds that tag's `<`. */
  private readonly waiting: { tag: Tag | null; attribute: Attribute; at: number }[] = [];
  /**
   * An open style sheet: `depth` is the number of waiting tags it started with, `open` the number
   * of style tags opened in it and not yet closed, `tags` the parts its tags take, from and to.
   */
  private sheet: { start: Mark; depth: number; open: number; tags: number[] } | null = null;
  private tag: Tag | null = null;
  /**
   * Text is read as attributes too, and those that would run, link or fetch something go, as
   * they did when the patterns ran over the whole page. A browser never runs text, so this is
   * only belt and braces.
   */
  private text = attribute(BEFORE_NAME);

  private readonly input: string;

  constructor(input: string) {
    this.input = input;
  }

  read(): string {
    const { input } = this;
    let i = 0;
    while (i < input.length) {
      const c = input.charCodeAt(i);
      const tag = this.tag;
      if (c === LT) {
        if (tag?.attribute.phase === QUOTED) {
          // A browser reads it as part of the value either way; written as `&lt;` it cannot
          // close anything that a browser reads as raw text.
          this.flush(i);
          this.parts.push('&lt;');
          this.from = i + 1;
          i += 1;
        } else {
          i = this.open(i);
        }
      } else {
        i = tag ? this.tagStep(tag, i, c) : this.attributeStep(this.text, i, c);
      }
    }
    this.finish();
    this.flush(input.length);
    return this.parts.join('');
  }

  private mark(at: number): Mark {
    return { part: this.parts.length, offset: at - this.from };
  }

  private flush(at: number): void {
    if (at > this.from) this.parts.push(this.input.slice(this.from, at));
    this.from = at;
  }

  /** The output from `mark` to `at` in the input. */
  private since(mark: Mark, at: number): string {
    const { parts } = this;
    if (parts.length === mark.part) return this.input.slice(this.from + mark.offset, at);
    const first = (parts[mark.part] ?? '').slice(mark.offset);
    return first + parts.slice(mark.part + 1).join('') + this.input.slice(this.from, at);
  }

  /** Drops the output from `mark` on and goes on copying the input from `at`. */
  private cut(mark: Mark, at: number): void {
    const { parts } = this;
    if (parts.length === mark.part) {
      if (mark.offset > 0) parts.push(this.input.slice(this.from, this.from + mark.offset));
    } else {
      parts.length = mark.part + 1;
      parts[mark.part] = (parts[mark.part] ?? '').slice(0, mark.offset);
    }
    this.from = at;
  }

  /** A `<`: what is being read waits, and a tag starts. */
  private open(i: number): number {
    const tag = this.tag;
    if (tag?.attribute.phase === TAG_NAME && !tag.end && BLOCKED.test(tag.name)) {
      return this.remove(tag, i);
    }
    this.flush(i);
    this.waiting.push({ tag, attribute: tag ? tag.attribute : this.text, at: this.parts.length });
    this.tag = {
      lt: this.parts.length,
      raw: true,
      end: false,
      name: '',
      attribute: attribute(HEAD),
    };
    this.parts.push('<');
    this.from = i + 1;
    return i + 1;
  }

  /** Goes back to what was being read before the tag that has just been removed. */
  private resume(): void {
    const waiting = this.waiting.pop();
    this.tag = waiting?.tag ?? null;
    if (!this.tag) this.text = waiting?.attribute ?? attribute(BEFORE_NAME);
  }

  /**
   * A tag after what waits has stayed, so what waits is text: a tag is written so that a browser
   * reads it as text, and an unquoted value ends where the tag starts.
   */
  private settle(): void {
    const { parts } = this;
    const floor = this.sheet ? this.sheet.depth : 0;
    while (this.waiting.length > floor) {
      const waiting = this.waiting.pop();
      if (!waiting) break;
      const { tag, attribute: at } = waiting;
      if (at.phase === UNQUOTED) {
        const value = (parts[at.value.part] ?? '').slice(at.value.offset);
        if (this.drops(at, value + parts.slice(at.value.part + 1, waiting.at).join(''))) {
          parts[at.start.part] = (parts[at.start.part] ?? '').slice(0, at.start.offset);
          parts.fill('', at.start.part + 1, waiting.at);
        }
      }
      if (tag) parts[tag.lt] = '&lt;';
    }
  }

  private tagStep(tag: Tag, i: number, c: number): number {
    const at = tag.attribute;
    if (at.phase === HEAD) {
      if (WHITE.test(this.input[i] ?? '')) {
        tag.raw = false;
        return i + 1;
      }
      if (c === SLASH && !tag.end) {
        tag.end = true;
        return i + 1;
      }
      if (isLetter(c)) {
        at.phase = TAG_NAME;
        tag.name = this.input[i] ?? '';
        return i + 1;
      }
      return this.asText(tag, i);
    }
    if (at.phase === TAG_NAME) {
      if (!isSpace(c) && c !== SLASH && c !== GT) {
        if (tag.name.length < NAME_LIMIT) tag.name += this.input[i] ?? '';
        return i + 1;
      }
      if (!tag.end && BLOCKED.test(tag.name)) return this.remove(tag, i);
      at.phase = BEFORE_NAME;
      return i;
    }
    if (c === GT && at.phase === BEFORE_NAME) return this.close(tag, i + 1);
    return this.attributeStep(at, i, c);
  }

  /** A `<` that starts no tag, or a tag that never ends, is text. */
  private asText(tag: Tag, i: number): number {
    this.parts[tag.lt] = '&lt;';
    this.tag = null;
    this.text = attribute(BEFORE_NAME);
    this.settle();
    return i;
  }

  /** Removes a blocked element whose name ends at `i`. */
  private remove(tag: Tag, i: number): number {
    const word = (BLOCKED.exec(tag.name)?.[0] ?? '').toLowerCase();
    let end = this.input.length;
    BLOCKED_END.lastIndex = i;
    for (let m = BLOCKED_END.exec(this.input); m; m = BLOCKED_END.exec(this.input)) {
      if (m[1] === undefined || m[1].toLowerCase() === word) {
        end = m.index + m[0].length;
        break;
      }
    }
    this.cut({ part: tag.lt, offset: 0 }, end);
    this.resume();
    return end;
  }

  /** A tag that has been read to its `>` (at `end` - 1) stays. */
  private close(tag: Tag, end: number): number {
    this.tag = null;
    this.text = attribute(BEFORE_NAME);
    if (!tag.raw) this.parts[tag.lt] = '&lt;';
    let { sheet } = this;
    if (!tag.end && STYLE.test(tag.name) && sheet === null) {
      // Whatever waits keeps waiting: the sheet may still be dropped.
      sheet = { start: { part: tag.lt, offset: 0 }, depth: this.waiting.length, open: 1, tags: [] };
      this.sheet = sheet;
      this.inSheet(sheet, tag, end);
      return end;
    }
    this.settle();
    if (sheet !== null) {
      if (!tag.end && STYLE.test(tag.name)) sheet.open += 1;
      this.inSheet(sheet, tag, end);
    }
    // The sheet checked here is never shorter than the one a browser reads. Only a closing tag
    // that a browser also reads as one ends it, and a style element inside an SVG one is an
    // element of its own, so the outer one ends at the second closing tag.
    if (tag.end && tag.raw && sheet !== null && tag.name.toLowerCase() === 'style') {
      sheet.open -= 1;
      if (sheet.open === 0) this.closeSheet(end);
    }
    return end;
  }

  /** Notes where a tag that a browser reads as one is, inside a sheet. */
  private inSheet(sheet: { tags: number[] }, tag: Tag, end: number): void {
    if (!tag.raw) return;
    this.flush(end);
    sheet.tags.push(tag.lt, this.parts.length);
  }

  /**
   * A sheet goes if it fetches something, read as it stands (a browser reads it so as raw text,
   * in HTML) or as its text alone (as a browser reads it in SVG: the text on either side of a
   * tag in it is one, so `u<g/>rl(` is a `url(`).
   */
  private closeSheet(end: number): void {
    const { sheet, parts } = this;
    if (sheet === null) return;
    this.sheet = null;
    this.flush(end);
    let text = '';
    let from = sheet.start.part;
    for (let k = 0; k + 1 < sheet.tags.length; k += 2) {
      text += parts.slice(from, sheet.tags[k]).join('');
      from = sheet.tags[k + 1] ?? from;
    }
    text += parts.slice(from).join('');
    if (CSS_FETCH.test(text) || CSS_FETCH.test(this.since(sheet.start, end))) {
      this.cut(sheet.start, end);
      this.resume();
    } else {
      this.settle();
    }
  }

  private attributeStep(at: Attribute, i: number, c: number): number {
    switch (at.phase) {
      case BEFORE_NAME:
        if (isSpace(c) || c === SLASH || c === GT) return i + 1;
        at.phase = ATTR_NAME;
        at.start = this.mark(i);
        at.name = '';
        at.length = 0;
        at.handler = true;
        this.nameStep(at, i, c);
        return i + 1;
      case ATTR_NAME:
        if (isSpace(c)) {
          at.phase = AFTER_NAME;
          return i + 1;
        }
        if (c === SLASH || c === GT) return this.valueless(at, i);
        if (c === EQUALS) {
          at.phase = BEFORE_VALUE;
          return i + 1;
        }
        this.nameStep(at, i, c);
        return i + 1;
      case AFTER_NAME:
        if (isSpace(c)) return i + 1;
        if (c === EQUALS) {
          at.phase = BEFORE_VALUE;
          return i + 1;
        }
        return this.valueless(at, i);
      case BEFORE_VALUE:
        if (isSpace(c)) return i + 1;
        if (c === GT) return this.decide(at, i, '');
        if (c === 0x22 || c === 0x27) {
          at.phase = QUOTED;
          at.quote = c;
          at.value = this.mark(i + 1);
          return i + 1;
        }
        at.phase = UNQUOTED;
        at.value = this.mark(i);
        return i + 1;
      case QUOTED:
        return c === at.quote ? this.decide(at, i + 1, this.since(at.value, i)) : i + 1;
      default:
        return isSpace(c) || c === GT ? this.decide(at, i, this.since(at.value, i)) : i + 1;
    }
  }

  private nameStep(at: Attribute, i: number, c: number): void {
    const n = at.length;
    at.length = n + 1;
    if (n < NAME_LIMIT) at.name += this.input[i] ?? '';
    const l = c | 0x20;
    at.handler &&= n === 0 ? l === 0x6f : n === 1 ? l === 0x6e : isLetter(c);
  }

  /**
   * An attribute without a value, which ends at `end`, is judged as one with an empty value: a
   * handler (which would run nothing) or a link (to the page itself) goes even so. In text it is
   * only a word, such as `only`.
   */
  private valueless(at: Attribute, end: number): number {
    at.phase = BEFORE_NAME;
    if (this.tag?.attribute === at && this.drops(at, '')) this.cut(at.start, end);
    return end;
  }

  /** An attribute with a value, which ends at `end`: it goes if it runs, links or fetches. */
  private decide(at: Attribute, end: number, value: string): number {
    at.phase = BEFORE_NAME;
    if (this.drops(at, value)) this.cut(at.start, end);
    return end;
  }

  private drops(at: Attribute, value: string): boolean {
    const handler = at.handler && at.length > 2;
    const link = at.length === at.name.length && LINK.test(at.name) && !value.startsWith('#');
    return handler || link || CSS_FETCH.test(value);
  }

  private finish(): void {
    const end = this.input.length;
    for (;;) {
      const tag = this.tag;
      if (tag) {
        if (tag.attribute.phase === TAG_NAME && !tag.end && BLOCKED.test(tag.name)) {
          this.remove(tag, end);
          continue;
        }
        this.asText(tag, end);
      }
      if (this.text.phase === UNQUOTED)
        this.decide(this.text, end, this.since(this.text.value, end));
      // An unclosed sheet runs to the end.
      if (this.sheet === null) return;
      this.closeSheet(end);
    }
  }
}

/**
 * The SVG without scripts, event handlers, external links, CSS that fetches something and embedded
 * foreign content.
 */
export function sanitiseSvg(svg: string): string {
  return new Reader(svg).read();
}
