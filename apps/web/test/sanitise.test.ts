import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layoutOptions } from '../src/views/score/engrave-core';
import { sanitiseSvg } from '../src/views/score/sanitise';
import { createToolkit } from '../src/views/score/verovio';

describe('sanitiseSvg', () => {
  it('keeps ordinary engraved SVG as it is', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg"><g class="note" id="n1"><use xlink:href="#E0A4"/><text>Für Elise</text></g></svg>';
    expect(sanitiseSvg(svg)).toBe(svg);
  });

  it('removes scripts, event handlers and script URLs', () => {
    const dirty =
      '<svg onload="alert(1)"><script>alert(2)</script><g onclick=\'x()\'><a href="javascript:alert(3)">t</a><use xlink:href="data:text/html,x"/></g></svg>';
    const clean = sanitiseSvg(dirty);
    expect(clean).not.toMatch(/script|onload|onclick|javascript:|data:text/i);
    expect(clean).toContain('<svg');
  });

  it('removes foreign content and cannot be rebuilt from split tags', () => {
    expect(sanitiseSvg('<svg><foreignObject><iframe src="x"></iframe></foreignObject></svg>')).toBe(
      '<svg></svg>',
    );
    expect(
      sanitiseSvg('<svg><scr<script></script>ipt>alert(1)</scr<script></script>ipt></svg>'),
    ).not.toMatch(/<script/i);
  });

  it('leaves nothing blocked behind deeply nested constructions', () => {
    // Removing the inner element or attribute rebuilds the outer one, one layer per pass. A loop
    // with a fixed pass count left the outer layers standing (CodeQL js/incomplete-multi-character-
    // sanitization).
    const layers = 20;
    let element = '<script></script>';
    for (let i = 0; i < layers; i += 1) {
      element = `<scr${element}ipt></script>`;
    }
    expect(sanitiseSvg(`<svg>${element}</svg>`)).toBe('<svg></svg>');
  });

  it('leaves exactly what it would have left had a removed element never been there', () => {
    // Removing an element joins the text on either side; whatever the join spells is judged as a
    // whole, wherever the element was (inside a tag name, an attribute name or value, a closing
    // tag, a style sheet or text). Inside a quoted value it is part of the value instead.
    const pages = [
      '<svg onload="x()"><g/></svg>',
      '<svg/onload=alert(1)></svg>',
      '<svg><g id="a"onfocus="x()" class="b"/></svg>',
      '<svg><a href=javascript:alert(1)>t</a><use xlink:href="#E0A4"/></svg>',
      '<svg><a href="#x" xlink:href="javascript:x()">t</a></svg>',
      '<svg><g mask=url(https://example.org/m) fill="url(#p)"/></svg>',
      '<svg><g style=fill:u\\72l(https://example.org/a) /></svg>',
      '<svg><style type="text/css">@import url(https://example.org/a.css);</style><g/></svg>',
      '<svg><text><tspan>x a=C:\\x</tspan><tspan>y b="u\\72l(</tspan></text></svg>',
    ];
    const removed = [
      '<script></script>',
      '<set/>',
      '<animate a="1"></animate>',
      '<style>@import "a.css";</style>',
      '< SCRIPT a="b">x()</script >',
    ];
    for (const svg of pages) {
      const clean = sanitiseSvg(svg);
      for (let at = 1; at < svg.length; at += 1) {
        // Inside a quoted value, which these pages only have in tags.
        if ((svg.slice(0, at).match(/"/g) ?? []).length % 2 === 1 && !svg.includes('<tspan>')) {
          continue;
        }
        for (const element of removed) {
          // A style sheet inside another one is part of it.
          if (svg.includes('<style') && element.startsWith('<style')) continue;
          const dirty = svg.slice(0, at) + element + svg.slice(at);
          expect(sanitiseSvg(dirty), dirty).toBe(clean);
        }
      }
    }
  });

  it('joins what is left around a removed element, inside and outside tags', () => {
    const cases: [string, string][] = [
      ['<svg><g on<script></script>load="x()"/></svg>', '<svg><g /></svg>'],
      ['<svg><g x<set/>link:h<set/>ref="https://example.org/"/></svg>', '<svg><g /></svg>'],
      [
        '<svg><g fill="red"/><<script></script>script>x()</script></svg>',
        '<svg><g fill="red"/></svg>',
      ],
      // A style sheet whose fetch is spelt only once something inside it is removed.
      [
        '<svg><style>u<script></script>rl(https://example.org/a)</style><g/></svg>',
        '<svg><g/></svg>',
      ],
    ];
    for (const [dirty, clean] of cases) expect(sanitiseSvg(dirty), dirty).toBe(clean);
  });

  it('writes every < that starts no kept tag as text, so a browser reads tags where it does', () => {
    const cases: [string, string][] = [
      // Inside a quoted value: part of the value, as a browser reads it.
      [
        '<svg><g a="x<script>y()</script>"/></svg>',
        '<svg><g a="x&lt;script>y()&lt;/script>"/></svg>',
      ],
      // A tag that another tag cuts short is text, and the other tag is read on its own.
      [
        '<svg><g fill="red"<path onload="x()" d="M0 0"/></svg>',
        '<svg>&lt;g fill="red"<path  d="M0 0"/></svg>',
      ],
      // A browser reads these as text.
      [
        '<svg>< g onload=x()>a < b<!-- c --><?x?></svg>',
        '<svg>&lt; g >a &lt; b&lt;!-- c -->&lt;?x?></svg>',
      ],
      ['<svg><g a="never closed', '<svg>&lt;g a="never closed'],
    ];
    for (const [dirty, clean] of cases) expect(sanitiseSvg(dirty), dirty).toBe(clean);
    // A no-break space is not white space to a browser, so the quote after it starts no value
    // and the handler is an attribute of its own.
    expect(sanitiseSvg('<svg><g a=\u00a0"x onload=alert(1) y"/></svg>')).not.toMatch(/onload/);
  });

  it('checks a style sheet as far as a browser reads it', () => {
    const fetch = '@import url(https://example.org/a.css);';
    for (const sheet of [
      // Not a closing tag to a browser.
      `<style>a< / style>${fetch}</style>`,
      `<style>a</style<g>${fetch}</style>`,
      // A style element inside an SVG one is an element of its own.
      `<style><style></style>${fetch}</style>`,
      // Text on either side of a tag is one text, and a closing tag that closes nothing is no
      // tag at all.
      '<style>u<g/>rl(https://example.org/a)</style>',
      '<style>@imp</script>ort "a.css";</style>',
    ]) {
      expect(sanitiseSvg(`<svg>${sheet}<g/></svg>`), sheet).toBe('<svg><g/></svg>');
    }
    // Sheets one after the other are checked one by one.
    expect(sanitiseSvg(`<svg><style>g{}</style><style>${fetch}</style></svg>`)).toBe(
      '<svg><style>g{}</style></svg>',
    );
  });

  it('removes handlers and links behind other separators and spellings', () => {
    const dirty = [
      '<svg/onload=alert(1)></svg>',
      '<svg a="b"onload=alert(1)></svg>',
      "<svg a='b'ONLOAD = 'alert(1)'></svg>",
      '<svg><a href=javascript:alert(1)>t</a></svg>',
      '<svg><a href="java&#x73;cript:alert(1)">t</a></svg>',
      '<svg><a HREF="https://example.org/">t</a></svg>',
      "<svg><a xlink:href='vbscript:x'>t</a></svg>",
      '<svg><set attributeName="href" to="javascript:alert(1)"/></svg>',
      '<svg><animate attributeName="href" values="javascript:alert(1)"></animate></svg>',
    ];
    for (const svg of dirty) {
      expect(sanitiseSvg(svg), svg).not.toMatch(
        /\son[a-z]+\s*=|[/"']on[a-z]+\s*=|href|<set|<animate/i,
      );
    }
    // Links inside the drawing stay.
    const inner = '<svg><use xlink:href="#E0A4"/><use href=\'#x\'/></svg>';
    expect(sanitiseSvg(inner)).toBe(inner);
  });

  it('removes every element that runs code, embeds a page or loads something, in each form', () => {
    const blocked = [
      'script',
      'foreignObject',
      'iframe',
      'object',
      'embed',
      'link',
      'meta',
      'base',
      'audio',
      'video',
      'set',
      'animate',
      'animateMotion',
      'animateTransform',
    ];
    for (const name of blocked) {
      for (const variant of [name, name.toUpperCase()]) {
        for (const element of [
          `<${variant} a="1"></${variant}>`,
          `<${variant} a="1">inside</${variant} >`,
          `<${variant} a="1"/>`,
          `< ${variant}/>`,
          `<${variant} a="1">never closed`,
        ]) {
          expect(sanitiseSvg(`<svg>${element}</svg>`), element).toBe(
            element.includes('never closed') ? '<svg>' : '<svg></svg>',
          );
        }
      }
    }
  });

  it('removes every event handler, whatever its case or spacing, and keeps the rest', () => {
    const cases: [string, string][] = [
      ['<svg onload="x()"></svg>', '<svg ></svg>'],
      ['<svg OnLoAd="x()"></svg>', '<svg ></svg>'],
      ['<svg ONCLICK=x()></svg>', '<svg ></svg>'],
      ['<svg\nonload\n=\n"x()"></svg>', '<svg\n></svg>'],
      ["<svg\tonmouseover = 'x()'></svg>", '<svg\t></svg>'],
      ['<svg><g id="a"onfocus="x()" class="b"/></svg>', '<svg><g id="a" class="b"/></svg>'],
      ['<svg/onerror=x()>', '<svg/>'],
      // Names that only start like a handler, or hold one in their value, are not handlers.
      [
        '<svg><g data-onload="1" class="onclick"/></svg>',
        '<svg><g data-onload="1" class="onclick"/></svg>',
      ],
    ];
    for (const [dirty, clean] of cases) expect(sanitiseSvg(dirty), dirty).toBe(clean);
  });

  it('removes every link that leaves the drawing, however the address is spelt', () => {
    const links = [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      ' javascript:alert(1)',
      '\tjavascript:alert(1)',
      'java&#x73;cript:alert(1)',
      '&#106;avascript:alert(1)',
      'javascript&colon;alert(1)',
      'data:image/svg+xml,<svg onload=alert(1)>',
      'data:text/html;base64,PHNjcmlwdD4=',
      'https://example.org/track.png',
      '//example.org/x.svg#a',
      // A browser trims the space, so this one stays inside, but the rule is strict on purpose:
      // only a value that starts with # is kept, and Verovio writes nothing else.
      ' #inside-after-a-space',
    ];
    for (const url of links) {
      for (const attribute of ['href', 'xlink:href', 'HREF', 'XLINK:HREF']) {
        for (const [q, end] of [
          ['"', '"'],
          ["'", "'"],
          ['', ' '],
        ]) {
          if (q === '' && /\s|>/.test(url)) continue;
          const dirty = `<svg><a ${attribute} = ${q}${url}${end}>t</a></svg>`;
          expect(sanitiseSvg(dirty), dirty).not.toMatch(/href/i);
        }
      }
    }
    // A link inside the drawing next to one that leaves it: only the inside one stays.
    expect(sanitiseSvg('<svg><a href="#x" xlink:href="javascript:x()">t</a></svg>')).toBe(
      '<svg><a href="#x" >t</a></svg>',
    );
  });

  it('removes style sheets that import or load something, however they are spelt', () => {
    const sheets = [
      '@import url(https://example.org/a.css);',
      '@import "https://example.org/a.css";',
      '@IMPORT "a.css";',
      'g { fill: url(https://example.org/p.svg#p) }',
      "g { fill: URL( 'https://example.org/p.svg#p' ) }",
      'g { background: image-set("https://example.org/a.png" 1x) }',
      '@font-face { font-family: X; src: url(https://example.org/x.woff2) }',
      // CSS escapes and character references spell the same words in ways a pattern cannot see.
      'g { fill: u\\72l(https://example.org/p) }',
      '@\\69mport "a.css";',
      'g { fill: u&#114;l(https://example.org/p) }',
    ];
    for (const css of sheets) {
      const dirty = `<svg><style type="text/css">${css}</style><g/></svg>`;
      expect(sanitiseSvg(dirty), css).toBe('<svg><g/></svg>');
    }
    // An unclosed one is removed to the end.
    expect(sanitiseSvg('<svg><style>@import "a.css";<g/></svg>')).toBe('<svg>');
  });

  it('removes attributes that load something through CSS, and keeps links inside the drawing', () => {
    const cases: [string, string][] = [
      // The separator before a removed attribute stays, as for handlers and links.
      ['<svg><g style="fill:url(https://example.org/a)"/></svg>', '<svg><g /></svg>'],
      ['<svg><g fill="url(https://example.org/p.svg#p)"/></svg>', '<svg><g /></svg>'],
      ["<svg><g filter='URL(//example.org/f.svg#f)'/></svg>", '<svg><g /></svg>'],
      ['<svg><g mask=url(https://example.org/m) /></svg>', '<svg><g  /></svg>'],
      [
        '<svg><g a="b"cursor="url(https://example.org/c.cur),auto"/></svg>',
        '<svg><g a="b"/></svg>',
      ],
      ['<svg><g style="fill:u\\72l(https://example.org/a)"/></svg>', '<svg><g /></svg>'],
      ['<svg><g fill="u&#114;l&#40;https://example.org/a)"/></svg>', '<svg><g /></svg>'],
      // Inside the drawing, or in the data itself: nothing is fetched.
      [
        '<svg><g fill="url(#grad)" clip-path="url( \'#c\' )"/></svg>',
        '<svg><g fill="url(#grad)" clip-path="url( \'#c\' )"/></svg>',
      ],
      [
        '<svg><g id="urlgnd3" transform="scale(1,-1)"/></svg>',
        '<svg><g id="urlgnd3" transform="scale(1,-1)"/></svg>',
      ],
    ];
    for (const [dirty, clean] of cases) expect(sanitiseSvg(dirty), dirty).toBe(clean);
  });

  it('removes a fetching attribute whose value holds a > (Verovio does not escape it)', () => {
    const out = sanitiseSvg(
      '<svg><g fill="url(http://evil.example/?a>b#p)" color=\'url(//evil.example/x>y)\'><path d="M0 0"/></g></svg>',
    );
    expect(out).not.toMatch(/evil\.example/);
    expect(out).toContain('<path d="M0 0"/>');
  });

  it('removes image() and image-set() whatever address comes first', () => {
    const out = sanitiseSvg(
      "<svg><g style=\"background: image-set('data:x' 1x, 'http://evil.example/a.png' 2x)\"/>" +
        '<g style="background: image(\'#a\', url(http://evil.example/b.png))"/></svg>',
    );
    expect(out).not.toMatch(/evil\.example/);
  });

  it('keeps text from the user’s file that only looks like CSS or an attribute, and every tag', () => {
    // Verovio escapes text with these five references and writes quotes in text as they are.
    const text = [
      '<tspan>Rock &amp; Roll</tspan>',
      '<tspan>P a=b&amp;c</tspan>',
      '<tspan>x=&quot;1 &lt; 2&quot; &gt; y</tspan>',
      "<tspan>it's x='1 &amp; 2'</tspan>",
      '<tspan>C:\\Music url(https://example.org)</tspan>',
    ].join('');
    const svg = `<svg><text>${text}</text></svg>`;
    expect(sanitiseSvg(svg)).toBe(svg);
    // Text shaped like an attribute that fetches loses those words, never a tag, and an opening
    // quote in text does not reach into the next tag's attributes.
    expect(
      sanitiseSvg(
        '<svg><text><tspan>x a=C:\\x</tspan><tspan>y b="u\\72l(</tspan><tspan font-size="405px">z</tspan></text></svg>',
      ),
    ).toBe(
      '<svg><text><tspan>x </tspan><tspan>y b="u\\72l(</tspan><tspan font-size="405px">z</tspan></text></svg>',
    );
  });

  it('leaves Verovio’s own pages exactly as they are, music font and style sheet included', async () => {
    for (const slug of ['minuet-in-g', 'fur-elise-complete']) {
      const text = readFileSync(
        new URL(`../../../catalogue/pieces/${slug}/score.musicxml`, import.meta.url),
        'utf8',
      );
      const tk = await createToolkit({ kind: 'musicxml', text, transpose: 0 }, {});
      for (const mode of ['page', 'scroll'] as const) {
        tk.setOptions(layoutOptions(700, 500, mode));
        tk.redoLayout();
        for (let page = 1; page <= tk.getPageCount(); page += 1) {
          const svg = tk.renderToSVG(page);
          // The page carries what the checks above look for, so keeping it whole means something.
          if (page === 1) expect(svg).toMatch(/<style[^>]*>@font-face[^<]*url\(data:/);
          expect(sanitiseSvg(svg) === svg, `${slug} ${mode} page ${page}`).toBe(true);
        }
      }
    }
  }, 60_000);

  it('is fast on long runs of white space, quotes and unclosed elements', () => {
    const t0 = performance.now();
    sanitiseSvg(`<svg${' '.repeat(200_000)}>`);
    sanitiseSvg(`<svg ${'a="'.repeat(50_000)}>`);
    sanitiseSvg(`<svg>${'<style>'.repeat(20_000)}`);
    sanitiseSvg(`<svg><g ${'a=b '.repeat(50_000)}/>`);
    // Both took seconds with a lazy search for url( from every separator or every url(.
    sanitiseSvg(`<svg><g ${'/a='.repeat(50_000)}/>`);
    sanitiseSvg(`<svg><g fill="${'url('.repeat(50_000)}`);
    // Tags cut short by others, removed elements between parts of one tag or one quoted text,
    // style sheets.
    sanitiseSvg(`<svg>${'<a '.repeat(50_000)}<g/>`);
    sanitiseSvg(`<svg>${'<a'.repeat(20_000)}${'<script></script>'.repeat(20_000)}`);
    sanitiseSvg(`<svg><text>a="${'x<script></script>'.repeat(20_000)}"</text>`);
    sanitiseSvg(`<svg>${'<style>x</style>'.repeat(20_000)}`);
    let element = '<script></script>';
    for (let i = 0; i < 5000; i += 1) element = `<scr${element}ipt></script>`;
    expect(sanitiseSvg(`<svg>${element}</svg>`)).toBe('<svg></svg>');
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  // Text from the user's file in which every removal rebuilds the next attribute, one layer at a
  // time. Sanitising to a fixed point over the whole page took one pass per layer, each over the
  // whole page with its music font: seconds for a title of a few kilobytes.
  const quotedChain = (k: number): string => ' b="'.repeat(k) + '\\"'.repeat(k);
  const handlerChain = (k: number): string => ' ona'.repeat(k) + ' onb=1' + ' =v'.repeat(k);
  const page = (text: string): string =>
    `<svg><style>@font-face{src:url(data:font/woff2;base64,${'A/b+'.repeat(40_000)})}</style>` +
    `<text><tspan>${text}</tspan></text></svg>`;

  it('is fast on text crafted so that each removal rebuilds the next attribute', () => {
    for (const chain of [quotedChain, handlerChain]) {
      const t0 = performance.now();
      sanitiseSvg(page(chain(4000)));
      expect(performance.now() - t0, chain.name).toBeLessThan(300);
    }
  });

  it('takes time in proportion to the length of crafted text', () => {
    const input = (k: number): string =>
      `<svg><text><tspan>${quotedChain(k)}</tspan><tspan>${handlerChain(k)}</tspan></text></svg>`;
    const time = (svg: string): number => {
      const t0 = performance.now();
      for (let repeat = 0; repeat < 10; repeat += 1) sanitiseSvg(svg);
      return performance.now() - t0;
    };
    const [small, large] = [input(2000), input(8000)];
    time(large);
    // The fastest of runs taken in turn, so that a busy machine slows both alike.
    let [fastSmall, fastLarge] = [Infinity, Infinity];
    for (let run = 0; run < 7; run += 1) {
      fastSmall = Math.min(fastSmall, time(small));
      fastLarge = Math.min(fastLarge, time(large));
    }
    // Four times the text: about four times the time, where a pass per layer takes sixteen. The
    // limit sits between them with room for a busy machine (8.5 seen under load).
    expect(fastLarge / fastSmall).toBeLessThan(10);
  });
});
