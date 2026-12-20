
const state={combine:[],repair:'',convert:'',audio:'',thumb:'',trim:{path:'',info:null,url:'',start:0,end:0,duration:0,fps:30,selectionPlayback:false,loop:false,userAdjusted:false,previewReady:false,previewFallbackTried:false,previewFallbackRunning:false,previewFailed:false},editor:{projectName:'Untitled project',projectPath:'',tracks:[],clips:[],selectedId:null,playhead:0,history:[],future:[],dirty:false,playing:false,timelinePx:1,timelineZoom:1,focusTimeline:false,viewStart:0,viewEnd:0,trackRowHeight:58,drag:null,activeVideoId:null,activeAudioId:null,raf:0,lastTick:0,waveforms:{},dragFade:null,trackDrag:null,trackResize:null,backgroundExport:false,recoveryTimer:0,recoverySaved:false,previewTransformDrag:null}};
const ICONS={remove:'assets/icons/video/remove.svg',check:'assets/icons/interface/check_circle.svg',warning:'assets/icons/video/warning.svg',error:'assets/icons/video/error.svg',drag:'assets/icons/video/drag_vertical.svg',video:'assets/icons/video/video.svg'};
const icon=(src,cls='uiIcon')=>`<img class="${cls}" src="${src}" alt="">`;
let api;
let __vkReady=false;
const __vkReveal=()=>{const shell=document.getElementById('appShell'),splash=document.getElementById('splash');shell?.classList.remove('hidden');if(splash){splash.style.opacity='0';splash.style.transition='opacity .25s ease';setTimeout(()=>splash.remove(),260)}};
window.addEventListener('pywebviewready',()=>{
  try{__vkReady=true;
  api=window.pywebview.api;
  let collapsed=false;try{collapsed=localStorage.getItem('vidkit.sidebarCollapsed')==='1';if(collapsed)document.getElementById('appShell').classList.add('sidebarCollapsed')}catch(_e){}
  const sidebarToggle=document.getElementById('sidebarToggle');if(sidebarToggle){sidebarToggle.textContent=collapsed?'›':'‹';sidebarToggle.title=collapsed?'Expand sidebar':'Collapse sidebar';sidebarToggle.setAttribute('aria-label',sidebarToggle.title)}
  document.getElementById('appShell').classList.remove('hidden');
  const splash=document.getElementById('splash');
  splash.style.opacity='0';
  splash.style.transition='opacity .25s ease';
  setTimeout(()=>splash.remove(),260);
  state.editor.tracks=app.editorDefaultTracks();
  setTimeout(()=>{app.editorRender();app.checkRecovery()},120);
  }catch(err){console.error(err);__vkReveal();}
});
setTimeout(()=>{if(!__vkReady){const tag=document.querySelector('.splashTag');if(tag)tag.innerHTML='Starting VidKit… <span style="color:#6d987c">still loading</span>';__vkReveal()}},5000);

let dialogResolver=null;
const dialog={
 open({title='VidKit',message='',confirm=false,kicker=confirm?'CONFIRM':'NOTICE',okText=confirm?'Open folder':'OK',cancelText='Not now',icon='assets/icons/interface/warning.svg'}={}){const root=document.getElementById('appDialog');document.getElementById('dialogTitle').textContent=title;document.getElementById('dialogKicker').textContent=kicker;document.getElementById('dialogBody').textContent=message;document.getElementById('dialogIconImg').src=icon;document.getElementById('dialogOk').textContent=okText;document.getElementById('dialogCancel').textContent=cancelText;document.getElementById('dialogCancel').classList.toggle('hidden',!confirm);root.classList.remove('hidden');requestAnimationFrame(()=>document.getElementById('dialogOk').focus());return new Promise(resolve=>{dialogResolver=resolve})},
 close(result=false){document.getElementById('appDialog').classList.add('hidden');const r=dialogResolver;dialogResolver=null;if(r)r(result)},
 alert(message,title='Choose a video'){return dialog.open({title,message,confirm:false,kicker:'NOTICE',okText:'OK',icon:'assets/icons/interface/warning.svg'})},
 confirm(message,title='Output ready'){return dialog.open({title,message,confirm:true,kicker:'CONFIRMATION',okText:'Open folder',cancelText:'Not now',icon:'assets/icons/interface/check_circle.svg'})}
};
document.getElementById('dialogOk').addEventListener('click',()=>dialog.close(true));document.getElementById('dialogCancel').addEventListener('click',()=>dialog.close(false));document.getElementById('dialogClose').addEventListener('click',()=>dialog.close(false));document.getElementById('appDialog').addEventListener('click',e=>{if(e.target.id==='appDialog')dialog.close(false)});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.getElementById('appDialog').classList.contains('hidden'))dialog.close(false)});
const app={
 addLog(s){const el=document.getElementById('log');el.textContent+=(el.textContent?'\n':'')+s;el.scrollTop=el.scrollHeight},
 clearLog(){document.getElementById('log').textContent='Waiting for a task…'},
 setStatus(s){document.getElementById('globalStatus').textContent=s;const pill=document.querySelector('.statusPill span:last-child');if(pill)pill.textContent=s.length>22?'Working…':s},
 setProgress(v,label){const active=document.querySelector('.page.active');if(active){const t=active.querySelector('.statusText');if(t&&label)t.textContent=label}},
 setDetailedProgress(v,label,detail,speed,eta,processed){
   const panel=document.getElementById('jobPanel');
   if(state.editor?.backgroundExport&&document.getElementById('editorExportDock')){document.getElementById('exportDockBar').style.width=Math.max(0,Math.min(100,v))+'%';document.getElementById('exportDockPercent').textContent=Math.round(v)+'%';document.getElementById('exportDockTitle').textContent=label||'Exporting video';document.getElementById('exportDockSub').textContent=detail||'VidKit is working in the background.';}
   document.getElementById('jobBar').style.width=Math.max(0,Math.min(100,v))+'%';
   document.getElementById('jobPercent').textContent=Math.round(v)+'%';
   document.getElementById('jobTitle').textContent=label||'Working…';
   document.getElementById('jobSub').textContent=detail||'Processing your video';
   document.getElementById('metricSpeed').textContent=speed||'—';
   document.getElementById('metricEta').textContent=eta||'—';
   document.getElementById('metricProcessed').textContent=processed||'—';
   document.getElementById('metricStage').textContent=label||'Processing';
   const lower=(label||'').toLowerCase();const n=lower.includes('check')||lower.includes('inspect')?'Inspect':lower.includes('prepar')?'Prepare':lower.includes('verif')||v>=97?'Verify':'Process';
   ['Inspect','Prepare','Process','Verify'].forEach(x=>{const el=document.getElementById('step'+x);el.classList.remove('active','done');});
   const order=['Inspect','Prepare','Process','Verify'];const idx=order.indexOf(n);order.forEach((x,i)=>{const el=document.getElementById('step'+x);if(i<idx)el.classList.add('done');if(i===idx)el.classList.add('active')});
 },
 async jobDone(ok,msg,out){const wasBackground=!!state.editor?.backgroundExport;document.querySelectorAll('button').forEach(b=>b.disabled=false);app.setStatus(ok?'Finished':'Needs attention');app.addLog(msg);const active=document.querySelector('.page.active');const t=active?.querySelector('.statusText');if(t)t.textContent=msg;app.setDetailedProgress(ok?100:0,ok?'Complete':'Needs attention',ok?'Output verified and ready.':msg, '', '—', '');if(wasBackground)app.hideBackgroundExport();if(ok){['Inspect','Prepare','Process','Verify'].forEach(x=>document.getElementById('step'+x).classList.add('done'));}if(ok&&out&&await dialog.confirm(msg+'\n\nWould you like to open the output folder?','Output ready'))api.open_folder(out);setTimeout(()=>{if(!wasBackground)document.getElementById('jobPanel').classList.add('hidden')},1200)},
 lock(){document.querySelectorAll('button').forEach(b=>{if(!b.classList.contains('navBtn')&&!b.classList.contains('jobStop'))b.disabled=true});const stop=document.querySelector('.jobStop');if(stop)stop.disabled=false;document.getElementById('jobPanel').classList.remove('hidden');app.setDetailedProgress(0,'Starting','Preparing your job','','—','')},
 async cancel(){if(api)await api.cancel()},
 toggleSidebar(){const shell=document.getElementById('appShell');if(!shell)return;const collapsed=!shell.classList.contains('sidebarCollapsed');shell.classList.toggle('sidebarCollapsed',collapsed);try{localStorage.setItem('vidkit.sidebarCollapsed',collapsed?'1':'0')}catch(_e){}const b=document.getElementById('sidebarToggle');if(b){b.textContent=collapsed?'›':'‹';b.title=collapsed?'Expand sidebar':'Collapse sidebar';b.setAttribute('aria-label',b.title)}requestAnimationFrame(()=>{window.dispatchEvent(new Event('resize'));if(document.getElementById('editor')?.classList.contains('active'))app.editorRender()})},
 go(page){if(page!=='trim'&&state.trim?.path){document.getElementById('trimVideo')?.pause();state.trim.selectionPlayback=false}document.querySelectorAll('.navBtn').forEach(x=>x.classList.toggle('active',x.dataset.page===page));document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===page));document.getElementById('topTitle').textContent=page==='home'?'Overview':document.querySelector(`[data-page="${page}"]`)?.textContent.trim()||page;if(page==='editor')requestAnimationFrame(()=>{app.editorRender();app.editorLoadWaveforms()})},
 async pickCombine(){const files=await api.pick_videos();if(!files?.length)return;for(const f of files){if(!state.combine.some(x=>x.path===f)){const info=await api.inspect(f);const thumb=state.combine.length<8?await api.thumbnail_data(f):{ok:false};state.combine.push({path:f,info,thumb:thumb.ok?thumb.data:''})}}app.renderCombine()},
 clearCombine(){state.combine=[];app.renderCombine()},
 removeCombine(i){state.combine.splice(i,1);app.renderCombine()},
 renderCombine(){const box=document.getElementById('combineList');document.getElementById('combineCount').textContent=state.combine.length+' clip'+(state.combine.length===1?'':'s');document.getElementById('combineGo').disabled=state.combine.length<2;if(!state.combine.length){box.innerHTML='<div class="emptyQueue"><div class="big"><img class="uiIcon" src="assets/icons/video/add.svg" alt=""></div><b>No videos added yet</b><div style="margin-top:5px;font-size:11px">Choose multiple MP4 files to create your sequence.</div></div>';return}box.innerHTML=state.combine.map((x,i)=>{const inf=x.info||{};return `<div class="videoCard" draggable="true" data-index="${i}" ondragstart="app.dragStart(event,${i})" ondragover="event.preventDefault()" ondrop="app.drop(event,${i})"><div class="thumb" style="${x.thumb?`background-image:url(${x.thumb})`:''}"><span class="order">${i+1}</span><button class="remove" title="Remove clip" aria-label="Remove clip" onclick="event.stopPropagation();app.removeCombine(${i})">${icon(ICONS.remove,'removeIcon')}</button><span class="playBadge">${inf.duration?fmt(inf.duration):'VIDEO'}</span></div><div class="videoBody"><div class="videoName" title="${esc(x.path)}">${esc(x.path.split(/[\/]/).pop())}</div><div class="meta"><span class="tag">${inf.width&&inf.height?inf.width+'×'+inf.height:'Video'}</span><span class="tag">${inf.video_codec||'Unknown'}</span>${inf.has_audio?'<span class="tag">Audio</span>':'<span class="tag">No audio</span>'}</div></div></div>`}).join('')},
 dragStart(event,index){event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(index));event.currentTarget.classList.add('dragging')},
 drop(event,target){event.preventDefault();const from=Number(event.dataTransfer.getData('text/plain'));if(!Number.isInteger(from)||from===target)return;const [item]=state.combine.splice(from,1);state.combine.splice(target,0,item);app.renderCombine()},
 async doCombine(){if(state.combine.length<2)return;const out=await api.save_file('combined.mp4');if(!out)return;app.lock();await api.combine(state.combine.map(x=>x.path),out)},

 async editorAddVideos(){
   if(state.editor.backgroundExport){app.editorToast('Finish the current export before adding new media.');return}
   const files=await api.pick_videos();if(!files?.length)return;const valid=[];
   for(const f of files){if(state.editor.clips.some(c=>samePath(c.path,f)))continue;const info=await api.inspect(f);if(info?.ok&&info.width)valid.push({path:f,info})}
   if(!valid.length){app.editorToast('No new readable videos were selected.');return}
   let videoTrack=state.editor.tracks.find(t=>t.type==='video');if(!videoTrack)videoTrack=app.editorAddTrack('video',true);if(!videoTrack)return;
   const snapshot=app.editorSnapshot();let last=null;
   for(const item of valid){const thumb=await api.thumbnail_data(item.path);const info=item.info;const duration=Math.max(.1,Number(info.duration||0));const id='clip_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);const cursor=app.editorFindFreeStart(videoTrack.id,app.editorTrackEnd(videoTrack.id),duration);state.editor.clips.push({id,path:item.path,name:PathName(item.path),type:'video',duration,start:cursor,sourceStart:0,sourceDuration:duration,trackId:videoTrack.id,thumb:thumb?.ok?thumb.data:'',width:info.width||0,height:info.height||0,codec:info.video_codec||'Unknown',hasAudio:!!info.has_audio,fadeIn:0,fadeOut:0,missing:false,transform:{x:0,y:0,scale:1,rotation:0}});last=id}
   app.editorCommit(snapshot);state.editor.selectedId=last;state.editor.playhead=app.editorFindClip(last).start;state.editor.dirty=true;app.editorRender();await app.editorPrepareSelected(false);app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast(valid.length+' video'+(valid.length===1?'':'s')+' added.');
 },
 async editorAddAudio(){
   if(state.editor.backgroundExport){app.editorToast('Finish the current export before adding new media.');return}
   const files=await api.pick_audio();if(!files?.length)return;let track=state.editor.tracks.find(t=>t.type==='audio');if(!track)track=app.editorAddTrack('audio',true);if(!track)return;
   const snapshot=app.editorSnapshot();let cursor=Math.max(0,state.editor.playhead),last=null,added=0;
   for(const f of files){const info=await api.inspect_audio(f);if(!info?.ok)continue;const duration=Math.max(.1,Number(info.duration||0));const id='aud_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);cursor=app.editorFindFreeStart(track.id,cursor,duration);state.editor.clips.push({id,path:f,name:PathName(f),type:'audio',duration,start:cursor,sourceStart:0,sourceDuration:duration,trackId:track.id,hasAudio:true,audioCodec:info.audio_codec||'Unknown',fadeIn:0,fadeOut:0,missing:false});cursor+=duration;last=id;added++}
   if(!added){app.editorToast('No readable audio files were selected.');return}app.editorCommit(snapshot);state.editor.selectedId=last;state.editor.dirty=true;app.editorRender();app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast(added+' audio clip'+(added===1?'':'s')+' added.');
 },
 editorAddTrack(kind,silent=false){if(!['video','audio','text'].includes(kind))return null;const snapshot=app.editorSnapshot();const count=state.editor.tracks.filter(t=>t.type===kind).length+1;const label=kind[0].toUpperCase()+kind.slice(1);const track={id:kind+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,5),type:kind,name:count===1?label:label+' '+count};state.editor.tracks.push(track);state.editor.dirty=true;app.editorCommit(snapshot);document.getElementById('editorTrackMenu')?.classList.add('hidden');app.editorRender();if(!silent)app.editorToast(label+' track added.');return track},
 editorDeleteTrack(id){const idx=state.editor.tracks.findIndex(t=>t.id===id);if(idx<0)return;const track=state.editor.tracks[idx];const other=state.editor.tracks.find((t,i)=>i!==idx&&t.type===track.type);const pre=app.editorSnapshot();const affected=state.editor.clips.filter(c=>c.trackId===id).sort((a,b)=>Number(a.start||0)-Number(b.start||0));if(other){for(const c of affected){c.trackId=other.id;c.start=app.editorFindFreeStart(other.id,Number(c.start||0),Number(c.duration||0),c.id)}}else state.editor.clips=state.editor.clips.filter(c=>c.trackId!==id);state.editor.tracks.splice(idx,1);if(affected.some(c=>c.id===state.editor.selectedId)&&!other)state.editor.selectedId=null;state.editor.playhead=Math.min(state.editor.playhead,app.editorDuration());state.editor.dirty=true;app.editorCommit(pre);app.editorRender();app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast(other&&affected.length?'Track removed; its clips moved to the remaining track.':'Track removed.');},
 editorMoveTrack(id,delta){const idx=state.editor.tracks.findIndex(t=>t.id===id);if(idx<0)return;const ni=Math.max(0,Math.min(state.editor.tracks.length-1,idx+delta));if(ni===idx)return;const snap=app.editorSnapshot();const [t]=state.editor.tracks.splice(idx,1);state.editor.tracks.splice(ni,0,t);state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();app.editorToast('Track order updated.');},
 toggleTrackMenu(){document.getElementById('editorTrackMenu')?.classList.toggle('hidden')},
 toggleTrackManage(id,ev){document.querySelectorAll('.trackMenu2').forEach(x=>{if(x.dataset.trackId!==id){x.classList.add('hidden');x.style.removeProperty('left');x.style.removeProperty('top')}});let menu=null;for(const x of document.querySelectorAll('.trackMenu2'))if(x.dataset.trackId===id){menu=x;break}if(!menu)return;const open=menu.classList.contains('hidden');menu.classList.toggle('hidden');if(open&&ev){menu.style.position='fixed';menu.style.left=Math.max(8,ev.clientX-6)+'px';menu.style.top=Math.min(window.innerHeight-170,ev.clientY+8)+'px'}},
 editorSnapshot(){return JSON.parse(JSON.stringify({projectName:state.editor.projectName,tracks:state.editor.tracks,clips:state.editor.clips,selectedId:state.editor.selectedId,playhead:state.editor.playhead}))},
 editorCommit(snapshot){if(!snapshot)return;state.editor.history.push(snapshot);if(state.editor.history.length>60)state.editor.history.shift();state.editor.future=[];app.editorUpdateHistoryButtons();app.editorScheduleRecovery()},
 editorApplySnapshot(snap){state.editor.projectName=snap.projectName||'Untitled project';state.editor.tracks=snap.tracks?.length?snap.tracks:app.editorDefaultTracks();state.editor.clips=(snap.clips||[]);state.editor.selectedId=snap.selectedId||null;state.editor.playhead=Math.max(0,Number(snap.playhead||0));state.editor.dirty=true;document.getElementById('editorProjectName').value=state.editor.projectName;app.editorRender();app.editorPrepareSelected(false);app.editorLoadWaveforms()},
 editorUndo(){if(!state.editor.history.length)return;const current=app.editorSnapshot();state.editor.future.push(current);const snap=state.editor.history.pop();app.editorApplySnapshot(snap);app.editorUpdateHistoryButtons();app.editorToast('Undid the last change.')},
 editorRedo(){if(!state.editor.future.length)return;const current=app.editorSnapshot();state.editor.history.push(current);const snap=state.editor.future.pop();app.editorApplySnapshot(snap);app.editorUpdateHistoryButtons();app.editorToast('Redid the change.')},
 editorUpdateHistoryButtons(){document.getElementById('editorUndo').disabled=!state.editor.history.length;document.getElementById('editorRedo').disabled=!state.editor.future.length},
 async editorNew(){if(state.editor.dirty&&state.editor.clips.length){const keep=await dialog.open({title:'Start a new project?',message:'Your current editor project will be cleared from this window. Save it first if you want to keep it.',confirm:true,kicker:'NEW PROJECT',okText:'Start new',cancelText:'Keep editing',icon:'assets/icons/interface/warning.svg'});if(!keep)return}cancelAnimationFrame(state.editor.raf);state.editor={projectName:'Untitled project',projectPath:'',tracks:app.editorDefaultTracks(),clips:[],selectedId:null,playhead:0,history:[],future:[],dirty:false,playing:false,timelinePx:1,timelineZoom:1,focusTimeline:false,viewStart:0,viewEnd:0,trackRowHeight:58,drag:null,activeVideoId:null,activeAudioId:null,raf:0,lastTick:0,waveforms:{},dragFade:null,trackDrag:null,trackResize:null,backgroundExport:false,recoveryTimer:0,recoverySaved:false,previewTransformDrag:null};document.getElementById('editorProjectName').value=state.editor.projectName;api.clear_recovery?.();app.editorClearPreview();app.editorRender();app.editorToast('New project ready.')},
 editorTrackEnd(trackId){return state.editor.clips.filter(c=>c.trackId===trackId).reduce((m,c)=>Math.max(m,Number(c.start||0)+Number(c.duration||0)),0)},
 editorFindFreeStart(trackId,desired,duration,ignoreId=null){let start=Math.max(0,Number(desired)||0);const others=state.editor.clips.filter(c=>c.trackId===trackId&&c.id!==ignoreId).sort((a,b)=>Number(a.start||0)-Number(b.start||0));for(const o of others){const os=Number(o.start||0),oe=os+Number(o.duration||0);if(start+duration<=os+0.001)break;if(start<oe-0.001)start=oe}return start},
 editorTrackHeight(track){return Math.max(48,Math.min(180,Number(track?.height||72)))},
 editorTrackOffset(index){let y=0;for(let i=0;i<index;i++)y+=app.editorTrackHeight(state.editor.tracks[i]);return y},
 editorTrackAtY(y){let acc=0;for(let i=0;i<state.editor.tracks.length;i++){const h=app.editorTrackHeight(state.editor.tracks[i]);if(y>=acc&&y<acc+h)return i;acc+=h}return Math.max(0,state.editor.tracks.length-1)},
 editorWouldOverlap(clip,start,trackId){const dur=Number(clip.duration||0);return state.editor.clips.some(o=>o.id!==clip.id&&o.trackId===trackId&&start<Number(o.start||0)+Number(o.duration||0)-.001&&start+dur>Number(o.start||0)+.001)},
 editorClampStart(clip,proposed,trackId,direction){const dur=Number(clip.duration||0);const others=state.editor.clips.filter(o=>o.id!==clip.id&&o.trackId===trackId).sort((a,b)=>Number(a.start||0)-Number(b.start||0));let start=Math.max(0,Number(proposed)||0);if(direction>=0){for(const o of others){const os=Number(o.start||0),oe=os+Number(o.duration||0);if(start+dur<=os+0.001)break;if(start<oe-0.001)start=oe}}else{for(let i=others.length-1;i>=0;i--){const o=others[i],os=Number(o.start||0),oe=os+Number(o.duration||0);if(start>=oe-0.001)break;if(start+dur>os+0.001)start=Math.max(0,os-dur)}}return Math.max(0,start)},
 editorFitTimeline(){state.editor.timelineZoom=1;state.editor.focusTimeline=false;state.editor.viewStart=0;state.editor.viewEnd=app.editorDuration();app.editorRender();},
 editorZoom(dir){state.editor.focusTimeline=false;state.editor.viewStart=0;state.editor.viewEnd=app.editorDuration();const factor=dir>0?1.25:0.8;state.editor.timelineZoom=Math.max(.55,Math.min(8,state.editor.timelineZoom*factor));app.editorRender();},
 editorFocusTimeline(){const total=app.editorDuration();if(total<=0){app.editorToast('Add a clip first.');return}state.editor.focusTimeline=!state.editor.focusTimeline;if(state.editor.focusTimeline){let start=Math.max(0,state.editor.playhead-60),end=Math.min(total,start+120);if(end-start<120)start=Math.max(0,end-120);state.editor.viewStart=start;state.editor.viewEnd=end;state.editor.timelineZoom=1;}app.editorRender();},
 editorToggleTrackSize(){state.editor.trackRowHeight=state.editor.trackRowHeight>=78?58:82;app.editorRender();},
 editorDefaultTracks(){return[{id:'video-1',type:'video',name:'Video',height:82,thumbRatio:64},{id:'audio-1',type:'audio',name:'Audio',height:92,thumbRatio:64},{id:'text-1',type:'text',name:'Text',height:72,thumbRatio:64}]},
 editorDuration(){return state.editor.clips.reduce((max,c)=>Math.max(max,Number(c.start||0)+Number(c.duration||0)),0)},
 editorFindClip(id){return state.editor.clips.find(c=>c.id===id)||null},
 editorClipAtTime(time,type){const hits=state.editor.clips.filter(c=>(!type||c.type===type)&&time>=Number(c.start||0)-.0001&&time<Number(c.start||0)+Number(c.duration||0)-.0001);hits.sort((a,b)=>{const ai=state.editor.tracks.findIndex(t=>t.id===a.trackId),bi=state.editor.tracks.findIndex(t=>t.id===b.trackId);return (ai<0?999:ai)-(bi<0?999:bi)||state.editor.clips.indexOf(b)-state.editor.clips.indexOf(a)});return hits[0]||null},
 editorSelect(id){const c=app.editorFindClip(id);if(!c)return;state.editor.selectedId=id;const s=Number(c.start||0),e=s+Number(c.duration||0);if(state.editor.playhead<s||state.editor.playhead>e)state.editor.playhead=s;app.editorRender();app.editorPrepareSelected(false)},
 editorApplyVideoTransform(){const c=app.editorFindClip(state.editor.activeVideoId||state.editor.selectedId),v=document.getElementById('editorVideo');if(!v)return;if(!c||c.type!=='video'){v.style.transform='none';return}const t=c.transform||{x:0,y:0,scale:1,rotation:0};v.style.transform=`translate(${Number(t.x||0)}%,${Number(t.y||0)}%) scale(${Number(t.scale||1)}) rotate(${Number(t.rotation||0)}deg)`},
 editorUpdateTransform(key,value){const c=app.editorFindClip(state.editor.selectedId);if(!c||c.type!=='video')return;c.transform=c.transform||{x:0,y:0,scale:1,rotation:0};let n=Number(value)||0;if(key==='scale')n=Math.max(.25,Math.min(2,n));if(key==='rotation')n=Math.max(-180,Math.min(180,n));c.transform[key]=n;state.editor.dirty=true;app.editorApplyVideoTransform();app.editorScheduleRecovery();},
 editorResetTransform(){const c=app.editorFindClip(state.editor.selectedId);if(!c||c.type!=='video')return;const snap=app.editorSnapshot();c.transform={x:0,y:0,scale:1,rotation:0};state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorApplyVideoTransform();app.editorScheduleRecovery();},

 async editorPrepareSelected(autoplay=false){const clip=app.editorFindClip(state.editor.selectedId);if(!clip){app.editorClearPreview();return}const v=document.getElementById('editorVideo'),a=document.getElementById('editorAudio'),empty=document.getElementById('editorPreviewEmpty'),black=document.getElementById('editorPreviewBlack'),loading=document.getElementById('editorPreviewLoading'),warning=document.getElementById('editorPreviewWarning');warning.classList.remove('show');black.classList.remove('show');loading.classList.add('show');if(clip.missing||!clip.path){loading.classList.remove('show');warning.textContent='This source is missing. Relink it from the selection panel.';warning.classList.add('show');app.editorClearPreview();return}const r=await api.media_url(clip.path);if(!r?.ok){loading.classList.remove('show');warning.textContent=r?.error||'This source could not be previewed.';warning.classList.add('show');app.editorClearPreview();return}const wasPlaying=state.editor.playing||autoplay;v.pause();a.pause();if(clip.type==='audio'){state.editor.activeAudioId=clip.id;state.editor.activeVideoId=null;v.classList.remove('ready');black.classList.add('show');empty.style.display='none';state.editor.activeVideoId=null;if(a.src!==r.url){a.src=r.url;a.load()}state.editor.activeAudioId=clip.id;a.onloadedmetadata=()=>{a.currentTime=Math.max(0,Math.min(Number(a.duration||clip.duration),Number(clip.sourceStart||0)+Math.max(0,state.editor.playhead-clip.start)));loading.classList.remove('show');if(wasPlaying)a.play().catch(()=>{})};a.onerror=()=>{loading.classList.remove('show');warning.textContent='This audio file could not be previewed.';warning.classList.add('show')};return}if(v.src!==r.url){v.src=r.url;v.load()}v.classList.add('ready');black.classList.remove('show');empty.style.display='none';state.editor.activeVideoId=clip.id;state.editor.activeAudioId=null;app.editorApplyVideoTransform();v.onloadedmetadata=()=>{v.currentTime=Math.max(0,Math.min(Number(v.duration||clip.sourceDuration||clip.duration),Number(clip.sourceStart||0)+Math.max(0,state.editor.playhead-clip.start)));loading.classList.remove('show');if(wasPlaying)v.play().catch(()=>{})};v.onloadeddata=()=>{loading.classList.remove('show');empty.style.display='none';v.classList.add('ready')};v.onerror=()=>{loading.classList.remove('show');empty.style.display='grid';v.classList.remove('ready');warning.textContent='This video could not be previewed. Try Fix a video if its source is unusual.';warning.classList.add('show')}}
 ,
 editorTogglePlay(){if(!state.editor.clips.some(c=>c.type==='video')){app.editorToast('Add a video first.');return}state.editor.playing=!state.editor.playing;if(state.editor.playing){if(state.editor.playhead>=app.editorDuration()-.01)state.editor.playhead=0;state.editor.lastTick=performance.now();app.editorSyncPlayback(true);app.editorTick()}else{document.getElementById('editorVideo').pause();document.getElementById('editorAudio').pause();app.editorUpdatePlayButton()}},
 editorUpdatePlayButton(){const b=document.getElementById('editorPlay'),img=document.getElementById('editorPlayIcon'),txt=document.getElementById('editorPlayText');if(!b)return;b.title=state.editor.playing?'Pause preview':'Play preview';if(img)img.src=state.editor.playing?'assets/icons/processing/pause.svg':'assets/icons/processing/play.svg';if(txt)txt.textContent=state.editor.playing?'Pause':'Play'},
 editorTick(){if(!state.editor.playing)return;const now=performance.now();const dt=Math.max(0,Math.min(.25,(now-(state.editor.lastTick||now))/1000));state.editor.lastTick=now;state.editor.playhead+=dt;const total=app.editorDuration();if(state.editor.playhead>=total-.01){state.editor.playhead=total;state.editor.playing=false;document.getElementById('editorVideo').pause();document.getElementById('editorAudio').pause();app.editorRender();app.editorUpdatePlayButton();return}if(state.editor.focusTimeline&&(state.editor.playhead>state.editor.viewEnd-10||state.editor.playhead<state.editor.viewStart+10))app.editorRender();app.editorSyncPlayback(false);app.editorRenderTimeOnly();state.editor.raf=requestAnimationFrame(()=>app.editorTick())},
 async editorSyncPlayback(force){const v=document.getElementById('editorVideo'),a=document.getElementById('editorAudio');const vc=app.editorClipAtTime(state.editor.playhead,'video'),ac=app.editorClipAtTime(state.editor.playhead,'audio');if(vc&&!vc.missing){if(state.editor.activeVideoId!==vc.id){state.editor.selectedId=vc.id;app.editorPrepareSelected(state.editor.playing||force)}else{const target=Number(vc.sourceStart||0)+Math.max(0,state.editor.playhead-vc.start);if(Math.abs((v.currentTime||0)-target)>.18)v.currentTime=Math.max(0,target);app.editorApplyVideoTransform();if(state.editor.playing&&v.paused)v.play().catch(()=>{})}}else{v.pause();v.classList.remove('ready');v.style.transform='none';document.getElementById('editorPreviewBlack').classList.add('show');document.getElementById('editorPreviewEmpty').style.display='none';state.editor.activeVideoId=null}if(ac&&!ac.missing){if(state.editor.activeAudioId!==ac.id){api.media_url(ac.path).then(r=>{if(!r?.ok)return;if(!state.editor.playing&&app.editorClipAtTime(state.editor.playhead,'audio')?.id!==ac.id)return;a.src=r.url;a.load();state.editor.activeAudioId=ac.id;a.onloadedmetadata=()=>{a.currentTime=Math.max(0,Number(ac.sourceStart||0)+Math.max(0,state.editor.playhead-ac.start));if(state.editor.playing)a.play().catch(()=>{})}})}const target=Number(ac.sourceStart||0)+Math.max(0,state.editor.playhead-ac.start);if(Math.abs((a.currentTime||0)-target)>.25)a.currentTime=Math.max(0,target);if(state.editor.playing&&a.paused)a.play().catch(()=>{})}else a.pause()},
 editorStep(dir){const all=state.editor.clips.filter(c=>c.type==='video');if(!all.length)return;const idx=Math.max(0,all.findIndex(c=>c.id===state.editor.selectedId));const next=all[Math.max(0,Math.min(all.length-1,idx+dir))];if(next)app.editorSelect(next.id)},
 editorRenderTimeOnly(){document.getElementById('editorTotalTime').textContent=fmt(app.editorDuration());document.getElementById('editorCurrentTime').textContent=fmt(state.editor.playhead);const ph=document.getElementById('editorPlayhead');if(ph)ph.style.left=((state.editor.playhead-state.editor.viewStart)*state.editor.timelinePx)+'px'},
 editorWaveformSvg(points){if(!Array.isArray(points)||!points.length)return '';const n=Math.min(240,points.length),vals=[];for(let i=0;i<n;i++){const raw=Math.max(0,Math.min(100,Number(points[i])||0))/100;const boosted=Math.min(1,Math.max(.035,Math.pow(raw,.52)*1.55));vals.push(boosted)}const smooth=[];for(let i=0;i<n;i++){const a=vals[Math.max(0,i-1)],b=vals[i],c=vals[Math.min(n-1,i+1)];smooth.push((a+b*2+c)/4)}const top=smooth.map((v,i)=>[n===1?50:(i/(n-1))*100,50-v*44]);const bottom=[...smooth].reverse().map((v,ri)=>{const i=n-1-ri;return[n===1?50:(i/(n-1))*100,50+v*44]});const pathPts=[...top,...bottom];let d='';for(let i=0;i<pathPts.length;i++){const p=pathPts[i],prev=pathPts[Math.max(0,i-1)],next=pathPts[Math.min(pathPts.length-1,i+1)];if(i===0)d+=`M ${p[0].toFixed(2)} ${p[1].toFixed(2)} `;else{const cp1=[prev[0]+(p[0]-prev[0])/3,prev[1]+(p[1]-prev[1])/3],cp2=[p[0]-(next[0]-prev[0])/3,p[1]-(next[1]-prev[1])/3];d+=`C ${cp1[0].toFixed(2)} ${cp1[1].toFixed(2)}, ${cp2[0].toFixed(2)} ${cp2[1].toFixed(2)}, ${p[0].toFixed(2)} ${p[1].toFixed(2)} `}}d+='Z';return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="#72e7a5" fill-opacity=".78" stroke="#8cf2b5" stroke-opacity=".46" stroke-width=".65" vector-effect="non-scaling-stroke"/></svg>`},
 editorWaveformForClip(c){const pts=state.editor.waveforms?.[String(c.path||'')];return pts?app.editorWaveformSvg(pts):'<div class="clipWaveFallback"></div>'},
 editorRender(){if(!document.getElementById('editorTimelineCanvas'))return;if(!state.editor.tracks.length)state.editor.tracks=app.editorDefaultTracks();const shell=document.getElementById('editorTimelineShell'),headerW=118,available=Math.max(520,(shell?.clientWidth||940)-headerW-2),total=Math.max(app.editorDuration(),1);let viewStart=0,viewEnd=total,px=Math.max(.03,(available-18)/Math.max(total,.001));if(state.editor.focusTimeline){let start=Math.max(0,state.editor.playhead-60),end=Math.min(total,start+120);if(end-start<120)start=Math.max(0,end-120);viewStart=start;viewEnd=Math.max(start+.001,end);px=Math.max(.03,(available-18)/(viewEnd-viewStart))}else px*=state.editor.timelineZoom;state.editor.viewStart=viewStart;state.editor.viewEnd=viewEnd;state.editor.timelinePx=px;const width=Math.max(available,Math.ceil((viewEnd-viewStart)*px+18)),totalTrackH=state.editor.tracks.reduce((sum,t)=>sum+app.editorTrackHeight(t),0),canvasH=30+totalTrackH,canvas=document.getElementById('editorTimelineCanvas');canvas.style.width=width+'px';canvas.style.height=canvasH+'px';const headers=document.getElementById('editorTrackHeaders');headers.style.gridTemplateRows='30px '+state.editor.tracks.map(t=>app.editorTrackHeight(t)+'px').join(' ');headers.innerHTML='<div class="rulerSpacer"></div>'+state.editor.tracks.map(t=>{const h=app.editorTrackHeight(t),mix=Number(t.thumbRatio??64);return `<div class="trackLabel" data-track-id="${escAttr(t.id)}" title="${escAttr(t.name)}" style="height:${h}px"><span class="trackIcon"><img src="assets/icons/${t.type==='video'?'video/video.svg':t.type==='audio'?'core/audio.svg':'media/text.svg'}" alt=""></span><span class="trackName">${esc(t.name)}</span><span class="trackManage"><span class="trackGrip" title="Drag to reorder track">⋮⋮</span><button class="trackMore" title="Track options" onclick="event.stopPropagation();app.toggleTrackManage('${escAttr(t.id)}',event)">⋯</button></span><span class="trackResizeHandle" data-track-resize="${escAttr(t.id)}" title="Drag to resize track"></span><div class="trackMenu2 hidden" data-track-id="${escAttr(t.id)}"><button onclick="app.editorMoveTrack('${escAttr(t.id)}',-1)">Move up</button><button onclick="app.editorMoveTrack('${escAttr(t.id)}',1)">Move down</button>${t.type==='video'?`<label class="trackMixControl">Thumb / wave<input type="range" min="40" max="78" value="${mix}" oninput="app.editorSetTrackMix('${escAttr(t.id)}',this.value)"><span>${mix}%</span></label>`:''}<button class="delete" onclick="app.editorDeleteTrack('${escAttr(t.id)}')">Delete track</button></div></div>`}).join('');const ruler=document.getElementById('editorTimelineRuler');ruler.innerHTML='';const step=app.editorRulerStep(viewEnd-viewStart);for(let local=0;local<=viewEnd-viewStart+.001;local+=step){const tick=document.createElement('div');tick.className='rulerTick';tick.style.left=Math.min(width-1,local*px)+'px';tick.textContent=fmt(viewStart+local);ruler.appendChild(tick)}const tracksCanvas=document.getElementById('editorTracksCanvas');tracksCanvas.style.height=totalTrackH+'px';tracksCanvas.innerHTML='';let y=0;for(const t of state.editor.tracks){const row=document.createElement('div');row.className=`timelineTrack ${t.type}Track`;row.dataset.trackId=t.id;row.style.height=app.editorTrackHeight(t)+'px';row.style.top=y+'px';tracksCanvas.appendChild(row);const clips=state.editor.clips.filter(c=>c.trackId===t.id),mix=Number(t.thumbRatio??64);if(!clips.length)row.innerHTML=`<div class="trackDropHint">${t.type==='audio'?'Drop audio here':t.type==='text'?'Add text here':'Drop video here'}</div>`;else clips.forEach(c=>{const selected=c.id===state.editor.selectedId,left=(Number(c.start||0)-viewStart)*px,w=Math.max(.5,Number(c.duration||0)*px),fi=Number(c.fadeIn||0),fo=Number(c.fadeOut||0),hasFade=fi>0||fo>0,missing=c.missing||!c.path,iconSrc=c.type==='audio'?'assets/icons/core/audio.svg':c.type==='text'?'assets/icons/media/text.svg':'assets/icons/video/video.svg',wave=(c.type==='audio'||(c.type==='video'&&c.hasAudio))?`<span class="clipWaveBg" style="top:${c.type==='video'?mix:0}%;height:${c.type==='video'?100-mix:100}%"></span><span class="clipWave" style="top:${c.type==='video'?mix:0}%;height:${c.type==='video'?100-mix:100}%">${app.editorWaveformForClip(c)}</span>`:'';const clip=document.createElement('div');clip.className=`timelineClip ${c.type}Clip${selected?' selected':''}${hasFade?' hasFade':''}${missing?' missing':''}`;clip.dataset.clipId=c.id;clip.dataset.trackId=t.id;clip.style.left=left+'px';clip.style.width=w+'px';clip.style.height=Math.max(40,app.editorTrackHeight(t)-12)+'px';clip.title=c.name;clip.innerHTML=`<span class="clipFace" style="--thumb-ratio:${mix}%">${c.type==='video'&&c.thumb?`<span class="timelineClipThumb" style="background-image:url(${escAttr(c.thumb)});height:${mix}%"></span>`:''}${c.type!=='video'?`<span class="mediaGlyph"><img src="${iconSrc}" alt=""></span>`:''}<span class="timelineClipShade"></span><span class="timelineClipName">${esc(c.name)}</span><span class="timelineClipTime">${fmt(c.duration)}</span>${wave}</span><span class="clipFade in" style="width:${Math.min(62,fi/Math.max(Number(c.duration||.1),.1)*100)}%"></span><span class="clipFade out" style="width:${Math.min(62,fo/Math.max(Number(c.duration||.1),.1)*100)}%"></span><span class="fadeHandle left" data-fade="in"></span><span class="fadeHandle right" data-fade="out"></span><span class="fadeTime left">${fi?fmt(fi):''}</span><span class="fadeTime right">${fo?fmt(fo):''}</span>`;row.appendChild(clip)});y+=app.editorTrackHeight(t)}const ph=document.getElementById('editorPlayhead');ph.style.left=Math.min(width-1,Math.max(0,(state.editor.playhead-viewStart)*px))+'px';ph.style.height=canvasH+'px';document.getElementById('editorTotalTime').textContent=fmt(app.editorDuration());document.getElementById('editorCurrentTime').textContent=fmt(state.editor.playhead);document.getElementById('editorClipSummary').textContent=state.editor.clips.length+' item'+(state.editor.clips.length===1?'':'s')+' · '+fmt(app.editorDuration());document.getElementById('editorTrackCount').textContent=state.editor.tracks.length+' track'+(state.editor.tracks.length===1?'':'s');document.getElementById('editorZoomLabel').textContent=state.editor.focusTimeline?'±1 min':(state.editor.timelineZoom===1?'Fit':Math.round(state.editor.timelineZoom*100)+'%');const selected=app.editorFindClip(state.editor.selectedId);app.editorRenderInspector(selected);app.editorUpdateHistoryButtons();app.editorUpdatePlayButton();document.getElementById('editorTimelineHint').textContent=selected?`${selected.name} selected. Drag to move it. Clips cannot overlap on the same track.`:'Add a video or audio to begin.'},
 editorRulerStep(total){if(total<=20)return 5;if(total<=60)return 10;if(total<=180)return 30;if(total<=600)return 60;if(total<=1800)return 300;return 600},
 editorSetTrackMix(id,value){const t=state.editor.tracks.find(x=>x.id===id);if(!t)return;t.thumbRatio=Math.max(40,Math.min(78,Number(value)||64));state.editor.dirty=true;const mix=t.thumbRatio;document.querySelectorAll(`.timelineClip[data-track-id="${id}"]`).forEach(el=>{const thumb=el.querySelector('.timelineClipThumb'),bg=el.querySelector('.clipWaveBg'),wave=el.querySelector('.clipWave');if(thumb)thumb.style.height=mix+'%';if(bg){bg.style.top=mix+'%';bg.style.height=(100-mix)+'%'}if(wave){wave.style.top=mix+'%';wave.style.height=(100-mix)+'%'}});app.editorScheduleRecovery();},
 editorRenderInspector(c){const title=document.getElementById('editorInspectorTitle'),body=document.getElementById('editorInspectorBody'),label=document.getElementById('editorSelectionLabel');if(!c){title.textContent='Nothing selected';label.classList.remove('show');label.textContent='No clip selected';body.innerHTML='<div class="inspectorEmpty"><div class="inspectorEmptyIcon">●</div><b>Select a clip</b><span>VidKit keeps the workspace quiet until you choose something to change.</span></div>';return}title.textContent=c.name;label.textContent=c.name;label.classList.add('show');const missing=c.missing||!c.path,end=Number(c.start||0)+Number(c.duration||0),t=c.transform||{x:0,y:0,scale:1,rotation:0};body.innerHTML=`<div class="inspectorSection"><div class="inspectorSectionTitle">Quick edit</div><div class="quickEditGrid"><button class="quickEditBtn primaryQuick" onclick="app.editorTrimStart()">Trim start <span class="shortcut">Q</span></button><button class="quickEditBtn primaryQuick" onclick="app.editorTrimEnd()">Trim end <span class="shortcut">W</span></button><button class="quickEditBtn" onclick="app.editorSplit()">Split here <span class="shortcut">Ctrl+B</span></button><button class="quickEditBtn dangerQuick" onclick="app.editorRemoveSelected()">Remove clip</button></div></div><div class="inspectorSection"><div class="inspectorSectionTitle">Timeline</div><div class="clipTiming"><div class="timeCard"><span>Starts</span><b>${fmt(c.start)}</b></div><div class="timeCard"><span>Ends</span><b>${fmt(end)}</b></div></div></div>${c.type==='video'?`<div class="inspectorSection"><div class="inspectorSectionTitle">Transform</div><div class="cardHint transformHint">Drag the handles on the preview to resize. Drag the middle to move, or use ↻ to rotate.</div><button class="ghost transformReset" onclick="app.editorResetTransform()">Reset transform</button></div>`:''}${missing?`<div class="inspectorSection"><div class="missingNotice">This media is missing on this computer. The project layout is preserved.</div><button class="relinkBtn" onclick="app.editorRelinkSelected()">Relink media</button></div>`:''}<div class="inspectorSection"><div class="inspectorMeta"><div class="inspectorMetaRow"><span>Length</span><b>${fmt(c.duration)}</b></div>${c.type==='video'?`<div class="inspectorMetaRow"><span>Video</span><b>${esc(c.codec||'Unknown')}</b></div><div class="inspectorMetaRow"><span>Size</span><b>${c.width&&c.height?c.width+' × '+c.height:'Unknown'}</b></div><div class="inspectorMetaRow"><span>Audio</span><b>${c.hasAudio?'Present':'None'}</b></div>`:`<div class="inspectorMetaRow"><span>Type</span><b>${c.type==='audio'?'Audio':'Text layer'}</b></div>`}</div></div><div class="inspectorSection"><div class="editorKicker" style="margin-bottom:7px">SOURCE</div><div class="cardHint" title="${escAttr(c.path||'Missing source')}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.path||'Missing source')}</div>${(Number(c.fadeIn||0)||Number(c.fadeOut||0))?`<div class="selectionPill">Audio fade · in ${fmt(c.fadeIn||0)} · out ${fmt(c.fadeOut||0)}</div>`:''}</div>`},
 async editorRelinkSelected(){if(state.editor.backgroundExport){app.editorToast('Finish the current export before relinking media.');return}const c=app.editorFindClip(state.editor.selectedId);if(!c)return;const f=await api.pick_media_file();if(!f)return;const info=c.type==='audio'?await api.inspect_audio(f):await api.inspect(f);if(!info?.ok){app.editorToast('That file cannot be used for this clip.');return}const pre=app.editorSnapshot();c.path=f;c.name=PathName(f);c.missing=false;if(c.type==='video'){c.duration=Math.min(Number(c.duration||info.duration),Number(info.duration||c.duration));c.sourceDuration=Number(info.duration||c.sourceDuration||c.duration);c.width=info.width||c.width;c.height=info.height||c.height;c.codec=info.video_codec||c.codec;c.hasAudio=!!info.has_audio}else{c.duration=Math.min(Number(c.duration||info.duration),Number(info.duration||c.duration));c.sourceDuration=Number(info.duration||c.sourceDuration||c.duration)}state.editor.dirty=true;app.editorCommit(pre);previewVisualSig='';previewTextSig='';previewAudioSig='';app.editorRender();await app.editorPrepareSelected(false);await syncPreview(false,true);app.editorLoadWaveforms();app.editorToast('Media relinked.')},
 editorSplit(){const c=app.editorFindClip(state.editor.selectedId);if(!c)return;const t=Number(state.editor.playhead);if(t<=c.start+.15||t>=c.start+c.duration-.15){app.editorToast('Move the playhead inside the clip to split it.');return}const snap=app.editorSnapshot(),offset=t-c.start;const second={...c,id:c.id+'_b_'+Date.now(),name:c.name.replace(/(\.[^.]*)?$/,' — part 2$1'),start:t,duration:c.duration-offset,sourceStart:Number(c.sourceStart||0)+offset,sourceDuration:Math.max(0,Number(c.sourceDuration||c.duration)-offset),fadeIn:0,fadeOut:c.fadeOut||0};c.duration=offset;c.sourceDuration=Math.min(Number(c.sourceDuration||c.duration),offset);c.fadeOut=0;state.editor.clips.splice(state.editor.clips.findIndex(x=>x.id===c.id)+1,0,second);state.editor.selectedId=second.id;state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorPrepareSelected(false);app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast('Clip split.')},
 editorTrimStart(){const c=app.editorFindClip(state.editor.selectedId);if(!c)return;const delta=Number(state.editor.playhead)-Number(c.start||0);if(delta<=.1||delta>=Number(c.duration||0)-.1){app.editorToast('Place the playhead inside the clip.');return}const snap=app.editorSnapshot();c.sourceStart=Number(c.sourceStart||0)+delta;c.duration=Number(c.duration)-delta;c.sourceDuration=Math.max(c.duration,Number(c.sourceDuration||c.duration)-delta);c.start=Number(state.editor.playhead);c.fadeIn=0;state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorPrepareSelected(false);app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast('Start trimmed to the playhead.')},
 editorTrimEnd(){const c=app.editorFindClip(state.editor.selectedId);if(!c)return;const newDuration=Number(state.editor.playhead)-Number(c.start||0);if(newDuration<=.1||newDuration>=Number(c.duration||0)-.1){app.editorToast('Place the playhead inside the clip.');return}const snap=app.editorSnapshot();c.duration=newDuration;c.sourceDuration=Math.min(newDuration,Number(c.sourceDuration||newDuration));c.fadeOut=0;state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorPrepareSelected(false);app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast('End trimmed to the playhead.')},
 editorRemoveSelected(){const id=state.editor.selectedId;if(!id)return;const idx=state.editor.clips.findIndex(c=>c.id===id);if(idx<0)return;const snap=app.editorSnapshot(),c=state.editor.clips[idx],end=Number(c.start)+Number(c.duration);state.editor.clips.splice(idx,1);for(const x of state.editor.clips){if(x.trackId===c.trackId&&Number(x.start)>=end-.0001)x.start=Math.max(0,Number(x.start)-Number(c.duration))}state.editor.selectedId=null;state.editor.playhead=Math.min(state.editor.playhead,app.editorDuration());state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorLoadWaveforms();app.editorScheduleRecovery();app.editorToast('Clip removed and the gap was closed.')},
 editorRevealSelected(){const c=app.editorFindClip(state.editor.selectedId);if(c&&api?.open_folder)api.open_folder(c.path)},
 editorClearPreview(){const v=document.getElementById('editorVideo'),a=document.getElementById('editorAudio');v.pause();a.pause();v.removeAttribute('src');a.removeAttribute('src');v.load();a.load();v.classList.remove('ready');document.getElementById('editorPreviewBlack').classList.remove('show');document.getElementById('editorPreviewEmpty').style.display='grid';document.getElementById('editorPreviewWarning').classList.remove('show');document.getElementById('editorPreviewLoading').classList.remove('show');state.editor.playing=false;state.editor.activeVideoId=null;state.editor.activeAudioId=null;app.editorUpdatePlayButton()},
 editorSetTimelineTime(time){const total=app.editorDuration();state.editor.playhead=Math.max(0,Math.min(Number(time)||0,total));const c=app.editorClipAtTime(state.editor.playhead,'video')||app.editorClipAtTime(state.editor.playhead,'audio');if(c&&c.id!==state.editor.selectedId){state.editor.selectedId=c.id;app.editorRender();app.editorPrepareSelected(false)}else if(c&&!state.editor.playing)app.editorSyncPlayback(false);else if(!c&&!state.editor.playing){const v=document.getElementById('editorVideo');v.pause();v.classList.remove('ready');v.style.transform='none';document.getElementById('editorPreviewBlack').classList.add('show');document.getElementById('editorPreviewEmpty').style.display='none'}app.editorRenderTimeOnly()},
 async editorLoadWaveforms(){if(state.editor.backgroundExport||!api)return;if(!state.editor.waveforms)state.editor.waveforms={};const candidates=[...new Set(state.editor.clips.filter(c=>(c.type==='audio'||(c.type==='video'&&c.hasAudio))&&c.path&&!c.missing).map(c=>String(c.path)))];for(const path of candidates){if(state.editor.waveforms[path])continue;const r=await api.waveform_data(path,240);if(r?.ok){state.editor.waveforms[path]=r.points;app.editorRender()}}},
 editorSave(){state.editor.projectName=(document.getElementById('editorProjectName').value||'Untitled project').trim()||'Untitled project';const payload={version:4,app:'VidKit',type:'editor-project',savedAt:new Date().toISOString(),project:{name:state.editor.projectName,tracks:state.editor.tracks,clips:state.editor.clips,playhead:state.editor.playhead}};api.save_project(JSON.stringify(payload),safeProjectName(state.editor.projectName)+'.vidkit',state.editor.projectPath||'').then(r=>{if(r?.ok){state.editor.projectPath=r.path||state.editor.projectPath||'';state.editor.dirty=false;state.editor.recoverySaved=false;clearTimeout(state.editor.recoveryTimer);api.clear_recovery?.();app.editorToast('Project saved.')}else if(!r?.cancelled)dialog.alert(r?.error||'The project could not be saved.','Save project')})},
 async editorLoad(){if(state.editor.backgroundExport){app.editorToast('Finish the current export before opening another project.');return}const r=await api.load_project();if(!r||r.cancelled)return;if(!r.ok){dialog.alert(r.error||'The project could not be opened.','Open project');return}const pr=r.project?.project||r.project;if(!pr||!Array.isArray(pr.clips)){dialog.alert('This file is not a VidKit editor project.','Open project');return}/* A loaded project can reuse clip IDs from the previous project. Invalidate preview signatures so text DOM is rebuilt from the loaded clip data instead of keeping stale/missing nodes. */previewVisualSig='';previewTextSig='';previewAudioSig='';state.editor={projectName:pr.name||'Untitled project',projectPath:r.path||'',tracks:pr.tracks?.length?pr.tracks:app.editorDefaultTracks(),clips:(pr.clips||[]).map(c=>{const type=String(c.type||c.kind||'video').toLowerCase();const isText=type==='text'||type==='title'||type==='caption';const transform=c.transform&&typeof c.transform==='object'?c.transform:{};return {...c,type:isText?'text':type, text:isText?String(c.text??c.content??c.value??''):c.text, name:isText?String(c.name||c.text||c.content||c.value||'Text'):c.name, fontSize:Number(c.fontSize||42),fontFamily:c.fontFamily||'Inter, Fira, sans-serif',color:c.color||'#ffffff',opacity:c.opacity==null?1:Number(c.opacity),sourceStart:Number(c.sourceStart||0),sourceDuration:Number(c.sourceDuration||c.duration||0),fadeIn:Number(c.fadeIn||0),fadeOut:Number(c.fadeOut||0),transform:{x:Number(transform.x||0),y:Number(transform.y||0),scale:Number(transform.scale||1),rotation:Number(transform.rotation||0)},missing:isText?false:(!c.path||!!c.missing)}}),selectedId:null,playhead:Number(pr.playhead||0),history:[],future:[],dirty:false,playing:false,timelinePx:1,timelineZoom:1,focusTimeline:false,viewStart:0,viewEnd:0,trackRowHeight:58,drag:null,activeVideoId:null,activeAudioId:null,raf:0,lastTick:0,waveforms:{},dragFade:null,trackDrag:null,trackResize:null,backgroundExport:false,recoveryTimer:0,recoverySaved:false,previewTransformDrag:null};document.getElementById('editorProjectName').value=state.editor.projectName;app.editorRender();const first=state.editor.clips.find(c=>c.type==='video')||state.editor.clips[0];if(first){state.editor.selectedId=first.id;app.editorRender();await app.editorPrepareSelected(false)}await app.editorValidateMedia();previewVisualSig='';previewTextSig='';previewAudioSig='';await syncPreview(false,true);requestAnimationFrame(()=>{normalizePreviewText();refreshTransformBox();});app.editorLoadWaveforms();api.clear_recovery?.();app.editorToast('Project opened.')},

 async editorValidateMedia(){for(const c of state.editor.clips){/* Text clips are generated overlays, not linked media files. Never mark them missing just because they have no path. */if(c.type==='text'||c.type==='title'||c.type==='caption'){c.type='text';c.missing=false;continue}if(!c.path){c.missing=true;continue}const r=await api.file_exists(c.path);c.missing=!r?.ok||!r.exists}app.editorRender();await syncPreview(false,true)},
 editorScheduleRecovery(){clearTimeout(state.editor.recoveryTimer);if(!state.editor.dirty||state.editor.backgroundExport)return;state.editor.recoveryTimer=setTimeout(()=>app.editorSaveRecovery(),7000)},
 async editorSaveRecovery(){if(!state.editor.dirty||state.editor.backgroundExport)return;const payload={version:4,app:'VidKit',type:'editor-recovery',savedAt:new Date().toISOString(),project:{name:state.editor.projectName,tracks:state.editor.tracks,clips:state.editor.clips,playhead:state.editor.playhead}};const r=await api.save_recovery(JSON.stringify(payload));if(r?.ok){state.editor.recoverySaved=true}},
 async checkRecovery(){try{const r=await api.get_recovery();if(!r?.ok||!r.exists||state.editor.clips.length)return;const when=r.savedAt?new Date(r.savedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'recently';const restore=await dialog.open({title:'Recover your draft?',message:`VidKit found an unsaved editor draft saved ${when}. Restore it to continue where you left off.`,confirm:true,kicker:'RECOVERY',okText:'Restore draft',cancelText:'Discard',icon:'assets/icons/interface/check_circle.svg'});if(!restore){api.clear_recovery?.();return}const pr=r.project||{};state.editor={projectName:pr.name||'Recovered project',projectPath:'',tracks:pr.tracks?.length?pr.tracks:app.editorDefaultTracks(),clips:(pr.clips||[]).map(c=>({...c,transform:{x:Number(c.transform?.x||0),y:Number(c.transform?.y||0),scale:Number(c.transform?.scale||1),rotation:Number(c.transform?.rotation||0)},missing:!c.path})),selectedId:null,playhead:Number(pr.playhead||0),history:[],future:[],dirty:true,playing:false,timelinePx:1,timelineZoom:1,focusTimeline:false,viewStart:0,viewEnd:0,trackRowHeight:58,drag:null,activeVideoId:null,activeAudioId:null,raf:0,lastTick:0,waveforms:{},dragFade:null,trackDrag:null,backgroundExport:false,recoveryTimer:0,recoverySaved:true,previewTransformDrag:null};document.getElementById('editorProjectName').value=state.editor.projectName;app.editorRender();const first=state.editor.clips.find(c=>c.type==='video')||state.editor.clips[0];if(first){state.editor.selectedId=first.id;app.editorRender();await app.editorPrepareSelected(false)}await app.editorValidateMedia();app.editorLoadWaveforms();app.go('editor');app.editorScheduleRecovery();app.editorToast('Draft restored. Save it when ready.')}catch(_e){}},
 async editorExport(){if(state.editor.backgroundExport){app.editorToast('An export is already running.');return}if(!state.editor.clips.some(c=>c.type==='video')){app.editorToast('Add a video before exporting.');return}const missing=state.editor.clips.filter(c=>c.missing||!c.path);if(missing.length){dialog.alert(`This project has ${missing.length} missing media item${missing.length===1?'':'s'}. Relink them before exporting.`,'Missing media');return}state.editor.projectName=(document.getElementById('editorProjectName').value||'Untitled project').trim()||'Untitled project';const out=await api.save_file(safeProjectName(state.editor.projectName)+'_export.mp4');if(!out)return;app.showBackgroundExport();const pf=document.getElementById('editorPreviewFrame');const payload={name:state.editor.projectName,tracks:state.editor.tracks,clips:JSON.parse(JSON.stringify(state.editor.clips)),playhead:state.editor.playhead,previewWidth:pf?.clientWidth||1280,previewHeight:pf?.clientHeight||720,hardwareAcceleration:'auto'};const r=await api.export_project(JSON.stringify(payload),out);if(!r?.ok){app.hideBackgroundExport();app.editorToast(r?.error||'Export could not be started.')}},
 showBackgroundExport(){state.editor.backgroundExport=true;const d=document.getElementById('editorExportDock');d?.classList.add('show');document.getElementById('exportDockBar').style.width='0%';document.getElementById('exportDockPercent').textContent='0%';document.getElementById('exportDockTitle').textContent='Exporting video';document.getElementById('exportDockSub').textContent='VidKit is working in the background.'},
 hideBackgroundExport(){state.editor.backgroundExport=false;document.getElementById('editorExportDock')?.classList.remove('show')},
 editorToast(message){const old=document.querySelector('.editorToast');if(old)old.remove();const el=document.createElement('div');el.className='editorToast';el.textContent=message;document.body.appendChild(el);setTimeout(()=>el.classList.add('hide'),2200);setTimeout(()=>el.remove(),2500)},
 async chooseTrim(){
   const f=await api.pick_one();if(!f)return;
   const info=await api.inspect(f);
   if(!info?.ok||!Number(info.duration)||Number(info.duration)<=0){dialog.alert(info?.error||'VidKit could not find a usable video stream in that file.','Cannot preview video');return}
   const media=await api.media_url(f);
   if(!media?.ok){dialog.alert(media?.error||'The preview could not be opened.','Preview unavailable');return}
   const video=document.getElementById('trimVideo');video.pause();state.trim.selectionPlayback=false;
   video.removeAttribute('src');video.load();
   const duration=Math.max(0,Number(info.duration)||0),fps=Math.max(1,Number(info.fps)||30);
   state.trim={path:f,info,url:media.url,start:0,end:duration,duration,fps,selectionPlayback:false,loop:!!document.getElementById('trimLoop').checked,userAdjusted:false,previewReady:false,previewFallbackTried:false,previewFallbackRunning:false,previewFailed:false};
   document.getElementById('trimEmpty').classList.add('hidden');video.classList.remove('hidden');video.src=media.url;video.load();
   document.getElementById('trimSourceName').textContent=PathName(f);
   document.getElementById('trimSourceName').title=f;
   document.getElementById('trimSourceDetails').textContent=`${info.width||'?'} × ${info.height||'?'} · ${fps.toFixed(fps%1?2:0)} fps · ${bytes(info.size)}`;
   document.getElementById('trimFileTag').textContent='VIDEO LOADED';
   document.getElementById('trimPreviewNotice').classList.remove('error');
   document.getElementById('trimPreviewNotice').textContent='';
   document.getElementById('trimStatus').textContent='Preparing video preview…';
   app.trimRender();
   try{video.currentTime=0}catch(_e){}
 },
 trimFrameDuration(){const fps=Math.max(1,Number(state.trim.fps)||30);return 1/fps},
 trimTimeText(value){const s=Math.max(0,Math.floor(Number(value)||0));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60;return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`},
 trimParseTime(value){const raw=String(value??'').trim();if(!raw)return NaN;if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);const parts=raw.split(':');if(parts.length<2||parts.length>3||parts.some(p=>!/^\d+(?:\.\d+)?$/.test(p)))return NaN;const nums=parts.map(Number);if(nums.length===2)return nums[0]*60+nums[1];return nums[0]*3600+nums[1]*60+nums[2]},
 trimSetBoundary(which,value){
   const t=state.trim;if(!t.path||!t.duration)return;
   const minSpan=Math.min(t.duration,Math.max(.001,app.trimFrameDuration()));let v=Math.max(0,Math.min(t.duration,Number(value)||0));
   if(which==='start'){v=Math.min(v,Math.max(0,t.end-minSpan));t.start=v}
   else{v=Math.max(v,t.start+minSpan);v=Math.min(t.duration,v);t.end=v}t.userAdjusted=true
   app.trimRender();app.trimKeepPlayheadInSource();
 },
 trimKeepPlayheadInSource(){const v=document.getElementById('trimVideo'),t=state.trim;if(!t.path||!v||!Number.isFinite(v.currentTime))return;if(t.loop&&t.selectionPlayback&&(v.currentTime<t.start||v.currentTime>t.end)){try{v.currentTime=t.start}catch(_e){}}},
 trimRender(){
   const t=state.trim,has=!!t.path&&t.duration>0,video=document.getElementById('trimVideo');
   document.getElementById('trimFastOption').classList.toggle('selected',document.getElementById('trimModeFast').checked);document.getElementById('trimReencodeOption').classList.toggle('selected',document.getElementById('trimModeReencode').checked);
   const ids=['trimPosition','trimStartRange','trimEndRange','trimStartTime','trimEndTime','trimMarkStart','trimMarkEnd','trimPlaySelection','trimStepBack','trimStepForward','trimSkipBack','trimSkipForward','trimResetTop'];
   ids.forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=!has});
   document.getElementById('trimExport').disabled=!has||!t.previewReady||t.previewFallbackRunning||t.previewFailed||t.end-t.start<Math.min(t.duration,Math.max(.001,app.trimFrameDuration()))*.45;
   document.getElementById('trimEmpty').classList.toggle('hidden',has);
   if(!has){video.classList.add('hidden');document.getElementById('trimSourceName').textContent='No video selected';document.getElementById('trimSourceDetails').textContent='Choose a video to start trimming.';document.getElementById('trimFileTag').textContent='READY';document.getElementById('trimSelectedDuration').textContent='00:00:00';document.getElementById('trimRangeTag').textContent='Full video';document.getElementById('trimStatus').textContent='';return}
   const max=t.duration,step=app.trimFrameDuration(),selected=Math.max(0,t.end-t.start),startPct=Math.min(100,Math.max(0,t.start/max*100)),endPct=Math.min(100,Math.max(0,t.end/max*100));
   const pos=document.getElementById('trimPosition');pos.max=String(max);pos.step=String(Math.max(.001,step/10));if(Number.isFinite(video.currentTime))pos.value=String(Math.min(max,Math.max(0,video.currentTime)));
   const sr=document.getElementById('trimStartRange'),er=document.getElementById('trimEndRange');[sr,er].forEach(el=>{el.max=String(max);el.step=String(Math.max(.001,step));});sr.value=String(t.start);er.value=String(t.end);
   document.getElementById('trimRailSelected').style.left=startPct+'%';document.getElementById('trimRailSelected').style.width=Math.max(0,endPct-startPct)+'%';
   const si=document.getElementById('trimStartTime'),ei=document.getElementById('trimEndTime');si.value=app.trimTimeText(t.start);ei.value=app.trimTimeText(t.end);
   document.getElementById('trimDurationTime').textContent=app.trimTimeText(max);document.getElementById('trimDurationLabel').textContent=app.trimTimeText(max);document.getElementById('trimPositionEnd').textContent=app.trimTimeText(max);document.getElementById('trimSelectedDuration').textContent=app.trimTimeText(selected);
   document.getElementById('trimRangeTag').textContent=selected>=max-.005?'Full video':`${Math.round((selected/max)*100)}% selected`;
   const removed=Math.max(0,max-selected);document.getElementById('trimRemovedSummary').innerHTML=removed<.005?'Nothing will be removed<br>from this video.':`${app.trimTimeText(removed)} removed<br>from the two ends.`;
   document.getElementById('trimFrameHint').textContent='Drag a handle to adjust';
   const playing=t.selectionPlayback&&!video.paused;document.getElementById('trimPlaySelectionLabel').textContent=playing?'Pause':'Play';document.getElementById('trimPlayGlyph').textContent=playing?'Ⅱ':'▶';document.getElementById('trimPlaySelection').setAttribute('aria-pressed',playing?'true':'false');
   document.getElementById('trimFastOption').classList.toggle('selected',document.getElementById('trimModeFast').checked);document.getElementById('trimReencodeOption').classList.toggle('selected',document.getElementById('trimModeReencode').checked);
 },
 trimSeek(value){const t=state.trim,v=document.getElementById('trimVideo');if(!t.path||!v)return;const pos=Math.max(0,Math.min(t.duration,Number(value)||0));try{v.currentTime=pos}catch(_e){}document.getElementById('trimCurrentTime').textContent=app.trimTimeText(pos)},
 trimSkip(seconds){const t=state.trim,v=document.getElementById('trimVideo');if(!t.path||!v)return;v.pause();t.selectionPlayback=false;app.trimSeek((Number(v.currentTime)||0)+(Number(seconds)||0));app.trimRender()},
 trimFrameStep(direction){const t=state.trim,v=document.getElementById('trimVideo');if(!t.path||!v)return;v.pause();t.selectionPlayback=false;app.trimSeek((Number(v.currentTime)||0)+(Number(direction)||0)*app.trimFrameDuration());app.trimRender()},
 async trimPlaySelection(){const t=state.trim,v=document.getElementById('trimVideo');if(!t.path||!v)return;if(t.selectionPlayback&&!v.paused){v.pause();t.selectionPlayback=false;app.trimRender();return}if(t.loop&&(v.currentTime<t.start||v.currentTime>=t.end-.001))app.trimSeek(t.start);else if(!t.loop&&v.currentTime>=t.duration-.001)app.trimSeek(0);t.selectionPlayback=true;try{await v.play();document.getElementById('trimStatus').textContent=t.loop?'Repeating the selected section…':'Playing video…'}catch(_e){t.selectionPlayback=false;document.getElementById('trimStatus').textContent='Playback could not start. Try choosing the video again.'}app.trimRender()},
 trimMark(which){const t=state.trim,v=document.getElementById('trimVideo');if(!t.path||!v)return;const p=Math.max(0,Math.min(t.duration,Number(v.currentTime)||0)),minSpan=Math.min(t.duration,Math.max(.001,app.trimFrameDuration()));v.pause();t.selectionPlayback=false;t.userAdjusted=true;if(which==='start'){if(p>=t.end-minSpan){if(p+minSpan<=t.duration){t.start=p;t.end=p+minSpan}else{t.end=t.duration;t.start=Math.max(0,t.duration-minSpan)}}else t.start=p}else{if(p<=t.start+minSpan){if(p>=minSpan){t.start=p-minSpan;t.end=p}else{t.start=0;t.end=Math.min(t.duration,minSpan)}}else t.end=p}app.trimRender();document.getElementById('trimStatus').textContent=which==='start'?'Start point set to the playhead.':'End point set to the playhead.'},
 trimReset(){const t=state.trim,v=document.getElementById('trimVideo');if(!t.path)return;v.pause();t.selectionPlayback=false;t.start=0;t.end=t.duration;t.userAdjusted=false;app.trimRender();app.trimSeek(0);document.getElementById('trimStatus').textContent='Trim points reset to the full source video.'},
 async doTrim(){const t=state.trim;if(!t.path)return dialog.alert('Choose a video before exporting.','Choose a video');if(t.end<=t.start)return dialog.alert('The end time must be after the start time.','Check trim points');const mode=document.getElementById('trimModeReencode').checked?'reencode':'fast';const out=await api.save_file(base(t.path)+'_trimmed.mp4');if(!out)return;if(samePath(out,t.path))return dialog.alert('Choose a new output filename. The original video will never be overwritten.','Output matches source');const v=document.getElementById('trimVideo');v.pause();t.selectionPlayback=false;app.lock();const r=await api.trim_video(t.path,out,Number(t.start.toFixed(6)),Number(t.end.toFixed(6)),mode);if(!r?.ok){document.querySelectorAll('button').forEach(b=>b.disabled=false);document.getElementById('jobPanel').classList.add('hidden');document.getElementById('trimStatus').textContent=r?.error||'The trim could not be started.';dialog.alert(r?.error||'The trim could not be started.','Trim could not start')}},
 async chooseRepair(){const f=await api.pick_one();if(f){state.repair=f;app.fileBox('repairPicker',f)}},
 async doRepair(){if(!state.repair)return dialog.alert('Choose a video first.','Choose a video');const out=await api.save_file(base(state.repair)+'_fixed.mp4');if(!out)return;app.lock();await api.reencode(state.repair,out,document.getElementById('repairQuality').value)},
 async chooseConvert(){const f=await api.pick_one();if(f){state.convert=f;app.fileBox('convertPicker',f)}},
 async doConvert(){if(!state.convert)return dialog.alert('Choose a video first.','Choose a video');const out=await api.save_file(base(state.convert)+'_converted.mp4');if(!out)return;app.lock();await api.reencode(state.convert,out,document.getElementById('convertQuality').value)},
 async chooseAudio(){const f=await api.pick_one();if(f){state.audio=f;app.fileBox('audioPicker',f)}},
 async doAudio(){if(!state.audio)return dialog.alert('Choose a video first.','Choose a video');const out=await api.save_mp3(base(state.audio)+'.mp3');if(!out)return;app.lock();await api.extract_mp3(state.audio,out)},
 async chooseThumb(){const f=await api.pick_one();if(f){state.thumb=f;app.fileBox('thumbPicker',f)}},
 async doThumb(){if(!state.thumb)return dialog.alert('Choose a video first.','Choose a video');const out=await api.save_png(base(state.thumb)+'_thumbnail.png');if(!out)return;app.lock();await api.thumbnail(state.thumb,out)},
 async chooseInfo(){const f=await api.pick_one();if(!f)return;const d=await api.inspect(f);const box=document.getElementById('infoBox');if(!d.ok){box.innerHTML=`<div class="statusBox" style="margin-top:16px"><div class="statusText" style="color:var(--red)">${esc(d.error)}</div></div>`;return}box.innerHTML=`<div class="infoGrid"><div class="infoItem"><span>File</span><b title="${esc(d.name)}">${esc(d.name)}</b></div><div class="infoItem"><span>Length</span><b>${fmt(d.duration)}</b></div><div class="infoItem"><span>Resolution</span><b>${d.width||'?'} × ${d.height||'?'}</b></div><div class="infoItem"><span>Video format</span><b>${esc(d.video_codec||'Unknown')}</b></div><div class="infoItem"><span>Audio</span><b>${d.has_audio?esc(d.audio_codec||'Present'):'No audio'}</b></div><div class="infoItem"><span>File size</span><b>${bytes(d.size)}</b></div><div class="infoItem"><span>Frame rate</span><b>${d.fps?d.fps+' fps':'Unknown'}</b></div></div>`},
 fileBox(id,path){const el=document.getElementById(id);el.classList.add('hasFile');el.innerHTML=`<div><div class="fileIcon"><img src="assets/icons/interface/check_circle.svg" alt=""></div><div class="selectedName" title="${esc(path)}">${esc(path.split(/[\\/]/).pop())}</div><div class="cardHint" style="margin-top:6px">Ready to process</div></div>`}
};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}function escAttr(s){return esc(s).replace(/`/g,'&#96;')}function PathName(s){return String(s).split(/[\\/]/).pop()||'Video'}function samePath(a,b){return String(a).toLowerCase()===String(b).toLowerCase()}function toFileUrl(path){let p=String(path).replace(/\\/g,'/');p=p.replace(/#/g,'%23').replace(/\?/g,'%3F');return 'file:///'+p.replace(/^\/+/, '')}function safeProjectName(s){return String(s||'Untitled').replace(/[<>:"/\\|?*]+/g,' ').trim()||'Untitled'}function base(s){return s.replace(/\.[^.\\/:]+$/,'')}function bytes(n){if(!n)return'Unknown';let u=['B','KB','MB','GB'],i=0;while(n>=1024&&i<3){n/=1024;i++}return n.toFixed(i?1:0)+' '+u[i]}function fmt(s){s=Number(s)||0;let h=Math.floor(s/3600),m=Math.floor((s%3600)/60),x=Math.floor(s%60);return `${h?String(h).padStart(2,'0')+':':''}${String(m).padStart(2,'0')}:${String(x).padStart(2,'0')}`}
document.querySelectorAll('.selectWrap').forEach(w=>{
  const button=w.querySelector('.selectButton');
  const select=w.querySelector('.nativeSelect');
  const value=w.querySelector('.selectValue');
  const options=[...w.querySelectorAll('.selectOption')];
  button.onclick=e=>{e.stopPropagation();document.querySelectorAll('.selectWrap.open').forEach(x=>{if(x!==w)x.classList.remove('open')});w.classList.toggle('open')};
  options.forEach(o=>o.onclick=e=>{
    e.stopPropagation();
    select.value=o.dataset.value;
    value.textContent=o.textContent;
    options.forEach(x=>x.classList.toggle('selected',x===o));
    w.classList.remove('open');
  });
});
document.addEventListener('click',e=>{document.querySelectorAll('.selectWrap.open').forEach(x=>x.classList.remove('open'));const wrap=document.querySelector('.trackAddWrap');if(wrap&&!wrap.contains(e.target))document.getElementById('editorTrackMenu')?.classList.add('hidden')});

document.getElementById('editorProjectName')?.addEventListener('input',e=>{state.editor.projectName=e.target.value||'Untitled project';state.editor.dirty=true;app.editorScheduleRecovery()});
const editorVideoEl=document.getElementById('editorVideo'), editorAudioEl=document.getElementById('editorAudio');
editorVideoEl?.addEventListener('play',()=>{app.editorUpdatePlayButton()});editorVideoEl?.addEventListener('pause',()=>{app.editorUpdatePlayButton()});editorVideoEl?.addEventListener('ended',()=>{if(!state.editor.playing)return;app.editorSyncPlayback(true)});
editorAudioEl?.addEventListener('ended',()=>{if(state.editor.playing)app.editorSyncPlayback(true)});

document.addEventListener('keydown',e=>{
  const editorVisible=document.getElementById('editor')?.classList.contains('active');if(!editorVisible)return;
  const tag=(document.activeElement?.tagName||'').toLowerCase();
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();app.editorUndo();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();app.editorRedo();return}
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='z'){e.preventDefault();app.editorRedo();return}
  if(tag==='input'||tag==='textarea')return;
  if(e.code==='Space'){e.preventDefault();app.editorTogglePlay();return}
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();app.editorRemoveSelected();return}
  if(e.key.toLowerCase()==='q'){e.preventDefault();app.editorTrimStart();return}
  if(e.key.toLowerCase()==='w'){e.preventDefault();app.editorTrimEnd();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='b'){e.preventDefault();app.editorSplit();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='e'){e.preventDefault();app.editorFocusTimeline();return}
  if(e.key==='ArrowLeft'){e.preventDefault();app.editorSetTimelineTime(state.editor.playhead-(e.shiftKey?1:.25));return}
  if(e.key==='ArrowRight'){e.preventDefault();app.editorSetTimelineTime(state.editor.playhead+(e.shiftKey?1:.25));return}
});
let editorScrubbing=false;
function editorScrubAt(e){const sc=document.getElementById('editorTimelineScroller');if(!sc)return;const canvas=document.getElementById('editorTimelineCanvas'),rect=canvas.getBoundingClientRect();const x=e.clientX-rect.left+sc.scrollLeft;app.editorSetTimelineTime(state.editor.viewStart+x/Math.max(state.editor.timelinePx,.001))}
document.getElementById('editorTimelineScroller')?.addEventListener('pointerdown',e=>{if(e.target.closest('.timelineClip')||e.target.closest('.trackMenu2'))return;editorScrubbing=true;editorScrubAt(e);e.currentTarget.setPointerCapture?.(e.pointerId)});
document.getElementById('editorTimelineScroller')?.addEventListener('pointermove',e=>{if(editorScrubbing)editorScrubAt(e)});
document.getElementById('editorTimelineScroller')?.addEventListener('pointerup',()=>{editorScrubbing=false});
document.getElementById('editorTimelineScroller')?.addEventListener('pointercancel',()=>{editorScrubbing=false});

let dragTarget=null,trackDrag=null,trackResize=null;const timelineEl=document.getElementById('editorTimelineScroller');const clipElementById=id=>{for(const el of document.querySelectorAll('.timelineClip'))if(el.dataset.clipId===id)return el;return null};const clearDragClasses=()=>{document.querySelectorAll('.timelineTrack.dropTarget,.trackLabel.dropTarget').forEach(x=>x.classList.remove('dropTarget'));document.querySelectorAll('.timelineClip.dragging,.timelineClip.draggingFade').forEach(x=>x.classList.remove('dragging','draggingFade'))};
timelineEl?.addEventListener('pointerdown',e=>{const sourceEl=e.target.closest('.timelineClip');if(!sourceEl||e.button!==0)return;const id=sourceEl.dataset.clipId,clip=app.editorFindClip(id);if(!clip)return;e.preventDefault();e.stopPropagation();const fadeHandle=e.target.closest('.fadeHandle');state.editor.selectedId=id;const cs=Number(clip.start||0),ce=cs+Number(clip.duration||0);if(state.editor.playhead<cs||state.editor.playhead>ce)state.editor.playhead=cs;app.editorRender();const clipEl=clipElementById(id);if(!clipEl)return;if(fadeHandle){const which=fadeHandle.dataset.fade;dragTarget={kind:'fade',id,which,startX:e.clientX,base:which==='in'?Number(clip.fadeIn||0):Number(clip.fadeOut||0),snapshot:app.editorSnapshot(),el:clipEl};clipEl.classList.add('draggingFade');return}dragTarget={kind:'move',id,startX:e.clientX,startY:e.clientY,origStart:Number(clip.start||0),origTrack:clip.trackId,origIndex:state.editor.tracks.findIndex(t=>t.id===clip.trackId),previewStart:Number(clip.start||0),previewTrack:clip.trackId,moved:false,el:clipEl};clipEl.classList.add('dragging')});
document.addEventListener('pointermove',e=>{const d=dragTarget;if(d){if(d.kind==='fade'){const clip=app.editorFindClip(d.id);if(!clip)return;const dx=e.clientX-d.startX,dir=d.which==='in'?1:-1,limit=Math.max(0,Number(clip.duration||0)*.45),value=Math.min(limit,Math.max(0,d.base+(dx/Math.max(state.editor.timelinePx,.01))*dir));if(d.which==='in')clip.fadeIn=value;else clip.fadeOut=value;const fadeEl=d.el?.querySelector(`.clipFade.${d.which==='in'?'in':'out'}`),timeEl=d.el?.querySelector(`.fadeTime.${d.which==='in'?'left':'right'}`);if(fadeEl)fadeEl.style.width=Math.min(62,value/Math.max(Number(clip.duration||.1),.1)*100)+'%';if(timeEl)timeEl.textContent=value>.01?fmt(value):'';d.preview=value;return}const dx=e.clientX-d.startX,dy=e.clientY-d.startY;if(!d.moved&&Math.hypot(dx,dy)<4)return;d.moved=true;const px=Math.max(state.editor.timelinePx,.001);let start=Math.max(0,d.origStart+dx/px);start=Math.round(start*20)/20;const rect=document.getElementById('editorTracksCanvas').getBoundingClientRect();const rowIndex=app.editorTrackAtY(e.clientY-rect.top);const sourceClip=app.editorFindClip(d.id),targetTrack=state.editor.tracks[rowIndex];let finalIndex=rowIndex;if(!targetTrack||targetTrack.type!==sourceClip?.type)finalIndex=d.origIndex;const finalTrack=state.editor.tracks[finalIndex],direction=Math.sign(dx)||1;start=app.editorClampStart(sourceClip,start,finalTrack.id,direction);d.previewStart=start;d.previewTrack=finalTrack.id;d.invalidCrossTrack=finalTrack.id!==d.origTrack;d.overlap=app.editorWouldOverlap(sourceClip,start,finalTrack.id);if(d.el){d.el.style.left=((start-state.editor.viewStart)*px)+'px';d.el.style.transform=`translateY(${app.editorTrackOffset(finalIndex)-app.editorTrackOffset(d.origIndex)}px)`;d.el.classList.add('dragging')}document.querySelectorAll('.timelineTrack').forEach(x=>x.classList.toggle('dropTarget',x.dataset.trackId===finalTrack.id))}}
,{passive:false});
document.addEventListener('pointerup',()=>{const d=dragTarget;if(d){dragTarget=null;clearDragClasses();if(d.kind==='fade'){const clip=app.editorFindClip(d.id);if(!clip)return;const v=Number(d.preview!==undefined?d.preview:(d.which==='in'?clip.fadeIn:clip.fadeOut))||0;if(d.which==='in')clip.fadeIn=v;else clip.fadeOut=v;state.editor.dirty=true;app.editorCommit(d.snapshot);app.editorRender();app.editorScheduleRecovery();return}if(!d.moved){app.editorRender();return}const clip=app.editorFindClip(d.id);if(!clip)return;if(d.invalidCrossTrack||d.overlap){app.editorRender();app.editorToast(d.invalidCrossTrack?'Clips can only move onto a matching track.':'That track already has a clip there.');return}const snap=app.editorSnapshot();clip.start=Math.max(0,d.previewStart);clip.trackId=d.previewTrack||d.origTrack;state.editor.selectedId=d.id;state.editor.playhead=Math.min(app.editorDuration(),clip.start);state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorPrepareSelected(false);app.editorScheduleRecovery();app.editorToast(clip.trackId!==d.origTrack?'Clip moved to another track.':'Clip moved.')}},{passive:false});
document.addEventListener('pointercancel',()=>{dragTarget=null;clearDragClasses();app.editorRender()});
const headerEl=document.getElementById('editorTrackHeaders');headerEl?.addEventListener('pointerdown',e=>{const resize=e.target.closest('.trackResizeHandle');if(resize){const t=state.editor.tracks.find(x=>x.id===resize.dataset.trackResize);if(!t)return;e.preventDefault();trackResize={id:t.id,startY:e.clientY,base:app.editorTrackHeight(t),snapshot:app.editorSnapshot()};return}const grip=e.target.closest('.trackGrip');if(!grip)return;const label=grip.closest('.trackLabel'),id=label?.dataset.trackId,idx=state.editor.tracks.findIndex(t=>t.id===id);if(idx<0)return;e.preventDefault();trackDrag={id,startY:e.clientY,origIndex:idx,moved:false}});
document.addEventListener('pointermove',e=>{if(trackResize){const t=state.editor.tracks.find(x=>x.id===trackResize.id);if(!t)return;t.height=Math.max(48,Math.min(180,trackResize.base+(e.clientY-trackResize.startY)));state.editor.dirty=true;app.editorRender();return}if(trackDrag){const dy=e.clientY-trackDrag.startY;if(!trackDrag.moved&&Math.abs(dy)<6)return;trackDrag.moved=true;const hrect=headerEl.getBoundingClientRect(),row=app.editorTrackAtY(e.clientY-hrect.top-30);document.querySelectorAll('.trackLabel').forEach(x=>x.classList.toggle('dropTarget',state.editor.tracks.findIndex(t=>t.id===x.dataset.trackId)===row));trackDrag.previewIndex=row}} ,{passive:false});
document.addEventListener('pointerup',()=>{if(trackResize){const d=trackResize;trackResize=null;const t=state.editor.tracks.find(x=>x.id===d.id);if(t){state.editor.dirty=true;app.editorCommit(d.snapshot);app.editorRender();app.editorScheduleRecovery()}return}if(trackDrag){const d=trackDrag;trackDrag=null;document.querySelectorAll('.trackLabel.dropTarget').forEach(x=>x.classList.remove('dropTarget'));if(!d.moved)return;const ni=Number(d.previewIndex??d.origIndex);if(ni===d.origIndex)return;const snap=app.editorSnapshot(),pair=state.editor.tracks.splice(d.origIndex,1);if(pair[0])state.editor.tracks.splice(ni,0,pair[0]);state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();app.editorToast('Track order updated.')}});
document.addEventListener('pointercancel',()=>{trackDrag=null;trackResize=null;document.querySelectorAll('.trackLabel.dropTarget').forEach(x=>x.classList.remove('dropTarget'));app.editorRender()});
document.addEventListener('click',e=>{document.querySelectorAll('.trackMenu2').forEach(m=>{if(!m.parentElement.contains(e.target))m.classList.add('hidden')})});
window.addEventListener('resize',()=>{if(document.getElementById('editor')?.classList.contains('active'))app.editorRender()});

document.querySelectorAll('.navBtn').forEach(b=>{b.dataset.tooltip=b.textContent.trim();b.title=b.textContent.trim();b.onclick=()=>app.go(b.dataset.page)});


// ---- Direct transform handles ----
let previewTransformDrag=null;
function editorPreviewContentRect(){
  const frame=document.getElementById('editorPreviewFrame'),v=document.getElementById('editorVideo');
  if(!frame||!v||!v.videoWidth||!v.videoHeight)return null;
  const fr=frame.getBoundingClientRect();
  const ar=v.videoWidth/Math.max(1,v.videoHeight);
  let w=fr.width,h=fr.width/ar;
  if(h>fr.height){h=fr.height;w=h*ar}
  return {x:fr.width/2-w/2,y:fr.height/2-h/2,w,h,frameW:fr.width,frameH:fr.height};
}
function editorRenderTransformBox(){
  const box=document.getElementById('editorTransformBox'),c=app.editorFindClip(state.editor.selectedId);
  if(!box||!c||c.type!=='video'||!document.getElementById('editorVideo')?.classList.contains('ready')){box?.classList.add('hidden');document.getElementById('editorPreviewFrame')?.classList.remove('hasTransform');return}
  const r=editorPreviewContentRect();if(!r){box.classList.add('hidden');return}
  const t=c.transform||{x:0,y:0,scale:1,rotation:0};
  const w=r.w*Math.max(.25,Number(t.scale||1)),h=r.h*Math.max(.25,Number(t.scale||1));
  const x=(r.frameW-w)/2 + (Number(t.x||0)/100)*r.frameW;
  const y=(r.frameH-h)/2 + (Number(t.y||0)/100)*r.frameH;
  box.classList.remove('hidden');box.setAttribute('aria-hidden','false');box.style.left=x+'px';box.style.top=y+'px';box.style.width=w+'px';box.style.height=h+'px';box.style.transform=`rotate(${Number(t.rotation||0)}deg)`;document.getElementById('editorPreviewFrame').classList.add('hasTransform');
}
function editorCommitPreviewTransform(){
  const d=previewTransformDrag;if(!d)return;const c=app.editorFindClip(d.id);if(!c)return;const snap=app.editorSnapshot();c.transform={...c.transform,...d.working};state.editor.dirty=true;app.editorCommit(snap);app.editorApplyVideoTransform();app.editorRender();app.editorScheduleRecovery();
}
function editorPreviewTransformPointerDown(e){
  const box=document.getElementById('editorTransformBox');if(!box||box.classList.contains('hidden')||e.button!==0)return;
  const c=app.editorFindClip(state.editor.selectedId);if(!c||c.type!=='video')return;
  const rotate=e.target.closest('[data-transform-rotate]');const handle=e.target.closest('[data-transform-handle]');
  const videoTarget=document.getElementById('editorVideo');
  if(!rotate&&!handle&&!box.contains(e.target)&&e.target!==videoTarget)return;
  e.preventDefault();e.stopPropagation();
  const br=box.getBoundingClientRect(),centerX=br.left+br.width/2,centerY=br.top+br.height/2,t=c.transform||{x:0,y:0,scale:1,rotation:0};
  previewTransformDrag={id:c.id,startX:e.clientX,startY:e.clientY,startAngle:Math.atan2(e.clientY-centerY,e.clientX-centerX),baseRotation:Number(t.rotation||0),baseScale:Number(t.scale||1),baseX:Number(t.x||0),baseY:Number(t.y||0),kind:rotate?'rotate':handle?'resize':'move',handle:handle?.dataset.transformHandle||'',working:{...t},snapshot:app.editorSnapshot(),startW:br.width,startH:br.height,centerX,centerY};
}
document.getElementById('editorPreviewFrame')?.addEventListener('pointerdown',editorPreviewTransformPointerDown,{passive:false});
document.addEventListener('pointermove',e=>{const d=previewTransformDrag;if(!d)return;const c=app.editorFindClip(d.id);if(!c)return;const frame=document.getElementById('editorPreviewFrame'),fr=frame.getBoundingClientRect();
  if(d.kind==='move'){d.working.x=Math.max(-100,Math.min(100,d.baseX+((e.clientX-d.startX)/Math.max(fr.width,1))*100));d.working.y=Math.max(-100,Math.min(100,d.baseY+((e.clientY-d.startY)/Math.max(fr.height,1))*100));}
  else if(d.kind==='rotate'){const angle=Math.atan2(e.clientY-d.centerY,e.clientX-d.centerX);d.working.rotation=Math.max(-180,Math.min(180,d.baseRotation+(angle-d.startAngle)*180/Math.PI));}
  else {const dx=e.clientX-d.startX,dy=e.clientY-d.startY;let delta=0;if(d.handle.includes('e'))delta=dx;else if(d.handle.includes('w'))delta=-dx;else if(d.handle.includes('s'))delta=Math.max(delta,dy);else if(d.handle.includes('n'))delta=Math.max(delta,-dy);else delta=Math.max(Math.abs(dx),Math.abs(dy))*(dx+dy>=0?1:-1);const scale=Math.max(.25,Math.min(2.5,d.baseScale+delta/Math.max(140,Math.min(d.startW,d.startH))));d.working.scale=scale;}
  c.transform={...d.working};app.editorApplyVideoTransform();editorRenderTransformBox();
},{passive:false});
document.addEventListener('pointerup',()=>{if(!previewTransformDrag)return;const d=previewTransformDrag;previewTransformDrag=null;const c=app.editorFindClip(d.id);if(!c)return;c.transform={...d.working};state.editor.dirty=true;app.editorCommit(d.snapshot);app.editorScheduleRecovery();app.editorRender();editorRenderTransformBox();});
document.addEventListener('pointercancel',()=>{previewTransformDrag=null;app.editorRender();editorRenderTransformBox()});

// Keep the preview transform overlay in sync after media/selection/render changes.
const _origRender=app.editorRender;
app.editorRender=function(){_origRender.apply(app,arguments);requestAnimationFrame(editorRenderTransformBox)};
const _origApply=app.editorApplyVideoTransform;
app.editorApplyVideoTransform=function(){_origApply.apply(app,arguments);requestAnimationFrame(editorRenderTransformBox)};


/* ================================================================
   VidKit Section 1.5 — editor interaction + missing core features
   ================================================================ */
(()=>{
  // Proxy keeps this upgrade attached to whichever editor-state object VidKit is
  // currently using (New/Open/Recovery replace state.editor wholesale).
  const E=new Proxy({}, {get(_t,key){return state.editor?.[key]}, set(_t,key,value){if(state.editor)state.editor[key]=value;return true}, has(_t,key){return !!state.editor&&key in state.editor}});
  const previewCache=new Map();
  const previewPromises=new Map();
  let previewVisualSig='';
  let previewTextSig='';
  let previewAudioSig='';
  let transformDrag=null;
  let timelineDrag=null;

  const clipFamily=c=>c?.type==='audio'?'audio':c?.type==='text'?'text':'video';
  const accepts=(track,c)=>!!track && clipFamily(c)===track.type;
  const allVisuals=()=>E.clips.filter(c=>(c.type==='video'||c.type==='image')&&!c.missing&&c.path);
  const activeAt=(c,t)=>t>=Number(c.start||0)-.0001 && t<Number(c.start||0)+Number(c.duration||0)-.0001;
  const activeVisuals=()=>allVisuals().filter(c=>activeAt(c,E.playhead)).sort((a,b)=>{const ai=E.tracks.findIndex(t=>t.id===a.trackId),bi=E.tracks.findIndex(t=>t.id===b.trackId);return (bi<0?999:bi)-(ai<0?999:ai)||E.clips.indexOf(a)-E.clips.indexOf(b)});
  const activeAudio=()=>E.clips.filter(c=>c.type==='audio'&&!c.missing&&c.path&&activeAt(c,E.playhead));
  const safeNum=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  let googleFontsLoaded=false;
  app.editorEnsureGoogleFonts=function(){if(googleFontsLoaded||document.getElementById('vidkitGoogleFonts'))return;googleFontsLoaded=true;const l=document.createElement('link');l.id='vidkitGoogleFonts';l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Montserrat:wght@500;600;700;800&family=Oswald:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&family=Poppins:wght@400;500;600;700&family=Roboto:wght@400;500;700&display=swap';document.head.appendChild(l);};

  function ensurePreviewPath(path,rerender=true){
    const p=String(path||''); if(!p||previewCache.has(p))return previewCache.get(p)||null;
    if(previewPromises.has(p))return null;
    const promise=api.media_url(p).then(r=>{
      const url=r?.ok?String(r.url||''):'';
      previewCache.set(p,url);previewPromises.delete(p);
      // Attach the resolved source to mounted nodes: don't tear down other
      // video elements just because one local path finished resolving.
      if(url){
        document.querySelectorAll('#editorPreviewLayers .previewLayer').forEach(el=>{
          if(String(el.dataset.path||'')!==p || el.dataset.resolvedUrl===url)return;
          el.dataset.resolvedUrl=url;
          if(el.tagName==='VIDEO'&&el.dataset.poster){try{el.poster=el.dataset.poster}catch(_e){}}
          el.src=url;
          el.classList.remove('hiddenLayer');
          if(el.tagName==='VIDEO')el.preload=el.dataset.previewActive==='true'?'auto':'metadata';
          try{el.load()}catch(_e){}
        });
      }else{
        const active=E.clips.some(c=>String(c.path||'')===p&&!c.missing&&activeAt(c,E.playhead));
        if(active){
          const loading=document.getElementById('editorPreviewLoading');loading?.classList.remove('show');
          const warning=document.getElementById('editorPreviewWarning');
          if(warning){warning.textContent=String(r?.error||'VidKit could not open this media file for preview. Check that it still exists and try reopening it.');warning.classList.add('show')}
        }
      }
      if(rerender)syncPreview(false,false);
    }).catch(err=>{
      previewPromises.delete(p);previewCache.set(p,'');
      const active=E.clips.some(c=>String(c.path||'')===p&&!c.missing&&activeAt(c,E.playhead));
      if(active){
        document.getElementById('editorPreviewLoading')?.classList.remove('show');
        const warning=document.getElementById('editorPreviewWarning');
        if(warning){warning.textContent='VidKit could not open this media file: '+String(err?.message||'local media request failed');warning.classList.add('show')}
      }
    });
    previewPromises.set(p,promise); return null;
  }

  function layerTransform(c){
    const t=c.transform||{x:0,y:0,scale:1,rotation:0};
    return `translate(${safeNum(t.x)}%,${safeNum(t.y)}%) scale(${Math.max(.1,Math.min(5,safeNum(t.scale,1)) )}) rotate(${safeNum(t.rotation)}deg)`;
  }

  function buildVisualLayer(c,trackIndex){
    const layers=document.getElementById('editorPreviewLayers');if(!layers)return null;
    const el=document.createElement(c.type==='image'?'img':'video');
    el.className='previewLayer';el.dataset.previewClipId=String(c.id);el.dataset.path=String(c.path||'');el.dataset.previewActive='false';el.playsInline=true;
    if(c.type==='image'){
      el.alt=c.name||'Image overlay';el.decoding='async';
      el.style.objectFit='contain';
    }else{
      // Keep a source and decoded frame around across timeline scrubbing.
      el.preload='auto';el.muted=false;el.defaultMuted=false;el.volume=Math.max(0,Math.min(1,safeNum(c.volume,1)));
      const poster=c.thumb||c.thumbnailData||c.thumbnail_data||'';
      if(poster){el.dataset.poster=poster;el.poster=poster;}
    }
    el.style.display='none';el.style.visibility='hidden';
    el.style.zIndex=String(c.type==='text'?200:20+(E.tracks.length-Math.max(0,trackIndex)));
    el.style.transition='none';el.style.transform=layerTransform(c);el.style.opacity='1';
    const path=String(c.path||''),url=previewCache.get(path)||ensurePreviewPath(path,false);
    if(url){el.dataset.resolvedUrl=url;el.src=url;}
    else if(path)el.classList.add('hiddenLayer');
    if(el.tagName==='VIDEO'){
      el.addEventListener('loadedmetadata',()=>{
        const current=app.editorFindClip(el.dataset.previewClipId);if(!current)return;
        if(activeAt(current,E.playhead)){
          const target=Math.max(0,safeNum(current.sourceStart)+Math.max(0,E.playhead-safeNum(current.start)));
          try{el.currentTime=Math.max(0,Math.min(Number.isFinite(el.duration)?el.duration:target,target))}catch(_e){}
          if(E.playing&&el.dataset.previewActive==='true')el.play().catch(()=>{});
        }
        requestAnimationFrame(()=>updateTransformBox());
      });
      el.addEventListener('loadeddata',()=>{
        el.classList.remove('hiddenLayer');
        requestAnimationFrame(()=>updateTransformBox());
      });
      el.addEventListener('canplay',()=>{
        if(el.dataset.previewActive==='true'&&E.playing&&el.paused)el.play().catch(()=>{});
      });
    }else{
      el.addEventListener('load',()=>{
        el.classList.remove('hiddenLayer');
        requestAnimationFrame(()=>updateTransformBox());
      });
    }
    el.addEventListener('error',()=>{el.classList.add('mediaLoadError');});
    layers.appendChild(el);return el;
  }

  function buildTextLayers(){
    const layers=document.getElementById('editorPreviewLayers');if(!layers)return;
    const texts=E.clips.filter(c=>c.type==='text');
    texts.sort((a,b)=>{const ai=E.tracks.findIndex(t=>t.id===a.trackId),bi=E.tracks.findIndex(t=>t.id===b.trackId);return ai-bi||E.clips.indexOf(a)-E.clips.indexOf(b)});
    texts.forEach((c,n)=>{
      const el=document.createElement('div');el.className='previewLayer previewTextLayer';
      el.dataset.previewClipId=String(c.id);el.dataset.previewActive='false';el.dataset.path='';
      el.style.display='none';el.style.visibility='hidden';el.style.zIndex=String(200+n);
      el.style.transform=layerTransform(c);el.style.fontFamily=c.fontFamily||'Inter, Fira, sans-serif';
      el.style.fontSize=Math.max(8,Math.min(180,safeNum(c.fontSize,42)))+'px';
      el.style.color=c.color||'#ffffff';el.style.opacity=Math.max(.05,Math.min(1,safeNum(c.opacity,1)));
      el.textContent=c.text||'Text';layers.appendChild(el);
    });
  }

  async function syncPreview(playing=E.playing,force=false){
    const layers=document.getElementById('editorPreviewLayers'),audioLayers=document.getElementById('editorPreviewAudioLayers'),black=document.getElementById('editorPreviewBlack'),empty=document.getElementById('editorPreviewEmpty');
    if(!layers)return;
    const visuals=allVisuals().slice().sort((a,b)=>{
      const ai=E.tracks.findIndex(t=>t.id===a.trackId),bi=E.tracks.findIndex(t=>t.id===b.trackId);
      return (bi<0?999:bi)-(ai<0?999:ai)||E.clips.indexOf(a)-E.clips.indexOf(b);
    });
    const texts=E.clips.filter(c=>c.type==='text');
    const audios=activeAudio();
    // Start/duration/transform changes do not require rebuilding media nodes.
    // Keep media nodes stable: text edits must never force video decoders to reload.
    const visualSig=visuals.map(c=>[c.id,c.type,String(c.path||'')].join(':')).join('|');
    const textSig=texts.map(c=>[c.id,c.trackId].join(':')).join('|');
    const audioSig=audios.map(c=>c.id+':'+String(c.path||'')).join('|');
    if(visualSig!==previewVisualSig){
      layers.querySelectorAll('video.previewLayer,img.previewLayer').forEach(el=>el.remove());
      visuals.forEach(c=>buildVisualLayer(c,E.tracks.findIndex(t=>t.id===c.trackId)));
      previewVisualSig=visualSig;
    }
    if(textSig!==previewTextSig){
      layers.querySelectorAll('.previewTextLayer').forEach(el=>el.remove());
      buildTextLayers();previewTextSig=textSig;
    }
    // Audio-only clips keep the existing active-set behavior; visual elements
    // are kept mounted because replacing video nodes caused black preview gaps.
    if(audioLayers&&audioSig!==previewAudioSig){
      audioLayers.innerHTML='';
      for(const c of audios){
        const a=document.createElement('audio');a.dataset.audioClipId=c.id;a.preload='auto';
        a.volume=Math.max(0,Math.min(1,safeNum(c.volume,1)));
        const url=previewCache.get(String(c.path||''))||ensurePreviewPath(c.path,false);if(url)a.src=url;
        a.addEventListener('loadedmetadata',()=>{
          const current=app.editorFindClip(c.id);if(!current)return;
          try{a.currentTime=Math.max(0,safeNum(current.sourceStart)+Math.max(0,E.playhead-safeNum(current.start)))}catch(_e){}
          if(E.playing&&activeAt(current,E.playhead))a.play().catch(()=>{});
        });
        if(playing&&url)a.play().catch(()=>{});audioLayers.appendChild(a);
      }
      previewAudioSig=audioSig;
    }
    const activeVisualSet=activeVisuals(),activeTextSet=texts.filter(c=>activeAt(c,E.playhead));
    const hasVisual=activeVisualSet.length>0||activeTextSet.length>0;
    if(black)black.classList.toggle('show',!hasVisual&&E.clips.length>0);
    if(empty)empty.style.display=E.clips.length?'none':'grid';
    const now=Number(E.playhead)||0;
    for(const el of [...layers.querySelectorAll('.previewLayer')]){
      const c=app.editorFindClip(el.dataset.previewClipId);if(!c)continue;
      const isActive=activeAt(c,now)&&!c.missing&&(c.type==='text'||!!c.path);
      el.dataset.previewActive=isActive?'true':'false';
      el.style.display=isActive?'block':'none';el.style.visibility=isActive?'visible':'hidden';
      el.style.transition='none';el.style.transform=layerTransform(c);
      const trackIndex=E.tracks.findIndex(t=>t.id===c.trackId);
      el.style.zIndex=String(c.type==='text'?200+Math.max(0,trackIndex):20+(E.tracks.length-Math.max(0,trackIndex)));
      if(el.tagName==='VIDEO'){
        el.muted=false;el.defaultMuted=false;el.volume=Math.max(0,Math.min(1,safeNum(c.volume,1)));el.playsInline=true;
        const target=Math.max(0,safeNum(c.sourceStart)+Math.max(0,now-safeNum(c.start)));
        // Warm up the next clip shortly before its start to avoid decoder gaps.
        const untilStart=safeNum(c.start)-now;
        if(isActive||(!c.missing&&untilStart>=0&&untilStart<5)){
          if(el.preload!=='auto'){
            // Changing preload is enough for a mounted local media URL. Calling load()
            // here resets the decoder/currentTime and causes avoidable black flashes.
            el.preload='auto';
          }
        }else if(el.preload!=='metadata')el.preload='metadata';
        if(isActive){
          if(el.readyState>=1&&Number.isFinite(el.duration)&&Math.abs((el.currentTime||0)-target)>(playing?.45:.04)){
            try{el.currentTime=Math.max(0,Math.min(el.duration,target))}catch(_e){}
          }
          if(playing&&el.paused&&el.readyState>=2)el.play().catch(()=>{});
          if(!playing&&!el.paused)el.pause();
        }else if(!el.paused)el.pause();
      }else if(el.tagName==='IMG'){
        el.alt=c.name||'Image overlay';el.style.objectFit='contain';
      }else if(el.tagName==='DIV'){
        el.style.fontFamily=c.fontFamily||'Inter,Fira,sans-serif';
        el.style.fontSize=Math.max(8,Math.min(180,safeNum(c.fontSize,42)))+'px';
        el.style.color=c.color||'#fff';el.style.opacity=Math.max(.05,Math.min(1,safeNum(c.opacity,1)));
        if(el.textContent!==(c.text||'Text'))el.textContent=c.text||'Text';
      }
    }
    audioLayers?.querySelectorAll('audio').forEach(el=>{
      const c=app.editorFindClip(el.dataset.audioClipId);if(!c)return;
      el.volume=Math.max(0,Math.min(1,safeNum(c.volume,1)));
      const target=safeNum(c.sourceStart)+Math.max(0,now-safeNum(c.start));
      if(Number.isFinite(el.duration)&&Math.abs((el.currentTime||0)-target)>.25){try{el.currentTime=Math.max(0,Math.min(el.duration,target))}catch(_e){}}
      if(playing&&activeAt(c,now)&&el.paused)el.play().catch(()=>{});
      if((!playing||!activeAt(c,now))&&!el.paused)el.pause();
    });
    document.getElementById('editorPreviewWarning')?.classList.remove('show');
    updateTransformBox();
  }

  function activeSelectedVisual(){const c=app.editorFindClip(E.selectedId);return c&&(c.type==='video'||c.type==='image')&&!c.missing&&activeAt(c,E.playhead)?c:null}

  app.editorClipAtTime=function(time,type){
    const hits=E.clips.filter(c=>{const fam=clipFamily(c);return (!type||fam===type||c.type===type) && activeAt(c,time)});
    hits.sort((a,b)=>{const ai=E.tracks.findIndex(t=>t.id===a.trackId),bi=E.tracks.findIndex(t=>t.id===b.trackId);return (ai<0?999:ai)-(bi<0?999:bi)||E.clips.indexOf(b)-E.clips.indexOf(a)});
    return hits[0]||null;
  };

  app.editorSelect=function(id){const c=app.editorFindClip(id);if(!c)return;E.selectedId=id;const s=safeNum(c.start),e=s+safeNum(c.duration);if(E.playhead<s||E.playhead>=e)E.playhead=s;app.editorRender();syncPreview(E.playing,false)};

  app.editorClearPreview=function(){const layers=document.getElementById('editorPreviewLayers'),audio=document.getElementById('editorPreviewAudioLayers');if(layers)layers.innerHTML='';if(audio)audio.innerHTML='';previewVisualSig='';previewTextSig='';previewAudioSig='';const b=document.getElementById('editorPreviewBlack');if(b)b.classList.remove('show');const empty=document.getElementById('editorPreviewEmpty');if(empty)empty.style.display='grid';E.playing=false;app.editorUpdatePlayButton();document.getElementById('editorPreviewWarning')?.classList.remove('show')};

  app.editorPrepareSelected=async function(){await syncPreview(false,true)};
  app.editorSyncPlayback=async function(force=false){await syncPreview(E.playing,!!force)};
  app.editorTogglePlay=function(){
    if(!E.clips.some(c=>c.type==='video'||c.type==='image')){app.editorToast('Add a video first.');return}
    E.playing=!E.playing;if(E.playing){if(E.playhead>=app.editorDuration()-.01)E.playhead=0;E.lastTick=performance.now();syncPreview(true,true);app.editorTick()}else{syncPreview(false,false);app.editorUpdatePlayButton()}
  };
  app.editorUpdatePlayButton=function(){const b=document.getElementById('editorPlay'),img=document.getElementById('editorPlayIcon'),txt=document.getElementById('editorPlayText');if(!b)return;b.title=E.playing?'Pause preview':'Play preview';if(img)img.src=E.playing?'assets/icons/processing/pause.svg':'assets/icons/processing/play.svg';if(txt)txt.textContent=E.playing?'Pause':'Play'};
  app.editorTick=function(){if(!E.playing)return;const now=performance.now(),dt=Math.max(0,Math.min(.1,(now-(E.lastTick||now))/1000));E.lastTick=now;E.playhead+=dt;const total=app.editorDuration();if(E.playhead>=total-.01){E.playhead=total;E.playing=false;syncPreview(false,true);app.editorRender();app.editorUpdatePlayButton();return}if(E.focusTimeline&&(E.playhead>E.viewEnd-8||E.playhead<E.viewStart+8))app.editorRender();syncPreview(true,false);app.editorRenderTimeOnly();E.raf=requestAnimationFrame(()=>app.editorTick())};
  app.editorSetTimelineTime=async function(time){const total=app.editorDuration();E.playhead=Math.max(0,Math.min(safeNum(time),total));const c=app.editorClipAtTime(E.playhead,'video')||app.editorClipAtTime(E.playhead,'audio')||app.editorClipAtTime(E.playhead,'text');if(c&&c.id!==E.selectedId){E.selectedId=c.id;app.editorRender()}await syncPreview(E.playing,false);app.editorRenderTimeOnly()};
  app.editorSetVolume=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c)return;c.volume=Math.max(0,Math.min(2,safeNum(value,1)));E.dirty=true;const row=document.querySelector(`.audioControl[data-clip-id="${escAttr(c.id)}"]`),v=row?.querySelector('.audioValue');if(v)v.textContent=Math.round(c.volume*100)+'%';syncPreview(E.playing,false);app.editorScheduleRecovery()};
  app.editorToggleTransition=function(id){const c=app.editorFindClip(id||E.selectedId);if(!c||!(c.type==='video'||c.type==='image'||c.type==='audio'))return;const snap=app.editorSnapshot();const on=c.transition!=='fade';c.transition=on?'fade':'none';if(on){c.fadeIn=Math.min(.45,Math.max(.2,safeNum(c.fadeIn,.35)));c.fadeOut=Math.min(.45,Math.max(.2,safeNum(c.fadeOut,.35)))}else{c.fadeIn=0;c.fadeOut=0}E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery()};
  app.editorSetText=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c||c.type!=='text')return;c.text=String(value||'');c.name=c.text||'Text';E.dirty=true;document.querySelectorAll('.timelineClipName').forEach(el=>{const clip=el.closest('.timelineClip');if(clip?.dataset.clipId===c.id)el.textContent=c.name});const layer=document.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer)layer.textContent=c.text||'Text';const title=document.getElementById('editorInspectorTitle');if(title&&E.selectedId===c.id)title.textContent=c.name;app.editorScheduleRecovery()};
  app.editorSetTextFont=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c||c.type!=='text')return;c.fontFamily=String(value||'Inter, sans-serif');E.dirty=true;const layer=document.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer)layer.style.fontFamily=c.fontFamily;app.editorScheduleRecovery()};
  app.editorSetTextSize=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c||c.type!=='text')return;c.fontSize=Math.max(8,Math.min(180,safeNum(value,42)));E.dirty=true;const layer=document.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer)layer.style.fontSize=c.fontSize+'px';const host=document.querySelector(`.textSizeRow[data-clip-id="${escAttr(c.id)}"] b`);if(host)host.textContent=Math.round(c.fontSize)+'px';app.editorScheduleRecovery()};
  app.editorSetTextOpacity=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c||c.type!=='text')return;c.opacity=Math.max(.05,Math.min(1,safeNum(value,1)));E.dirty=true;const layer=document.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer)layer.style.opacity=c.opacity;const host=document.querySelector(`.textOpacityRow[data-clip-id="${escAttr(c.id)}"] b`);if(host)host.textContent=Math.round(c.opacity*100)+'%';app.editorScheduleRecovery()};
  app.editorSetTextColor=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c||c.type!=='text')return;c.color=String(value||'#ffffff');E.dirty=true;const layer=document.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer)layer.style.color=c.color;app.editorScheduleRecovery()};
  app.editorSetTextPosition=function(id,axis,value){const c=app.editorFindClip(id||E.selectedId);if(!c||c.type!=='text')return;c.transform=c.transform||{x:0,y:0,scale:1,rotation:0};c.transform[axis]=Math.max(-100,Math.min(100,safeNum(value)));E.dirty=true;const layer=document.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer)layer.style.transform=layerTransform(c);app.editorScheduleRecovery()};

  app.editorAddText=function(){
    app.editorEnsureGoogleFonts();
    let track=E.tracks.find(t=>t.type==='text');if(!track)track=app.editorAddTrack('text',true);if(!track)return;
    const snap=app.editorSnapshot(),id='txt_'+Date.now()+'_'+Math.random().toString(36).slice(2,7);const start=Math.max(0,E.playhead);const c={id,name:'Text',type:'text',text:'Your text',duration:5,start,sourceStart:0,sourceDuration:5,trackId:track.id,missing:false,fontFamily:'Inter, Fira, sans-serif',fontSize:42,opacity:1,color:'#ffffff',volume:1,transform:{x:0,y:0,scale:1,rotation:0}};E.clips.push(c);E.selectedId=id;E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();syncPreview(false,true);app.editorToast('Text added.');};

  app.editorAddImage=async function(){
    if(E.backgroundExport){app.editorToast('Finish the current export before adding new media.');return}
    const files=await api.pick_image();if(!files?.length)return;let track=E.tracks.find(t=>t.type==='video');if(!track)track=app.editorAddTrack('video',true);const snap=app.editorSnapshot();let cursor=Math.max(0,E.playhead),last=null,added=0;
    for(const f of files){const id='img_'+Date.now()+'_'+Math.random().toString(36).slice(2,7),duration=5;cursor=app.editorFindFreeStart(track.id,cursor,duration);E.clips.push({id,path:f,name:PathName(f),type:'image',duration,start:cursor,sourceStart:0,sourceDuration:duration,trackId:track.id,missing:false,fadeIn:0,fadeOut:0,transition:'none',transform:{x:0,y:0,scale:1,rotation:0},volume:1});cursor+=duration;last=id;added++}
    if(!added)return;E.selectedId=last;E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();app.editorToast(added+' image'+(added===1?'':'s')+' added.');syncPreview(false,true);
  };

  app.editorReplaceSelected=async function(){
    const c=app.editorFindClip(E.selectedId);if(!c)return;
    let files=[];if(c.type==='video')files=await api.pick_videos();else if(c.type==='audio')files=await api.pick_audio();else if(c.type==='image')files=await api.pick_image();else return;
    if(!files?.length)return;const f=files[0];let info=null;
    if(c.type==='video')info=await api.inspect(f);else if(c.type==='audio')info=await api.inspect_audio(f);
    if((c.type==='video'&&!info?.ok)||(c.type==='audio'&&!info?.ok))return app.editorToast('That media could not be read.');
    const snap=app.editorSnapshot(),oldDuration=safeNum(c.duration,5),newDuration=c.type==='video'||c.type==='audio'?Math.max(.1,Math.min(oldDuration||safeNum(info.duration,oldDuration),safeNum(info.duration,oldDuration))):oldDuration;c.path=f;c.name=PathName(f);c.missing=false;c.sourceStart=0;c.sourceDuration=safeNum(info?.duration,oldDuration);c.duration=Math.min(oldDuration||c.sourceDuration,c.sourceDuration||oldDuration);if(c.type==='video'){c.width=info?.width||c.width||0;c.height=info?.height||c.height||0;c.codec=info?.video_codec||c.codec||'Unknown';c.hasAudio=!!info?.has_audio}if(c.type==='audio')c.audioCodec=info?.audio_codec||c.audioCodec||'Unknown';E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();syncPreview(false,true);app.editorLoadWaveforms();app.editorToast('Clip replaced.');
  };

  app.editorDuplicateSelected=function(){const c=app.editorFindClip(E.selectedId);if(!c)return;const track=E.tracks.find(t=>t.id===c.trackId);if(!track)return;const snap=app.editorSnapshot(),id=c.id+'_copy_'+Date.now(),copy=JSON.parse(JSON.stringify(c));copy.id=id;copy.name=copy.name.replace(/(\.[^.]+)?$/,' — copy$1');copy.start=app.editorFindFreeStart(track.id,safeNum(c.start)+safeNum(c.duration),safeNum(c.duration),c.id);E.clips.push(copy);E.selectedId=id;E.playhead=copy.start;E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();syncPreview(false,true)};

  app.editorRenderInspector=function(c){
    const title=document.getElementById('editorInspectorTitle'),body=document.getElementById('editorInspectorBody'),label=document.getElementById('editorSelectionLabel');
    if(!c){title.textContent='Nothing selected';label.classList.remove('show');label.textContent='No clip selected';body.innerHTML='<div class="inspectorEmpty"><div class="inspectorEmptyIcon">●</div><b>Select a clip</b><span>Click a clip on the timeline to edit it. VidKit keeps advanced controls out of the way until you need them.</span></div>';return}
    title.textContent=c.name;label.textContent=c.name;label.classList.add('show');
    const end=safeNum(c.start)+safeNum(c.duration), family=clipFamily(c), fadeOn=c.transition==='fade'||safeNum(c.fadeIn)>0||safeNum(c.fadeOut)>0;
    let html=`<div class="inspectorSection"><div class="inspectorSectionTitle">Edit</div><div class="quickEditGrid"><button class="quickEditBtn primaryQuick" onclick="app.editorTrimStart()">Trim start <span class="shortcut">Q</span></button><button class="quickEditBtn primaryQuick" onclick="app.editorTrimEnd()">Trim end <span class="shortcut">W</span></button><button class="quickEditBtn" onclick="app.editorSplit()">Split here <span class="shortcut">Ctrl+B</span></button><button class="quickEditBtn dangerQuick" onclick="app.editorRemoveSelected()">Delete</button></div><div class="editorToolsRow"><button class="quickEditBtn secondaryQuick" onclick="app.editorReplaceSelected()">Replace clip</button><button class="quickEditBtn secondaryQuick" onclick="app.editorDuplicateSelected()">Duplicate</button></div></div>`;
    html+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Timing</div><div class="clipTiming"><div class="timeCard"><span>Starts</span><b>${fmt(c.start)}</b></div><div class="timeCard"><span>Ends</span><b>${fmt(end)}</b></div></div></div>`;
    if(c.type==='video'||c.type==='image'){
      html+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Audio</div>${c.type==='video'&&c.hasAudio?`<div class="audioControl" data-clip-id="${escAttr(c.id)}"><span>Volume</span><input type="range" min="0" max="2" step="0.01" value="${safeNum(c.volume,1)}" oninput="app.editorSetVolume('${escAttr(c.id)}',this.value)"><b class="audioValue">${Math.round(safeNum(c.volume,1)*100)}%</b></div>`:'<div class="cardHint">No audio is carried by this video.</div>'}</div>`;
      html+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Transition</div><button class="quickEditBtn ${fadeOn?'primaryQuick':''}" style="width:100%" onclick="app.editorToggleTransition('${escAttr(c.id)}')">${fadeOn?'✓ Fade in / out':'Add a gentle fade'}</button></div>`;
      html+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Transform</div><div class="cardHint transformHint">Drag the 8 handles on the preview to resize. The opposite handle stays anchored. Drag the center to move and ↻ to rotate.</div><button class="ghost transformReset" onclick="app.editorResetTransform()">Reset transform</button></div>`;
    } else if(c.type==='audio'){
      html+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Audio</div><div class="audioControl" data-clip-id="${escAttr(c.id)}"><span>Volume</span><input type="range" min="0" max="2" step="0.01" value="${safeNum(c.volume,1)}" oninput="app.editorSetVolume('${escAttr(c.id)}',this.value)"><b class="audioValue">${Math.round(safeNum(c.volume,1)*100)}%</b></div><button class="quickEditBtn ${fadeOn?'primaryQuick':''}" style="width:100%;margin-top:8px" onclick="app.editorToggleTransition('${escAttr(c.id)}')">${fadeOn?'✓ Fade in / out':'Add fade in / out'}</button></div>`;
    } else if(c.type==='text'){
      html+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Text</div><div class="textEditor"><input type="text" value="${escAttr(c.text||'')}" oninput="app.editorSetText('${escAttr(c.id)}',this.value)" placeholder="Type your text"><select onchange="app.editorSetTextFont('${escAttr(c.id)}',this.value)"><option value="Inter, Fira, sans-serif" ${String(c.fontFamily||'').startsWith('Inter')?'selected':''}>Inter</option><option value="Poppins, Fira, sans-serif" ${String(c.fontFamily||'').startsWith('Poppins')?'selected':''}>Poppins</option><option value="Montserrat, Fira, sans-serif" ${String(c.fontFamily||'').startsWith('Montserrat')?'selected':''}>Montserrat</option><option value="Oswald, Fira, sans-serif" ${String(c.fontFamily||'').startsWith('Oswald')?'selected':''}>Oswald</option><option value="Roboto, Fira, sans-serif" ${String(c.fontFamily||'').startsWith('Roboto')?'selected':''}>Roboto</option><option value="Playfair Display, Fira, serif" ${String(c.fontFamily||'').startsWith('Playfair')?'selected':''}>Playfair Display</option></select><div class="audioControl textSizeRow" data-clip-id="${escAttr(c.id)}"><span>Size</span><input type="range" min="8" max="180" step="1" value="${safeNum(c.fontSize,42)}" oninput="app.editorSetTextSize('${escAttr(c.id)}',this.value)"><b>${Math.round(safeNum(c.fontSize,42))}px</b></div><div class="audioControl textOpacityRow" data-clip-id="${escAttr(c.id)}"><span>Opacity</span><input type="range" min="0.05" max="1" step="0.01" value="${safeNum(c.opacity,1)}" oninput="app.editorSetTextOpacity('${escAttr(c.id)}',this.value)"><b>${Math.round(safeNum(c.opacity,1)*100)}%</b></div><div class="textEditorGrid"><label>Color<input type="color" value="${escAttr(c.color||'#ffffff')}" onchange="app.editorSetTextColor('${escAttr(c.id)}',this.value)"></label><label>Duration<input type="number" min="0.1" step="0.1" value="${safeNum(c.duration,5)}" onchange="app.editorSetClipDuration('${escAttr(c.id)}',this.value)"></label></div><div class="textEditorGrid"><label>Horizontal<input type="range" min="-100" max="100" step="1" value="${safeNum(c.transform?.x)}" oninput="app.editorSetTextPosition('${escAttr(c.id)}','x',this.value)"></label><label>Vertical<input type="range" min="-100" max="100" step="1" value="${safeNum(c.transform?.y)}" oninput="app.editorSetTextPosition('${escAttr(c.id)}','y',this.value)"></label></div></div></div>`;
    }
    if(c.missing||!c.path)html+=`<div class="inspectorSection"><div class="missingNotice">This media is missing on this computer. The project structure is preserved.</div><button class="relinkBtn" onclick="app.editorRelinkSelected()">Relink media</button></div>`;
    html+=`<div class="inspectorSection"><div class="inspectorMeta"><div class="inspectorMetaRow"><span>Length</span><b>${fmt(c.duration)}</b></div>${c.type==='video'?`<div class="inspectorMetaRow"><span>Video</span><b>${esc(c.codec||'Unknown')}</b></div><div class="inspectorMetaRow"><span>Size</span><b>${c.width&&c.height?c.width+' × '+c.height:'Unknown'}</b></div><div class="inspectorMetaRow"><span>Audio</span><b>${c.hasAudio?'Present':'None'}</b></div>`:`<div class="inspectorMetaRow"><span>Type</span><b>${esc(c.type==='audio'?'Audio':c.type==='image'?'Image':'Text layer')}</b></div>`}</div></div><div class="inspectorSection"><div class="editorKicker" style="margin-bottom:7px">SOURCE</div><div class="cardHint" title="${escAttr(c.path||'Missing source')}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.path||'Missing source')}</div>${fadeOn?`<div class="selectionPill">Fade · in ${fmt(c.fadeIn||0)} · out ${fmt(c.fadeOut||0)}</div>`:''}</div>`;
    body.innerHTML=html;
  };

  app.editorRelinkSelected=async function(){const c=app.editorFindClip(E.selectedId);if(!c)return;const f=await api.pick_media_file();if(!f)return;let info=null;if(c.type==='audio')info=await api.inspect_audio(f);else if(c.type==='video')info=await api.inspect(f);else if(c.type==='image')info=await api.inspect(f);if((c.type==='audio'||c.type==='video')&&!info?.ok){app.editorToast('That file cannot be used for this clip.');return}const snap=app.editorSnapshot();c.path=f;c.name=PathName(f);c.missing=false;c.sourceStart=0;if(info?.duration){c.sourceDuration=Number(info.duration);c.duration=Math.min(safeNum(c.duration,info.duration),Number(info.duration))}if(c.type==='video'){c.width=info.width||c.width||0;c.height=info.height||c.height||0;c.codec=info.video_codec||c.codec||'Unknown';c.hasAudio=!!info.has_audio}if(c.type==='audio')c.audioCodec=info.audio_codec||c.audioCodec||'Unknown';E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorLoadWaveforms();app.editorScheduleRecovery();syncPreview(false,true);app.editorToast('Media relinked.')};
  const _editorExportOriginal=app.editorExport;
  app.editorExport=async function(){if(E.backgroundExport){app.editorToast('An export is already running.');return}if(!E.clips.some(c=>c.type==='video'||c.type==='image')){app.editorToast('Add a video or image before exporting.');return}const missing=E.clips.filter(c=>['video','audio','image'].includes(c.type)&&(c.missing||!c.path));if(missing.length){dialog.alert(`This project has ${missing.length} missing media item${missing.length===1?'':'s'}. Relink them before exporting.`,'Missing media');return}E.projectName=(document.getElementById('editorProjectName').value||'Untitled project').trim()||'Untitled project';const out=await api.save_file(safeProjectName(E.projectName)+'_export.mp4');if(!out)return;app.showBackgroundExport();const pf=document.getElementById('editorPreviewFrame');const payload={name:E.projectName,tracks:E.tracks,clips:JSON.parse(JSON.stringify(E.clips)),playhead:E.playhead,previewWidth:pf?.clientWidth||1280,previewHeight:pf?.clientHeight||720,hardwareAcceleration:'auto'};const r=await api.export_project(JSON.stringify(payload),out);if(!r?.ok){app.hideBackgroundExport();app.editorToast(r?.error||'Export could not be started.')}};
  app.editorRelinkSelected=async function(){
    const c=app.editorFindClip(E.selectedId);if(!c)return;
    if(c.type==='text'){app.editorToast('Text layers do not need media relinking.');return;}
    let f='';
    try{f=await api.pick_media_file();}catch(err){app.editorToast('Could not open the media picker: '+String(err?.message||err));return;}
    if(!f)return;
    let info=null;
    try{
      if(c.type==='audio')info=await api.inspect_audio(f);
      else if(c.type==='video')info=await api.inspect(f);
      // Images are valid media without video metadata; do not reject them based on inspect().
      if((c.type==='audio'||c.type==='video')&&!info?.ok){app.editorToast(info?.error||'That file cannot be used for this clip.');return;}
    }catch(err){app.editorToast('Could not inspect the selected file: '+String(err?.message||err));return;}
    const previousPath=String(c.path||'');
    const snap=app.editorSnapshot();
    c.path=f;c.name=PathName(f);c.missing=false;c.sourceStart=0;
    if(info?.duration){c.sourceDuration=Number(info.duration);c.duration=Math.min(safeNum(c.duration,info.duration),Number(info.duration));}
    if(c.type==='video'){
      c.width=info.width||c.width||0;c.height=info.height||c.height||0;
      c.codec=info.video_codec||c.codec||'Unknown';c.hasAudio=!!info.has_audio;
    }
    if(c.type==='audio')c.audioCodec=info.audio_codec||c.audioCodec||'Unknown';
    if(previousPath)previewCache.delete(previousPath);
    previewCache.delete(String(f));previewPromises.delete(previousPath);previewPromises.delete(String(f));
    previewVisualSig='';previewAudioSig='';
    E.dirty=true;app.editorCommit(snap);app.editorRender();
    app.editorLoadWaveforms();app.editorScheduleRecovery();
    await syncPreview(false,true);
    app.editorToast('Media relinked: '+PathName(f));
  };
  app.editorExport=async function(){if(E.backgroundExport){app.editorToast('An export is already running.');return}if(!E.clips.some(c=>c.type==='video'||c.type==='image')){app.editorToast('Add a video or image before exporting.');return}const missing=E.clips.filter(c=>['video','audio','image'].includes(c.type)&&(c.missing||!c.path));if(missing.length){dialog.alert(`This project has ${missing.length} missing media item${missing.length===1?'':'s'}. Relink them before exporting.`,'Missing media');return}E.projectName=(document.getElementById('editorProjectName').value||'Untitled project').trim()||'Untitled project';const out=await api.save_file(safeProjectName(E.projectName)+'_export.mp4');if(!out)return;app.showBackgroundExport();const pf=document.getElementById('editorPreviewFrame');const payload={name:E.projectName,tracks:E.tracks,clips:JSON.parse(JSON.stringify(E.clips)),playhead:E.playhead,previewWidth:pf?.clientWidth||1280,previewHeight:pf?.clientHeight||720,hardwareAcceleration:'auto'};const r=await api.export_project(JSON.stringify(payload),out);if(!r?.ok){app.hideBackgroundExport();app.editorToast(r?.error||'Export could not be started.')}};
  app.editorSetClipDuration=function(id,value){const c=app.editorFindClip(id||E.selectedId);if(!c)return;const d=Math.max(.1,safeNum(value,c.duration));if(d===c.duration)return;const snap=app.editorSnapshot();c.duration=d;c.sourceDuration=Math.max(d,Math.min(safeNum(c.sourceDuration,d),d));E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();syncPreview(false,true)};

  app.editorResetTransform=function(){const c=app.editorFindClip(E.selectedId);if(!c||(c.type!=='video'&&c.type!=='image'))return;const snap=app.editorSnapshot();c.transform={x:0,y:0,scale:1,rotation:0};E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();syncPreview(E.playing,true)};
  app.editorApplyVideoTransform=function(){syncPreview(E.playing,false);};

  function ensureTransformBox(){
    let box=document.getElementById('editorTransformBox2');if(box)return box;
    const frame=document.getElementById('editorPreviewFrame');if(!frame)return null;
    box=document.createElement('div');box.id='editorTransformBox2';box.className='transformBox2 hidden';box.innerHTML='<span class="transformHandle nw" data-transform-handle="nw"></span><span class="transformHandle n" data-transform-handle="n"></span><span class="transformHandle ne" data-transform-handle="ne"></span><span class="transformHandle e" data-transform-handle="e"></span><span class="transformHandle se" data-transform-handle="se"></span><span class="transformHandle s" data-transform-handle="s"></span><span class="transformHandle sw" data-transform-handle="sw"></span><span class="transformHandle w" data-transform-handle="w"></span><span class="transformRotate" data-transform-rotate="1" title="Drag to rotate">↻</span>';frame.appendChild(box);return box;
  }

  function contentRect(c){
    const frame=document.getElementById('editorPreviewFrame');if(!frame)return null;const fr=frame.getBoundingClientRect();const ar=(safeNum(c.width,16)/Math.max(1,safeNum(c.height,9)));let w=fr.width,h=fr.height;if(ar>fr.width/fr.height){w=fr.width;h=w/Math.max(ar,.01)}else{h=fr.height;w=h*ar}return {frameW:fr.width,frameH:fr.height,x:(fr.width-w)/2,y:(fr.height-h)/2,w,h};
  }
  function updateTransformBox(){
    const box=ensureTransformBox(),c=activeSelectedVisual();if(!box)return;if(!c){box.classList.add('hidden');return}const r=contentRect(c);if(!r){box.classList.add('hidden');return}const t=c.transform||{x:0,y:0,scale:1,rotation:0};const w=r.w*Math.max(.25,safeNum(t.scale,1)),h=r.h*Math.max(.25,safeNum(t.scale,1));const x=(r.frameW-w)/2+(safeNum(t.x)/100)*r.frameW,y=(r.frameH-h)/2+(safeNum(t.y)/100)*r.frameH;box.classList.remove('hidden');box.style.left=x+'px';box.style.top=y+'px';box.style.width=w+'px';box.style.height=h+'px';box.style.transform=`rotate(${safeNum(t.rotation)}deg)`;box.setAttribute('aria-hidden','false');
  }

  function handleAnchor(handle,left,top,w,h){
    const x=handle.includes('e')?left:left+w; const y=handle.includes('s')?top:top+h;
    if(handle==='n')return {x:left+w/2,y:top+h};if(handle==='s')return {x:left+w/2,y:top};if(handle==='e')return {x:left,y:top+h/2};if(handle==='w')return {x:left+w,y:top+h/2};return {x:handle.includes('e')?left:left+w,y:handle.includes('s')?top:top+h};
  }
  function handlePoint(handle,left,top,w,h){
    return {x:handle.includes('e')?left+w:(handle.includes('w')?left:left+w/2),y:handle.includes('s')?top+h:(handle.includes('n')?top:top+h/2)};
  }
  function calcScaleFromAnchor(handle,d){
    const p0=handlePoint(handle,d.startLeft,d.startTop,d.startW,d.startH),a=handleAnchor(handle,d.startLeft,d.startTop,d.startW,d.startH);const ux=p0.x-a.x,uy=p0.y-a.y;const denom=Math.max(1,ux*ux+uy*uy);const px=d.pointerX-a.x,py=d.pointerY-a.y;let ratio=(px*ux+py*uy)/denom;let newScale=d.baseScale*ratio;return Math.max(.25,Math.min(3,newScale));
  }
  function applyResizeGeometry(c,d,pointerX,pointerY){
    const scale=calcScaleFromAnchor(d.handle,{...d,pointerX,pointerY});const w=d.baseContentW*scale,h=d.baseContentH*scale;const a=handleAnchor(d.handle,d.startLeft,d.startTop,d.startW,d.startH);let left,top;if(d.handle.includes('w'))left=a.x-w;else if(d.handle.includes('e'))left=a.x;else left=a.x-w/2;if(d.handle.includes('n'))top=a.y-h;else if(d.handle.includes('s'))top=a.y;else top=a.y-h/2;const r=d.frameRect;const cx=left+w/2,cy=top+h/2;const tx=((cx-r.width/2)/r.width)*100,ty=((cy-r.height/2)/r.height)*100;c.transform={...c.transform,scale, x:Math.max(-100,Math.min(100,tx)), y:Math.max(-100,Math.min(100,ty))};return {left,top,w,h};
  }
  document.addEventListener('pointerdown',e=>{
    const box=e.target.closest('#editorTransformBox2');if(!box||e.button!==0)return;const c=activeSelectedVisual();if(!c)return;e.preventDefault();e.stopPropagation();const r=box.getBoundingClientRect(),frame=document.getElementById('editorPreviewFrame').getBoundingClientRect(),t=c.transform||{x:0,y:0,scale:1,rotation:0};const handle=e.target.closest('[data-transform-handle]'),rot=e.target.closest('[data-transform-rotate]');transformDrag={id:c.id,kind:rot?'rotate':handle?'resize':'move',handle:handle?.dataset.transformHandle||'',startX:e.clientX,startY:e.clientY,startLeft:r.left-frame.left,startTop:r.top-frame.top,startW:r.width,startH:r.height,baseContentW:contentRect(c)?.w||r.width,baseContentH:contentRect(c)?.h||r.height,baseScale:safeNum(t.scale,1),baseX:safeNum(t.x),baseY:safeNum(t.y),baseRotation:safeNum(t.rotation),centerX:r.left+r.width/2,centerY:r.top+r.height/2,frameRect:{width:frame.width,height:frame.height},snapshot:app.editorSnapshot()};
  },{passive:false});
  document.addEventListener('pointermove',e=>{const d=transformDrag;if(!d)return;const c=app.editorFindClip(d.id);if(!c)return;const frame=document.getElementById('editorPreviewFrame');const fr=frame.getBoundingClientRect();c.transform=c.transform||{x:0,y:0,scale:1,rotation:0};if(d.kind==='move'){c.transform.x=Math.max(-100,Math.min(100,d.baseX+((e.clientX-d.startX)/Math.max(fr.width,1))*100));c.transform.y=Math.max(-100,Math.min(100,d.baseY+((e.clientY-d.startY)/Math.max(fr.height,1))*100));}else if(d.kind==='rotate'){const angle=Math.atan2(e.clientY-d.centerY,e.clientX-d.centerX);const baseAngle=Math.atan2(d.startY-d.centerY,d.startX-d.centerX);c.transform.rotation=Math.max(-180,Math.min(180,d.baseRotation+(angle-baseAngle)*180/Math.PI));}else{applyResizeGeometry(c,d,e.clientX-fr.left,e.clientY-fr.top)};const layer=document.querySelector(`.previewLayer[data-preview-clip-id="${escAttr(c.id)}"]`);if(layer){layer.style.transition='none';layer.style.transform=layerTransform(c)}updateTransformBox();},{passive:false});
  document.addEventListener('pointerup',()=>{if(!transformDrag)return;const d=transformDrag;transformDrag=null;const c=app.editorFindClip(d.id);if(!c)return;E.dirty=true;app.editorCommit(d.snapshot);app.editorScheduleRecovery();app.editorRender();syncPreview(E.playing,false)});
  document.addEventListener('pointercancel',()=>{if(!transformDrag)return;transformDrag=null;app.editorRender();syncPreview(E.playing,false)});

  function canPlace(clip,start,trackId){
    const fam=clipFamily(clip);if(fam==='text')return true;const others=E.clips.filter(o=>o.id!==clip.id&&o.trackId===trackId&&clipFamily(o)===fam);const end=start+safeNum(clip.duration);return !others.some(o=>start<safeNum(o.start)+safeNum(o.duration)-.0005&&end>safeNum(o.start)+.0005);
  }
  function localDrop(clip,desired,trackId,lastValid){
    const dur=safeNum(clip.duration,.1),others=E.clips.filter(o=>o.id!==clip.id&&o.trackId===trackId&&clipFamily(o)===clipFamily(clip));if(clipFamily(clip)==='text')return {start:Math.max(0,desired),blocked:false};
    if(canPlace(clip,desired,trackId))return {start:Math.max(0,desired),blocked:false};
    const overlaps=others.filter(o=>desired<safeNum(o.start)+safeNum(o.duration)-.001&&desired+dur>safeNum(o.start)+.001);
    const maxOverlap=Math.max(0,...overlaps.map(o=>Math.min(desired+dur,safeNum(o.start)+safeNum(o.duration))-Math.max(desired,safeNum(o.start))));
    if(maxOverlap>.5)return {start:lastValid,blocked:true};
    const candidates=[];
    for(const o of overlaps){candidates.push(Math.max(0,safeNum(o.start)-dur),Math.max(0,safeNum(o.start)+safeNum(o.duration)))}
    candidates.sort((a,b)=>Math.abs(a-desired)-Math.abs(b-desired));
    for(const x of candidates)if(canPlace(clip,x,trackId))return {start:x,blocked:false};
    return {start:lastValid,blocked:true};
  }

  // Replace the old timeline element so its earlier drag listeners cannot fight this stable interaction.
  const oldScroller=document.getElementById('editorTimelineScroller');if(oldScroller){const cloned=oldScroller.cloneNode(true);oldScroller.replaceWith(cloned)}
  const oldHeaders=document.getElementById('editorTrackHeaders');if(oldHeaders){const cloned=oldHeaders.cloneNode(true);oldHeaders.replaceWith(cloned)}

  const scroller=document.getElementById('editorTimelineScroller'),headers=document.getElementById('editorTrackHeaders');
  function scrub(e){const canvas=document.getElementById('editorTimelineCanvas');if(!canvas)return;const rect=canvas.getBoundingClientRect();const x=e.clientX-rect.left+scroller.scrollLeft;app.editorSetTimelineTime(E.viewStart+x/Math.max(E.timelinePx,.001));}
  let scrubbing=false;
  scroller?.addEventListener('pointerdown',e=>{if(e.target.closest('.timelineClip')||e.target.closest('.trackMenu2'))return;scrubbing=true;scroller.setPointerCapture?.(e.pointerId);scrub(e)},{passive:false});
  scroller?.addEventListener('pointermove',e=>{if(scrubbing)scrub(e)},{passive:false});
  ['pointerup','pointercancel'].forEach(k=>scroller?.addEventListener(k,()=>{scrubbing=false}));

  scroller?.addEventListener('pointerdown',e=>{
    const el=e.target.closest('.timelineClip');if(!el||e.button!==0)return;const c=app.editorFindClip(el.dataset.clipId);if(!c)return;e.preventDefault();e.stopPropagation();
    const fade=e.target.closest('.fadeHandle');E.selectedId=c.id;E.playhead=Math.max(safeNum(c.start),Math.min(E.playhead,safeNum(c.start)+safeNum(c.duration)));
    if(fade){timelineDrag={kind:'fade',id:c.id,which:fade.dataset.fade,startX:e.clientX,base:safeNum(fade.dataset.fade==='in'?c.fadeIn:c.fadeOut),snapshot:app.editorSnapshot(),el};el.classList.add('draggingFade');return}
    const trackIndex=E.tracks.findIndex(t=>t.id===c.trackId);timelineDrag={kind:'move',id:c.id,startX:e.clientX,startY:e.clientY,origStart:safeNum(c.start),origTrack:c.trackId,origIndex:trackIndex,previewStart:safeNum(c.start),previewTrack:c.trackId,lastValid:safeNum(c.start),moved:false,el};el.classList.add('dragging');
  },{passive:false});
  document.addEventListener('pointermove',e=>{
    const d=timelineDrag;if(!d)return;if(d.kind==='fade'){const c=app.editorFindClip(d.id);if(!c)return;const dir=d.which==='in'?1:-1,limit=Math.max(.05,safeNum(c.duration)*.45);const val=Math.max(0,Math.min(limit,d.base+((e.clientX-d.startX)/Math.max(E.timelinePx,.01))*dir));if(d.which==='in')c.fadeIn=val;else c.fadeOut=val;const face=d.el.querySelector('.clipFade.'+(d.which==='in'?'in':'out')),tm=d.el.querySelector('.fadeTime.'+(d.which==='in'?'left':'right'));if(face)face.style.width=Math.min(62,val/Math.max(safeNum(c.duration),.1)*100)+'%';if(tm)tm.textContent=val>.01?fmt(val):'';d.preview=val;return}
    const dx=e.clientX-d.startX,dy=e.clientY-d.startY;if(!d.moved&&Math.hypot(dx,dy)<4)return;d.moved=true;const c=app.editorFindClip(d.id);if(!c)return;const px=Math.max(E.timelinePx,.001);let desired=Math.max(0,d.origStart+dx/px);desired=Math.round(desired*20)/20;const rect=document.getElementById('editorTracksCanvas').getBoundingClientRect();const targetIndex=app.editorTrackAtY(e.clientY-rect.top),targetTrack=E.tracks[targetIndex],currentTrack=E.tracks[d.origIndex];let finalIndex=d.origIndex;if(accepts(targetTrack,c))finalIndex=targetIndex;const finalTrack=E.tracks[finalIndex];const res=localDrop(c,desired,finalTrack.id,d.lastValid);d.previewStart=res.start;d.previewTrack=finalTrack.id;d.blocked=res.blocked;d.invalidCrossTrack=!accepts(targetTrack,c);if(!d.invalidCrossTrack)d.lastValid=res.start;const y=app.editorTrackOffset(finalIndex)-app.editorTrackOffset(d.origIndex);d.el.style.left=((d.previewStart-E.viewStart)*px)+'px';d.el.style.top=(6+y)+'px';d.el.classList.toggle('dropBlocked',d.blocked);document.querySelectorAll('.timelineTrack').forEach(x=>x.classList.toggle('dropTarget',x.dataset.trackId===finalTrack.id));
  },{passive:false});
  document.addEventListener('pointerup',()=>{
    const d=timelineDrag;if(!d)return;timelineDrag=null;document.querySelectorAll('.timelineTrack.dropTarget').forEach(x=>x.classList.remove('dropTarget'));document.querySelectorAll('.timelineClip.dragging,.timelineClip.draggingFade').forEach(x=>x.classList.remove('dragging','draggingFade','dropBlocked'));
    const c=app.editorFindClip(d.id);if(!c)return;if(d.kind==='fade'){if(d.preview!==undefined){if(d.which==='in')c.fadeIn=d.preview;else c.fadeOut=d.preview}E.dirty=true;app.editorCommit(d.snapshot);app.editorRender();app.editorScheduleRecovery();return}if(!d.moved){app.editorSelect(d.id);return}if(d.invalidCrossTrack||d.blocked){app.editorRender();app.editorToast(d.invalidCrossTrack?'Move it to another matching track.':'That clip cannot fit there without a large overlap.');return}const snap=app.editorSnapshot();c.start=Math.max(0,d.previewStart);c.trackId=d.previewTrack;E.selectedId=c.id;E.playhead=c.start;E.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();syncPreview(false,true);app.editorToast(c.trackId!==d.origTrack?'Clip moved to another track.':'Clip moved.');
  });
  document.addEventListener('pointercancel',()=>{if(timelineDrag){timelineDrag=null;app.editorRender()}});

  // Track resizing is stateful and only re-renders from the shared drag state, so the
  // recreated header DOM cannot interrupt the gesture.
  let trackResizeDrag=null;
  headers?.addEventListener('pointerdown',e=>{const resize=e.target.closest('.trackResizeHandle');if(!resize)return;const t=E.tracks.find(x=>x.id===resize.dataset.trackResize);if(!t)return;e.preventDefault();e.stopPropagation();trackResizeDrag={id:t.id,startY:e.clientY,base:app.editorTrackHeight(t),snapshot:app.editorSnapshot()};});
  document.addEventListener('pointermove',e=>{if(!trackResizeDrag)return;const t=E.tracks.find(x=>x.id===trackResizeDrag.id);if(!t)return;t.height=Math.max(72,Math.min(260,trackResizeDrag.base+e.clientY-trackResizeDrag.startY));E.dirty=true;app.editorRender()},{passive:false});
  document.addEventListener('pointerup',()=>{if(!trackResizeDrag)return;const d=trackResizeDrag;trackResizeDrag=null;E.dirty=true;app.editorCommit(d.snapshot);app.editorScheduleRecovery();});
  document.addEventListener('pointercancel',()=>{trackResizeDrag=null});

  app.editorTrackHeight=function(track){return Math.max(72,Math.min(260,safeNum(track?.height,track?.type==='audio'?128:track?.type==='video'?110:88)))};
  app.editorDefaultTracks=function(){return[{id:'video-1',type:'video',name:'Video',height:110,thumbRatio:58},{id:'audio-1',type:'audio',name:'Audio',height:128},{id:'text-1',type:'text',name:'Text',height:88}]};
  app.editorFindFreeStart=function(trackId,desired,duration,ignoreId=null){let start=Math.max(0,safeNum(desired));const c={id:ignoreId||'__tmp__',duration};const others=E.clips.filter(o=>o.id!==ignoreId&&o.trackId===trackId&&clipFamily(o)!=='text').sort((a,b)=>safeNum(a.start)-safeNum(b.start));for(const o of others){const os=safeNum(o.start),oe=os+safeNum(o.duration);if(start+duration<=os+.001)break;if(start<oe-.001)start=oe}return start};

  app.editorRender=function(){
    const canvas=document.getElementById('editorTimelineCanvas');if(!canvas)return;if(!E.tracks.length)E.tracks=app.editorDefaultTracks();
    const shell=document.getElementById('editorTimelineShell'),headerW=132,available=Math.max(520,(shell?.clientWidth||1000)-headerW-2),total=Math.max(app.editorDuration(),.1);let viewStart=0,viewEnd=total;
    if(E.focusTimeline){let start=Math.max(0,E.playhead-60);let end=Math.min(total,start+120);if(end-start<120)start=Math.max(0,end-120);viewStart=start;viewEnd=Math.max(start+.001,end)}
    const visibleDur=Math.max(.1,viewEnd-viewStart),basePx=Math.max(.04,(available-18)/visibleDur);let px=basePx*E.timelineZoom;if(E.focusTimeline)px=Math.max(.04,(available-18)/visibleDur);
    E.viewStart=viewStart;E.viewEnd=viewEnd;E.timelinePx=px;const width=Math.max(available,Math.ceil(visibleDur*px+18));
    const totalTrackH=E.tracks.reduce((sum,t)=>sum+app.editorTrackHeight(t),0);const canvasH=30+totalTrackH;canvas.style.width=width+'px';canvas.style.height=canvasH+'px';
    const headersEl=document.getElementById('editorTrackHeaders');headersEl.style.gridTemplateRows='30px '+E.tracks.map(t=>app.editorTrackHeight(t)+'px').join(' ');headersEl.innerHTML='<div class="rulerSpacer"></div>'+E.tracks.map(t=>{const h=app.editorTrackHeight(t),mix=Math.max(35,Math.min(78,safeNum(t.thumbRatio,58)));const icon=t.type==='video'?'video/video.svg':t.type==='audio'?'core/audio.svg':'media/text.svg';return `<div class="trackLabel" data-track-id="${escAttr(t.id)}" title="${escAttr(t.name)}" style="height:${h}px"><span class="trackIcon"><img src="assets/icons/${icon}" alt=""></span><span class="trackName">${esc(t.name)}</span><span class="trackManage"><button class="trackMore" title="Track options" onclick="event.stopPropagation();app.toggleTrackManage('${escAttr(t.id)}',event)">⋯</button></span><span class="trackResizeHandle" data-track-resize="${escAttr(t.id)}" title="Drag to resize track"></span><div class="trackMenu2 hidden" data-track-id="${escAttr(t.id)}"><button onclick="app.editorMoveTrack('${escAttr(t.id)}',-1)">Move up</button><button onclick="app.editorMoveTrack('${escAttr(t.id)}',1)">Move down</button>${t.type==='video'?`<label class="trackMixControl"><span>Thumbnail / wave</span><input type="range" min="35" max="78" value="${mix}" oninput="app.editorSetTrackMix('${escAttr(t.id)}',this.value)"><b>${mix}%</b></label>`:''}<button class="delete" onclick="app.editorDeleteTrack('${escAttr(t.id)}')">Delete track</button></div></div>`}).join('');
    const ruler=document.getElementById('editorTimelineRuler');ruler.innerHTML='';const step=app.editorRulerStep(visibleDur);for(let t=0;t<=visibleDur+.001;t+=step){const tick=document.createElement('div');tick.className='rulerTick';tick.style.left=Math.min(width-1,t*px)+'px';tick.textContent=fmt(viewStart+t);ruler.appendChild(tick)}
    const tc=document.getElementById('editorTracksCanvas');tc.style.height=totalTrackH+'px';tc.innerHTML='';let y=0;
    for(const t of E.tracks){const row=document.createElement('div');row.className=`timelineTrack ${t.type}Track`;row.dataset.trackId=t.id;row.style.height=app.editorTrackHeight(t)+'px';row.style.top=y+'px';tc.appendChild(row);const clips=E.clips.filter(c=>c.trackId===t.id);if(!clips.length)row.innerHTML=`<div class="trackDropHint">${t.type==='audio'?'Drop audio here':t.type==='text'?'Add text here':'Drop video or image here'}</div>`;
      for(const c of clips){const selected=c.id===E.selectedId,left=(safeNum(c.start)-viewStart)*px,w=Math.max(.5,safeNum(c.duration)*px),mix=Math.max(35,Math.min(78,safeNum(t.thumbRatio,58))),fi=safeNum(c.fadeIn),fo=safeNum(c.fadeOut),fade=fi>0||fo>0,missing=c.missing||!c.path;const wave=(c.type==='audio'||(c.type==='video'&&c.hasAudio))?`<span class="clipWaveBg" style="top:${c.type==='video'?mix:0}%;height:${c.type==='video'?100-mix:100}%"></span><span class="clipWave" style="top:${c.type==='video'?mix:0}%;height:${c.type==='video'?100-mix:100}%">${app.editorWaveformForClip(c)}</span>`:'';const thumb=(c.type==='video'&&c.thumb)?`<span class="timelineClipThumb" style="height:${mix}%;background-image:url(${escAttr(c.thumb)})"></span>`:'';const glyph=(c.type!=='video')?`<span class="mediaGlyph"><img src="assets/icons/${c.type==='audio'?'core/audio.svg':c.type==='image'?'media/image.svg':'media/text.svg'}" alt=""></span>`:'';const clip=document.createElement('div');clip.className=`timelineClip ${c.type}Clip${selected?' selected':''}${fade?' hasFade':''}${missing?' missing':''}`;clip.dataset.clipId=c.id;clip.style.left=left+'px';clip.style.width=w+'px';clip.style.height=Math.max(54,app.editorTrackHeight(t)-12)+'px';clip.title=c.name;clip.innerHTML=`<span class="clipFace">${thumb}${glyph}<span class="timelineClipShade"></span><span class="timelineClipName">${esc(c.name||'Text')}</span><span class="timelineClipTime">${fmt(c.duration)}</span>${wave}</span><span class="clipFade in" style="width:${Math.min(62,fi/Math.max(safeNum(c.duration,.1),.1)*100)}%"></span><span class="clipFade out" style="width:${Math.min(62,fo/Math.max(safeNum(c.duration,.1),.1)*100)}%"></span><span class="fadeHandle left" data-fade="in" title="Drag to fade in"></span><span class="fadeHandle right" data-fade="out" title="Drag to fade out"></span><span class="fadeTime left">${fi?fmt(fi):''}</span><span class="fadeTime right">${fo?fmt(fo):''}</span>`;row.appendChild(clip)}y+=app.editorTrackHeight(t)}
    const ph=document.getElementById('editorPlayhead');ph.style.left=Math.min(width-1,Math.max(0,(E.playhead-viewStart)*px))+'px';ph.style.height=canvasH+'px';document.getElementById('editorCurrentTime').textContent=fmt(E.playhead);document.getElementById('editorTotalTime').textContent=fmt(app.editorDuration());document.getElementById('editorClipSummary').textContent=E.clips.length+' item'+(E.clips.length===1?'':'s')+' · '+fmt(app.editorDuration());document.getElementById('editorZoomLabel').textContent=E.focusTimeline?'±1 min':(E.timelineZoom===1?'Fit':Math.round(E.timelineZoom*100)+'%');
    const selected=app.editorFindClip(E.selectedId);app.editorRenderInspector(selected);app.editorUpdateHistoryButtons();app.editorUpdatePlayButton();updateTransformBox();
  };

  // Smooth, loudness-normalized waveforms. Every clip gets a useful amount of the available height.
  app.editorWaveformSvg=function(points){if(!Array.isArray(points)||!points.length)return '';const n=Math.min(420,points.length),raw=points.slice(0,n).map(v=>Math.max(0,Number(v)||0));const sorted=[...raw].sort((a,b)=>a-b),ref=Math.max(.0001,sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]||1);const vals=raw.map(v=>Math.max(.045,Math.min(1,v/ref)));const smooth=[];for(let i=0;i<n;i++){const a=vals[Math.max(0,i-1)],b=vals[i],c=vals[Math.min(n-1,i+1)];smooth.push((a+b*2+c)/4)};const top=smooth.map((v,i)=>[n===1?0:i/(n-1)*100,50-v*46]),bot=[...smooth].reverse().map((v,ri)=>{const i=n-1-ri;return[n===1?0:i/(n-1)*100,50+v*46]});let d=`M ${top[0][0].toFixed(2)} ${top[0][1].toFixed(2)}`;for(let i=1;i<top.length;i++){const p=top[i-1],q=top[i],mx=(p[0]+q[0])/2;d+=` Q ${mx.toFixed(2)} ${p[1].toFixed(2)} ${q[0].toFixed(2)} ${q[1].toFixed(2)}`};for(let i=0;i<bot.length;i++){const p=i?bot[i-1]:top[top.length-1],q=bot[i],mx=(p[0]+q[0])/2;d+=` Q ${mx.toFixed(2)} ${p[1].toFixed(2)} ${q[0].toFixed(2)} ${q[1].toFixed(2)}`};d+=' Z';return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="#72e7a5" fill-opacity=".82" stroke="#9af5bd" stroke-opacity=".42" stroke-width=".7" vector-effect="non-scaling-stroke"/></svg>`};
  app.editorWaveformForClip=function(c){const p=E.waveforms?.[String(c.path||'')];return p?app.editorWaveformSvg(p):'<div class="clipWaveFallback"></div>'};
  app.editorLoadWaveforms=async function(){if(E.backgroundExport||!api)return;if(!E.waveforms)E.waveforms={};const paths=[...new Set(E.clips.filter(c=>(c.type==='audio'||(c.type==='video'&&c.hasAudio))&&c.path&&!c.missing).map(c=>String(c.path)))];await Promise.all(paths.map(async p=>{if(E.waveforms[p])return;const r=await api.waveform_data(p,420);if(r?.ok)E.waveforms[p]=r.points;}));app.editorRender()};

  // Keep Save / Recovery / Export compatible with the new clip kinds.
  const oldSave=app.editorSave,oldLoad=app.editorLoad,oldRecovery=app.editorSaveRecovery;
  app.editorSave=oldSave;
  app.editorSaveRecovery=oldRecovery;
  app.editorLoadWaveforms&&app.editorLoadWaveforms();
  // Make sure the hidden track-count chip and timeline hint stay hidden after every render.
  document.getElementById('editorTrackCount')?.classList.add('hidden');
  document.getElementById('editorTimelineHint')?.classList.add('hidden');

  // Keep transform box aligned after resize.
  window.addEventListener('resize',()=>{if(document.getElementById('editor')?.classList.contains('active')){app.editorRender();syncPreview(E.playing,false)}});

  // Load optional typography only when the editor is actually used; the splash screen
  // never waits on the network.
  setTimeout(()=>app.editorEnsureGoogleFonts(),900);
  // Initial render using the upgraded engine.
  app.editorRender();
  syncPreview(false,true);
})();


/* ================================================================
   VidKit Section 1.6 — waveform fit, true transform handles,
   gentle collision pushing, alignment + editor feature polish
   ================================================================ */
(()=>{
  const root=document;
  const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const clipFam=c=>c?.type==='audio'?'audio':c?.type==='text'?'text':'video';
  const trackFor=id=>(state.editor.tracks||[]).find(t=>t.id===id);
  const accept=(track,c)=>!!track&&clipFam(c)===track.type;
  const active=(c,t)=>t>=num(c.start)-1e-4&&t<num(c.start)+num(c.duration)-1e-4;

  // The track-count chip is intentionally removed, not merely hidden.
  root.getElementById('editorTrackCount')?.remove();
  root.getElementById('editorTimelineHint')?.remove();
  root.querySelector('.timelineTip')?.remove();

  // Keep the rendered track headers and actual timeline rows mathematically identical.
  const _render16=app.editorRender;
  app.editorRender=function(){
    _render16.apply(app,arguments);
    const tracks=state.editor.tracks||[], headers=root.getElementById('editorTrackHeaders'), canvas=root.getElementById('editorTracksCanvas');
    if(!headers||!canvas)return;
    const heights=tracks.map(t=>Math.max(72,Math.min(300,num(t.height,t.type==='audio'?132:t.type==='video'?118:92))));
    const total=heights.reduce((a,b)=>a+b,0);
    headers.style.height=(30+total)+'px';
    headers.style.gridTemplateRows='30px '+heights.map(h=>h+'px').join(' ');
    headers.querySelectorAll('.trackLabel').forEach((el,i)=>{if(heights[i]!=null){el.style.height=heights[i]+'px';el.style.minHeight=heights[i]+'px';el.style.boxSizing='border-box'}});
    canvas.style.position='relative';canvas.style.height=total+'px';
    let y=0;canvas.querySelectorAll('.timelineTrack').forEach((row,i)=>{const h=heights[i]??92;row.style.position='absolute';row.style.left='0';row.style.right='0';row.style.top=y+'px';row.style.height=h+'px';y+=h});

    // Waveforms occupy the usable part of every clip and never escape its bounds.
    root.querySelectorAll('.timelineClip').forEach(el=>{
      const c=app.editorFindClip(el.dataset.clipId), t=c&&trackFor(c.trackId);
      if(!c||!t)return;
      const h=heights[tracks.findIndex(x=>x.id===t.id)]||110, mix=Math.max(35,Math.min(78,num(t.thumbRatio,58)));
      const wave=el.querySelector('.clipWave'), bg=el.querySelector('.clipWaveBg'), thumb=el.querySelector('.timelineClipThumb');
      el.style.height=Math.max(54,h-12)+'px';
      if(c.type==='audio'){
        if(bg){bg.style.top='5px';bg.style.bottom='5px';bg.style.height='auto'}
        if(wave){wave.style.top='5px';wave.style.bottom='5px';wave.style.height='auto';wave.style.minHeight='0';wave.style.padding='0 2px';wave.style.boxSizing='border-box'}
      }else if(c.type==='video'&&wave){
        const top=Math.min(90,mix+1.5), pct=Math.max(8,98-top);
        wave.style.top=top+'%';wave.style.height=pct+'%';wave.style.bottom='auto';wave.style.minHeight='0';wave.style.padding='0 2px';wave.style.boxSizing='border-box';
        if(bg){bg.style.top=top+'%';bg.style.height=pct+'%';bg.style.bottom='auto'}
      }
      if(thumb&&c.type==='video'){thumb.style.height=Math.max(20,mix)+'%';thumb.style.bottom='auto'}
      const svg=el.querySelector('.clipWave svg');if(svg)svg.style.transform='none';
    });
  };

  // ---------------------------------------------------------------------------
  // Instant transform box. Capture-phase listeners supersede the previous
  // transform implementation without adding a second visible interaction.
  // ---------------------------------------------------------------------------
  const visualClip=()=>{
    const c=app.editorFindClip(state.editor?.selectedId);
    return c&&(c.type==='video'||c.type==='image')&&!c.missing&&c.path&&active(c,num(state.editor.playhead))?c:null;
  };
  const transformBox=()=>root.getElementById('editorTransformBox2');
  const contentRect=c=>{
    const fr=root.getElementById('editorPreviewFrame')?.getBoundingClientRect();if(!fr)return null;
    const ar=num(c.width,16)/Math.max(.01,num(c.height,9));let w,h;
    if(ar>fr.width/Math.max(1,fr.height)){w=fr.width;h=w/Math.max(.01,ar)}else{h=fr.height;w=h*ar}
    return {frame:fr,w,h,x:(fr.width-w)/2,y:(fr.height-h)/2};
  };
  const rotPoint=(x,y,a)=>{const s=Math.sin(a),c=Math.cos(a);return{x:x*c-y*s,y:x*s+y*c}};
  const invRot=(x,y,a)=>rotPoint(x,y,-a);
  const handleSpec={nw:{ax:1,ay:1,hx:-1,hy:-1},n:{ax:0,ay:1,hx:0,hy:-1},ne:{ax:-1,ay:1,hx:1,hy:-1},e:{ax:-1,ay:0,hx:1,hy:0},se:{ax:-1,ay:-1,hx:1,hy:1},s:{ax:0,ay:-1,hx:0,hy:1},sw:{ax:1,ay:-1,hx:-1,hy:1},w:{ax:1,ay:0,hx:-1,hy:0}};
  let tx=null;
  function setBoxStyle(c,fr,w,h,cx,cy,angle){
    const box=transformBox();if(!box)return;
    box.style.left=(cx-w/2)+'px';box.style.top=(cy-h/2)+'px';box.style.width=w+'px';box.style.height=h+'px';box.style.transform=`rotate(${angle}rad)`;
    box.style.transformOrigin='center center';box.style.transition='none';
  }
  function directApply(c){
    const el=root.querySelector(`.previewLayer[data-preview-clip-id="${String(c.id).replace(/(["\\])/g,'\\$1')}"]`);
    if(el){const t=c.transform||{x:0,y:0,scale:1,rotation:0};el.style.transition='none';el.style.transform=`translate(${num(t.x)}%,${num(t.y)}%) scale(${Math.max(.25,Math.min(3,num(t.scale,1)))} ) rotate(${num(t.rotation)}deg)`}
  }
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;const box=e.target.closest?.('#editorTransformBox2');if(!box)return;const c=visualClip();if(!c)return;
    e.preventDefault();e.stopPropagation();
    const br=box.getBoundingClientRect(),fr=root.getElementById('editorPreviewFrame').getBoundingClientRect(),t=c.transform||{x:0,y:0,scale:1,rotation:0};
    const cr=contentRect(c);if(!cr)return;
    const angle=num(t.rotation)*Math.PI/180, handle=e.target.closest('[data-transform-handle]')?.dataset.transformHandle||'', rotate=!!e.target.closest('[data-transform-rotate]');
    tx={id:c.id,kind:rotate?'rotate':handle?'resize':'move',handle,startX:e.clientX,startY:e.clientY,frame:fr,content:cr,startCenter:{x:br.left-fr.left+br.width/2,y:br.top-fr.top+br.height/2},startW:br.width,startH:br.height,startScale:num(t.scale,1),baseX:num(t.x),baseY:num(t.y),baseRotation:angle,angle,snapshot:app.editorSnapshot()};
  },true);
  root.addEventListener('pointermove',e=>{
    if(!tx)return;e.preventDefault();e.stopPropagation();const c=app.editorFindClip(tx.id);if(!c){tx=null;return;}
    const fr=tx.frame,dx=e.clientX-(fr.left+tx.startCenter.x),dy=e.clientY-(fr.top+tx.startCenter.y),t=c.transform||{x:0,y:0,scale:1,rotation:0};
    let centerX=tx.startCenter.x,centerY=tx.startCenter.y,scale=tx.startScale,angle=tx.baseRotation;
    if(tx.kind==='move'){centerX+=dx;centerY+=dy; t.x=Math.max(-100,Math.min(100,tx.baseX+(dx/Math.max(1,fr.width))*100));t.y=Math.max(-100,Math.min(100,tx.baseY+(dy/Math.max(1,fr.height))*100));}
    else if(tx.kind==='rotate'){const a0=Math.atan2(tx.startCenter.y-(e.clientY-fr.top),tx.startCenter.x-(e.clientX-fr.left));const a1=Math.atan2(0,0);void a1;const startPointer=Math.atan2(tx.startY-(fr.top+tx.startCenter.y),tx.startX-(fr.left+tx.startCenter.x));const curPointer=Math.atan2(e.clientY-(fr.top+tx.startCenter.y),e.clientX-(fr.left+tx.startCenter.x));angle=tx.baseRotation+(curPointer-startPointer);t.rotation=Math.max(-Math.PI,Math.min(Math.PI,angle))*180/Math.PI;}
    else{
      const spec=handleSpec[tx.handle];if(spec){
        const p=invRot(e.clientX-(fr.left+tx.startCenter.x),e.clientY-(fr.top+tx.startCenter.y),tx.angle);
        const aw=tx.startW/2*spec.ax,ah=tx.startH/2*spec.ay,hx=tx.startW/2*spec.hx,hy=tx.startH/2*spec.hy;
        const ax=aw,ay=ah,hvx=hx-aw,hvy=hy-ah,den=Math.max(1,hvx*hvx+hvy*hvy);
        const ratio=Math.max(.25/tx.startScale,Math.min(3/tx.startScale,(p.x*hvx+p.y*hvy)/den));scale=tx.startScale*ratio;
        const newHx=hvx*ratio+ax,newHy=hvy*ratio+ay;
        const cLocal=rotPoint((ax+newHx)/2,(ay+newHy)/2,tx.angle);centerX=tx.startCenter.x+cLocal.x;centerY=tx.startCenter.y+cLocal.y;
        t.scale=Math.max(.25,Math.min(3,scale));t.x=Math.max(-100,Math.min(100,((centerX-fr.width/2)/fr.width)*100));t.y=Math.max(-100,Math.min(100,((centerY-fr.height/2)/fr.height)*100));
      }
    }
    c.transform={x:num(t.x),y:num(t.y),scale:num(t.scale,1),rotation:num(t.rotation)};directApply(c);
    const w=tx.content.w*c.transform.scale,h=tx.content.h*c.transform.scale;setBoxStyle(c,fr,w,h,centerX,centerY,c.transform.rotation*Math.PI/180);
  },true);
  root.addEventListener('pointerup',e=>{
    if(!tx)return;e.preventDefault();e.stopPropagation();const d=tx;tx=null;const c=app.editorFindClip(d.id);if(!c)return;state.editor.dirty=true;app.editorCommit(d.snapshot);app.editorScheduleRecovery();app.editorRender();app.editorPrepareSelected(false);
  },true);
  root.addEventListener('pointercancel',e=>{if(!tx)return;e.stopPropagation();tx=null;app.editorRender();app.editorPrepareSelected(false)},true);

  // ---------------------------------------------------------------------------
  // Timeline drag: small collisions push a neighbour by only the overlap amount.
  // Large collisions are blocked instead of snapping across an entire clip.
  // ---------------------------------------------------------------------------
  const oldS=root.getElementById('editorTimelineScroller');
  if(oldS){const c=oldS.cloneNode(true);oldS.replaceWith(c)}
  const oldH=root.getElementById('editorTrackHeaders');
  if(oldH){const c=oldH.cloneNode(true);oldH.replaceWith(c)}
  const sc=root.getElementById('editorTimelineScroller'), headers=root.getElementById('editorTrackHeaders');
  let td=null;
  const canvas=root.getElementById('editorTracksCanvas');
  function placeOK(c,start,trackId,ignore=null){
    if(clipFam(c)==='text')return true;const dur=num(c.duration,.1),end=start+dur;
    return !(state.editor.clips||[]).some(o=>o.id!==ignore&&o.id!==c.id&&o.trackId===trackId&&clipFam(o)===clipFam(c)&&start<num(o.start)+num(o.duration)-.0005&&end>num(o.start)+.0005);
  }
  function overlaps(c,start,trackId){const end=start+num(c.duration,.1);return (state.editor.clips||[]).filter(o=>o.id!==c.id&&o.trackId===trackId&&clipFam(o)!=='text'&&start<num(o.start)+num(o.duration)-.001&&end>num(o.start)+.001)}
  function pushable(other,newStart,trackId,movingId){return placeOK(other,newStart,trackId,movingId)}
  function resolveDrop(c,desired,trackId,preferredDir,memo){
    desired=Math.max(0,desired);if(placeOK(c,desired,trackId))return {start:desired,moves:[],blocked:false};
    const os=overlaps(c,desired,trackId);if(!os.length)return {start:memo.lastValid,moves:[],blocked:true};
    const totalOverlap=os.reduce((m,o)=>Math.max(m,Math.min(desired+num(c.duration),num(o.start)+num(o.duration))-Math.max(desired,num(o.start))),0);
    if(totalOverlap>.5)return {start:memo.lastValid,moves:[],blocked:true};
    const moves=[];
    // Try to move the neighbour by exactly the overlap, preferring the direction of the drag.
    const sorted=[...os].sort((a,b)=>preferredDir>=0?num(a.start)-num(b.start):num(b.start)-num(a.start));
    for(const o of sorted){
      const end=desired+num(c.duration), os0=num(o.start), oe=os0+num(o.duration);
      const right=Math.max(0,end-os0)+.001;
      const left=Math.max(0,oe-desired)+.001;
      const dirs=preferredDir>=0?[right,left]:[left,right];
      let chosen=null;
      for(const amount of dirs){if(amount>.5+.001)continue;const ns=preferredDir>=0&&amount===right?os0+amount:oe-amount-num(o.duration);if(ns<0)continue;if(pushable(o,ns,trackId,c.id)&&!moves.some(m=>m.id===o.id)){chosen=ns;break}}
      if(chosen!=null)moves.push({id:o.id,start:chosen,from:os0});
      else return {start:memo.lastValid,moves:[],blocked:true};
    }
    if(placeOK(c,desired,trackId))return {start:desired,moves,blocked:false};
    // Last resort: move the dragged clip only by a small amount.
    for(const o of os){
      const before=num(o.start)-num(c.duration),after=num(o.start)+num(o.duration);
      const candidates=preferredDir>=0?[after,before]:[before,after];
      for(const ns of candidates){if(ns<0||Math.abs(ns-desired)>.5)continue;if(placeOK(c,ns,trackId))return {start:ns,moves,blocked:false}}
    }
    return {start:memo.lastValid,moves:[],blocked:true};
  }
  function resetPushed(d){if(!d?.pushed)return;for(const m of d.pushed){const c=app.editorFindClip(m.id);if(c)c.start=m.from}d.pushed=[]}
  function updateLivePushed(d,moves,px){resetPushed(d);d.pushed=moves;for(const m of moves){const c=app.editorFindClip(m.id);if(c)c.start=m.start;const el=root.querySelector(`.timelineClip[data-clip-id="${(window.CSS&&typeof CSS.escape==='function'?CSS.escape(m.id):String(m.id).replace(/([\\"'`])/g,'\\$1'))}"]`);if(el)el.style.left=((m.start-state.editor.viewStart)*px)+'px'}}
  function dragFadeStart(el,c,e){const f=e.target.closest('.fadeHandle');if(!f)return false;td={kind:'fade',id:c.id,which:f.dataset.fade,startX:e.clientX,base:num(f.dataset.fade==='in'?c.fadeIn:c.fadeOut),snapshot:app.editorSnapshot(),el};el.classList.add('draggingFade');return true}
  sc?.addEventListener('pointerdown',e=>{
    const el=e.target.closest('.timelineClip');if(!el||e.button!==0)return;const c=app.editorFindClip(el.dataset.clipId);if(!c)return;e.preventDefault();e.stopPropagation();state.editor.selectedId=c.id;
    if(dragFadeStart(el,c,e))return;
    const ti=state.editor.tracks.findIndex(t=>t.id===c.trackId);td={kind:'move',id:c.id,startX:e.clientX,origStart:num(c.start),origTrack:c.trackId,origIndex:ti,lastValid:num(c.start),pushed:[],previewStart:num(c.start),previewTrack:c.trackId,moved:false,blocked:false,el};el.classList.add('dragging');
  },true);
  root.addEventListener('pointermove',e=>{
    if(!td)return;e.preventDefault();e.stopPropagation();
    if(td.kind==='fade'){const c=app.editorFindClip(td.id);if(!c){td=null;return}const dir=td.which==='in'?1:-1,limit=Math.max(.05,num(c.duration)*.45),v=Math.max(0,Math.min(limit,td.base+(e.clientX-td.startX)/Math.max(state.editor.timelinePx,.01)*dir));if(td.which==='in')c.fadeIn=v;else c.fadeOut=v;const face=td.el.querySelector('.clipFade.'+(td.which==='in'?'in':'out'));if(face)face.style.width=Math.min(62,v/Math.max(num(c.duration,.1),.1)*100)+'%';return}
    const dx=e.clientX-td.startX;if(!td.moved&&Math.abs(dx)<3)return;td.moved=true;const px=Math.max(state.editor.timelinePx,.01),desired=Math.max(0,Math.round((td.origStart+dx/px)*20)/20);const rect=canvas?.getBoundingClientRect();if(!rect)return;
    const rowY=e.clientY-rect.top;let idx=app.editorTrackAtY(rowY);if(idx<0)idx=td.origIndex;const track=state.editor.tracks[idx];const c=app.editorFindClip(td.id);if(!c)return;
    if(!accept(track,c)){td.blocked=true;td.previewStart=td.lastValid;td.previewTrack=td.origTrack;td.el.style.left=((td.lastValid-state.editor.viewStart)*px)+'px';td.el.classList.add('dropBlocked');return}
    const res=resolveDrop(c,desired,track.id,Math.sign(dx)||1,td);
    td.previewStart=res.start;td.previewTrack=track.id;td.blocked=res.blocked;
    if(!res.blocked){updateLivePushed(td,res.moves,px);td.lastValid=res.start;td.el.style.left=((res.start-state.editor.viewStart)*px)+'px';td.el.style.top=(6+(app.editorTrackOffset(idx)-app.editorTrackOffset(td.origIndex)))+'px'}
    td.el.classList.toggle('dropBlocked',!!td.blocked);root.querySelectorAll('.timelineTrack').forEach(x=>x.classList.toggle('dropTarget',x.dataset.trackId===track.id));
  },true);
  root.addEventListener('pointerup',e=>{
    if(!td)return;e.preventDefault();e.stopPropagation();const d=td;td=null;root.querySelectorAll('.timelineTrack.dropTarget').forEach(x=>x.classList.remove('dropTarget'));root.querySelectorAll('.timelineClip.dragging,.timelineClip.draggingFade').forEach(x=>x.classList.remove('dragging','draggingFade','dropBlocked'));const c=app.editorFindClip(d.id);if(!c)return;
    if(d.kind==='fade'){state.editor.dirty=true;app.editorCommit(d.snapshot);app.editorRender();app.editorScheduleRecovery();return}
    if(!d.moved){app.editorSelect(d.id);return}
    if(d.blocked){resetPushed(d);app.editorRender();app.editorToast('That position would overlap another clip.');return}
    const snap=d.snapshot||app.editorSnapshot();c.start=Math.max(0,d.previewStart);c.trackId=d.previewTrack;for(const m of d.pushed){const x=app.editorFindClip(m.id);if(x)x.start=m.start}state.editor.selectedId=c.id;state.editor.playhead=c.start;state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();app.editorPrepareSelected(false);
  },true);
  root.addEventListener('pointercancel',e=>{if(!td)return;e.stopPropagation();resetPushed(td);td=null;app.editorRender()},true);

  // The new feature set is kept surfaced through the selection inspector rather
  // than a single giant menu: replace/duplicate, fade transition, text editing,
  // image layers and audio controls are already contextual there.
  app.editorRender();
})();
/* ================================================================
   VidKit Section 1.6b — interaction continuity + waveform legibility
   ================================================================ */
(()=>{
  const d=document;
  const n=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
  const family=c=>c?.type==='audio'?'audio':c?.type==='text'?'text':'video';
  d.getElementById('editorTrackCount')?.remove();
  d.getElementById('editorTimelineHint')?.remove();
  d.querySelector('.timelineTip')?.remove();

  // Re-bind timeline scrubbing after the stable drag surface is recreated.
  const sc=d.getElementById('editorTimelineScroller');
  function scrubAt(e){
    const cv=d.getElementById('editorTimelineCanvas');if(!cv)return;
    const r=cv.getBoundingClientRect(),x=e.clientX-r.left+(sc?.scrollLeft||0),px=Math.max(n(state.editor.timelinePx,.01),.01);
    app.editorSetTimelineTime(n(state.editor.viewStart)+x/px);
  }
  sc?.addEventListener('pointerdown',e=>{
    if(e.target.closest('.timelineClip')||e.target.closest('.trackMenu2'))return;
    e.preventDefault();scrubAt(e);sc.setPointerCapture?.(e.pointerId);
  },false);
  sc?.addEventListener('pointermove',e=>{if((e.buttons&1)&&!e.target.closest('.timelineClip')){e.preventDefault();scrubAt(e)}},false);
  sc?.addEventListener('wheel',e=>{if(e.shiftKey){e.preventDefault();sc.scrollLeft+=e.deltaY}}, {passive:false});

  // Re-bind track-height dragging after the stable header surface is recreated.
  let resize=null;
  d.addEventListener('pointerdown',e=>{
    const handle=e.target.closest?.('#editorTrackHeaders .trackResizeHandle');if(!handle||e.button!==0)return;
    const t=(state.editor.tracks||[]).find(x=>x.id===handle.dataset.trackResize);if(!t)return;
    e.preventDefault();e.stopPropagation();resize={id:t.id,startY:e.clientY,base:n(t.height,t.type==='audio'?128:t.type==='video'?110:88),snapshot:app.editorSnapshot()};
  },true);
  d.addEventListener('pointermove',e=>{
    if(!resize)return;e.preventDefault();e.stopPropagation();
    const t=(state.editor.tracks||[]).find(x=>x.id===resize.id);if(!t)return;
    t.height=Math.max(72,Math.min(300,resize.base+e.clientY-resize.startY));state.editor.dirty=true;app.editorRender();
  },true);
  d.addEventListener('pointerup',e=>{
    if(!resize)return;e.preventDefault();e.stopPropagation();const r=resize;resize=null;state.editor.dirty=true;app.editorCommit(r.snapshot);app.editorScheduleRecovery();
  },true);
  d.addEventListener('pointercancel',e=>{if(!resize)return;e.stopPropagation();resize=null;app.editorRender()},true);

  // Per-clip perceptual normalization. Quiet recordings stay useful, while loud
  // passages still retain their shape. The path is smooth and fully bounded.
  app.editorWaveformSvg=function(points){
    if(!Array.isArray(points)||!points.length)return '';
    const raw=points.slice(0,420).map(v=>Math.max(0,Math.min(1,n(v,0))));
    const ordered=[...raw].sort((a,b)=>a-b),ref=Math.max(.0001,ordered[Math.min(ordered.length-1,Math.floor(ordered.length*.88))]||1);
    const vals=raw.map(v=>Math.max(.075,Math.min(1,Math.pow(v/ref,.46))));
    const smooth=vals.map((v,i)=>(vals[Math.max(0,i-1)]+2*v+vals[Math.min(vals.length-1,i+1)])/4);
    const top=smooth.map((v,i)=>[vals.length===1?0:i/(vals.length-1)*100,50-v*46]);
    const bot=[...smooth].reverse().map((v,ri)=>{const i=smooth.length-1-ri;return[smooth.length===1?0:i/(smooth.length-1)*100,50+v*46]});
    let path=`M ${top[0][0].toFixed(2)} ${top[0][1].toFixed(2)}`;
    const add=(arr)=>{for(let i=1;i<arr.length;i++){const a=arr[i-1],b=arr[i],mx=(a[0]+b[0])/2;path+=` Q ${mx.toFixed(2)} ${a[1].toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}`}};
    add(top);add(bot);path+=' Z';
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" fill="#72e7a5" fill-opacity=".86" stroke="#b1ffd0" stroke-opacity=".48" stroke-width=".65" vector-effect="non-scaling-stroke"/></svg>`;
  };
  app.editorRender();
})();

