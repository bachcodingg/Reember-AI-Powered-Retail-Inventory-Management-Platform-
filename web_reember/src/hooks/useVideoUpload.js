"use client";

import { useState, useCallback, useRef } from "react";

export const STAGE_LABELS = {
  uploading: "Uploading video...",
  analyzing: "Analyzing detected items...",
  completed: "Processing completed",
  error: "Something went wrong",
};
const API_BASE = process.env.NEXT_PUBLIC_API_URL;

// Fetch previous inventory sessions for user
export async function fetchInventorySessions() {
  try {
    console.log("[sessions] Fetching sessions from /api/sessions/list...");
    const res = await fetch("/api/sessions/list", {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    });
    console.log("[sessions] Response status:", res.status, res.statusText);

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      console.error("[sessions] Error response:", errorData);
      throw new Error(errorData?.error || `HTTP ${res.status}`);
    }

    const data = await res.json();
    console.log("[sessions] Fetched data:", data);
    return Array.isArray(data) ? data : data.results || [];
  } catch (err) {
    console.error("[sessions] Fetch error:", err);
    return [];
  }
}

// Create inventory session
async function createInventorySession(locationId, zoneId, name) {
  const res = await fetch("/api/sessions/create-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      location_id: locationId,
      zone_id: zoneId,
      name: name || `Stock Count ${new Date().toLocaleString()}`
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Failed to create session.");
  console.log("[upload] session created ->", data);
  return data;
}

// Get presigned upload URL from AppRunner
async function getVideoUploadUrl(filename, contentType) {
  const res = await fetch("/api/videos/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      file_name: filename,
      content_type: contentType || "video/mp4",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Failed to get upload URL.");
  console.log("[upload] upload-url ->", data);
  if (!data.upload_url || !data.s3_key) {
    throw new Error("AppRunner did not return upload_url or s3_key.");
  }
  return data;
}

//  PUT video through Next.js proxy to avoid CORS
async function putVideoViaProxy(uploadUrl, file, onProgress, signal) {
  onProgress(5);

  const form = new FormData();
  form.append("upload_url", uploadUrl);
  form.append("file", file, file.name);

  let fakeProgress = 5;
  const ticker = setInterval(() => {
    fakeProgress = Math.min(fakeProgress + 4, 90);
    onProgress(fakeProgress);
  }, 800);

  try {
    const res = await fetch("/api/videos/put", {
      method: "POST",
      body: form,
      signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || `Upload failed: ${res.status}`);
    onProgress(100);
  } finally {
    clearInterval(ticker);
  }
}

//  Trigger local Django YOLO+ZXing pipeline (with optional LUT)
// Django downloads the video from S3, runs BarcodePipeline + optional LUT,
// POSTs each detection to AppRunner /items/process-image,
// and returns match_summary directly — no polling needed.
async function triggerProcessing(s3Key, sessionId, signal, useLut = false) {
  const res = await fetch("/api/videos/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_id: s3Key,
      session_id: sessionId,
      use_lut: useLut
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  console.log("[upload] process response ->", data);
  if (!res.ok) throw new Error(data?.error || "Processing failed.");
  return data; 
}

function normaliseResult(data) {
  const summary = data?.match_summary || data?.result?.match_summary;
  if (Array.isArray(summary)) {
    return { match_summary: summary };
  }
  console.warn("[upload] unrecognised result shape:", JSON.stringify(data).slice(0, 200));
  return { match_summary: [] };
}

function writeToSessionStorage(videoId, sessionId, normalised) {
  try {
    const lean = {
      ...normalised,
      session_id: sessionId,
      match_summary: normalised.match_summary?.map(item => {
        const { crop_image, ...rest } = item;
        return rest;
      }) || []
    };

    if (videoId) {
      sessionStorage.setItem(`process_result_${videoId}`, JSON.stringify(lean));
    }
    if (sessionId) {
      sessionStorage.setItem(`process_result_session_${sessionId}`, JSON.stringify(lean));
    }
    sessionStorage.setItem("process_result_latest", JSON.stringify(lean));
    console.log("[upload] Results saved to sessionStorage (crops stripped) with session_id:", sessionId);
  } catch (e) {
    console.warn("[upload] sessionStorage write failed:", e);
  }
}

export function useVideoUpload() {
  const [stage, setStage] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  const uploadAndProcess = useCallback(async (file, locationId, zoneId, useLut = false) => {
    const controller = new AbortController();
    abortRef.current = controller;

    setIsProcessing(true);
    setError(null);
    setUploadProgress(0);
    setStage("uploading");

    try {
      console.log("[upload] Creating inventory session...");
      setStage("uploading");
      const sessionData = await createInventorySession(locationId, zoneId);
      const sessionId = sessionData.session_id;
      console.log("[upload] Session created:", sessionId);

      const fileContentType = file.type || "video/mp4";
      const { upload_url, s3_key } = await getVideoUploadUrl(file.name, fileContentType);

      await putVideoViaProxy(upload_url, file, setUploadProgress, controller.signal);
      console.log("[upload] S3 PUT complete, s3_key:", s3_key);

      setStage("analyzing");
      const result = await triggerProcessing(s3_key, sessionId, controller.signal, useLut);

      const normalised = normaliseResult(result);
      console.log("[upload] normalised result ->", normalised);
      writeToSessionStorage(s3_key, sessionId, normalised);

      setStage("completed");
      setIsProcessing(false);
      return { job_id: null, video_id: s3_key, session_id: sessionId, detection_sources: result.detection_sources };

    } catch (err) {
      if (err.message !== "Cancelled." && err.name !== "AbortError") {
        setError(err.message || "Upload failed.");
        setStage("error");
        console.error("[upload] Error:", err);
      } else {
        setStage(null);
      }
      setIsProcessing(false);
      return null;
    }
  }, []);

  return { uploadAndProcess, stage, isProcessing, uploadProgress, error, cancel };
}