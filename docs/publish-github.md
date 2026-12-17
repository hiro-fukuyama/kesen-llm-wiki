# GitHub公開手順

対象リポジトリ: `hiro-fukuyama/kesen-llm-wiki`

## 1. GitHubで空リポジトリを作る

GitHubで `kesen-llm-wiki` という名前のPublicリポジトリを作成します。README、.gitignore、ライセンスは追加せず、空のまま作成してください。

## 2. ローカルからpushする

```bash
cd kesen-llm-wiki
git init -b main
git add .
git commit -m "Initialize Kesen LLM Wiki"
git remote add origin https://github.com/hiro-fukuyama/kesen-llm-wiki.git
git push -u origin main
```

すでにリモートが設定されている場合は、`git remote add` を省略します。

## 3. GitHub Pagesを有効化する

リポジトリの `Settings` → `Pages` → `Build and deployment` で、Sourceを `GitHub Actions` に設定します。

同梱の `.github/workflows/pages.yml` が、`main` へのpush時に検査とビルドを行い、静的サイトを公開します。

## 4. 公開後に確認すること

- トップページが表示される
- Wikiページと原資料ページが開ける
- 検索が動く
- 現在の話題の再確認日が表示される
- 独自ドメインを使う場合はDNSとPages設定を合わせる
