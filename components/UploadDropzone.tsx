"use client";

import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from "react";
import { UploadIcon } from "@/components/ui/icons";

export type UploadDropzoneHandle = { open: () => void };

type UploadDropzoneProps = {
  /** Workspace the files go into (defaults to General on the server). */
  workspaceId?: string;
  onUploaded: () => void;
  compact?: boolean;
};

const ACCEPT =
  ".pdf,.txt,.docx,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Drag-and-drop / click-to-pick uploader with real byte progress. `open()` is exposed for header buttons. */
const UploadDropzone = forwardRef<UploadDropzoneHandle, UploadDropzoneProps>(function UploadDropzone(
  { workspaceId, onUploaded, compact = false },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [current, setCurrent] = useState<{ name: string; index: number; total: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({ open: () => inputRef.current?.click() }), []);

  const uploadOne = useCallback(
    (file: File) =>
      new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/documents");
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => {
          let data: { error?: string } = {};
          try {
            data = JSON.parse(xhr.responseText);
          } catch {
            // non-JSON error page
          }
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(data.error ?? `Upload failed (${xhr.status}).`));
        };
        xhr.onerror = () => reject(new Error("Network error during upload. Check your connection."));
        const form = new FormData();
        form.append("file", file);
        if (workspaceId) form.append("workspaceId", workspaceId);
        xhr.send(form);
      }),
    [workspaceId],
  );

  const uploadFiles = useCallback(
    async (files: File[]) => {
      setError(null);
      const failures: string[] = [];
      for (const [i, file] of files.entries()) {
        setCurrent({ name: file.name, index: i + 1, total: files.length });
        setProgress(0);
        try {
          await uploadOne(file);
        } catch (err) {
          failures.push(`${file.name}: ${err instanceof Error ? err.message : "Upload failed."}`);
        }
        onUploaded();
      }
      setCurrent(null);
      if (failures.length) setError(failures.join("\n"));
    },
    [onUploaded, uploadOne],
  );

  const handleFiles = (files: FileList | null) => {
    if (files?.length && !current) uploadFiles(Array.from(files));
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        data-testid="file-input"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload documents"
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        onClick={() => !current && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`relative cursor-pointer overflow-hidden rounded-xl border border-dashed text-center transition-colors duration-150 ${
          compact ? "px-4 py-4" : "px-6 py-9"
        } ${dragging ? "border-fg-2 bg-surface-2" : "border-line bg-surface/50 hover:border-fg-3 hover:bg-surface"} ${
          current ? "pointer-events-none" : ""
        }`}
      >
        {current ? (
          <div className="mx-auto max-w-sm">
            <p className="truncate text-[13px] text-fg">{current.name}</p>
            <p className="mt-1 text-[12px] text-fg-3">
              {progress < 100 ? `Uploading… ${progress}%` : "Uploaded. Indexing in the background…"}
              {current.total > 1 && ` · ${current.index} of ${current.total}`}
            </p>
            <div className="mx-auto mt-3 h-1 w-full overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-fg transition-[width] duration-200" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <div className={compact ? "flex items-center justify-center gap-3" : ""}>
            <span
              className={`grid place-items-center rounded-lg border border-line bg-surface-2 text-fg-2 ${
                compact ? "size-8" : "mx-auto mb-3 size-10"
              }`}
            >
              <UploadIcon size={compact ? 15 : 18} />
            </span>
            <div className={compact ? "text-left" : ""}>
              <p className="text-[14px] text-fg">
                <span className="font-medium">Drop files here</span> <span className="text-fg-2">or click to browse</span>
              </p>
              <p className="mt-0.5 text-[12px] text-fg-3">PDF, Word (.docx) or text, up to 25 MB each. Scanned PDFs are read with OCR.</p>
            </div>
          </div>
        )}
      </div>
      {error && (
        <div role="alert" className="mt-3 flex animate-fade items-start justify-between gap-3 rounded-lg border border-bad/25 bg-bad/10 px-3 py-2 text-[13px] text-bad">
          <span className="whitespace-pre-line">{error}</span>
          <button type="button" onClick={() => setError(null)} className="shrink-0 cursor-pointer text-[12px] underline-offset-2 hover:underline">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
});

export default UploadDropzone;
