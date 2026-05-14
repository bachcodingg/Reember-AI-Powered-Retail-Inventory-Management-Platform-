from __future__ import annotations
import cv2
import numpy as np
import zxingcpp
from pathlib import Path
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Optional

_model = None

def get_model(weights_path: str = "best.pt"):
    from ultralytics import YOLO
    global _model
    if _model is None:
        _model = YOLO(weights_path)
    return _model


def extract_frames(video_path: str, every_n: int = 8):
    cap = cv2.VideoCapture(video_path)
    idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if idx % every_n == 0:
            yield frame
        idx += 1
    cap.release()


def yolo_detect_and_crop(model, frame: np.ndarray, conf: float = 0.4):
    """Returns list of (crop, bbox) tuples."""
    results = model.predict(frame, conf=conf, verbose=False)
    crops = []
    h, w = frame.shape[:2]
    for result in results:
        for box in result.boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            pad_x = int((x2 - x1) * 0.05)
            pad_y = int((y2 - y1) * 0.05)
            x1 = max(0, x1 - pad_x)
            y1 = max(0, y1 - pad_y)
            x2 = min(w, x2 + pad_x)
            y2 = min(h, y2 + pad_y)
            crop = frame[y1:y2, x1:x2]
            if crop.size > 0:
                crops.append((crop, (x1, y1, x2, y2)))
    return crops


def zxing_decode(crop: np.ndarray) -> Optional[str]:
    rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB) if len(crop.shape) == 3 else crop
    for r in zxingcpp.read_barcodes(rgb):
        if r.valid and "QRCode" not in str(r.format):
            return r.text
    return None


def bbox_iou(a: tuple, b: tuple) -> float:
    """Compute IoU between two (x1,y1,x2,y2) boxes."""
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0, ix2 - ix1) * max(0, iy2 - iy1)
    if inter == 0:
        return 0.0
    area_a = (ax2 - ax1) * (ay2 - ay1)
    area_b = (bx2 - bx1) * (by2 - by1)
    return inter / (area_a + area_b - inter)


@dataclass
class TrackedItem:
    barcode: str
    last_bbox: tuple
    last_seen_frame: int
    confirmed: bool = False      # True once seen in MIN_HITS separate frames
    hit_count: int = 1


def process_video_file(
    video_path: str,
    weights_path: str = "best.pt",
    every_n: int = 8,
    iou_threshold: float = 0.3,   # bbox overlap to consider "same item still in frame"
    gone_after_frames: int = 10,  # frames of absence before item is considered gone
    min_hits: int = 2,            # minimum frames a barcode must appear to be counted
):
    """
    Count distinct physical barcode items in a video.

    Strategy:
    - Track active barcodes by spatial position (IoU) across frames.
    - A barcode is counted once when it first appears and is confirmed (min_hits).
    - A tracked item is retired once it leaves the frame for gone_after_frames frames.
    - Re-entry of the same barcode value after retirement = a NEW physical item.

    Returns:
        {
          "match_summary": [{"sku_barcode": str, "matched_quantity": int}, ...],
          "total_scanned_frames": int,
          "unique_items_found": int,
        }
    """
    model = get_model(weights_path)

    # active_tracks: list of TrackedItem currently visible (or recently visible)
    active_tracks: list[TrackedItem] = []

    # final_counts[barcode] = number of distinct physical items counted
    final_counts: defaultdict[str, int] = defaultdict(int)

    frame_count = 0

    for frame in extract_frames(video_path, every_n=every_n):
        frame_count += 1
        crops = yolo_detect_and_crop(model, frame)

        # Decode all detections in this frame: list of (barcode, bbox)
        frame_detections: list[tuple[str, tuple]] = []
        for crop, bbox in crops:
            text = zxing_decode(crop)
            if text:
                frame_detections.append((text, bbox))

        matched_track_ids = set()

        for barcode, bbox in frame_detections:
            best_iou = 0.0
            best_idx = -1

            # Try to match to an existing active track for the SAME barcode
            for i, track in enumerate(active_tracks):
                if track.barcode != barcode:
                    continue
                iou = bbox_iou(bbox, track.last_bbox)
                if iou > best_iou:
                    best_iou = iou
                    best_idx = i

            if best_idx >= 0 and best_iou >= iou_threshold:
                # Update existing track
                track = active_tracks[best_idx]
                track.last_bbox = bbox
                track.last_seen_frame = frame_count
                track.hit_count += 1
                matched_track_ids.add(best_idx)

                # Confirm and count on reaching min_hits
                if not track.confirmed and track.hit_count >= min_hits:
                    track.confirmed = True
                    final_counts[barcode] += 1
            else:
                # New spatial position for this barcode → new physical item track
                new_track = TrackedItem(
                    barcode=barcode,
                    last_bbox=bbox,
                    last_seen_frame=frame_count,
                )
                active_tracks.append(new_track)
                matched_track_ids.add(len(active_tracks) - 1)

        # Retire tracks that haven't been seen recently
        active_tracks = [
            t for t in active_tracks
            if (frame_count - t.last_seen_frame) <= gone_after_frames
        ]

    # Count any confirmed-but-not-yet-retired tracks at video end
    # (already counted via final_counts above — nothing extra needed)

    summary = [
        {"sku_barcode": k, "matched_quantity": v}
        for k, v in final_counts.items()
    ]

    return {
        "match_summary": summary,
        "total_scanned_frames": frame_count,
        "unique_items_found": len(summary),
    }