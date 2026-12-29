# vocal-analyzer
Personal real-time vocal pitch analyzer

[アプリを開く](https://morokoshi87.github.io/vocal-analyzer/) | [はじめての方・日常練習の使い方](docs/USER_GUIDE_JA.md)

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

FFmpeg は Web Audio のデコーダと同一ではないため、デコード時刻や波形が異なることがある。感度はアプリと同じ値を指定し、比較では同じ時刻基準を使用する。結果は標準出力のみ（外部送信なし）。個人データはリポジトリ外に保存すること。入力はローカルファイルのみ、展開後のPCMは最大256 MiBまで。長時間録音には `--seconds` で短い試験区間を指定できる。 Ver.0.3.68から録音後の推定器は `centered-yin-v8-octave-continuity`。比較用 `--pre-octave` は旧v7（急変欠測補正あり・今回の補正なし）、以前からの `--baseline` はv6（急変欠測補正なし）を実行する。旧版の保存済みJSONを自動的に書き換えることはない。


### 技法検出の人工F0イベントベンチマーク

```sh
node tests/technique-benchmark.test.cjs
node tests/reviewed-shape-evaluator.test.cjs
node tests/technique-benchmark.cjs
```

固定された開発用・独立評価用seedから人工音程軌跡を生成。in-domain と stress（従来仕様の範囲外も含む）を分け、同一種類・区間IoU 0.30以上の最大一対一対応によりTP/FP/FN、P/R/F1を集計する。対応イベントのみの始終端/幅/ビブラート周波数誤差と、ケース種類別結果も出力する。分母0はnull。歌唱品質の採点や実録音のF0精度ではなく、合格基準も設定しない。

### 音程系列の外部参照比較（ローカル専用）

```sh
node tests/pitch-compare.test.cjs
node tests/pitch-compare.cjs --reference-kind annotated /private/app.json /private/reference.csv
# 複数録音のプール集計（各ペアは同じ録音・時刻基準）
node tests/pitch-compare.cjs --reference-kind annotated /private/a.json /private/a.csv /private/b.json /private/b.csv
```

参照CSVはヘッダー `time_s,f0_hz`、厳密な昇順時刻（秒）、周波数（Hz）。0は参照側の無声、空欄は注釈欠損（無声・ゼロ誤差とは異なる）。オフライン再解析JSONまたは詳細セッションJSONを入力する。参照の種類は必ず指定する（`estimator`=他の推定器、`annotated`=注釈、`known`=既知の物理的・人工的なF0。**楽譜の目標音と実際のF0の真値は別**）。異なる種類をプールしない。

相互最近傍の時刻（既定6ms以内、`--max-delta-ms`で変更可）を一対一対応させ、未対応フレーム・欠損・両者の有声/未検出・cent差・約オクターブ差・候補到達性を分離集計する。候補情報がない古い出力は不明扱い。誤差の集計は両者有声のみ、分母0はnull。他推定器との一致率は真の測定精度でも歌唱品質でもない。

オプション：ローカルでPraatによる参照推定を生成する。Python環境に別途 `praat-parselmouth==0.4.7`（Praat 6.1.38）を準備。CIの比較コアに追加依存は不要。

```sh
python tests/praat-reference.py /private/exercise.wav > /private/reference.csv
node tests/reanalyze.cjs /private/exercise.wav > /private/app.json
node tests/pitch-compare.cjs --reference-kind estimator /private/app.json /private/reference.csv
```

Praat既定比較設定は autocorrelation/10ms/60–1600Hz。WAVの第一チャンネルを使い、版・設定をstderrに出力。参照CSV・音声・分析JSON・個人結果は公開リポジトリ外で保持する。自動的な外部素材取得や送信は行わない。詳細なデータ利用条件と既知の限界は [検証計画](docs/VALIDATION_DATASETS.md) を参照。

### 倍音の解析的なF0ストレス試験

```sh
node tests/harmonic-stress.cjs
node tests/harmonic-stress.test.cjs
```

既知の最短周期を持つ単純な人工持続音で、強い倍音と弱い基本波の組み合わせを調べる開発用ベンチマーク。基本波がない純音を負例として含む。実歌唱での品質・知覚ピッチの採点ではない。既存版の限界を示すため、Ver.0.3.7では基本波0.20以上と純音の48ケース、および別条件71ケースを回帰テストにした。相対振幅0.05と0.10の弱い基本波はなお未解決で、全ケース必須合格には設定しない。

### 小音量・雑音と音程欠測の診断

```sh
node tests/voicing-benchmark.test.cjs
node tests/voicing-benchmark.cjs
node tests/adaptive-gate-probe.cjs
```

既知の周期音・雑音・無音などを用い、感度閾値の違いでF0の検出/欠測/誤差がどう変化するか調べる診断用。人の声以外の周期音（ハム音）は発声と別に集計する。最後のコマンドは音量差に応じてゲートを調整する**開発上の試験案**であり、公開アプリの感度設定を変更しない。実際の声と環境音を完全に分離する機能ではない。

### 音程周期性と歌唱技法候補の診断（オプション）

```sh
python tests/modulation-probe.test.py
python tests/modulation-probe.py /private/app.json /private/reference.csv --wav /private/exercise.wav
```

NumPy が必要（WAVを指定して相対RMS周期性も調べる場合はParselmouthも必要）。外部F0系列に短時間の直線傾向＋正弦波を当てはめ、十分な周期数のある窓を集計し、アプリのビブラート候補との重なりを調べる。短い窓では遅い変動を評価できない。正弦波の当てはまりは、歌手の意図・技法名・上手さの真値ではない。振幅幅は相対dBで物理的音圧ではない。入力と出力はローカル限定。公開リポジトリに録音・フレームデータを含めない。

### 周期的な音程変動の参考計測（Ver.0.3.8）

高密度再解析後の「周期的な音程変動（参考計測）」は、移動する音高中心から一定の周期をもつ変動を推定する。ビブラート、トリルなど複数技法に共通する観測で、技法・意図・歌唱品質を確定しない。全幅は正弦波のpeak-to-peak推定値、Hzは振動の速さ。幅CVは複数の局所窓から得た幅の変動で、従来の極値間幅CVとは別。候補がないことは、意図した技法がないことや歌が悪いことを意味しない。

グラフの候補表示は「周期変動＋しゃくり・フォール」と「従来の技法候補」を切り替えできる。各候補ボタンからその時刻へ移動する。二つの方式が同じ区間を示しても件数を合算しない。既存の `techniques`、F0アルゴリズム識別子、詳細JSON schema 3 は維持し、`periodicMotionAlgorithm: "detrended-local-sinusoid-v1"` と `periodicMotion` を追加。未計測の旧保存データに対しては保存済み結果不明（null）と空配列（計測済み候補なし）を区別する。

```sh
node tests/periodic-motion-probe.test.cjs
node tests/periodic-motion-integration.test.cjs
node tests/periodic-motion-probe.cjs /private/path/offline.json
```

検証CLIは公開アプリ内の同じ関数を読み、ローカルF0系列から再計測できる。実録音での検証の範囲・制約は [検証記録](docs/VALIDATION_DATASETS.md) を参照。保護音源・個人データを公開しない。

### 急変時の音程欠測補正（Ver.0.3.9）
高密度再解析のF0に、前後の音程から推定した急変の向き・元波形の周期根拠・倍音確認・二窓の一致を満たす短い欠測区間だけを補正する処理を追加。既存の有声推定を変更せず、ライブ経路にも反映しない。グラフの黄点は欠測から推定したフレームであり、未補正の測定点とは区別する。新処理の識別子・件数・補正フレーム情報はJSONに保存。旧版との比較には `node tests/reanalyze.cjs /private/path/recording.webm --baseline` を使用する。検証済みの範囲・限界は[検証資料](docs/VALIDATION_DATASETS.md)参照。

### 目標音との比較（Ver.0.3.10）
高密度再解析後、単音を歌った区間と目標の音名（A4=440Hz、例 A3/C#4）、練習の意図を指定する。全区間・冒頭25%・中央50%・末尾25%で目標との符号付き中央値、絶対偏差中央値、中央90%の音程幅、検出率を計測する。区間を選び直すと再計測が必要。結果は `offlineAnalysis.targetPractice`（再解析単独JSONでは `targetPractice`）に保存。意図はユーザーの指定情報であり判定結果ではない。数値は技法の正確な境界、歌唱力、発声の健康を示さない。
```sh
node tests/target-practice-probe.cjs /private/app.json A3 0.2 1.5 scoop
node tests/target-practice-probe.cjs /private/reference.csv A3 0.2 1.5 scoop
node tests/target-practice-probe.test.cjs
node tests/target-practice-integration.test.cjs
```
診断CSVは10ms間隔の `time_s,f0_hz`、無声は0。目標音を最寄りの音やオクターブへ自動補正しない。明示的な欠測・未観測区間は0誤差に含めず、データ不足では推定値なし。大きな跳躍・広い変動は別音程や追跡誤りの可能性を示す注意表示であり、品質の合否ではない。

### 声質の録音条件依存性（ローカル診断、アプリ未実装）
明示的に許諾された単音・基礎練習WAVを入力し、元波形と減衰、現在のF0用ブロック平均、Opus 32kbps再符号化、帯域制限のシミュレーションを同一時刻の窓で比較する。CPPS・2–4kHz/低域および4–8kHz/低域のエネルギー比・dBFSの変化を集計する。声質・生理・歌唱力の判定ではない。元のPraatで有声支持のある窓のみを使うため、囁き・フライ等には適用できない場合がある。音声も音程系列も出力しない。FFmpeg（libopus対応）、NumPy、Parselmouthが必要。
```sh
python -m pip install numpy==2.3.5 praat-parselmouth==0.4.7
python tests/timbre-recording-probe.test.py
python tests/timbre-recording-probe.py /private/exercise1.wav /private/exercise2.wav
```

### 目標音の範囲に連続して入った時刻（診断CLI・Ver.0.3.15以降の本体でも使用）
`target-hold-support-v1` は指定した許容幅・最低持続時間を満たす観測区間、最初/最後の区間と有効F0内の範囲内割合を計測する。欠測・無声を跨がない。目標への最初の**観測上の**到達で、真の発声開始・音符や技法の境界・歌唱力の採点ではない。±50cent、0.2秒等は課題の設定値に過ぎない。意図したビブラートや装飾の上手さを範囲内滞在で評価しない。
```sh
node tests/target-hold-probe.cjs /private/app.json A3 0.0 1.2 50 0.2
node tests/target-hold-compare.cjs /private/app.json /private/reference.csv A3
node tests/target-hold-probe.test.cjs
```
比較CLIは25/50/100cent×0.1/0.2/0.3秒の設定をすべて集計。Praat等の別推定器の設定（特に低音のfloor）も記録し、真値とは扱わない。

### オクターブ候補の波形根拠（ローカル診断・未実装）
Praat ACのfloor40/60HzとアプリF0を10ms系列で比較し、約1oct違いでの長周期/半周期の波形相関、低い候補の奇数・偶数部分音のエネルギー割合を集計する。音響上の周期候補の根拠のみであり、知覚音高、発声器官、声質の分類や歌唱力判定ではない。公開版は自動的なオクターブ補正を変更しない。
```sh
python tests/octave-evidence-probe.test.py
python tests/octave-evidence-probe.py /private/exercise.wav /private/app.json
```
複数のWAV/JSONペアを指定可能。NumPy/Parselmouthが必要。個別録音名を含むローカル集計を出力するが音声・音程系列を出力しない。

### 同一目標の反復練習比較（診断CLI・Ver.0.3.12以降の本体でも使用）
`target-repeat-summary-v1` は同じ目標音・意図・条件・推定器の複数試行について、試行ごとの符号付き中心偏差とその絶対値、試行間の標準偏差・中央値からの絶対偏差、試行内の揺れ、検出率を別々にまとめる。全試行を同じ重みで扱い、未測定・注意付き試行を記録する。注意付き試行を除外した参考集合は別出力。1試行では再現性を計測しない。条件IDは利用者による宣言で、実際の母音や録音条件を自動確認するものではない。
```sh
node tests/practice-repeat-probe.cjs A3 steady middle task1 app-v7 /private/take1.json 0.1 1.3 /private/take2.json 0.2 1.4
node tests/practice-repeat-probe.test.cjs
```
同一ファイル内の重複する区間を拒否。短い単音区間・条件を揃えて選択し、異なる目標音・意図・アルゴリズムは分ける。歌唱力の採点や学習効果の証明ではない。

### 録音前の練習目標・参考音（Ver.0.3.11）
ページ上部で目標音と練習意図を選び「参考音を聞く」を押すと、短い純音を再生する。音量は端末で調節する。目標記録のチェックを入れると録音開始時の目標が `settings.practicePlan` と再解析JSONの `practicePlan` に記録され、下部の目標音比較欄に初期設定される。録音後に単音区間を選択し、必要なら比較目標を変更できる（事前目標は保持）。録音・再解析・自動テスト中は参考音を再生できず、参考音再生中は録音開始を禁止する。純音は目標の音高提示のみで、模範歌唱・自動採点ではない。

### 反復練習の履歴（Ver.0.3.12）
1. 録音し、高密度再解析後に目標音と単音区間を指定して比較する。
2. 同じ母音・長さ・録音条件では同じ条件名を入力し、「この試行を履歴に保存」を押す。録音ごと、または重複しない区間ごとに保存可能。
3. 「反復練習の履歴」で同じ条件を選び、全区間・冒頭・中央・末尾で試行間のばらつきと目標偏差を比較する。目標、意図、条件、推定方式・感度・サンプルレート、事前目標の有無が異なる記録は別グループ。音程が意図的に変化している場合、小さい偏差やばらつきが優れているとは限らない。欠測や注意付き試行も残す。
4. 各試行を選んで個別削除、または「履歴JSON保存」で自分のバックアップを保存できる。ブラウザのローカルストレージ（上限1000件）にのみ保存し、自動外部送信なし。ブラウザのデータ消去・端末変更に注意。音声とF0系列は既存の分析セットで別途保存する。履歴JSONの追加復元は0.3.13で対応。端末間の自動同期は未実装。

```sh
node tests/practice-history-integration.test.cjs
node tests/practice-repeat-probe.test.cjs
```

### 履歴のバックアップ復元と日別比較（Ver.0.3.13）
履歴JSONを選択し「履歴を復元（追加）」を押すと、既存の履歴を変更せずに新規試行を追加できる。同じ試行の同一内容はスキップ。同一IDに異なる内容、同じ録音の重複区間、不正なデータや容量超過があれば復元全体を拒否し、元の履歴を残す。ファイルは8MB以内、履歴1000件以内。クラウド送信なし。
同じ練習グループの「保存日ごとの比較」を開くと、選択した比較区間での日別の件数・中心絶対誤差平均・試行間標準偏差を確認できる。保存日と練習日は同じとは限らない。変動の差は課題や録音条件の違いも影響するため、歌唱力の成長を自動判定するものではない。

### 低い別周期の音響根拠（Ver.0.3.14）
高密度再解析後の「別周期の音響根拠（参考計測）」は、現在の推定音より約1オクターブ低い波形周期にも支持がある持続区間を表示する。区間ボタンから録音再生位置に移動できる。目標音と比較した区間に重なると注意を表示する。この参考計測だけでは表示音程や履歴の値を自動補正しない（0.3.68の録音後推定補正とは別）。短い候補、激しい音程変化、録音端、範囲外などは計測不能・未検出の場合がある。参考区間なしは音程の正しさを保証しない。技法・品質・聴覚音高・生理的発声の診断ではない。再解析JSONの `octaveAlternatives` に結果を記録（旧版なし、失敗null、計測済み0件を区別）。反復履歴の注意件数は既存の音程変化・跳躍の注意であり別周期は加算しない。
```sh
node tests/octave-alternative-probe.test.cjs
node tests/octave-alternative-integration.test.cjs
node tests/octave-alternative-compare.cjs /private/exercise.wav /private/app.json /private/floor40.csv /private/floor60.csv
```
比較はローカル計測に限る。推定器間の一致と真値評価を区別する。 [検証詳細](docs/VALIDATION_DATASETS.md)

### 目標範囲への到達と持続（Ver.0.3.15）
単音の目標・区間を選んで「目標音と比較」を実行すると、選んだ幅（±25/50/100cent）と最低持続時間（0.1～5秒の選択肢）で、範囲内時間・最長連続区間・最初/最後の支持・最初の音程検出から最初の支持区間始点までの観測時間を計測する。条件を変更すると同じ区間で再計測する。最初の区間へ移動し録音を確認できる。途中から区間を選ぶ場合、発声開始からの到達時間ではない。意図的なビブラート/滑走や欠測、自動推定の誤りが結果に影響し、合格/不合格や歌唱力の判定には使わない。選択条件と結果は `targetHold`（再解析JSON）に保存し、反復履歴は従来の同条件指標を維持。


### 音程の中心と隣接する中心間の変化（Ver.0.3.16）
高密度再解析後に「音程の中心・中心間の変化（参考計測）」を開く。時間方向に平滑化した局所中心が比較的狭い範囲にある区間を表示し、タップで再生位置とグラフを移動する。グラフの候補表示「音程中心の参考線」では桃色の破線で中心の支持端を表示する。中心の音名・周波数・最寄り音名からのcent差と平滑中心の全幅は参考値で、元のF0の揺れ幅や実際の音符の長さではない。
同じ有声区間内の70cent以上離れた隣接中心について安定中心間の差と支持端間隔を表示。ビブラートやトリルと重なる場合、低い別周期の参考がある場合は注意を表示する。短い音・連続した音程変化・無声や欠測により計測できない場合がある。音符の自動分節、技法名、歌唱力の評価ではない。再解析JSONに `pitchCenters` を保存（旧版なし、計測失敗null、計測済み0件を区別）。元のF0・目標比較・練習履歴を変更しない。

```sh
node tests/pitch-center-probe.cjs /private/exercise.json
node tests/pitch-center-compare.cjs /private/exercise.json /private/reference.csv
node tests/pitch-center-probe.test.cjs
node tests/pitch-center-integration.test.cjs
```
測定方式と公開練習録音による独立推定器との比較は[検証詳細](docs/VALIDATION_DATASETS.md)を参照。推定器との一致は専門注釈や歌唱品質の正解ではない。


### 周期変動のモデル中心（予備診断・公開UI未実装）
```sh
node tests/periodic-center-probe.cjs /private/app.json /private/reference.csv
node tests/periodic-center-probe.test.cjs
```
既存周期候補の同じ窓と周期率で定数＋傾き＋正弦/余弦を独立最小二乗適合させ、アプリと参照推定器のモデル中心を比較する。高い適合は一つの意図した音、安定した音程やビブラートを保証しない。既存の音程中心・F0・履歴を変えない。詳細は[検証記録](docs/VALIDATION_DATASETS.md)。


### 2音の音程間隔を練習（Ver.0.3.17）
上部の「2音の間隔を練習する」から2つの目標音を入力し、必要に応じて各参考純音を聞く。順に2音を録音して高密度再解析後、2つの単音区間を時間順に指定する（音程中心の参考区間を選んで設定することも可能、目標音は自動変更しない）。「2音を比較」で各音の元F0の時間重み付き中央値・目標からの偏差・中央90%幅・検出率と、目標の音程間隔/観測間隔/その差を確認する。全区間と中央50%の両方の値で区間選択の影響が分かる。2音とも同方向に大きくずれても間隔が合うことがある。周期変動・別周期・追跡の注意は品質評価ではない。発声/音符境界や滑走時間を推定せず、単音履歴には自動保存しない。個別再解析JSONの `targetIntervalPractice` へ保存。
```sh
node tests/interval-practice-probe.cjs /private/app.json A3 0.3 1.2 C4 1.7 2.5 whole
node tests/interval-practice-probe.test.cjs
node tests/interval-practice-integration.test.cjs
```
各音の目標は録音後も変更でき、事前目標の固定記録はこの版では単音のみ。[検証詳細](docs/VALIDATION_DATASETS.md)

### 2音の事前目標と反復履歴（Ver.0.3.18）
- 2音の目標を次の録音に記録することができます。録音後に区間と目標を指定して比較し、録音前の2音目標と一致する試行と、事後指定・変更した試行は別グループにします。
- 比較後に条件名を付けて履歴へ保存します。対象音の順番・比較範囲（全区間/中央50%）・解析設定・事前目標との一致・条件名が同じ試行だけを集計。各音と音程間隔の符号付き平均・絶対偏差平均・試行間SDは別々に表示し、各音の測定件数と両音測定件数を区別します。注意表示なしの参考部分集合も、全件集計を残したまま表示します。
- 単音履歴と独立した `interval-practice-history-v1`（最大1000件、端末内のみ）。別々の履歴JSON保存/追加復元に対応。同一録音で選んだ区間が重複する試行は二重保存できません。録音やF0系列は含めません。条件・試行数・測定上の注意・区間長の影響を考慮し、歌唱力の採点や自動的な成長判定はしません。

```sh
node tests/interval-history-integration.test.cjs
# 任意のローカル単音連結課題で参照推定器と反復集計を比較
node tests/interval-repeat-compare.cjs /local/manifest.json /path/to/python3
```

診断のmanifestは `[{group:0,id:"trial1",a:"A3",b:"B3",first_end:1.0,second_start:1.2,end:2.2,path:"pair.wav"}]` 形式のJSON（実際のPCM長に合わせる）。第一音の開始は0秒。個別の合法な単音練習を連結したファイル等のみ対象とし、同一の固定区間を両推定器で比較します。Praat AC（floor 60/40Hz）との一致は人間の正解注釈とは異なります。

### 1周期ごとの速度・幅（Ver.0.3.19）
高密度再解析後、「周期的な音程変動」欄の下にある「1周期ごとの速度と幅（参考計測）」を開き、候補区間を選択して測定します。山→山・谷→谷の完全周期の速度・局所線基準の幅・範囲・CV（3周期以上で参考表示）を別々に確認できます。個別周期を選ぶと再生位置へ移動し、選択した候補の両基準を `periodicCycleDetail` として再解析JSONに保存します。区間を変えると古い計測は無効になります。

不完全周期・欠測・大きな跳躍を除くため、候補区間の実際の全周期数ではありません。速い揺れの幅は音程推定の時間窓で小さくなる場合があります。トリル/トリッロ・意図的な揺れとの区別や歌唱品質の採点は行いません。窓ごとのCVと周期ごとのCVは別の測定値です。

```sh
node tests/periodic-cycle-probe.test.cjs
node tests/periodic-cycle-integration.test.cjs
node tests/periodic-cycle-probe.cjs /local/app.json /local/reference.csv
```

### 時間応答と独立EGGの追加診断（本体変更なし）
短時間のF0推定候補を現行F0に置換する3案を検証する研究用コマンドです。既知の人工信号では改善する一方、実歌唱や独立EGGとの一致は改善せず、本体には適用していません。

```sh
node tests/f0-dynamic-response-probe.test.cjs
node tests/f0-dynamic-response-probe.cjs --grid
node tests/f0-dynamic-response-probe.cjs --source-filter-grid
node tests/f0-dynamic-response-probe.cjs /local/voice.wav /local/reference.csv
python tests/egg-cycle-reference.py /local/egg.wav --rapt-json /local/rapt.json > /local/egg-reference.csv
python tests/egg-cycle-reference.test.py
```

EGG診断にはNumPy、SciPyを使用し、録音の声帯接触信号を物理的な選択参照に用います。同期マイク/EGGの権利を確認したローカル音源を使用してください。RAPT JSONは10msフレームの4列配列（Hz、voicing、RMS、相関）。声帯接触信号は歌唱の質・知覚音高を直接示しません。

### 実声波形への既知相対FMと局所周期の診断（本体変更なし）
権利を確認した単独持続母音WAVについて、2設定のPraatが一致する定常区間を先着順で選び、既知の時間軸変換で周期変調を加えたローカル人工試料を生成します。自然な歌唱や発声機構の真値ではありません。出力先は空ディレクトリとし、生成音声・参照軌跡を共有しないでください。

```sh
python tests/warped-vowel-probe.py /local/new-folder /local/isolated-vowel.wav
# --short は1.6秒、--brief は短い単音用0.7秒で高速条件のみ
node tests/warped-vowel-compare.cjs /local/new-folder --local-period
node tests/local-period-probe.cjs /local/original.wav /local/reference.csv
python tests/warped-vowel-probe.test.py
node tests/local-period-probe.test.cjs
```

局所周期の比較用出力は既存追跡の同オクターブ内に限定し、欠測・弱い/補正済みF0を変更しません。短い支持長の相関、局所時間変換、曲率による限定条件を個別に比較します。アプリのF0・検出閾値・評価は変更していません。

同期して記録された単独発声のステレオ音声（左マイク、右EGG）では、両チャンネルに同一の既知時間変換を施し、変換後のEGGから直接周期参照を測れます。声帯接触の周期推定と自然な歌唱・知覚音高は同一ではありません。

```sh
python tests/egg-cycle-reference.py /local/egg.wav --egg-ac-mask > /local/egg-reference.csv
python tests/paired-egg-warp-probe.py /local/paired.wav /local/new-paired-folder
node tests/paired-egg-compare.cjs /local/new-paired-folder
node tests/paired-egg-compare.cjs /local/new-paired-folder --sensitivity .0025
node tests/paired-egg-compare.cjs /local/new-paired-folder --gain 8
python tests/paired-egg-warp-probe.test.py
```

感度/固定ゲインの変更は診断条件で、本体の自動増幅・歌唱の評価ではありません。クリップする固定ゲインは拒否されます。

### 録音レベル・未検出理由の診断（Ver.0.3.20）
高密度再解析後、折り畳み「録音レベルと音程が測れなかった箇所」を開きます。検出/未検出の件数に加えて、利用可能な実際の16/32ms解析窓の音量条件未満（無音を含む）、録音端、周期候補が出ない、候補が追跡条件未満、追跡候補が未選択を区別します。センタリングされた2窓のDCを除く標準偏差を用いており、音圧や声の良否を示しません。約0.1秒以上の同一理由の参考区間を、長い順で12件表示します（再解析JSON `inputSupport` は最大40区間、全フレームの件数は別記）。

現在の感度で失われた点のうち、感度「高」の**音量条件だけなら**通過する点を表示します。該当する場合はボタンで感度を「高」に変更し、同じ録音を再解析できます。既存の比較・参考計測はリセット、録音と保存済み履歴は維持します。再解析が失敗した場合は既存の解析を保持します。感度自体は上部の設定でも変更できます。

同じ録音・同じ解析時刻・異なる感度で再解析に成功すると、前回に対する新規検出・喪失・共同検出点の音程差や約1オクターブ差を `sensitivityComparison` として表示/保存します。前のF0軌跡は追加保存しません。音量条件を通っても音程が測れるとは限りません。高感度は雑音・環境音も拾う可能性があり、比較でどちらが正しいと判定しません。自動感度・自動増幅・歌唱品質採点・録音内容の変更は行いません。

```sh
node tests/input-support-probe.test.cjs
node tests/input-support-integration.test.cjs
node tests/input-support-offline-run.test.cjs
node tests/input-support-probe.cjs /local/recording.wav /local/reference.csv
```

### 周期変動の速度・全幅の練習目標（Ver.0.3.21〜0.3.22）
上部「周期変動の速度・幅を練習する」から、速度（Hz）と全幅（cent、山・谷間の局所線基準の幅）の下限・上限を任意で指定できます。片方だけでも構いません。「次の録音にこの練習目標を記録する」を選ぶと、録音開始時に単音・2音の目標とは独立して設定を固定します。後からの変更もできますが、事前目標とは区別します。

録音後、高密度再解析し、既存の周期変動候補から1区間を選んで1周期ずつ測り、「設定した速度・幅と比較」を押します。山→山、谷→谷それぞれで、観測できた完全周期に対する速度/全幅の下限未満・範囲内・上限超、両方指定時には両方/速度のみ/幅のみ/どちらも範囲外の件数を別表示します。完全周期の観測支持時間、補正および低い別周期との重複を示します。

**全幅比較の保留を強化しました（0.3.22）。** 6Hz以上（候補のガイド速度または個別周期）の幅は、時間窓による過小推定の反証があるため範囲比較の分母・分子から外します。6Hz未満でも、測定幅±max(10cent, 測定幅の10%)（下限は0）を当てはめたときに目標の境界にまたがるなら、幅に関する範囲分類を保留。保留理由は別々に表示し、全幅・両軸の分母には含めません。速度の比較と元の幅の参考値は維持します。この余裕は検証に基づく暫定的な表示条件であり、真値の信頼区間や誤差保証ではありません。未検出・保留は失敗ではなく、良い歌唱の速度や品質を定義するものでもありません。

録音前目標は `periodicPracticePlan`、実際の比較は `periodicCycleDetail.practiceTarget`（0.3.22は `periodic-practice-range-v2`）として個別再解析JSONに保存します。候補・入力目標・新しい解析の変更に伴い以前の比較は無効になります。Ver.0.3.23以降は条件別の周期練習履歴に保存できます（下記）。自動評価・外部送信・音程推定器の変更はありません。

```sh
node tests/periodic-practice-probe.test.cjs
node tests/periodic-practice-integration.test.cjs
node tests/periodic-practice-recording.test.cjs
node tests/periodic-practice-probe.cjs --known-grid
node tests/periodic-practice-probe.cjs /local/recording.wav /local/reference.csv
node tests/periodic-practice-probe.cjs --paired-egg /local/paired-warp-folder --gain 8
```

周期幅の測定の反証診断（アプリ本体には代替測定経路を適用していません）：
```sh
node tests/periodic-width-alternatives.test.cjs
node tests/periodic-width-alternatives.cjs --known
node tests/periodic-width-alternatives.cjs --known --independent
node tests/periodic-width-alternatives.cjs --known --boundary
node tests/periodic-width-alternatives.cjs --known --holdout
node tests/periodic-width-alternatives.cjs --dynamic
node tests/periodic-width-alternatives.cjs --negative
node tests/periodic-width-alternatives.cjs --paired /local/paired-warp-folder 8
node tests/periodic-width-alternatives.cjs --warped /local/warped-vowel-folder
node tests/periodic-width-alternatives.cjs /local/exercise.wav /local/reference.csv
```

### 周期変動の反復練習履歴（Ver.0.3.23）
同じ条件で周期練習を繰り返す場合、目標比較の後に条件名を入力し「この周期試行を履歴に保存」を押します。上部「周期練習の履歴を確認する」から、同じ目標・事前目標一致・本人の条件名・F0アルゴリズム/サンプルレート/hop/感度・計測/範囲分類方式ごとの反復練習の集計と日別比較を見られます。山→山と谷→谷は同じ試行に保存して表示基準を選ぶ方式で、周期を合算しません。

- 試行数、完全周期ありの試行数、候補内の観測支持割合、区間長/周期数、試行ごとの速度・生の幅の中央値と試行間SDを表示。幅の過小推定の制約は残ります。
- 速度・全幅・両軸の範囲内率は各試行の率を等重みで平均します。全幅と両軸は幅が比較可能な周期のみが分母、比較可能な周期がない試行は率なし。幅比較可能割合・速度保留・境界保留を別表示。未検出や保留は範囲外・失敗と判定しません。補正/別周期の注意も残します。
- 同録音の重複区間は再保存しません。端末内の独立した周期履歴キーにのみ保存し、音声・F0系列・個別周期・単音/2音履歴は含めず外部に送信しません。1000試行上限。JSONバックアップ・明示的な追加復元（同一試行スキップ、異内容/重複/不正形式は全体拒否、保存失敗時は既存保持）・個別削除に対応。異なる計測/範囲分類版の比較や復元は行いません。試行数や観測支持/幅分類可能割合の差は成長と断定する根拠ではありません。

```sh
node tests/periodic-history-integration.test.cjs
node tests/periodic-history-compare.cjs /local/exercise.wav /local/reference.csv
```

独立研究用母音の合成音響と声門流による固定周波数診断（OPENGLOT Repository I、配布元の利用条件に従い音源はローカルのみ）：

```sh
node tests/openglot-known-source-probe.test.cjs
node tests/openglot-known-source-probe.cjs /local/repository-I-wav-folder
```

### 音程移動の区間計測（Ver.0.3.24・参考）
上部「音程移動を詳しく測る」から、本人指定の短い区間、または既存のしゃくり/フォール候補・音程中心間の候補を選んで計測します。本人指定区間は最初と最後の有声3点の中央値、中心間の候補は既存の平滑中心を参考の前後音程に使います。従来候補が出なくても本人指定区間を計測できます。

- 前後の観測音程差、隣接点の最大変化、基準を越えた変化、移動の10〜90%の通過時刻・所要時間・平均方向速度を表示します。音符/発声の始終端や知覚上の滑走時間とは別です。
- 30cent未満、欠測、速すぎる変化/跳躍、10%・90%の境界未観測や複数回通過、著しい折り返し、急変補正点への依存などは移動時間を保留。測定は3点中央値平滑・観測隣接点間の線形交差、欠測を跨がない暫定参考方式です。保留は失敗でなく、技法の分類/歌唱品質の判定ではありません。周期変動・別周期・急変補正の参考を表示します。
- 候補の端が実際の音程変化を含み切らない場合は自分で区間を見直せます。参考計測は再解析JSONの `glideObservation` に記録し、区間や再解析を変更すると以前の参考計測は無効になります。既存F0、既存候補、履歴、自動送信は変更していません。

```sh
node tests/glide-observation-probe.test.cjs
node tests/glide-observation-probe.cjs --analytic
node tests/glide-observation-probe.cjs --analytic --holdout
node tests/glide-observation-probe.cjs --controls
node tests/glide-observation-probe.cjs --carrier /local/openglot-repository-I-wav
node tests/glide-observation-probe.cjs --carrier /local/openglot-repository-I-wav --holdout
node tests/glide-observation-probe.cjs --pcm-controls /local/openglot-repository-I-wav
python tests/paired-egg-glide-probe.py /local/authorized-paired-exercise.wav /local/paired-glides
node tests/glide-observation-probe.cjs --paired-egg /local/paired-glides 1
node tests/glide-observation-probe.cjs --paired-egg /local/paired-glides 8
node tests/glide-observation-probe.cjs /local/exercise.wav /local/reference.csv
```

### 音程移動の本人指定目標（Ver.0.3.26）
- しゃくりでは到達音、フォールでは出発音、2音間の移動では両方を任意指定できます。録音前の単音/2音プランを転記するボタンもあります。既存の候補を選んでから「候補の範囲を調整」で前後の観測区間を広げられます。
- 前後の端の連続した推定音程の中央値・範囲、目標からの符号付き差を表示。端で観測する時間（0.05/0.1/0.2/0.3秒）と許容幅（±25/50/100cent）は本人が選ぶ練習条件です。欠測・時間の空白・急変補正に依存する端は比較保留。境界を通過しただけの音を持続と扱いません。
- 2音の端の独立した観測があり、双方の目標範囲内に収まり、目標帯が重ならず、移動の根拠が揃った場合のみ、指定目標を基準にした10〜90%の時間を追加計測します。通常の音程移動参考計測とは別です。録音前目標との一致を明示しますが、観測時間と幅は録音後に指定します。
- 再解析JSONの `glideObservation.declared_goals` に任意保存。選択・目標・幅・時間変更で以前の計測を無効化します。音符/発声境界や発声の良否を判定しません。
- [検証条件と結果](docs/VALIDATION_DATASETS.md)。比較器は自然歌唱の品質の正解ではありません。

```sh
node tests/glide-goal-probe.test.cjs
node tests/glide-goal-probe.cjs --analytic
node tests/glide-goal-probe.cjs --analytic --holdout
node tests/glide-goal-probe.cjs --carrier /local/openglot-repository-I-wav --holdout
node tests/glide-goal-probe.cjs --paired-egg /local/paired-glides 8
node tests/glide-goal-probe.cjs --natural /local/exercise.wav /local/reference.csv
```

### 高い倍音と別周期の可能性（参考）
0.3.26では既存のF0を変更せず、再解析時に約3〜8倍の関係の低い既存候補、スペクトルと前後の低い観測音を照合する。参考欄から録音位置へ移動でき、対象区間との重複時は注意表示する。再解析JSONの `higherHarmonicAlternatives` は、候補を自動採用したことや歌唱力の判定を意味しない。近い周波数の干渉等でも表示され、0件は精度保証でない。

```sh
node tests/higher-harmonic-alternative-integration.test.cjs
node tests/higher-harmonic-selection-probe.cjs --synthetic
node tests/higher-harmonic-selection-probe.cjs --contextual
node tests/higher-harmonic-selection-probe.cjs --holdout
node tests/higher-harmonic-selection-probe.cjs /private/isolated-exercise.wav /private/ref40.csv /private/ref60.csv
```

最後の診断は既存の個別ローカル音響練習と独立推定器の比較。候補F0に置換した場合の仮想値も集計するが、本番は置換しない。音源・系列の外部共有は行わない。

独立の同期EGGを含む許可済みローカル基礎練習での強い倍音ストレス診断（本番F0は変更しない）：
```sh
python tests/paired-egg-harmonic-probe.test.py
python tests/paired-egg-harmonic-probe.py /private/paired-exercise.wav /private/new-diagnostic-folder
node tests/paired-egg-harmonic-compare.cjs /private/new-diagnostic-folder
```

### 音程移動の個人練習目標（0.3.27）
録音前/後に符号付き移動幅（cent、上行＋/下行−）と動的10–90%時間（ms）の任意範囲を指定。両端の本人指定観測条件と独立した通過根拠を満たした場合に比較する。基準が異なる既存の参考移動/目標2音の測定は保持。保留や範囲外は歌唱技術の良否の判定ではない。録音前の任意プランは `glidePracticePlan`、比較済みの結果は `glideObservation.practice_range` に保存、履歴追加は別途。

```sh
node tests/glide-practice-range.test.cjs
node tests/glide-practice-range-probe.cjs
node tests/glide-practice-range-probe.cjs --paired /private/paired-glide-folder 8
```

強い倍音の極端な弱い非倍数根拠を調べる診断（本番への変更なし）：
```sh
node tests/paired-egg-harmonic-reachability-probe.cjs /private/paired-harmonic-folder
node tests/higher-harmonic-low-energy-probe.cjs --synthetic
node tests/higher-harmonic-low-energy-probe.cjs --holdout --two-partials
node tests/higher-harmonic-low-energy-probe.cjs /private/paired-harmonic-folder --two-partials
```

### 音程移動の反復練習履歴（0.3.28）
個人目標との比較後、同じ練習条件名を入れて試行の集計値を端末内の独立履歴に保存できる。符号付き移動幅・動的時間の観測中央値/試行間SD、軸別の比較可能件数と保留、保存日ごとの比較を表示。録音前の目標、設定、選択区間種、別の音目標は混ぜない。JSONバックアップ/追加復元は明示的操作のみ。音声・個々のF0は含まない。未検出/保留は不合格ではない。

```sh
node tests/glide-history-integration.test.cjs
node tests/glide-history-compare.cjs /private/paired-glide-folder 8
```

### 独立訓練歌手の発声様式・音響記述の研究診断（本番判定ではない）
公開の非楽曲単母音120例だけをRangeで取得し、ローカルで記述指標・聴取評定の一致を集計する。個別録音と評定原本はコミットしない。`scipy`, `numpy`, `praat-parselmouth` とcurlが必要。

```sh
python tests/vqs-selective-fetch.py /private/vqs-selected
python tests/phonation-acoustic-contrast-probe.py /private/vqs-selected --vqs
python tests/phonation-acoustic-contrast-probe.test.py
```

### 声質の録音スペクトル参考比較（0.3.29）
高密度再解析後に、同じ録音の持続単音のA区間（任意でB）をそれぞれ0.6〜5秒指定。同じ母音・音程・録音条件を本人が確認し、音程観測も支持される場合にB−Aの参考値を表示する。2–4kHz/100Hz–2kHz帯域エネルギー比、基音H1−第2調波H2の未補正振幅差、dBFSを計測。録音・母音・音高・機器・圧縮・雑音に依存し、歌唱力・発声機構・声の健康は判定しない。画面表示だけで履歴や共有JSONには追加しない。

```sh
node tests/voice-reference.test.cjs
python tests/vqs-selective-fetch.py /private/vqs-other-vowel --subset vowel-holdout
python tests/vqs-selective-fetch.py /private/vqs-high --subset pitch-holdout
python tests/vqs-selective-fetch.py /private/vqs-low --subset low-pitch-holdout
python tests/phonation-recording-robustness-probe.py /private/vqs-initial --local-rows /private/initial.json
python tests/phonation-recording-robustness-probe.py /private/vqs-other-vowel --native-only --local-rows /private/other-vowel.json
python tests/phonation-unseen-singer-probe.py /private/initial.json /private/other-vowel.json
python tests/voice-reference-compare.py /private/vqs-initial --app
node tests/voice-reference-pair-probe.cjs /private/vqs-initial
```

### 持続した音程帯（0.3.30）
高密度再解析後に「持続した音程帯」から録音全体、表示中または指定区間に含まれる半音帯の連続観測を計測。A4=440Hz、±25/50cent、最低0.5〜5秒を選択する。条件を満たす帯・短い観測・保留・間の未観測帯、最長時間、5cent内側に狭めた最長時間を分ける。補正・別周期・欠測・帯外を連結しない。境界付近で推定器差が持続観測時間に影響する。ゆっくりした滑走やビブラートにも適用されるため音符検出、発声可能域、快適さ、品質の判定ではない。最大努力を求めない。画面表示のみ。

```sh
node tests/sustained-range.test.cjs
python tests/sustained-range-compare.py /private/vqs-low /private/vocalset-exercises
python tests/sustained-range-egg-compare.py /private/test_Voice_EGG.wav
```

同じ録音を模擬的に変換して持続音程帯の変化を検証する（実際のスマホ機種差とは別）。

```sh
python tests/sustained-range-recording-robustness.py /private/vqs-low
```

### 単音の持続練習履歴と体感（0.3.31）
録音前に目標音を指定して、他の事前目標を同時に選ばず一音だけを練習。終了直後、本人が一音の練習だったことを確認して努力・違和感の自己報告を任意選択する。再解析結果を読む前/後の回答を分け、対象音の持続音程帯の支持状況と独立して端末内履歴に保存する。音響観測を保存しない体感のみの保存も可。1録音1試行。日別・同条件グループ比較、確認付き個別削除、JSONの明示バックアップ/追加復元。体感は通常の録音共有には含めない。履歴JSONには体感が含まれる。主観のカテゴリ・未回答と音響の保留/未観測を混ぜない。病理・安全性・品質・発声能力の評価ではない。

```sh
node tests/range-practice-history.test.cjs
```

人工PCMによる追加の持続練習履歴の反証・旧版の初期F0結果との照合（ローカルの旧checkoutは任意）：

```sh
node tests/range-practice-pcm-probe.cjs /local/old-checkout/tests/reanalyze.cjs
```

### 練習の流れ・録音中の音程表示（0.3.32）
上部の「単音持続を準備」は既存の単音目標・ロングトーンを選択する（他の事前目標がある場合は変更しない）。録音中の音程表示は通常または終了まで非表示を選択でき、録音・音程推定・入力音量は同じ。終了後には今回の表示条件を確認できる。異なる表示条件は履歴の条件名を分ける。実際に画面を見たかや学習効果は判定しない。単音の体感・聴き直し・再解析へのボタン、保存前の持続観測プレビュー（保存と同一条件・計測、画面表示のみ）を追加。録音・保存・共有は手動。

```sh
node tests/practice-guide.test.cjs
```

### 単音の強弱・録音レベル（0.3.33）
高密度再解析後、無理のない単音・母音の持続区間1〜10秒と条件を本人指定。非校正録音レベル（dBFS）の冒頭/中央/末尾各20%中央値と相間差、5–95幅、10等分表示、既存F0の各相の観測支持・独立した音程中央値差。自動ゲイン有効、上限近傍や極小数値では差を保留します。同じ声でも機器・マイク位置で観測が変化します。声量・SPL・生理・技量・増減相境界を判定せず、最大努力は求めません。画面上のみで保存や送信はしません。

```sh
node tests/dynamic-reference.test.cjs
python tests/dynamic-reference-compare.py /private/allowed/*.wav
python tests/dynamic-reference-robustness.py /private/allowed/*.wav
```

### 目的別練習ガイド（0.3.34）
トップの「練習したい課題」で単音持続、単音目標合わせ、2音間隔、周期変動、移動、強弱、声質比較、自由録音を選択。対応する既存設定・結果・履歴への移動ができる。課題切替だけでは事前目標や録音を変更しない。単音持続/合わせは明示ボタンで事前目標を選び、その他は既存設定へ案内。全てのリンクは展開して使用できる。録音・再解析・保存・送信は従来どおり手動で、過去の履歴や計測値を変更しない。

```sh
node tests/practice-guide.test.cjs
```


### 独立した音響形状注釈の検証（研究用、本体の採点ではない）
- `node tests/reviewed-shape-evaluator.cjs /private/annotations.json` は音源を読み込まず、検証者が種類ごとに確認した時間と形状イベントを入力する。仕様と注意点は [VALIDATION_DATASETS.md](docs/VALIDATION_DATASETS.md) の末尾を参照。実際の歌唱技法の品質・機構・意図を判定しない。入力は個人端末内に保持する。


### 練習履歴一覧・まとめてバックアップ（0.3.35）
- 上部の「練習履歴一覧・まとめてバックアップ」を開くと、単音持続・体感、単音目標、2音間隔、周期変動、音程移動の各保存済み試行数・最終保存時刻を見られ、各既存の履歴へ移動できます。試行数は録音回数や成長度ではありません。声質・強弱の独立履歴はありません。
- 「全履歴JSON保存」は5種類を既存の形式のまま1つのファイルにまとめます（`practice-history-backup-v1`、16MB以内）。全種類を読み込めた場合のみ保存。録音やF0系列は含みませんが条件名・体感等の個人情報を含むため、端末内で安全に保管してください。自動送信はありません。
- 復元はファイル選択→全内容を厳密に確認→種類を選択→明示的に追加するボタン。種類ごとに既存の重複・競合・形式検証を使用し、1種類のみ書き込みます。5種類同時のトランザクションではありません。同じ種類を別タブで同時編集しないでください。元の個別JSON保存・復元も使えます。録音・解析・既存履歴スキーマ・共有データには変更を加えません。

- 研究用：`node tests/pause-observation-probe.test.cjs` は孤立した人工信号の既知の音量ゼロ区間と連続した小音量区間を比較。F0欠測を実際の発声休止・スタッカート等の判定にしない。


### 選んだ区間を聴き直す（0.3.36）
- 高密度再解析の音声欄の下に「選んだ区間を聴き直す」。開始・終了秒を自分で指定、表示中のグラフ範囲や単音比較の区間を転用可能。既存の候補・2音・持続・グライド等の位置移動では区間を選択するだけで自動再生しない。声質A/B・強弱欄から指定区間にも移動可能。白点線は区間範囲、通常再生位置は区間再生中に表示しない。
- 元の録音の0.03〜30秒を1回または3回（0.35秒の間隔）再生。元の音声の音程・速度を変えず、通常再生欄の音量・ミュートに従う。5分・32MBを超える録音は通常の再生のみ。範囲は復号音声基準の近似で、切り口の音を歌唱の評価にしない。再生の停止、通常再生への切替、録音・再解析・画面切替で停止する。音声・解析・履歴・共有・計測データの変更や送信はない。
- 実ブラウザのローカル自動テスト（`tests/clip-listening-browser-smoke.cjs`）：Chromeと固定Playwright Coreを使い、人工単一周波数のMediaStreamだけで録音/再解析/区間再生・履歴JSON追加復元を確認する。公開サイトやユーザーのマイク、音声・履歴を使用しない。CIの標準ランナー上で実行する。


### 練習前後の聴き比べ（0.3.37）
- 高密度再解析後、「選んだ区間を聴き直す」で開始・終了を指定して「現在区間を参照Aとして残す」。次の録音を始めても、このタブの一時メモリにAの元録音と指定区間だけを保持します。新しい録音の再解析後、Bの区間を選んで「現在区間を再生（B）」、Aは「参照Aを再生」。どちらも同じ1回/3回設定・通常再生の音量/ミュートに従います。A再生中にBのグラフをAの計測結果とは扱いません。
- 音程・母音・マイク位置・録音条件を揃えた上で聞こえた変化を観察してください。自動音量補正、音程補正、品質の優劣判定や自動録音・再生はしません。Aは1つ（5分・32MB以内の元録音、選択0.03〜30秒）まで、更新/解除は明示操作。ページの再読み込み・離脱で消えるので必要な録音は従来の方法で保存してください。通常の分析データ・共有・履歴・バックアップには追加しません。

### 聴き比べと単音計測の併用（0.3.38）
- 単独の持続音を録音し、高密度再解析後に目標音と意図・区間を指定して「目標音と比較」。新しい「計測した区間を聴く・A/B比較」で計測区間をそのまま開き、「単音の計測要約も参照Aに残す」を押すと、音声と一致した区間の既存計測要約を一時保持します。通常の参照Aボタンは従来どおり音声だけです。
- 次の録音Bで同じ課題を測り同じボタンから区間を開けば、AとBの目標・意図・区間長・検出率・符号付き中央値・絶対偏差中央値・中央90%幅を並べて確認できます。設定・事前/事後目標の違い、区間長が1フレーム超異なる場合を明示。データ不足・検出率80%未満・急変補正・大きな目標との差（中央値±600cent以上）・広い変動や別周期候補・別周期参考計測の取得失敗は理由つきで比較保留（品質基準ではありません）。同じ計測条件でも発声内容・母音・録音環境の一致は本人が確認します。
- 参照Aの要約はコピーした少数の観測値だけ。再解析・別録音のBをAに誤反映せず、Aの更新/解除・ページ離脱で消去。共有JSON、保存履歴、バックアップには含めません。同じ課題を後日やリアルタイム表示なしでも確認し、A/Bの差を技能定着や上手さの保証とみなさないでください。
- 検証：`node tests/clip-target-snapshot.test.cjs` と実UI模擬テスト `node tests/practice-guide.test.cjs`、隔離Chromeテスト `node tests/clip-listening-browser-smoke.cjs`。

### 技法別の練習例と参考計測（0.3.39）
- 上部の練習ガイドで課題を選ぶと「練習例・何が測れるか」に基礎課題、観測項目、判断できないことが表示されます。単音持続/合わせ、2音、周期変動、しゃくり・フォール・ポルタメント、強弱、声質、自由分析の8つを既存の計測欄に結びつけます。表示を変えるだけでは録音・目標・履歴を変更しません。
- 周期変動では「周期変動の練習目標を設定する」から速度・幅の組合せの例（浅く/深く×ゆったり/速め、中程度）を選べます。「例の数値を下の目標欄に入れる」を明示的に押した場合だけ4個の任意目標を設定します。元の録音前目標、記録チェック、他の課題の設定、音声・未比較の周期計測・履歴は変えません。同じ数値の再適用でも既存比較を破棄しません。研究を元に区別する観察用の例で、世界のプロの品質基準やジャンル分類ではありません。数値は変更でき、例にない形も練習できます。
- 6Hz以上の観測では幅の範囲比較を引き続き保留します。速めの例は速度と聴感を中心に確認し、数値の達成を無理に目指さないでください。音の後半から始まる揺れも元音声と選んだ周期候補を確認（開始位置の自動品質評価なし）。専門資料の出典・限界は各ガイド欄と [SINGING_TECHNIQUE_EVIDENCE.md](docs/SINGING_TECHNIQUE_EVIDENCE.md)。
- 検証：`node tests/periodic-example-matrix.test.cjs` は5例の速度と幅を独立に3水準、音高3水準で135人工条件の動作を確認。プロの正解や技法品質の判定は行いません。実UIの目標設定・不正操作・録音時の無効化、候補・mainの隔離Chromeも検証対象。

### 周期を計測した区間の聴き比べ（0.3.40）
周期候補を選択して「1周期ずつ測る」→「計測した周期区間を聴く・A/B比較」。候補全体の音声を聴けます。「周期の計測要約も参照Aに残す」を明示的に選ぶと、録音と同じ範囲の完全周期の集計だけをタブ内に保持します。次の録音でも周期を計測して同じ導線で現在Bを表示できます。山→山と谷→谷は合算せず、速度・観測全幅・支持を別に表示します。元音声、母音・マイク条件を確認し、計測値の差を深さ・速度の意図や上達とはみなしません。6Hz以上の幅の比較保留は従来の通りです。録音前目標との一致、計測条件、区間長、支持の注意を分けて表示します。音声もA/B要約も履歴・共有データには追加されません。

### 音程移動の計測と聴き比べ（0.3.41）
しゃくり・フォール・ポルタメント等を練習する場合、前後の音程を含む区間で「選択区間の移動を測る」→「移動を計測した区間を聴く・A/B比較」→必要なら「音程移動の計測要約も参照Aに残す」を選択します。符号付きの移動幅と10〜90%の観測時間、計測基準、比較した目標と保留理由を記録し、次のBでも同じ範囲の測定と聴取を確認します。両端3点・事前検出した中心・持続中央値の基準は別条件です。音名基準の移動時間は従来の詳細欄で確認します。元音・母音・録音条件をそろえ、表現の良否や上達を差の大きさで判定しません。単音目標・周期変動・音程移動のガイドには計測後の直接A/B移動ボタンもあります。音声と要約は明示操作でタブ内だけに留めます。

### 2音間隔の計測と聴き比べ（0.3.42）
「2音を比較」→「2音の比較区間を聴く・A/B比較」（または練習ガイドの直接リンク）で、実際に比較した1音目の開始から2音目の終了までを元音声のまま再生できるようにしました。中央50%を比較した場合は各音の実測範囲を使用します。その間の音は再生のみで、2音の数値計測には含めません。「2音の計測要約も参照Aに残す」は明示操作であり、両音の個々の偏差/中心/幅/支持と、符号付きの間隔と間隔偏差を別々に確認できます。両音がずれても間隔だけ合うことがあります。同じ測定基準・目標・区間長と間の長さを確認し、差を技能や発声の質と判定しません。新しい参照はタブ内のみで、保存・共有・送信しません。聴き比べ欄から同じ課題のまま録音操作へ戻れます。

### 周期的な音程変動のジャンル・表現目的（0.3.43）
「1周期ごとの速度と幅・練習目標」内の「ジャンルと表現目的を選ぶ（参考・任意）」で、演歌、POPS、古楽、ジャズ等と、悲しみ、喜び等の目的を独立に選べます。研究ごとの観測内容と限界・出典を表示します。すべての組み合わせの品質基準は未検証であり、選択自体が目標数値や採点、録音・計測、履歴・共有を変更することはありません。

### 次の1回の練習（0.3.44）
計測区間を聴き比べる欄で「次の1回の練習：観察項目を選ぶ」を開くと、単音、2音、周期、音程移動の11種類の観察項目から一つを選べます。現在Bの観測と比較条件、選んだ項目に対応する次の試行の参考を示します。参照Aが同じ測定条件で取得できた場合だけ、この欄でA/Bの両値を表示します。支持不足や条件差がある場合は比較を保留します。選択はタブ内だけで保持し、ガイドに表示します。目標・録音・測定・履歴・共有は変更せず、歌唱力や上達の採点は行いません。

- 独立した練習助言の評価（研究用・データ未取得）：[2段階評定の手順とCLI](docs/PRACTICE_FEEDBACK_REVIEW.md)。音源・個別回答はリポジトリに含めない。

### かんたん音程練習（0.3.45）
最初の画面に単音練習の短い手順を表示します。見本の音を聞く→録音する→録音を止める→結果を見る。音の名前が分からない場合は「低くする」「高くする」で調整できます。音の高さ・揺れを選べます。録音全体の既存計測を使用し、支持不足は保留。採点・自動保存・外部送信は行いません。ビブラート、2音、音程移動、録音保存、履歴など従来の全機能は「詳しい練習・分析・履歴を開く」から利用できます。

### かんたん練習の測定保留（0.3.46）
測れなかった理由を、録音の何%で音程が測れたか、音量/音程の大きな変化など、実際の測定に基づいて案内します。前後に測れない部分があり、検出されたすべての音程を含む区間が候補になる場合は、「音程を測れた区間だけ見る」を選べます。前後を省いた測定範囲を明示し、途中の欠測・別周期・急変・目標との大きな差などの保留は維持します。録音全体の歌唱や上達の判定ではありません。

### 小さい音の再確認（0.3.47）
測定が不足し、音量条件から小さい音を拾う余地がある場合にだけ、「小さい音も調べる（再録音不要）」を表示します。選ぶと既存の高感度で同じ録音を再解析し、通常の感度設定に戻します。雑音も拾いやすい参考値なので通常の計測値と直接比べず、既存の保留条件は維持します。

### 同じ音でもう一度（0.3.48）
測れた結果の下の「同じ音でもう一度」を押すと、その目標音と前回の参考値を今の画面だけに残し、3手順へ戻ります。見本を聞いて、同じ母音・マイク位置・声の大きさ・長さで録音してください。次の結果では前回の観測値を別に表示します。測定不足や時間・区間・設定が異なる場合は直接比較を保留し、2回だけで上達を判定しません。録音は自動開始せず、前の音声を保存・送信せず、目標変更や再読み込みで反復指定を解除します。

### 2音で音程の揺れが見つかった場合（0.3.49）
詳しい練習の2音比較で、両方の音程を測れていて注意が周期的な揺れだけの場合は、今回の測定参考値を表示します。前後比較や良否の判断は引き続き保留し、録音を聞いて意図した揺れか確認できます。音程が測れない、別周期の可能性がある、大きなずれ等の注意がある場合は従来通り保留します。測定・採点基準の変更ではありません。

### 音程移動の観測と練習目的（0.3.50）
音程が変化したことを測れても、それが意図したしゃくり・フォールや声区の切り替えを意味するとは限りません。先に録音を聞いて意図して高さを変えたかを確認する案内にしました。移動を練習した場合にだけ同条件で聴き比べてください。計測条件・採点なしの方針・保存形式は変更しません。かんたん練習は、目標音を次の音へ変更した後でも「録音時の目標音」が結果で分かるようにしました。

### 2音をかんたんに練習する（0.3.51）
最初はこれまで通り「1つの音を合わせる」。別の練習をしたいときだけ「練習すること」で「2つの音の間隔」を選べます。
1. 「1音目を聞く」「2音目を聞く」で見本を聞く。高すぎる/低すぎる場合は「両方低くする」「両方高くする」。
2. 「録音する」→1音目を1〜2秒伸ばす→0.5秒ほど休む→2音目を1〜2秒伸ばす→「録音を止める」。
3. 「結果を見る」。各音の高さと2音の関係を別々に確認する。「録音を聞く」で実際に2音が入ったか確かめる。

目標音に最も近い部分を選んだ結果ではなく、録音中に見つかった音程の時間順の2区間を観測します。区間が1つ、3つ以上、短すぎる、曖昧な入力などの場合は保留します。意図した揺れがあるときは参考値と判断保留を分けます。発声や歌唱力・上達を採点する機能ではありません。詳しい練習・保存・履歴は従来通り。

### 音の揺れをかんたんに確認する（0.3.52）
「練習すること」で「音の揺れ（ビブラートなど）」を選ぶと、見本を聞く→楽に出せる1音を3〜4秒ほど伸ばして録音→結果を見る、の3手順で確認できます。「揺れの速さ」と「揺れの幅（上下の差）」を選べます。2通りの周期の測り方で値が異なるときは、それぞれの値を表示します。唯一の候補が十分測れたときだけ参考値を表示し、複数候補・別周期・測定不足などは保留します。速い揺れでは幅が測りづらいため保留しても、歌唱の失敗・技法の良否ではありません。「ジャンル・表現ごとの参考を見る」は既存の研究に基づく説明を開き、数値目標を自動設定しません。無理に声を揺らさず、自分の意図した揺れか録音を聞いて確認してください。前の1音/2音練習、詳細、履歴は維持します。

### 音をなめらかに移す（0.3.53）
「練習すること」で「音をなめらかに移す」を選びます。2音を別々に出す練習とは違い、声を切らずにつなぎます。
1. 「1音目を聞く」「2音目を聞く」で、無理なく出せる高さの違う2音を選ぶ。
2. 「録音する」→1音目を1秒ほど伸ばす→声をつないで2音目へ移る→2音目を1秒ほど伸ばす→「録音を止める」。
3. 「結果を見る」。一方向の音程変化を十分に測れた場合に高さの変化と時間（中央80%）を表示します。途中が測れない、何度も行き来する、急な変化・周期変動などがあるときは移動の計測を保留します。測定可能な場合には最初・最後各0.3秒の高さを別の参考値として表示します。「録音を聞く」で確認してください。

測定が保留になっても失敗と決めつけません。参考値から目標音の持続・技法や歌唱力の良否を判定しません。この画面の見本音と簡単な結果はタブ内の一時表示であり、詳細側の2音目標や移動目標・保存履歴には自動登録しません。録音が途切れたり、前後の測定情報が曖昧な場合は都合のよい区間を選び直しません。

### 単音の次の操作と録音トラブルの区別（0.3.54）
単音練習の結果では、測定できたかを最初に短く示し、その下の「次にすること」に必要な操作だけをまとめました。測れた場合も1回の結果から習得を判断せず、「同じ音でもう一度」は目標音を戻すだけです。録音に声が入っていて小さい音・前後の測れない部分が原因候補である場合は、既存の再解析ボタンで同じ録音を確認してください。原因が不明な場合は「録音を聞く」で確認し、何度も録り直す必要はありません。数値・前回の参考値・測定条件の注意は下に残しています。

録音データが空だった場合は音程測定の保留とは別の案内にし、結果を見る・再生・音声共有を無効にします。録音を途中で終了した可能性がある場合も案内します。以前の録音を新しい録音として表示しないようにしました。マイクを拒否した場合は新規録音の開始前であれば直前の録音を保持します。歌唱力の判定、音程推定、記録の送信/履歴形式は変えていません。

### すべてのかんたん練習で次の操作を先に見る（0.3.55）
2音の間隔、音の揺れ、音をなめらかに移す練習でも、結果の先頭に「次にすること」を表示します。測れた値と判断を保留する理由は下で確認できます。測れなかったことを歌い方の失敗とは扱わず、まず録音を聞くよう案内します。音の揺れでは、幅の測定が速い揺れのため保留され、速さは測れる場合に限って「揺れの速さを見る（再録音不要）」を表示します。押しても録音や再解析を開始しません。測定できる条件・歌唱技法の評価基準は変えていません。

### 録音後のオクターブ誤推定の保守的補正（Ver.0.3.68）
既存の有声音が約2倍の高さに推定された可能性について、録音波形と高周期性の既存下方候補が合い、連続5点以上・境界も含め新たな大跳躍を作らない場合だけ、推定値を既存候補へ補正する。録音後のみ、目標音・歌唱品質・ライブ表示には依存しない。欠測、急変時の補正済み点は対象外。詳細の音程分布に補正点数を追加し、JSONに補正方式・件数・各点の元の推定値/周期性/窓長および採用値を保持する。旧版と新版の測定条件は別グループで保存・比較。旧履歴は書き換えない。未解決の別周期の参考・注意表示は残るため、推定値の正しさや歌唱の良否を保証しない。

```sh
node --test tests/octave-continuity-candidate.test.cjs
node tests/octave-correction-performance.cjs
node tests/octave-continuity-downstream-probe.cjs --synthetic
node tests/octave-continuity-downstream-probe.cjs --c4 /private/fixed-c4
node tests/octave-correction-browser-pcm-probe.cjs /private/fixed-c4 /private/fixed-vocalset
```
合法な単独母音/基礎練習のみを用いる。実録音の取得・範囲・条件は [検証資料](docs/VALIDATION_DATASETS.md) を参照。ブラウザ処理の比較診断は実際の非同期ハンドラを模擬復号環境で実行するもので、実機のマイク・デコード・処理速度の保証ではない。音源や個別系列を出力・コミットしない。

### 日を空けて練習を振り返る（Ver.0.3.69）
かんたん画面の「保存した練習を見る」で、同じ練習条件の記録が複数の保存日にある場合に「保存日」で絞れます。5件を超える記録は「次の5件」「前の5件」で見られます。日時は端末に記録を保存した日時を、現在の端末の時刻で表示したものです。録音日時や実際の練習日を確定するものではありません。グループを変更すると日付・ページをリセットし、選択していた保存日の記録が消えた場合はその旨を案内します。同じ種類でも目標や推定器の異なる記録は混ぜず、保留結果はそのまま表示します。歌唱の上達や学習効果の判定は行いません。保存形式・録音・解析・履歴データ・自動送信/外部送信は変更しません。
