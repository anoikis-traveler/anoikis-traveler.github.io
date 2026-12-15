/* Galaxy SOV. Project local surfaces with Galaxy's own perspective and camera.
   No WebGL or data requests until the player enables SOV. */
{
const assetBase=document.currentScript.src;
window.createGalaxySov = function({hud,G,redraw,dist,vex,focus}){
  const button=hud.querySelector('#gxSov'), panel=document.createElement('section');
  panel.className='gx-sov';panel.hidden=true;
  panel.innerHTML=`
    <div class="sov-row"><strong>Sovereignty</strong><button type="button" class="sov-focus" title="Centre on filtered territories">Focus</button><button type="button" class="sov-close" aria-label="Close sovereignty">×</button></div>
    <div class="sov-row"><select aria-label="Sovereignty colours" class="sov-palette"><option value="bloc">Coalitions</option><option value="alliance">Alliances</option></select>
    <select aria-label="Territory display" class="sov-mode"><option value="solid">Volumes</option><option value="mesh">Mesh</option><option value="points">Points</option></select></div>
    <select class="sov-bloc" aria-label="Filter by coalition"></select>
    <select class="sov-owner" aria-label="Filter by alliance"></select>
    <div class="sov-row"><label>Opacity <input type="range" min="5" max="90" value="44"></label><output>44%</output></div>
    <div class="sov-row"><label><input type="checkbox" checked> Alliance names</label><input type="color" title="Selected alliance colour" aria-label="Selected alliance colour" hidden></div>
    <small class="sov-status" role="status">Loading…</small>
    <small>Estimated borders · <a target="_blank" rel="noopener" href="https://github.com/CatsEye-EVE/CatsEye/blob/main/data/coalitions.json">Cat’s Eye coalitions</a> are not standings. Grey = unknown.</small>`;
  (hud.querySelector('.gx-top')||hud).after(panel);
  const el=s=>panel.querySelector(s), palette=el('.sov-palette'),mode=el('.sov-mode'),bloc=el('.sov-bloc'),owner=el('.sov-owner');
  const opacity=el('[type=range]'),labels=el('[type=checkbox]'),picker=el('[type=color]'),status=el('.sov-status');
  const index=new Map(G.id.map((id,i)=>[Number(id),i]));
  const hues=new Map([['Imperium',25],['Winter Coalition',181],['The Initiative.',248],['SWOMP',330],['PROB + X.I.X',92],['Outer Passage',50]]);
  const custom=new Map(), bySystem=new Map();
  let active=false,groups=[],snapshot=null,worker=null,layer=null,lastCheck=0,loading=false,dirty=0,fallback=false;
  const refresh=()=>{dirty++;redraw()};
  const c=document.createElement('canvas');c.width=c.height=1;
  const colorCtx=c.getContext('2d');
  function colour(h,l){
    colorCtx.fillStyle='hsl('+h+' 82% '+l+'%)';return colorCtx.fillStyle;
  }
  function options(select,items){
    const old=select.value;
    select.replaceChildren(...items.map(([name,id])=>new Option(name,id)));
    if(items.some(([,id])=>id===old))select.value=old;
  }
  function filter(){
    const available=groups.filter(g=>!bloc.value || (g.bloc||'?')===bloc.value);
    options(owner,[['All alliances · '+available.length,''],...available.map(g=>[g.name+' · '+g.points.length,String(g.id)])]);
    for(const g of groups){
      g.show=available.includes(g)&&(!owner.value||owner.value===String(g.id));
      g.color=palette.value==='bloc'?g.coalColor:custom.get(g.id)||g.ownColor;
      g.rgb=[1,3,5].map(i=>parseInt(g.color.slice(i,i+2),16)/255);
    }
    const selected=groups.find(g=>String(g.id)===owner.value);
    picker.hidden=!selected||palette.value!=='alliance';
    if(selected)picker.value=selected.color;
    refresh();
  }
  function note(text=''){
    const date=snapshot?'SOV '+snapshot.sov.slice(0,10)+' · Coalitions '+snapshot.coalitions.slice(0,10):'';
    status.textContent=[date,text||(fallback?'WebGL unavailable · points only':'')].filter(Boolean).join(' — ');
  }
  function install(data){
    const counts=new Map();
    const next=data.groups.map(g=>{
      const points=g.ids.map(id=>index.get(id)).filter(i=>i!=null&&!G.regions[G.r[i]][3]);
      const n=counts.get(g.bloc)||0;counts.set(g.bloc,n+1);
      const hue=hues.get(g.bloc)??(counts.size*137)%360;
      const coalColor=g.bloc?colour(hue,[56,71,44,63,78,50,67,39,74][n%9]):'#778ba4';
      // Anchor labels near an actual concentration of systems, never in the gap between pockets.
      let anchor=points[0],max=0;
      for(const i of points){
        let near=0;
        for(const j of points) if((G.x[i]-G.x[j])**2+(G.y[i]-G.y[j])**2+(G.h[i]-G.h[j])**2<108900)near++;
        if(near>max){max=near;anchor=i}
      }
      return {id:g.id,name:g.name,bloc:g.bloc,points,anchor,coalColor,ownColor:colour((g.id*137.508)%360,62)};
    }).filter(g=>g.points.length);
    if(!next.length)throw Error('Empty sovereignty');
    groups=next;snapshot=data;bySystem.clear();
    for(const g of groups)for(const i of g.points)bySystem.set(i,g);
    options(bloc,[['All coalitions',''],...[...counts].map(([b,n])=>[(b||'Unknown')+' · '+n,b||'?'])]);
    filter();note('Building volumes…');
    if(worker)worker.terminate();
    const fail=()=>{worker?.terminate();worker=null;fallback=true;note();refresh()};
    try{
      worker=new Worker(new URL('sov-worker.js?v=1',assetBase));
      worker.onerror=fail;
      worker.onmessage=e=>{
        worker.terminate();worker=null;
        try{
          if(!layer || fallback)layer=createLayer();
          layer.upload(e.data);fallback=false;note();refresh();
        }catch(error){console.warn('Galaxy SOV',error);fail()}
      };
      worker.postMessage(groups.map(g=>g.points.map(i=>[G.x[i],G.y[i],G.h[i]])));
    }catch{fail()}
  }
  async function load(){
    if(!active||loading||document.hidden||Date.now()-lastCheck<3600000)return;
    loading=true;
    try{
      // Actions commits need not trigger a Pages rebuild. Read the current main snapshot
      // on the official site, falling back to the deployed copy when GitHub is unreachable.
      const urls=[new URL('sov-data.json',assetBase)];
      if(['anoikistraveler.com','www.anoikistraveler.com','anoikis-traveler.github.io'].includes(location.hostname))
        urls.unshift('https://raw.githubusercontent.com/anoikis-traveler/anoikis-traveler.github.io/main/v3/sov-data.json');
      for(const url of urls){
        try{
          const res=await fetch(url,{cache:'no-cache',credentials:'omit',signal:AbortSignal.timeout(12000)});
          if(!res.ok)continue;
          const data=await res.json();
          if(!Array.isArray(data.groups)||!data.groups.length||!data.sov||!data.coalitions)continue;
          if(snapshot && (data.sov<snapshot.sov||data.coalitions<snapshot.coalitions))continue;
          if(!snapshot||data.sov!==snapshot.sov||data.coalitions!==snapshot.coalitions)install(data);
          lastCheck=Date.now();return;
        }catch(error){console.warn('SOV snapshot',error)}
      }
      note(snapshot?'Refresh failed · showing last snapshot':'Data unavailable · reopen to retry');
    }finally{loading=false}
  }
  function toggle(value){
    active=value;panel.hidden=!value;button.setAttribute('aria-pressed',String(value));
    if(value)load();
    refresh();
  }
  button.onclick=()=>toggle(!active);
  el('.sov-close').onclick=()=>toggle(false);
  el('.sov-focus').onclick=()=>focus(groups.filter(g=>g.show).flatMap(g=>g.points));
  bloc.onchange=()=>{owner.value='';filter()};
  owner.onchange=palette.onchange=filter;
  picker.oninput=()=>{custom.set(Number(owner.value),picker.value);filter()};
  opacity.oninput=()=>{el('output').textContent=opacity.value+'%';refresh()};
  labels.onchange=mode.onchange=refresh;
  setInterval(load,3600000);
  document.addEventListener('visibilitychange',load);

  function createLayer(){
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true,premultipliedAlpha:true});
    if(!gl)throw Error('WebGL 2 unavailable');
    const program=gl.createProgram();
    function shader(kind,src){
      const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);gl.deleteShader(sh);
    }
    shader(gl.VERTEX_SHADER,`#version 300 es
      layout(location=0) in vec3 p;
      uniform vec3 center;
      uniform vec4 rot;
      uniform vec4 scale;
      uniform vec2 pan;
      uniform float minW;
      out vec3 pos;
      void main(){
        vec3 a=vec3(p.xy,p.z*scale.w)-center;
        vec2 b=vec2(dot(a.xy,vec2(rot.x,-rot.y)),dot(a.xy,rot.yx));
        pos=vec3(b.x,b.y*rot.w-a.z*rot.z,b.y*rot.z+a.z*rot.w);
        gl_Position=vec4(pos.x*scale.x,-pos.y*scale.y,0.,1.-pos.z*scale.z);
        if(minW>0.)gl_Position.w=max(minW,gl_Position.w);
        gl_Position.xy+=pan*gl_Position.w;
      }`);
    shader(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      in vec3 pos; uniform vec4 tint; uniform bool mesh;
      out vec4 pixel;
      void main(){
        vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
        float rim=1.-abs(n.z);
        float k=mesh?1.:.78+.22*n.y+.36*rim;
        pixel=vec4(tint.rgb*k,tint.a*(mesh?.64:.52+.55*rim));
      }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const loc=name=>gl.getUniformLocation(program,name);
    const minW=loc('minW'),pan=loc('pan'),center=loc('center'),rot=loc('rot'),scale=loc('scale'),tint=loc('tint'),mesh=loc('mesh');
    let cached='', buffers=[];
    canvas.addEventListener('webglcontextlost',()=>{fallback=true;note();refresh()});
    function upload(data){
      for(const b of buffers)gl.deleteBuffer(b);buffers=[];
      function buffer(target,arr){
        const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,arr,gl.STATIC_DRAW);return b;
      }
      data.forEach(({pos,idx},i)=>{
        const lines=new Uint32Array(idx.length*2);
        for(let j=0;j<idx.length;j++){lines[j*2]=idx[j];lines[j*2+1]=idx[j%3===2?j-2:j+1]}
        groups[i].gpu={v:buffer(gl.ARRAY_BUFFER,pos),f:buffer(gl.ELEMENT_ARRAY_BUFFER,idx),l:buffer(gl.ELEMENT_ARRAY_BUFFER,lines),n:idx.length};
      });
      cached='';
    }
    function render(ctx,cam,w,h,dpr){
      const key=[dirty,w,h,dpr,cam.k,cam.x,cam.y,cam.h,cam.yaw,cam.pitch,cam.ps,cam.px,cam.py].join('/');
      if(cached!==key){
        const width=Math.round(w*dpr),height=Math.round(h*dpr);
        if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
        gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(minW,cam.minW||0);
        gl.uniform2f(pan,2*(cam.px||0)/w,-2*(cam.py||0)/h);
        gl.uniform3f(center,cam.x,cam.y,cam.h);
        gl.uniform4f(rot,Math.cos(cam.yaw),Math.sin(cam.yaw),Math.cos(cam.pitch),Math.sin(cam.pitch));
        gl.uniform4f(scale,2*cam.k/w,2*cam.k/h,cam.ps/dist,vex);
        const wire=mode.value==='mesh';gl.uniform1i(mesh,wire?1:0);
        gl.enableVertexAttribArray(0);
        for(const g of groups){
          if(!g.show||!g.gpu)continue;
          const b=g.gpu;
          gl.uniform4f(tint,...g.rgb,Number(opacity.value)/100);
          gl.bindBuffer(gl.ARRAY_BUFFER,b.v);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,wire?b.l:b.f);
          gl.drawElements(wire?gl.LINES:gl.TRIANGLES,b.n*(wire?2:1),gl.UNSIGNED_INT,0);
        }
        cached=key;
      }
      ctx.save();ctx.globalAlpha=1;ctx.drawImage(canvas,0,0,w,h);ctx.restore();
    }
    return {upload,render};
  }
  return {
    visible:()=>active&&groups.length>0,
    set3d(v){button.hidden=!v;panel.hidden=!v||!active;if(v&&active)load()},
    draw(ctx,cam,w,h,dpr){if(layer&&!fallback&&mode.value!=='points')layer.render(ctx,cam,w,h,dpr)},
    color(i){const g=bySystem.get(i);return g?.show?g.color:'#64788d'},
    describe(i){
      const g=bySystem.get(i);
      return g ? g.name+' · '+g.points.length+' systems · '+(g.bloc||'Unknown coalition') : '';
    },
    names(ctx,x,y,vis,room,z,width,height,panelRect){
      if(!labels.checked)return;
      ctx.save();
      ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.globalAlpha=1;
      const [px,py,pw,ph]=panelRect;
      const hudBox=hud.getBoundingClientRect(),canvasBox=ctx.canvas.getBoundingClientRect();
      let count=0;
      const limit=Math.max(12,Math.ceil(z*12));
      for(const g of groups){
        if(!g.show)continue;
        if(!bloc.value&&!owner.value&&count>=limit)break;
        const w=ctx.measureText(g.name).width+14;
        // Prefer the main pocket, then try another visible system when zoomed or crowded.
        const place=i=>{
          if(!vis[i]||x[i]<0||y[i]<0||x[i]>width||y[i]>height)return false;
          const left=Math.max(4,Math.min(x[i]-w/2,width-w-4));
          for(const top of [y[i]-26,y[i]+6]){
            if(top<3||top+21>height-4)continue;
            if(pw>0 && left<px+pw && left+w>px && top<py+ph && top+21>py)continue;
            const sx=left+canvasBox.left,sy=top+canvasBox.top;
            if(sx<hudBox.right && sx+w>hudBox.left && sy<hudBox.bottom && sy+21>hudBox.top)continue;
            if(!room(left-3,top-2,w+6,25))continue;
            ctx.fillStyle='#06101ef2';ctx.fillRect(left,top,w,21);
            ctx.fillStyle=g.color;ctx.fillRect(left,top,3,21);
            ctx.fillStyle='#edf6ff';ctx.fillText(g.name,left+w/2+1,top+10);
            return true;
          }
          return false;
        };
        if(place(g.anchor)||g.points.some(i=>i!==g.anchor&&place(i)))count++;
      }
      ctx.restore();
    }
  };
};

}
