import { isImage } from '@/components/KindTabs';
import { useMemo, type ReactNode, useEffect, useState } from 'react';
import { ToolPage } from '@/components/ToolPage';
import { DropZone } from '@/components/DropZone';
import { AssetRow } from '@/components/AssetList';
import { JobBadge, JobStatus } from '@/components/JobStatus';
import { Button, Field, Notice } from '@/components/ui';
import { assetUrl, removeAsset, removeInput, useToolInputs } from '@/session/store';
import type { SessionAsset } from '@/session/types';
import { useToolState } from '@/session/toolState';
import { cancelJob, enqueue, isActive, useJobs } from '@/jobs/queue';
import type { Job } from '@/jobs/types';
import { formatBytes, outputName } from '@/lib/format';
import { encodeExtra, encodeImage, rasterizeSvg } from '@/engines/image/client';
import { ICO_SIZES, type ExtraMime } from '@/engines/image/extra';
import { OUTPUT_MIMES } from '@/engines/image/types';
import { useEncoderSupport, useInspected, useSniffed, type InspectState } from '@/engines/image/hooks';
import { NAME_OF } from '@/tools/compress/logic';
import type { ImageMime } from '@/engines/image/sniff';
import type { EncodeResult, OutputMime } from '@/engines/image/types';
import { CONVERT_INPUTS, CONVERT_OUTPUTS, isConvertInput, mayHaveAlpha, outputCol, targetsFor, type ConvertTarget } from './matrix';
import './convert.css';

type Stored = {
  format: ConvertTarget;
  icoSize: number;
  /** 1..100, used for JPEG and WebP. */
  quality: number;
  background: string;
  selectedId: string | null;
  jobByInput: Record<string, string>;
};
const INITIAL: Stored = { format: 'image/png', icoSize: 256, quality: 92, background: '#ffffff', selectedId: null, jobByInput: {} };
const isCanvasFormat = (m: ConvertTarget): m is OutputMime => (OUTPUT_MIMES as readonly string[]).includes(m);

const details = new WeakMap<Blob, EncodeResult>();

function outputOf(job: Job | undefined): SessionAsset | undefined {
  return job?.state === 'complete' ? job.result?.assets[0] : undefined;
}

export function ImageConvert({ tabs }: { tabs?: ReactNode }) {
  const allInputs = useToolInputs('convert');
  const inputs = useMemo(() => allInputs.filter(isImage), [allInputs]);
  const [st, set] = useToolState<Stored>('convert', INITIAL);
  const sniffed = useSniffed(inputs);
  const support = useEncoderSupport();
  const jobs = useJobs('convert');
  const recognised = useMemo(() => inputs.filter((a) => isConvertInput(sniffed.get(a.id))), [inputs, sniffed]);
  const inspectable = useMemo(() => recognised.filter((a) => sniffed.get(a.id) !== 'image/svg+xml'), [recognised, sniffed]);
  const inspected = useInspected(inspectable);
  const selected = inputs.find((a) => a.id === st.selectedId) ?? inputs[0];
  const target = outputCol(st.format);

  const jobFor = (a: SessionAsset): Job | undefined => {
    const id = st.jobByInput[a.id];
    return id ? jobs.find((j) => j.id === id) : undefined;
  };

  const issueOf = (a: SessionAsset): string | undefined => {
    const m = sniffed.get(a.id);
    if (m === undefined) return undefined;
    if (m === null) {
      return 'This file is not a supported image. Convert takes JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC, TIFF and SVG.';
    }
    if (m === 'image/avif' && support && !support.avifDecodable) return 'This browser cannot decode AVIF.';
    if (!targetsFor(m).includes(st.format)) return `${NAME_OF[m]} is already ${target.label}. Choose another format.`;
    return undefined;
  };

  const runnable = inputs.filter((a) => sniffed.get(a.id) !== undefined && issueOf(a) === undefined);
  const anyAlphaInput = runnable.some((a) => {
    const m = sniffed.get(a.id);
    return !!m && mayHaveAlpha(m);
  });
  const lossy = target.lossy;
  const backgroundShown = !target.alpha && anyAlphaInput;
  const canWrite = (m: ConvertTarget) => !support || (isCanvasFormat(m) ? support.encodable[m] : m === 'image/avif' ? support.avifEncodable : true);

  const removeFromTool = (a: SessionAsset) => {
    const j = jobFor(a);
    if (j && isActive(j)) cancelJob(j.id);
    removeInput('convert', a.id);
    set({
      jobByInput: Object.fromEntries(Object.entries(st.jobByInput).filter(([k]) => k !== a.id)),
      selectedId: st.selectedId === a.id ? null : st.selectedId,
    });
  };

  const convert = () => {
    const next = { ...st.jobByInput };
    for (const a of runnable) {
      const m = sniffed.get(a.id);
      if (!m) continue;
      const prev = jobFor(a);
      if (prev && isActive(prev)) cancelJob(prev.id);
      prev?.result?.assets.forEach((x) => removeAsset(x.id));
      const mode = lossy ? { kind: 'quality' as const, quality: st.quality / 100 } : { kind: 'quality' as const };
      const format = st.format;
      const flatten = !target.alpha;
      next[a.id] = enqueue({
        toolId: 'convert',
        label: `Convert ${a.name}`,
        inputIds: [a.id],
        heavy: true,
        run: async (ctx) => {
          // SVG is drawn by the browser on the main thread first; everything else is decoded in the worker.
          const src = m === 'image/svg+xml' ? await rasterizeSvg(a.blob) : a.blob;
          const svgNote = m === 'image/svg+xml' ? ['The SVG was drawn at its own size and is now pixels: it will not stay sharp when enlarged.'] : [];
          if (isCanvasFormat(format)) {
            const res = await encodeImage(src, { mime: format, mode, background: st.background }, ctx);
            details.set(res.blob, res);
            return { outputs: [{ name: outputName(a.name, 'converted', target.ext), mime: res.mime, blob: res.blob }], warnings: [...svgNote, ...res.warnings] };
          }
          // Other formats: a lossless PNG first , then the real encoder (which flattens onto the background when the target has no transparency).
          const base = await encodeImage(src, { mime: 'image/png', mode: { kind: 'quality' } }, ctx);
          const ex = await encodeExtra(base.blob, format as ExtraMime, { quality: st.quality / 100, icoSize: st.icoSize, background: flatten ? st.background : undefined }, ctx);
          details.set(ex.blob, { ...base, blob: ex.blob, width: ex.width, height: ex.height, quality: lossy ? st.quality / 100 : null });
          const warnings = [...svgNote, ...base.warnings.filter((w) => !/quality/i.test(w)), ...ex.warnings];
          if (flatten && base.hadAlpha) warnings.push(`Transparent areas were filled with ${st.background}, because ${target.label} has no transparency here.`);
          return { outputs: [{ name: outputName(a.name, 'converted', target.ext), mime: format, blob: ex.blob }], warnings };
        },
      });
    }
    set({ jobByInput: next, selectedId: selected?.id ?? null });
  };

  const count = runnable.length;

  return (
    <ToolPage
      tabs={tabs}
      toolId="convert"
      settings={
        <div className="pk-stack">
          <h2>Conversion</h2>
          <Field label="Output format" hint={support ? 'Only formats this browser can write are listed.' : 'Checking which formats this browser can write.'}>
            {(p) => (
              <select {...p} className="pk-select" value={st.format} onChange={(e) => set({ format: e.target.value as ConvertTarget })}>
                {CONVERT_OUTPUTS.filter((o) => canWrite(o.mime)).map((o) => (
                  <option key={o.mime} value={o.mime}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {st.format === 'image/x-icon' && (
            <Field label="Icon size" hint="Icons are square. The picture is centred, never stretched or enlarged.">
              {(p) => (
                <select {...p} className="pk-select" value={st.icoSize} onChange={(e) => set({ icoSize: Number(e.target.value) })}>
                  {ICO_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s} × {s}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {lossy && (
            <Field label="Quality" hint="Higher keeps more detail and makes a larger file.">
              {(p) => (
                <div className="conv-range">
                  <input {...p} type="range" className="pk-range" min={1} max={100} value={st.quality} onChange={(e) => set({ quality: Number(e.target.value) })} />
                  <output className="mono">{st.quality}</output>
                </div>
              )}
            </Field>
          )}
          {backgroundShown && (
            <Field label="Background color" hint="Fills transparent areas, since JPEG has no transparency.">
              {(p) => <input {...p} type="color" className="conv-color" value={st.background} onChange={(e) => set({ background: e.target.value })} />}
            </Field>
          )}
          <Button variant="primary" block disabled={count === 0} onClick={convert}>
            {count > 1 ? `Convert ${count} files` : 'Convert'}
          </Button>
        </div>
      }
    >
      {inputs.length === 0 ? (
        <DropZone toolId="convert" />
      ) : (
        <>
          {selected && <Preview asset={selected} />}

          <section aria-labelledby="conv-files">
            <h2 id="conv-files">Files · {inputs.length}</h2>
            <ul className="pk-assets">
              {inputs.map((a) => {
                const m = sniffed.get(a.id);
                const issue = issueOf(a);
                return (
                  <AssetRow
                    key={a.id}
                    asset={a}
                    exclude="convert"
                    detail={issue ?? (m ? `Detected ${NAME_OF[m]}` : 'Checking format')}
                    onRemove={removeFromTool}
                    extra={
                      <Button size="sm" variant="ghost" aria-pressed={selected?.id === a.id} onClick={() => set({ selectedId: a.id })}>
                        Preview <span className="sr-only">{a.name}</span>
                      </Button>
                    }
                  />
                );
              })}
            </ul>
            <div className="conv-notes">
              {inputs.map((a) => (
                <PreConvertNotes key={a.id} asset={a} sniffed={sniffed.get(a.id)} state={inspected.get(a.id)} target={st.format} />
              ))}
            </div>
            <DropZone toolId="convert" compact multiple />
          </section>

          <section aria-labelledby="conv-results" className="conv-results">
            <h2 id="conv-results">Results</h2>
            {inputs.map((a) => {
              const job = jobFor(a);
              if (!job) return null;
              const out = outputOf(job);
              const d = out ? details.get(out.blob) : undefined;
              return (
                <article key={a.id} className="conv-result" aria-label={a.name}>
                  <div className="pk-row" style={{ justifyContent: 'space-between' }}>
                    <h3 className="conv-name">{a.name}</h3>
                    <JobBadge job={job} />
                  </div>
                  {job.state !== 'complete' && <JobStatus job={job} />}
                  {out && (
                    <>
                      <p className="mono">
                        {formatBytes(a.size)} → {formatBytes(out.size)}
                        {d ? ` · ${d.width} × ${d.height} px` : ''}
                      </p>
                      {job.result?.warnings.length ? (
                        <ul className="conv-warnings">
                          {job.result.warnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                      ) : null}
                      <ul className="pk-assets">
                        <AssetRow asset={out} exclude="convert" />
                      </ul>
                    </>
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}

      <section aria-labelledby="conv-matrix" className="conv-matrix">
        <h2 id="conv-matrix">Supported conversions</h2>
        <div className="conv-table-wrap" tabIndex={0} role="region" aria-label="Supported conversions table">
          <table className="conv-table">
            <caption className="sr-only">Input formats and the output formats each can convert to</caption>
            <thead>
              <tr>
                <th scope="col">From</th>
                {CONVERT_OUTPUTS.map((o) => (
                  <th key={o.mime} scope="col">
                    {o.label}
                  </th>
                ))}
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {CONVERT_INPUTS.map((i) => (
                <tr key={i.mime}>
                  <th scope="row">{i.label}</th>
                  {CONVERT_OUTPUTS.map((o) => (
                    <td key={o.mime}>
                      {i.mime === o.mime ? 'Same' : targetsFor(i.mime).includes(o.mime) ? (i.needsAvifDecode && support && !support.avifDecodable ? 'Not here' : 'Yes') : 'No'}
                    </td>
                  ))}
                  <td>{i.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">Other file types are on the tabs above.</p>
      </section>
    </ToolPage>
  );
}

// Decoded previews for formats the browser cannot show in an <img> (HEIC in Chrome and Firefox).
const decodedPreview = new WeakMap<Blob, Blob>();

function Preview({ asset }: { asset: SessionAsset }) {
  const [fallback, setFallback] = useState<string | null>(null);
  const [state, setState] = useState<'native' | 'decoding' | 'failed'>('native');
  useEffect(() => {
    setFallback(null);
    setState('native');
  }, [asset.id]);
  useEffect(() => {
    if (state !== 'decoding') return;
    const ctl = new AbortController();
    let url: string | null = null;
    const show = (b: Blob) => {
      url = URL.createObjectURL(b);
      setFallback(url);
    };
    const cached = decodedPreview.get(asset.blob);
    if (cached) show(cached);
    else
      encodeImage(asset.blob, { mime: 'image/jpeg', mode: { kind: 'quality', quality: 0.8 }, maxDimension: 1600 }, { signal: ctl.signal, onProgress: () => {} }).then(
        (r) => {
          decodedPreview.set(asset.blob, r.blob);
          if (!ctl.signal.aborted) show(r.blob);
        },
        () => ctl.signal.aborted || setState('failed'),
      );
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [state, asset]);
  return (
    <figure className="pk-preview conv-preview">
      {fallback ? (
        <img src={fallback} alt={`Preview of ${asset.name}`} />
      ) : state === 'native' ? (
        <img src={assetUrl(asset)} alt={`Preview of ${asset.name}`} onError={() => setState('decoding')} />
      ) : (
        <p className="muted">{state === 'decoding' ? 'Preparing a preview…' : 'No preview for this file. It may still convert.'}</p>
      )}
    </figure>
  );
}

/** Warnings shown BEFORE converting, so the user can choose a background or accept the loss. */
function PreConvertNotes({ asset, sniffed, state, target }: { asset: SessionAsset; sniffed: ImageMime | null | undefined; state: InspectState | undefined; target: ConvertTarget }) {
  if (!sniffed) return null;
  const notes: string[] = [];
  if (sniffed !== asset.mime && asset.mime !== 'application/octet-stream') notes.push(`Named like ${asset.mime.replace('image/', '').toUpperCase()}, but the content is ${NAME_OF[sniffed]}. Using ${NAME_OF[sniffed]}.`);
  if (state?.ok) {
    if (state.info.hadAlpha && !outputCol(target).alpha) notes.push(`Transparent areas will be filled with the background color, because ${outputCol(target).label} has no transparency.`);
    if (sniffed === 'image/gif') notes.push('Only the first frame of a GIF is converted. Animation is not kept.');
    else if (state.info.animated) notes.push('This image is animated. Only the first frame is converted.');
  }
  return (
    <>
      {notes.map((n) => (
        <Notice key={n} kind="warn">
          {n}
        </Notice>
      ))}
      {state && !state.ok && (
        <Notice kind="error">
          <strong>{state.error.message}</strong>
          {state.error.nextAction ? <div>{state.error.nextAction}</div> : null}
        </Notice>
      )}
    </>
  );
}
