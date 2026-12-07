import { TOOLS } from './tools';

/** One sidebar entry: a task named the way people search for it, opening a tool (and optionally one of its tabs). */
export type NavItem = { tool: string; label: string; view?: string };
export type FileInfo = { name: string; mime: string };
export type NavSection = { label: string; items: NavItem[]; fits: (f: FileInfo) => boolean };

const ext = (f: FileInfo) => f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase();
const isPdf = (f: FileInfo) => f.mime === 'application/pdf' || ext(f) === 'pdf';
const DOC_EXT = ['docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'markdown', 'html', 'htm'];

/**
 * Sidebar by file type, then a general section. A tool can appear in several sections under task names
 * (Compress shows up as "Compress PDF", "Compress image" and "Compress video or audio"). Every tool appears at least once.
 * `fits` decides which sections stay visible when the sidebar is narrowed to a dropped file.
 */
export const NAV: NavSection[] = [
  {
    label: 'PDF',
    fits: (f) => isPdf(f) || DOC_EXT.includes(ext(f)),
    items: [
      { tool: 'pdf', label: 'Merge, split & reorder' },
      { tool: 'sign-pdf', label: 'Sign & fill in' },
      { tool: 'pdf-lock', label: 'Add or remove password' },
      { tool: 'compress', label: 'Compress PDF', view: 'pdf' },
      { tool: 'convert', label: 'Convert PDF or document', view: 'document' },
      { tool: 'scan', label: 'Scan paper to PDF' },
      { tool: 'ocr', label: 'Copy text from a scan' },
    ],
  },
  {
    label: 'Images',
    fits: (f) => f.mime.startsWith('image/'),
    items: [
      { tool: 'compress', label: 'Compress image', view: 'image' },
      { tool: 'resize', label: 'Resize & crop' },
      { tool: 'convert', label: 'Convert image', view: 'image' },
      { tool: 'cutout', label: 'Remove background' },
      { tool: 'redact', label: 'Blur or redact' },
      { tool: 'metadata', label: 'Remove photo metadata' },
      { tool: 'watermark', label: 'Watermark' },
      { tool: 'id-photo', label: 'Passport & ID photo' },
      { tool: 'ocr', label: 'Copy text from image' },
      { tool: 'color-palette', label: 'Pick colors' },
    ],
  },
  {
    label: 'Video & audio',
    fits: (f) => f.mime.startsWith('video/') || f.mime.startsWith('audio/'),
    items: [
      { tool: 'video', label: 'Trim & rotate video' },
      { tool: 'compress', label: 'Compress video or audio', view: 'media' },
      { tool: 'convert', label: 'Convert video or audio', view: 'media' },
      { tool: 'gif', label: 'Make a GIF' },
      { tool: 'audio-edit', label: 'Trim audio' },
      { tool: 'audio-stems', label: 'Extract audio & stems' },
      { tool: 'subtitles', label: 'Subtitles' },
      { tool: 'recorder', label: 'Record screen or voice' },
    ],
  },
  {
    label: 'Text & data',
    fits: (f) => f.mime.startsWith('text/') || ['csv', 'tsv', 'srt', 'vtt', 'json'].includes(ext(f)),
    items: [
      { tool: 'csv', label: 'Clean up a CSV' },
      { tool: 'clean-text', label: 'Clean text' },
      { tool: 'clean-links', label: 'Clean links' },
      { tool: 'qr-code', label: 'Make a QR code', view: 'make' },
      { tool: 'qr-code', label: 'Scan a QR code', view: 'scan' },
      { tool: 'dev-tools', label: 'Dev tools' },
    ],
  },
  {
    label: 'Any file',
    fits: () => true,
    items: [
      { tool: 'zip', label: 'Zip & unzip' },
      { tool: 'send-files', label: 'Send to another device' },
      { tool: 'convert', label: 'Convert a file' },
      { tool: 'keep-awake', label: 'Keep screen awake' },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV.flatMap((s) => s.items);

{
  const ids = new Set(TOOLS.map((t) => t.id));
  for (const i of NAV_ITEMS) if (!ids.has(i.tool)) throw new Error(`NAV names unknown tool: ${i.tool}`);
  const missing = [...ids].filter((id) => !NAV_ITEMS.some((i) => i.tool === id));
  if (missing.length) throw new Error(`Tools missing from NAV: ${missing.join(', ')}`);
}

/**
 * The single entry that matches the current page: the one whose tab is open, else the tool's first entry with no tab.
 * Returns undefined off tool pages.
 */
export function activeNavItem(toolId: string | undefined, view: string | null): NavItem | undefined {
  if (!toolId) return undefined;
  const mine = NAV_ITEMS.filter((i) => i.tool === toolId);
  return mine.find((i) => i.view !== undefined && i.view === view) ?? mine.find((i) => !i.view) ?? mine[0];
}

/**
 * Sections and entries left after a search and/or a dropped file.
 * Search: an entry stays when its label contains the query; otherwise every entry of a tool the search found stays,
 * unless another entry of that tool matched by label (so "pdf" keeps "Compress PDF" but not "Compress image").
 * File: only sections that fit the file, and only entries whose tool takes it.
 */
export function filterNav(
  query: string,
  hits: Set<string> | null,
  file: FileInfo | null,
  takes: (toolId: string, f: FileInfo) => boolean,
): { label: string; items: NavItem[] }[] {
  const q = query.trim().toLowerCase();
  const byLabel = new Set(q ? NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(q)) : []);
  const labelTools = new Set([...byLabel].map((i) => i.tool));
  const keep = (i: NavItem) => !q || byLabel.has(i) || (!labelTools.has(i.tool) && !!hits?.has(i.tool));
  return NAV.filter((s) => !file || s.fits(file))
    .map((s) => ({ label: s.label, items: s.items.filter((i) => keep(i) && (!file || takes(i.tool, file))) }))
    .filter((s) => s.items.length > 0);
}
