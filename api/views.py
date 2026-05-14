import csv
import io
import uuid
import os
from django.http import HttpResponse, FileResponse
from datetime import datetime
from django.core.cache import cache

from rest_framework.decorators import api_view
from rest_framework.response import Response

from inventory.models import ReferenceImage
from inventory.serializers import ReferenceImageSerializer

from .auth_utils import AuthError, MembershipError, get_current_membership
from .services import (
    insert_product,
    import_upsert_product,
    get_products,
    get_product_detail,
    update_product,
    soft_delete_product,
    hard_delete_product,
    bulk_upsert_product,
    export_products,
    create_export_record,
    list_exports,
    process_export,
    get_export,
    delete_export_record,
    get_products_by_barcodes,
    get_external_user_id,
)


# HELPER FUNCTIONS
# Clear all catalog caches for a store
def clear_catalog_cache(store_id):
    """Clear all cached product lists for a store"""
    import logging
    logger = logging.getLogger(__name__)

    try:
        if hasattr(cache, '_cache'):
            # Local memory cache - can directly manipulate
            keys_to_delete = [k for k in list(cache._cache.keys()) if f"products_list:{store_id}" in str(k)]
            logger.info(f"[clear_catalog_cache] Found {len(keys_to_delete)} keys to delete for store {store_id}")
            for key in keys_to_delete:
                cache.delete(key)
                logger.info(f"[clear_catalog_cache] Deleted cache key: {key}")
        else:
            # Fallback: try to clear common patterns
            logger.info(f"[clear_catalog_cache] Cache backend doesn't support direct key iteration")
            # Try to delete all variations - this is a brute force approach
            for page in range(1, 51):  # Clear first 50 pages
                for page_size in [10, 20, 50, 100]:
                    for sort in ["id", "recently_edited"]:
                        for order in ["asc", "desc"]:
                            for search in ["", None]:
                                cache_key = f"products_list:{store_id}:{page}:{page_size}:{sort}:{order}:{search or ''}::::"
                                try:
                                    cache.delete(cache_key)
                                except:
                                    pass
    except Exception as e:
        logger.error(f"[clear_catalog_cache] Error clearing cache: {e}")
        import traceback
        traceback.print_exc()


preview_storage = {}


def reorder_rows(rows):
    correct_order = [
        "name",
        "store_id",
        "sku",
        "barcode",
        "brand",
        "category",
        "pack_size",
        "current_stock",
        "low_stock_threshold",
        "notes",
    ]
    for row in rows:
        yield {col: row.get(col) for col in correct_order}


def parse_int(value, default=None):
    if value is None or str(value).strip().upper() in ["", "NULL"]:
        return default
    return int(value)


def get_request_membership_or_response(request):
    try:
        membership = get_current_membership(request)
        return membership, None
    except AuthError as e:
        return None, Response({"error": str(e)}, status=401)
    except MembershipError as e:
        return None, Response({"error": str(e)}, status=403)
    except Exception as e:
        return None, Response({"error": "Failed to resolve tenant context", "details": str(e)}, status=500)


def get_audit_user_id(request, membership):
    try:
        profile_external_id = get_external_user_id(request.user)
        if profile_external_id:
            return profile_external_id
    except Exception:
        pass
    return membership.external_user_id


# CREATE (Manual)
@api_view(["POST"])
def create_product(request):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    data = request.data
    user_id = get_audit_user_id(request, membership)

    if not data.get("name") or not data.get("barcode"):
        return Response({"error": "Missing required fields"}, status=400)

    response = insert_product(
        data.get("name"),
        membership.store_id,
        data.get("sku") or "",
        data.get("barcode"),
        data.get("brand"),
        data.get("category"),
        data.get("pack_size"),
        data.get("current_stock") or 0,
        data.get("low_stock_threshold") or 0,
        data.get("notes"),
        user_id=user_id,
    )

    try:
        result = response.json()
    except Exception:
        result = {"error": "Invalid response from remote API"}

    # Clear catalog cache after create
    clear_catalog_cache(membership.store_id)

    return Response(result, status=response.status_code)


# CREATE / UPDATE via CSV
@api_view(["POST"])
def import_products(request):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    file = request.FILES.get("file")
    if not file:
        return Response({"error": "CSV file required"}, status=400)

    raw_data = file.read()
    for encoding in ["utf-8-sig", "utf-8", "cp1252", "latin-1"]:
        try:
            decoded = raw_data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        return Response({"error": "Unsupported file encoding"}, status=400)

    reader = csv.DictReader(io.StringIO(decoded))
    rows = list(reorder_rows(reader))

    for i, row in enumerate(rows):
        row["id"] = i + 1
        row["error"] = False

        # store_id is now server-controlled
        row["store_id"] = membership.store_id

        if not row.get("name") or not row.get("barcode"):
            row["error"] = True

        for f in ["current_stock", "low_stock_threshold"]:
            row[f] = parse_int(row.get(f), default=None)

    # Lookup current stock in catalog for each barcode
    barcodes = [str(row.get("barcode")).strip() for row in rows if row.get("barcode")]
    print(f"[import_products] Looking up {len(barcodes)} barcodes: {barcodes[:5]}...")

    if barcodes:
        try:
            catalog_items = get_products_by_barcodes(barcodes, membership.store_id)
            print(f"[import_products] Found {len(catalog_items)} items in catalog")
            stock_by_barcode = {str(item.get("barcode", "")).strip(): item.get("current_stock", 0) for item in catalog_items}
            print(f"[import_products] Stock map: {stock_by_barcode}")

            for row in rows:
                barcode_key = str(row.get("barcode", "")).strip()
                row["catalog_stock"] = stock_by_barcode.get(barcode_key, None)
                if row["catalog_stock"] is not None:
                    print(f"[import_products] Barcode {barcode_key} found: stock={row['catalog_stock']}")
        except Exception as e:
            print(f"[import_products] Failed to lookup catalog stock: {e}")
            import traceback
            traceback.print_exc()
            for row in rows:
                row["catalog_stock"] = None
    else:
        for row in rows:
            row["catalog_stock"] = None

    job_id = str(uuid.uuid4())
    preview_storage[job_id] = {
        "rows": rows,
        "store_id": membership.store_id,
        "external_user_id": membership.external_user_id,
    }
    return Response({"job_id": job_id, "rows": rows})


@api_view(["GET"])
def import_preview(request, job_id):
    stored = preview_storage.get(job_id)
    if not stored:
        return Response({"error": "Job not found"}, status=404)
    return Response({"rows": stored["rows"]})


@api_view(["POST"])
def apply_import(request, job_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    stored = preview_storage.get(job_id)
    if not stored:
        return Response({"error": "Job not found"}, status=404)
    if stored.get("store_id") != membership.store_id:
        return Response({"error": "Import job does not belong to current store"}, status=403)

    user_id = get_audit_user_id(request, membership)

    for row in stored["rows"]:
        if row["error"]:
            continue

        import_upsert_product(
            name=row.get("name"),
            store_id=membership.store_id,
            sku=row.get("sku"),
            barcode=row.get("barcode"),
            brand=row.get("brand"),
            category=row.get("category"),
            pack_size=row.get("pack_size"),
            current_stock=row.get("current_stock") or 0,
            low_stock_threshold=row.get("low_stock_threshold") or 0,
            notes=row.get("notes") or None,
            user_id=user_id,
        )

    preview_storage.pop(job_id, None)

    # Clear catalog cache after import
    clear_catalog_cache(membership.store_id)

    return Response({"message": "Import applied"})


# Export
@api_view(["GET"])
def export_products_view(request):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    response = export_products(membership.store_id)

    try:
        data = response.json()
        rows = data.get("rows", [])
    except Exception:
        return Response({"error": "Failed to export products"}, status=500)

    http_response = HttpResponse(content_type="text/csv")
    filename = f"products_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    http_response["Content-Disposition"] = f'attachment; filename="{filename}"'

    writer = csv.writer(http_response)

    writer.writerow([
        "id",
        "name",
        "store_id",
        "sku",
        "barcode",
        "brand",
        "category",
        "pack_size",
        "current_stock",
        "low_stock_threshold",
        "notes",
    ])

    for row in rows:
        writer.writerow([
            row.get("id"),
            row.get("name"),
            row.get("store_id"),
            row.get("sku"),
            row.get("barcode"),
            row.get("brand"),
            row.get("category"),
            row.get("pack_size"),
            row.get("current_stock"),
            row.get("low_stock_threshold"),
            row.get("notes"),
        ])

    return http_response


# LIST (Pagination + Search + Filter)
@api_view(["GET"])
def list_products(request):
    import logging
    logger = logging.getLogger(__name__)

    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    page = int(request.GET.get("page", 1))
    page_size = int(request.GET.get("page_size", 10))
    sort = request.GET.get("sort", "id")
    order = request.GET.get("order", "desc")
    search = request.GET.get("search")
    category = request.GET.get("category")
    brand = request.GET.get("brand")
    stock_status = request.GET.get("stock_status")
    bypass_cache = request.GET.get("_bypass_cache", "false").lower() == "true"

    # Create cache key from query parameters
    cache_key = f"products_list:{membership.store_id}:{page}:{page_size}:{sort}:{order}:{search or ''}:{category or ''}:{brand or ''}:{stock_status or ''}"

    # Try to get from cache first (unless bypassed)
    if not bypass_cache:
        cached_result = cache.get(cache_key)
        if cached_result:
            logger.info(f"[list_products] Cache HIT for key: {cache_key}")
            return Response(cached_result)

    logger.info(f"[list_products] Cache MISS (bypass={bypass_cache}) for key: {cache_key}")

    try:
        data = get_products(
            membership.store_id,
            page=page,
            page_size=page_size,
            sort=sort,
            order=order,
            search=search,
            category=category,
            brand=brand,
            stock_status=stock_status,
        )
    except Exception as e:
        logger.error(f"[list_products] Error fetching products: {e}")
        return Response({"error": "Failed to fetch products", "details": str(e)}, status=500)

    rows = data.get("rows", [])
    product_ids = [row["id"] for row in rows if "id" in row]
    images_qs = ReferenceImage.objects.filter(product_id__in=product_ids)
    images_by_product = {}
    for img in images_qs:
        images_by_product.setdefault(img.product_id, []).append(img)
    for row in rows:
        pid = row.get("id")
        imgs = images_by_product.get(pid, [])
        row["reference_images"] = ReferenceImageSerializer(imgs, many=True).data

    result = {
        "results": rows,
        "count": data.get("count", 0),
    }

    # Cache for 1 minute (60 seconds) - short TTL to catch updates quickly
    # Auto-polling on frontend happens every 30 seconds for even fresher data
    if not bypass_cache:
        cache.set(cache_key, result, 60)  # 1 minute instead of 5
        logger.info(f"[list_products] Cached result for key: {cache_key}")

    return Response(result)


# DETAIL
@api_view(["GET"])
def product_detail(request, product_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    response = get_product_detail(product_id, membership.store_id)

    try:
        result = response.json()
    except Exception:
        return Response({"error": "Failed to fetch product detail"}, status=500)

    return Response(result, status=response.status_code)


# UPDATE
@api_view(["PUT"])
def edit_product(request, product_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    data = request.data
    user_id = get_audit_user_id(request, membership)

    # Ensure store_id is converted to int if it exists
    store_id = data.get("store_id")
    if store_id is not None:
        try:
            store_id = int(store_id)
        except (ValueError, TypeError):
            store_id = None

    # Convert empty strings to None for fields that should be NULL in DB
    def clean_value(val):
        if isinstance(val, str) and val.strip() == "":
            return None
        return val

    response = update_product(
        id=product_id,
        store_id=membership.store_id,
        sku=data.get("sku"),
        barcode=data.get("barcode"),
        brand=data.get("brand"),
        category=data.get("category"),
        pack_size=data.get("pack_size"),
        current_stock=data.get("current_stock"),
        low_stock_threshold=data.get("low_stock_threshold"),
        notes=data.get("notes"),
        name=data.get("name"),
        user_id=user_id,
    )

    try:
        result = response.json()
    except Exception:
        result = {"error": "Failed to update product"}

    # Clear catalog cache after update
    clear_catalog_cache(membership.store_id)

    return Response(result, status=response.status_code)


# SOFT DELETE
@api_view(["PATCH"])
def archive_product(request, product_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    user_id = get_audit_user_id(request, membership)
    response = soft_delete_product(product_id, membership.store_id, user_id=user_id)

    try:
        result = response.json()
    except Exception:
        result = {"error": "Failed to archive product"}

    # Clear catalog cache after archive
    clear_catalog_cache(membership.store_id)

    return Response(result, status=response.status_code)


# HARD DELETE
@api_view(["DELETE"])
def delete_product(request, product_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    user_id = get_audit_user_id(request, membership)

    response = hard_delete_product(product_id, membership.store_id, user_id=user_id)

    try:
        result = response.json()
    except Exception:
        result = {"error": "Failed to delete product"}

    # Clear catalog cache after delete
    clear_catalog_cache(membership.store_id)

    return Response(result, status=response.status_code)


# EXPORTS
@api_view(["GET", "POST"])
def exports_list_create(request):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    store_id = membership.store_id

    if request.method == "GET":
        try:
            exports = list_exports(store_id)
            return Response(exports)
        except Exception as e:
            return Response({"error": "Failed to fetch exports", "details": str(e)}, status=500)

    data = request.data

    try:
        export_id = create_export_record(
            store_id=store_id,
            name=data.get("name"),
            export_type=data.get("export_type"),
            columns=data.get("columns"),
            filters=data.get("filters"),
            file_format=data.get("file_format", "csv"),
        )
        process_export(export_id)

        return Response({
            "id": export_id,
            "status": "processing"
        })

    except Exception as e:
        return Response({"error": "Failed to create export", "details": str(e)}, status=500)


@api_view(["GET"])
def export_download(request, export_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    try:
        from api.services import generate_file_bytes
        from django.http import StreamingHttpResponse

        export = get_export(export_id, membership.store_id)

        if not export:
            return Response({"error": "Export not found"}, status=404)

        data = process_export(export_id)

        if not data:
            return Response({"error": "No data to export"}, status=400)

        file_bytes = generate_file_bytes(data, export.get("file_format", "csv"))

        if export.get("file_format") == "xlsx":
            content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            ext = "xlsx"
        else:
            content_type = "text/csv"
            ext = "csv"

        filename = f"export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{ext}"

        response = StreamingHttpResponse(
            [file_bytes.getvalue()],
            content_type=content_type
        )
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response

    except Exception as e:
        print(f"[export_download] Error: {e}")
        import traceback
        traceback.print_exc()
        return Response({"error": f"Failed to generate export: {str(e)}"}, status=500)
      
@api_view(["PUT"])
def export_update(request, export_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    data = request.data

    try:
        delete_export_record(export_id, membership.store_id)

        new_id = create_export_record(
            store_id=membership.store_id,
            name=data.get("name"),
            export_type=data.get("export_type"),
            columns=data.get("columns"),
            filters=data.get("filters"),
            file_format=data.get("file_format", "csv"),
        )

        process_export(new_id)

        return Response({
            "id": new_id,
            "status": "updated"
        })

    except Exception as e:
        return Response({"error": "Failed to update export", "details": str(e)}, status=500)


@api_view(["DELETE"])
def export_delete(request, export_id):
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    try:
        export = get_export(export_id, membership.store_id)

        if export and export.get("file_path"):
            try:
                os.remove(export["file_path"])
            except Exception:
                pass

        delete_export_record(export_id, membership.store_id)

        return Response({"status": "deleted"})

    except Exception as e:
        return Response({"error": "Failed to delete export", "details": str(e)}, status=500)


@api_view(["GET"])
def products_by_barcodes(request):
    """
    Returns product details for a list of barcodes
    Example: /api/products/by-barcodes?barcodes=123,456,789
    """
    membership, error_response = get_request_membership_or_response(request)
    if error_response:
        return error_response

    barcodes_param = request.GET.get("barcodes", "")
    if not barcodes_param:
        return Response({"error": "barcodes query param required"}, status=400)

    barcodes = [b.strip() for b in barcodes_param.split(",") if b.strip()]
    if not barcodes:
        return Response({"error": "No valid barcodes provided"}, status=400)

    try:
        products_data = get_products_by_barcodes(barcodes, membership.store_id)

        if not isinstance(products_data, list):
            print(f"[products_by_barcodes] Invalid products_data type: {type(products_data)}, data: {products_data}")
            return Response({"results": []})

        product_ids = [p.get("id") for p in products_data if isinstance(p, dict) and "id" in p]
        images_qs = ReferenceImage.objects.filter(product_id__in=product_ids)
        images_by_product = {}
        for img in images_qs:
            images_by_product.setdefault(img.product_id, []).append(img)
        for p in products_data:
            if isinstance(p, dict):
                pid = p.get("id")
                p["reference_images"] = ReferenceImageSerializer(images_by_product.get(pid, []), many=True).data

        return Response({"results": products_data})
    except Exception as e:
        print(f"[products_by_barcodes] Error: {e}")
        import traceback
        traceback.print_exc()
        return Response({"error": "Failed to fetch products", "details": str(e)}, status=500)