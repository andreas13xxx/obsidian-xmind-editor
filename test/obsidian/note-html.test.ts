// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { noteHtmlToPlain, plainToNoteHtml, sanitizeNoteHtml } from '../../src/features/note-html';

describe('note html', () => {
  it('drops scripts, styles, attributes and unknown tags but keeps text', () => {
    const out = sanitizeNoteHtml('<b onclick="x()">hi</b><script>alert(1)</script><img src=x onerror=y><a href="javascript:z">link</a><style>p{}</style>', document);
    expect(out).toBe('<b>hi</b>link');
  });

  it('round trips plain text through html', () => {
    const text = 'one\n\nthree <&>';
    const html = plainToNoteHtml(text, document);
    expect(noteHtmlToPlain(html, document)).toBe(text);
  });

  it('renders lists as dashes', () => {
    expect(noteHtmlToPlain('<div>x</div><ul><li>a</li><li>b</li></ul>', document)).toBe('x\n- a\n- b');
  });
});
