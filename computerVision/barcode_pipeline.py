"""
barcode_pipeline.py

YOLO v8n + ZXing barcode detection pipeline.

Flow:
    video frame
        -> YOLO v8n detects barcode bounding boxes
        -> crop each box (with padding)
        -> ZXing decodes the crop
        -> fallback to pyzbar if ZXing misses
        -> return list of { barcode_data, barcode_type, crop_bgr, bbox }

Usage:
    from computerVision.barcode_pipeline import BarcodePipeline

    pipeline = BarcodePipeline(model_path="path/to/best.pt")
    results  = pipeline.process_frame(frame_bgr)
"""

import os
import cv2
import numpy as np
import base64
import logging
from dataclasses import dataclass, field
from typing import List, Optional

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Optional imports — degrade gracefully if a library is missing
# ---------------------------------------------------------------------------

try:
    from ultralytics import YOLO
    YOLO_AVAILABLE = True
except Exception:
    YOLO_AVAILABLE = False
    logger.warning("ultralytics not installed — YOLO detection disabled, falling back to full-frame decode")

try:
    from zxingcpp import read_barcodes, BarcodeFormat
    ZXING_AVAILABLE = True
except ImportError:
    ZXING_AVAILABLE = False
    logger.warning("zxingcpp not installed — falling back to pyzbar only")

try:
    from pyzbar import pyzbar
    PYZBAR_AVAILABLE = True
except ImportError:
    PYZBAR_AVAILABLE = False
    logger.warning("pyzbar not installed")


# ---------------------------------------------------------------------------
# Data classes
# ---------------------------------------------------------------------------

@dataclass
class BarcodeDetection:
    barcode_data: str
    barcode_type: str
    confidence: float
    bbox: tuple          # (x1, y1, x2, y2) in original frame coordinates
    crop_bgr: np.ndarray = field(repr=False)

    def crop_as_base64(self) -> str:
        """Return the cropped barcode region as a JPEG base64 string."""
        _, buf = cv2.imencode(".jpg", self.crop_bgr, [cv2.IMWRITE_JPEG_QUALITY, 90])
        return base64.b64encode(buf).decode("utf-8")

    def frame_as_base64(self, frame: np.ndarray) -> str:
        """Return the full frame (annotated) as a JPEG base64 string."""
        annotated = frame.copy()
        x1, y1, x2, y2 = self.bbox
        cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 255, 0), 2)
        cv2.putText(annotated, self.barcode_data, (x1, y1 - 8),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)
        _, buf = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 85])
        return base64.b64encode(buf).decode("utf-8")


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------

class BarcodePipeline:
    """
    YOLO v8n + ZXing barcode detection and decoding pipeline.

    Parameters
    ----------
    model_path : str
        Path to the YOLOv8 .pt weights file trained on barcodes.
        If None or file not found, falls back to full-frame decoding.
    conf_threshold : float
        YOLO confidence threshold (0-1).
    pad_ratio : float
        Fractional padding added around each YOLO crop (helps ZXing decode).
    sample_every : int
        Process every Nth frame when calling process_video().
    """

    def __init__(
        self,
        model_path: Optional[str] = None,
        conf_threshold: float = 0.25,
        pad_ratio: float = 0.10,
        sample_every: int = 5,
    ):
        self.conf_threshold = conf_threshold
        self.pad_ratio = pad_ratio
        self.sample_every = sample_every
        self.model = None

        if YOLO_AVAILABLE and model_path and os.path.isfile(model_path):
            try:
                self.model = YOLO(model_path)
                logger.info(f"[pipeline] YOLO model loaded from {model_path}")
            except Exception as e:
                logger.error(f"[pipeline] Failed to load YOLO model: {e}")
        else:
            logger.info("[pipeline] No YOLO model — using full-frame decode fallback")

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def process_frame(self, frame: np.ndarray) -> List[BarcodeDetection]:
        """
        Detect and decode all barcodes in a single BGR frame.
        Returns a list of BarcodeDetection objects (may be empty).
        """
        if self.model is not None:
            return self._yolo_then_decode(frame)
        return self._fullframe_decode(frame)

    def process_video(self, video_path: str) -> List[BarcodeDetection]:
        """
        Run the pipeline over every Nth frame of a video file.
        Returns ALL detections (including duplicates) so the view layer can count occurrences.
        """
        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError(f"Cannot open video: {video_path}")

        all_detections = []
        frame_idx = 0

        try:
            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                if frame_idx % self.sample_every == 0:
                    detections = self.process_frame(frame)
                    all_detections.extend(detections)

                frame_idx += 1
        finally:
            cap.release()

        # Count unique SKUs detected
        unique_skus = set(det.barcode_data for det in all_detections)
        logger.info(f"[pipeline] Processed {frame_idx} frames, found {len(all_detections)} total detections ({len(unique_skus)} unique SKUs)")
        return all_detections

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _yolo_then_decode(self, frame: np.ndarray) -> List[BarcodeDetection]:
        """Run YOLO, crop each box, decode with ZXing/pyzbar."""
        h, w = frame.shape[:2]
        results = self.model(frame, conf=self.conf_threshold, verbose=False)[0]

        detections = []
        seen_values = set()

        for box in results.boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            conf = float(box.conf[0])

            # Apply padding
            pad_x = int((x2 - x1) * self.pad_ratio)
            pad_y = int((y2 - y1) * self.pad_ratio)
            x1c = max(0, x1 - pad_x)
            y1c = max(0, y1 - pad_y)
            x2c = min(w, x2 + pad_x)
            y2c = min(h, y2 + pad_y)

            crop = frame[y1c:y2c, x1c:x2c]
            if crop.size == 0:
                continue

            # Upscale small crops for better barcode detection
            crop_h, crop_w = crop.shape[:2]
            if crop_w < 200 or crop_h < 100:
                # Upscale if too small
                scale = max(200 / crop_w, 100 / crop_h)
                crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
                logger.debug(f"[pipeline] Upscaled crop by {scale:.2f}x for better decoding")

            decoded = self._decode_crop(crop)
            for data, btype in decoded:
                if data and data not in seen_values:
                    seen_values.add(data)
                    detections.append(BarcodeDetection(
                        barcode_data=data,
                        barcode_type=btype,
                        confidence=conf,
                        bbox=(x1, y1, x2, y2),
                        crop_bgr=crop,
                    ))

        return detections

    def _fullframe_decode(self, frame: np.ndarray) -> List[BarcodeDetection]:
        """No YOLO — decode barcodes directly from the full frame."""
        h, w = frame.shape[:2]

        # Upscale small frames for better decode
        if w < 640:
            scale = 640 / w
            frame = cv2.resize(frame, None, fx=scale, fy=scale,
                               interpolation=cv2.INTER_CUBIC)

        decoded = self._decode_crop(frame)
        detections = []
        for data, btype in decoded:
            if data:
                detections.append(BarcodeDetection(
                    barcode_data=data,
                    barcode_type=btype,
                    confidence=1.0,
                    bbox=(0, 0, w, h),
                    crop_bgr=frame,
                ))
        return detections

    def _decode_crop(self, crop: np.ndarray) -> List[tuple]:
        """
        Try ZXing first, then pyzbar as fallback.
        Applies multiple preprocessing techniques for better decoding.
        Returns list of (barcode_data_str, barcode_type_str).
        """
        results = []

        # Convert to grayscale
        if len(crop.shape) == 3:
            gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        else:
            gray = crop

        # Generate multiple preprocessing variants for better detection
        preprocessing_variants = [
            gray,  # Original grayscale
            cv2.convertScaleAbs(gray, alpha=2.0, beta=0),  # High contrast
            cv2.convertScaleAbs(gray, alpha=1.5, beta=0),  # Medium contrast
        ]

        # Add histogram equalization variants
        try:
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
            enhanced_clahe = clahe.apply(gray)
            preprocessing_variants.append(enhanced_clahe)
        except Exception as e:
            logger.debug(f"[pipeline] CLAHE error: {e}")

        # Add thresholded variants (good for high-contrast barcodes)
        try:
            _, thresh_binary = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)
            preprocessing_variants.append(thresh_binary)
            _, thresh_inv = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY_INV)
            preprocessing_variants.append(thresh_inv)
        except Exception as e:
            logger.debug(f"[pipeline] Threshold error: {e}")

        # --- ZXing ---
        if ZXING_AVAILABLE:
            logger.debug(f"[pipeline] Trying ZXing with {len(preprocessing_variants)} preprocessing variants")
            for i, variant in enumerate(preprocessing_variants):
                try:
                    barcodes = read_barcodes(variant)
                    for b in barcodes:
                        text = b.text.strip()
                        if text:
                            logger.info(f"[pipeline] ZXing decoded (variant {i}): {text}")
                            results.append((text, str(b.format)))
                    if results:
                        return results  # Success - return immediately
                except Exception as e:
                    logger.debug(f"[pipeline] ZXing variant {i} error: {e}")
                    continue

        # --- pyzbar fallback ---
        if PYZBAR_AVAILABLE:
            logger.debug(f"[pipeline] Trying pyzbar with {len(preprocessing_variants)} preprocessing variants")
            for i, variant in enumerate(preprocessing_variants):
                try:
                    barcodes = pyzbar.decode(variant)
                    for b in barcodes:
                        if b.type == "QRCODE":
                            continue
                        text = b.data.decode("utf-8", errors="ignore").strip()
                        if text:
                            logger.info(f"[pipeline] pyzbar decoded (variant {i}): {text} ({b.type})")
                            results.append((text, b.type))
                    if results:
                        return results  # Success - return immediately
                except Exception as e:
                    logger.debug(f"[pipeline] pyzbar variant {i} error: {e}")
                    continue

        if not results:
            logger.debug(f"[pipeline] No barcode decoded from crop (size: {crop.shape})")

        return results