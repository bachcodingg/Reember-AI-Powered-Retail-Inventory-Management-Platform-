import urllib.parse
import requests
from django.conf import settings
from django.shortcuts import get_object_or_404
import uuid

from rest_framework import viewsets
from rest_framework.decorators import api_view, renderer_classes
from rest_framework.response import Response
from rest_framework import status
from rest_framework.renderers import JSONRenderer

from .models import Location, Zone, Detection
from .serializers import LocationSerializer, ZoneSerializer, DetectionSerializer
from django.utils import timezone
from .models import InventorySession
from .serializers import InventorySessionSerializer
from computerVision.serializers import InventoryItemSerializer

import logging
logger = logging.getLogger(__name__)

def _generate_session_code():
    stamp = timezone.now().strftime("%Y%m%d%H%M%S")
    return f"INV-{stamp}"


@api_view(["GET", "POST"])
def inventory_sessions(request):
    if request.method == "GET":
        qs = InventorySession.objects.filter(is_archived=False)
        session_status = request.GET.get("status")
        location_id = request.GET.get("location")
        zone_id = request.GET.get("zone")
        q = request.GET.get("q")
        if session_status:
            qs = qs.filter(status=session_status)
        if location_id:
            qs = qs.filter(location_id=location_id)
        if zone_id:
            qs = qs.filter(zone_id=zone_id)
        if q:
            qs = qs.filter(name__icontains=q) | qs.filter(session_code__icontains=q)
        serializer = InventorySessionSerializer(qs, many=True)
        return Response(serializer.data)

    payload = request.data.copy()
    if not payload.get("session_code"):
        payload["session_code"] = _generate_session_code()
    if not payload.get("name"):
        payload["name"] = f"Inventory Session {payload['session_code']}"
    serializer = InventorySessionSerializer(data=payload)
    if serializer.is_valid():
        session = serializer.save(
            created_by=request.user if request.user.is_authenticated else None
        )
        return Response(InventorySessionSerializer(session).data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["GET", "PATCH"])
def inventory_session_detail(request, session_id):
    try:
        session = InventorySession.objects.get(id=session_id)
    except InventorySession.DoesNotExist:
        return Response({"error": "Inventory session not found"}, status=404)
    if request.method == "GET":
        return Response(InventorySessionSerializer(session).data)
    if session.status == InventorySession.Status.ARCHIVED:
        return Response({"error": "Archived session cannot be edited"}, status=400)
    serializer = InventorySessionSerializer(session, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["GET"])
def inventory_session_items(request, session_id):
    """Get items for a specific inventory session"""
    try:
        session = InventorySession.objects.get(id=session_id)
    except InventorySession.DoesNotExist:
        return Response({"error": "Inventory session not found"}, status=404)

    items = session.items.all()
    serializer = InventoryItemSerializer(items, many=True)
    return Response({
        "session_id": str(session.id),
        "status": session.status,
        "items": serializer.data
    })


@api_view(["POST"])
def inventory_session_finalize(request, session_id):
    try:
        session = InventorySession.objects.get(id=session_id)
    except InventorySession.DoesNotExist:
        return Response({"error": "Inventory session not found"}, status=404)
    if session.status == InventorySession.Status.ARCHIVED:
        return Response({"error": "Archived session cannot be finalized"}, status=400)
    if session.status == InventorySession.Status.FINALIZED:
        return Response({"message": "Session already finalized"}, status=200)
    session.finalize()
    return Response(InventorySessionSerializer(session).data)


@api_view(["POST"])
def inventory_session_archive(request, session_id):
    try:
        session = InventorySession.objects.get(id=session_id)
    except InventorySession.DoesNotExist:
        return Response({"error": "Inventory session not found"}, status=404)
    session.archive()
    return Response({"archived": True, "id": str(session.id)})

@api_view(["DELETE"])
def clear_all_sessions(request):
    try:
        user = request.user
        if user and user.is_authenticated:
            deleted, _ = InventorySession.objects.filter(created_by=user).delete()
        else:
            deleted, _ = InventorySession.objects.filter(created_by__isnull=True).delete()
        
        logger.info(f"[clear_all_sessions] Deleted {deleted} sessions for user {user}")
        return Response({"deleted": deleted}, status=200)
    except Exception as e:
        logger.exception(f"[clear_all_sessions] Failed: {e}")
        return Response({"error": str(e)}, status=500)

# @api_view(["DELETE"])
# def clear_all_sessions(request):
#     try:
#         from django.db.models import Q
#         user = request.user
#         if user and user.is_authenticated:  
#             qs = InventorySession.objects.filter(
#                 Q(created_by=user) | Q(created_by__isnull=True)
#             )
#         else:
#             qs = InventorySession.objects.filter(created_by__isnull=True)
        
#         deleted, _ = qs.delete()
#         logger.info(f"[clear_all_sessions] Deleted {deleted} sessions for user {user}")
#         return Response({"deleted": deleted}, status=200)
#     except Exception as e:
#         logger.exception(f"[clear_all_sessions] Failed: {e}")
#         return Response({"error": str(e)}, status=500)

# ── Reference Images ──────────────────────────────────────────────────────────

def escape_sql_string(value: str) -> str:
    return value.replace("'", "''")

@api_view(["POST"])
@renderer_classes([JSONRenderer])
def get_upload_url(request):
    product_id = request.data.get("product_id")
    filename = request.data.get("filename", "image.jpg")
    content_type = request.data.get("content_type", "image/jpeg")
    try:
        product_id = int(product_id)
    except (TypeError, ValueError):
        return Response({"error": "Invalid product_id"}, status=status.HTTP_400_BAD_REQUEST)
    path = f"reference-images/product_{product_id}/{filename}"
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    if not base:
        return Response({"error": "EXTERNAL_DB_API is not set in .env"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    try:
        resp = requests.post(f"{base}/api/media/images/upload-url", json={"path": path, "content_type": content_type}, timeout=10)
    except Exception as e:
        return Response({"error": str(e)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    if resp.status_code != 200:
        return Response({"error": f"Company backend error: {resp.status_code}", "detail": resp.text}, status=status.HTTP_502_BAD_GATEWAY)
    data = resp.json()
    return Response({"upload_url": data.get("upload_url"), "path": data.get("key") or path, "content_type": content_type, "bucket": data.get("bucket", "reember-test-bucket")})


@api_view(["GET", "POST"])
@renderer_classes([JSONRenderer])
def product_reference_images(request, product_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    try:
        product_id = int(product_id)
    except (TypeError, ValueError):
        return Response({"error": "Invalid product_id"}, status=status.HTTP_400_BAD_REQUEST)
    if request.method == "GET":
        sql = f"SELECT * FROM public.reference_images WHERE product_id = {product_id} ORDER BY is_primary DESC, created_at DESC"
        resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
        images = resp.json().get("rows", [])
        result = []
        for img in images:
            fetch_url = None
            try:
                r = requests.get(f"{base}/api/media/images/fetch-url", params={"path": img["image_path"]}, timeout=5)
                if r.status_code == 200:
                    fetch_url = r.json().get("fetch_url")
            except Exception:
                pass
            img["fetch_url"] = fetch_url
            result.append(img)
        return Response(result)
    image_path = request.data.get("image_path")
    if not image_path:
        return Response({"error": "image_path is required"}, status=status.HTTP_400_BAD_REQUEST)
    image_path = escape_sql_string(image_path)
    check_sql = f"SELECT COUNT(*) as count FROM public.reference_images WHERE product_id = {product_id}"
    check_resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(check_sql)}", timeout=10)
    count = check_resp.json().get("rows", [{}])[0].get("count", 0)
    is_primary = str(int(count) == 0).lower()
    sql = f"INSERT INTO public.reference_images (product_id, image_path, is_primary) VALUES ({product_id}, '{image_path}', {is_primary}) RETURNING *"
    resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    row = resp.json().get("rows", [{}])[0]
    return Response(row, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@renderer_classes([JSONRenderer])
def reference_image_detail(request, image_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    try:
        image_id = str(uuid.UUID(str(image_id)))
    except ValueError:
        return Response({"error": "Invalid image_id"}, status=400)
    sql = f"SELECT * FROM public.reference_images WHERE image_id = '{image_id}'"
    resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    rows = resp.json().get("rows", [])
    if not rows:
        return Response({"error": "Image not found"}, status=404)
    img = rows[0]
    try:
        r = requests.get(f"{base}/api/media/images/fetch-url", params={"path": img["image_path"]}, timeout=5)
        if r.status_code == 200:
            img["fetch_url"] = r.json().get("fetch_url")
    except Exception:
        img["fetch_url"] = None
    return Response(img)


@api_view(["DELETE"])
@renderer_classes([JSONRenderer])
def reference_image_delete(request, image_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    try:
        image_id = str(uuid.UUID(str(image_id)))
    except ValueError:
        return Response({"error": "Invalid image_id"}, status=400)
    sql = f"DELETE FROM public.reference_images WHERE image_id = '{image_id}' RETURNING *"
    requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    return Response({"deleted": True, "image_id": str(image_id)})


@api_view(["POST"])
@renderer_classes([JSONRenderer])
def reference_image_set_primary(request, image_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    try:
        image_id = str(uuid.UUID(str(image_id)))
    except ValueError:
        return Response({"error": "Invalid image_id"}, status=400)
    get_sql = f"SELECT product_id FROM public.reference_images WHERE image_id = '{image_id}'"
    get_resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(get_sql)}", timeout=10)
    rows = get_resp.json().get("rows", [])
    if not rows:
        return Response({"error": "Image not found"}, status=404)
    product_id = rows[0]["product_id"]
    try:
        product_id = int(product_id)
    except (TypeError, ValueError):
        return Response({"error": "Invalid product_id in DB"}, status=500)
    reset_sql = f"UPDATE public.reference_images SET is_primary = false WHERE product_id = {product_id}"
    requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(reset_sql)}", timeout=10)
    set_sql = f"UPDATE public.reference_images SET is_primary = true WHERE image_id = '{image_id}'"
    requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(set_sql)}", timeout=10)
    return Response({"set_primary": True, "image_id": str(image_id)})


# ── Locations and Zones ───────────────────────────────────────────────────────

@api_view(["GET", "POST"])
@renderer_classes([JSONRenderer])
def locations(request):
    if request.method == "GET":
        qs = Location.objects.filter(is_archived=False)
        return Response(LocationSerializer(qs, many=True).data)
    serializer = LocationSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["GET", "PATCH"])
@renderer_classes([JSONRenderer])
def location_detail(request, loc_id):
    loc = get_object_or_404(Location, id=loc_id)
    if request.method == "GET":
        return Response(LocationSerializer(loc).data)
    serializer = LocationSerializer(loc, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["PATCH"])
@renderer_classes([JSONRenderer])
def location_archive(request, loc_id):
    loc = get_object_or_404(Location, id=loc_id)
    loc.is_archived = True
    loc.save(update_fields=["is_archived"])
    return Response({"archived": True, "id": str(loc.id)})


@api_view(["GET", "POST"])
@renderer_classes([JSONRenderer])
def zones(request):
    if request.method == "GET":
        qs = Zone.objects.filter(is_archived=False)
        return Response(ZoneSerializer(qs, many=True).data)
    serializer = ZoneSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["GET", "PATCH"])
@renderer_classes([JSONRenderer])
def zone_detail(request, zone_id):
    zone = get_object_or_404(Zone, id=zone_id)
    if request.method == "GET":
        return Response(ZoneSerializer(zone).data)
    serializer = ZoneSerializer(zone, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["PATCH"])
@renderer_classes([JSONRenderer])
def zone_archive(request, zone_id):
    zone = get_object_or_404(Zone, id=zone_id)
    zone.is_archived = True
    zone.save(update_fields=["is_archived"])
    return Response({"archived": True, "id": str(zone.id)})


@api_view(["GET"])
@renderer_classes([JSONRenderer])
def locations_with_zones(request):
    qs = Location.objects.filter(is_archived=False).prefetch_related("zones")
    return Response(LocationSerializer(qs, many=True).data)


# Teammate's DetectionViewSet
class DetectionViewSet(viewsets.ModelViewSet):
    queryset = Detection.objects.all()
    serializer_class = DetectionSerializer


# ── Notes / Flags — saved to company shared database ─────────────────────────

@api_view(["GET", "POST"])
@renderer_classes([JSONRenderer])
def product_flags(request, product_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    if request.method == "GET":
        sql = f"SELECT * FROM public.product_flags WHERE product_id = {product_id} ORDER BY created_at DESC"
        resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
        return Response(resp.json().get("rows", []))
    flag_type = request.data.get("flag_type")
    description = request.data.get("description", "")
    if not flag_type:
        return Response({"error": "flag_type is required"}, status=status.HTTP_400_BAD_REQUEST)
    safe_desc = description.replace("'", "''")
    sql = f"INSERT INTO public.product_flags (product_id, flag_type, description) VALUES ({product_id}, '{flag_type}', '{safe_desc}') RETURNING *"
    resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    row = resp.json().get("rows", [{}])[0]
    return Response(row, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@renderer_classes([JSONRenderer])
def flag_assign_barcode(request, flag_id):
    """
    Resolve a needs_barcode flag by assigning a real barcode to the product.
    Body: { barcode: string }
    """
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    from api.services import run_sql, execute_sql, escape_literal
    import urllib.parse

    new_barcode = (request.data.get("barcode") or "").strip()
    if not new_barcode:
        return Response({"error": "barcode is required"}, status=400)

    get_sql = f"SELECT id, product_id, flag_type, is_resolved FROM product_flags WHERE id = '{escape_literal(flag_id)}'"
    rows = run_sql(get_sql)
    if not rows:
        return Response({"error": "Flag not found"}, status=404)
    
    flag = rows[0]
    if flag.get("is_resolved"):
        return Response({"error": "Flag already resolved"}, status=400)
    if flag.get("flag_type") != "needs_barcode":
        return Response({"error": "Not a needs_barcode flag"}, status=400)

    product_id = flag.get("product_id")

    conflict_check = run_sql(f"""
        SELECT id, name FROM items 
        WHERE TRIM(barcode) = '{escape_literal(new_barcode)}' 
        AND is_archived = FALSE
        AND id != {product_id}
        LIMIT 1
    """)
    if conflict_check:
        existing = conflict_check[0]
        return Response({
            "error": f"Barcode already assigned to: {existing.get('name')}"
        }, status=409)

    update_sql = f"""
        UPDATE items 
        SET barcode = '{escape_literal(new_barcode)}',
            sku = '{escape_literal(new_barcode)}'
        WHERE id = {product_id}
        AND is_archived = FALSE
        RETURNING id, name, barcode, sku;
    """
    update_resp = execute_sql(update_sql)
    logger.info(f"[flag_assign_barcode] Update response: {update_resp.status_code} | {update_resp.text[:200]}")

    resolve_sql = f"""
        UPDATE product_flags 
        SET is_resolved = true, updated_at = NOW()
        WHERE id = '{escape_literal(flag_id)}'
        RETURNING id;
    """
    execute_sql(resolve_sql)

    return Response({
        "ok": True,
        "product_id": product_id,
        "new_barcode": new_barcode,
        "flag_id": flag_id,
        "message": "Barcode assigned and flag resolved"
    })


@api_view(["GET"])
@renderer_classes([JSONRenderer])
def unresolved_flags(request):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    sql = "SELECT * FROM public.product_flags WHERE is_resolved = false ORDER BY created_at DESC"
    resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    return Response(resp.json().get("rows", []))


@api_view(["PATCH"])
@renderer_classes([JSONRenderer])
def flag_resolve(request, flag_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    get_sql = f"SELECT is_resolved FROM public.product_flags WHERE id = '{flag_id}'"
    get_resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(get_sql)}", timeout=10)
    rows = get_resp.json().get("rows", [])
    if not rows:
        return Response({"error": "Flag not found"}, status=404)
    current = rows[0]["is_resolved"]
    new_val = "false" if current else "true"
    sql = f"UPDATE public.product_flags SET is_resolved = {new_val}, updated_at = NOW() WHERE id = '{flag_id}' RETURNING *"
    resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    row = resp.json().get("rows", [{}])[0]
    return Response(row)


@api_view(["GET", "POST"])
@renderer_classes([JSONRenderer])
def product_notes(request, product_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    if request.method == "GET":
        sql = f"SELECT * FROM public.product_notes WHERE product_id = {product_id} AND is_deleted = false ORDER BY created_at ASC"
        resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
        return Response(resp.json().get("rows", []))
    content = request.data.get("content")
    if not content:
        return Response({"error": "content is required"}, status=status.HTTP_400_BAD_REQUEST)
    safe_content = content.replace("'", "''")
    sql = f"INSERT INTO public.product_notes (product_id, content) VALUES ({product_id}, '{safe_content}') RETURNING *"
    resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    row = resp.json().get("rows", [{}])[0]
    return Response(row, status=status.HTTP_201_CREATED)


@api_view(["PATCH", "DELETE"])
@renderer_classes([JSONRenderer])
def note_detail(request, note_id):
    base = getattr(settings, "REMOTE_SQL_API_URL", "").rstrip("/")
    if request.method == "PATCH":
        content = request.data.get("content")
        if not content:
            return Response({"error": "content is required"}, status=status.HTTP_400_BAD_REQUEST)
        safe_content = content.replace("'", "''")
        sql = f"UPDATE public.product_notes SET content = '{safe_content}', updated_at = NOW() WHERE id = '{note_id}' RETURNING *"
        resp = requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
        row = resp.json().get("rows", [{}])[0]
        return Response(row)
    sql = f"UPDATE public.product_notes SET is_deleted = true, updated_at = NOW() WHERE id = '{note_id}' RETURNING *"
    requests.get(f"{base}/api/database/query?sql={urllib.parse.quote(sql)}", timeout=10)
    return Response({"deleted": True, "id": str(note_id)})