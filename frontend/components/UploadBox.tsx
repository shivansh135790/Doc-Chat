"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { ApiError, DocumentRecord, uploadDocument } from "@/lib/api";
import RippleSurface from "@/components/effects/RippleSurface";

type UploadBoxProps = { onUploaded: (document: DocumentRecord) => void };
const MAX_FILE_SIZE = 20 * 1024 * 1024;

export default function UploadBox({ onUploaded }: UploadBoxProps) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadedDoc, setUploadedDoc] = useState<DocumentRecord | null>(null);
  const [error, setError] = useState("");

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;
    setError("");
    setUploadedDoc(null);
    setProgress(0);
    setUploading(true);
    try {
      const uploaded = await uploadDocument(file, setProgress);
      onUploaded(uploaded);
      setUploadedDoc(uploaded);
    } catch (uploadError) {
      setError(uploadError instanceof ApiError ? uploadError.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }, [onUploaded]);

  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"] },
    maxSize: MAX_FILE_SIZE,
    maxFiles: 1,
    disabled: uploading,
  });
  const rejectionMessage = fileRejections[0]?.errors[0]?.code === "file-too-large"
    ? "File exceeds the 20 MB limit."
    : fileRejections.length ? "Choose one PDF file to upload." : "";

  return (
    <section className="upload-section" aria-labelledby="upload-title">
      <RippleSurface className="upload-ripple-wrap">
        <div className={`upload-dropzone${isDragActive ? " is-drag-active" : ""}${uploading ? " is-uploading" : ""}`} {...getRootProps()}>
          <input {...getInputProps({ "aria-label": "Choose a PDF to upload" })} />
          <span className="upload-mark" aria-hidden="true">+</span>
          <h2 id="upload-title">{isDragActive ? "Drop the PDF here" : uploading ? "Uploading document" : "Add a document"}</h2>
          <p>Drag a PDF here or <span>browse files</span></p>
          <small>PDF / UP TO 20 MB</small>
          {uploading && <div className="upload-progress" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ transform: `scaleX(${progress / 100})` }} /></div>}
        </div>
      </RippleSurface>
      {(error || rejectionMessage) && <p className="upload-message" role="alert">{error || rejectionMessage}</p>}
      {uploadedDoc && (
        <p className="upload-message upload-ready-row" role="status">
          <span>
            {uploadedDoc.status === "READY"
              ? `${uploadedDoc.filename} is ready (${uploadedDoc.page_count ?? "—"} pages).`
              : `${uploadedDoc.filename} uploaded (${uploadedDoc.status}).`}
          </span>
          {uploadedDoc.status === "READY" && (
            <Link className="upload-chat-link" href={`/dashboard/chat/new?doc=${encodeURIComponent(String(uploadedDoc.id))}`} prefetch={true}>
              Start chatting →
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
