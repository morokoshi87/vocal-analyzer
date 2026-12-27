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

### 録音波形からのオフライン再解析

Node.js と FFmpeg / ffprobe をローカルに準備する。アプリ本体と同じ関数を読み込んで、録音ファイルの最初の音声チャンネルを再解析する。

```sh
node tests/reanalyze.test.cjs
node tests/reanalyze.cjs /private/path/recording.webm > /private/path/reanalysis.json
node tests/reanalyze.cjs /private/path/recording.webm --seconds 15 --sensitivity 0.005 > /private/path/preview.json
node tests/replay.cjs /private/path/reanalysis.json
```

FFmpeg は Web Audio のデコーダと同一ではないため、デコード時刻や波形が異なることがある。感度はアプリと同じ値を指定し、比較では同じ時刻基準を使用する。結果は標準出力のみ（外部送信なし）。個人データはリポジトリ外に保存すること。入力はローカルファイルのみ、展開後のPCMは最大256 MiBまで。長時間録音には `--seconds` で短い試験区間を指定できる。


### 技法検出の人工F0イベントベンチマーク

```sh
node tests/technique-benchmark.test.cjs
node tests/technique-benchmark.cjs
```

固定された開発用・独立評価用seedから人工音程軌跡を生成。in-domain と stress（従来仕様の範囲外も含む）を分け、同一種類・区間IoU 0.30以上の最大一対一対応によりTP/FP/FN、P/R/F1を集計する。対応イベントのみの始終端/幅/ビブラート周波数誤差と、ケース種類別結果も出力する。分母0はnull。歌唱品質の採点や実録音のF0精度ではなく、合格基準も設定しない。
