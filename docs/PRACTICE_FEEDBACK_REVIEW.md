# 練習助言の独立評価手順（研究用、未実施）
対象は0.3.44の「次の1回の練習」。専門家が、指定された練習目的・条件と実際の音を聴いて助言の妥当性を判断する。F0誤差、候補技法の検出精度、助言、学習・定着は別の検証とする。単一の正解ラベルや単一の歌唱品質点は作らない。

## 1. 実際のデータを用意する前に
- 初回の実施案：4課題×各8件（代表例4、優先境界例4）、合計32件。これとは別に8件の同一素材再提示。最低2人の独立した歌唱指導/音声評価の経験者。32件は計画であり、検証済みの自然歌唱数ではない。
- 代表例は対象とする母集団・抽出手順を先に定義。重点例は録音条件、基音/倍音の曖昧さ、速い周期の幅、短い支持、2音の共通ずれ、移動基準の違いなど、誤誘導に繋がりやすい条件から先に選ぶ。代表例と重点例を混ぜて一般歌唱の誤り率としない。
- 利用可能な非楽曲の基礎練習素材、権利・提供条件と必要な同意を確認する。外部専門家への依頼、費用、個人データ外部公開は所有者の事前承認が必要。本人の声を理想の歌唱例にしない。実録音・先生への依頼はまだ実施していない。
- 歌手・同一発声起源単位で開発群と保持群を分ける。開発群で手順・文言を修正した後、保持群の評定を初めて開き固定した版を評価する。作業者とは別の保管担当が保持群の原資料と評定を管理できる場合はその方法を優先。保持群を見て調整したら新たな保持群が必要。録音条件だけを加工した対や同じ歌手の別試料は独立歌手ではない。
- 指導者へ提示する課題説明（目標、意図、参照音、選択区間、A/Bの関係等）、音声、必要な情報を固定。歌唱者名・アプリの数値、推定分類、品質コメント、選択したアプリ焦点、開発/保持、代表/境界、再提示のリンクは初回判断から隠す。判定の過程でアプリのF0を正解にしない。
- 実際の提示物一式の固定ハッシュ（例えば、ローカルに保存した音声と匿名課題説明を並べたマニフェストのSHA-256）を記録。第1段階の開始より前に、2段階目で出すアプリ版・コミット、同じ音源、選んだ焦点、実際の画面テキスト/数値/制約のスナップショットを固定し、その表示物のSHA-256とcues.jsonそのもののハッシュを非公開で保管する。初回回答を見てから提示する焦点を都合よく変更しない。ハッシュだけでは実際に何を聴かせたか、ブラインドや注釈者の独立性・権利は証明できない。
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
# manifest.jsonとcues.json、実際の音/説明/表示物は初回回答前に固定。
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
初回用と2回目用の各ワークシートの提示順は別々にシャッフルし、他評定者・群・再提示のリンクを出力しない。順序は生成したワークシートで保管し、同じ症例が隣接しないよう実際の提示順も点検する。再提示の認識・記憶による一致増加は排除できない。実際の聴取画面は提供者が匿名化して管理する。lockで初回回答、manifestの内容を正規化ハッシュで固定し、cueワークシートを初回ハッシュ・表示マニフェストに紐づける。ハッシュは意図しない編集の検出に有用だが、悪意ある再作成、音声/提示物の実際の一致、評価者独立性を保証しない。

重複ID、同一歌手/起源のsplit跨ぎ、同一起源の別歌手、異なる素材の再提示、初回の重複/未回答/他課題キー、別版または別の固定回答に紐づいた2回目回答は拒否する。不完全な2回目評価はnull/未提出を別集計する。実データの歌手/起源付けや権利の確認は人が別に実施する。

### 数値の読み方と限界
- 選択した軸を独立に支持した評定数と、実際の助言を適切と判断した評定数は別。前者は助言の正解率とみなさない。後者は判断可能な評定を分母とした参考比率のほか、理由不足・未回答と、症例単位の全員適切/全員修正要/決定的回答の不一致/保留・不足を出す。少なくとも1人が修正要とした症例、判断不能、未回答の症例数も重ねて数えるため、片方の判定が保留でも修正要の指摘を見落とさない。
- 各split内の課題、ストラタム、状態、課題×ストラタムの集計。0件は0件・比率null。歌手群・元発声群数も表示。異なる評定者の同じ症例への票を独立歌唱数とみなさない。再提示は通常の件数に足さず、同じ評定者の再評定一致だけを集計。両者とも判断可能な場合の集合一致・一部共通・Jaccard（共通選択数/合併選択数）、第2段階の一致・決定的回答内の一致を区別。
- これは少数パイロットの**記述的**な一致であり、偶然一致補正や信頼区間を含めていない。例えば選択数が多い評定者同士は一部一致が高くなりやすい。[Marchal et al. 2022, COLING](https://aclanthology.org/2022.coling-1.322/) は複数ラベル注釈のシミュレーションと実資料でこの問題を示し、評定者別の分布に基づく偶然一致の推定を検討している（声楽そのものの原著ではない）。将来、実データ量と群の構造に応じて偶然補正・歌手単位の不確実性評価を事前に設計する。小標本の高一致率で助言品質を証明しない。
- 真の専門家の回答はまだない。テストはすべて架空のコード/回答だけで、32一次例＋8再提示、2名の人工的な回答、異常条件、CLIの動作を確認。音符/技法ラベルの品質を評価するものではなく、歌手の感覚・経験を推定しない。

## 4. 初回素材の現実的な選定と実施順
- 単音：既出のVQS単母音は指定音名・母音が別の記録にあり、Public Domain Mark 1.0で個別に取得済み。独立した発声様式評定は歌唱品質や選んだ助言の正解ではない。音高目標への練習だけなら利用しやすい。別歌手・固定した音/母音から試験候補を選ぶ。録音レベル変更などの重点例は元音と同一の起源にまとめる。MIT Vocoboxは単音目標を独立ファイル名で示すが、1名・既知の音名と実音の約1oct差もあるため代表的なプロの品質素材にしない。
- 周期：既出のVocalSet CC BY4.0の持続母音/単独練習音階はプロの指示した演奏法が記載される。公式のtrill/trillo/straight/vibratoは誤誘導の対照候補として優先。別歌手の基礎音階の派生版は加工来歴が不明で別データセットでもない。レビュー用の区間はアプリ推定に依存せず、課題説明と聴取で先に固定する。録音された複数の音の区間を1個の完全周期、あるいは全体の技法の正解としない。
- 2音・移動：候補範囲の依存性は既存の実声反証で確認したが、意図した音・自然な移動区間の独立注釈は不足。別録音の連結は測定器の対照であり、自然なレガートの代用ではない。プロの上行/下行・異なる意図・速さを固定した単独基礎練習の新規合法素材を優先。現時点で完全な32件の確保を主張しない。
- まず開発群の資料を用いた少量の練習用例で説明・回答負荷を確かめ、測定/助言の区別を指導者間で校正する。この手順は本評定から除外し、保持群の内容・評定は事前に見せない。2段階の40提示を2名に依頼する場合の概算は、両段階合わせ1件2〜4分なら各80〜160分＋説明・校正。実物の準備および小試行後に見積りを更新し、外部依頼や費用は所有者判断を得る。安全・労務・プライバシーを維持する。
- [VocalCoachBench v2, Bang et al., 2026](https://arxiv.org/html/2609.04241v2) §3.1・§4.2・付録H.2（先行調査済み）では、4名のポップス専門家でも総合評点のKrippendorff α≈.323。筆者らは具体的な指導の課題・診断・修正の評価へ設計変更し、専門注釈の前に内容の説明と少量の校正を行った。歌唱評価の不一致を明示し、単なる数値差の判定を実際の助言の正しさとしない本手順の根拠。対象は英語の独唱楽曲、基礎練習への妥当性を直接証明しない。楽曲/注釈系列は取得していない。

## 5. ローカル素材作成ツール（単音・周期の開発校正用）
`tests/practice-feedback-material.cjs` は権利を別途確認した個別の非楽曲基礎練習WAVを私有ディレクトリから読み、別の新しい私有ディレクトリに匿名の初回素材、2回目の**実際のアプリの次の観察項目欄の文言**、対応するハッシュ/マニフェストを分離して作る。元音源の第1ch、指定時間を切り出し、指定gain（0より大きく1以下）、元サンプルレートの16-bit WAVに固定（元録音そのものや別の実演への一般化ではない）。WAVの個別メタデータをコピーしない。出力のWAVを本体と同じオフライン計測関数で再解析、既存のUI関数を用いて次の観察項目を描画する。単音は指定した1音の全範囲・事後の指定音、周期は固定した聴取範囲内の実際の候補のうち最長、同長なら先頭を選ぶ。候補なしは保留。これは独立注釈ではない。A/Bを選ぶ場合は同じ起源の無加工Aとgainのみ変更Bに限定、盲検の課題説明にその関係を明示する。

例（架空のファイル名。実際には利用権と課題内容を確認した単独基礎練習のみ）：
```json
{"schema":"practice-feedback-material-spec-v1","records":[
  {"case_id":"c01","singer_group":"g01","source_group":"o01","split":"development","task":"target","stratum":"representative","focus_key":"target:center","context":"元の課題は母音aの1音。高さと揺れの練習で次に確認すると良い項目を選ぶ。","target_note":"C4","intent":"steady","file":"isolated-vowel.wav","start_s":0.2,"end_s":2.2,"gain":1,"compare_original":false},
  {"case_id":"c08","repeat_of":"c01"}
]}
```
周期はtask=periodic、target_noteとintentはnull、focus_keyは周期の4キーから事前に固定する。新規ディレクトリはリポジトリと元音源ディレクトリの外。再提示は同じ素材/表示内容のコピーで、初回提示には別の匿名IDとして出す。代表・境界例のタグや焦点を文中に書いて初回の判断を誘導しない。
```sh
umask 077
node tests/practice-feedback-material.cjs /private/spec.json /private/source-wav /private/review-package
node tests/practice-feedback-material.cjs verify /private/review-package
```
- blind/<case_id> のB.wav・必要ならA.wav・task.jsonを初回に提示。cue/<case_id>/presentation.jsonは初回を固定した後だけ提示。manifest.json、cues.json、source-audit.jsonは保管担当のみ用いる。音声・個別値・識別子・ハッシュ・具体的出力は公開しない。固定ハッシュは実際のtask.json/WAV/表示JSONのバイト列に基づく（素材全体はタスク・A/BそれぞれのSHA-256をJSON化したハッシュ）。verifyで誤編集を拒否。実際の専門家への提示・登録・費用は未実施。
- 人工の単音、遅い/速いFM、減衰による支持不足、周期候補なしで実UI文言の取得、個人情報を含まない盲検シート、再提示、元音源のsplit漏洩、改変拒否を確認した。自然歌唱の品質・助言の妥当性そのものは未検証。Ver.0.3.45のかんたん練習の短い文言は別途実使用・専門評価が必要。

### 開発校正素材の準備（0.3.47）
既存合法VQSの固定4単母音を `python tests/vqs-selective-fetch.py /private/vqs --subset quick-practice-calibration` で個別取得し、既出CC BY4.0 VocalSet公式コミット77870f7179bf5c8476f740a6a9594109fad73636の4個別基礎練習（ファイル名と固定blobは `tests/practice-feedback-calibration.py`）のみを同じ私有入力フォルダへ置く。楽曲や全アーカイブは取得しない。
```sh
umask 077
python tests/practice-feedback-calibration.py /private/source-wav /private/spec.json
node tests/practice-feedback-material.cjs /private/spec.json /private/source-wav /private/calibration-package
node tests/practice-feedback-material.cjs verify /private/calibration-package
```
実素材の開発校正12一次＋2再提示（既存の入力先・出所・合法性を確認）で生成＆照合に成功。単音は4代表例と同じ発声を低レベル化した4境界例、周期は1ビブラート例とtrill/trillo/straight対照3例。代表はこの固定練習に限り、自然歌唱一般の無作為母集団ではない。すべて開発群で、本番評価や保持群の評価ではない。外部の専門家へ提示/依頼/費用の発生は未実施。本評価の32一次例は別に計画しており、2音・自然な移動の独立目標/素材が不足している。これらは実測と校正の準備であり歌唱の上手さを評価した結果ではない。

### 簡単画面の初回助言の開発校正（Ver.0.3.48）
同じ素材作成CLIに `surface:"quick"` を追加。単音・direct・1録音（Aなし）の場合のみ許可し、実際の本体の `refreshQuickPractice` を隔離した表示ノードで動かして、結果の短文、測れなかった理由、録音を聞く/測れた区間/小さい音の再確認ボタンの可視状態と半音・採点に関する注意文を固定する。数値やボタン文言を別実装して予測する方式ではない。元データに記録された指示音で再解析する校正用で、実際にアプリで事前目標を設定して録音したことにはしない。このため反復ボタン・実際に区間/高感度を選んだ後の表示・前後2録音の助言は本素材の評価範囲外。初回画面における分かりやすさと助言の妥当性を別評価し、本人の好み/理解・独立専門家の助言を区別する。
```sh
umask 077
python tests/vqs-selective-fetch.py /private/vqs --subset quick-practice-calibration
python tests/practice-feedback-calibration.py /private/vqs /private/quick-spec.json --quick
node tests/practice-feedback-material.cjs /private/quick-spec.json /private/vqs /private/quick-package
node tests/practice-feedback-material.cjs verify /private/quick-package
```
VQS既出4歌手の指定C4/a/normal中央1.5秒を固定。標準4例と同じ発声のgain=.02の境界4例、2再提示（正常1、低レベル1）の計10提示。4代表はsingle、4境界はheldで高感度ボタンあり。全10提示の固定照合成功。元の校正パックと4歌手・4元音源が重複しているため、合わせて別の独立歌唱例や保持群として数えない。初回の助言評価は1件2〜4分なら10提示で約20–40分＋説明 per 評定者の仮見積。専門家に依頼/提供する場合は権利・条件と費用を整理して事前承認。実際の回答・独立評価は未取得。人工信号の検証は支持、低レベル保留・高感度提示、前後無音の検出範囲提案、再提示/改変拒否を確認。

### 2音の分離練習対照（0.3.49、開発校正のみ）
`practice-feedback-material.cjs` は、既存の単音・周期に加えて、別々に収録した**同一歌手の非楽曲単母音2音**の固定区間を指定し、無音を挟んだ2音の測定対照を作成する。2音の目標は元の指示音で、アプリ推定値から選ばない。時刻は固定区間とPCMの長さから決める。自然なレガート・しゃくり・フォールや歌唱品質の模範ではない。データセットの同じ歌手・元録音を既出素材と重複計上しない。
- 既存rowに task:interval、intent:null、compare_original:false、second_file、second_start_s、second_end_s、second_target_note、second_gain、gap_s（0.1〜2秒）、phase（whole/middle）を指定。元の2音を同じ source_group / singer_group / split へ登録し、両方のハッシュで別split等への重複を拒否。2つの異なるPCM区間を同じサンプルレートのまま1本のWAVに連結、一時パーツは削除。実際の `measureIntervalPractice`、`clipIntervalSnapshot`、`refreshClipFocus` を使用する。課題JSONに2音の指示音・測定範囲と連結対照であることを明示。事前に本人が録音を宣言したことにはしない。
```sh
umask 077
python tests/vqs-selective-fetch.py /private/interval-a --subset interval-calibration
python tests/practice-feedback-calibration.py /private/interval-a /private/interval-a.json --interval
node tests/practice-feedback-material.cjs /private/interval-a.json /private/interval-a /private/interval-pack-a
node tests/practice-feedback-material.cjs verify /private/interval-pack-a
# 同じ手順の追加4歌手。過去の開発データと重なる可能性があり保持群ではない。
python tests/vqs-selective-fetch.py /private/interval-b --subset interval-replication
python tests/practice-feedback-calibration.py /private/interval-b /private/interval-b.json --interval-replication
node tests/practice-feedback-material.cjs /private/interval-b.json /private/interval-b /private/interval-pack-b
node tests/practice-feedback-material.cjs verify /private/interval-pack-b
# 依存: Python numpy==2.3.5、praat-parselmouth==0.4.7、FFmpeg。
node tests/interval-review-reference.cjs /private/interval-pack-a
node tests/interval-review-reference.cjs /private/interval-pack-b
```
VQSの指定C4/E4通常声質a、8歌手の固定中央1.5秒×2、間0.3秒、順序は奇数上行/偶数下行。各群は元PCMの4例、同じ2音の第二音のみ.02倍にした4境界例、2再提示。両群で16一次＋4再提示20提示を生成・照合。標準8例のうちsingle 1、周期的な揺れの注意のみでheld 7、低レベル8例はheld。変更前は7例も助言欄で保留・なしだったが、0.3.49では測定参考値と保留を明確に分離。低レベル8例には参考値なし。専門家の実際の回答は未取得。評価者への外部依頼や費用は未実施。

### 音程移動の固定区間での校正（0.3.50、自然な歌唱滑走の真値ではない）
- task:glide、target_note/intent:null、glide_start_s/glide_end_s（切り出した提示WAVの相対秒）を事前に固定。実際の manualGlideContext → measureGlideObservation → clipGlideSnapshot → refreshClipFocus を使用。初回に同じ指定区間を提示し、アプリの候補を見て範囲を選び直さない。事前目標・開始/終了の技法注釈は作らない。二段階の提示物、ハッシュ、再提示・同一起源/歌手の分割制約を維持。
- VQS既出4歌手の固定C4/a/normal（Public Domain Mark 1.0）を時間軸変換した4例（単一の人工変化）、HFA公開非言語発声の4例（単音、立ち上がり、声区移行、短い鼻音）を固定。すべて開発群・境界対照で、自然な歌唱滑走の代表例には加えない。VQS元音源は既出、HFAすべて同一制作者。8一次＋2再提示を最終版で固定・照合成功。2単独支持、6保留（再提示含む3/7）。計測や注意条件は変更していない。
- 実声境界の1例はアプリ/別推定値の幅・時間が一致したが、元の課題は声区移行、歌唱上の音程移動の意図は未指定。従来の文言は参考音がある/音程移動の練習だと読み取れたため、まず元音声で意図を確認し、本人が移動を練習している場合だけ次の聴き比べを提案するよう変更。観測一致から技法・品質や声区移行時間を断定しない。
```sh
umask 077
python tests/vqs-selective-fetch.py /private/glide-src/vqs --subset quick-practice-calibration
# VALIDATION_DATASETS のHFA固定4個別ファイルを指定名で同じprivateルートへ配置。
python tests/glide-review-calibration.py /private/glide-src /private/glide-spec.json /private/glide-provenance.json
node tests/practice-feedback-material.cjs /private/glide-spec.json /private/glide-src /private/glide-pack
node tests/practice-feedback-material.cjs verify /private/glide-pack
node tests/glide-review-reference.cjs /private/glide-pack
```
依存: NumPy、SciPy、FFmpeg、Praat-Parselmouth。最後の診断は固定窓で別推定器との条件付き一致を集計。独立の発声指導者の回答・自然な歌唱滑走の代表例・実際の学習効果は未取得。4主要課題のレビュー用表示を固定可能になったが、計画の32一次自然例が揃ったことにはしない。HFAは非商用条件、元音源と派生物を再配布しない。外部の評定者に提供する際は権利・条件を再確認し事前承認を得る。

### 簡単2音画面の助言校正（0.3.51）
interval の固定別録音対照に surface:quickInterval を指定（phase:whole、focus_key:interval:spacing、Aなし）。独立の初回提示には元の2つの指定音・固定連結範囲を提示。アプリ側ではその範囲を答えとして使わず actual quickIntervalRanges、measureIntervalPractice、clipIntervalSnapshot、quickIntervalResultText、quickIntervalScope を使用。2回目は実際の簡単結果、留保、録音聴取/再試行ラベル、注意文と実際の2つの選択範囲を固定。範囲が保留ならnull。focus_keyは評価の中心（間隔）で、表示は各音の高さも含むため評価者はすべての文言を考慮する。元の指定音は独立した資料から、アプリで録音前に設定したことにはしない。前後の比較や自動学習効果は評価範囲外。
```sh
python tests/practice-feedback-calibration.py /private/interval-a /private/quick-pair-a.json --interval --quick-interval-surface --gap .6
node tests/practice-feedback-material.cjs /private/quick-pair-a.json /private/interval-a /private/quick-pair-a
node tests/practice-feedback-material.cjs verify /private/quick-pair-a
# interval-replication、gap .3 でも同じ手順を実施できる
node tests/quick-interval-real-probe.cjs /private/quick-pair-a
```
既出8人の固定2音、gap0.3/0.6秒、各gap標準8/第二音減衰8。各4歌手群に2再提示を加え合計32一次＋8再提示。独立した32録音者/自然音程移動の事例ではない。元の資料と同じ音声を使用しているため、保持群や新しい歌唱例として数えない。外部への素材提供・実際の評定は未実施。

## 6. 小規模の独立助言試行：人向けのローカル回答画面（0.3.51時点）
まず初回の簡単単音画面だけを対象に、独立した2名が8一次＋2再提示（計10提示）を2段階で評価する開発校正を提案する。公開資料に由来するVQSの4歌手・指定C4/a/normalの1.5秒、標準4、同じ元波形を.02倍にした低録音レベル対照4、再提示2。自然な8歌手ではない。別の楽曲・本人の録音・HFA非商用音源はこの試行に使わない。試行は測定支持の解釈、助言の適切さ・保留の妥当性、説明の改善点を見つけるためで、歌唱全般の品質や学習効果の実証ではない。
- [公的VQS録音メタデータ（Public Domain Mark）](https://phaidra.kug.ac.at/search?collection=o%3A127284&reset=1) と [Brandner et al., IEEE Access 2023](https://doi.org/10.1109/ACCESS.2023.3260187) の公表資料を確認。初回素材は公開の研究用単母音のみ、元資料名/帰属は初回終了後に適切に示す。公表ライセンスは本人の声の再識別・無制限の配布や全用途の同意を意味しない。評定者への限定提供について所有者の承認と用途・アクセス条件の確定を先に行う。再配布、識別、AI音声生成、他目的利用はしない。個別音源や回答、自由記述をリポジトリに置かない。
- 評定者は異なる歌唱指導の系統・対象ジャンルの経験を持つ2名を候補とし、相互相談なし・アプリ開発者や素材の歌唱者から独立、利益相反なしを確認する。本人の録音なし。最初に手順説明と小校正、10提示×両段階（各ケース計2〜4分＋説明/校正）、1人あたり約40〜60分を想定。通常レッスンの公開料金は参考値で、アプリ評価の可否・見積りは未確認。問い合わせ、支払い、資料の提供は別々に事前承認を得る。費用を支払ったことや専門家の品質検証が完了したことにはしない。
- 第1段階：録音・指定課題だけを聞き、判断可能/不能、適切な焦点（複数可）/別の助言/調整不要を選択。第2段階：第1段階2名分の回答固定後にのみ、同じケースの実際の表示と注意文を提示。適切/要修正/判断不能、要修正時は理由を返す。特定の値・練習を強制せず、録音レベルの低さを歌唱力の低さに結びつけない。実際の自由記述は個別非公開。両名の不一致・再提示の一致・保留を分離し、1件でも要修正・安全上の懸念があれば該当文言を再検討する。2人の合意は予備的であり、一般化しない。
- reviewer用ブラウザ画面は、実際の課題・音声・アプリ表示をテキスト/ローカル再生にし、選択式＋短い理由をJSONに保存する。個別ファイルを外部ネットワークに送信しない。評定者別のランダム匿名コード・順序（最大24回の候補から同じ起源の連続が最小の順序、可能なら0）、第1段階は元case_id/群/再提示リンク/アプリ表示を含まない。第2段階の生成には第1段階の固定ロックと最初に固定したmanifest/cuesのバイトハッシュを要求。両段階を別フォルダ、管理用マップ/ロック/回答は**評定者フォルダの外**に隔離。第2段階は第1段階の実回答・別の評定者の回答を表示しない。固定は改変検知であって人間の独立性の証明ではない。
- 回答者側はフォルダのindex.htmlをブラウザで開き、音声/質問に回答、「回答ファイルを保存」。第1段階の未回答・矛盾、第2段階の未回答・要修正の理由なしを保存時に表示。管理側で改めて匿名コード/段階/全件の回答を検証し、集計用の構造化JSONと自由記述を分離。個人名や連絡先の記載不要。出力はローカル保管のみ。実際の評価者が使った媒体や端末で確認する作業は別に残る。
```sh
umask 077
python tests/vqs-selective-fetch.py /private/pilot-src --subset quick-practice-calibration
python tests/practice-feedback-calibration.py /private/pilot-src /private/pilot-spec.json --quick
node tests/practice-feedback-material.cjs /private/pilot-spec.json /private/pilot-src /private/pilot-base
node tests/practice-feedback-material.cjs verify /private/pilot-base
R=tests/practice-feedback-reviewer.cjs
node "$R" blind /private/pilot-base r01 /private/map01.json /private/reviewer01-blind
node "$R" blind /private/pilot-base r02 /private/map02.json /private/reviewer02-blind
# 承認後、各評定者に自分の第1段階フォルダだけ提供。回答受領前にcueは作らない。
node "$R" convert /private/pilot-base /private/map01.json /private/response01.json /private/blind01.json /private/comments01.json
node "$R" convert /private/pilot-base /private/map02.json /private/response02.json /private/blind02.json /private/comments02.json
node tests/practice-feedback-review.cjs lock /private/pilot-base/manifest.json /private/blind01.json /private/blind02.json > /private/lock.json
node "$R" cue /private/pilot-base /private/map01.json /private/lock.json /private/cue-map01.json /private/reviewer01-cue
node "$R" cue /private/pilot-base /private/map02.json /private/lock.json /private/cue-map02.json /private/reviewer02-cue
# 承認した別フォルダのみをそれぞれ提供、評価後の応答を変換
node "$R" convert /private/pilot-base /private/cue-map01.json /private/response-cue01.json /private/cue01.json /private/comments-cue01.json /private/lock.json
node "$R" convert /private/pilot-base /private/cue-map02.json /private/response-cue02.json /private/cue02.json /private/comments-cue02.json /private/lock.json
node tests/practice-feedback-review.cjs evaluate development /private/pilot-base/manifest.json /private/lock.json /private/pilot-base/cues.json /private/cue01.json /private/cue02.json > /private/report.json
```
最初の回答受領後はアプリ版、素材、マップ、回答を変更しない。所有者承認前の時点では、実際の提供を行わず、ローカルでのみ10提示の素材固定照合および2つの独立の第1段階フォルダ生成を検証した。この版の本番評定・費用・外部連絡は未実施。

### 0.3.52 簡単な周期観測の助言表示を固定
task:periodic、surface:quickPeriodic、reference_note（独立に指定された音名、ない場合null）、target_note/intent:null、compare_original:false。focus_key は periodic:crest_rate / periodic:crest_width のどちらか（表示は山・谷の両基準、評価上の焦点は速度/幅）。元の課題の指定音は見本の参考であり、アプリで事前宣言した録音とは扱わない。初回に見本情報と元の課題、2回目に実際の簡単表示・範囲・注意文を提示する。既存の quickPeriodicSelection/measureCycles/clipPeriodicSnapshot/quickPeriodicResultText/quickPeriodicScope を使い、候補がちょうど1つでないときは保留する。どの候補が最良か選ばない。段階分離・固定照合を維持。
- tests/practice-feedback-calibration.py --quick-periodic は、私有ルートの vqs-a（interval-calibration）、vqs-b（interval-replication）、vocalset（前節の公式固定4ファイル）を対象に、既出8歌手16単母音の全録音、S1〜4 C4の.02倍対照4、公式F2基礎練習4、再提示4を固定する。すべて開発の境界対照、自然なビブラートの種類や品質の評価正解ではなく、異なる24歌手ではない。VQSの選択した音と幅/速度を事前指定して保留結果を選ばない。外部提供や実評定は未実施。
```sh
python tests/practice-feedback-calibration.py /private/periodic-source /private/periodic-spec.json --quick-periodic
node tests/practice-feedback-material.cjs /private/periodic-spec.json /private/periodic-source /private/quick-periodic
node tests/practice-feedback-material.cjs verify /private/quick-periodic
node tests/quick-periodic-real-probe.cjs --reference /private/periodic-source/vqs-a /private/periodic-source/vqs-b /private/periodic-source/vocalset
```

### 0.3.54 単音の次の操作の提示順
surface:quick の既存の8一次＋2再提示の開発素材で、実際の `refreshQuickPractice` の表示結果を順に固定する。短い結果→次にすること（実際に表示されるボタン）→測った内容→注意。外部資料の指定音をアプリの事前録音とはみなさないため、支持された研究刺激で反復ボタンを捏造しない。既知信号で事前目標付き試行のUIを別に検証する。4歌手の指定母音4＋同じ発声の減衰4、再提示2で10提示の固定照合成功（5支持の再生案内、5低レベル保留の再録音不要案内）。歌唱力・練習の効果・実際の利用者による理解の正解ではない。未承認の評定者への連絡・音源提供なし。

### 0.3.55 簡単移動の助言評価用素材、残り3課題の次の操作
- `surface:quickGlide` / `task:glide` / `reference_notes`（元の課題と既知人工変換から先に固定した異なる2音、指定がない場合はnull） / `target_note:null,intent:null,compare_original:false` / `focus_key:glide:width|glide:time`。実際の簡単画面の全検出範囲選択、既存スナップショット、固定した端各.3秒の支持、次の操作の表示関数を使用。手動の計測窓は事前の聴取課題に混ぜず、候補範囲は第2段階でのみ示す。見本音なしの場合は端の目標音比較を作らず、参考値に基づく技法/品質を推定しない。比較用の録音を捏造しない。初回の助言の評価に限定。
- 2音・周期・移動の結果も、短い結果→次にすること→実際に可視のボタン→測った内容/注意の順で固定。速い周期の幅が保留で速度が既存規則で支持される場合だけ「揺れの速さを見る（再録音不要）」が提示される。他の保留や速度の支持不足は録音を聞く案内。自然な歌唱技法や品質評価ではない。
- `python tests/glide-review-calibration.py /private/source /private/quick-glide-spec.json /private/provenance.json --quick` は既出の自然持続単母音VQS4人と人工時間変換4、HFA非楽曲境界4（同一制作者）、2再提示を全て開発群として固定。元音源・人工変換は同じ元の発声/歌手群と明記。HFAは見本音なし。実際の画面で移動全体を測れるか/保留理由/端だけの参考値を反映。その他の移動専門画面用固定手動窓の方法と区別する。HFAのCC BY-NC例はローカルの非商用研究向きで、第三者提供・有償評価依頼を前提としない。
- 技術的な追加素材 `python tests/quick-glide-paired-review-spec.py /private/warps /private/paired-spec.json` は同一のFonaDyn同期MIC/EGGの既出独立条件48の人工時間変換（`paired-egg-glide-probe.py --holdout`）のMICのみ全件を固定。元の1名1波形グループ、見本音なし、支持したものだけを選ばない。人工変換に対するUIの支持/保留の固定確認であり、専門家に48例の品質を依頼する根拠ではない。いずれも実評定・外部提供・費用は未実施。

この候補の実素材で12一次＋2再提示の14件すべて固定照合（全移動保留14、端の高さの参考値5：4人工変換＋1再提示）。48固定同期MIC変換についても全48件固定照合（移動幅/時間を表示9、保留39、見本音なしのため端比較なし）。どちらも同一元データ・人工変換を独立性のある自然歌唱や品質正解に数えない。専門家向けには短い開発群を別途設計し、48件をそのまま依頼しない。

### 0.3.70：事前目標と調整方向の検証の範囲
- 単音の次の試行では、支持された通常感度の中心偏差の符号を用い、50cent以上離れた場合だけ「見本を聞き直し、無理なく今回より高い/低い音を目指す」という具体的な参考案内を行う。既存の保留、高感度時の注意、歌唱の品質判断なしを維持。64の既存孤立母音・640条件の独立推定器照合を検証資料に追記した。方向表示の参考支持456件中逆方向0、参考不明48件。音程中心の方向を照合したもので、指導方法の適切さや補助なしでの技能保持は未評価。
- 既存の専門家向け初回10提示の計画はそのまま。外部録音に事前アプリ計画を偽装しない。今後方向付きの助言を別に評価する場合、合法な単音を使って聞き手に固定の仮想目標をあらかじめ示し、その参照音と録音を聴いてから、実際の画面を模した方向案内を適切・修正要・保留等で独立評定する。仮想目標、元録音、聴取条件を明記し、元録音の歌手がその目標で歌ったとは主張しない。独立教師への提供・依頼・費用は本人の承認待ち。

### 12/29 10:41：評定の不一致自体を品質改善の情報として扱う
[Wang et al. 2025](https://arxiv.org/html/2512.06999v1) の曲全体の歌唱評価研究（ACM MM、専門家2名の同一30演奏の数値評定）は4観点すべてで完全一致が45%未満だったと報告し、数値ラベルと短い抜粋の不整合、一般評定者の分布を強制した際にも平均が中間に寄る問題を説明する。対象は本アプリの孤立音課題とは異なるので閾値や評点は移植しない。既存の独立2名への初回事前校正は、同一の音声/目標/表示を見て「測れた内容・保留の根拠・次の試行の助言」を別々に判断し、適切/修正要/保留と理由を保持する設計のまま。専門家に高低評価の割合や一致を強制せず、不一致を優先する改善対象にする。評定者が異なる歌唱ジャンルや表現目的の前提で判断した場合はその理由と適用範囲を明示し、本人の練習の合否点にはしない。今回も外部連絡・音源送付・費用は発生していない。
