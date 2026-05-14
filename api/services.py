import requests
from urllib.parse import quote
from django.conf import settings
import csv
import pandas as pd
import os
from datetime import datetime
import json
from .models import UserProfile


# HELPER FUNCTIONS
ALLOWED_SORT_COLUMNS = {
    "id", "name", "barcode", "brand", "category",
    "pack_size", "store_id", "sku",
    "current_stock", "low_stock_threshold", "recently_edited"
}
ALLOWED_ORDER = {"asc", "desc"}
ALLOWED_COLUMNS = ALLOWED_SORT_COLUMNS | {"notes"}  # Include notes for exports


def validate_int(value, field_name="id"):
    try:
        return int(value)
    except (ValueError, TypeError):
        raise ValueError(f"Invalid {field_name}")


def validate_sort(sort):
    if sort not in ALLOWED_SORT_COLUMNS:
        return "id"
    return sort


def validate_order(order):
    if not order:
        return "asc"
    order = order.lower()
    if order not in ALLOWED_ORDER:
        return "asc"
    return order


def validate_columns(columns):
    if not columns:
        return list(ALLOWED_COLUMNS)

    if isinstance(columns, str):
        columns = json.loads(columns)

    if not isinstance(columns, list):
        raise ValueError("Invalid columns format")

    safe_cols = [c for c in columns if c in ALLOWED_COLUMNS]

    if not safe_cols:
        raise ValueError("No valid columns selected")

    return safe_cols


def escape_literal(value):
    if value is None:
        return "NULL"
    str_val = str(value).strip()
    if str_val == "":
        return "NULL"
    return str_val.replace("'", "''")


def get_external_user_id(user):
    try:
        return user.profile.external_id
    except UserProfile.DoesNotExist:
        return None


# SQL EXECUTION
def execute_sql(sql: str):
    encoded_sql = quote(sql)
    base_url = settings.REMOTE_SQL_API_URL.rstrip("/")
    url = f"{base_url}/api/database/query?sql={encoded_sql}"

    response = requests.get(
        url,
        timeout=settings.REMOTE_SQL_TIMEOUT,
    )
    print("SQL:", sql)
    print("Status:", response.status_code)
    print("Response:", response.text)
    return response


def run_sql(sql: str):
    base_url = settings.REMOTE_SQL_API_URL.rstrip("/")
    base_url = f"{base_url}/api/database/query"
    response = requests.get(base_url, params={"sql": sql}, timeout=5)
    response.raise_for_status()

    try:
        data = response.json()
    except Exception:
        raise ValueError("Invalid JSON response from SQL API")

    if isinstance(data, dict) and "rows" in data:
        return data["rows"]

    return data


def run_sql_paginated(base_sql: str, api_limit: int = 30):
    """
    Paginate through SQL results. The remote SQL API returns a maximum of api_limit items per request.
    We paginate by applying LIMIT and OFFSET to the SQL query itself.
    """
    all_rows = []
    offset = 0
    page = 0

    while True:
        page += 1
        # Request api_limit items - this is what the remote API will return
        paginated_sql = f"{base_sql} LIMIT {api_limit} OFFSET {offset}"

        print(f"[Export Pagination] Page {page}, Offset {offset}, Requesting {api_limit} items")

        rows = run_sql(paginated_sql)
        rows_count = len(rows) if rows else 0

        print(f"[Export Pagination] Returned {rows_count} rows")

        if not rows or rows_count == 0:
            print(f"[Export Pagination] No more rows. Total accumulated: {len(all_rows)}")
            break

        all_rows.extend(rows)

        # If we got fewer rows than api_limit, we've reached the end
        if rows_count < api_limit:
            print(f"[Export Pagination] Got {rows_count} rows < api_limit {api_limit}. Done. Total: {len(all_rows)}")
            break

        offset += api_limit

    print(f"[Export Pagination] FINAL: Fetched {len(all_rows)} total rows")
    return all_rows


def import_upsert_product(name, store_id, sku, barcode, brand, category,
                           pack_size, current_stock, low_stock_threshold, notes, user_id=None):
    """
    Like insert_product but ADDS to current_stock instead of replacing it.
    Used during CSV import so stock is cumulative.
    """
    def fmt_sql(value):
        escaped = escape_literal(value)
        if escaped == "NULL":
            return "NULL"
        return f"'{escaped}'"

    sql = f"""
    WITH old AS (
        SELECT * FROM items WHERE barcode = {fmt_sql(barcode)}
          AND store_id = {fmt_sql(store_id)}
    ),
    upsert AS (
        INSERT INTO items (
            name, store_id, sku, barcode, brand, category,
            pack_size, current_stock, low_stock_threshold, notes, is_archived
        )
        VALUES (
            {fmt_sql(name)},
            {fmt_sql(store_id)},
            {fmt_sql(sku)},
            {fmt_sql(barcode)},
            {fmt_sql(brand)},
            {fmt_sql(category)},
            {fmt_sql(pack_size)},
            {fmt_sql(current_stock)},
            {fmt_sql(low_stock_threshold)},
            {fmt_sql(notes)},
            FALSE
        )
        ON CONFLICT (barcode)
        DO UPDATE SET
            name = EXCLUDED.name,
            store_id = COALESCE(EXCLUDED.store_id, items.store_id),
            sku = COALESCE(EXCLUDED.sku, items.sku),
            brand = COALESCE(EXCLUDED.brand, items.brand),
            category = COALESCE(EXCLUDED.category, items.category),
            pack_size = COALESCE(EXCLUDED.pack_size, items.pack_size),
            current_stock = items.current_stock + EXCLUDED.current_stock,
            low_stock_threshold = COALESCE(EXCLUDED.low_stock_threshold, items.low_stock_threshold),
            notes = COALESCE(EXCLUDED.notes, items.notes)
        RETURNING *
    )
    INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
    SELECT
        upsert.id,
        CASE WHEN old.id IS NULL THEN 'INSERT' ELSE 'STOCK_IMPORT' END,
        'product',
        {fmt_sql(user_id)},
        jsonb_build_object(
            'before', row_to_json(old),
            'after', row_to_json(upsert)
        )
    FROM upsert
    LEFT JOIN old ON TRUE;
    """
    return execute_sql(sql)


# CREATE
def insert_product(name, store_id, sku, barcode, brand, category, pack_size, current_stock, low_stock_threshold, notes, user_id=None):
    store_id_v = validate_int(store_id, "store_id")
    
    def fmt_sql(value):
        escaped = escape_literal(value)
        if escaped == "NULL":
            return "NULL"
        return f"'{escaped}'"

    sql = f"""
    WITH old AS (
        SELECT * FROM items WHERE barcode = {fmt_sql(barcode)}
          AND store_id = {store_id_v}
    ),
    upsert AS (
        INSERT INTO items (
            name, store_id, sku, barcode, brand, category,
            pack_size, current_stock, low_stock_threshold, notes, is_archived
        )
        VALUES (
            {fmt_sql(name)},
            {fmt_sql(store_id)},
            {fmt_sql(sku)},
            {fmt_sql(barcode)},
            {fmt_sql(brand)},
            {fmt_sql(category)},
            {fmt_sql(pack_size)},
            {fmt_sql(current_stock)},
            {fmt_sql(low_stock_threshold)},
            {fmt_sql(notes)},
            FALSE
        )
        ON CONFLICT (barcode)
        DO UPDATE SET
            name = EXCLUDED.name,
            store_id = EXCLUDED.store_id,
            sku = EXCLUDED.sku,
            brand = EXCLUDED.brand,
            category = EXCLUDED.category,
            pack_size = EXCLUDED.pack_size,
            current_stock = EXCLUDED.current_stock,
            low_stock_threshold = EXCLUDED.low_stock_threshold,
            notes = EXCLUDED.notes
        RETURNING *
    )
    INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
    SELECT
        upsert.id,
        CASE WHEN old.id IS NULL THEN 'INSERT' ELSE 'UPSERT' END,
        'product',
        {fmt_sql(user_id)},
        jsonb_build_object(
            'before', row_to_json(old),
            'after', row_to_json(upsert)
        )
    FROM upsert
    LEFT JOIN old ON TRUE;
    """
    return execute_sql(sql)


def bulk_upsert_product(*args, **kwargs):
    return insert_product(*args, **kwargs)


# READ
def get_products(
    store_id,
    page=1,
    page_size=10,
    sort="id",
    order="asc",
    search=None,
    category=None,
    brand=None,
    stock_status=None,
):
    store_id_v = validate_int(store_id, "store_id")

    page_v = validate_int(page, "page")
    page_size_v = validate_int(page_size, "page_size")

    sort_v = validate_sort(sort)
    order_v = validate_order(order)

    offset = (page_v - 1) * page_size_v
    where_clauses = [
        "is_archived = FALSE",
        f"store_id = {store_id_v}",
    ]

    if search:
        s = escape_literal(search)
        where_clauses.append(
            f"(name ILIKE '%{s}%' OR barcode ILIKE '%{s}%' OR brand ILIKE '%{s}%')"
        )

    if category:
        where_clauses.append(f"category = '{escape_literal(category)}'")

    if brand:
        where_clauses.append(f"brand = '{escape_literal(brand)}'")

    if stock_status == "low":
        where_clauses.append("current_stock <= low_stock_threshold")
    elif stock_status == "normal":
        where_clauses.append("current_stock > low_stock_threshold")
    elif stock_status == "out_of_stock":
        where_clauses.append("current_stock = 0")

    where_sql = " AND ".join(where_clauses)

    # Combine COUNT + SELECT into single query for performance
    # Handle sorting by recently edited using change_log
    if sort_v == "recently_edited":
        sql = f"""
            WITH filtered_items AS (
                SELECT
                    i.id, i.name,
                    i.barcode, i.brand,
                    i.category, i.pack_size,
                    i.notes, i.store_id,
                    i.sku, i.current_stock,
                    i.low_stock_threshold,
                    MAX(cl.created_at) as last_change
                FROM items i
                LEFT JOIN change_log cl ON i.id = cl.entity_id AND cl.entity_type = 'product'
                WHERE {where_sql}
                GROUP BY i.id, i.name, i.barcode, i.brand, i.category, i.pack_size, i.notes, i.store_id, i.sku, i.current_stock, i.low_stock_threshold
            ),
            total_count AS (
                SELECT COUNT(*) as total FROM filtered_items
            )
            SELECT
                (SELECT total FROM total_count)::text as __total_count,
                f.id, f.name, f.barcode, f.brand, f.category, f.pack_size,
                f.notes, f.store_id, f.sku, f.current_stock, f.low_stock_threshold
            FROM filtered_items f, total_count
            ORDER BY f.last_change DESC NULLS LAST
            LIMIT {page_size_v}
            OFFSET {offset}
        """
    else:
        sql = f"""
            WITH filtered_items AS (
                SELECT
                    id, name, barcode, brand,
                    category, pack_size,
                    notes, store_id,
                    sku, current_stock,
                    low_stock_threshold
                FROM items
                WHERE {where_sql}
            ),
            total_count AS (
                SELECT COUNT(*) as total FROM filtered_items
            )
            SELECT
                (SELECT total FROM total_count)::text as __total_count,
                f.id, f.name, f.barcode, f.brand, f.category, f.pack_size,
                f.notes, f.store_id, f.sku, f.current_stock, f.low_stock_threshold
            FROM filtered_items f, total_count
            ORDER BY {sort_v} {order_v}
            LIMIT {page_size_v}
            OFFSET {offset}
        """

    rows_response = execute_sql(sql)
    try:
        rows = rows_response.json().get("rows", [])
        # Extract total count from first row if present
        total_count = 0
        if rows and "__total_count" in rows[0]:
            total_count = int(rows[0]["__total_count"])
            # Remove the __total_count column from all rows
            for row in rows:
                row.pop("__total_count", None)
    except Exception as e:
        print(f"[get_products] Error parsing response: {e}")
        rows = []
        total_count = 0

    return {
        "rows": rows,
        "count": total_count
    }


def get_product_detail(id, store_id):
    id_v = validate_int(id)
    store_id_v = validate_int(store_id, "store_id")

    sql = f"""
        SELECT
            id,
            name,
            barcode,
            brand,
            category,
            pack_size,
            notes,
            store_id,
            sku,
            current_stock,
            low_stock_threshold
        FROM items
        WHERE id = {id_v}
          AND store_id = {store_id_v}
          AND is_archived = FALSE
    """
    response = execute_sql(sql)

    try:
        rows = response.json().get("rows", [])
    except Exception:
        return response

    if not rows:
        return response

    from inventory.models import ReferenceImage
    from inventory.serializers import ReferenceImageSerializer

    images = ReferenceImage.objects.filter(product_id=id_v).order_by("-is_primary", "-created_at")
    serializer = ReferenceImageSerializer(images, many=True)

    product = rows[0]
    product["reference_images"] = serializer.data

    class MockResponse:
        status_code = 200

        def json(self):
            return {"rows": [product]}

    return MockResponse()


def get_products_by_barcodes(barcodes, store_id):
    if not barcodes:
        return []

    store_id_v = validate_int(store_id, "store_id")
    barcodes_list = [b.replace("'", "''") for b in barcodes]
    barcodes_sql = ", ".join([f"'{b}'" for b in barcodes_list])

    sql = f"""
        SELECT
            id, name, barcode, brand, category, pack_size, notes, store_id, sku, current_stock, low_stock_threshold
        FROM items
        WHERE is_archived = FALSE
         AND store_id = {store_id_v}
         AND TRIM(barcode) IN ({barcodes_sql})
    """

    print(f"[get_products_by_barcodes] Executing SQL query for barcodes: {barcodes}")
    response = execute_sql(sql)

    print(f"[get_products_by_barcodes] Response status: {response.status_code}")
    print(f"[get_products_by_barcodes] Response text: {response.text[:500]}")

    try:
        data = response.json()
        print(f"[get_products_by_barcodes] Parsed JSON: {data}")
        rows = data.get("rows", [])
        print(f"[get_products_by_barcodes] Returning {len(rows)} rows")
        return rows
    except Exception as e:
        print(f"[get_products_by_barcodes] Exception parsing response: {e}")
        import traceback
        traceback.print_exc()
        return []


def export_products(store_id):
    store_id_v = validate_int(store_id, "store_id")

    sql = f"""
        SELECT
            id,
            name,
            store_id,
            sku,
            barcode,
            brand,
            category,
            pack_size,
            current_stock,
            low_stock_threshold,
            notes
        FROM items
        WHERE is_archived = FALSE
          AND store_id = {store_id_v}
        ORDER BY id DESC
    """
    rows = run_sql_paginated(sql, api_limit=100)

    class MockResponse:
        status_code = 200
        def json(self):
            return {"rows": rows}

    return MockResponse()


# UPDATE
def update_product(
    id,
    store_id,
    sku,
    barcode,
    brand,
    category,
    pack_size,
    current_stock,
    low_stock_threshold,
    notes,
    name,
    user_id=None,
):
    id_v = validate_int(id)
    store_id_v = validate_int(store_id) if store_id else None

    # Helper to format SQL values - NULL stays unquoted, others are quoted
    def fmt_sql(value):
        escaped = escape_literal(value)
        if escaped == "NULL":
            return "NULL"
        return f"'{escaped}'"

    sql = f"""
    WITH old AS (
        SELECT *
        FROM items
        WHERE id = {id_v}
          AND store_id = {store_id_v}
          AND is_archived = FALSE
    ),
    updated AS (
        UPDATE items
        SET
            name = {fmt_sql(name)},
            store_id = {fmt_sql(store_id_v)},
            sku = {fmt_sql(sku)},
            barcode = {fmt_sql(barcode)},
            brand = {fmt_sql(brand)},
            category = {fmt_sql(category)},
            pack_size = {fmt_sql(pack_size)},
            current_stock = {fmt_sql(current_stock)},
            low_stock_threshold = {fmt_sql(low_stock_threshold)},
            notes = {fmt_sql(notes)}
        WHERE id = {id_v}
          AND store_id = {store_id_v}
          AND is_archived = FALSE
        RETURNING *
    )
    INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
    SELECT
        updated.id,
        'UPDATE',
        'product',
        {fmt_sql(user_id)},
        jsonb_build_object(
            'before', row_to_json(old),
            'after', row_to_json(updated)
        )
    FROM updated
    JOIN old ON old.id = updated.id;
    """
    return execute_sql(sql)


# DELETE
def soft_delete_product(id, store_id, user_id=None):
    id_v = validate_int(id)
    store_id_v = validate_int(store_id, "store_id")

    sql = f"""
    WITH old AS (
        SELECT *
        FROM items
        WHERE id = {id_v}
          AND store_id = {store_id_v}
    ),
    updated AS (
        UPDATE items
        SET is_archived = TRUE
        WHERE id = {id_v}
          AND store_id = {store_id_v}
        RETURNING *
    )
    INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
    SELECT
        updated.id,
        'SOFT_DELETE',
        'product',
        '{escape_literal(user_id)}',
        jsonb_build_object(
            'before', row_to_json(old),
            'after', row_to_json(updated)
        )
    FROM updated
    JOIN old ON old.id = updated.id;
    """
    return execute_sql(sql)


def hard_delete_product(id, store_id, user_id=None):
    id_v = validate_int(id)
    store_id_v = validate_int(store_id, "store_id")

    sql = f"""
    WITH old AS (
        SELECT *
        FROM items
        WHERE id = {id_v}
          AND store_id = {store_id_v}
    ),
    deleted AS (
        DELETE FROM items
        WHERE id = {id_v}
          AND store_id = {store_id_v}
        RETURNING id
    )
    INSERT INTO change_log (entity_id, action, entity_type, user_id, changes)
    SELECT
        old.id,
        'HARD_DELETE',
        'product',
        '{escape_literal(user_id)}',
        jsonb_build_object(
            'before', row_to_json(old),
            'after', NULL
        )
    FROM old
    JOIN deleted ON deleted.id = old.id;
    """
    return execute_sql(sql)


# EXPORTS (catalog and stock report)

# EXPORT TABLE OPERATIONS
def create_export_record(store_id, name, export_type, columns, filters, file_format):
    store_id_v = validate_int(store_id)
    columns_json = escape_literal(json.dumps(columns or []))
    filters_json = escape_literal(json.dumps(filters or {}))
    sql = f"""
    INSERT INTO exports (store_id, name, export_type, columns, filters, file_format, status)
    VALUES (
        {store_id_v},
        '{escape_literal(name)}',
        '{escape_literal(export_type)}',
        '{columns_json}'::jsonb,
        '{filters_json}'::jsonb,
        '{escape_literal(file_format)}',
        'pending'
    )
    RETURNING id;
    """
    result = run_sql(sql)

    if isinstance(result, dict) and "rows" in result:
        return result["rows"][0]["id"]

    if isinstance(result, list):
        return result[0]["id"]

    raise ValueError(f"Unexpected SQL response format: {result}")


def list_exports(store_id):
    store_id_v = validate_int(store_id)
    sql = f"""
    SELECT *
    FROM exports
    WHERE store_id = {store_id_v}
    ORDER BY created_at DESC;
    """
    return run_sql(sql)


def get_export(export_id, store_id):
    export_id_v = validate_int(export_id)
    store_id_v = validate_int(store_id)
    sql = f"""
    SELECT *
    FROM exports
    WHERE id = {export_id_v}
    AND store_id = {store_id_v};
    """
    result = run_sql(sql)
    return result[0] if result else None


def get_export_raw(export_id):
    export_id_v = validate_int(export_id)
    sql = f"SELECT * FROM exports WHERE id = {export_id_v};"
    result = run_sql(sql)
    print(result)
    return result[0] if result else None


def update_export_record(export_id, file_path=None, status=None):
    export_id_v = validate_int(export_id)
    updates = []
    if file_path:
        updates.append(f"file_path = '{escape_literal(file_path)}'")
    if status:
        updates.append(f"status = '{escape_literal(status)}'")
    updates.append("updated_at = NOW()")
    sql = f"""
    UPDATE exports
    SET {', '.join(updates)}
    WHERE id = {export_id_v};
    """
    run_sql(sql)


def delete_export_record(export_id, store_id):
    export_id_v = validate_int(export_id)
    store_id_v = validate_int(store_id)
    print("Start: delete_export_record")
    sql = f"""
    DELETE FROM exports
    WHERE id = {export_id_v}
    AND store_id = {store_id_v};
    """
    run_sql(sql)


# QUERY BUILDERS
def build_catalog_query(store_id, columns=None, filters=None, include_archived=False):
    store_id_v = validate_int(store_id)
    safe_columns = validate_columns(columns)
    cols_sql = ", ".join(safe_columns)

    where_clauses = [f"store_id = {store_id_v}"]

    if not include_archived:
        where_clauses.insert(0, "is_archived = false")

    if filters:
        if filters.get("search"):
            s = escape_literal(filters["search"])
            where_clauses.append(
                f"(name ILIKE '%{s}%' OR barcode ILIKE '%{s}%' OR sku ILIKE '%{s}%')"
            )
        if filters.get("category"):
            where_clauses.append(f"category = '{escape_literal(filters['category'])}'")
        if filters.get("brand"):
            where_clauses.append(f"brand = '{escape_literal(filters['brand'])}'")
        if filters.get("stock_status") == "low":
            where_clauses.append("current_stock <= low_stock_threshold")
        elif filters.get("stock_status") == "normal":
            where_clauses.append("current_stock > low_stock_threshold")

    where_sql = " AND ".join(where_clauses)

    sql = f"SELECT {cols_sql} FROM items WHERE {where_sql} ORDER BY id ASC"
    return sql

def build_stock_report_query(store_id, filters=None):
    store_id_v = validate_int(store_id)

    where_clauses = ["is_archived = false", f"store_id = {store_id_v}"]

    if filters:
        if filters.get("search"):
            s = escape_literal(filters["search"])
            where_clauses.append(
                f"(name ILIKE '%{s}%' OR barcode ILIKE '%{s}%' OR sku ILIKE '%{s}%')"
            )
        if filters.get("category"):
            where_clauses.append(f"category = '{escape_literal(filters['category'])}'")
        if filters.get("brand"):
            where_clauses.append(f"brand = '{escape_literal(filters['brand'])}'")
        if filters.get("stock_status") == "low":
            where_clauses.append("current_stock <= low_stock_threshold")
        elif filters.get("stock_status") == "normal":
            where_clauses.append("current_stock > low_stock_threshold")

    where_sql = " AND ".join(where_clauses)

    return f"SELECT name, barcode, sku, current_stock, low_stock_threshold, (current_stock - low_stock_threshold) AS difference, CASE WHEN current_stock < low_stock_threshold THEN 'low stock' WHEN current_stock >= 10 * low_stock_threshold THEN 'high stock' WHEN current_stock >= 2 * low_stock_threshold THEN 'normal stock' ELSE 'low stock' END AS stock_level FROM items WHERE {where_sql} ORDER BY id ASC"

# FILE GENERATION (In-Memory instead of disk)
def generate_file_bytes(data, file_format):
    """Generate file in memory and return BytesIO object instead of saving to disk"""
    if not data:
        raise ValueError("No data to export")

    from io import BytesIO
    import io as io_module

    if file_format == "csv":
        output = io_module.StringIO()
        writer = csv.DictWriter(output, fieldnames=data[0].keys())
        writer.writeheader()
        writer.writerows(data)

        csv_bytes = BytesIO(output.getvalue().encode('utf-8'))
        csv_bytes.seek(0)
        return csv_bytes

    elif file_format == "xlsx":
        try:
            output = BytesIO()
            df = pd.DataFrame(data)
            df = df.where(pd.notna(df), None)

            with pd.ExcelWriter(output, engine='openpyxl') as writer:
                df.to_excel(writer, index=False, sheet_name='Export')

            output.seek(0)
            return output
        except Exception as e:
            print(f"[generate_file_bytes] Excel export error: {e}")
            import traceback
            traceback.print_exc()
            raise ValueError(f"Failed to generate Excel file: {str(e)}")

    else:
        raise ValueError("Invalid format")


# MAIN EXPORT PROCESS
def process_export(export_id):
    """Validate export config and fetch data (no longer saves files to disk)"""
    export_id_v = validate_int(export_id)

    export = get_export_raw(export_id_v)

    if not export:
        raise ValueError("Export not found")

    store_id = export["store_id"]
    print(f"[process_export] Export ID: {export_id_v}, Store ID: {store_id}, Export Type: {export.get('export_type')}")

    # Parse filters and columns if they're JSON strings
    filters = export.get("filters")
    if filters and isinstance(filters, str):
        try:
            filters = json.loads(filters)
        except:
            filters = {}
    print(f"[process_export] Filters: {filters}")

    columns = export.get("columns")
    if columns and isinstance(columns, str):
        try:
            columns = json.loads(columns)
        except:
            columns = None
    print(f"[process_export] Columns: {columns}")

    if export["export_type"] == "catalog":
        sql = build_catalog_query(store_id, columns=columns, filters=filters, include_archived=True)

    elif export["export_type"] == "stock_report":
        sql = build_stock_report_query(store_id, filters=filters)

    elif export["export_type"] == "custom":
        sql = build_catalog_query(store_id, columns=columns, filters=filters, include_archived=True)

    else:
        raise ValueError("Invalid export type")

    print(f"[process_export] SQL Query:\n{sql}\n")

    data = run_sql_paginated(sql)

    print(f"[process_export] Data retrieved: {len(data)} rows")
    if data:
        print(f"[process_export] First row keys: {list(data[0].keys())}")

    # Mark as ready (no longer generate files to disk)
    update_export_record(export_id_v, status="done")

    return data