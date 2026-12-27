/** What a file is for. Photos belong to a supplier update, all others to the order [U1, R1]. */
export const DOCUMENTS = {
  sample_report: 'Sample report',
  inline_report: 'Inline inspection report',
  final_report: 'Final inspection report',
  purchase_order: 'Purchase order',
  shipping_document: 'Shipping document',
  other: 'Other document',
} as const;
export type DocumentKind = keyof typeof DOCUMENTS;
export type FileKind = 'photo' | DocumentKind;
export const isDocumentKind = (kind: unknown): kind is DocumentKind =>
  typeof kind === 'string' && Object.hasOwn(DOCUMENTS, kind);
export const labelFor = (kind: FileKind) => (kind === 'photo' ? 'Photo' : DOCUMENTS[kind]);

export const MOST_PHOTOS = 3;
export const MAX_FILE_MB = 10;
/** For everything in one form. The server settings in next.config.ts allow a little more. */
export const MAX_FORM_MB = 30;
export const megabytes = (number: number) => number * 1024 * 1024;

export const FILE_TYPES = {
  jpg: 'image/jpeg',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  msg: 'application/vnd.ms-outlook',
  eml: 'message/rfc822',
} as const;
export type FileType = keyof typeof FILE_TYPES;

const startsWith = (bytes: Uint8Array, hex: string, at = 0) =>
  Buffer.from(bytes.subarray(at, at + hex.length / 2)).toString('hex') === hex;

/** Looks at the content, because a name can claim anything. Images of all kinds become "jpg". */
export function detectType(bytes: Uint8Array, name: string): FileType | undefined {
  const ending = name.toLowerCase().split('.').at(-1)!;
  const isWebp = startsWith(bytes, '52494646') && startsWith(bytes, '57454250', 8);
  if (startsWith(bytes, 'ffd8ff') || startsWith(bytes, '89504e470d0a1a0a') || isWebp) return 'jpg';
  if (startsWith(bytes, '255044462d')) return 'pdf';
  // Word and Excel files are packed folders. The older ones and Outlook share another format.
  if (startsWith(bytes, '504b0304')) return oneOf(ending, ['docx', 'xlsx']);
  if (startsWith(bytes, 'd0cf11e0a1b11ae1')) return oneOf(ending, ['doc', 'xls', 'msg']);
  return bytes.length > 0 && !bytes.includes(0) ? oneOf(ending, ['eml']) : undefined;
}
const oneOf = (ending: string, types: FileType[]) => types.find((type) => type === ending);
