# vocal-analyzer
Personal real-time vocal pitch analyzer

## 開発者向け検証
リポジトリで以下を実行する。

```sh
node tests/regression.cjs
node tests/replay.test.cjs
node tests/replay.cjs /path/to/session.json /path/to/offline.json
```

replay はアプリの「高密度再解析」後に保存した詳細データ JSON（`offlineAnalysis.frames`）または再解析JSON（`frames`）を読み、現在の歌唱技法検出器で再検出する。旧候補と区間マーカーの集計は保存情報がある場合のみ行う。集計は候補の中点による便宜的な分類で、正解区間との厳密な照合でも歌唱力評価でもない。録音波形からの音程再解析は行わない。

個人録音や JSON、再検出結果を公開リポジトリにコミットしないこと。
