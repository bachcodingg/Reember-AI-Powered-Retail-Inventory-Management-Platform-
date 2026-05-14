import os
import json
import base64
import cv2
import numpy as np
from collections import Counter
from pyzbar import pyzbar
import logging
import time
import uuid 

import tempfile
import requests
import threading
from concurrent.futures import ThreadPoolExecutor
from .barcode_pipeline import BarcodePipeline
from .lut_service import send_video_to_lut, normalize_lut_items, check_lut_health

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.utils import timezone

from rest_framework import viewsets
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.decorators import api_view, permission_classes
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404

from .models import Video, ProcessingJob, DetectionResult, InventoryItem
from inventory.models import InventorySession
from .serializers import InventorySessionSerializer, InventoryItemSerializer
from api.services import run_sql, execute_sql, escape_literal

from django.conf import settings
from .yolo_worker import process_video_file


VIDEO_DIR = os.path.join(settings.BASE_DIR, "video_storage")

if not os.path.exists(VIDEO_DIR):
    os.makedirs(VIDEO_DIR)

APPRUNNER_BASE = getattr(settings, "BACKEND_BASE_URL",
                         "https://rs7vip8vmn.us-east-1.awsapprunner.com").rstrip("/")
YOLO_MODEL_PATH = getattr(settings, "YOLO_MODEL_PATH", None)

logger = logging.getLogger(__name__)

_pipeline = None

def get_pipeline():
    global _pipeline
    if _pipeline is None:
        _pipeline = BarcodePipeline(model_path=YOLO_MODEL_PATH, conf_threshold=0.25, pad_ratio=0.10, sample_every=5)
    return _pipeline

@csrf_exempt
def upload_video(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)

    title = request.POST.get("title")
    file_base64 = request.POST.get("file")

    if not file_base64:
        return JsonResponse({"error": "missing file"}, status=400)

    video = Video.objects.create(
        title=title or "Untitled",
        file_base64=file_base64,
        uploader=request.user if request.user.is_authenticated else None
    )

    return JsonResponse({
        "message": "video uploaded",
        "video_id": str(video.id)
    })

def _resolve_video_path(video_id):
    local = os.path.join(VIDEO_DIR, os.path.basename(video_id))
    if os.path.isfile(local):
        return local, None
    if os.path.isfile(video_id):
        return video_id, None
    try:
        stream_url = f"{APPRUNNER_BASE}/api/videos/stream?key={requests.utils.quote(video_id)}"
        resp = requests.get(stream_url, timeout=10)
        if resp.ok:
            presign_url = resp.json().get("presigned_url") or resp.json().get("url") or resp.json().get("stream_url")
            if presign_url:
                video_resp = requests.get(presign_url, timeout=120, stream=True)
                if video_resp.ok:
                    suffix = ".mp4" if video_id.endswith(".mp4") else ".webm"
                    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
                    for chunk in video_resp.iter_content(chunk_size=8192):
                        tmp.write(chunk)
                    tmp.close()
                    return tmp.name, tmp.name
    except requests.RequestException as e:
        logger.warning(f"[_resolve_video_path] Failed to fetch stream: {e}")
    return None, None
  
# TODO: figure out what to do with barcodes of new items, because LUT items use compound keys like "ItemName_Brand_Model" 

def _update_catalog_stock(barcode, quantity_added, session_id, custom_name=None, user_id=None):
    try:
        from api.services import run_sql, execute_sql, escape_literal

        is_lut_key = "_" in barcode and not barcode.isdigit()

        # Helper to format SQL values - NULL stays unquoted, others are quoted
        def fmt_sql(value):
            escaped = escape_literal(value)
            if escaped == "NULL":
                return "NULL"
            return f"'{escaped}'"

        results = run_sql(f"""
            SELECT id, name, store_id, sku, barcode, brand, category, pack_size, current_stock, low_stock_threshold, notes
            FROM items
            WHERE TRIM(barcode) = '{escape_literal(barcode)}' AND is_archived = FALSE
            LIMIT 1
        """)


        if not results or len(results) == 0:
            name = barcode
            brand_val = ""
            category_val = ""
            if custom_name:
                parts = dict(
                    part.split(":", 1) for part in custom_name.split(" | ") if ":" in part
                )
                name = parts.get("Name", barcode).strip()
                brand_val = parts.get("Brand", "").strip()
                category_val = parts.get("Category", "").strip()

            real_barcode = barcode if not is_lut_key else f"LUT-{uuid.uuid4().hex[:10].upper()}"

            # First, insert the item
            insert_sql = f"""
                INSERT INTO items (
                    name, store_id, sku, barcode, brand, category,
                    current_stock, low_stock_threshold, notes, is_archived
                )
                VALUES (
                    {fmt_sql(name)},
                    1,
                    {fmt_sql(real_barcode)},
                    {fmt_sql(real_barcode)},
                    {fmt_sql(brand_val)},
                    {fmt_sql(category_val)},
                    {int(quantity_added)},
                    0,
                    {fmt_sql(f"Created from video detection (session: {session_id})")},
                    FALSE
                )
                ON CONFLICT (barcode) DO NOTHING
                RETURNING id, name, barcode, current_stock
            """

            response = execute_sql(insert_sql)
            logger.info(f"[stock_update] INSERT response: {response.status_code} | {response.text[:500]}")

            # Check for HTTP errors
            if not response.ok:
                error_msg = f"HTTP {response.status_code}: {response.text[:300]}"
                logger.error(f"[stock_update] INSERT failed with HTTP error: {error_msg}")
                return {"ok": False, "barcode": real_barcode, "created": False, "error": error_msg}

            # Check response body for SQL errors even if HTTP 200
            try:
                resp_data = response.json()
                if isinstance(resp_data, dict) and resp_data.get("error"):
                    logger.error(f"[stock_update] INSERT returned error in body: {resp_data.get('error')}")
                    return {"ok": False, "barcode": real_barcode, "created": False, "error": resp_data.get("error")}
            except (json.JSONDecodeError, ValueError) as e:
                logger.warning(f"[stock_update] Failed to parse response JSON on INSERT: {e}")

            # Get the inserted item
            verify = run_sql(f"SELECT id, name, barcode FROM items WHERE barcode = '{escape_literal(real_barcode)}' LIMIT 1")
            logger.info(f"[stock_update] Verify after insert: {verify}")

            # If item was inserted, log to change_log
            if verify and len(verify) > 0:
                item_id = verify[0].get("id")
                changes_json = json.dumps({
                    "name": name,
                    "barcode": real_barcode,
                    "quantity_added": int(quantity_added),
                    "session_id": session_id
                })
                change_log_sql = f"""
                    INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
                    VALUES (
                        {item_id},
                        'INSERT',
                        'product',
                        {fmt_sql(user_id)},
                        {fmt_sql(changes_json)}::jsonb
                    )
                """
                try:
                    execute_sql(change_log_sql)
                    logger.info(f"[stock_update] change_log inserted for item {item_id}")
                except Exception as e:
                    logger.error(f"[stock_update] Failed to log to change_log: {e}")

            return {"ok": len(verify) > 0, "barcode": real_barcode, "created": True, "new_stock": quantity_added}

        product = results[0]
        product_id = int(product.get("id"))
        current_stock = int(product.get("current_stock", 0))
        new_stock = current_stock + int(quantity_added)

        update_sql = f"""
            WITH old AS (
                SELECT * FROM items WHERE id = {product_id}
            ),
            updated AS (
                UPDATE items
                SET current_stock = {new_stock}
                WHERE id = {product_id}
                AND is_archived = FALSE
                RETURNING id, barcode, current_stock
            )
            INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
            SELECT
                updated.id,
                'VIDEO_DETECTION',
                'product',
                {fmt_sql(user_id)},
                jsonb_build_object(
                    'before', row_to_json(old),
                    'after', row_to_json(updated),
                    'quantity_added', {int(quantity_added)},
                    'session_id', {fmt_sql(session_id)}
                )
            FROM updated
            LEFT JOIN old ON TRUE
        """

        response = execute_sql(update_sql)
        logger.info(f"[stock_update] UPDATE response: {response.status_code} | {response.text[:500]}")

        # Check if response indicates an error
        if not response.ok:
            error_msg = f"HTTP {response.status_code}: {response.text[:300]}"
            logger.error(f"[stock_update] UPDATE failed with HTTP error: {error_msg}")
            return {"ok": False, "barcode": barcode, "error": error_msg}

        # Also check response body for SQL errors even if HTTP 200
        try:
            resp_data = response.json()
            if isinstance(resp_data, dict) and resp_data.get("error"):
                logger.error(f"[stock_update] UPDATE returned error in body: {resp_data.get('error')}")
                return {"ok": False, "barcode": barcode, "error": resp_data.get("error")}
        except (json.JSONDecodeError, ValueError) as e:
            logger.warning(f"[stock_update] Failed to parse response JSON on UPDATE: {e}")

        return {"ok": response.ok, "barcode": barcode, "old_stock": current_stock, "new_stock": new_stock}

    except Exception as e:
        logger.error(f"[stock_update] Failed for {barcode}: {e}", exc_info=True)
        return {"ok": False, "barcode": barcode, "error": str(e)}
    

def _send_to_apprunner(det, video_id, user_id, request):
    if not user_id:
        return {"ok": False, "barcode": det.barcode_data, "error": "no user_id"}
    auth = request.headers.get("Authorization", "")
    headers = {"Content-Type": "application/json"}
    if auth:
        headers["Authorization"] = auth
    try:
        resp = requests.post(f"{APPRUNNER_BASE}/api/items/process-image",
                             json={"user_id": user_id, "image_data": det.crop_as_base64(),
                                   "video_id": video_id, "item_name": det.barcode_data, "count": 1},
                             headers=headers, timeout=30)
        return {"ok": resp.ok, "barcode": det.barcode_data, "response": resp.json() if resp.content else {}}
    except Exception as e:
        return {"ok": False, "barcode": det.barcode_data, "error": str(e)}


def _send_to_apprunner_with_retry(det, video_id, user_id, request, max_retries=3):
    """Retry failed AppRunner submissions with exponential backoff."""
    for attempt in range(max_retries):
        result = _send_to_apprunner(det, video_id, user_id, request)
        if result.get("ok"):
            logger.info(f"[apprunner] Barcode {det.barcode_data} sent successfully on attempt {attempt + 1}")
            return result
        if attempt < max_retries - 1:
            wait_time = 2 ** attempt 
            logger.warning(f"[apprunner] Retry for {det.barcode_data} in {wait_time}s (attempt {attempt + 1}/{max_retries})")
            time.sleep(wait_time)
    logger.error(f"[apprunner] Failed to send {det.barcode_data} after {max_retries} retries")
    return result

def _resolve_user_id(request):
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None

    try:
        resp = requests.get(
            f"{APPRUNNER_BASE}/api/auth/me",
            headers={"Authorization": auth},
            timeout=5
        )
        if resp.ok:
            data = resp.json()
            return (
                (data.get("user") or {}).get("sub") or
                (data.get("user") or {}).get("user_id")
            )
    except requests.RequestException as e:
        logger.warning(f"[_resolve_user_id] Failed to verify auth token: {e}")

    return None


def _merge_barcode_and_lut_results(barcode_detections, lut_items):
    """
    Intelligently merge barcode detections and LUT general item detections.

    Args:
        barcode_detections: List of barcode DetectionResult objects
        lut_items: List of LUT detected items

    Returns:
        Merged match_summary combining both sources
    """
    merged = {}
    lut_used = set()  # Track which LUT items have been used

    # Process barcode detections (primary source)
    for det in barcode_detections:
        barcode = det.barcode_data
        if barcode not in merged:
            # Extract crop as base64
            try:
                crop_base64 = det.crop_as_base64()
                crop_data = f"data:image/jpeg;base64,{crop_base64}" if crop_base64 else None
            except Exception as e:
                logger.warning(f"[_merge_barcode_and_lut_results] Failed to encode barcode crop: {e}")
                crop_data = None

            merged[barcode] = {
                "sku_barcode": barcode,
                "matched_quantity": 0,
                "barcode_type": det.barcode_type,
                "confidence": det.confidence,
                "source": "barcode",
                "item_name": barcode,  # Default to barcode
                "brand": "",
                "model": "",
                "category": "",
                "crop_image": crop_data
            }
        merged[barcode]["matched_quantity"] += 1

    # Process LUT items (supplementary/enrichment source)
    # Strategy: If ONLY 1 barcode detected and 1 LUT item, enrich the barcode.
    # Otherwise, add LUT items as separate entries.
    if len(merged) == 1 and len(lut_items) == 1:
        # Single barcode + single LUT item: perfect match, enrich the barcode
        barcode = list(merged.keys())[0]
        item = lut_items[0]
        merged[barcode].update({
            "item_name": item.get("item_name", merged[barcode]["item_name"]),
            "brand": item.get("brand", ""),
            "model": item.get("model", ""),
            "category": item.get("category", ""),
            "lut_confidence": item.get("confidence", 0.0),
            "source": "barcode+lut"
        })
        lut_used.add(0)

    # Add remaining LUT items as separate entries (not matched to barcodes)
    for idx, item in enumerate(lut_items):
        if idx in lut_used:
            continue

        item_key = f"{item.get('item_name', 'Unknown')}_{item.get('brand', '')}_{item.get('model', '')}"

        # Only add if not already in merged
        if item_key not in merged:
            # Extract crop from LUT if available
            crop_data = None
            try:
                crop_info = item.get("crop", {})
                if crop_info.get("status") == "ready" and crop_info.get("image_base64"):
                    crop_b64 = crop_info.get("image_base64")
                    crop_data = crop_b64 if crop_b64.startswith("data:") else f"data:image/jpeg;base64,{crop_b64}"
            except Exception as e:
                logger.warning(f"[_merge_barcode_and_lut_results] Failed to extract LUT crop data: {e}")

            merged[item_key] = {
                "sku_barcode": item_key,
                "matched_quantity": item.get("count", 1),
                "item_name": item.get("item_name", "Unknown"),
                "brand": item.get("brand", ""),
                "model": item.get("model", ""),
                "category": item.get("category", ""),
                "confidence": item.get("confidence", 0.0),
                "barcode_type": "general_item",
                "source": "lut",
                "crop_image": crop_data
            }

    return list(merged.values())

@api_view(["POST"])
@permission_classes([IsAuthenticated]) 
def process_video(request):
    """
    Process video for barcode and item detection (hybrid mode - always enabled).

    Priority 3: Runs YOLO+ZXing for barcodes + LUT for general items by default.

    Body: {
        video_id,
        session_id?
    }
    Returns: {
        match_summary (includes barcode + LUT items),
        total_scanned,
        unique_items,
        video_id,
        session_id,
        detection_sources (breakdown of sources)
    }
    """
    video_id = request.data.get("video_id")
    session_id = request.data.get("session_id")  # Optional: link to existing session

    if not video_id:
        logger.warning("[process_video] Missing video_id in request")
        return Response({"error": "video_id is required"}, status=400)

    user_id = _resolve_user_id(request)
    video_path, tmp_file = _resolve_video_path(video_id)

    if video_path is None:
        logger.error(f"[process_video] Could not resolve video path for {video_id}")
        return Response({"error": f"Could not resolve video: {video_id}"}, status=404)

    try:
        pipeline_start = time.time()
        logger.info(f"[process_video] Starting hybrid processing (barcode + LUT) for video_id={video_id}, session_id={session_id}")

        # Run YOLO + ZXing barcode detection (primary)
        barcode_start = time.time()
        barcode_detections = get_pipeline().process_video(video_path)
        barcode_time = time.time() - barcode_start
        logger.info(f"[process_video] Barcode detection completed in {barcode_time:.2f}s")

        lut_items = []

        # Always run LUT for general item detection (supplementary)
        logger.info("[process_video] Running LUT for general item detection...")
        lut_start = time.time()
        lut_items = send_video_to_lut(video_path) or []
        lut_time = time.time() - lut_start
        logger.info(f"[process_video] LUT detection completed in {lut_time:.2f}s")

        if lut_items:
            lut_items = normalize_lut_items(lut_items)
            logger.info(f"[process_video] LUT detected {len(lut_items)} general items: {[i.get('item_name') for i in lut_items]}")
        else:
            logger.info("[process_video] LUT returned no items")

        logger.info(f"[process_video] Barcode detections: {len(barcode_detections or [])} ({[d.barcode_data for d in (barcode_detections or [])]})")
        logger.info(f"[process_video] LUT detections: {len(lut_items)} ({[i.get('item_name') for i in lut_items]})")

        # Merge results if we have detections from either source
        if not barcode_detections and not lut_items:
            logger.info(f"[process_video] No detections found (barcodes: {len(barcode_detections or [])}, lut: {len(lut_items or [])})")
            return Response({
                "match_summary": [],
                "total_scanned": 0,
                "unique_items": 0,
                "video_id": video_id,
                "session_id": session_id,
                "detection_sources": {"barcode": 0, "lut": 0},
                "message": "No items detected",
                "timing_s": {
                    "total": round(time.time() - pipeline_start, 2),
                    "barcode": round(barcode_time, 2),
                    "lut": round(lut_time, 2)
                }
            })

        logger.info(f"[process_video] Found {len(barcode_detections or [])} barcodes + {len(lut_items)} lut items")

        # Send barcode detections to AppRunner with retry logic
        errors = []
        for det in (barcode_detections or []):
            result = _send_to_apprunner_with_retry(det, video_id, user_id, request, max_retries=3)
            if not result.get("ok"):
                errors.append(result)
                logger.warning(f"[process_video] Failed to send barcode {det.barcode_data}: {result.get('error')}")

        # Merge barcode and LUT results
        match_summary = _merge_barcode_and_lut_results(barcode_detections or [], lut_items)

        total_time = time.time() - pipeline_start
        logger.info(f"[process_video] Processing complete: {len(match_summary)} unique items, {len(errors)} errors in {total_time:.2f}s")

        return Response({
            "message": "Processing completed.",
            "match_summary": match_summary,
            "total_scanned": len(barcode_detections or []),
            "unique_items": len(match_summary),
            "video_id": video_id,
            "session_id": session_id,
            "detection_sources": {
                "barcode": len(barcode_detections or []),
                "lut": len(lut_items)
            },
            "apprunner_errors": errors if errors else None,
            "timing_s": {
                "total": round(total_time, 2),
                "barcode": round(barcode_time, 2),
                "lut": round(lut_time, 2)
            }
        })

    except Exception as e:
        logger.exception(f"[process_video] Unexpected error processing {video_id}: {e}")
        return Response({
            "error": f"Processing failed: {str(e)}"
        }, status=500)
    finally:
        if tmp_file:
            try:
                os.unlink(tmp_file)
                logger.debug(f"[process_video] Cleaned up temporary file {tmp_file}")
            except OSError as e:
                logger.warning(f"[process_video] Failed to clean up temp file: {e}")


# ============================================================================
# LUT Premium Health Check (NEW)
# ============================================================================

@api_view(["GET"])
def lut_health(request):
    """
    Check if LUT Premium service is available and healthy.

    Returns: { ok: bool, message: string }
    """
    try:
        is_healthy = check_lut_health()
        return Response({
            "ok": is_healthy,
            "message": "LUT service is healthy" if is_healthy else "LUT service is unavailable"
        }, status=200 if is_healthy else 503)
    except Exception as e:
        logger.error(f"[lut_health] Error: {e}")
        return Response({
            "ok": False,
            "message": f"Health check failed: {str(e)}"
        }, status=500)


# ============================================================================
# PRIORITY 2: Create Inventory Session (called before upload)
# ============================================================================

@api_view(["POST"])
def create_inventory_session(request):
    """
    Priority 2: Create a new inventory counting session before video upload.

    This creates a database record to track the entire workflow:
    upload → detection → approval → catalog update.

    Body: { location_id?, zone_id?, name? }
    Returns: { session_id, session_code, video_id }
    """
    try:
        from inventory.models import Location, Zone
        from datetime import datetime
        import uuid

        logger.info(f"[create_session] User: {request.user}, Authenticated: {request.user.is_authenticated}")

        location_id = request.data.get("location_id")
        zone_id = request.data.get("zone_id")
        name = request.data.get("name") or f"Stock Count {datetime.now().strftime('%Y-%m-%d %H:%M')}"

        # Generate unique session code
        session_code = f"SC-{int(datetime.now().timestamp())}-{uuid.uuid4().hex[:8]}"

        # Create session
        created_by_user = request.user if request.user.is_authenticated else None
        session = InventorySession.objects.create(
            session_code=session_code,
            name=name,
            status=InventorySession.Status.DRAFT,
            created_by=created_by_user,
            location=Location.objects.get(id=location_id) if location_id else None,
            zone=Zone.objects.get(id=zone_id) if zone_id else None,
        )

        logger.info(f"[create_session] Created session {session.id} with code {session_code}, created_by={created_by_user}")

        return Response({
            "session_id": str(session.id),
            "session_code": session.session_code,
            "name": session.name,
            "message": "Session created. Ready for video upload."
        }, status=201)

    except Exception as e:
        logger.exception(f"[create_session] Failed to create session: {e}")
        return Response({"error": f"Failed to create session: {str(e)}"}, status=500)


# ============================================================================
# Get session items for historical session viewing
# ============================================================================

@api_view(["GET"])
def get_session_items(request, session_id):
    """
    Fetch inventory items for a given session.
    Used to display historical session results.

    Returns: { status: "draft|finalized", items: [{ sku_barcode, matched_quantity }, ...] }
    """
    try:
        logger.info(f"[get_session_items] Fetching items for session {session_id}")

        session = InventorySession.objects.get(id=session_id)
        items = InventoryItem.objects.filter(session=session).values('sku_barcode', 'quantity')

        # Transform to match the format expected by frontend
        result_items = [
            {
                'sku_barcode': item['sku_barcode'],
                'matched_quantity': item['quantity']
            }
            for item in items
        ]

        logger.info(f"[get_session_items] Found {len(result_items)} items for session {session_id}, status={session.status}")
        return Response({
            'status': session.status,
            'items': result_items
        })

    except InventorySession.DoesNotExist:
        logger.warning(f"[get_session_items] Session not found: {session_id}")
        return Response({"error": "Session not found"}, status=404)
    except Exception as e:
        logger.exception(f"[get_session_items] Error fetching session items: {e}")
        return Response({"error": str(e)}, status=500)


# ============================================================================
# PRIORITY 1: Accept/Finalize Detected Items (save to catalog)
# ============================================================================

@api_view(["POST"])
def accept_detections(request):
    try:
        session_id = request.data.get("session_id")
        video_id = request.data.get("video_id")
        items = request.data.get("items", [])

        # Get user_id from request
        user_id = None
        if request.user and request.user.is_authenticated:
            try:
                user_id = request.user.profile.external_id
            except AttributeError:
                user_id = str(request.user.id)

        if not session_id:
            return Response({"error": "session_id is required"}, status=400)
        if not items or len(items) == 0:
            return Response({"error": "No items to approve"}, status=400)

        try:
            session = InventorySession.objects.get(id=session_id)
        except Exception as e:
            logger.error(f"[accept] Failed to get session {session_id}: {e}")
            return Response({"error": f"Session not found: {str(e)}"}, status=404)

        if request.user and request.user.is_authenticated:
            if session.created_by and session.created_by != request.user and not request.user.is_staff:
                return Response({"error": "Not authorized to modify this session"}, status=403)
        else:
            logger.warning(f"[accept] Unauthenticated request to approve session {session_id}")

        if video_id:
            try:
                video_uuid = uuid.UUID(video_id)
                session.source_video_id = video_uuid
                session.save(update_fields=["source_video_id"])
            except (ValueError, TypeError):
                logger.warning(f"[accept] video_id is not a valid UUID: {video_id}")
                session.notes = (session.notes or "") + f"\nSource video: {video_id}"
                session.save(update_fields=["notes"])

        created_items = []  
        for item_data in items:
            try:
                sku = item_data.get("sku") or item_data.get("sku_barcode")
                quantity = item_data.get("quantity", 1)
                confidence = item_data.get("confidence", 1.0)
                custom_name = item_data.get("name", "")
                brand = item_data.get("brand", "")
                category = item_data.get("category", "")

                if not sku:
                    logger.warning(f"[accept] Skipping item without SKU: {item_data}")
                    continue

                note_parts = [f"Auto-detected (confidence: {confidence:.2f})"]
                if custom_name:
                    note_parts.append(f"Name: {custom_name}")
                if brand:
                    note_parts.append(f"Brand: {brand}")
                if category:
                    note_parts.append(f"Category: {category}")
                note = " | ".join(note_parts)

                inv_item = InventoryItem.objects.create(
                    session=session,
                    sku_barcode=sku,
                    quantity=int(quantity),
                    is_manual_override=False,
                    note=note,
                )
                created_items.append((inv_item, note))
                logger.debug(f"[accept] Created item {inv_item.id}: {sku} x{quantity}")
            except Exception as item_err:
                logger.error(f"[accept] Failed to create item from {item_data}: {item_err}")
                continue

        try:
            session.distinct_products_count = len(created_items)
            session.total_quantity = sum(item.quantity for item, _ in created_items)
            session.finalize()
            logger.info(f"[accept] Finalized session {session.id} with {len(created_items)} items")
        
            flagged_items = []
            failed_updates = []
            for inv_item, note in created_items:
                try:
                    logger.info(f"[accept] Attempting to update stock for {inv_item.sku_barcode} with quantity {inv_item.quantity}")

                    result = _update_catalog_stock(
                        inv_item.sku_barcode,
                        inv_item.quantity,
                        session.id,
                        custom_name=note,
                        user_id=user_id,
                    )

                    logger.info(f"[accept] Stock update result: {result}")

                    if result.get("ok"):
                        logger.info(f"[accept] Stock updated for {inv_item.sku_barcode}: {result.get('new_stock')}")

                        is_lut_item = inv_item.sku_barcode.startswith("LUT-") or (
                            "_" in inv_item.sku_barcode and not inv_item.sku_barcode.isdigit()
                        )
                        if is_lut_item:
                            verify = run_sql(f"""
                                SELECT id FROM items
                                WHERE TRIM(barcode) = '{escape_literal(inv_item.sku_barcode.strip())}'
                                AND is_archived = FALSE
                                LIMIT 1
                            """)
                            if verify:
                                product_id = verify[0].get("id")
                                flag_sql = f"""
                                    INSERT INTO product_flags (product_id, flag_type, description, is_resolved)
                                    VALUES (
                                        {product_id},
                                        'needs_barcode',
                                        '{escape_literal(f"Item detected by vision AI but has no real barcode. Please scan the actual product barcode.")}',
                                        false
                                    )
                                    ON CONFLICT DO NOTHING
                                    RETURNING id;
                                """
                                execute_sql(flag_sql)
                                flagged_items.append(product_id)
                                logger.info(f"[accept] Flagged product {product_id} as needs_barcode")
                    else:
                        logger.warning(f"[accept] Stock update failed for {inv_item.sku_barcode}: {result.get('error')}")
                except Exception as stock_err:
                    logger.error(f"[accept] Error updating stock for {inv_item.sku_barcode}: {stock_err}")
                    continue

            # Clear catalog cache after items are approved so catalog refreshes with new stock
            try:
                from api.views import clear_catalog_cache
                from api.auth_utils import get_current_membership
                membership = get_current_membership(request)
                clear_catalog_cache(membership.store_id)
                logger.info(f"[accept] Cleared catalog cache for store {membership.store_id}")
            except Exception as cache_err:
                logger.warning(f"[accept] Failed to clear cache: {cache_err}")

            return Response({
                "message": "Detections approved and saved to inventory",
                "session_id": str(session.id),
                "session_code": session.session_code,
                "items_created": len(created_items),
                "total_quantity": session.total_quantity,
                "distinct_products": session.distinct_products_count,
            }, status=200)

        except Exception as finalize_err:
            logger.error(f"[accept] Failed to finalize session: {finalize_err}")
            raise

    except InventorySession.DoesNotExist:
        return Response({"error": "Session not found"}, status=404)
    except Exception as e:
        logger.exception(f"[accept] Failed to approve detections: {e}")
        return Response({"error": f"Failed to approve: {str(e)}"}, status=500)
    
    
def list_videos(request):

    videos = Video.objects.all().values(
        "id",
        "title",
        "created_at"
    )

    return JsonResponse({
        "videos": list(videos)
    })


def get_video(request, video_id):

    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return JsonResponse({"error": "not found"}, status=404)

    return JsonResponse({
        "id": str(video.id),
        "title": video.title,
        "file": video.file_base64
    })


@csrf_exempt
def rename_video(request, video_id):

    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)

    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return JsonResponse({"error": "not found"}, status=404)

    new_title = request.POST.get("title")

    video.title = new_title
    video.save()

    return JsonResponse({"message": "updated"})


@csrf_exempt
def delete_video(request, video_id):

    if request.method != "DELETE":
        return JsonResponse({"error": "DELETE required"}, status=400)

    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return JsonResponse({"error": "not found"}, status=404)

    video.delete()

    return JsonResponse({"message": "deleted"})


class BarcodeCropView(APIView):
    permission_classes = [IsAuthenticated]  
    def post(self, request):
        # 1. Receive the image file securely
        image_file = request.FILES.get('image')
        if not image_file:
            return Response({"error": "No image file provided in 'image' field"}, status=400)

        try:
            # 2. Decode the raw image bytes
            file_bytes = image_file.read()
            nparr = np.frombuffer(file_bytes, np.uint8)
            image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

            if image is None:
                return Response({"error": "Failed to decode the image file"}, status=400)

            # 3. Upscale low-resolution images for better detection
            if image.shape[1] < 600 or image.shape[0] < 600:
                image = cv2.resize(image, None, fx=2.5, fy=2.5, interpolation=cv2.INTER_CUBIC)
            
            img_h, img_w = image.shape[:2]

            # 4. Multi-scan mechanism (Original -> High contrast grayscale)
            barcodes = pyzbar.decode(image)
            if not barcodes:
                gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
                enhanced = cv2.convertScaleAbs(gray, alpha=1.5, beta=0)
                barcodes = pyzbar.decode(enhanced)

            cropped_results = []
            
            if barcodes:
                # 5. Filter out QR codes to only keep 1D barcodes
                valid_barcodes = [b for b in barcodes if b.type != 'QRCODE']
                
                for barcode in valid_barcodes:
                    x, y, w, h = barcode.rect
                    
                    # 6. Apply asymmetric padding (extra space at the bottom for text)
                    pad_w = int(w * 0.05)
                    pad_t = int(h * 0.05)
                    pad_b = int(h * 0.25)
                    
                    x1 = max(0, x - pad_w)
                    y1 = max(0, y - pad_t)
                    x2 = min(img_w, x + w + pad_w)
                    y2 = min(img_h, y + h + pad_b)
                    
                    crop = image[y1:y2, x1:x2]

                    # 7. Encode cropped image to Base64
                    if crop is not None and crop.size > 0:
                        _, buffer = cv2.imencode('.jpg', crop)
                        crop_b64 = base64.b64encode(buffer).decode('utf-8')
                        
                        cropped_results.append({
                            "barcode_data": barcode.data.decode('utf-8'),
                            "barcode_type": barcode.type,
                            "image_base64": f"data:image/jpeg;base64,{crop_b64}"
                        })

            return Response({
                "count": len(cropped_results),
                "results": cropped_results,
                "message": "Success" if cropped_results else "No valid 1D barcode found"
            }, status=200)

        except Exception as e:
            return Response({"error": f"Internal server error: {str(e)}"}, status=500)
        


class MatchBarcodeView(APIView):
    """
    API View to match and aggregate sequential barcode scans.
    Calculates the frequency of each detected SKU.
    """
    permission_classes = [IsAuthenticated] 
    def post(self, request):
        try:
            data = json.loads(request.body)
            barcodes = data.get('barcodes', [])
            
            if not barcodes:
                return Response({"error": "No barcodes provided in payload."}, status=400)
                
            # Aggregate barcode frequencies using Counter
            matched_results = dict(Counter(barcodes))
            
            summary = [
                {"sku_barcode": barcode, "matched_quantity": quantity}
                for barcode, quantity in matched_results.items()
            ]
            
            return Response({
                "message": "Matching completed successfully.",
                "total_scanned_frames": len(barcodes),
                "unique_items_found": len(summary),
                "match_summary": summary
            }, status=200)
            
        except Exception as e:
            return Response({"error": f"Internal Server Error: {str(e)}"}, status=500)
        
class InventorySessionViewSet(viewsets.ModelViewSet):
    """
    ViewSet for standard CRUD operations on Inventory Sessions.
    Returns sessions created by the authenticated user OR sessions without an owner.
    """
    serializer_class = InventorySessionSerializer
    authentication_classes = [SessionAuthentication]
    permission_classes = []

    def get_queryset(self):
        # from django.db.models import Q
        # user = self.request.user
        # logger.info(f"[InventorySessionViewSet] User: {user}, Authenticated: {user.is_authenticated}")

        # if user and user.is_authenticated:
        #     # Return sessions created by this user OR sessions without an owner
        #     qs = InventorySession.objects.filter(
        #         Q(created_by=user) | Q(created_by__isnull=True)
        #     ).order_by('-created_at')
        # else:
        #     # Return only sessions without an owner (unauthenticated sessions)
        #     qs = InventorySession.objects.filter(created_by__isnull=True).order_by('-created_at')

        # logger.info(f"[InventorySessionViewSet] Returning {qs.count()} sessions")
        # return qs
        return InventorySession.objects.filter(is_archived=False).order_by('-created_at')
        
class InventoryItemViewSet(viewsets.ModelViewSet):
    """
    ViewSet for standard CRUD operations on Inventory Items.
    Supports manual overrides and automatic detections.
    """
    queryset = InventoryItem.objects.all()
    serializer_class = InventoryItemSerializer