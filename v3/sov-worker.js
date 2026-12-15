/* Surface nets on a sparse grid. Each sample belongs to at most one alliance.
   The 133-unit radius is a visual approximation, never an official boundary. */
'use strict';
self.onmessage = ({data:groups}) => {
  const step=52, radius=133, X=1, Y=512, Z=512*512, side=[X,Y,Z];
  const field=new Map(), samples=groups.map(()=>[]);
  for(let id=0;id<groups.length;id++){
    for(const [x,y,z] of groups[id]){
      const ix=Math.round(x/step),iy=Math.round(y/step),iz=Math.round(z/step);
      for(let k=iz-3;k<=iz+3;k++) for(let j=iy-3;j<=iy+3;j++) for(let i=ix-3;i<=ix+3;i++){
        const d=(i*step-x)**2+(j*step-y)**2+(k*step-z)**2;
        if(d>radius*radius) continue;
        const key=i+j*Y+k*Z, last=field.get(key);
        if(!last || d<last.d) field.set(key,{id,d,i,j,k});
      }
    }
  }
  for(const [key,p] of field) samples[p.id].push([key,p]);
  const offsets=[0,X,Y,X+Y,Z,Z+X,Z+Y,Z+Y+X], buffers=[];
  const result=samples.map((list,id)=>{
    const cells=new Map(), positions=[], faces=[];
    const value=key=>{
      const v=field.get(key);
      return v && v.id===id ? Math.max(2,radius-Math.sqrt(v.d)) : -step*.55;
    };
    function vertex(key,x,y,z){
      const known=cells.get(key);
      if(known!==undefined) return known;
      const f=offsets.map(o=>value(key+o));
      const p=[0,0,0]; let edges=0;
      for(let c=0;c<8;c++) for(let a=0;a<3;a++){
        const bit=1<<a;
        if(c&bit) continue;
        const u=f[c], v=f[c+bit];
        if((u>0)===(v>0)) continue;
        edges++;
        for(let b=0;b<3;b++) p[b]+=a===b ? u/(u-v) : (c>>b)&1;
      }
      const index=positions.length/3;
      positions.push((x+p[0]/edges)*step,(y+p[1]/edges)*step,(z+p[2]/edges)*step);
      cells.set(key,index);
      return index;
    }
    for(const [key,p] of list) for(let axis=0;axis<3;axis++) for(const sign of [-1,1]){
      if(value(key+sign*side[axis])>0) continue;
      const u=(axis+1)%3,v=(axis+2)%3, quad=[];
      for(const mask of [0,1,3,2]){
        const q=[p.i,p.j,p.k];
        if(sign<0)q[axis]--;
        q[u]-=mask&1; q[v]-=mask>>1;
        quad.push(vertex(q[0]+Y*q[1]+Z*q[2],...q));
      }
      if(sign<0)quad.reverse();
      faces.push(quad[0],quad[1],quad[2],quad[0],quad[2],quad[3]);
    }
    const pos=new Float32Array(positions),sum=new Float32Array(pos.length),count=new Uint16Array(pos.length/3);
    for(let n=0;n<3;n++){
      sum.fill(0);count.fill(0);
      for(let j=0;j<faces.length;j+=3)for(let k=0;k<3;k++){
        const a=faces[j+k],b=faces[j+(k+1)%3];count[a]++;
        for(let d=0;d<3;d++)sum[3*a+d]+=pos[3*b+d];
      }
      for(let j=0;j<pos.length;j++)pos[j]=.6*pos[j]+.4*sum[j]/count[Math.floor(j/3)];
    }
    const idx=new Uint32Array(faces);
    buffers.push(pos.buffer,idx.buffer);
    return {pos,idx};
  });
  self.postMessage(result,buffers);
};
