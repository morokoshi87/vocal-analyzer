## 12/29 17:00 JST 研究カード：端の計測定義が移動保留に与える影響（先に設定）
- 困り事：本人実機の結果は両端の高さが参考表示され、移動の大きさ/時間が保留。録音後の推定グラフでは中心が一方向へ移るように見えるが、独立真値も実F0系列もない。実際に何が起きたかは確定させない。本人の測定を理想基準としない。
- 判断・期待効果：本体の端3点中央値と10/90%境界通過の組み合わせだけで、既知の一方向中央移動に端の立上り/終端偏差があると保留になる機構を再現できるか。再現できるなら、測定の保留理由をより正確に区別する/独立した端の観測を別表示する余地を検討する。旧研究で長い端中央値は支持が減る例があり、強制的な置換はしない。
- 固定データ：100Hz・3.0秒の数学既知の上昇/下降（移動幅200/400cent、中心の移動時間.12/.40秒、前後の持続各十分）、前後端に±25/±60centの短い線形偏差、持続の微小周期変動（0/10cent振幅）。軌跡は数学信号のみ、本人の値・時刻・波形・保護音楽を使わない。対照は真の中央折り返し・短い跳躍・欠測・補正点・周期/別周期フラグのあるもの。現行の3点基準と固定前後.3秒の中央値（同じ区間、既存経路条件はそのまま）を比較。真の中心移動の数学定義と、観測端の定義を別軸として扱う。
- 成功/悪化不可：既知の一方向中央移動の端偏差条件で現状の保留機構を再現、端中央値で支持がどう変化するか、負例の保留・警告条件、同じ共同支持での幅/時間の誤差を明記。実機の原因・歌唱品質・実データでの精度改善や合格値は断定しない。実装は独立した適法自然素材で改善・悪化なし・端定義の妥当性を確認した場合のみ採用。人工回帰だけで既存の経路判定を緩めない。
- 終了/再開：固定比較1回＋原因を絞る追試1回まで。既知の端定義依存性が再確認されるだけ、独立資料が増えない、負例悪化なら本体採用保留。新しい独立参照つき自然音・本人の課題に関する新たな観察上の問題で判断が変わるとき再開。本人データの新規送付は求めない。

## 固定比較と原因を絞った追試（12/29 17:05 JST、本体0.3.84不変）
- 数学既知の中心移動：符号2×幅2×時間2×開始端偏差5×終了端偏差5×微小周期変動2＝400（偏差なし16、偏差あり384）。対照は同じ符号/幅/時間8×中央折返し/跳躍/欠測/補正/周期注意/別周期注意6＝48。400＋48例は独立歌手・実録音の代表ではない。既存 measureGlideObservation の窓は全て0〜3秒で同一、固定前後0.3秒中央値は比較用であり本体ではない。注意なし支持は measured かつ回復・周期・別周期注意なし。
- 結果：

| 既知条件 | N | 現行端3点 支持 | 0.3秒中央値 支持 | 追加 / 喪失 | 共同支持の中心幅MAE 旧→候補 (cent) | 中央80%時間MAE 旧→候補 (ms) |
|---|---:|---:|---:|---:|---:|---:|
|端偏差なし|16|16|16|0 / 0|2.487→2.487|1.940→1.940|
|端偏差あり|384|284|184|60 / 160|41.423→1.170（124件）|681.257→0.608（124件）|
|中央折返し・跳躍・欠測・補正・周期/別周期注意|48|0|0|0 / 0|該当なし|該当なし|

- 端偏差ありの現行保留100例中、境界複数通過56・経路効率不足44。長い端中央値では境界不足196・複数通過4。支持集合が変わるため共同誤差の減少を全体精度改善と表現しない。原因を絞る追試は同じ固定比較の共同124例だけを再集計：現行56例で中央移動の開始前又は終了後の通過時刻を計測（早期開始32、遅い終了32、重複8）。時間誤差100ms超56、比較候補では0。ただし中央移動の真の数学定義と、録音全体の端の観測定義は別物。実音声では本当の移動時刻は分からない。比較候補では支持を160件失い、60件のみ増加する。旧自然音階の端中央値比較における支持集合の変動とも整合。
- 判定：**研究は現段階で終了。本体の計測方式・閾値・保存資格は変更しない**。既知信号の中央移動一方向でも端の変動が保留を起こし得る、また支持された値でさえ端定義によって中央意図と異なる境界を測り得ることを確認した。これは本人の具体的な保留原因を確定したことではない。次の実用面は現行の計測範囲・境界の見える化や、端の参考と経路の区別をさらに分かりやすくすること。端の定義または注意を変更する場合は別の独立データによる検証を先に行う。本人の録音・F0・画像は取得/公開していない。追加の探索や無意味な同信号調整は行わない。

### 再現（リポジトリルートから Node）
以下は数学信号だけの固定比較＋追試。同じアプリ実装を抽出した既存の診断モジュールを使用。正解となる中央値や通過時刻をアプリ録音へ与える仕様ではない。

```js
const {measureGlideObservation}=require('./tests/glide-observation-core.cjs');
const assert=require('node:assert/strict');
const med=a=>{a=[...a].sort((a,b)=>a-b);return (a[(a.length-1)>>1]+a[a.length>>1])/2},cent=f=>1200*Math.log2(f/440);
const statuses={};const follow={n:0,oldBoundaryOutside:0,altBoundaryOutside:0,oldTimeOver100ms:0,altTimeOver100ms:0,oldStartEarly:0,oldEndLate:0};
function evaluate(frames,width,dur,kind,events,periodic){
 const window={kind:'selected_window',start_s:0,end_s:3};
 const old=measureGlideObservation(frames,{...window,anchor_kind:'observed_endpoints'},events,periodic);
 const edgeA=frames.filter(p=>p.t<=.3&&p.f>0).map(p=>cent(p.f)),edgeB=frames.filter(p=>p.t>=2.7&&p.f>0).map(p=>cent(p.f));
 const alt=measureGlideObservation(frames,{...window,anchor_kind:'center_anchors',from_cent:med(edgeA),to_cent:med(edgeB)},events,periodic);
 const supported=r=>r.status==='measured'&&!r.periodic_context&&!r.lower_period_context&&!r.recovered_frame_count;
 const A=supported(old),B=supported(alt),k=kind;
 const z=statuses[k]??={n:0,oldSupport:0,altSupport:0,added:0,lost:0,oldStatus:{},altStatus:{},joint:0,jointWidthErrOld:0,jointWidthErrAlt:0,jointTimeErrOld:0,jointTimeErrAlt:0};
 const describe=(r,ok)=>ok?'measured':r.status==='measured'?'warning':r.status;
 z.n++;z.oldSupport+=A;z.altSupport+=B;z.added+=!A&&B;z.lost+=A&&!B;
 for(const [obj,r,ok] of [[z.oldStatus,old,A],[z.altStatus,alt,B]]){const q=describe(r,ok);obj[q]=(obj[q]||0)+1}
 if(A&&B){if(kind==='central_edge_offsets'){const lo=1.5-dur/2,hi=1.5+dur/2,outside=r=>r.crossing_10_s<lo-1e-8||r.crossing_90_s>hi+1e-8;follow.n++;follow.oldBoundaryOutside+=outside(old);follow.altBoundaryOutside+=outside(alt);follow.oldTimeOver100ms+=Math.abs(old.duration_10_90_s-.8*dur)>.1;follow.altTimeOver100ms+=Math.abs(alt.duration_10_90_s-.8*dur)>.1;follow.oldStartEarly+=old.crossing_10_s<lo-1e-8;follow.oldEndLate+=old.crossing_90_s>hi+1e-8;}z.joint++;z.jointWidthErrOld+=Math.abs(old.change_cent-width);z.jointWidthErrAlt+=Math.abs(alt.change_cent-width);z.jointTimeErrOld+=Math.abs(1000*(old.duration_10_90_s-.8*dur));z.jointTimeErrAlt+=Math.abs(1000*(alt.duration_10_90_s-.8*dur))}
}
for(const sign of [-1,1])for(const size of [200,400])for(const dur of [.12,.4]){
 const width=sign*size,begin=1.5-dur/2,end=1.5+dur/2;
 const mk=(a,b,osc,kind)=>Array.from({length:301},(_,i)=>{
  const t=i/100,base=Math.max(0,Math.min(1,(t-begin)/dur));
  let p=base,c=0;
  if(kind==='return'&&t>begin&&t<end){const x=(t-begin)/dur;p=x<.3?x/.3*.8:x<.55?.8-(x-.3)/.25*.5:.3+(x-.55)/.45*.7}
  if(kind==='jump')p=t<1.5?0:1;
  const edgePerturb=sign*(a*Math.max(0,1-t/.12)+b*Math.max(0,1-(3-t)/.12));
  const wiggle=(t<begin||t>end)?osc*Math.sin(2*Math.PI*4*t):0;
  c=width*p+edgePerturb+wiggle;
  return {t,f:kind==='gap'&&i===150?0:440*2**(c/1200),...(kind==='recovered'&&i===150?{gapRecoveryHz:440*2**(c/1200)}:{})};
 });
 for(const a of [0,25,-25,60,-60])for(const b of [0,25,-25,60,-60])for(const osc of [0,10]){
  const group=a===0&&b===0?'central_clean':'central_edge_offsets';
  evaluate(mk(a,b,osc,'normal'),width,dur,group,{events:[]},[]);
 }
 for(const kind of ['return','jump','gap','recovered','periodic','lower'])evaluate(mk(0,0,0,kind),width,dur,kind,{events:kind==='lower'?[{start_s:1,end_s:2,direction:'lower'}]:[]},kind==='periodic'?[{start_s:1,end_s:2}]:[]);
}
for(const z of Object.values(statuses))for(const k of ['jointWidthErrOld','jointWidthErrAlt','jointTimeErrOld','jointTimeErrAlt'])z[k]=z.joint?+(z[k]/z.joint).toFixed(3):null;
assert.equal(statuses.central_clean.n+statuses.central_edge_offsets.n,400);
console.log(JSON.stringify({statuses,follow},null,2));

```
