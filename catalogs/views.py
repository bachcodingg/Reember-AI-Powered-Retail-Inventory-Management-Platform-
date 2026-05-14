import csv
import io
import os
import re
import json
    
import uuid
from threading import Lock

from rest_framework.decorators import api_view
from rest_framework.response import Response

from api.services import bulk_upsert_product, import_upsert_product
from .models import CatalogImportJob, ImportJobRow

PRODUCT_FIELDS = {"name","store_id", "sku", "barcode", "brand", "category", "pack_size", "current_stock", "low_stock_threshold", "notes"}
REQUIRED_FIELDS = {"name", "barcode"}

AUTO_MAP = {
    # NAME
    "name": "name",
    "product name": "name",
    "item name": "name",
    "product": "name",
    "title": "name",

    # STORE ID
    "store id": "store_id",
    "store": "store_id",
    "location id": "store_id",
    "warehouse id": "store_id",

    # SKU
    "sku": "sku",
    "product sku": "sku",
    "item sku": "sku",

    # BARCODE
    "barcode": "barcode",
    "code": "barcode",
    "ean": "barcode",
    "ean code": "barcode",
    "upc": "barcode",

    # BRAND
    "brand": "brand",
    "brand name": "brand",
    "manufacturer": "brand",

    # CATEGORY
    "category": "category",
    "product category": "category",
    "type": "category",

    # PACK SIZE
    "pack size": "pack_size",
    "size": "pack_size",
    "package size": "pack_size",
    "unit size": "pack_size",

    # CURRENT STOCK
    "stock": "current_stock",
    "current stock": "current_stock",
    "quantity": "current_stock",
    "qty": "current_stock",
    "inventory": "current_stock",
    "in stock": "current_stock",

    # LOW STOCK THRESHOLD
    "low stock threshold": "low_stock_threshold",
    "low stock": "low_stock_threshold",
    "min stock": "low_stock_threshold",
    "minimum stock": "low_stock_threshold",
    "reorder level": "low_stock_threshold",

    # NOTES
    "notes": "notes",
    "description": "notes",
    "comment": "notes",
    "remarks": "notes",
}

# HELPER FUNCTIONS
def normalize_header(header: str) -> str:
    if not header:
        return ""
    header = header.strip().lower()
    header = re.sub(r"[_\-]+", " ", header)
    header = re.sub(r"\s+", " ", header)
    return header

def auto_detect_mapping(headers):
    mapping = {}

    for header in headers:
        normalized = normalize_header(header)

        if normalized in AUTO_MAP:
            field = AUTO_MAP[normalized]

            # avoid duplicate mapping to same field
            if field not in mapping.values():
                mapping[header] = field

    return mapping

def extract_headers(job):
    parsed = _parse_file(job)
    first = next(parsed, None)

    if not first:
        return []

    _, raw_data = first
    return list(raw_data.keys())

def parse_mapping_config(mapping_config):
    """Ensure mapping_config is a dict (handle string JSON)"""
    if isinstance(mapping_config, str):
        try:
            return json.loads(mapping_config)
        except Exception:
            return {}
    return mapping_config or {}


def _parse_file(job):
    job.file.open("rb")
    content = job.file.read()
    job.file.close()
    
    if job.file_type == CatalogImportJob.FileType.CSV:
        reader = csv.DictReader(io.StringIO(content.decode("utf-8")))
        for i, row in enumerate(reader, start=1):
            yield i, dict(row)
    
    else:
        try:
            import openpyxl
        except ImportError:
            raise RuntimeError("openpyxl is required for XLSX. Run: pip install openpyxl")
        from io import BytesIO
        wb = openpyxl.load_workbook(BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        headers = [cell.value for cell in next(ws.iter_rows(min_row=1, max_row=1))]
        for i, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=1):
            yield i, dict(zip(headers, row))
        
def _validate_row(raw_data, mapping):
    messages = []
    mapped = {}
    
    for col_header, field_name in mapping.items():
        value = raw_data.get(col_header)
        if value is not None:
            mapped[field_name] = str(value).strip()
    
    for field in REQUIRED_FIELDS:
        if not mapped.get(field):
            messages.append(f"Missing required field: '{field}'")
    
    unknown = set(mapped.keys()) - PRODUCT_FIELDS
    for f in unknown:
        messages.append(f"Unknown field in mapping: '{f}'")
    
    severity = ImportJobRow.Severity.ERROR if messages else ImportJobRow.Severity.OK
    return mapped, severity, messages


@api_view(["POST"])
def create_import_job(request):
    file = request.FILES.get("file")
    if not file:
        return Response({"error": "File required"}, status=400)

    filename = file.name.lower()

    if filename.endswith(".csv"):
        file_type = CatalogImportJob.FileType.CSV
    elif filename.endswith(".xlsx"):
        file_type = CatalogImportJob.FileType.XLSX
    else:
        return Response({"error": "Only CSV and XLSX files are supported"}, status=400)

    job = CatalogImportJob.objects.create(
        uploaded_by=request.user if request.user.is_authenticated else None,
        original_filename=file.name,
        file=file,
        file_type=file_type,
        mapping_config={},  # initially empty
        status=CatalogImportJob.Status.STAGED,
    )

    return Response({
        "job_id": str(job.job_id),
        "status": job.status,
        "original_filename": job.original_filename,
        "file_type": job.file_type,
    }, status=201)

@api_view(["GET"])
def suggest_mapping(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    try:
        headers = extract_headers(job)
    except Exception as e:
        return Response({"error": f"Failed to read file: {e}"}, status=500)

    mapping = auto_detect_mapping(headers)

    missing_required = list(REQUIRED_FIELDS - set(mapping.values()))

    return Response({
        "headers": headers,
        "suggested_mapping": mapping,
        "missing_required_fields": missing_required,
    })        

@api_view(["GET"])
def list_import_jobs(request):
    jobs = CatalogImportJob.objects.order_by("-created_at").values(
        "job_id", "original_filename", "file_type", "status",
        "total_rows", "valid_rows", "error_rows", "created_at", "updated_at",
    )
    return Response({"jobs": list(jobs)})

@api_view(["GET"])
def preview_import_job(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    limit = int(request.GET.get("limit", 20))

    rows = job.rows.all()[:limit]

    data = [
        {
            "row_number": r.row_number,
            "raw_data": r.raw_data,
            "mapped_data": r.mapped_data,
            "severity": r.severity,
            "messages": r.messages,
        }
        for r in rows
    ]

    return Response({
        "job_id": str(job.job_id),
        "preview": data
    })

@api_view(["PATCH"])
def validate_import_job(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    if job.status == CatalogImportJob.Status.APPLIED:
        return Response({"error": "Cannot re-validate an already applied job"}, status=400)

    if job.status == CatalogImportJob.Status.CANCELLED:
        return Response({"error": "Cannot re-validate a cancelled job"}, status=400)

    new_mapping = request.data.get("mapping_config")
    if new_mapping is not None:
        job.mapping_config = parse_mapping_config(new_mapping)

    if not job.mapping_config:
        return Response({"error": "mapping_config is required for validation"}, status=400)

    job.rows.all().delete()

    try:
        parsed = list(_parse_file(job))
    except Exception as e:
        return Response({"error": f"Failed to parse file: {e}"}, status=500)

    total = 0
    errors = 0
    row_objects = []

    for row_number, raw_data in parsed:
        total += 1

        mapped, severity, messages = _validate_row(raw_data, job.mapping_config)

        if severity == ImportJobRow.Severity.ERROR:
            errors += 1

        row_objects.append(ImportJobRow(
            job=job,
            row_number=row_number,
            raw_data=raw_data,
            mapped_data=mapped,
            severity=severity,
            messages=messages,
        ))

    ImportJobRow.objects.bulk_create(row_objects)

    job.total_rows = total
    job.error_rows = errors
    job.valid_rows = total - errors
    job.status = CatalogImportJob.Status.VALIDATED
    job.save()

    return Response({
        "job_id": str(job.job_id),
        "status": job.status,
        "total_rows": job.total_rows,
        "valid_rows": job.valid_rows,
        "error_rows": job.error_rows,
    })


@api_view(["PATCH"])
def apply_import_job(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    if job.status != CatalogImportJob.Status.VALIDATED:
        return Response({"error": "Job must be validated before applying"}, status=400)

    good_rows = job.rows.filter(severity=ImportJobRow.Severity.OK)
    applied = 0
    failed = 0

    for row in good_rows:
        d = row.mapped_data or {}

        try:
            try:
                stock = int(d.get("current_stock") or 0)
            except (ValueError, TypeError):
                stock = 0

            try:
                threshold = int(d.get("low_stock_threshold") or 0)
            except (ValueError, TypeError):
                threshold = 0

            import_upsert_product(
                name=d.get("name"),
                store_id=d.get("store_id"), 
                sku=d.get("sku"),
                barcode=d.get("barcode"),
                brand=d.get("brand"),
                category=d.get("category"),
                pack_size=d.get("pack_size"),
                current_stock=stock,
                low_stock_threshold=threshold,
                notes=d.get("notes"),
            )
            applied += 1
        except Exception as e:
            print(f"[apply_import_job] Row failed: {e}")
            failed += 1

    job.status = CatalogImportJob.Status.APPLIED
    job.save()

    return Response({
        "job_id": str(job.job_id),
        "status": job.status,
        "applied": applied,
        "failed": failed,
    })
    
    
@api_view(["PATCH"])
def cancel_import_job(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    if job.status == CatalogImportJob.Status.APPLIED:
        return Response({"error": "Cannot cancel an already applied job"}, status=400)

    job.status = CatalogImportJob.Status.CANCELLED
    job.save()

    return Response({
        "job_id": str(job.job_id),
        "status": job.status
    })

@api_view(["DELETE"])
def delete_import_job(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    if job.file and os.path.isfile(job.file.path):
        os.remove(job.file.path)

    job.delete()
    return Response({"message": "Import job deleted"}, status=204)

@api_view(["GET"])
def get_import_job(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    return Response({
        "job_id": str(job.job_id),
        "original_filename": job.original_filename,
        "file_type": job.file_type,
        "status": job.status,
        "mapping_config": job.mapping_config,
        "total_rows": job.total_rows,
        "valid_rows": job.valid_rows,
        "error_rows": job.error_rows,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
    })


@api_view(["GET"])
def get_job_rows(request, job_id):
    try:
        job = CatalogImportJob.objects.get(job_id=job_id)
    except CatalogImportJob.DoesNotExist:
        return Response({"error": "Job not found"}, status=404)

    rows = job.rows.all().order_by("row_number")

    severity = request.GET.get("severity")
    if severity:
        rows = rows.filter(severity=severity)

    data = [
        {
            "row_number": r.row_number,
            "raw_data": r.raw_data,
            "mapped_data": r.mapped_data,
            "severity": r.severity,
            "messages": r.messages,
        }
        for r in rows
    ]

    return Response({
        "job_id": str(job.job_id),
        "rows": data,
    })
    


preview_storage = {}
preview_lock = Lock()


@api_view(["POST"])
def preview_import_job_in_memory(request):
    file = request.FILES.get("file")
    if not file:
        return Response({"error": "File required"}, status=400)

    try:
        content = file.read()
        decoded = content.decode("utf-8-sig")  
        reader = csv.DictReader(io.StringIO(decoded))
        rows = list(reader)
    except Exception as e:
        return Response({"error": f"Failed to read file: {e}"}, status=400)

    for i, row in enumerate(rows):
        row["row_number"] = i + 1
        row["error"] = any(not row.get(f) for f in REQUIRED_FIELDS)

    job_id = str(uuid.uuid4())
    with preview_lock:
        preview_storage[job_id] = rows

    return Response({
        "job_id": job_id,
        "rows": rows
    })


@api_view(["GET"])
def get_preview_in_memory(request, job_id):
    with preview_lock:
        rows = preview_storage.get(job_id)

    if not rows:
        return Response({"error": "Preview not found"}, status=404)

    limit = int(request.GET.get("limit", 20))
    return Response({
        "job_id": job_id,
        "rows": rows[:limit]
    })

@api_view(["DELETE"])
def delete_preview_in_memory(request, job_id):
    with preview_lock:
        if job_id in preview_storage:
            del preview_storage[job_id]
            return Response({"status": "deleted"})
    return Response({"error": "Preview not found"}, status=404)