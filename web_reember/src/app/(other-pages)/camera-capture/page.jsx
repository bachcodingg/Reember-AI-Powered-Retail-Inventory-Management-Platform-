"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useVideoUpload, STAGE_LABELS } from "@/hooks/useVideoUpload";

function ProcessingOverlay({ stage, progress, onCancel }) {
  const isError = stage === "error";
  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center px-6">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl p-8 flex flex-col items-center gap-4">
        {isError ? (
          <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center text-2xl">✕</div>
        ) : (
          <div className="w-14 h-14 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
        )}
        <div className="text-center">
          <h3 className="text-lg font-pbold text-secondbrown">{isError ? "Error" : "Processing"}</h3>
          <p className="text-sm text-gray-500 mt-2">{STAGE_LABELS[stage] ?? "Working..."}</p>
        </div>

        {stage === "uploading" && (
          <div className="w-full">
            <div className="flex justify-between text-xs text-gray-400 mb-1">
              <span>Uploading</span><span>{progress}%</span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
              <div className="bg-primary h-2 rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        <button type="button" onClick={onCancel} className="text-xs text-gray-400 hover:text-gray-600 transition mt-1">
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function CameraCapturePage() {
  const router = useRouter();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [cameraAvailable, setCameraAvailable] = useState(false);

  const { uploadAndProcess, stage, isProcessing, uploadProgress, error, cancel } = useVideoUpload();

  // ── Timer ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  // ── Camera preview ───────────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;
    async function startPreview() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (!mounted) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        setCameraAvailable(true);
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch (_err) {
        setCameraAvailable(false);
      }
    }
    startPreview();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const formatTime = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  // ── Start / stop recording ───────────────────────────────────────────────
  const handleCapture = () => {
    if (!isRecording) {
      if (!streamRef.current) {
        alert("Camera not available. Please use 'Upload from Gallery' instead.");
        return;
      }
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";

      const recorder = new MediaRecorder(streamRef.current, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const file = new File([blob], `recording_${Date.now()}.webm`, { type: mimeType });

        // Stop camera stream while uploading
        streamRef.current?.getTracks().forEach((t) => t.stop());

        const result = await uploadAndProcess(file);
        // if (result?.job_id) {
        // router.push(`/recognition-results?job_id=${result.job_id}&video_id=${result.video_id ?? ""}`);
        if (result?.video_id) {
          router.push(`/recognition-results?video_id=${encodeURIComponent(result.video_id)}`);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
    } else {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
    }
  };

  const handleReset = () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
    }
    setRecordingSeconds(0);
    chunksRef.current = [];

    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;

    navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    }).then((stream) => {
      streamRef.current = stream;
      setCameraAvailable(true);
      if (videoRef.current) videoRef.current.srcObject = stream;
    }).catch(() => {
      setCameraAvailable(false);
    });
  };

  return (
    <>
      {isProcessing && (
        <ProcessingOverlay stage={stage} progress={uploadProgress} onCancel={cancel} />
      )}

      <div className="min-h-[calc(100vh-2rem)] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={() => router.push("/video-capturing")}
            className="flex items-center gap-2 text-secondbrown font-pmedium text-sm hover:opacity-70 transition bg-gray-100 cursor-pointer px-3 py-2 rounded-full"
          >
            <span className="text-lg">←</span>
          </button>
          <div className="text-sm font-psemibold text-secondbrown">
            {isRecording ? `Recording ${formatTime(recordingSeconds)}` : "Ready to Capture"}
          </div>
          <div className="w-10" />
        </div>

        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-md aspect-[9/16] rounded-[32px] border-2 border-primary/30 bg-gradient-to-b from-gray-200 to-gray-300 relative overflow-hidden">
            <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" />
            {!cameraAvailable && (
              <div className="absolute inset-0 flex items-center justify-center text-gray-500 text-sm font-pmedium">
                Camera Preview
              </div>
            )}
            {isRecording && (
              <div className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-full bg-red-500 text-white px-3 py-1 text-xs font-psemibold z-10">
                <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                REC
              </div>
            )}
          </div>
        </div>

        {error && !isProcessing && (
          <div className="mx-auto mt-3 bg-red-50 border border-red-200 text-red-600 text-xs font-pmedium px-4 py-2 rounded-xl">
            {error}
          </div>
        )}

        <div className="pt-6 pb-4 flex items-center justify-center gap-6">
          <button type="button" onClick={() => router.push("/video-capturing")} className="text-secondbrown text-sm font-pmedium">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCapture}
            disabled={isProcessing}
            className={`w-20 h-20 rounded-full border-4 flex items-center justify-center transition disabled:opacity-40 ${isRecording ? "bg-red-500 border-red-200" : "bg-white border-primary/30"
              }`}
          >
            <span className={`block ${isRecording ? "w-7 h-7 rounded-md bg-white" : "w-12 h-12 rounded-full bg-primary"}`} />
          </button>
          <button type="button" onClick={handleReset} disabled={isProcessing} className="text-secondbrown text-sm font-pmedium disabled:opacity-40">
            Reset
          </button>
        </div>
      </div>
    </>
  );
}