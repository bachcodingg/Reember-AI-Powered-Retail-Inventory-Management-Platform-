from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register(r'inventory-sessions', views.InventorySessionViewSet, basename='inventory-session')
router.register(r'inventory-items', views.InventoryItemViewSet, basename='inventory-item')

urlpatterns = [
    path('', include(router.urls)),

    path("videos", views.list_videos),

    path("videos/upload", views.upload_video),
    path("process-video/", views.process_video, name="process-video"),

    path("videos/<uuid:video_id>", views.get_video),

    path("videos/<uuid:video_id>/rename", views.rename_video),

    path("videos/<uuid:video_id>/delete", views.delete_video),

    path('match-barcodes/', views.MatchBarcodeView.as_view(), name='match-barcodes'),

    path('crop-barcode/', views.BarcodeCropView.as_view(), name='crop-barcode'),

    path('sessions/create-session/', views.create_inventory_session, name='create-inventory-session'),

    path('sessions/<uuid:session_id>/items/', views.get_session_items, name='get-session-items'),

    path('videos/items/accept/', views.accept_detections, name='accept-detections'),

    path('lut/health/', views.lut_health, name='lut-health'),
]