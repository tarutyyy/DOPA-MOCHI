class NoIndexMiddleware:
    """公開ドメインだが検索エンジンには載せない(meta robots に加えてヘッダーでも指示)。"""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response["X-Robots-Tag"] = "noindex, nofollow"
        return response
