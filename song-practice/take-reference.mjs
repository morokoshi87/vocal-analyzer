// Same-session, two-take observations. Conditions match only at the level
// checked here; source identity, acoustic delay and vocal quality are not
// established even when these conditions agree.
import {sameExpressionGoal} from './expression-goal.mjs?v=20261231-2015-a';
export function isGuideTake(take){return take?.captureMethod==='mediarecorder-approx-v1'}
export function sameTakeReference(a,b){
 return !!a&&!!b&&!isGuideTake(a)&&!isGuideTake(b)&&a.timeline===b.timeline&&a.part===b.part&&a.offsetMs===b.offsetMs&&
  a.range.clipStartMs===b.range.clipStartMs&&a.range.clipEndMs===b.range.clipEndMs&&
  a.buffer.sampleRate===b.buffer.sampleRate&&sameExpressionGoal(a.goal,b.goal);
}
export function takeMatchesView(take,{timeline,part,scope}={}){
 return !!take&&!isGuideTake(take)&&take.timeline===timeline&&take.part===part&&!!scope&&
  take.range.clipStartMs===scope.clipStartMs&&take.range.clipEndMs===scope.clipEndMs;
}
