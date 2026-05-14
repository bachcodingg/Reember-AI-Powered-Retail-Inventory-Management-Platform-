"""
URL configuration for project project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path, include
from django.views.generic import RedirectView
from api.views import list_products, product_detail

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', RedirectView.as_view(url='login/')), 
    #path("api/", include("computerVision.urls")),
    #path('api/cv/', include('computerVision.urls')),
    path("api/", include("api.urls")),
    
    path("api/products", list_products),
    path("api/products/<int:product_id>", product_detail),

    path("api/", include("catalogs.urls")),
    path("api/inventory/", include("inventory.urls")),
    path("api/", include("inventory.urls")),
    
    path("api/", include("computerVision.urls")),
]
