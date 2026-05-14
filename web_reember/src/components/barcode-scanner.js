"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { DecodeHintType, BarcodeFormat } from "@zxing/library";

export default function ScanModal({ open, onClose, onDetected }) {
  const videoRef = useRef(null);
  const readerRef = useRef(null);

  const detectedRef = useRef(false);
  const votesRef = useRef({});
  const mountedRef = useRef(false);

  const [error, setError] = useState("");
  const [pending, setPending] = useState(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  function stopScanner() {
    try {
      readerRef.current?.reset();
    } catch (_) { }
  }

  function handleClose() {
    stopScanner();
    detectedRef.current = false;
    votesRef.current = {};
    setPending(null);
    setError("");
    setReady(false);
    setCapturing(false);
    onClose();
  }

  function handleConfirm(code) {
    stopScanner();
    detectedRef.current = false;
    votesRef.current = {};
    setPending(null);
    onDetected(code);
    onClose();
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!open || !mountedRef.current) return;
    if (readerRef.current) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError("Camera not supported on this device/browser.");
      return;
    }

    let active = true;
    if (readerRef.current) return;

    detectedRef.current = false;
    votesRef.current = {};
    setPending(null);
    setError("");
    setReady(false);

    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
    ]);

    const reader = new BrowserMultiFormatReader(hints, 80);
    readerRef.current = reader;

    // --- Replace your current decodeFromVideoDevice call with this ---
    reader.decodeFromVideoDevice(null, videoRef.current, (result, err) => {
      if (!active || detectedRef.current) return;

      if (result) {
        const clean = result.getText().replace(/[^\x20-\x7E]/g, "").trim();
        if (!clean) return;

        detectedRef.current = true;
        console.log("Barcode detected:", clean);
        setPending(clean);

        // optionally, auto-close or confirm
        // handleConfirm(clean);
      }
    })
      .then(() => setReady(true))
      .catch((err) => {
        console.error(err);
        setError("Camera failed to start.");
      });

    return () => {
      active = false;
      try { reader.reset(); } catch (_) { }
      readerRef.current = null;
    };
  }, [open]);


  async function handleCapture() {
    const video = videoRef.current;
    if (!video || capturing || !ready) return;

    setCapturing(true);
    setError("");

    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const result = await readerRef.current.decodeFromImage(canvas);
      const clean = result.getText().replace(/[^\x20-\x7E]/g, "").trim();

      detectedRef.current = true;
      console.log("Capture detected:", result.getBarcodeFormat(), clean);

      setPending(clean);
    } catch (e) {
      setError("No barcode found. Try again.");
    } finally {
      setCapturing(false);
    }
  }

  if (!open) return null;

  return (
    <>
      <button
        className="fixed inset-0 z-40 bg-black/40"
        onClick={handleClose}
      />

      <div className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-semibold">Scan barcode</div>
          <button
            onClick={handleClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-100"
          >
            ✕
          </button>
        </div>

        <div className="rounded-2xl bg-gray-100 p-4">
          <div
            className="relative mx-auto w-full overflow-hidden rounded-2xl bg-black"
            style={{ aspectRatio: "4/3" }}
          >
            <video
              ref={videoRef}
              className="absolute inset-0 w-full h-full object-cover"
              autoPlay
              muted
              playsInline
              style={{ objectFit: "cover" }}
            />

            {!ready && !error && (
              <div className="absolute inset-0 flex items-center justify-center bg-black">
                <div className="text-white text-xs">
                  Starting camera...
                </div>
              </div>
            )}

            {ready && !pending && (
              <div
                className="absolute border-2 border-primary rounded-lg pointer-events-none"
                style={{
                  top: "30%",
                  left: "10%",
                  right: "10%",
                  bottom: "30%",
                }}
              >
                <Corner pos="tl" />
                <Corner pos="tr" />
                <Corner pos="bl" />
                <Corner pos="br" />
                <div className="absolute inset-x-0 top-1/2 h-0.5 bg-primary/70 animate-scan-line" />
              </div>
            )}

            {pending && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <div className="text-white text-xs font-semibold px-3 py-1 bg-green-600 rounded-full">
                  ✓ {pending}
                </div>
              </div>
            )}

            {capturing && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                <div className="text-white text-xs font-semibold px-3 py-1 bg-gray-700 rounded-full">
                  Scanning snapshot...
                </div>
              </div>
            )}
          </div>

          <p className="mt-3 text-center text-xs text-gray-500">
            {pending
              ? `Found: ${pending}`
              : error
                ? error
                : ready
                  ? ""
                  : "Starting camera..."}
          </p>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            className="flex-1 rounded-xl bg-gray-100 px-3 py-2 text-sm"
            onClick={handleClose}
          >
            Cancel
          </button>

          {!pending && (
            <button
              className="flex-1 rounded-xl bg-primary px-3 py-2 text-sm text-white font-medium disabled:opacity-40"
              onClick={handleCapture}
              disabled={capturing || !ready}
            >
              {capturing ? "Scanning..." : "Capture"}
            </button>
          )}

          {pending && (
            <>
              <button
                className="flex-1 rounded-xl bg-gray-200 px-3 py-2 text-sm"
                onClick={() => {
                  detectedRef.current = false;
                  votesRef.current = {};
                  setPending(null);
                  setError("");
                }}
              >
                Rescan
              </button>
              <button
                className="flex-1 rounded-xl bg-primary px-3 py-2 text-sm text-white font-medium"
                onClick={() => handleConfirm(pending)}
              >
                Use code
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Corner({ pos }) {
  const base = "absolute h-4 w-4 border-primary";
  const map = {
    tl: "-left-px -top-px border-l-2 border-t-2",
    tr: "-right-px -top-px border-r-2 border-t-2",
    bl: "-left-px -bottom-px border-l-2 border-b-2",
    br: "-right-px -bottom-px border-r-2 border-b-2",
  };
  return <div className={`${base} ${map[pos]}`} />;
}