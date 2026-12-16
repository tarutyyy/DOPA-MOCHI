from whitenoise.storage import CompressedManifestStaticFilesStorage


class GameStaticStorage(CompressedManifestStaticFilesStorage):
    """ES Modules の import / export 文の参照先もハッシュ付きファイル名に書き換える。

    これにより、すべての JS を長期キャッシュしつつ、更新時は確実に新しい版が読まれる。
    """

    support_js_module_import_aggregation = True
