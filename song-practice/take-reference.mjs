// Same-session, two-take observations. Conditions match only at the level
// checked here; source identity, acoustic delay and vocal quality are not
// established even when these conditions agree.
export function sameTakeReference(a,b){
 return !!a&&!!b&&a.timeline===b.timeline&&a.part===b.part&&a.offsetMs===b.offsetMs&&
  a.range.clipStartMs===b.range.clipStartMs&&a.range.clipEndMs===b.range.clipEndMs&&
  a.buffer.sampleRate===b.buffer.sampleRate&&a.playbackKey===b.playbackKey;
}
export function takeMatchesView(take,{timeline,part,scope}={}){
 return !!take&&take.timeline===timeline&&take.part===part&&!!scope&&
  take.range.clipStartMs===scope.clipStartMs&&take.range.clipEndMs===scope.clipEndMs;
}
