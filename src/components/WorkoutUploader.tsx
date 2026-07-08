"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export default function WorkoutUploader({
  kind = "ACTIVITY",
}: {
  kind?: "ACTIVITY" | "PLAN";
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadFiles(files: FileList | File[]) {
    setError(null);
    const gpxFiles = Array.from(files).filter((f) =>
      f.name.toLowerCase().endsWith(".gpx")
    );

    if (gpxFiles.length === 0) {
      setError("Only .gpx files are supported right now.");
      return;
    }

    setIsUploading(true);
    try {
      for (const file of gpxFiles) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("kind", kind);
        const res = await fetch("/api/workouts", {
          method: "POST",
          body: formData,
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `Failed to upload ${file.name}`);
        }
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files.length > 0) {
            uploadFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
          isDragging
            ? "border-foreground bg-black/5 dark:bg-white/5"
            : "border-black/20 dark:border-white/20"
        }`}
      >
        <p className="text-sm font-medium">
          {isUploading ? "Uploading…" : "Drag & drop .gpx files here"}
        </p>
        <p className="text-xs text-black/50 dark:text-white/50 mt-1">
          or click to browse
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".gpx"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              uploadFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
