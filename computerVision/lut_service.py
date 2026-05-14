"""
lut_service.py

Realtime LUT Premium integration for item/object detection.

This service calls the LUT endpoint to detect items from video,
complementing the barcode-specific YOLO+ZXing pipeline.

Flow:
    video file
        -> POST to LUT /analyze/items endpoint
        -> Parse response for items: [{ item_name, brand, model, category, confidence, count, crop }]
"""

import logging
import requests
from typing import List, Dict, Optional

logger = logging.getLogger(__name__)

LUT_BASE_URL = "http://reember-students-rt-alb-356715013.us-east-1.elb.amazonaws.com"


def send_video_to_lut(
    video_path: str,
    include_crop_base64: bool = True,
    include_raw_payload: bool = False,
    compress_for_gemini: bool = True,
    timeout: int = 1800,
) -> Optional[Dict]:
    """
    Send video to LUT Premium /analyze/items endpoint and return detected items.

    Args:
        video_path: Path to local video file
        include_crop_base64: Include base64 crop previews in response
        include_raw_payload: Include raw Gemini payload fragments
        compress_for_gemini: Enable ffmpeg recompression before Gemini upload
        timeout: HTTP timeout in seconds (max 1800)

    Returns:
        List of items or None if failed:
        [
            {
                "item_name": "Laptop",
                "brand": "Apple",
                "model": "MacBook Air",
                "category": "electronics",
                "confidence": 0.95,
                "count": 1,
                "crop": {
                    "status": "ready",
                    "bbox_normalized": [0.0, 0.0, 1.0, 1.0]
                }
            },
            ...
        ]
    """
    try:
        endpoint = f"{LUT_BASE_URL.rstrip('/')}/analyze/items"

        with open(video_path, 'rb') as f:
            content_type = 'video/mp4'

            files = {
                'video_file': (video_path, f, content_type)
            }

            data = {
                'include_crop_base64': str(include_crop_base64).lower(),
                'include_raw_payload': str(include_raw_payload).lower(),
                'compress_for_gemini': str(compress_for_gemini).lower(),
            }

            logger.info(f"[LUT] Sending video to {endpoint}...")

            response = requests.post(
                endpoint,
                files=files,
                data=data,
                timeout=timeout
            )

            if not response.ok:
                logger.error(f"[LUT] Request failed with HTTP {response.status_code}: {response.text[:200]}")
                return None

            result = response.json()

            items = result if isinstance(result, list) else result.get('items', [])

            logger.info(f"[LUT] Successfully detected {len(items)} items from video")
            if items:
                for i, item in enumerate(items):
                    logger.debug(f"[LUT] Item {i+1}: {item.get('item_name')} (brand: {item.get('brand')}, confidence: {item.get('confidence')})")
            return items

    except Exception as e:
        logger.error(f"[LUT] Error sending video to LUT: {e}")
        return None


def send_video_to_lut_full(
    video_path: str,
    include_crop_base64: bool = False,
    include_raw_payload: bool = False,
    compress_for_gemini: bool = True,
    timeout: int = 1800,
) -> Optional[Dict]:
    """
    Send video to LUT Premium /process endpoint and return full response.

    Returns full payload including metadata, model names, timings, and items.

    Returns:
        {
            "status": "completed",
            "video": { "filename": "...", "duration_seconds": 12.34 },
            "models": { "detector_model": "...", "crop_model": "..." },
            "timings": { "pipeline_total_s": 24.4 },
            "items": [ ... ]
        }
    """
    try:
        endpoint = f"{LUT_BASE_URL.rstrip('/')}/process"

        with open(video_path, 'rb') as f:
            content_type = 'video/mp4'

            files = {
                'video_file': (video_path, f, content_type)
            }

            data = {
                'include_crop_base64': str(include_crop_base64).lower(),
                'include_raw_payload': str(include_raw_payload).lower(),
                'compress_for_gemini': str(compress_for_gemini).lower(),
            }

            logger.info(f"[LUT] Sending video to {endpoint} (full processing)...")

            response = requests.post(
                endpoint,
                files=files,
                data=data,
                timeout=timeout
            )

            if not response.ok:
                logger.error(f"[LUT] Request failed with HTTP {response.status_code}: {response.text[:200]}")
                return None

            result = response.json()
            logger.info(f"[LUT] Full processing complete: status={result.get('status')}, items={len(result.get('items', []))}")

            return result

    except Exception as e:
        logger.error(f"[LUT] Error calling LUT /process: {e}")
        return None


def check_lut_health() -> bool:
    """
    Check if LUT service is healthy.

    Returns:
        True if /healthz returns {"ok": true}, False otherwise
    """
    try:
        endpoint = f"{LUT_BASE_URL.rstrip('/')}/healthz"
        response = requests.get(endpoint, timeout=5)

        if response.ok:
            data = response.json()
            is_healthy = data.get('ok') is True
            logger.info(f"[LUT] Health check: {'✓ OK' if is_healthy else '✗ NOT OK'}")
            return is_healthy

        logger.warning(f"[LUT] Health check failed: HTTP {response.status_code}")
        return False

    except Exception as e:
        logger.error(f"[LUT] Health check error: {e}")
        return False


def normalize_lut_items(items: List[Dict]) -> List[Dict]:
    """
    Normalize LUT items to a consistent format for merging with barcode detections.

    Args:
        items: Raw items from LUT response

    Returns:
        Normalized items: [{ "item_name", "brand", "model", "category", "confidence", "count" }, ...]
    """
    normalized = []

    for item in items:
        if not item:
            continue

        normalized_item = {
            "item_name": item.get("item_name", "Unknown"),
            "brand": item.get("brand", ""),
            "model": item.get("model", ""),
            "category": item.get("category", ""),
            "confidence": float(item.get("confidence", 0.0)),
            "count": int(item.get("count", 1)),
            "source": "lut",  # Mark as LUT origin
        }

        normalized.append(normalized_item)

    return normalized
