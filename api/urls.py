from django.urls import path
from .views import (
    create_product,
    list_products,
    product_detail,
    edit_product,
    archive_product,
    delete_product,
    import_products,
    import_preview,
    apply_import,
    products_by_barcodes,
    export_products_view,
    exports_list_create,
    export_download,
    export_update,
    export_delete,
)
from .membership_views import (
    current_membership_view,
    memberships_list_view,
    membership_update_view,
)

urlpatterns = [
    # CREATE
    path("products/", create_product),
    path("products/import/", import_products),
    path("products/import/<str:job_id>/", import_preview),
    path("products/import/<str:job_id>/apply/", apply_import),

    # READ
    path("products/list/", list_products),
    path("products/<int:product_id>/", product_detail),
    path("products/by-barcodes", products_by_barcodes, name="products-by-barcodes"),

    # EXPORT
    path("products/export/", export_products_view),

    # UPDATE
    path("products/<int:product_id>/edit/", edit_product),

    # DELETE
    path("products/<int:product_id>/archive/", archive_product),
    path("products/<int:product_id>/delete/", delete_product),

    # EXPORTS
    path("exports/", exports_list_create),
    path("exports/<int:export_id>/download/", export_download),
    path("exports/<int:export_id>/", export_update),
    path("exports/<int:export_id>/delete/", export_delete),

    # MEMBERSHIP / ROLES
    path("memberships/me/", current_membership_view),
    path("memberships/", memberships_list_view),
    path("memberships/<int:membership_id>/", membership_update_view),
]