from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views
from .views import DetectionViewSet

router = DefaultRouter()
router.register(r'detections', DetectionViewSet, basename='detection')

urlpatterns = [

    # Reference Images
    path("reference-images/upload-url/", views.get_upload_url, name="reference_image_upload_url"),
    path("products/<int:product_id>/reference-images/", views.product_reference_images, name="product_reference_images"),
    path("reference-images/<uuid:image_id>/", views.reference_image_detail, name="reference_image_detail"),
    path("reference-images/<uuid:image_id>/delete/", views.reference_image_delete, name="reference_image_delete"),
    path("reference-images/<uuid:image_id>/set-primary/", views.reference_image_set_primary, name="reference_image_set_primary"),

    # Locations and Zones
    path("locations/", views.locations, name="locations"),
    path("locations/<uuid:loc_id>/", views.location_detail, name="location_detail"),
    path("locations/<uuid:loc_id>/archive/", views.location_archive, name="location_archive"),
    path("zones/", views.zones, name="zones"),
    path("zones/<uuid:zone_id>/", views.zone_detail, name="zone_detail"),
    path("zones/<uuid:zone_id>/archive/", views.zone_archive, name="zone_archive"),
    path("locations-with-zones/", views.locations_with_zones, name="locations_with_zones"),

    # Sessions
    path("sessions/", views.inventory_sessions),
    path("sessions/clear-all/", views.clear_all_sessions, name="sessions-clear-all"),
    path("sessions/<uuid:session_id>/", views.inventory_session_detail),
    path("sessions/<uuid:session_id>/items/", views.inventory_session_items, name="session-items"),
    path("sessions/<uuid:session_id>/finalize/", views.inventory_session_finalize),
    path("sessions/<uuid:session_id>/archive/", views.inventory_session_archive),
    path("api/", include("computerVision.urls")),

    # Notes and Flags (my part)
    path("products/<int:product_id>/flags/", views.product_flags, name="product_flags"),
    path("products/<int:product_id>/notes/", views.product_notes, name="product_notes"),
    path("flags/unresolved/", views.unresolved_flags, name="unresolved_flags"),
    path("flags/<uuid:flag_id>/resolve/", views.flag_resolve, name="flag_resolve"),
    path("flags/<str:flag_id>/assign-barcode/", views.flag_assign_barcode),
    path("notes/<uuid:note_id>/", views.note_detail, name="note_detail"),

    # Teammate's Detection endpoints
    path("", include(router.urls)),
]