/* Offline, deterministic science-figure batch rules. This API only plans on a
   detached clone. Documents/files are never opened or saved by the engine. */
;(() => {
  'use strict';
  const VERSION='svg-sketchpad/science-batch-1';
  const NS='http://www.w3.org/2000/svg';
  const defsSelector='defs,clipPath,mask,pattern,marker,symbol,filter,linearGradient,radialGradient';
  const simpleNum=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const title={font:'字号',color:'颜色',grid:'网格',term:'术语'};
  const cleanNum=x=>String(Number(Number(x).toFixed(7)));
  const nearest=(n,arr)=>arr.reduce((v,w)=>Math.abs(n-w)<Math.abs(n-v)?w:v);
  const copy=d=>JSON.parse(JSON.stringify(d));
  const defaultRecipe={
    schema:VERSION,font:{on:false,levels:[5,6,7,8,10]},color:{on:false,palette:['#193348','#FFFFFF','#4477AA','#228833','#CC6677','#AA7744'],keepGray:true},
    grid:{on:false,step:.25},term:{on:false,from:'',to:''}
  };
  function rules(raw){
    if(!raw||raw.schema!==VERSION)throw Error('规则格式不对，需使用本工具导出的 v1 规则。');
    let r=copy(defaultRecipe);
    for(const k of ['font','color','grid','term'])if(typeof raw[k]?.on!=='boolean')throw Error('缺少有效的规则开关：'+title[k]);else r[k].on=raw[k].on;
    const levels=raw.font.levels;
    if(!Array.isArray(levels)||levels.length!==5||!levels.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=.1&&x<=512)||new Set(levels).size!==5)throw Error('请填 5 个不同的正字号（0.1–512 SVG px）。');
    r.font.levels=[...levels].sort((a,b)=>a-b);
    const palette=raw.color.palette;
    if(!Array.isArray(palette)||palette.length!==6||!palette.every(x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x))||new Set(palette.map(x=>x.toLowerCase())).size!==6)throw Error('主题色需为 6 个不同的 #RRGGBB 色值。');
    r.color.palette=palette.map(x=>x.toUpperCase());r.color.keepGray=raw.color.keepGray!==false;
    let s=raw.grid.step;
    if(typeof s!=='number'||!Number.isFinite(s)||s<.001||s>10000)throw Error('网格步长需在 0.001–10000 之间。');
    r.grid.step=s;
    for(const k of ['from','to']){
      const v=raw.term[k];
      if(typeof v!=='string'||[...v].length>100||/[\u0000-\u001F\u007f\uD800-\uDFFF\uFFFE\uFFFF]/u.test(v))throw Error('术语应为不超过 100 个字符的一行文字。');
      r.term[k]=v;
    }
    if(r.term.on&&(!r.term.from.trim()||!r.term.to.trim()||r.term.from===r.term.to))throw Error('请填两个不同且非空的术语。按字面匹配，区分大小写。');
    if(!['font','color','grid','term'].some(k=>r[k].on))throw Error('请先勾选至少一种操作。');
    return r;
  }

  /* Convert existing opaque CSS literal colours only. A canvas normalizes valid
     names/rgb()/hsl(); reject currentColor, paint servers, alpha, variables and
     relative/system colours rather than inventing a source or losing transparency. */
  const named=/^(?:[a-z]+)$/i;
  const dynamic=/^(?:currentcolor|none|transparent|inherit|initial|unset|revert(?:-layer)?|context-.*|canvas(?:text)?|linktext|visitedtext|activetext|button(?:face|text|border|highlight|shadow)|field(?:text)?|graytext|highlight(?:text)?|selecteditem(?:text)?|mark(?:text)?|accentcolor(?:text)?|activeborder|activecaption|appworkspace|background|captiontext|inactiveborder|inactivecaption(?:text)?|infobackground|infotext|menu(?:text)?|scrollbar|threed.*|window(?:frame|text)?)$/i;
  let colorContext; const colorCache=new Map();
  function hexColor(value){
    const s=value.trim().toLowerCase();
    if(/^#[0-9a-f]{6}$/.test(s))return s;
    if(/^#[0-9a-f]{3}$/.test(s))return '#'+[...s.slice(1)].map(c=>c+c).join('');
    if(colorCache.has(s))return colorCache.get(s);
    if(s.length>70||dynamic.test(s)||!(named.test(s)||/^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/.test(s)||/^(?:rgb|hsl)a?\([\d.%+\-,\s/deg]+\)$/.test(s)))return null;
    let result=null;
    if(CSS.supports('color',s)){
      colorContext||=document.createElement('canvas').getContext('2d');
      if(colorContext){colorContext.fillStyle=s;const out=colorContext.fillStyle;if(/^#[0-9a-f]{6}$/i.test(out))result=out.toLowerCase();}
    }
    if(colorCache.size>4096)colorCache.clear();
    colorCache.set(s,result);return result;
  }
  const linear=n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  function lab(h){
    const [r,g,b]=rgb(h).map(v=>linear(v/255));
    const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),
          m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),
          s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
  }
  function declaration(n,k){
    const inline=n.style?.getPropertyValue(k);
    if(inline)return {before:inline.trim(),kind:'style',priority:n.style.getPropertyPriority(k)};
    if(n.hasAttribute(k))return {before:n.getAttribute(k).trim(),kind:'attr'};
    return null;
  }
  const grids={rect:['x','y'],image:['x','y'],use:['x','y'],text:['x','y'],circle:['cx','cy'],ellipse:['cx','cy'],line:['x1','y1','x2','y2']};
  const geometryHold='[data-sketch-node],[data-sketch-connector],[clip-path]';
  function identityOnly(n,r,memo){
    if(!n)return true;if(memo.has(n))return memo.get(n);
    let ok=true;
    if(n.style?.getPropertyValue('transform'))ok=false;
    else if(n.hasAttribute('transform')){
      try{
        const arr=n.transform?.baseVal;
        if(!arr||(!arr.numberOfItems&&n.getAttribute('transform').trim()))ok=false;
        else{let m=new DOMMatrix();for(let j=0;j<arr.numberOfItems;j++)m=m.multiply(arr.getItem(j).matrix);
          ok=[m.a-1,m.b,m.c,m.d-1,m.e,m.f].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e-10);}
      }catch{ok=false;}
    }
    if(ok&&n!==r)ok=identityOnly(n.parentElement,r,memo);memo.set(n,ok);return ok;
  }
  const posList=n=>['x','y','dx','dy','rotate'].some(k=>{const x=n.getAttribute(k);return x!=null && /[\s,]/.test(x.trim())});
  const glyphPositions=t=>posList(t)||Array.from(t.querySelectorAll('tspan')).some(s=>['x','y','dx','dy','rotate'].some(k=>s.hasAttribute(k)));
  function plan(source,rawRules){
    if(!source||source.namespaceURI!==NS||source.localName!=='svg')throw Error('当前没有可整理的 SVG。');
    const recipe=rules(rawRules),r=source.cloneNode(true);
    [r,...r.querySelectorAll('[data-sketch-select]')].forEach(n=>n.removeAttribute('data-sketch-select'));
    const nodes=[r,...r.querySelectorAll('*')],changes=[],skipped=new Map(),touched=new Set();let replacements=0;
    const counts={font:0,color:0,grid:0,term:0};let textGrowth=0;
    const identityCache=new WeakMap();
    const swatches=recipe.color.on?recipe.color.palette.map(h=>[h,lab(h)]):[];
    const paletteCache=new Map();
    const skip=(m)=>skipped.set(m,(skipped.get(m)||0)+1);
    function record(i,n,type,kind,k,from,to){
      changes.push({i,type,kind,k,from,to,label:(n.getAttribute('data-sketch-label')||n.getAttribute('id')||n.localName).slice(0,65)});
      touched.add(i);counts[type]++;
    }
    function set(n,i,type,k,d,to){
      if(d.before===to)return;
      record(i,n,type,d.kind,k,d.before,to);
      if(d.kind==='style')n.style.setProperty(k,to,d.priority||'');else n.setAttribute(k,to);
    }
    function swapTerm(t,index){
      if(!t.textContent.includes(recipe.term.from))return;
      const pieces=[];const w=document.createTreeWalker(t,NodeFilter.SHOW_TEXT);
      for(let d;d=w.nextNode();)if(['text','tspan'].includes(d.parentElement?.localName))pieces.push(d);
      const joined=pieces.map(d=>d.data).join('');
      const total=joined.split(recipe.term.from).length-1;
      if(!total)return;
      // Per-glyph coordinates, cross-run matches and changed glyph counts can
      // misplace fragments. Do not silently reflow math through multi-file edit.
      if(glyphPositions(t)&&[...recipe.term.from].length!==[...recipe.term.to].length){skip('带逐字定位的文字（先转成普通文字）');return;}
      const localTotal=pieces.reduce((v,p)=>v+p.data.split(recipe.term.from).length-1,0);
      if(total!==localTotal){
        // Equal-length literal substitutions can respect glyph positions across
        // tspans: keep the exact number of Unicode code points in every run.
        if([...recipe.term.from].length!==[...recipe.term.to].length){skip('术语跨越多个文字片段');return;}
        const replacement=[...joined.split(recipe.term.from).join(recipe.term.to)];let offset=0;
        for(const [piece,d] of pieces.entries()){
          const before=d.data,end=offset+[...before].length,after=replacement.slice(offset,end).join('');offset=end;
          if(before!==after){record(index,t,'term','text',String(piece),before,after);d.data=after;}
        }
        replacements+=total;return;
      }
      for(const [piece,d] of pieces.entries()){
        const before=d.data, hits=before.split(recipe.term.from).length-1;if(!hits)continue;
        const nextLen=before.length+hits*(recipe.term.to.length-recipe.term.from.length);
        textGrowth+=Math.max(0,nextLen-before.length);
        if(nextLen>1024*1024||textGrowth>4*1024*1024)throw Error('替换会产生过大的文本，请缩短新术语。');
        const after=before.split(recipe.term.from).join(recipe.term.to);
        record(index,t,'term','text',String(piece),before,after);d.data=after;replacements+=hits;
      }
    }
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i],tag=n.localName;
      if(n.namespaceURI!==NS||n.closest(defsSelector))continue;
      if(globalThis.sketchObjectIsLocked?.(n)){skip('已锁定的图层');continue;}
      if(recipe.font.on&&['svg','g','text','tspan'].includes(tag)){
        const d=declaration(n,'font-size');
        if(d&&(['text','tspan'].includes(tag)||n.querySelector('text'))){
          const m=/^(\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|pt)?$/i.exec(d.before);
          if(m&&Number(m[1])>0){
            const unit=(m[2]||'').toLowerCase(),scale=unit==='pt'?4/3:1,val=Number(m[1])*scale,to=nearest(val,recipe.font.levels);
            if(Math.abs(to-val)>1e-6)set(n,i,'font','font-size',d,cleanNum(to/scale)+(unit||(d.kind==='style'?'px':'')));
          }else skip('相对或不可解析的字号');
        }
      }
      if(recipe.color.on){
        for(const k of ['fill','stroke','color']){
          const d=declaration(n,k);if(!d)continue;
          const h=hexColor(d.before);
          if(!h){skip('非不透明实色（不含主题映射）');continue;}
          const [ri,gi,bi]=rgb(h);if(recipe.color.keepGray&&ri===gi&&gi===bi){skip('保留的灰阶');continue;}
          let out=paletteCache.get(h);
          if(!out){
            const coords=lab(h);let best=Infinity;
            for(const [hex,pl] of swatches){const dist=pl.reduce((sum,x,j)=>sum+(x-coords[j])**2,0);if(dist<best){best=dist;out=hex;}}
            paletteCache.set(h,out);
          }
          if(h!==out.toLowerCase())set(n,i,'color',k,d,out);
        }
      }
      if(recipe.grid.on&&grids[tag]){
        if(n.closest(geometryHold)||!identityOnly(n,r,identityCache)||n.closest('svg')!==r||(tag==='text'&&glyphPositions(n))){skip('变换、裁剪区、连接节点或逐字定位（不吸附）');}
        else for(const k of grids[tag]){
          if(n.style?.getPropertyValue(k)){skip('CSS 设定的位置');continue;}
          if(!n.hasAttribute(k))continue;
          const d=declaration(n,k);if(!d||!simpleNum.test(d.before)){skip('非单个用户坐标');continue;}
          const v=Number(d.before);
          if(!Number.isFinite(v)||Math.abs(v)>1e7){skip('坐标超出范围');continue;}
          const snapped=Number(cleanNum(Math.round(v/recipe.grid.step)*recipe.grid.step));
          if(Math.abs(snapped-v)>1e-8)set(n,i,'grid',k,d,cleanNum(snapped));
        }
      }
      if(recipe.term.on&&tag==='text')swapTerm(n,i);
    }
    return {r,nodes,changes,counts,touched:touched.size,replacements,skipped:Object.fromEntries(skipped)};
  }
  function applyPlan(target,result){
    const nodes=[target,...target.querySelectorAll('*')];
    if(nodes.length!==result.nodes.length)throw Error('图稿结构变了，请重新预览。');
    // Validate every indexed value before mutating anything.
    const writes=result.changes.map(c=>{
      const n=nodes[c.i];if(!n)throw Error('找不到预览中的图层。');
      if(c.kind==='text'){
        const pieces=[],w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);
        for(let d;d=w.nextNode();)if(['text','tspan'].includes(d.parentElement?.localName))pieces.push(d);
        const d=pieces[Number(c.k)];if(!d||d.data!==c.from)throw Error('文字已改变，请重新预览。');return ()=>{d.data=c.to};
      }
      const d=declaration(n,c.k);if(!d||d.kind!==c.kind||d.before!==c.from)throw Error('图层属性已改变，请重新预览。');
      return c.kind==='style'?()=>n.style.setProperty(c.k,c.to,d.priority||''):()=>n.setAttribute(c.k,c.to);
    });
    writes.forEach(fn=>fn());
  }
  // STORE (no compression), UTF-8 filenames, deterministic entry order. No
  // external ZIP library or filesystem access; bytes go in a single download.
  const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
  function zipFiles(entries){
    if(!entries.length||entries.length>20)throw Error('一组支持 1–20 份文件。');
    const enc=new TextEncoder(),locals=[],centrals=[];let offset=0,total=0;
    function header(n,words){
      const b=new Uint8Array(n),v=new DataView(b.buffer);
      for(const [size,at,num] of words)v[size===2?'setUint16':'setUint32'](at,num,true);return b;
    }
    const now=new Date(),date=((Math.max(1980,Math.min(2107,now.getFullYear()))-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate(),time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    for(const e of entries){
      const name=enc.encode(e.name),data=enc.encode(e.svg);if(!name.length||name.length>512||/[/\\:\u0000]/.test(e.name))throw Error('无效的导出文件名。');
      if((total+=data.length)>48*1024*1024)throw Error('整理后的文件合计过大，请分批导出。');
      let crc=0xffffffff;for(const v of data)crc=crcTable[(crc^v)&255]^(crc>>>8);crc=(~crc)>>>0;
      const local=header(30,[[4,0,0x04034b50],[2,4,20],[2,6,0x0800],[2,10,time],[2,12,date],[4,14,crc],[4,18,data.length],[4,22,data.length],[2,26,name.length]]);
      locals.push(local,name,data);
      const cent=header(46,[[4,0,0x02014b50],[2,4,20],[2,6,20],[2,8,0x0800],[2,12,time],[2,14,date],[4,16,crc],[4,20,data.length],[4,24,data.length],[2,28,name.length],[4,42,offset]]);
      centrals.push(cent,name);offset+=30+name.length+data.length;
    }
    const centralLen=centrals.reduce((s,c)=>s+c.length,0);
    const end=header(22,[[4,0,0x06054b50],[2,8,entries.length],[2,10,entries.length],[4,12,centralLen],[4,16,offset]]);
    return new Blob([...locals,...centrals,end],{type:'application/zip'});
  }
  globalThis.sketchScienceBatch=Object.freeze({version:VERSION,defaults:()=>copy(defaultRecipe),normalize:rules,plan,applyPlan,zipFiles});
})();
