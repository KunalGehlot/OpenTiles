// The engraver turns text from the user's own file (title, composer, lyrics, marks) into SVG that
// is inserted into the page. Verovio escapes that text, and the Content-Security-Policy forbids
// inline scripts, so this is a second layer: it removes anything in the SVG that could run code or
// load something. Pure string work, so it is unit-tested in Node.

const BLOCKED_ELEMENTS =
  /<\s*(script|foreignObject|iframe|object|embed|link|meta|base|audio|video|set|animate\w*)\b[\s\S]*?(?:<\s*\/\s*\1\s*>|\/\s*>|$)/gi;
// A browser starts a new attribute after white space, after `/` (`<svg/onload=x>`) and straight
// after a closing quote (`a="b"onload=x`), so all of those count as the separator. The separator is
// kept, which also keeps the attribute before it intact. One character, not `\s+`, so a long run of
// white space cannot make the match slow.
const EVENT_HANDLERS = /([\s/"'])on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
// Engraved SVG only links inside itself (`<use xlink:href="#E0A4"/>`), so every link that does not
// start with `#` goes. That is stricter than listing script schemes, which spelling tricks such as
// `java&#x73;cript:` get past.
const EXTERNAL_LINKS =
  /([\s/"'])(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*'|(?!["'#])[^\s>]+)/gi;

// CSS that fetches something: a url() or src() whose address is not inside the drawing (`#id`)
// or the data itself (`data:`; Verovio embeds its music font that way), any image() or
// image-set() (they list several addresses, so the first one says nothing of the rest), an
// @import, or a CSS escape or character reference, which can spell any of these (`u\72l(`,
// `u&#114;l(`) in ways a pattern cannot follow. Verovio writes none of them; the five references
// it escapes text with (`&amp;` and so on) spell nothing CSS reads, so text keeps them.
const FETCHES = String.raw`\\|&(?!(?:amp|lt|gt|quot|apos);)|@import|\bimage(?:-set)?\s*\(|\b(?:url|src)\s*\((?![\s'"]*(?:#|data:))`;
const CSS_FETCH = new RegExp(FETCHES, 'i');
// A style sheet is dropped whole when it fetches something; an unclosed one runs to the end.
const STYLE_SHEETS = /<\s*style\b[^>]*>[\s\S]*?(?:<\s*\/\s*style\s*>|$)/gi;
// Any attribute can hold CSS (style, fill, filter, mask, cursor, ...), so an attribute whose value
// fetches something goes, whatever its name. Verovio writes every attribute quoted and escapes `<`
// (not `>`) in values and text, so no value runs over `<`: these patterns then never reach past a
// tag into the next one, and text that merely looks like an attribute (`a=b` in a title) cannot
// take a closing tag with it. A quoted value may hold `>`, so it is read up to its closing quote. Quoted values: only such attributes match, so a kept attribute never uses
// up the quote that separates the next one; the lookahead finds the closing quote first, so an
// unclosed value fails at once instead of being searched from every `url(`.
const NAME_IS = String.raw`([\s/"'])[a-z][\w:.-]*\s*=\s*`;
const FETCHING_QUOTED = new RegExp(
  String.raw`${NAME_IS}(?:"(?=[^"<]*")[^"<]*?(?:${FETCHES})[^"<]*"|'(?=[^'<]*')[^'<]*?(?:${FETCHES})[^'<]*')`,
  'gi',
);
// Unquoted values are judged whole: a lazy search for a fetch from every separator inside one long
// value would be quadratic.
const UNQUOTED = new RegExp(String.raw`${NAME_IS}([^\s<>"'][^\s<>]*)`, 'gi');

/**
 * The SVG without scripts, event handlers, external links, CSS that fetches something and embedded
 * foreign content.
 */
export function sanitiseSvg(svg: string): string {
  let out = svg;
  // Run until a pass changes nothing, so nested or split tags cannot rebuild a blocked one. Every
  // replacement deletes text, so each pass that changes the string makes it shorter and the loop
  // must end. No pass count: a fixed limit would leave crafted input with a survivor.
  for (;;) {
    const next = out
      .replace(BLOCKED_ELEMENTS, '')
      .replace(EVENT_HANDLERS, '$1')
      .replace(EXTERNAL_LINKS, '$1')
      .replace(STYLE_SHEETS, (sheet) => (CSS_FETCH.test(sheet) ? '' : sheet))
      .replace(FETCHING_QUOTED, '$1')
      .replace(UNQUOTED, (attribute, separator: string, value: string) =>
        CSS_FETCH.test(value) ? separator : attribute,
      );
    if (next === out) return out;
    out = next;
  }
}
