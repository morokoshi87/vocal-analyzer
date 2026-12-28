# 練習助言の独立評価手順（研究用、未実施）
対象は0.3.44の「次の1回の練習」。専門家が、指定された練習目的・条件と実際の音を聴いて助言の妥当性を判断する。F0誤差、候補技法の検出精度、助言、学習・定着は別の検証とする。単一の正解ラベルや単一の歌唱品質点は作らない。

## 1. 実際のデータを用意する前に
- 初回の実施案：4課題×各8件（代表例4、優先境界例4）、合計32件。これとは別に8件の同一素材再提示。最低2人の独立した歌唱指導/音声評価の経験者。32件は計画であり、検証済みの自然歌唱数ではない。
- 代表例は対象とする母集団・抽出手順を先に定義。重点例は録音条件、基音/倍音の曖昧さ、速い周期の幅、短い支持、2音の共通ずれ、移動基準の違いなど、誤誘導に繋がりやすい条件から先に選ぶ。代表例と重点例を混ぜて一般歌唱の誤り率としない。
- 利用可能な非楽曲の基礎練習素材、権利・提供条件と必要な同意を確認する。外部専門家への依頼、費用、個人データ外部公開は所有者の事前承認が必要。本人の声を理想の歌唱例にしない。実録音・先生への依頼はまだ実施していない。
- 歌手・同一発声起源単位で開発群と保持群を分ける。開発群で手順・文言を修正した後、保持群の評定を初めて開き固定した版を評価する。作業者とは別の保管担当が保持群の原資料と評定を管理できる場合はその方法を優先。保持群を見て調整したら新たな保持群が必要。録音条件だけを加工した対や同じ歌手の別試料は独立歌手ではない。
- 指導者へ提示する課題説明（目標、意図、参照音、選択区間、A/Bの関係等）、音声、必要な情報を固定。歌唱者名・アプリの数値、推定分類、品質コメント、選択したアプリ焦点、開発/保持、代表/境界、再提示のリンクは初回判断から隠す。判定の過程でアプリのF0を正解にしない。
- 実際の提示物一式の固定ハッシュ（例えば、ローカルに保存した音声と匿名課題説明を並べたマニフェストのSHA-256）を記録。2段階目はアプリ版・コミット、同じ音源、実際の画面テキスト/数値/制約のスナップショットを固定し、その表示物のSHA-256を記録。ハッシュだけでは実際に何を聴かせたか、ブラインドや注釈者の独立性・権利は証明できない。
- 32件で精度の上限を確定しない。各課題×代表/重点×splitに資料の足りない条件があれば、個別に追加募集・検証する。学習効果は後日の表示なし再試行を含む別試験。

## 2. 2段階の独立判定
初回は次の練習で確認すると良い観測項目を複数選べる。山→山/谷→谷は測定方法であり、指導上の注意焦点としては周期速度/幅それぞれ同じ軸にまとめる。持続時間や声の使い方など既存11項目にない助言も選べる。

| 課題 | 初回に選べる観測軸（複数可） |
|---|---|
| target | target:center（目標との高さ差）, target:width（観測揺れ幅） |
| interval | interval:first, interval:second（各音の高さ）, interval:spacing（間隔） |
| periodic | periodic:rate（周期速度）, periodic:width（周期幅） |
| glide | glide:width（移動幅）, glide:time（移動時間） |

- `judgeability=judgeable` のときは表の焦点、`other_advice=true`（表にない別の助言）、`no_adjustment=true`（新たな調整を勧めない）のうち1つ以上。複数選んでもよい。根拠不足なら `judgeability=unassessable`、空の焦点と両フラグfalse。判断できないことと「改善不要」は異なる。
- 実際に観測した形状・技法とその根拠、保留の理由、別の具体的助言は、必要なら匿名IDに紐づけた別のローカル記録に書く。独立形状ラベルの集計には既存の reviewed-shape-evaluator を使う。自由記述を集計CLIや公開リポジトリに入れない。
- 初回を固定し、別の回答者の評定は隠したまま2回目にアプリの**実際の文言と数値・保留理由**を提示。指定課題への助言に対して `appropriate`（適切）、`needs_revision`（誤誘導/修正が必要）、`unassessable`（情報不足）のいずれかを選ぶ。未回答はnull。第1段階の選択と異なるだけで誤誘導と判定しない。保留表示は、状況に応じて適切な助言になり得る。判断理由は別のローカル記録へ。
- 強制的な声量や無理な発声を求めず、健康診断や歌唱全体の良否ではなくこの課題に限る。安全上の疑問は別に検討する。

## 3. ローカル検証CLI
`tests/practice-feedback-review.cjs` は、音声を読み込まず、匿名の構造化回答の形式・集計を検証する。ファイルはすべて **リポジトリ外の私有作業ディレクトリ** に置く。合成例以外の入力、ハッシュ、評定者/歌手/症例ID、コメント、録音、出力は公開しない。匿名化しても小さな層別集計は個人に結びつく可能性がある。

### 入力（以下の識別子・ハッシュは架空の例）
manifest.json：各IDは英数字・ハイフン・下線の匿名コード。splitはdevelopment/holdout、stratumはrepresentative/boundary、taskは表の4種。material_sha256は実際の提示物を識別する64桁小文字16進SHA-256。同一再提示は新しい症例ID・同じ素材ハッシュ、repeat_ofに一次症例IDを指定する（各一次症例につき1回）。
```json
{"schema":"practice-feedback-manifest-v1","records":[
  {"case_id":"c01","singer_group":"g01","source_group":"s01","split":"development","task":"periodic","stratum":"boundary","repeat_of":null,"material_sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
  {"case_id":"c22","singer_group":"g01","source_group":"s01","split":"development","task":"periodic","stratum":"boundary","repeat_of":"c01","material_sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
]}
```
cues.json：1つのアプリ版、11項目のうち実際に選ばれたキー、5種の実際の状態（single、comparable、same_recording、held、different）、実際の表示物のSHA-256を入力。同じ再提示には同じ表示物ハッシュ・キー・状態を記録。
```json
{"schema":"practice-feedback-cues-v1","app_version":"0.3.44","records":[
  {"case_id":"c01","focus_key":"periodic:crest_width","app_status":"held","presentation_sha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"},
  {"case_id":"c22","focus_key":"periodic:crest_width","app_status":"held","presentation_sha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}
]}
```

### 実行例
```sh
# 作業ディレクトリはリポジトリ外の私有ディレクトリ。
# 各人にはその人のワークシートと対応する合法の音/課題のみ提示する。
REVIEW=/path/to/vocal-analyzer/tests/practice-feedback-review.cjs
umask 077
node "$REVIEW" blind manifest.json r01 > r01-blind.json
node "$REVIEW" blind manifest.json r02 > r02-blind.json
# ここで初回の全回答を記録。未判断はunassessableを明示。
node "$REVIEW" lock manifest.json r01-blind.json r02-blind.json > blind-lock.json
# ハッシュと確定版の控えは非公開で保持。初回回答を以後変更しない。
node "$REVIEW" cue manifest.json blind-lock.json cues.json r01 > r01-cue.json
node "$REVIEW" cue manifest.json blind-lock.json cues.json r02 > r02-cue.json
# ここで2回目の回答を記録（nullは未回答）。
node "$REVIEW" evaluate development manifest.json blind-lock.json cues.json r01-cue.json r02-cue.json > development-report.json
# 保持群は調整完了、版・解析計画固定後に別途評価。意図して指定する。
node "$REVIEW" evaluate holdout manifest.json blind-lock.json cues.json r01-cue.json r02-cue.json > holdout-report.json
```
初回用と2回目用の各ワークシートの提示順は別々にシャッフルし、他評定者・群・再提示のリンクを出力しない。実際の聴取画面は提供者が匿名化して管理する。lockで初回回答、manifestの内容を正規化ハッシュで固定し、cueワークシートを初回ハッシュ・表示マニフェストに紐づける。ハッシュは意図しない編集の検出に有用だが、悪意ある再作成、音声/提示物の実際の一致、評価者独立性を保証しない。

重複ID、同一歌手/起源のsplit跨ぎ、同一起源の別歌手、異なる素材の再提示、初回の重複/未回答/他課題キー、別版または別の固定回答に紐づいた2回目回答は拒否する。不完全な2回目評価はnull/未提出を別集計する。実データの歌手/起源付けや権利の確認は人が別に実施する。

### 数値の読み方と限界
- 選択した軸を独立に支持した評定数と、実際の助言を適切と判断した評定数は別。前者は助言の正解率とみなさない。後者は判断可能な評定を分母とした参考比率のほか、理由不足・未回答と、症例単位の全員適切/全員修正要/決定的回答の不一致/保留・不足を出す。少なくとも1人が修正要とした症例、判断不能、未回答の症例数も重ねて数えるため、片方の判定が保留でも修正要の指摘を見落とさない。
- 各split内の課題、ストラタム、状態、課題×ストラタムの集計。0件は0件・比率null。歌手群・元発声群数も表示。異なる評定者の同じ症例への票を独立歌唱数とみなさない。再提示は通常の件数に足さず、同じ評定者の再評定一致だけを集計。両者とも判断可能な場合の集合一致・一部共通・Jaccard（共通選択数/合併選択数）、第2段階の一致・決定的回答内の一致を区別。
- これは少数パイロットの**記述的**な一致であり、偶然一致補正や信頼区間を含めていない。例えば選択数が多い評定者同士は一部一致が高くなりやすい。[Marchal et al. 2022, COLING](https://aclanthology.org/2022.coling-1.322/) は複数ラベル注釈のシミュレーションと実資料でこの問題を示し、評定者別の分布に基づく偶然一致の推定を検討している（声楽そのものの原著ではない）。将来、実データ量と群の構造に応じて偶然補正・歌手単位の不確実性評価を事前に設計する。小標本の高一致率で助言品質を証明しない。
- 真の専門家の回答はまだない。テストはすべて架空のコード/回答だけで、32一次例＋8再提示、2名の人工的な回答、異常条件、CLIの動作を確認。音符/技法ラベルの品質を評価するものではなく、歌手の感覚・経験を推定しない。
