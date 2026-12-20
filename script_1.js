

/* ================================================================
   VidKit Section 1.7b — compact inspector, bounded transforms,
   real text/image layers, duration handles and dependable preview
   ================================================================ */
(()=>{
  const root=document, num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const family=c=>c?.type==='audio'?'audio':c?.type==='text'?'text':'video';
  const clipAt=(t,id)=>state.editor?.clips?.find(c=>c.id===id);
  const active=c=>!!c && num(state.editor?.playhead)>=num(c.start)-.0001 && num(state.editor?.playhead)<num(c.start)+num(c.duration)-.0001;
  const selected=()=>clipAt(state.editor?.playhead,state.editor?.selectedId) || (state.editor?.clips||[]).find(c=>c.id===state.editor?.selectedId);
  const visualSelected=()=>{
    const c=selected(); if(!c||!active(c))return null;
    if(c.type==='text')return c;
    if((c.type==='video'||c.type==='image')&&!c.missing&&c.path)return c;
    return null;
  };
  const closeMenus=()=>{
    root.getElementById('editorAddMenu')?.classList.add('hidden');
    root.querySelectorAll('.inspectorMorePanel').forEach(x=>x.classList.add('hidden'));
  };
  app.toggleEditorAddMenu=function(){
    const m=root.getElementById('editorAddMenu');if(!m)return;
    root.getElementById('editorTrackMenu')?.classList.add('hidden');
    m.classList.toggle('hidden');
  };
  app.closeEditorAddMenu=function(){root.getElementById('editorAddMenu')?.classList.add('hidden')};

  root.addEventListener('pointerdown',e=>{
    if(e.target.closest?.('#editorAddMenu')||e.target.closest?.('.timelineAddWrap .primary'))return;
    if(!e.target.closest?.('.inspectorMorePanel')&&!e.target.closest?.('.moreButton'))root.querySelectorAll('.inspectorMorePanel').forEach(x=>x.classList.add('hidden'));
    if(!e.target.closest?.('.trackAddWrap'))root.getElementById('editorTrackMenu')?.classList.add('hidden');
  });

  // Compact, contextual inspector. Secondary actions live behind More rather than
  // taking permanent space, while the main editing actions remain immediately visible.
  app.editorToggleInspectorMore=function(id){
    const p=root.querySelector(`.inspectorMorePanel[data-more-for="${escAttr(id)}"]`);
    if(!p)return;
    root.querySelectorAll('.inspectorMorePanel').forEach(x=>{if(x!==p)x.classList.add('hidden')});
    p.classList.toggle('hidden');
  };
  app.editorRenderInspector=function(c){
    const title=root.getElementById('editorInspectorTitle'),body=root.getElementById('editorInspectorBody'),label=root.getElementById('editorSelectionLabel');
    if(!c){
      title.textContent='Nothing selected';label.classList.remove('show');label.textContent='No clip selected';
      body.innerHTML='<div class="inspectorEmpty"><div class="inspectorEmptyIcon">●</div><b>Select a clip</b><span>Choose something on the timeline and only the useful controls will appear here.</span></div>';
      return;
    }
    const isVideo=c.type==='video',isAudio=c.type==='audio',isText=c.type==='text',isImage=c.type==='image';
    const mediaMissing=(isVideo||isImage||isAudio)&&(c.missing||!c.path);
    const end=num(c.start)+num(c.duration),t=c.transform||{x:0,y:0,scale:1,rotation:0};
    title.textContent=c.name||PathName(c.path||'Text');label.textContent=c.name||'Text';label.classList.add('show');
    const quick=`<div class="inspectorSection compactQuick"><div class="inspectorSectionTitle">Edit</div><div class="inspectorActions">
      <button class="quickEditBtn primaryQuick" onclick="app.editorTrimStart()">Trim start <span class="shortcut">Q</span></button>
      <button class="quickEditBtn primaryQuick" onclick="app.editorTrimEnd()">Trim end <span class="shortcut">W</span></button>
      <button class="quickEditBtn" onclick="app.editorSplit()">Split <span class="shortcut">Ctrl+B</span></button>
      <button class="quickEditBtn dangerQuick" onclick="app.editorRemoveSelected()">Delete</button>
      <div class="moreWrap"><button class="quickEditBtn secondaryQuick moreButton" onclick="app.editorToggleInspectorMore('${escAttr(c.id)}')">More&nbsp;…</button>
        <div class="inspectorMorePanel hidden" data-more-for="${escAttr(c.id)}">
          ${(!isText?`<button onclick="app.editorReplaceSelected();app.editorToggleInspectorMore('${escAttr(c.id)}')">Replace clip</button>`:'')}
          <button onclick="app.editorDuplicateSelected();app.editorToggleInspectorMore('${escAttr(c.id)}')">Duplicate</button>
          ${(isVideo||isImage||isAudio)?`<button onclick="app.editorToggleTransition('${escAttr(c.id)}');app.editorToggleInspectorMore('${escAttr(c.id)}')">${c.transition==='fade'?'✓ Fade transition':'Add gentle fade'}</button>`:''}
        </div>
      </div></div></div>`;
    const timing=`<div class="inspectorSection compactTiming"><div class="inspectorSectionTitle">Timing</div><div class="clipTiming"><div class="timeCard"><span>Starts</span><b>${fmt(c.start)}</b></div><div class="timeCard"><span>Ends</span><b>${fmt(end)}</b></div></div></div>`;
    let media='';
    if(isAudio || (isVideo&&c.hasAudio)){
      media=`<div class="inspectorSection"><div class="inspectorSectionTitle">Audio</div><div class="compactRange"><span>Volume</span><input type="range" min="0" max="1" step=".01" value="${Math.min(1,num(c.volume,1))}" oninput="app.editorSetVolume('${escAttr(c.id)}',this.value)"><b>${Math.round(num(c.volume,1)*100)}%</b></div>${isAudio?`<div class="compactControlRow" style="margin-top:7px"><span class="selectionPill">Fade: ${fmt(c.fadeIn||0)} in · ${fmt(c.fadeOut||0)} out</span></div>`:''}</div>`;
    }
    if(isText){
      const fonts=[['Inter, Fira, sans-serif','Inter'],['Poppins, Fira, sans-serif','Poppins'],['Montserrat, Fira, sans-serif','Montserrat'],['Oswald, Fira, sans-serif','Oswald'],['Roboto, Fira, sans-serif','Roboto'],['Playfair Display, Fira, serif','Playfair Display']];
      media+=`<div class="inspectorSection textInspectorSection"><div class="inspectorSectionTitle">Text style</div><div class="textEditorCompact"><label class="compactField"><span>Text content</span><textarea rows="3" maxlength="2000" oninput="app.editorSetText('${escAttr(c.id)}',this.value)" placeholder="Type your title or caption">${esc(c.text||'')}</textarea></label><label class="compactField"><span>Font</span><select onchange="app.editorSetTextFont('${escAttr(c.id)}',this.value)">${fonts.map(([v,nm])=>`<option value="${escAttr(v)}" ${String(c.fontFamily||'').startsWith(nm)?'selected':''}>${nm}</option>`).join('')}</select></label></div><div class="compactRange" style="margin-top:10px"><span>Text size</span><input type="range" min="8" max="180" step="1" value="${num(c.fontSize,42)}" oninput="app.editorSetTextSize('${escAttr(c.id)}',this.value)"><b>${Math.round(num(c.fontSize,42))} px</b></div><div class="compactRange" style="margin-top:8px"><span>Opacity</span><input type="range" min=".05" max="1" step=".01" value="${num(c.opacity,1)}" oninput="app.editorSetTextOpacity('${escAttr(c.id)}',this.value)"><b>${Math.round(num(c.opacity,1)*100)}%</b></div><div class="textStyleActions"><div class="compactField textColorField"><span>Color</span><input class="colorSwatch" type="color" value="${escAttr(c.color||'#ffffff')}" tabindex="-1" aria-hidden="true" title="Text color"></div><button class="secondary" type="button" onclick="app.editorCenterVisual('${escAttr(c.id)}')">Center text</button><button class="ghost" type="button" onclick="app.editorResetTransform('${escAttr(c.id)}')">Reset transform</button></div><div class="cardHint" style="margin-top:8px">Drag the text in the preview to place it. Pull a handle to resize or use the round arrow to rotate.</div></div>`;
    }
    if(isVideo||isImage||isText){
      media+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Position &amp; size</div><div class="transformMini"><div class="cardHint">Drag the object to move it. Pull a handle to resize; use the round arrow to rotate.</div><button class="ghost transformReset" onclick="app.editorResetTransform('${escAttr(c.id)}')">Reset transform</button></div>${isImage?`<div class="imageFitActions"><button class="secondary" type="button" onclick="app.editorFitVisual('${escAttr(c.id)}','fit')">Fit</button><button class="secondary" type="button" onclick="app.editorFitVisual('${escAttr(c.id)}','fill')">Fill</button><button class="secondary" type="button" onclick="app.editorCenterVisual('${escAttr(c.id)}')">Center</button></div>`:''}</div>`;
    }
    if(isText||isImage){
      media+=`<div class="inspectorSection"><div class="inspectorSectionTitle">Duration</div><div class="cardHint">Drag either edge of this timeline clip to make it longer or shorter.</div></div>`;
    }
    if(mediaMissing){
      media+=`<div class="inspectorSection"><div class="missingNotice">This media is missing on this computer. The project structure is preserved.</div>${isText?'':`<button class="relinkBtn" onclick="app.editorRelinkSelected()">Relink media</button>`}</div>`;
    }
    const meta=`<div class="inspectorSection"><div class="inspectorMeta"><div class="inspectorMetaRow"><span>Length</span><b>${fmt(c.duration)}</b></div><div class="inspectorMetaRow"><span>Type</span><b>${isVideo?'Video':isAudio?'Audio':isImage?'Image':'Text'}</b></div>${isVideo?`<div class="inspectorMetaRow"><span>Audio</span><b>${c.hasAudio?'Present':'None'}</b></div>`:''}</div></div>`;
    body.innerHTML=quick+timing+media+meta;
  };

  // Text is not media; it never becomes a "missing source" just because path is empty.
  const origRender=app.editorRender;
  app.editorRender=function(){
    origRender.apply(app,arguments);
    root.getElementById('editorTrackCount')?.remove();
    root.getElementById('editorTimelineHint')?.classList.add('hidden');
    root.querySelectorAll('.timelineTip').forEach(x=>x.remove());
    normalizeTimelineClips();
    requestAnimationFrame(()=>{
      normalizePreviewText();
      refreshTransformBox();
    });
  };

  function normalizeTimelineClips(){
    root.querySelectorAll('.timelineClip').forEach(el=>{
      const c=app.editorFindClip(el.dataset.clipId); if(!c)return;
      // Only audio has fade handles. Everything else gets duration handles as needed.
      if(c.type!=='audio'){
        el.querySelectorAll('.fadeHandle,.clipFade,.fadeTime').forEach(x=>x.remove());
      }
      if(c.type==='text'||c.type==='image'){
        if(!el.querySelector('.durationHandle.left'))el.insertAdjacentHTML('beforeend','<span class="durationHandle left" data-duration-side="left" title="Drag to change duration"></span>');
        if(!el.querySelector('.durationHandle.right'))el.insertAdjacentHTML('beforeend','<span class="durationHandle right" data-duration-side="right" title="Drag to change duration"></span>');
      }else el.querySelectorAll('.durationHandle').forEach(x=>x.remove());
      // Narrow clips must remain exactly as wide as their time range. Hide decorative
      // labels/waveforms there and move resize handles inside the tiny clip bounds.
      const visualWidth=Math.max(0,Number(c.duration||0)*Number(state.editor.timelinePx||0));
      el.classList.toggle('compactClip',visualWidth<42);
      if(c.type==='text')el.classList.remove('missing');
    });
  }

  // --------------------------- bounded text layer ---------------------------
  function normalizePreviewText(){
    const frame=root.getElementById('editorPreviewFrame');if(!frame)return;const fr=frame.getBoundingClientRect();
    root.querySelectorAll('.previewTextLayer').forEach(el=>{
      const c=app.editorFindClip(el.dataset.previewClipId);if(!c)return;
      const t=c.transform||{x:0,y:0,scale:1,rotation:0},sx=num(t.x),sy=num(t.y),scale=Math.max(.1,Math.min(5,num(t.scale,1))),rot=num(t.rotation);
      el.style.inset='auto';el.style.left='50%';el.style.top='50%';el.style.width='max-content';el.style.height='auto';el.style.maxWidth='84%';el.style.boxSizing='border-box';
      el.style.fontFamily=c.fontFamily||'Inter, Fira, sans-serif';el.style.fontSize=Math.max(8,Math.min(180,num(c.fontSize,42)))+'px';el.style.color=c.color||'#fff';el.style.opacity=Math.max(.05,Math.min(1,num(c.opacity,1)));el.textContent=c.text||'Text';
      el.style.transform=`translate(calc(-50% + ${sx*fr.width/100}px),calc(-50% + ${sy*fr.height/100}px)) scale(${scale}) rotate(${rot}deg)`;
      el.style.transformOrigin='center center';
      el.style.transition='none';
    });
  }

  // New transform box. The previous transform implementation is visually hidden
  // so there is only one set of handles on screen.
  function ensureBox(){
    let box=root.getElementById('editorTransformBox3');if(box)return box;
    const frame=root.getElementById('editorPreviewFrame');if(!frame)return null;
    box=document.createElement('div');box.id='editorTransformBox3';box.className='transformBox3 hidden';
    box.innerHTML='<span class="transformHandle nw" data-transform-handle="nw"></span><span class="transformHandle n" data-transform-handle="n"></span><span class="transformHandle ne" data-transform-handle="ne"></span><span class="transformHandle e" data-transform-handle="e"></span><span class="transformHandle se" data-transform-handle="se"></span><span class="transformHandle s" data-transform-handle="s"></span><span class="transformHandle sw" data-transform-handle="sw"></span><span class="transformHandle w" data-transform-handle="w"></span><span class="transformRotate" data-transform-rotate="1" title="Drag to rotate">↻</span>';
    frame.appendChild(box);return box;
  }
  function baseSize(c){
    if(c.type==='text'){
      const el=root.querySelector(`.previewTextLayer[data-preview-clip-id="${escAttr(c.id)}"]`);
      return {w:Math.max(20,el?.offsetWidth||220),h:Math.max(20,el?.offsetHeight||70)};
    }
    const fr=root.getElementById('editorPreviewFrame')?.getBoundingClientRect();if(!fr)return {w:fr?.width||640,h:fr?.height||360};
    const w0=num(c.width,16),h0=num(c.height,9),ar=w0/Math.max(.01,h0);let w,h;
    if(ar>fr.width/Math.max(1,fr.height)){w=fr.width;h=w/Math.max(.01,ar)}else{h=fr.height;w=h*ar}
    if(c.type==='image'){
      const im=root.querySelector(`img.previewLayer[data-preview-clip-id="${escAttr(c.id)}"]`);
      if(im?.naturalWidth&&im?.naturalHeight){const iar=im.naturalWidth/im.naturalHeight;if(iar>fr.width/fr.height){w=fr.width;h=w/iar}else{h=fr.height;w=h*iar}}
    }
    return {w:Math.max(20,w),h:Math.max(20,h)};
  }
  function refreshTransformBox(){
    const box=ensureBox(),c=visualSelected();if(!box)return;
    if(!c){box.classList.add('hidden');return}
    const fr=root.getElementById('editorPreviewFrame').getBoundingClientRect(), t=c.transform||{x:0,y:0,scale:1,rotation:0}, bs=baseSize(c);
    const scale=Math.max(.1,Math.min(5,num(t.scale,1))),w=bs.w*scale,h=bs.h*scale;
    const cx=fr.width/2+num(t.x)*fr.width/100,cy=fr.height/2+num(t.y)*fr.height/100;
    box.classList.remove('hidden');box.style.left=(cx-w/2)+'px';box.style.top=(cy-h/2)+'px';box.style.width=w+'px';box.style.height=h+'px';box.style.transform=`rotate(${num(t.rotation)*Math.PI/180}rad)`;box.style.transition='none';
  }
  function rotateVec(x,y,a){const co=Math.cos(a),si=Math.sin(a);return{x:x*co-y*si,y:x*si+y*co}}
  function invRotateVec(x,y,a){return rotateVec(x,y,-a)}
  const specs={nw:{x:-1,y:-1},n:{x:0,y:-1},ne:{x:1,y:-1},e:{x:1,y:0},se:{x:1,y:1},s:{x:0,y:1},sw:{x:-1,y:1},w:{x:-1,y:0}};
  let transformState=null;
  root.addEventListener('pointerdown',e=>{
    const box=e.target.closest?.('#editorTransformBox3');if(!box||e.button!==0)return;
    const c=visualSelected();if(!c)return;e.preventDefault();e.stopImmediatePropagation();
    const fr=root.getElementById('editorPreviewFrame').getBoundingClientRect(),t=c.transform||{x:0,y:0,scale:1,rotation:0},angle=num(t.rotation)*Math.PI/180;
    // The model transform is the source of truth. A rotated getBoundingClientRect
    // is an axis-aligned box and can produce a false center for resizing.
    const center={x:fr.width/2+num(t.x)*fr.width/100,y:fr.height/2+num(t.y)*fr.height/100};
    const localPointer=invRotateVec(e.clientX-(fr.left+center.x),e.clientY-(fr.top+center.y),angle);
    const h=e.target.closest?.('[data-transform-handle]')?.dataset.transformHandle||'',rot=!!e.target.closest?.('[data-transform-rotate]');
    transformState={id:c.id,kind:rot?'rotate':h?'resize':'move',handle:h,angle,fr,center,startPointer:{x:e.clientX,y:e.clientY},grabOffset:{x:localPointer.x,y:localPointer.y},startW:Math.max(1,box.offsetWidth),startH:Math.max(1,box.offsetHeight),baseScale:Math.max(.01,num(t.scale,1)),baseX:num(t.x),baseY:num(t.y),baseRot:num(t.rotation),snapshot:app.editorSnapshot()};
  },true);
  root.addEventListener('pointermove',e=>{
    const d=transformState;if(!d)return;e.preventDefault();e.stopImmediatePropagation();const c=app.editorFindClip(d.id);if(!c)return;
    const fr=d.fr,t=c.transform||{x:0,y:0,scale:1,rotation:0};
    if(d.kind==='move'){
      // Translation is expressed in frame axes; the pointer-down offset is
      // naturally preserved because every update is relative to the initial point.
      t.x=Math.max(-100,Math.min(100,d.baseX+((e.clientX-d.startPointer.x)/Math.max(1,fr.width))*100));
      t.y=Math.max(-100,Math.min(100,d.baseY+((e.clientY-d.startPointer.y)/Math.max(1,fr.height))*100));
    }else if(d.kind==='rotate'){
      const a0=Math.atan2(d.startPointer.y-(fr.top+d.center.y),d.startPointer.x-(fr.left+d.center.x));
      const a1=Math.atan2(e.clientY-(fr.top+d.center.y),e.clientX-(fr.left+d.center.x));
      let da=a1-a0;while(da>Math.PI)da-=Math.PI*2;while(da<-Math.PI)da+=Math.PI*2;
      t.rotation=Math.max(-180,Math.min(180,d.baseRot+da*180/Math.PI));
    }else{
      const sp=specs[d.handle];if(!sp)return;
      // Work from pointer movement (not its absolute position). This keeps the
      // initial handle offset, and the opposite edge/corner stays anchored.
      const delta=invRotateVec(e.clientX-d.startPointer.x,e.clientY-d.startPointer.y,d.angle);
      const vx=sp.x*d.startW,vy=sp.y*d.startH,den=Math.max(1,vx*vx+vy*vy);
      let ratio=1+(delta.x*vx+delta.y*vy)/den;
      ratio=Math.max(.1/d.baseScale,Math.min(5/d.baseScale,ratio));
      const anchor={x:-sp.x*d.startW/2,y:-sp.y*d.startH/2};
      const moved={x:anchor.x+vx*ratio,y:anchor.y+vy*ratio};
      const centerDelta=rotateVec((anchor.x+moved.x)/2,(anchor.y+moved.y)/2,d.angle);
      t.scale=d.baseScale*ratio;
      t.x=Math.max(-100,Math.min(100,d.baseX+(centerDelta.x/Math.max(1,fr.width))*100));
      t.y=Math.max(-100,Math.min(100,d.baseY+(centerDelta.y/Math.max(1,fr.height))*100));
    }
    c.transform={x:num(t.x),y:num(t.y),scale:num(t.scale,1),rotation:num(t.rotation)};
    const box=ensureBox(),bs=baseSize(c),scale=Math.max(.1,Math.min(5,num(t.scale,1))),w=bs.w*scale,h=bs.h*scale,cx=fr.width/2+num(t.x)*fr.width/100,cy=fr.height/2+num(t.y)*fr.height/100;
    if(box){box.style.left=(cx-w/2)+'px';box.style.top=(cy-h/2)+'px';box.style.width=w+'px';box.style.height=h+'px';box.style.transform=`rotate(${num(t.rotation)*Math.PI/180}rad)`;box.style.transition='none'}
    normalizePreviewText();
    const el=root.querySelector(`.previewLayer[data-preview-clip-id="${escAttr(c.id)}"]`);
    if(el&&c.type!=='text'){el.style.transition='none';el.style.transform=`translate(${num(t.x)}%,${num(t.y)}%) scale(${Math.max(.1,Math.min(5,num(t.scale,1)))} ) rotate(${num(t.rotation)}deg)`}
  },true);
  root.addEventListener('pointerup',e=>{
    if(!transformState)return;e.preventDefault();e.stopImmediatePropagation();const d=transformState;transformState=null;const c=app.editorFindClip(d.id);if(!c)return;state.editor.dirty=true;app.editorCommit(d.snapshot);app.editorScheduleRecovery();app.editorRender();
  },true);
  root.addEventListener('pointercancel',e=>{if(!transformState)return;e.stopImmediatePropagation();transformState=null;app.editorRender()},true);

  app.editorRefreshVisualTransform=function(){normalizePreviewText();refreshTransformBox()};
  app.editorResetTransform=function(id){
    const c=app.editorFindClip(id||state.editor.selectedId);if(!c||!['video','image','text'].includes(c.type))return;
    const snap=app.editorSnapshot();c.transform={x:0,y:0,scale:1,rotation:0};state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();
    app.editorSyncPlayback?.(false);app.editorRefreshVisualTransform();
  };
  app.editorCenterVisual=function(id){
    const c=app.editorFindClip(id||state.editor.selectedId);if(!c||!['video','image','text'].includes(c.type))return;
    const snap=app.editorSnapshot();c.transform=c.transform||{x:0,y:0,scale:1,rotation:0};c.transform.x=0;c.transform.y=0;
    state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();
    app.editorSyncPlayback?.(false);app.editorRefreshVisualTransform();
  };
  app.editorFitVisual=function(id,mode='fit'){
    const c=app.editorFindClip(id||state.editor.selectedId);if(!c||!['image','video'].includes(c.type))return;
    const frame=root.getElementById('editorPreviewFrame')?.getBoundingClientRect();if(!frame)return;
    const im=root.querySelector(`img.previewLayer[data-preview-clip-id="${escAttr(c.id)}"]`);
    const w=Number(im?.naturalWidth||c.width||16),h=Number(im?.naturalHeight||c.height||9);
    let scale=1;
    if(mode==='fill'){
      const a=Math.max(.01,w/Math.max(.01,h)),fw=Math.max(1,frame.width),fh=Math.max(1,frame.height);
      const baseW=a>fw/fh?fw:fh*a,baseH=a>fw/fh?fw/a:fh;
      scale=Math.max(fw/Math.max(1,baseW),fh/Math.max(1,baseH));
    }
    const snap=app.editorSnapshot();c.transform={...(c.transform||{}),x:0,y:0,scale:Math.max(.1,Math.min(5,scale)),rotation:0};
    state.editor.dirty=true;app.editorCommit(snap);app.editorRender();app.editorScheduleRecovery();
    app.editorSyncPlayback?.(false);app.editorRefreshVisualTransform();
  };

  // Duration handles for text/image: left/right edge follows the mouse exactly.
  let durationState=null;
  root.addEventListener('pointerdown',e=>{
    const h=e.target.closest?.('.timelineClip .durationHandle');if(!h||e.button!==0)return;
    const el=h.closest('.timelineClip'),c=app.editorFindClip(el?.dataset.clipId);if(!c)return;
    e.preventDefault();e.stopImmediatePropagation();
    durationState={id:c.id,side:h.dataset.durationSide,startX:e.clientX,origStart:num(c.start),origDuration:num(c.duration),origEnd:num(c.start)+num(c.duration),px:Math.max(num(state.editor.timelinePx,.01),.01),snapshot:app.editorSnapshot(),el};
  },true);
  function durationBounds(c,side){
    const peers=(state.editor.clips||[]).filter(o=>o.id!==c.id&&o.trackId===c.trackId&&family(o)===family(c)&&family(c)!=='text').map(o=>({s:num(o.start),e:num(o.start)+num(o.duration)})).sort((a,b)=>a.s-b.s);
    const prev=peers.filter(o=>o.e<=num(c.start)+.001).reduce((m,o)=>Math.max(m,o.e),0);
    const next=peers.filter(o=>o.s>=num(c.start)+num(c.duration)-.001).reduce((m,o)=>Math.min(m,o.s),Infinity);
    return {prevEnd:prev,nextStart:next};
  }
  root.addEventListener('pointermove',e=>{
    if(!durationState)return;e.preventDefault();e.stopImmediatePropagation();
    const d=durationState,c=app.editorFindClip(d.id);if(!c){durationState=null;return}
    const delta=(e.clientX-d.startX)/d.px,min=.25;
    if(d.side==='left'){
      let ns=Math.max(0,Math.min(d.origEnd-min,d.origStart+delta));
      const {prevEnd}=durationBounds(c,'left');ns=Math.max(ns,prevEnd);
      c.start=ns;c.duration=Math.max(min,d.origEnd-ns);
    }else{
      const {nextStart}=durationBounds(c,'right');let ne=d.origEnd+delta;if(Number.isFinite(nextStart))ne=Math.min(ne,nextStart);
      c.duration=Math.max(min,ne-d.origStart);
    }
    d.el.style.left=((num(c.start)-num(state.editor.viewStart))*d.px)+'px';d.el.style.width=Math.max(.5,num(c.duration)*d.px)+'px';const tm=d.el.querySelector('.timelineClipTime');if(tm)tm.textContent=fmt(c.duration);d.el.classList.add('durationDragging');state.editor.dirty=true;
  },true);
  root.addEventListener('pointerup',e=>{
    if(!durationState)return;e.preventDefault();e.stopImmediatePropagation();const d=durationState;durationState=null;const c=app.editorFindClip(d.id);if(!c)return;d.el.classList.remove('durationDragging');app.editorCommit(d.snapshot);app.editorRender();app.editorScheduleRecovery();app.editorPrepareSelected(false);
  },true);
  root.addEventListener('pointercancel',e=>{if(!durationState)return;e.stopImmediatePropagation();durationState=null;app.editorRender()},true);

  // Keep preview media audible. Earlier versions muted video layers and routed audio
  // through duplicate hidden elements; the duplicate route is no longer used because
  // it desynchronizes from video playback and can be blocked by WebView autoplay.
  function kickPreviewPlayback(){
    if(!state.editor?.playing)return;
    root.querySelectorAll('#editorPreviewLayers video.previewLayer[data-preview-active="true"]').forEach(v=>{
      v.muted=false;v.defaultMuted=false;v.playsInline=true;
      try{if(!Number.isFinite(v.currentTime))v.currentTime=0;}catch(_e){}
      if(v.readyState>=2&&v.paused)v.play().catch(()=>{});
    });
  }
  const oldToggle=app.editorTogglePlay;
  app.editorTogglePlay=function(){const r=oldToggle.apply(app,arguments);if(state.editor?.playing){requestAnimationFrame(kickPreviewPlayback);setTimeout(kickPreviewPlayback,80);setTimeout(kickPreviewPlayback,240)}return r};
  const oldSync=app.editorSyncPlayback;
  app.editorSyncPlayback=async function(force=false){const r=await oldSync.apply(app,arguments);normalizePreviewText();kickPreviewPlayback();refreshTransformBox();return r};
  const oldPrepare=app.editorPrepareSelected;
  app.editorPrepareSelected=async function(){const r=await oldPrepare.apply(app,arguments);normalizePreviewText();kickPreviewPlayback();refreshTransformBox();return r};

  // Readiness events may restart playback, but must never mute the source video.
  ['loadedmetadata','canplay','playing'].forEach(evt=>root.addEventListener(evt,e=>{
    const v=e.target;
    if(v?.tagName==='VIDEO'&&v.classList.contains('previewLayer')&&v.dataset.previewActive==='true'&&state.editor?.playing){
      v.muted=false;v.defaultMuted=false;v.playsInline=true;
      if(evt!=='playing'&&v.readyState>=2&&v.paused)v.play().catch(()=>{});
    }
  },true));

  // Better waveform rendering: stronger quiet-signal lift, smooth Bezier silhouette,
  // bounded to the whole clip height.
  app.editorWaveformSvg=function(points){
    if(!Array.isArray(points)||!points.length)return '';
    const raw=points.slice(0,520).map(v=>Math.max(0,Math.min(1,num(v,0))));
    let peak=Math.max(.08,...raw);
    const vals=raw.map(v=>Math.max(.055,Math.min(1,Math.pow(v/Math.max(peak,.0001),.34))));
    const smooth=vals.map((v,i)=>(vals[Math.max(0,i-2)]+2*vals[Math.max(0,i-1)]+3*v+2*vals[Math.min(vals.length-1,i+1)]+vals[Math.min(vals.length-1,i+2)])/9);
    const top=smooth.map((v,i)=>[raw.length===1?0:i/(raw.length-1)*100,50-v*48]);
    const bot=[...smooth].reverse().map((v,ri)=>{const i=smooth.length-1-ri;return[raw.length===1?0:i/(raw.length-1)*100,50+v*48]});
    let d=`M ${top[0][0].toFixed(2)} ${top[0][1].toFixed(2)}`;
    const add=arr=>{for(let i=1;i<arr.length;i++){const p=arr[i-1],q=arr[i],mx=(p[0]+q[0])/2;d+=` Q ${mx.toFixed(2)} ${p[1].toFixed(2)} ${q[0].toFixed(2)} ${q[1].toFixed(2)}`}};
    add(top);add(bot);d+=' Z';
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="#72e7a5" fill-opacity=".9" stroke="#c8ffdd" stroke-opacity=".55" stroke-width=".8" vector-effect="non-scaling-stroke"/></svg>`;
  };


  // Preview audio carried by video clips is routed to hidden audio elements so the
  // visual video layers can stay muted for reliable WebView playback.
  const videoAudioCache=new Map();
  async function ensureVideoAudioPreview(){
    // A separate hidden audio element desynchronized from the video clock and could
    // be rejected by WebView autoplay rules. The visible video layer is the audio source.
    const host=root.getElementById('editorPreviewAudioLayers');
    host?.querySelectorAll('audio[data-video-audio]').forEach(el=>el.remove());
  }
  const oldTick=app.editorTick;
  app.editorTick=function(){const r=oldTick.apply(app,arguments);ensureVideoAudioPreview();return r};
  const oldSyncPlayback2=app.editorSyncPlayback;
  app.editorSyncPlayback=async function(force=false){const r=await oldSyncPlayback2.apply(app,arguments);await ensureVideoAudioPreview();return r};
  const oldToggle2=app.editorTogglePlay;
  app.editorTogglePlay=function(){const r=oldToggle2.apply(app,arguments);requestAnimationFrame(ensureVideoAudioPreview);return r};

  // Keep preview/play button and selection synced after every render.
  const oldPlayUpdate=app.editorUpdatePlayButton;
  app.editorUpdatePlayButton=function(){oldPlayUpdate.apply(app,arguments);const b=root.getElementById('editorPlay');if(b)b.classList.toggle('isPlaying',!!state.editor?.playing)};

  // Close the add palette after a choice and keep it out of the way while editing.
  root.addEventListener('keydown',e=>{if(e.key==='Escape'){root.getElementById('editorAddMenu')?.classList.add('hidden');root.querySelectorAll('.inspectorMorePanel').forEach(x=>x.classList.add('hidden'));}});

  // One initial normalization pass.
  normalizeTimelineClips();
  normalizePreviewText();
  refreshTransformBox();
})();



/* Section 1.8 runtime CSS */
{const s=document.createElement('style');s.id='vidkitSection18';s.textContent=String.raw`
/* The layered preview contains the actual playable video elements. The older
   base rule intentionally hides only the legacy #editorVideo, not these layers. */
.previewFrame .previewLayers video.previewLayer{
  display:block!important;
  visibility:visible!important;
  position:absolute;
  inset:0;
  width:100%;
  height:100%;
  object-fit:contain;
  background:#000;
}

/* Transform overlay must always sit above every visual layer, including text. */
.transformBox3{
  position:absolute;
  z-index:1000;
  display:block;
  border:1px solid var(--green);
  box-shadow:0 0 0 1px #35e58a22,0 0 18px #35e58a12;
  pointer-events:auto;
  transform-origin:center center;
  transition:none!important;
  box-sizing:border-box;
}
.transformBox3.hidden{display:none!important}
.transformBox3:before{
  content:'';
  position:absolute;
  inset:-1px;
  border:1px dashed #9ef6c566;
  pointer-events:none;
}
.transformBox3 .transformHandle{
  position:absolute;
  width:11px;
  height:11px;
  border-radius:3px;
  background:#f4fff9;
  border:2px solid #06160d;
  box-shadow:0 0 0 1px var(--green),0 2px 6px #0008;
  pointer-events:auto;
  z-index:2;
  box-sizing:border-box;
}
.transformBox3 .transformHandle.nw{left:-6px;top:-6px;cursor:nwse-resize}
.transformBox3 .transformHandle.n{left:50%;top:-6px;transform:translateX(-50%);cursor:ns-resize}
.transformBox3 .transformHandle.ne{right:-6px;top:-6px;cursor:nesw-resize}
.transformBox3 .transformHandle.e{right:-6px;top:50%;transform:translateY(-50%);cursor:ew-resize}
.transformBox3 .transformHandle.se{right:-6px;bottom:-6px;cursor:nwse-resize}
.transformBox3 .transformHandle.s{left:50%;bottom:-6px;transform:translateX(-50%);cursor:ns-resize}
.transformBox3 .transformHandle.sw{left:-6px;bottom:-6px;cursor:nesw-resize}
.transformBox3 .transformHandle.w{left:-6px;top:50%;transform:translateY(-50%);cursor:ew-resize}
.transformBox3 .transformRotate{
  position:absolute;
  left:50%;
  top:-35px;
  transform:translateX(-50%);
  width:22px;
  height:22px;
  border-radius:50%;
  display:grid;
  place-items:center;
  background:#0d2c1b;
  border:1px solid var(--green);
  box-shadow:0 4px 12px #0008;
  color:#cffff0;
  font-size:12px;
  pointer-events:auto;
  cursor:grab;
  line-height:1;
}
.transformBox3 .transformRotate:active{cursor:grabbing}

/* Audio control: label/value above, large deliberate slider below. */
.editorInspector .audioInspectorSection .compactRange{
  display:grid;
  grid-template-columns:1fr auto;
  grid-template-areas:"label value" "range range";
  gap:7px 10px;
  align-items:center;
}
.editorInspector .audioInspectorSection .compactRange>span{grid-area:label;font-size:10px;color:#91bca1}
.editorInspector .audioInspectorSection .compactRange>b{grid-area:value;font-size:10px;color:#d4efdc;font-variant-numeric:tabular-nums}
.editorInspector .audioInspectorSection .compactRange>input[type=range]{
  grid-area:range;
  width:100%;
  height:22px;
  margin:0;
  accent-color:var(--green);
  cursor:pointer;
}
.editorInspector .audioInspectorSection .compactRange>input[type=range]::-webkit-slider-runnable-track{
  height:5px;
  border-radius:999px;
  background:linear-gradient(90deg,#1f5d3b,#2b7448 55%,#315f45);
  border:1px solid #1d4d31;
}
.editorInspector .audioInspectorSection .compactRange>input[type=range]::-webkit-slider-thumb{
  appearance:none;
  width:14px;
  height:14px;
  margin-top:-5px;
  border-radius:50%;
  background:#39e991;
  border:2px solid #082015;
  box-shadow:0 0 0 1px #5ceea0,0 2px 6px #0007;
}
.editorInspector .audioInspectorSection .compactRange>input[type=range]::-moz-range-track{
  height:5px;
  border-radius:999px;
  background:#1f5d3b;
  border:1px solid #1d4d31;
}
.editorInspector .audioInspectorSection .compactRange>input[type=range]::-moz-range-thumb{
  width:14px;
  height:14px;
  border-radius:50%;
  background:#39e991;
  border:2px solid #082015;
  box-shadow:0 0 0 1px #5ceea0,0 2px 6px #0007;
}
.editorInspector .audioInspectorSection .selectionPill{font-size:9px}
`;document.head.appendChild(s);}

(()=>{
  const root=document;
  const stateRef=()=>state?.editor;
  const escLocal=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* -------------------------------------------------------------
     1) Make the actual layered preview videos visible.
     ------------------------------------------------------------- */
  const forceVideoLayerVisibility=()=>{
    root.querySelectorAll('#editorPreviewLayers video.previewLayer').forEach(v=>{
      const active=v.dataset.previewActive==='true';
      v.style.display=active?'block':'none';
      v.style.visibility=active?'visible':'hidden';
    });
  };

  /* -------------------------------------------------------------
     2) Real-time preview volume.
        Use native media volume. WebAudio can capture a media source into a suspended
        graph in Windows WebView, resulting in silent playback even though video runs.
     ------------------------------------------------------------- */
  function connectGain(el,gainValue){
    if(!el)return;
    const value=Math.max(0,Math.min(1,Number(gainValue??1)||0));
    el.muted=false;el.defaultMuted=false;el.volume=value;
  }
  function applyAllPreviewGains(){
    const E=stateRef();
    if(!E)return;
    const ids=new Map((E.clips||[]).map(c=>[String(c.id),c]));
    root.querySelectorAll('#editorPreviewAudioLayers audio, #editorPreviewLayers video.previewLayer').forEach(el=>{
      const id=el.dataset.audioClipId||el.dataset.videoAudio||el.dataset.previewClipId;
      const c=ids.get(String(id));
      if(c){
        if(el.tagName==='VIDEO'){el.muted=false;el.defaultMuted=false;}
        connectGain(el,c.volume??1);
      }
    });
  }
  app.editorApplyPreviewGains=applyAllPreviewGains;
  app.editorResumeAudioContext=function(){return Promise.resolve()};

  /* -------------------------------------------------------------
     3) Volume UI + live audio application.
     ------------------------------------------------------------- */
  const oldSetVolume=app.editorSetVolume;
  app.editorSetVolume=function(id,value){
    const E=stateRef();
    if(!E)return;
    const c=(E.clips||[]).find(x=>x.id===(id||E.selectedId));
    if(!c)return;
    c.volume=Math.max(0,Math.min(1,Number(value)||0));
    E.dirty=true;

    const pct=Math.round(c.volume*100)+'%';
    root.querySelectorAll('.audioInspectorSection').forEach(sec=>{
      const range=sec.querySelector('input[type=range]');
      if(range)range.value=String(c.volume);
      const out=sec.querySelector('b');
      if(out)out.textContent=pct;
    });

    // Video audio lives in hidden <audio data-video-audio> elements.
    root.querySelectorAll(`#editorPreviewAudioLayers audio[data-video-audio="${escLocal(c.id)}"],#editorPreviewAudioLayers audio[data-audio-clip-id="${escLocal(c.id)}"]`).forEach(el=>connectGain(el,c.volume));

    // Keep the legacy preview element responsive too when it happens to exist.
    root.querySelectorAll(`.previewLayer[data-preview-clip-id="${escLocal(c.id)}"]`).forEach(el=>{
      if(el.tagName==='VIDEO'){
        el.volume=Math.max(0,Math.min(1,c.volume));
      }
    });
    app.editorScheduleRecovery?.();
    if(typeof oldSetVolume==='function'){
      // Do not call the old renderer; it can rebuild media nodes while dragging.
      // Its only useful side effect was persistence, which we handled above.
    }
  };

  /* Reapply gain after media rebuilds / playback starts. */
  const wrapSync=app.editorSyncPlayback;
  app.editorSyncPlayback=async function(force=false){
    const result=await wrapSync.apply(app,arguments);
    forceVideoLayerVisibility();
    applyAllPreviewGains();
    return result;
  };
  const wrapPrepare=app.editorPrepareSelected;
  app.editorPrepareSelected=async function(){
    const result=await wrapPrepare.apply(app,arguments);
    forceVideoLayerVisibility();
    applyAllPreviewGains();
    return result;
  };
  const wrapToggle=app.editorTogglePlay;
  app.editorTogglePlay=function(){
    const result=wrapToggle.apply(app,arguments);
    forceVideoLayerVisibility();
    requestAnimationFrame(()=>{applyAllPreviewGains();forceVideoLayerVisibility();});
    setTimeout(()=>{applyAllPreviewGains();forceVideoLayerVisibility();},80);
    return result;
  };

  /* Add the deliberate Audio section class after the existing contextual inspector renders. */
  const wrapRenderInspector=app.editorRenderInspector;
  app.editorRenderInspector=function(c){
    const result=wrapRenderInspector.apply(app,arguments);
    const body=root.getElementById('editorInspectorBody');
    if(body){
      body.querySelectorAll('.inspectorSection').forEach(sec=>{
        const title=sec.querySelector('.inspectorSectionTitle');
        if(title&&title.textContent.trim().toLowerCase()==='audio')sec.classList.add('audioInspectorSection');
      });
    }
    return result;
  };

  /* -------------------------------------------------------------
     4) Video/image/text transform box must always have visible handles.
        The existing Section 1.7b transform logic already handles pointer
        math, including grab-offset movement and opposite-side anchoring.
     ------------------------------------------------------------- */
  const forceTransformVisible=()=>{
    const E=stateRef();
    const box=root.getElementById('editorTransformBox3');
    if(!box||!E)return;
    const c=(E.clips||[]).find(x=>x.id===E.selectedId);
    if(!c||!['video','image','text'].includes(c.type))return;
    box.querySelectorAll('.transformHandle').forEach(h=>{
      h.style.visibility='visible';
      h.style.opacity='1';
      h.style.display='block';
    });
    const rot=box.querySelector('.transformRotate');
    if(rot){rot.style.visibility='visible';rot.style.opacity='1';rot.style.display='grid';}
  };

  const observePreview=new MutationObserver(()=>{
    forceVideoLayerVisibility();
    forceTransformVisible();
  });
  const previewRoot=root.getElementById('editorPreviewFrame');
  if(previewRoot)observePreview.observe(previewRoot,{childList:true,subtree:true});

  ['resize','scroll'].forEach(ev=>window.addEventListener(ev,()=>requestAnimationFrame(forceTransformVisible),{passive:true}));
  root.addEventListener('pointerup',()=>requestAnimationFrame(forceTransformVisible),true);

  /* Media elements created later still get a visible video rule and correct gain. */
  root.addEventListener('loadedmetadata',e=>{
    if(e.target?.classList?.contains('previewLayer')&&e.target.tagName==='VIDEO'){
      const active=e.target.dataset.previewActive==='true';
      e.target.style.display=active?'block':'none';
      e.target.style.visibility=active?'visible':'hidden';
    }
    applyAllPreviewGains();
    forceTransformVisible();
  },true);

  /* First pass for an already-rendered editor. */
  forceVideoLayerVisibility();
  applyAllPreviewGains();
  forceTransformVisible();
})();

/* Editor reliability polish: clip contents are clipped to exact timeline geometry. */
{const s=document.createElement('style');s.id='vidkitEditorReliabilityCSS';s.textContent=String.raw`
.timelineClip{min-width:0!important}
.timelineClip.videoClip,.timelineClip.audioClip{overflow:hidden!important;min-width:0!important}
.timelineClip.videoClip .clipFace,.timelineClip.audioClip .clipFace{overflow:hidden!important;max-width:100%}
.timelineClip.compactClip .clipFace{overflow:hidden!important;max-width:100%!important}
.timelineClip.compactClip .timelineClipName,.timelineClip.compactClip .timelineClipTime,
.timelineClip.compactClip .mediaGlyph,.timelineClip.compactClip .clipWaveBg,
.timelineClip.compactClip .clipWave,.timelineClip.compactClip .timelineClipThumb,
.timelineClip.compactClip .clipFade,.timelineClip.compactClip .fadeHandle,
.timelineClip.compactClip .fadeTime{display:none!important}
.timelineClip.compactClip .durationHandle{width:5px!important;min-width:0!important;top:1px!important;bottom:1px!important;opacity:1!important;z-index:20!important}
.timelineClip.compactClip .durationHandle.left{left:0!important}
.timelineClip.compactClip .durationHandle.right{right:0!important}
#editorPreviewLayers .previewLayer[data-preview-active="false"]{display:none!important;visibility:hidden!important}
#editorPreviewLayers .previewLayer[data-preview-active="true"]{display:block!important;visibility:visible!important}
.editorInspector,.editorInspector *{box-sizing:border-box}
.editorInspector .textEditorCompact{min-width:0;width:100%;max-width:100%}
.editorInspector .textEditorCompact>*{min-width:0;max-width:100%}
.editorInspector .textEditorCompact textarea,.editorInspector .textEditorCompact select{max-width:100%;min-width:0}
`;document.head.appendChild(s);}

/* Coalesce preview refreshes so edits are visible immediately without rebuilding media. */
(()=>{
  let queued=false;
  const queueLiveRefresh=()=>{
    if(queued)return;queued=true;
    requestAnimationFrame(()=>{
      queued=false;
      if(!state?.editor||state.editor.playing)return;
      try{app.editorRefreshVisualTransform?.();}catch(_e){}
      Promise.resolve(app.editorSyncPlayback?.(false)).catch(()=>{});
    });
  };
  const render=app.editorRender;
  if(typeof render==='function')app.editorRender=function(){const r=render.apply(app,arguments);queueLiveRefresh();return r};
  ['editorSetText','editorSetTextFont','editorSetTextSize','editorSetTextOpacity','editorSetTextColor','editorSetTextPosition','editorSetVolume','editorSetClipDuration','editorResetTransform','editorCenterVisual','editorFitVisual'].forEach(name=>{
    const fn=app[name];if(typeof fn!=='function')return;
    app[name]=function(){const r=fn.apply(app,arguments);queueLiveRefresh();return r};
  });
})();

/* Trimmer interaction: playback remains live while both trim boundaries are adjustable. */
const trimVideoEl=document.getElementById('trimVideo');
trimVideoEl?.addEventListener('loadedmetadata',()=>{
  if(!state.trim.path)return;
  if(Number.isFinite(trimVideoEl.duration)&&trimVideoEl.duration>0){
    const actualDuration=trimVideoEl.duration;state.trim.duration=actualDuration;state.trim.previewReady=true;state.trim.previewFallbackRunning=false;state.trim.previewFailed=false;
    if(!state.trim.userAdjusted){state.trim.start=0;state.trim.end=actualDuration}
    else{state.trim.start=Math.min(state.trim.start,Math.max(0,actualDuration-app.trimFrameDuration()));state.trim.end=Math.min(state.trim.end,actualDuration);if(state.trim.end<=state.trim.start)state.trim.start=Math.max(0,state.trim.end-app.trimFrameDuration())}
  }
  app.trimRender();
  document.getElementById('trimPreviewNotice').classList.remove('error');
  document.getElementById('trimPreviewNotice').textContent='';
  document.getElementById('trimStatus').textContent='Ready. Play the video or drag either end of the selection.';
  try{trimVideoEl.currentTime=state.trim.start}catch(_e){}
});
trimVideoEl?.addEventListener('timeupdate',()=>{
  if(!state.trim.path)return;
  const t=state.trim,now=Math.max(0,Number(trimVideoEl.currentTime)||0);
  document.getElementById('trimCurrentTime').textContent=app.trimTimeText(now);
  const pos=document.getElementById('trimPosition');if(pos&&document.activeElement!==pos)pos.value=String(Math.min(t.duration,now));
  if(t.selectionPlayback&&t.loop&&t.end-t.start>0&&now>=t.end-.015){
    try{trimVideoEl.currentTime=t.start;trimVideoEl.play()}catch(_e){t.selectionPlayback=false;app.trimRender()}
  }
});
trimVideoEl?.addEventListener('play',()=>{if(state.trim.path)app.trimRender()});
trimVideoEl?.addEventListener('pause',()=>{if(state.trim.path){if(state.trim.selectionPlayback)state.trim.selectionPlayback=false;app.trimRender()}});
trimVideoEl?.addEventListener('ended',()=>{if(state.trim.path){state.trim.selectionPlayback=false;app.trimRender()}});
trimVideoEl?.addEventListener('error',async()=>{
  if(!state.trim.path||!trimVideoEl.currentSrc||trimVideoEl.currentSrc!==state.trim.url)return;
  const t=state.trim,source=t.path,notice=document.getElementById('trimPreviewNotice');
  if(!t.previewFallbackTried){
    t.previewFallbackTried=true;t.previewFallbackRunning=true;t.previewReady=false;
    notice.classList.remove('error');notice.textContent='Preparing a lightweight compatible preview… This does not change the source or exported quality.';
    document.getElementById('trimStatus').textContent='Converting a temporary preview for this format…';app.trimRender();
    try{
      const r=await api.prepare_trim_preview(source);
      if(state.trim.path!==source)return;
      t.previewFallbackRunning=false;
      if(!r?.ok||!r.url){t.previewFailed=true;notice.classList.add('error');notice.textContent='VidKit could not create a compatible preview. '+(r?.error||'Try using Fix a video to create a standard MP4.');document.getElementById('trimStatus').textContent='Preview unavailable; export is disabled so you can inspect the video first.';app.trimRender();return}
      t.url=r.url;trimVideoEl.src=r.url;trimVideoEl.load();notice.classList.remove('error');notice.textContent='Preview copy created. Playback controls now use a lightweight proxy; export still trims the original file.';
    }catch(err){if(state.trim.path!==source)return;t.previewFallbackRunning=false;t.previewFailed=true;notice.classList.add('error');notice.textContent='Could not prepare a compatible preview: '+String(err);document.getElementById('trimStatus').textContent='Preview unavailable; export is disabled.';app.trimRender()}
    return;
  }
  t.previewReady=false;t.previewFailed=true;app.trimRender();notice.classList.add('error');notice.textContent='The Windows preview decoder could not play this video, even after preparing a compatible preview. Export is disabled so you can inspect the source before trimming.';document.getElementById('trimStatus').textContent='Preview unavailable.';
});
document.getElementById('trimPosition')?.addEventListener('input',e=>{if(state.trim.selectionPlayback){state.trim.selectionPlayback=false;trimVideoEl?.pause()}app.trimSeek(e.target.value)});
document.getElementById('trimStartRange')?.addEventListener('input',e=>app.trimSetBoundary('start',e.target.value));
document.getElementById('trimEndRange')?.addEventListener('input',e=>app.trimSetBoundary('end',e.target.value));
document.getElementById('trimStartTime')?.addEventListener('change',e=>{
  let n=app.trimParseTime(e.target.value);if(!Number.isFinite(n))n=state.trim.start;
  app.trimSetBoundary('start',n);if(state.trim.path)document.getElementById('trimStatus').textContent='Start time updated.';
});
document.getElementById('trimEndTime')?.addEventListener('change',e=>{
  let n=app.trimParseTime(e.target.value);if(!Number.isFinite(n))n=state.trim.end;
  app.trimSetBoundary('end',n);if(state.trim.path)document.getElementById('trimStatus').textContent='End time updated.';
});
document.getElementById('trimLoop')?.addEventListener('change',e=>{state.trim.loop=!!e.target.checked;const v=document.getElementById('trimVideo');if(state.trim.selectionPlayback&&!v.paused&&state.trim.loop&&(v.currentTime<state.trim.start||v.currentTime>=state.trim.end-.015)){try{v.currentTime=state.trim.start}catch(_e){}}if(state.trim.path)document.getElementById('trimStatus').textContent=state.trim.loop?'Repeating the selected section.':'Playing the full source when you press Play.';});
document.getElementById('trimModeFast')?.addEventListener('change',()=>app.trimRender());
document.getElementById('trimModeReencode')?.addEventListener('change',()=>app.trimRender());



/* VidKit Core Reliability 2.0: media-clock playback, content-sized text transforms,
   codec proxy fallback, compact controls, and export state preservation. */
{
  const style=document.createElement('style');
  style.id='vidkitCoreReliabilityCSS';
  style.textContent=`
    /* Text transforms must operate on the text bounds, not rotate/scale the whole frame. */
    #editorPreviewLayers .previewTextLayer{
      inset:auto!important;left:50%!important;top:50%!important;right:auto!important;bottom:auto!important;
      width:max-content!important;height:auto!important;min-width:0!important;
      max-width:88%!important;min-height:0!important;padding:0!important;margin:0!important;
      display:flex;align-items:center;justify-content:center;overflow-wrap:anywhere;
      white-space:pre-wrap;text-align:center;line-height:1.08;
      text-shadow:0 2px 8px #0008;font-weight:700;box-sizing:border-box;
    }
    #editorPreviewLayers .previewTextLayer[data-preview-active="true"]{display:flex!important;visibility:visible!important}
    #editorPreviewLayers .previewTextLayer[data-preview-active="false"]{display:none!important;visibility:hidden!important}
    #editorPreviewLayers video.previewLayer{background:transparent!important}
    #editorPreviewLayers video.previewLayer[data-preview-active="false"]{display:none!important;visibility:hidden!important}
    #editorPreviewLayers video.previewLayer[data-preview-active="true"]{display:block!important;visibility:visible!important}
    .previewLoadingPill{display:none;align-items:center;gap:7px;padding:6px 9px;border-radius:8px;border:1px solid #24583a;background:#071b11;color:#bde8cb;font-size:10px;white-space:nowrap}
    .previewLoadingPill.show{display:inline-flex}
    .previewLoadingPill:before{content:'';width:8px;height:8px;border:1.5px solid #426f52;border-top-color:#35e58a;border-radius:50%;animation:vidkitLoadSpin .7s linear infinite}
    @keyframes vidkitLoadSpin{to{transform:rotate(360deg)}}
    .editorInspector{grid-template-columns:minmax(112px,142px) minmax(0,1fr)!important;gap:10px!important}
    .editorInspector .inspectorBody{grid-template-columns:repeat(3,minmax(0,1fr))!important;grid-auto-rows:min-content!important;align-items:start!important;gap:7px!important}
    #editorInspectorBody{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:min-content;gap:7px;align-items:start}
    #editorInspectorBody>.inspectorSection{min-width:0;margin:0;padding:9px;background:#071a10;border:1px solid #163f29;border-radius:10px;align-self:start}
    #editorInspectorBody>.inspectorSection:has(.inspectorMeta),#editorInspectorBody>.inspectorSection:has(.missingNotice){grid-column:1/-1}
    #editorInspectorBody .textInspectorSection + .inspectorSection:has(.transformMini),#editorInspectorBody .textInspectorSection + .inspectorSection:has(.transformMini) + .inspectorSection{display:none!important}
    #editorInspectorBody .inspectorSectionTitle{margin-bottom:7px;font-size:9px}
    #editorInspectorBody .textEditorCompact{display:grid;grid-template-columns:minmax(0,1fr) minmax(115px,.55fr);gap:8px;align-items:end}
    #editorInspectorBody .compactField{display:grid;gap:5px;min-width:0;color:#8fbba0;font-size:10px}
    #editorInspectorBody .compactField textarea,#editorInspectorBody .compactField select{width:100%;min-width:0;max-width:100%;border:1px solid #214d33;border-radius:8px;background:#06150c;color:#e6f8ec;padding:8px 9px;font:500 12px Inter,Fira,sans-serif;outline:none}
    #editorInspectorBody .compactField textarea{resize:vertical;min-height:54px;max-height:100px;line-height:1.35}
    #editorInspectorBody .compactField select{height:36px}
    #editorInspectorBody .compactField textarea:focus,#editorInspectorBody .compactField select:focus{border-color:#35e58a;box-shadow:0 0 0 2px #35e58a16}
    #editorInspectorBody .textInspectorSection .compactRange{display:grid;grid-template-columns:65px minmax(0,1fr) 38px;gap:8px;align-items:center;margin-top:8px!important}
    #editorInspectorBody .textInspectorSection .compactRange>span{font-size:10px;color:#91bca1}
    #editorInspectorBody .textInspectorSection .compactRange>b{font-size:10px;color:#d4efdc;text-align:right;font-variant-numeric:tabular-nums}
    /* A compact editor inspector: don't retain empty duplicate transform/duration cards for text. */
    #editorInspectorBody:has(.textInspectorSection)>.inspectorSection:has(.transformMini),
    #editorInspectorBody:has(.textInspectorSection)>.inspectorSection:has(.cardHint):not(.textInspectorSection):not(:has(.inspectorMeta)):not(:has(.inspectorActions)):not(:has(.missingNotice)){display:none!important}
    #editorInspectorBody input[type=range]{appearance:none!important;-webkit-appearance:none!important;width:100%;min-width:0;height:20px;margin:0;background:transparent!important;accent-color:#35e58a!important;cursor:pointer}
    #editorInspectorBody input[type=range]::-webkit-slider-runnable-track{height:5px;border-radius:99px;background:linear-gradient(90deg,#1b5636,#2f8051);border:1px solid #245639}
    #editorInspectorBody input[type=range]::-webkit-slider-thumb{appearance:none!important;-webkit-appearance:none!important;width:13px;height:13px;margin-top:-5px;border-radius:50%;background:#55e99d;border:2px solid #06180f;box-shadow:0 0 0 1px #35e58a}
    #editorInspectorBody input[type=range]::-moz-range-track{height:5px;border-radius:99px;background:#245639;border:1px solid #245639}
    #editorInspectorBody input[type=range]::-moz-range-thumb{width:11px;height:11px;border-radius:50%;background:#55e99d;border:2px solid #06180f;box-shadow:0 0 0 1px #35e58a}
    .vidkitColorPalette{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .vidkitColorChip{width:23px;height:23px;padding:0;border:1px solid #456f55;border-radius:7px;box-shadow:inset 0 0 0 2px #06160d;cursor:pointer}
    .vidkitColorChip[aria-pressed="true"]{outline:2px solid #65f0aa;outline-offset:2px}
    .vidkitCustomColor{width:25px;height:25px;border:1px dashed #477558;border-radius:7px;background:#0b2818;color:#ccebd7;font-size:15px;display:grid;place-items:center;cursor:pointer}
    .vidkitCustomPicker{position:absolute;z-index:80;top:calc(100% + 6px);left:0;width:min(245px,80vw);padding:9px;display:grid;gap:8px;background:#081b11;border:1px solid #2a6743;border-radius:10px;box-shadow:0 14px 32px #0009}
    .vidkitCustomPickerRow{display:grid;grid-template-columns:26px minmax(0,1fr);gap:7px;align-items:center}
    .vidkitCustomPreview{width:26px;height:26px;border:1px solid #72937c;border-radius:6px}
    .vidkitHexInput{min-width:0;width:100%;height:30px;border:1px solid #28563a;border-radius:7px;padding:0 8px;background:#04140b;color:#e5f7eb;font:600 12px ui-monospace,Consolas,monospace;text-transform:uppercase;outline:none}
    .vidkitHexInput:focus{border-color:#35e58a}
    .vidkitCustomPickerActions{display:flex;justify-content:flex-end;gap:6px}
    .vidkitCustomPickerActions button{min-height:28px;padding:5px 9px;font-size:10px}
    .textStyleActions{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:10px}
    .textStyleActions .textColorField{position:relative;display:flex;align-items:center;gap:8px;margin-right:auto}
    .textStyleActions .textColorField>span{white-space:nowrap}
    .editorInspector .quickEditBtn,.editorInspector .secondary,.editorInspector .ghost{min-height:29px;padding:6px 9px;border-radius:8px;font-size:10px}
    .editorInspector .compactQuick .inspectorActions{gap:6px}
    #editorInspectorBody input[type=range]::-moz-range-thumb{appearance:none;width:13px;height:13px;border-radius:50%;background:#55e99d;border:2px solid #06180f;box-shadow:0 0 0 1px #35e58a}
    #editorInspectorBody .textColorField input[type=color]{display:none!important}
    #editorInspectorBody .vidkitCustomPicker{left:0;right:auto;max-width:calc(100vw - 36px)}
    #editorInspectorBody .textInspectorSection .cardHint{font-size:10px;line-height:1.4;color:#749d83;margin-top:6px!important}
    @media(max-width:1050px){.editorInspector{grid-template-columns:110px minmax(0,1fr)!important}.editorInspector .inspectorBody,#editorInspectorBody{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
    @media(max-width:700px){.editorInspector{grid-template-columns:minmax(0,1fr)!important}.editorInspector .inspectorBody,#editorInspectorBody{grid-template-columns:minmax(0,1fr)!important}.editorInspector .inspectorHeader{margin-bottom:2px}}
    @media(max-width:620px){#editorInspectorBody>.inspectorSection{grid-column:1!important}#editorInspectorBody .textEditorCompact{grid-template-columns:minmax(0,1fr)}}
  `;
  document.head.appendChild(style);
}

(()=>{
  const root=document;
  const getE=()=>state?.editor;
  const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const isActive=(c,t)=>t>=num(c.start)-0.0005&&t<num(c.start)+num(c.duration)-0.0005;
  let rafId=0,lastFrame=0,lastSync=0,lastMasterId='',playRequestSeq=0;
  let lastLoadingMessage='';
  const proxyUrlByPath=new Map();
  let proxyBuilds=new Map();

  function ensureLoadingPill(){
    const controls=root.querySelector('.previewControls');if(!controls)return null;
    let pill=root.getElementById('editorPlaybackLoading');
    if(!pill){pill=document.createElement('span');pill.id='editorPlaybackLoading';pill.className='previewLoadingPill';pill.textContent='Loading video…';const readout=controls.querySelector('.timeReadout');if(readout)controls.insertBefore(pill,readout);else controls.appendChild(pill)}
    return pill;
  }
  function setLoading(loading,label='Loading video…'){
    const p=ensureLoadingPill();if(!p)return;p.textContent=label;p.classList.toggle('show',!!loading);
  }
  function clipsAt(t,type){
    const E=getE();if(!E)return[];
    return (E.clips||[]).filter(c=>(!type||c.type===type)&&!c.missing&&isActive(c,t));
  }
  function findLayer(c,tag='video'){
    return [...root.querySelectorAll(`#editorPreviewLayers ${tag}.previewLayer`)].find(el=>String(el.dataset.previewClipId)===String(c.id))||null;
  }
  function masterVideo(E){
    const vs=(E.clips||[]).filter(c=>c.type==='video'&&!c.missing&&c.path&&isActive(c,E.playhead));
    if(!vs.length)return null;
    const sticky=vs.find(c=>String(c.id)===lastMasterId);if(sticky)return sticky;
    // Prefer the earliest-starting base clip so brief overlay videos do not change the clock.
    vs.sort((a,b)=>num(a.start)-num(b.start)||(E.tracks.findIndex(t=>t.id===b.trackId)-E.tracks.findIndex(t=>t.id===a.trackId)));
    return vs[0];
  }
  function masterAudio(E){
    const as=(E.clips||[]).filter(c=>c.type==='audio'&&!c.missing&&c.path&&isActive(c,E.playhead));
    if(!as.length)return null;
    const sticky=as.find(c=>String(c.id)===lastMasterId);if(sticky)return sticky;
    as.sort((a,b)=>num(a.start)-num(b.start));return as[0];
  }
  function requestPlay(media){
    if(!media||!media.getAttribute('src')||media.dataset.vidkitPlayPending==='1'||!getE()?.playing)return;
    media.dataset.vidkitPlayPending='1';
    try{
      const p=media.play();
      if(p&&typeof p.then==='function')p.catch(err=>{
        const E=getE();
        // AbortError is expected when timeline scrubbing changes source time.
        if(err?.name==='AbortError'||!E?.playing)return;
        E.playing=false;lastFrame=0;setLoading(false);
        root.querySelectorAll('#editorPreviewLayers video.previewLayer,#editorPreviewAudioLayers audio').forEach(m=>{try{m.pause()}catch(_e){}});
        app.editorUpdatePlayButton?.();app.editorToast?.('Playback could not start. Wait for the video to finish loading, then press Play again.');
      }).finally(()=>{delete media.dataset.vidkitPlayPending});
      else delete media.dataset.vidkitPlayPending;
    }catch(_e){delete media.dataset.vidkitPlayPending}
  }
  function activeMediaForPlay(E){
    const v=masterVideo(E);if(v){const el=findLayer(v);if(el&&el.getAttribute('src'))return el;}
    const a=masterAudio(E);if(a){const el=[...root.querySelectorAll('#editorPreviewAudioLayers audio[data-audio-clip-id]')].find(x=>String(x.dataset.audioClipId)===String(a.id));if(el&&el.getAttribute('src'))return el;}
    return null;
  }
  function pausePreviewMedia(){
    root.querySelectorAll('#editorPreviewLayers video.previewLayer,#editorPreviewAudioLayers audio,#editorVideo,#editorAudio').forEach(m=>{try{m.pause()}catch(_e){}});
  }
  function addProxyFallback(video){
    const id=String(video.dataset.previewClipId||'');const E=getE();const c=(E?.clips||[]).find(x=>String(x.id)===id);if(!c||!c.path||video.dataset.previewFallbackTried==='1')return;
    video.dataset.previewFallbackTried='1';setLoading(true,'Preparing video preview…');
    if(proxyUrlByPath.has(String(c.path))){
      video.src=proxyUrlByPath.get(String(c.path));video.dataset.previewUsingProxy='1';video.load();return;
    }
    if(proxyBuilds.has(String(c.path))){proxyBuilds.get(String(c.path)).then(url=>{if(url&&root.contains(video)){video.src=url;video.dataset.previewUsingProxy='1';video.load()}else setLoading(false)});return}
    const promise=(async()=>{
      try{const r=await api.prepare_trim_preview(c.path);if(r?.ok&&r.url){proxyUrlByPath.set(String(c.path),r.url);return r.url}return ''}
      catch(_e){return ''}
      finally{proxyBuilds.delete(String(c.path))}
    })();proxyBuilds.set(String(c.path),promise);
    promise.then(url=>{
      if(!url){setLoading(false);app.editorToast?.('VidKit could not prepare a playable preview for this file. Try Fix a video, then reopen it.');return}
      if(root.contains(video)){video.src=url;video.dataset.previewUsingProxy='1';video.classList.remove('mediaLoadError');video.load();}
    });
  }

  function normalizeTextLayerGeometry(){
    const E=getE();if(!E)return;const frame=root.getElementById('editorPreviewFrame');if(!frame)return;const fr=frame.getBoundingClientRect();
    root.querySelectorAll('#editorPreviewLayers .previewTextLayer').forEach(el=>{
      const c=(E.clips||[]).find(x=>String(x.id)===String(el.dataset.previewClipId));if(!c)return;
      const t=c.transform||{x:0,y:0,scale:1,rotation:0};
      el.style.position='absolute';el.style.left='50%';el.style.top='50%';el.style.right='auto';el.style.bottom='auto';
      el.style.inset='auto';el.style.width='max-content';el.style.height='auto';el.style.minWidth='0';el.style.maxWidth='88%';el.style.minHeight='0';el.style.padding='0';el.style.margin='0';
      el.style.display=isActive(c,E.playhead)?'flex':'none';el.style.visibility=isActive(c,E.playhead)?'visible':'hidden';
      el.style.alignItems='center';el.style.justifyContent='center';el.style.overflowWrap='anywhere';el.style.whiteSpace='pre-wrap';
      el.style.fontFamily=c.fontFamily||'Inter,Fira,sans-serif';el.style.fontSize=Math.max(8,Math.min(180,num(c.fontSize,42)))+'px';
      el.style.color=c.color||'#ffffff';el.style.opacity=Math.max(.05,Math.min(1,num(c.opacity,1)));el.textContent=c.text||'Text';
      const tx=num(t.x)*fr.width/100,ty=num(t.y)*fr.height/100,sc=Math.max(.1,Math.min(5,num(t.scale,1))),rot=num(t.rotation);
      el.style.transform=`translate(calc(-50% + ${tx}px),calc(-50% + ${ty}px)) scale(${sc}) rotate(${rot}deg)`;el.style.transformOrigin='center center';
    });
  }
  const oldVisualRefresh=app.editorRefreshVisualTransform;
  app.editorRefreshVisualTransform=function(){normalizeTextLayerGeometry();try{oldVisualRefresh?.apply(app,arguments)}catch(_e){}normalizeTextLayerGeometry();refreshBox();};
  function refreshBox(){
    const E=getE(),box=root.getElementById('editorTransformBox3'),frame=root.getElementById('editorPreviewFrame');if(!E||!box||!frame)return;
    const c=(E.clips||[]).find(x=>String(x.id)===String(E.selectedId));if(!c||!['video','image','text'].includes(c.type)||!isActive(c,E.playhead)){box.classList.add('hidden');return}
    const fr=frame.getBoundingClientRect(),t=c.transform||{x:0,y:0,scale:1,rotation:0};let bw=0,bh=0;
    if(c.type==='text'){const el=[...root.querySelectorAll('.previewTextLayer')].find(x=>String(x.dataset.previewClipId)===String(c.id));bw=Math.max(20,el?.offsetWidth||160);bh=Math.max(20,el?.offsetHeight||40)}
    else {let w=num(c.width,16),h=num(c.height,9);if(c.type==='image'){const im=findLayer(c,'img');if(im?.naturalWidth){w=im.naturalWidth;h=im.naturalHeight}}const ar=w/Math.max(1,h);if(ar>fr.width/fr.height){bw=fr.width;bh=bw/ar}else{bh=fr.height;bw=bh*ar}}
    const sc=Math.max(.1,Math.min(5,num(t.scale,1))),w=bw*sc,h=bh*sc,cx=fr.width/2+num(t.x)*fr.width/100,cy=fr.height/2+num(t.y)*fr.height/100;
    box.classList.remove('hidden');box.style.left=(cx-w/2)+'px';box.style.top=(cy-h/2)+'px';box.style.width=w+'px';box.style.height=h+'px';box.style.transform=`rotate(${num(t.rotation)*Math.PI/180}rad)`;box.style.transformOrigin='center center';
  }

  function syncControls(){app.editorUpdatePlayButton?.();app.editorRenderTimeOnly?.();normalizeTextLayerGeometry();refreshBox();}
  function scheduleTick(){const E=getE();if(!E?.playing)return;if(rafId)cancelAnimationFrame(rafId);rafId=requestAnimationFrame(()=>app.editorTick?.())}
  app.editorTick=function(){
    const E=getE();if(!E?.playing){rafId=0;return}
    const now=performance.now();let dt=lastFrame?Math.min(.1,Math.max(0,(now-lastFrame)/1000)):0;lastFrame=now;E.lastTick=now;
    const total=app.editorDuration?.()||0;let wait=false;
    const mv=masterVideo(E);
    if(mv){
      lastMasterId=String(mv.id);const el=findLayer(mv);
      if(!el||!el.getAttribute('src')){wait=true;setLoading(true,'Loading video…')}
      else if(el.readyState<2||el.seeking||el.dataset.vidkitBuffering==='1'){wait=true;setLoading(true,'Loading video…');if(el.readyState>=2&&!el.seeking)requestPlay(el)}
      else if(el.ended){E.playhead=Math.min(total,E.playhead+dt);setLoading(false)}
      else if(el.paused){wait=true;setLoading(true,'Starting video…');requestPlay(el)}
      else{E.playhead=Math.max(num(mv.start),Math.min(total,num(mv.start)+Math.max(0,(Number(el.currentTime)||0)-num(mv.sourceStart))));setLoading(false)}
    }else{
      const ma=masterAudio(E);
      if(ma){
        lastMasterId=String(ma.id);const el=[...root.querySelectorAll('#editorPreviewAudioLayers audio[data-audio-clip-id]')].find(x=>String(x.dataset.audioClipId)===String(ma.id));
        if(!el||!el.getAttribute('src')||el.readyState<2||el.seeking){wait=true;setLoading(true,'Loading audio…')}
        else if(el.ended){E.playhead=Math.min(total,E.playhead+dt);setLoading(false)}
        else if(el.paused){wait=true;setLoading(true,'Starting audio…');requestPlay(el)}
        else{E.playhead=Math.max(num(ma.start),Math.min(total,num(ma.start)+Math.max(0,(Number(el.currentTime)||0)-num(ma.sourceStart))));setLoading(false)}
      }else{E.playhead=Math.min(total,E.playhead+dt);lastMasterId='';setLoading(false)}
    }
    // Keep other stacked media/standalone audio synchronized, but do not rebuild nodes every frame.
    if(now-lastSync>100||wait){lastSync=now;Promise.resolve(app.editorSyncPlayback?.(false)).then(()=>{normalizeTextLayerGeometry();refreshBox();app.editorApplyPreviewGains?.()}).catch(()=>{});}
    syncControls();
    if(E.playhead>=total-.005){E.playhead=total;E.playing=false;lastFrame=0;pausePreviewMedia();setLoading(false);syncControls();return}
    E.raf=requestAnimationFrame(()=>app.editorTick());rafId=E.raf;
  };

  const oldToggleFinal=app.editorTogglePlay;
  app.editorTogglePlay=function(){
    const E=getE();if(!E)return;
    if(E.playing){E.playing=false;lastFrame=0;if(rafId)cancelAnimationFrame(rafId);rafId=0;pausePreviewMedia();setLoading(false);syncControls();Promise.resolve(app.editorSyncPlayback?.(false)).then(()=>{normalizeTextLayerGeometry();refreshBox()});return}
    if(!((E.clips||[]).some(c=>(c.type==='video'||c.type==='image')&&!c.missing&&c.path))){app.editorToast?.('Add a video or image before playing the preview.');return}
    if(E.playhead>=(app.editorDuration?.()||0)-.005)E.playhead=0;
    // Resume Web Audio in the same user gesture to avoid WebView autoplay rejection.
    app.editorResumeAudioContext?.();E.playing=true;lastFrame=performance.now();lastSync=0;
    app.editorSyncPlayback?.(true);app.editorApplyPreviewGains?.();
    root.querySelectorAll('#editorPreviewLayers video.previewLayer[data-preview-active="true"],#editorPreviewAudioLayers audio').forEach(requestPlay);
    setLoading(true,'Loading video…');syncControls();app.editorTick();
  };

  // The media clock, not a wall-clock timer, controls playback. Buffering freezes playhead movement.
  ['waiting','stalled','seeking'].forEach(name=>root.addEventListener(name,e=>{
    const m=e.target;if(!m?.matches?.('#editorPreviewLayers video.previewLayer,#editorPreviewAudioLayers audio'))return;
    m.dataset.vidkitBuffering='1';
    const E=getE();
    const isActive=m.tagName==='VIDEO'?m.dataset.previewActive==='true':(app.editorClipAtTime?.(E?.playhead,'audio')?.id===m.dataset.audioClipId);
    if(isActive)setLoading(true,m.tagName==='AUDIO'?'Loading audio…':'Loading video…');
    if(name!=='seeking'&&m.tagName==='VIDEO'&&isActive&&m.dataset.previewUsingProxy!=='1'){
      clearTimeout(m._vidkitStallTimer);
      const expectedSrc=m.currentSrc||m.src;
      m._vidkitStallTimer=setTimeout(()=>{
        if(!root.contains(m)||(m.currentSrc||m.src)!==expectedSrc)return;
        if(m.dataset.vidkitBuffering==='1'&&(m.readyState<3||m.networkState===3))addProxyFallback(m);
      },8000);
    }
  },true));
  ['playing','canplay','seeked','loadeddata'].forEach(name=>root.addEventListener(name,e=>{
    const m=e.target;if(!m?.matches?.('#editorPreviewLayers video.previewLayer,#editorPreviewAudioLayers audio'))return;
    if(name==='playing'||(name==='canplay'&&m.readyState>=2)||name==='seeked'||(name==='loadeddata'&&m.readyState>=2)){
      delete m.dataset.vidkitBuffering;clearTimeout(m._vidkitStallTimer);
    }
    if(getE()?.playing){requestPlay(m);scheduleTick()}
    const anyBuffering=[...root.querySelectorAll('#editorPreviewLayers video.previewLayer[data-preview-active="true"],#editorPreviewAudioLayers audio')].some(x=>x.dataset.vidkitBuffering==='1'||x.readyState<2);
    if(!anyBuffering)setLoading(false);
  },true));
  root.addEventListener('ended',e=>{const m=e.target;if(m?.matches?.('#editorPreviewLayers video.previewLayer,#editorPreviewAudioLayers audio')){delete m.dataset.vidkitBuffering;scheduleTick()}},true);
  root.addEventListener('error',e=>{
    const v=e.target;if(!v?.matches?.('#editorPreviewLayers video.previewLayer'))return;
    if(v.dataset.previewFallbackTried==='1'&&v.dataset.previewUsingProxy==='1'){
      clearTimeout(v._vidkitStallTimer);setLoading(false);
      const warning=root.getElementById('editorPreviewWarning');
      if(warning){warning.textContent='This file still cannot be decoded for preview. Use Fix a video to make a compatible copy; the original file is unchanged.';warning.classList.add('show')}
      return;
    }
    addProxyFallback(v);
  },true);
  root.addEventListener('loadeddata',e=>{const v=e.target;if(v?.matches?.('#editorPreviewLayers video.previewLayer')){v.classList.remove('mediaLoadError');delete v.dataset.vidkitBuffering;if(getE()?.playing)requestPlay(v);normalizeTextLayerGeometry();refreshBox()}},true);

  // Rebind the latest rendering entry points so visual edits appear without pressing Play.
  const oldSyncFinal=app.editorSyncPlayback;
  app.editorSyncPlayback=async function(force=false){const r=await oldSyncFinal.apply(app,arguments);normalizeTextLayerGeometry();refreshBox();app.editorApplyPreviewGains?.();return r};
  const oldRenderFinal=app.editorRender;
  app.editorRender=function(){const r=oldRenderFinal.apply(app,arguments);requestAnimationFrame(()=>{normalizeTextLayerGeometry();refreshBox();enhanceColorPalette()});return r};
  const oldSetTimeFinal=app.editorSetTimelineTime;
  if(oldSetTimeFinal)app.editorSetTimelineTime=async function(t){const r=await oldSetTimeFinal.apply(app,arguments);normalizeTextLayerGeometry();refreshBox();return r};
  const originalSetVolume=app.editorSetVolume;
  app.editorSetVolume=function(id,value){const r=originalSetVolume?.apply(app,arguments);app.editorApplyPreviewGains?.();return r};

  // Simple palette for common colors; the native picker is available only behind Custom.
  const palette=['#ffffff','#111827','#35e58a','#f59e0b','#ef4444','#3b82f6','#a78bfa'];
  window.vidkitApplyTextColor=function(id,color,button){app.editorSetTextColor(id,color);const field=button?.closest('.textColorField');if(field){field.querySelectorAll('.vidkitColorChip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.color===color?'true':'false'));field.querySelector('.vidkitCustomColor')?.style.setProperty('background',color)}};
  window.vidkitOpenCustomColor=function(id,btn){
    const field=btn?.closest('.textColorField');if(!field)return;
    const existing=field.querySelector('.vidkitCustomPicker');if(existing){existing.remove();return}
    const panel=document.createElement('div');panel.className='vidkitCustomPicker';
    const row=document.createElement('div');row.className='vidkitCustomPickerRow';
    const swatch=document.createElement('span');swatch.className='vidkitCustomPreview';swatch.style.background=field.dataset.color||'#ffffff';
    const input=document.createElement('input');input.className='vidkitHexInput';input.type='text';input.value=field.dataset.color||'#ffffff';input.maxLength=7;input.spellcheck=false;input.setAttribute('aria-label','Hex color');input.placeholder='#35E58A';
    input.addEventListener('input',()=>{const v=input.value.trim();if(/^#[0-9a-fA-F]{6}$/.test(v))swatch.style.background=v});
    row.append(swatch,input);
    const actions=document.createElement('div');actions.className='vidkitCustomPickerActions';
    const apply=document.createElement('button');apply.type='button';apply.className='secondary';apply.textContent='Apply';
    const cancel=document.createElement('button');cancel.type='button';cancel.className='ghost';cancel.textContent='Cancel';
    apply.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const v=input.value.trim();if(!/^#[0-9a-fA-F]{6}$/.test(v)){input.setCustomValidity('Enter a color like #35E58A');input.reportValidity();return}field.dataset.color=v;vidkitApplyTextColor(id,v,btn);btn.style.background=v;panel.remove()});
    cancel.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();panel.remove()});
    actions.append(apply,cancel);panel.append(row,actions);field.appendChild(panel);input.focus();input.select();
  };
  function enhanceColorPalette(){
    const E=getE();if(!E)return;const c=(E.clips||[]).find(x=>String(x.id)===String(E.selectedId)&&x.type==='text');if(!c)return;
    const field=root.querySelector('#editorInspectorBody .textColorField');if(!field||field.dataset.paletteReady==='1')return;
    const id=esc(c.id),current=c.color||'#ffffff';field.dataset.paletteReady='1';field.dataset.color=current;
    const oldInput=field.querySelector('input[type="color"]');if(oldInput){oldInput.style.position='absolute';oldInput.style.width='1px';oldInput.style.height='1px';oldInput.style.opacity='0';oldInput.style.pointerEvents='none';oldInput.tabIndex=-1}
    const paletteWrap=document.createElement('div');paletteWrap.className='vidkitColorPalette';
    palette.forEach(col=>{const b=document.createElement('button');b.type='button';b.className='vidkitColorChip';b.dataset.color=col;b.style.background=col;b.title=col;b.setAttribute('aria-label','Set text color '+col);b.setAttribute('aria-pressed',col.toLowerCase()===current.toLowerCase()?'true':'false');b.onclick=()=>{field.dataset.color=col;vidkitApplyTextColor(c.id,col,b)};paletteWrap.appendChild(b)});
    const custom=document.createElement('button');custom.type='button';custom.className='vidkitCustomColor';custom.textContent='+';custom.title='Custom color';custom.setAttribute('aria-label','Choose custom text color');custom.style.background=current;custom.onclick=()=>vidkitOpenCustomColor(c.id,custom);paletteWrap.appendChild(custom);
    field.appendChild(paletteWrap);
  }
  const insp=root.getElementById('editorInspectorBody');if(insp)new MutationObserver(()=>requestAnimationFrame(enhanceColorPalette)).observe(insp,{childList:true,subtree:true});
  requestAnimationFrame(()=>{normalizeTextLayerGeometry();refreshBox();enhanceColorPalette()});
})();

