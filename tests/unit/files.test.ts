import { expect, it } from 'vitest';
import { detectType, isDocumentKind, labelFor } from '@/domain/files';

const bytes = (hex: string, text = '') =>
  new Uint8Array(Buffer.concat([Buffer.from(hex, 'hex'), Buffer.from(text)]));
const OLE = 'd0cf11e0a1b11ae1';

it.each([
  [bytes('ffd8ffe0'), 'a.pdf', 'jpg'],
  [bytes('89504e470d0a1a0a'), 'a', 'jpg'],
  [bytes('52494646000000005745425056'), 'a.webp', 'jpg'],
  [bytes('52494646000000004156492000'), 'a.webp', undefined],
  [bytes('', '%PDF-1.7'), 'a.jpg', 'pdf'],
  [bytes('504b0304'), 'Report.DOCX', 'docx'],
  [bytes('504b0304'), 'a.xlsx', 'xlsx'],
  [bytes('504b0304'), 'a.zip', undefined],
  [bytes(OLE), 'a.doc', 'doc'],
  [bytes(OLE), 'a.xls', 'xls'],
  [bytes(OLE), 'a.msg', 'msg'],
  [bytes(OLE), 'a.docx', undefined],
  [bytes('', 'From: a@b.example'), 'a.eml', 'eml'],
  [bytes('', '<svg onload="x">'), 'a.svg', undefined],
  [bytes('', '<html>'), 'a.html', undefined],
  [bytes('4d5a00'), 'a.eml', undefined],
  [bytes(''), 'a.eml', undefined],
])('looks at the content, not only the name: %#, %s', (content, name, type) => {
  expect(detectType(content, name)).toBe(type);
});

it('knows the kinds of documents', () => {
  expect(isDocumentKind('sample_report')).toBe(true);
  for (const kind of ['photo', 'toString', undefined, 3]) expect(isDocumentKind(kind)).toBe(false);
  expect([labelFor('photo'), labelFor('final_report')]).toEqual([
    'Photo',
    'Final inspection report',
  ]);
});
