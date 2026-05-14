from django.contrib import admin
from .models import Video, ProcessingJob, DetectionResult, InventorySession, InventoryItem

@admin.register(Video)
class VideoAdmin(admin.ModelAdmin):
    list_display = ('video_id', 'status', 'created_at')
    list_filter = ('status',)

@admin.register(ProcessingJob)
class ProcessingJobAdmin(admin.ModelAdmin):
    list_display = ('id', 'video', 'status', 'created_at')
    list_filter = ('status',)

@admin.register(DetectionResult)
class DetectionResultAdmin(admin.ModelAdmin):
    list_display = ('id', 'detected_label', 'barcode_type', 'confidence', 'created_at')
    search_fields = ('detected_label',)

@admin.register(InventorySession)
class InventorySessionAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'status', 'created_at')
    list_filter = ('status',)
    search_fields = ('name',)

@admin.register(InventoryItem)
class InventoryItemAdmin(admin.ModelAdmin):
    list_display = ('id', 'session', 'sku_barcode', 'quantity', 'is_manual_override', 'created_at')
    list_filter = ('is_manual_override', 'session')
    search_fields = ('sku_barcode',)