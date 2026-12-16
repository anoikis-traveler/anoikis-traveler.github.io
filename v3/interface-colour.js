/* Personal interface tint. Never written to the shared map. */
(() => {
  const root=document.documentElement;
  const key='whmap.interfaceColor';
  const presets=[
    ['Ocean','#2396e8'],['Jade','#12bc91'],['Violet','#9760ef'],
    ['Rose','#ed528d'],['Amber','#eea12c'],['Red','#ea4242']
  ];
  const valid=value=>/^#[0-9a-f]{6}$/i.test(value);
  let value='';
  try{ const saved=localStorage.getItem(key); if(valid(saved)) value=saved; }catch{}
  function apply(){
    root.toggleAttribute('data-tint',!!value);
    if(value) root.style.setProperty('--ui-tint',value);
    else root.style.removeProperty('--ui-tint');
  }
  apply();
  function init(){
    const row=document.getElementById('tintOptions');
    if(!row) return;
    const input=document.getElementById('tintCustom'),reset=document.getElementById('tintReset');
    const buttons=presets.map(([name,color])=>{
      const b=document.createElement('button');
      b.type='button'; b.title=name; b.setAttribute('aria-label',name);
      b.style.setProperty('--swatch',color);
      b.addEventListener('click',()=>choose(color));
      row.appendChild(b); return b;
    });
    function sync(){
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(value===presets[i][1])));
      input.value=value||'#95c7eb';
      reset.disabled=!value;
    }
    function save(){
      try{ if(value) localStorage.setItem(key,value); else localStorage.removeItem(key); }
      catch{ document.getElementById('tintNote').textContent='Colour applied for this session only.'; }
    }
    function choose(color){ value=color; apply(); sync(); save(); }
    input.addEventListener('input',()=>{ if(valid(input.value)){value=input.value;apply();} });
    input.addEventListener('change',()=>choose(input.value));
    reset.addEventListener('click',()=>choose(''));
    sync();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();