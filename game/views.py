from django.http import HttpResponse
from django.shortcuts import render
from django.views.decorators.http import require_safe


@require_safe
def index(request):
    """ゲームのシェル HTML。画面遷移はクライアント側(static/game/js/router.js)で行う。"""
    return render(request, "game/index.html")


@require_safe
def robots_txt(request):
    return HttpResponse("User-agent: *\nDisallow: /\n", content_type="text/plain")


@require_safe
def healthz(request):
    return HttpResponse("ok", content_type="text/plain")
