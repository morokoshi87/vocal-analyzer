// User-authored intention, not inferred emotion, quality or a pitch target.
// Goal versions are immutable snapshots attached only to explicit takes.
export const EXPRESSION_GOAL_LIMIT=120;
export function validateExpressionGoal(g){
 if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).length!==3||
    !Object.hasOwn(g,'id')||!Object.hasOwn(g,'text')||!Object.hasOwn(g,'createdAt')||
    typeof g.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(g.id)||
    typeof g.text!=='string'||!g.text.length||g.text!==g.text.trim()||g.text.length>EXPRESSION_GOAL_LIMIT||
    /[\u0000-\u001f\u007f]/.test(g.text)||!Number.isSafeInteger(g.createdAt)||g.createdAt<0||g.createdAt>8640000000000000)
   throw TypeError('表現目標を確認できません。120文字以内の短い文にしてください。');
 return Object.freeze({id:g.id,text:g.text,createdAt:g.createdAt});
}
export function sameExpressionGoal(a,b){
 if(a==null||b==null)return a==null&&b==null;
 return a.id===b.id&&a.text===b.text&&a.createdAt===b.createdAt;
}
export function nextExpressionGoal(text,prior,makeIdentity){
 if(typeof text!=='string')throw TypeError('表現目標を確認できません。');
 text=text.trim();if(!text)return null;
 if(prior&&prior.text===text)return validateExpressionGoal(prior);
 const identity=makeIdentity();return validateExpressionGoal({id:identity.id,text,createdAt:identity.createdAt});
}

// The user may explicitly copy their own saved next-step note into a draft.
// Do not truncate a longer reflection or synthesize an interpretation.
export function reflectionGoalDraft(text){
 return typeof text==='string'&&text.length>0&&text.length<=EXPRESSION_GOAL_LIMIT&&text===text.trim()&&!/[\u0000-\u001f\u007f]/.test(text)?text:null;
}
