import { describe, expect, it } from 'vitest';
import { NAV, NAV_ITEMS, TOOLS, accepts, activeNavItem, filterNav, mustTool, searchTools } from '@/registry';

const takes = (id: string, f: { mime: string }) => accepts(mustTool(id), f.mime);
const labels = (s: ReturnType<typeof filterNav>) => s.flatMap((x) => x.items.map((i) => i.label));
const search = (q: string) => filterNav(q, new Set(searchTools(q).map((t) => t.id)), null, takes);

describe('NAV', () => {
  it('lists every tool at least once, and nothing unknown', () => {
    const ids = new Set(NAV_ITEMS.map((i) => i.tool));
    expect([...ids].sort()).toEqual(TOOLS.map((t) => t.id).sort());
  });
  it('has unique labels and file-type sections first, Any file last', () => {
    expect(new Set(NAV_ITEMS.map((i) => i.label)).size).toBe(NAV_ITEMS.length);
    expect(NAV.map((s) => s.label)).toEqual(['PDF', 'Images', 'Video & audio', 'Text & data', 'Any file']);
  });
  it('a dropped PDF keeps only PDF tasks and general tasks that take it', () => {
    const l = labels(filterNav('', null, { name: 'a.pdf', mime: 'application/pdf' }, takes));
    expect(l).toContain('Compress PDF');
    expect(l).toContain('Add or remove password');
    expect(l).toContain('Zip & unzip');
    expect(l).not.toContain('Compress image');
    expect(l).not.toContain('Keep screen awake');
  });
  it('a dropped photo keeps image tasks, not PDF ones', () => {
    const l = labels(filterNav('', null, { name: 'a.jpg', mime: 'image/jpeg' }, takes));
    expect(l).toContain('Remove background');
    expect(l).toContain('Compress image');
    expect(l).not.toContain('Compress PDF');
    expect(l).not.toContain('Scan paper to PDF');
  });
  it('a dropped Word file still finds Convert', () => {
    const name = 'a.docx';
    const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    expect(labels(filterNav('', null, { name, mime }, takes))).toContain('Convert PDF or document');
  });
  it('search by label beats search by tool', () => {
    const l = labels(search('pdf'));
    expect(l).toContain('Compress PDF');
    expect(l).not.toContain('Compress image');
    expect(labels(search('passport'))).toEqual(['Passport & ID photo']);
  });
  it('highlights the entry for the open tab, else the first plain entry', () => {
    expect(activeNavItem('compress', 'pdf')?.label).toBe('Compress PDF');
    expect(activeNavItem('convert', null)?.label).toBe('Convert a file');
    expect(activeNavItem('qr-code', 'scan')?.label).toBe('Scan a QR code');
    expect(activeNavItem('ocr', null)?.label).toBe('Copy text from a scan');
    expect(activeNavItem(undefined, null)).toBeUndefined();
  });
});
