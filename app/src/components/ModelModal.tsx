/* Floating model detail modal (zoom-out open). Shows everything the reference
   viewer shows: tags, version pills, image gallery, details table, files with
   hashes, description, and embedded generation data when present. */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  fetchModel,
  fetchModels,
  formatCount,
  type CivitaiImage,
  type CivitaiModel,
} from '../lib/civitai';
import { DangerButton, GhostButton, PrimaryButton } from '../components/chrome';
import { getDirColors } from '../lib/settings';
import { accentColor } from '../lib/categories';
import { Stars, TypeBadge } from '../components/ui';

export type ModalTarget =
  | { kind: 'civitai'; modelId: number }
  | {
      kind: 'local';
      title: string;
      type: string;
      hash?: string;
      size?: string;
      path?: string;
      params?: string;
      modelId?: number;
      versionId?: number;
      updateVersionId?: number;
      updateVersionName?: string;
      /** Set for scanned library records — enables record Delete. */
      record?: { modelId: number; versionId: number };
      /** Server library row id — enables Update-metadata write-back. */
      rowId?: number;
      /** Browser-scanned folder key, used to replace its on-disk preview. */
      dirKey?: string;
      imageName?: string;
      relativePath?: string;
    };

interface QueueArg {
  id: string;
  name: string;
  detail: string;
  downloadUrl: string;
  modelId: number;
  versionId: number;
  baseModel: string;
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, iframe, img, video, audio, svg, object, embed, form').forEach((el) => el.remove());
  const blocks = new Set(['ADDRESS', 'ARTICLE', 'BLOCKQUOTE', 'DIV', 'LI', 'P', 'SECTION', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  const textOf = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    if (el.tagName === 'BR') return '\n';
    const content = [...el.childNodes].map(textOf).join('');
    return blocks.has(el.tagName) ? `\n${content}\n` : content;
  };
  return textOf(doc.body)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function shortHash(h?: string): string {
  if (!h) return '—';
  return h.length > 12 ? `${h.slice(0, 8)}…${h.slice(-6)}` : h;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

/** Civitai marks some previews as videos (mp4); those are shown as playable
    video elements rather than still images. */
function isImagePreview(img?: CivitaiImage): boolean {
  if (!img) return false;
  return !/\.(mp4|webm|mov|m4v)(\?|$)/i.test(img.url);
}

function formatSize(kb: number | null | undefined): string {
  if (kb == null) return '—';
  const gb = kb / 1024 / 1024;
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(kb / 1024).toFixed(1)} MB`;
}

/** Parse PNG tEXt/iTXt chunks for embedded prompt/workflow (ComfyUI, Auto1111). */
function parsePngText(buf: ArrayBuffer): Record<string, string> {
  const out: Record<string, string> = {};
  const dv = new DataView(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (dv.getUint8(i) !== sig[i]) return out;
  let off = 8;
  const dec = new TextDecoder('utf-8');
  const latin = new TextDecoder('latin1');
  while (off + 8 <= dv.byteLength) {
    const len = dv.getUint32(off);
    const type = String.fromCharCode(dv.getUint8(off + 4), dv.getUint8(off + 5), dv.getUint8(off + 6), dv.getUint8(off + 7));
    const data = new Uint8Array(buf, off + 8, Math.min(len, dv.byteLength - off - 8));
    if (type === 'tEXt') {
      const nul = data.indexOf(0);
      if (nul > 0) {
        out[latin.decode(data.slice(0, nul))] = latin.decode(data.slice(nul + 1));
      }
    } else if (type === 'iTXt') {
      let p = 0;
      while (p < data.length && data[p] !== 0) p++;
      const keyword = dec.decode(data.slice(0, p));
      // layout: keyword\0 compFlag(1) compMethod(1) lang\0 translated\0 text
      let q = p + 3;
      while (q < data.length && data[q] !== 0) q++;
      q++;
      while (q < data.length && data[q] !== 0) q++;
      q++;
      const compressed = data[p + 1] === 1;
      if (!compressed) {
        try {
          out[keyword] = dec.decode(data.slice(q));
        } catch {
          /* skip */
        }
      }
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
    if (off > 8 * 1024 * 1024) break; // only metadata head matters
  }
  return out;
}

export interface AdoptedMatch {
  modelId: number;
  versionId: number;
  name: string;
  type: string;
  baseModel: string;
}

function parseCivitaiReference(value: string): { modelId: number; versionId?: number } | null {
  try {
    const url = new URL(value);
    if (!['civitai.com', 'civitai.red'].includes(url.hostname.toLowerCase())) return null;
    const match = url.pathname.match(/^\/models\/(\d+)(?:\/|$)/);
    if (!match) return null;
    const modelId = Number(match[1]);
    const versionId = Number(url.searchParams.get('modelVersionId')) || undefined;
    return modelId > 0 ? { modelId, versionId } : null;
  } catch {
    return null;
  }
}

/** Write a user-confirmed match back to whichever store owns the row. */
export async function adoptMatch(
  t: Extract<ModalTarget, { kind: 'local' }>,
  m: AdoptedMatch,
  onLibraryChanged: () => void,
): Promise<void> {
  if (t.rowId != null) {
    const { apiPut, backendAvailable } = await import('../lib/backend');
    if (!(await backendAvailable())) throw new Error('Backend unreachable');
    await apiPut(`/library/${t.rowId}/identify`, {
      modelId: m.modelId,
      versionId: m.versionId,
    });
  } else if (t.record) {
    const { adoptScannedMatch } = await import('../lib/library');
    adoptScannedMatch(t.record.modelId, t.record.versionId, m);
  }
  onLibraryChanged();
}

async function saveLibraryCover(
  target: Extract<ModalTarget, { kind: 'local' }>,
  imageUrl: string,
): Promise<void> {
  if (target.rowId != null) {
    const { apiPut, backendAvailable } = await import('../lib/backend');
    if (!(await backendAvailable())) throw new Error('Backend unreachable');
    await apiPut(`/library/${target.rowId}/cover`, { imageUrl });
    return;
  }
  if (!target.dirKey || !target.relativePath) throw new Error('Could not find this model in the local library.');
  const { getHandle, ensurePermission } = await import('../lib/idb');
  let dir = await getHandle(target.dirKey);
  if (!dir || !(await ensurePermission(dir, 'readwrite'))) {
    throw new Error('Reconnect the model folder in Settings before replacing its image.');
  }
  const segments = target.relativePath.split('/').filter(Boolean);
  const modelFilename = segments.pop();
  if (!modelFilename) throw new Error('Invalid scanned model path.');
  for (const segment of segments) dir = await dir.getDirectoryHandle(segment);
  // Use backend proxy to avoid CORS issues when fetching from Civitai
  const { backendAvailable } = await import('../lib/backend');
  let proxyUrl: string;
  if (await backendAvailable()) {
    proxyUrl = `/api/proxy/image?url=${encodeURIComponent(imageUrl)}`;
  } else {
    // Fallback to direct fetch (may fail with CORS)
    proxyUrl = imageUrl;
  }
  const response = await fetch(proxyUrl);
  if (!response.ok) throw new Error(`Image download failed (${response.status}).`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('Civitai did not return an image.');
  const extension =
    blob.type === 'image/png' ? '.png' :
    blob.type === 'image/jpeg' ? '.jpg' :
    blob.type === 'image/webp' ? '.webp' : null;
  const modelBase = modelFilename.replace(/\.[^.]+$/, '');
  const existing = target.imageName ?? '';
  // The preview keeps the `.preview` marker before the extension:
  // `<model name>.preview.<ext>`.
  const filename = /\.preview\.[^.]+$/i.test(existing)
    ? existing
    : `${modelBase}.preview${extension ?? '.webp'}`;
  const image = await dir.getFileHandle(filename, { create: true });
  const writable = await image.createWritable();
  await writable.write(blob);
  await writable.close();
  if (existing && existing !== filename) {
    // The old preview kept its legacy name — remove it so the folder holds
    // exactly one image for this model.
    try {
      await dir.removeEntry(existing);
    } catch {
      /* already gone or not removable */
    }
  }
  const { setScannedImageName } = await import('../lib/library');
  if (!setScannedImageName(target.dirKey, target.relativePath, filename)) {
    throw new Error('Image was saved, but the scanned library record could not be updated.');
  }
}

function UpdateMetadata({
  defaultQuery,
  onAdopt,
}: {
  defaultQuery: string;
  onAdopt: (m: AdoptedMatch) => Promise<void>;
}) {
  const [q, setQ] = useState(defaultQuery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [cands, setCands] = useState<CivitaiModel[]>([]);
  const [searched, setSearched] = useState(false);
  const [adopting, setAdopting] = useState<number | null>(null);
  const [preferredVersionId, setPreferredVersionId] = useState<number | null>(null);
  // Which candidate's version list is expanded (Select no longer commits the
  // first version blindly).
  const [expanded, setExpanded] = useState<number | null>(null);

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    setDone(null);
    setCands([]);
    try {
      const reference = parseCivitaiReference(q.trim());
      if (/^https?:\/\//i.test(q.trim()) && !reference) {
        throw new Error('Use a Civitai model URL such as https://civitai.com/models/12345.');
      }
      if (reference) {
        const model = await fetchModel(reference.modelId);
        if (reference.versionId && !model.modelVersions.some((v) => v.id === reference.versionId)) {
          throw new Error('That version is not part of the Civitai model.');
        }
        setPreferredVersionId(reference.versionId ?? null);
        setCands([model]);
        setSearched(true);
      } else {
        const page = await fetchModels(
          { q: q.trim(), type: 'All', baseModels: [], sort: 'Most Downloaded', page: 1, nsfw: false },
        );
        setPreferredVersionId(null);
        setCands(page.items.slice(0, 6));
        setSearched(true);
        if (page.items.length === 0) setError('No Civitai models match that name.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  };

  const adopt = async (id: number, versionId?: number) => {
    setAdopting(versionId ?? id);
    setError(null);
    try {
      const full = await fetchModel(id);
      const v =
        full.modelVersions.find((version) => version.id === (versionId ?? preferredVersionId)) ??
        full.modelVersions[0];
      if (!v) throw new Error('Model has no versions');
      await onAdopt({
        modelId: full.id,
        versionId: v.id,
        name: full.name,
        type: full.type,
        baseModel: v.baseModel,
      });
      setDone(`Matched as ${full.name}${v.name ? ` · ${v.name}` : ''} — loading details…`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Adopt failed');
    } finally {
      setAdopting(null);
    }
  };

  return (
    <div className="glass-l1 mt-3 rounded-lg p-3">
      <h3 className="font-display text-sm font-semibold">Update metadata</h3>
      <p className="mt-1 font-mono text-[10px] text-ink-faint">
        Search by filename or paste a Civitai model URL, then select the matching model.
      </p>
      <div className="mt-2 flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void search();
          }}
          placeholder="Model filename or Civitai model URL…"
          className="min-w-0 flex-1 rounded border border-white/10 bg-obsidian-lowest px-3 py-2 text-sm outline-none placeholder:text-ink-faint focus:border-primary"
        />
        <GhostButton disabled={busy || !q.trim()} onClick={() => void search()}>
          {busy ? 'Searching…' : 'Search Civitai'}
        </GhostButton>
      </div>
      {error && <p className="mt-2 font-mono text-[11px] text-[#f87171]">{error}</p>}
      {done && <p className="mt-2 font-mono text-[11px] text-status-active">{done}</p>}
      {searched && cands.length > 0 && !done && (
        <ul className="mt-2 space-y-1.5">
          {cands.map((c) => {
            const versions = c.modelVersions ?? [];
            const open = expanded === c.id;
            return (
              <li key={c.id} className="rounded border border-white/[0.06] px-2 py-1.5">
                <div className="flex items-center gap-2">
                  {versions[0]?.images?.[0]?.url && (
                    <img
                      src={versions[0].images[0].url}
                      alt={`${c.name} preview`}
                      loading="lazy"
                      className="h-11 w-11 shrink-0 rounded border border-white/10 object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{c.name}</div>
                    <div className="truncate font-mono text-[10px] text-ink-faint">
                      {c.type} · {versions.length} version{versions.length === 1 ? '' : 's'} · @
                      {c.creator?.username ?? '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Open model page in new tab"
                    aria-label="Open model page in new tab"
                    onClick={() => window.open(`https://civitai.com/models/${c.id}`, '_blank')}
                    className="ml-auto shrink-0 rounded border border-white/10 px-2 py-0.5 font-mono text-[10px] text-ink-muted hover:border-white/25 hover:text-white"
                  >
                    ↗
                  </button>
                  <GhostButton
                    disabled={adopting !== null}
                    onClick={() => {
                      if (versions.length <= 1) {
                        void adopt(c.id, versions[0]?.id);
                      } else {
                        setExpanded((cur) => (cur === c.id ? null : c.id));
                      }
                    }}
                  >
                    {adopting !== null && versions.some((v) => v.id === adopting)
                      ? '…'
                      : open
                        ? 'Close'
                        : 'Select'}
                  </GhostButton>
                </div>
                {open && (
                  <div className="mt-1.5 space-y-1 border-t border-white/[0.06] pt-1.5">
                    <p className="font-mono text-[10px] text-ink-faint">
                      Choose the version this file matches:
                    </p>
                    {versions.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={adopting !== null}
                        onClick={() => void adopt(c.id, v.id)}
                        className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left transition-colors ${
                          preferredVersionId === v.id
                            ? 'border-primary/50 bg-primary/15'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        } disabled:opacity-50`}
                      >
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{v.name}</span>
                        <span className="shrink-0 font-mono text-[10px] text-ink-faint">
                          {v.baseModel || '—'}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-ink-faint">
                          {adopting === v.id ? 'matching…' : `#${v.id}`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function ModelModal({
  target,
  onClose,
  onQueue,
  queuedIds,
  ownedIds,
  onSearchCreator,
  onForgetLocal,
  onLibraryChanged,
}: {
  target: ModalTarget;
  onClose: () => void;
  onQueue: (item: QueueArg) => void;
  queuedIds: Set<string>;
  ownedIds: Set<string>;
  onSearchCreator: (username: string) => void;
  onForgetLocal?: (modelId: number, versionId: number) => void;
  onLibraryChanged?: () => void;
}) {
  // Per-category accent colors set with each model directory in Settings.
  const [colors] = useState<Record<string, string>>(getDirColors);
  const [model, setModel] = useState<CivitaiModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [versionId, setVersionId] = useState<number | null>(null);
  const [imgIdx, setImgIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [embedded, setEmbedded] = useState<Record<string, string> | null>(null);
  const [savingCover, setSavingCover] = useState(false);
  const [coverMessage, setCoverMessage] = useState<string | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  // The modal body scrolls; switching gallery image/version must not send it
  // back to the top (embedded data and description change height).
  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyScroll = useRef(0);

  const baseModelId = target.kind === 'civitai' ? target.modelId : (target.modelId ?? 0);
  // Adopted via Update-metadata: flips an unknown entry into the full view.
  const [adoptedId, setAdoptedId] = useState<number | null>(null);
  const [adoptedVersionId, setAdoptedVersionId] = useState<number | null>(null);
  const modelId = adoptedId ?? baseModelId;
  // Update-metadata button (hash + rematch an already-matched local file).
  const [rematching, setRematching] = useState(false);
  const [rematchMsg, setRematchMsg] = useState<string | null>(null);
  // File-on-disk rename.
  const [diskPath, setDiskPath] = useState(() =>
    target.kind === 'local' ? (target.path ?? target.relativePath ?? '') : '',
  );
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameMsg, setRenameMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!modelId) return;
    const ctl = new AbortController();
    setModel(null);
    setError(null);
    setVersionId(null);
    setImgIdx(0);
    setEmbedded(null);
    fetchModel(modelId, ctl.signal)
      .then((m) => {
        const wanted =
          adoptedVersionId ??
          (target.kind === 'local' && 'versionId' in target ? target.versionId : null);
        const v = m.modelVersions.find((x) => x.id === wanted);
        setVersionId(v?.id ?? m.modelVersions[0]?.id ?? null);
        setModel(m);
      })
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') {
          setError(e instanceof Error ? e.message : 'Request failed');
        }
      });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelId]);

  useEffect(() => {
    if (target.kind !== 'local') return;
    setDiskPath(target.path ?? target.relativePath ?? '');
    setRenaming(false);
    setRenameMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightbox) setLightbox(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, onClose]);

  const version = model?.modelVersions.find((v) => v.id === versionId) ?? model?.modelVersions[0];
  const images: CivitaiImage[] = version?.images ?? [];

  // Keep the modal where it was when a new image/version is selected. The
  // scroll position is captured on the interaction itself: a reflow can drop
  // the element back to 0 before its scroll event reaches us.
  const rememberScroll = () => {
    bodyScroll.current = bodyRef.current?.scrollTop ?? 0;
  };

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const target = bodyScroll.current;
    if (Math.abs(el.scrollTop - target) > 2) el.scrollTop = target;
  }, [imgIdx, versionId]);

  // Wheel over the main image cycles through all images (non-passive listener).
  useEffect(() => {
    const el = mainRef.current;
    if (!el || images.length < 2) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      rememberScroll();
      setImgIdx((i) => (i + (e.deltaY > 0 ? 1 : images.length - 1)) % images.length);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [images.length]);

  // Embedded generation data: prefer API meta, else parse PNG text chunks.
  useEffect(() => {
    const img = images[imgIdx];
    setEmbedded(null);
    if (!img) return;
    if (img.meta?.prompt || img.meta?.negativePrompt) {
      setEmbedded({
        ...(img.meta.prompt ? { prompt: String(img.meta.prompt) } : {}),
        ...(img.meta.negativePrompt ? { negative: String(img.meta.negativePrompt) } : {}),
      });
      return;
    }
    let live = true;
    (async () => {
      try {
        const res = await fetch(img.url);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        if (!live) return;
        const texts = parsePngText(buf);
        const picked: Record<string, string> = {};
        if (texts.parameters) picked.parameters = texts.parameters;
        if (texts.prompt) picked.prompt = texts.prompt;
        if (texts.workflow) picked.workflow = texts.workflow;
        if (Object.keys(picked).length > 0 && live) setEmbedded(picked);
      } catch {
        /* offline or CORS — section stays hidden */
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images, imgIdx]);

  const closeLightbox = useCallback(() => setLightbox(false), []);

  const setCurrentImageAsCover = async () => {
    if (target.kind !== 'local' || !images[imgIdx]) return;
    setSavingCover(true);
    setCoverMessage(null);
    try {
      const imageUrl = images[imgIdx].url;
      await saveLibraryCover(target, imageUrl);
      setCoverMessage('Replaced the local library image on disk.');
      onLibraryChanged?.();
    } catch (e) {
      setCoverMessage(e instanceof Error ? e.message : 'Could not save library cover.');
    } finally {
      setSavingCover(false);
    }
  };

  /** Rename the model file, both JSON sidecars and the preview on disk. */
  const renameDiskFile = async () => {
    if (target.kind !== 'local') return;
    const value = renameValue.trim();
    if (!value) return;
    setRenameBusy(true);
    setRenameMsg(null);
    try {
      if (target.rowId != null) {
        const { apiPost, backendAvailable } = await import('../lib/backend');
        if (!(await backendAvailable())) throw new Error('Backend unreachable');
        const r = await apiPost<{
          ok: boolean;
          name?: string;
          files?: Record<string, string>;
          error?: string;
        }>(`/library/${target.rowId}/rename`, { name: value });
        if (!r.ok) throw new Error(r.error || 'Rename failed.');
        if (r.files?.model) setDiskPath(r.files.model);
        setRenameMsg(`Renamed to ${r.name}.`);
      } else if (target.dirKey && target.relativePath) {
        const { renameScannedFiles } = await import('../lib/scan');
        const res = await renameScannedFiles({
          type: target.type,
          dirKey: target.dirKey,
          filename: target.relativePath,
          name: value,
        });
        const leaf = res.filename.split('/').pop() ?? res.filename;
        const dir = target.path?.includes('/')
          ? target.path.slice(0, target.path.lastIndexOf('/') + 1)
          : '';
        setDiskPath(`${dir}${leaf}`);
        setRenameMsg(`Renamed to ${leaf}.`);
      } else {
        throw new Error('This entry cannot be renamed.');
      }
      setRenaming(false);
      onLibraryChanged?.();
    } catch (e) {
      setRenameMsg(e instanceof Error ? e.message : 'Rename failed.');
    } finally {
      setRenameBusy(false);
    }
  };

  /** Hash the local file again and rematch it (row or browser record). */
  const rematchModel = async () => {
    if (target.kind !== 'local') return;
    setRematching(true);
    setRematchMsg(null);
    try {
      let match: AdoptedMatch | null = null;
      if (target.rowId != null) {
        const { apiPost, backendAvailable } = await import('../lib/backend');
        if (!(await backendAvailable())) throw new Error('Backend unreachable');
        const r = await apiPost<{ ok: boolean; match?: AdoptedMatch; error?: string }>(
          `/library/${target.rowId}/rematch`,
          {},
        );
        if (!r.ok || !r.match) throw new Error(r.error || 'No Civitai match for this file.');
        match = r.match;
      } else if (target.record && target.dirKey && target.relativePath) {
        const { identifyScannedRecord } = await import('../lib/scan');
        const found = await identifyScannedRecord({
          type: target.type,
          dirKey: target.dirKey,
          filename: target.relativePath,
          dirPath: target.path?.includes('/')
            ? target.path.slice(0, target.path.lastIndexOf('/'))
            : '',
          name: target.title,
        });
        if (!found) throw new Error('No Civitai match for this file.');
        const { adoptScannedMatch } = await import('../lib/library');
        adoptScannedMatch(target.record.modelId, target.record.versionId, found);
        match = found;
      }
      if (!match) throw new Error('This entry cannot be rematched.');
      setRematchMsg(`Matched as ${match.name} — refreshed.`);
      setAdoptedId(match.modelId);
      setAdoptedVersionId(match.versionId);
      const full = await fetchModel(match.modelId);
      setModel(full);
      setVersionId(match.versionId);
      setImgIdx(0);
      onLibraryChanged?.();
    } catch (e) {
      setRematchMsg(e instanceof Error ? e.message : 'Rematch failed');
    } finally {
      setRematching(false);
    }
  };

  // Local-only entries (no Civitai id yet): known fields + metadata matcher.
  if (target.kind === 'local' && !modelId) {
    const t = target;
    return (
      <Overlay onClose={onClose}>
        <div className="glass-l2 modal-pop max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold">{t.title}</h2>
              <div className="mt-1 flex gap-1.5">
                <TypeBadge type={t.type} color={accentColor(colors, t.type)} />
              </div>
            </div>
            <GhostButton onClick={onClose}>✕</GhostButton>
          </div>
          <dl className="mt-3 space-y-1 font-mono text-[12px] text-ink-muted">
            {t.params && (
              <div className="flex justify-between gap-2"><dt>params</dt><dd className="text-ink">{t.params}</dd></div>
            )}
            {t.hash && (
              <div className="flex justify-between gap-2"><dt>hash</dt><dd>{t.hash}</dd></div>
            )}
            {t.size && (
              <div className="flex justify-between gap-2"><dt>size</dt><dd>{t.size}</dd></div>
            )}
            {t.path && <div className="truncate pt-1 text-ink-faint">{t.path}</div>}
          </dl>
          <UpdateMetadata
            defaultQuery={(t.path?.split('/').pop() ?? t.title).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')}
            onAdopt={async (m) => {
              await adoptMatch(t, m, () => onLibraryChanged?.());
              setAdoptedId(m.modelId);
              setAdoptedVersionId(m.versionId);
            }}
          />
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay onClose={onClose}>
      <div
        ref={bodyRef}
        onScroll={(e) => {
          bodyScroll.current = e.currentTarget.scrollTop;
        }}
        className="glass-l2 modal-pop noscroll max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-lg p-4 md:p-5"
      >
        {error && (
          <div className="rounded border border-status-alert/40 bg-status-alert/10 p-4 text-sm">
            <span className="font-semibold text-[#f87171]">Model unavailable:</span> {error}
          </div>
        )}
        {!model && !error && <div className="h-96 animate-pulse rounded-lg bg-white/5" />}
        {model && version && (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate font-display text-xl font-semibold tracking-tight" title={model.name}>
                  {model.name}
                </h2>
                <div className="mt-1 font-mono text-[11px] text-ink-faint">
                  {formatCount(model.stats?.downloadCount ?? 0)} DL ·{' '}
                  {formatCount(model.stats?.ratingCount ?? 0)} ratings
                </div>
              </div>
              <GhostButton onClick={onClose}>✕</GhostButton>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {model.modelVersions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    rememberScroll();
                    setVersionId(v.id);
                    setImgIdx(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                    v.id === version.id
                      ? 'border-primary/60 bg-primary/25 text-white'
                      : 'border-white/10 bg-white/5 text-ink-muted hover:border-white/25'
                  }`}
                >
                  {v.name}
                </button>
              ))}
            </div>
            {target.kind === 'local' &&
              target.updateVersionId &&
              target.updateVersionId !== target.versionId && (
                <p className="mt-1 font-mono text-[10px] text-[#fcd34d]">
                  Civitai version {target.updateVersionName || target.updateVersionId} is available.
                  Select it above, then choose Download update in Files.
                </p>
              )}

            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-5">
              <div className="lg:col-span-3">
                <div className="flex items-center gap-2">
                  <TypeBadge type={model.type} color={accentColor(colors, model.type)} />
                </div>

                <div ref={mainRef} className="relative mt-3 flex h-[320px] items-center justify-center overflow-hidden rounded-lg bg-black/40 md:h-[440px]">
                  {images[imgIdx] ? (
                    isImagePreview(images[imgIdx]) ? (
                      <img
                        src={images[imgIdx].url}
                        alt=""
                        onClick={() => setLightbox(true)}
                        className="max-h-full max-w-full cursor-zoom-in object-contain"
                        title="Click to expand · scroll to browse images"
                      />
                    ) : (
                      <video
                        src={images[imgIdx].url}
                        controls
                        className="max-h-full max-w-full object-contain"
                        title="Video preview"
                        preload="metadata"
                      />
                    )
                  ) : (
                    <div className="font-mono text-xs text-ink-faint">no preview</div>
                  )}
                  {target.kind === 'local' && images[imgIdx] && isImagePreview(images[imgIdx]) && (
                    <button
                      type="button"
                      onClick={() => void setCurrentImageAsCover()}
                      disabled={savingCover}
                      className="absolute left-2 top-2 rounded border border-primary/30 bg-primary/20 px-2 py-0.5 font-mono text-[10px] text-white hover:border-primary/70 hover:bg-primary/30 disabled:cursor-default disabled:opacity-80"
                    >
                      {savingCover ? 'Saving…' : 'Replace library image'}
                    </button>
                  )}
                  {/* Open model page in new tab — bottom right */}
                  {images[imgIdx] && isImagePreview(images[imgIdx]) && (
                    <button
                      type="button"
                      title="Open model page in new tab"
                      onClick={() => window.open(`https://civitai.com/models/${modelId}`, '_blank')}
                      className="absolute right-2 bottom-2 rounded border border-white/20 px-2 py-0.5 font-mono text-[10px] text-white hover:border-primary/60 backdrop-blur"
                    >
                      ↗
                    </button>
                  )}
                </div>
                {coverMessage && (
                  <p className={`mt-1 font-mono text-[10px] ${coverMessage.startsWith('Replaced') ? 'text-status-active' : 'text-[#f87171]'}`}>
                    {coverMessage}
                  </p>
                )}
                {images.length > 1 && (
                  <div className="noscroll mt-2 flex gap-1.5 overflow-x-auto pb-1">
                    {images.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          rememberScroll();
                          setImgIdx(i);
                        }}
                        className={`h-14 w-14 shrink-0 overflow-hidden rounded border ${
                          i === imgIdx ? 'border-primary/70' : 'border-white/10 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img src={img.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-1 font-mono text-[10px] text-ink-faint">
                  {images.length > 0 ? `image ${imgIdx + 1}/${images.length} · scroll to browse · click to expand` : ''}
                </div>

                {model.description && (
                  <div className="glass-l1 noscroll mt-3 max-h-56 overflow-y-auto rounded-lg p-3 text-[13px] leading-relaxed text-ink-muted">
                    {htmlToText(model.description).slice(0, 2000)}
                  </div>
                )}

                {embedded && (
                  <div className="glass-l1 mt-3 rounded-lg p-3">
                    <h3 className="font-display text-sm font-semibold">Generation data (embedded)</h3>
                    {embedded.prompt && (
                      <p className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-ink-muted">
                        {embedded.prompt.slice(0, 1200)}
                      </p>
                    )}
                    {embedded.negative && (
                      <p className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-ink-faint">
                        negative: {embedded.negative.slice(0, 600)}
                      </p>
                    )}
                    {embedded.parameters && (
                      <p className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-ink-muted">
                        {embedded.parameters.slice(0, 1200)}
                      </p>
                    )}
                    {embedded.workflow && (
                      <details className="mt-1">
                        <summary className="cursor-pointer font-mono text-[11px] text-secondary">
                          ComfyUI workflow JSON
                        </summary>
                        <pre className="noscroll mt-1 max-h-48 overflow-auto rounded bg-black/40 p-2 font-mono text-[10px] text-ink-muted">
                          {embedded.workflow.slice(0, 4000)}
                        </pre>
                      </details>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-2">
                <div className="glass-l1 rounded-lg p-3">
                  <h3 className="font-display text-sm font-semibold">Details</h3>
                  <dl className="mt-2 space-y-1.5 font-mono text-[12px]">
                    <div className="flex justify-between gap-2 border-b border-white/[0.06] pb-1.5">
                      <dt className="text-ink-faint">Author</dt>
                      <dd>
                        {model.creator?.username ? (
                          <button
                            type="button"
                            onClick={() => onSearchCreator(model.creator!.username!)}
                            className="text-secondary hover:underline"
                          >
                            @{model.creator.username}
                          </button>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </dd>
                    </div>
                    <DetailRow k="Model Type" v={model.type} />
                    <DetailRow k="Base Model" v={version.baseModel} />
                    <DetailRow
                      k="Hash"
                      v={shortHash(version.files?.find((f) => f.primary)?.hashes.SHA256 ?? version.files?.[0]?.hashes.SHA256)}
                    />
                    <DetailRow k="Last Updated" v={formatDate(version.publishedAt)} />
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <dt className="text-ink-faint">Rating</dt>
                      <dd>
                        <Stars rating={model.stats?.rating ?? 0} />
                      </dd>
                    </div>
                  </dl>
                </div>

                {model.tags && model.tags.length > 0 && (
                  <div className="glass-l1 mt-3 rounded-lg p-3">
                    <h3 className="font-display text-sm font-semibold">Tags</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {model.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-ink-muted"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="glass-l1 mt-3 rounded-lg p-3">
                  <h3 className="font-display text-sm font-semibold">Files</h3>
                  {(version.files ?? []).map((f) => {
                    const qid = `civitai-${model.id}-${version.id}-${f.name}`;
                    const queued = queuedIds.has(`civitai-${model.id}-${version.id}`) || queuedIds.has(qid);
                    const owned = ownedIds.has(`${model.id}-${version.id}`);
                    const isInstalledVersion = target.kind === 'local' && target.versionId === version.id;
                    const isUpdateVersion = target.kind === 'local' && target.updateVersionId === version.id;
                    return (
                      <div key={f.name} className="mt-2 border-t border-white/[0.06] pt-2 first:border-0 first:pt-0">
                        <div className="truncate font-mono text-[12px] text-ink" title={f.name}>
                          {f.name}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                          {f.type} · {formatSize(f.sizeKB)}
                          {f.primary ? ' · primary' : ''}
                        </div>
                        <div className="mt-0.5 space-y-0.5 font-mono text-[10px] text-ink-faint">
                          {f.hashes.SHA256 && <div>SHA256: {shortHash(f.hashes.SHA256)}</div>}
                          {f.hashes.BLAKE3 && <div>BLAKE3: {shortHash(f.hashes.BLAKE3)}</div>}
                        </div>
                        <div className="mt-2 flex gap-1.5">
                          {!owned && (
                            <PrimaryButton
                              className="!px-3 !py-1 !text-[11px]"
                              disabled={queued || owned}
                              onClick={() =>
                                onQueue({
                                  id: qid,
                                  name: `${model.name} · ${version.name}`,
                                  detail: `${f.name} · ${formatSize(f.sizeKB)}`,
                                  downloadUrl: f.downloadUrl || version.downloadUrl,
                                  modelId: model.id,
                                  versionId: version.id,
                                  baseModel: version.baseModel,
                                })
                              }
                            >
                              {queued
                                ? '✓ Queued'
                                : isUpdateVersion
                                  ? '⬇ Download update'
                                  : isInstalledVersion
                                    ? '⬇ Download again'
                                    : '⬇ Download version'}
                            </PrimaryButton>
                          )}
                          {owned && (
                            <span className="rounded border border-status-active/30 bg-status-active/10 px-3 py-1 font-mono text-[11px] text-status-active">
                              ✓ Installed
                            </span>
                          )}
                          {target.kind === 'local' && target.record && onForgetLocal && (
                            <DangerButton
                              onClick={() => {
                                onForgetLocal(target.record!.modelId, target.record!.versionId);
                                onClose();
                              }}
                            >
                              Delete
                            </DangerButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {(version.files ?? []).length === 0 && (
                    <p className="mt-2 font-mono text-[11px] text-ink-faint">No file list published.</p>
                  )}
                  {target.kind === 'local' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void rematchModel()}
                        disabled={rematching}
                        title="Hash this file and match it again on Civitai"
                        className="mt-2 w-full rounded border border-white/20 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-ink-muted hover:border-white/35 hover:bg-white/10 hover:text-white disabled:cursor-default disabled:opacity-60"
                      >
                        {rematching ? 'Hashing…' : 'Update metadata'}
                      </button>
                      {rematchMsg && (
                        <p
                          className={`mt-1 font-mono text-[10px] ${
                            rematchMsg.startsWith('Matched') ? 'text-status-active' : 'text-[#f87171]'
                          }`}
                        >
                          {rematchMsg}
                        </p>
                      )}
                    </>
                  )}
                </div>

                {target.kind === 'local' &&
                  (() => {
                    const fullPath = diskPath.trim();
                    const filename = fullPath.split('/').filter(Boolean).pop() ?? '';
                    if (!filename) return null;
                    const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : '';
                    const base = ext ? filename.slice(0, -ext.length) : filename;
                    return (
                      <div className="glass-l1 mt-3 rounded-lg p-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-semibold">File on disk</h3>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameValue(base);
                              setRenameMsg(null);
                              setRenaming((open) => !open);
                            }}
                            className="rounded border border-white/20 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-ink-muted hover:border-white/35 hover:bg-white/10 hover:text-white"
                          >
                            {renaming ? 'Cancel' : 'Rename'}
                          </button>
                        </div>
                        <p className="mt-1 truncate font-mono text-[12px] text-ink" title={filename}>
                          {filename}
                        </p>
                        {fullPath !== filename && (
                          <p
                            className="mt-0.5 truncate font-mono text-[10px] text-ink-faint"
                            title={fullPath}
                          >
                            {fullPath}
                          </p>
                        )}
                        {renaming && (
                          <div className="mt-2 flex flex-col gap-1.5">
                            <p className="font-mono text-[10px] text-ink-faint">
                              Model file, both JSON sidecars and the preview image are renamed.
                            </p>
                            <div className="flex gap-1.5">
                              <input
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void renameDiskFile();
                                  if (e.key === 'Escape') setRenaming(false);
                                }}
                                aria-label="New file name"
                                className="min-w-0 flex-1 rounded border border-white/10 bg-obsidian-lowest px-2 py-1 font-mono text-[11px] text-ink outline-none placeholder:text-ink-faint focus:border-primary"
                              />
                              <button
                                type="button"
                                onClick={() => void renameDiskFile()}
                                disabled={renameBusy}
                                className="rounded border border-white/20 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-ink-muted hover:border-white/35 hover:bg-white/10 hover:text-white disabled:opacity-50"
                              >
                                {renameBusy ? 'Renaming…' : 'Rename'}
                              </button>
                            </div>
                          </div>
                        )}
                        {renameMsg && (
                          <p
                            className={`mt-1 font-mono text-[10px] ${
                              renameMsg.startsWith('Renamed')
                                ? 'text-status-active'
                                : 'text-[#f87171]'
                            }`}
                          >
                            {renameMsg}
                          </p>
                        )}
                      </div>
                    );
                  })()}
              </div>
            </div>
          </>
        )}
      </div>

      {lightbox && images[imgIdx] && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={closeLightbox}
        >
          <div className="glass-l2 modal-pop max-h-[86vh] max-w-[92vw] overflow-auto rounded-lg p-3" onClick={(e) => e.stopPropagation()}>
            <div className="relative flex h-full flex-col items-center justify-center">
              <img
                src={images[imgIdx].url}
                alt=""
                className="max-h-full max-w-full rounded object-contain"
              />
              <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1.5 rounded border border-white/20 bg-black/50 px-2 py-0.5 font-mono text-[10px] text-white">
                <button
                  type="button"
                  disabled={imgIdx === 0}
                  onClick={() => setImgIdx((i) => (i - 1 + images.length) % images.length)}
                  className="hover:bg-black/80 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  ‹
                </button>
                <span className="px-1">{imgIdx + 1}/{images.length}</span>
                <button
                  type="button"
                  disabled={imgIdx >= images.length - 1}
                  onClick={() => setImgIdx((i) => (i + 1) % images.length)}
                  className="hover:bg-black/80 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  ›
                </button>
                <button type="button" onClick={closeLightbox} className="hover:bg-black/80 ml-1">✕</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Overlay>
  );
}

function DetailRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2 border-b border-white/[0.06] pb-1.5">
      <dt className="text-ink-faint">{k}</dt>
      <dd className="text-ink">{v}</dd>
    </div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm md:items-center"
      onClick={onClose}
    >
      <div className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
