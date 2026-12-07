/* Local, editable research-figure starters. The only user-controlled data placed in
   the SVG is the content of text nodes. No SVG snippets, CSS, assets, or network. */
;(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Segoe UI", sans-serif';
  const LATIN = '"Segoe UI", Arial, sans-serif';
  const INK = '#193348', MUTED = '#526979', RULE = '#D1DCE1', PAPER = '#FFFFFF';
  const field = (key, label, value, maxLength) => Object.freeze({key,label,value,maxLength});
  const list = Object.freeze([
    Object.freeze({
      id:'flow', label:'三步实验流程图', description:'三个可移动的步骤，按顺序连接；箭头会跟随步骤。',
      fields:Object.freeze([
        field('title','图题','实验流程示意',32),
        field('step1','步骤一','样品预处理',14), field('detail1','步骤一说明','准备并标记待测样品',28),
        field('step2','步骤二','施加条件',14),   field('detail2','步骤二说明','设置条件并保持其余变量一致',28),
        field('step3','步骤三','记录结果',14),   field('detail3','步骤三说明','记录现象，整理观察结果',28)
      ])
    }),
    Object.freeze({
      id:'compare', label:'双条件机制对照图', description:'在同一观察框架中并列展示两个条件，不预设作用结果。',
      fields:Object.freeze([
        field('title','图题','双条件对照示意',32),
        field('leftTitle','左侧条件','条件 A',20), field('leftDetail','左侧说明','填写条件 A 的作用环节或观察要点',36),
        field('rightTitle','右侧条件','条件 B',20), field('rightDetail','右侧说明','填写条件 B 的作用环节或观察要点',36)
      ])
    })
  ]);
  const make = (parent, name, attrs) => {
    const n=document.createElementNS(NS,name);
    for(const [k,v] of Object.entries(attrs||{}))n.setAttribute(k,String(v));
    if(parent)parent.appendChild(n);
    return n;
  };
  const group = (p,id,attrs={}) => make(p,'g',{id,...attrs});
  const rect = (p,id,x,y,width,height,rx,fill,stroke='none',sw=1) =>
    make(p,'rect',{id,x,y,width,height,rx,fill,stroke,'stroke-width':sw});
  const circle = (p,id,cx,cy,r,fill,stroke='none',sw=1) =>
    make(p,'circle',{id,cx,cy,r,fill,stroke,'stroke-width':sw});
  const path = (p,id,d,fill,stroke='none',sw=1,extra={}) =>
    make(p,'path',{id,d,fill,stroke,'stroke-width':sw,'stroke-linecap':'round','stroke-linejoin':'round',...extra});
  const line = (p,id,x1,y1,x2,y2,stroke,sw=1,extra={}) =>
    make(p,'line',{id,x1,y1,x2,y2,stroke,'stroke-width':sw,...extra});
  function textAt(p,id,value,x,y,size,weight,color,opts={}) {
    const n=make(p,'text',{id,x,y,fill:color,'font-family':opts.font||FONT,'font-size':size,
      'font-weight':weight,'text-anchor':opts.anchor||'start'});
    if(opts.spacing)n.setAttribute('letter-spacing',String(opts.spacing));
    n.textContent=value;return n;
  }
  let segmenter;
  try {segmenter=new Intl.Segmenter('zh',{granularity:'grapheme'});} catch { /* Fallback covers ordinary SVG text. */ }
  const clusters = s => segmenter?Array.from(segmenter.segment(s),part=>part.segment):Array.from(s);
  function cleanText(s,limit) {
    // Reserve the same UTF-16 budget as HTML maxlength, without slicing through an emoji.
    // Remove illegal XML code points and flatten line breaks; keep quotes/angle brackets as text.
    let plain='';
    for(const c of s.slice(0,limit*4+4)){
      const cp=c.codePointAt(0);
      if(c==='\t'||c==='\n'||c==='\r'||cp===0x2028||cp===0x2029){plain+=' ';continue;}
      if(cp<32||(cp>=0xd800&&cp<=0xdfff)||(cp&0xffff)>=0xfffe)continue;
      plain+=c;
    }
    let out='';for(const g of clusters(plain)){if(out.length+g.length>limit)break;out+=g;}
    return out;
  }
  let ctx;
  function widthOf(s,size,weight) {
    try {
      if(ctx===undefined){const c=document.createElement('canvas');ctx=c.getContext('2d');}
      if(ctx){ctx.font=weight+' '+size+'px '+FONT;return ctx.measureText(s).width;}
    } catch {ctx=null;}
    return clusters(s).reduce((w,c)=>w+(c.charCodeAt(0)<128?0.76:1.08),0)*size;
  }
  function fitted(p,id,s,x,y,size,weight,color,width) {
    const fit=Math.max(1,Math.min(size,Math.floor(10*size*width/Math.max(1,widthOf(s,size,weight)))/10));
    return textAt(p,id,s,x,y,fit,weight,color);
  }
  const openPunct=/[(\[\{（【《「『“‘]$/,closePunct=/^[,.;:!?，。；：！？、）】》」』”’)\]}]/;
  function detail(p,id,s,x,y,size,width) {
    const weight=400;
    if(widthOf(s,size,weight)<=width)return textAt(p,id,s,x,y,size,weight,MUTED);
    const a=clusters(s);if(a.length<2)return fitted(p,id,s,x,y,size,weight,MUTED,width);
    // Two balanced lines. Prefer spaces/CJK boundaries over breaking an English word.
    let best=null;
    for(let i=1;i<a.length;i++){
      const l=a.slice(0,i).join(''),r=a.slice(i).join('');
      const lw=widthOf(l,size,weight),rw=widthOf(r,size,weight),max=Math.max(lw,rw);
      const splitWord=/[A-Za-z0-9]$/.test(l)&&/^[A-Za-z0-9]/.test(r);
      const score=max+Math.max(0,max-width)*4+(splitWord?size*1.7:0)+
        (openPunct.test(l)||closePunct.test(r)?size*2:0);
      if(!best||score<best.score)best={l,r,max,score};
    }
    const fit=Math.max(1,Math.min(size,Math.floor(10*size*width/Math.max(1,best.max))/10));
    const el=textAt(p,id,'',x,y,fit,weight,MUTED);
    [best.l,best.r].forEach((part,i)=>{
      const span=make(el,'tspan',{id:id+'-line'+(i+1),x,y:y+i*(size+8)});
      span.textContent=part;
    });
    return el;
  }
  function frame(id,kicker,english,title,foot,notice) {
    // XMLSerializer supplies the SVG namespace declaration for this namespace-aware element.
    const svg=make(null,'svg',{width:1280,height:720,viewBox:'0 0 1280 720'});
    rect(svg,id+'-paper',0,0,1280,720,0,PAPER);
    const header=group(svg,id+'-heading');
    rect(header,id+'-accent',64,54,34,5,2.5,'#287C72');
    textAt(header,id+'-kicker',kicker,110,63,18,600,'#35615F');
    textAt(header,id+'-type',english,1216,63,15,600,MUTED,{font:LATIN,anchor:'end',spacing:2});
    fitted(header,id+'-title',title,62,143,58,700,INK,1147);
    line(header,id+'-heading-rule',64,177,1216,177,RULE,1.5);
    const f=group(svg,id+'-legend');
    line(f,id+'-footer-rule',64,618,1216,618,RULE,1.5);
    circle(f,id+'-legend-symbol',71,660,5,'#287C72');
    textAt(f,id+'-legend-text',foot,89,666,17,400,MUTED);
    textAt(f,id+'-notice',notice,1216,666,16,400,MUTED,{anchor:'end'});
    return svg;
  }
  const tones=[
    {ink:'#1D657C',fg:'#287C93',bg:'#EFF6F8',border:'#BBD5DC',light:'#D9EBEF'},
    {ink:'#196B61',fg:'#277C70',bg:'#EFF7F3',border:'#BBD8CC',light:'#D8EBE1'},
    {ink:'#82542D',fg:'#98673D',bg:'#FBF5ED',border:'#E3CEB6',light:'#F1E3D2'}
  ];
  function flowIcon(parent,id,num,x,y,t) {
    const g=group(parent,id,{transform:'translate('+x+' '+y+')'});
    rect(g,id+'-tile',0,0,78,78,15,t.light);
    // Three sample layers; two adjustable controls; an observation notebook.
    if(num===1){
      path(g,id+'-lower','M17 44 39 56 61 44','none',t.ink,3);
      path(g,id+'-middle','M17 37 39 49 61 37','none',t.ink,3);
      path(g,id+'-top','M17 30 39 18 61 30 39 42 Z',PAPER,t.ink,3);
    }else if(num===2){
      line(g,id+'-rail1',18,28,60,28,t.ink,3,{'stroke-linecap':'round'});
      line(g,id+'-rail2',18,50,60,50,t.ink,3,{'stroke-linecap':'round'});
      circle(g,id+'-knob1',33,28,6,PAPER,t.ink,3);
      circle(g,id+'-knob2',48,50,6,PAPER,t.ink,3);
    }else{
      rect(g,id+'-book',23,16,35,46,4,PAPER,t.ink,3);
      line(g,id+'-spine',30,17,30,61,t.ink,2.4);
      path(g,id+'-lines','M36 30H50M36 38H50M36 46H46','none',t.ink,2.4);
    }
  }
  function nativeArrow(svg,id,from,to,x1,x2,y) {
    // Same closed, self-contained geometry and endpoint tags as the native connector tool.
    const len=x2-x1,r=Math.min(720*.003,len*.055,len*.14),
      h=Math.min(720*.012,len*.16,len*.28),head=Math.min(720*.029,len*.34,len*.68),nx=x2-head;
    const fmt=v=>String(Number(v.toPrecision(10)));
    const pts=[[x1,y+r],[nx,y+r],[nx,y+h],[x2,y],[nx,y-h],[nx,y-r],[x1,y-r]];
    make(svg,'path',{id,'data-sketch-connector':'1','data-sketch-from':from,'data-sketch-to':to,
      fill:'#517985',stroke:'none',d:pts.map(([x,yy],i)=>(i?'L':'M')+fmt(x)+' '+fmt(yy)).join('')+'Z'});
  }
  function flow(v) {
    const svg=frame('flow','研究流程','EXPERIMENTAL WORKFLOW',v.title,'箭头表示步骤顺序。','方法示意 · 非实测结果');
    const xs=[64,468,872], w=344,y=232,h=322;
    xs.forEach((x,i)=>{
      const j=i+1,t=tones[i],id='flow-card'+j;
      const g=group(svg,id,{'data-sketch-node':'sn-'+j});
      rect(g,id+'-box',x,y,w,h,20,t.bg,t.border,2);
      flowIcon(g,id+'-icon',j,x+28,y+26,t);
      textAt(g,id+'-number','0'+j,x+w-28,y+56,27,600,t.ink,{font:LATIN,anchor:'end'});
      fitted(g,'flow-step'+j,v['step'+j],x+28,y+164,36,700,INK,w-60);
      line(g,id+'-rule',x+28,y+192,x+w-28,y+192,t.border,1.5);
      detail(g,'flow-detail'+j,v['detail'+j],x+28,y+245,22,w-60);
    });
    nativeArrow(svg,'flow-link12','sn-1','sn-2',xs[0]+w,xs[1],y+h/2);
    nativeArrow(svg,'flow-link23','sn-2','sn-3',xs[1]+w,xs[2],y+h/2);
    return svg;
  }
  function comparePanel(svg,key,letter,x,t,title,description,y=211) {
    const id='compare-'+key,g=group(svg,id+'Panel'),w=556,h=370;
    rect(g,id+'-box',x,y,w,h,20,PAPER,t.border,2);
    rect(g,id+'-tag',x+28,y+24,46,46,12,t.light);
    textAt(g,id+'-letter',letter,x+51,y+56,27,700,t.ink,{font:LATIN,anchor:'middle'});
    fitted(g,id+'Title',title,x+91,y+60,33,700,INK,w-121);
    line(g,id+'-head-rule',x+28,y+93,x+w-28,y+93,t.border,1.5);
    const left=x+143,right=x+w-143,cy=y+164;
    // A neutral dotted association, not a causal arrow or a measured response.
    line(g,id+'-association',left+38,cy,right-38,cy,t.fg,2.5,
      {'stroke-dasharray':'2 7','stroke-linecap':'round'});
    const origin=group(g,id+'-origin');
    circle(origin,id+'-origin-ring',left,cy,35,t.bg,t.border,2);
    for(const [i,dx,dy] of [[1,-10,7],[2,0,-10],[3,11,8]]){
      circle(origin,id+'-sample-'+i,left+dx,cy+dy,5,t.fg);
    }
    const obs=group(g,id+'-observation');
    rect(obs,id+'-observe-frame',right-35,cy-35,70,70,13,t.bg,t.border,2);
    circle(obs,id+'-observe-lens',right-4,cy-4,12,PAPER,t.ink,3);
    line(obs,id+'-observe-handle',right+5,cy+5,right+17,cy+17,t.ink,3.5,{'stroke-linecap':'round'});
    textAt(g,id+'-origin-label','起始对象',left,y+226,18,500,MUTED,{anchor:'middle'});
    textAt(g,id+'-observation-label','观察位置',right,y+226,18,500,MUTED,{anchor:'middle'});
    line(g,id+'-body-rule',x+28,y+250,x+w-28,y+250,t.border,1.5);
    detail(g,id+'Detail',description,x+28,y+305,22,w-61);
  }
  function compare(v) {
    const svg=frame('compare','机制对照','CONDITION COMPARISON',v.title,'左右使用相同观察口径。','机制示意 · 非实验结论');
    comparePanel(svg,'left','A',64,tones[0],v.leftTitle,v.leftDetail);
    comparePanel(svg,'right','B',660,tones[2],v.rightTitle,v.rightDetail);
    return svg;
  }
  function tagLayers(svg,id,v){
    const fixed=id==='flow'?{
      'flow-paper':'画布底色','flow-heading':'标题区','flow-title':'图标题','flow-legend':'页脚与图例','flow-legend-text':'箭头说明','flow-notice':'示意说明','flow-link12':'步骤 1 → 2','flow-link23':'步骤 2 → 3'
    }:{
      'compare-paper':'画布底色','compare-heading':'标题区','compare-title':'图标题','compare-legend':'页脚与图例','compare-legend-text':'对照说明','compare-notice':'示意说明'
    };
    if(id==='flow'){
      for(let i=1;i<=3;i++){
        fixed['flow-card'+i]='步骤 '+i+'：'+v['step'+i];
        fixed['flow-step'+i]='步骤 '+i+' 标题';
        fixed['flow-detail'+i]='步骤 '+i+' 说明';
        fixed['flow-card'+i+'-box']='步骤 '+i+' 背景框';
        fixed['flow-card'+i+'-icon']='步骤 '+i+' 图标';
      }
    }else{
      for(const [key,groupName] of [['left','左侧条件'],['right','右侧条件']]){
        const part='compare-'+key;
        fixed[part+'Panel']=groupName+'：'+v[key+'Title'];
        fixed[part+'Title']=groupName+' 标题';
        fixed[part+'Detail']=groupName+' 说明';
        fixed[part+'-box']=groupName+' 背景框';
        fixed[part+'-origin']=groupName+' 起始对象';
        fixed[part+'-observation']=groupName+' 观察位置';
      }
    }
    for(const n of svg.querySelectorAll('[id]'))if(Object.hasOwn(fixed,n.id))n.setAttribute('data-sketch-label-default',cleanLayerName(fixed[n.id]));
    return svg;
  }


  // Keep the original 3-step / 2-condition rendering unchanged for the default count.
  const clampCount=(id,size)=>Number.isInteger(size)?Math.max(2,Math.min(id==='flow'?8:6,size)):(id==='flow'?3:2);
  function growFields(id,count) {
    const m=list.find(x=>x.id===id);if(!m)throw Error('不存在这个科研图模板。');
    count=clampCount(id,count);
    const result=m.fields.slice(0,1+(id==='flow'?Math.min(3,count):2)*2);
    if(id==='flow')for(let q=4;q<=count;q++)result.push(field('step'+q,'步骤 '+q,'步骤 '+q,14),field('detail'+q,'步骤 '+q+' 说明','填写步骤 '+q+' 的条件与操作',28));
    else for(let q=3;q<=count;q++)result.push(field('group'+q+'Title','条件 '+q,'条件 '+String.fromCharCode(64+q),20),field('group'+q+'Detail','条件 '+q+' 说明','填写这一条件的观察要点',36));
    return result;
  }
  function expandedFrame(id,title,height) {
    const flowMode=id==='flow';
    const svg=frame(id,flowMode?'研究流程':'机制对照',flowMode?'EXPERIMENTAL WORKFLOW':'CONDITION COMPARISON',title,flowMode?'箭头表示步骤顺序。':'各组使用相同观察口径。','方法示意 · 非实测结果');
    svg.setAttribute('height',height);svg.setAttribute('viewBox','0 0 1280 '+height);
    svg.firstElementChild.setAttribute('height',height);
    svg.querySelector('#'+id+'-legend').setAttribute('transform','translate(0 '+(height-720)+')');
    return svg;
  }
  function growingFlow(v,count){
    const cols=count===2?2:3,rows=Math.ceil(count/cols),w=cols===2?528:344,gap=cols===2?92:60,h=252,stride=356;
    const svg=expandedFrame('flow',v.title,612+(rows-1)*stride);
    const positions=[];
    for(let i=0;i<count;i++){
      const row=Math.floor(i/cols),k=i%cols,col=row%2?cols-1-k:k,x=64+col*(w+gap),y=220+row*stride;
      positions.push({x,y});
      const n=i+1,id='flow-card'+n,t=tones[i%tones.length];
      const g=group(svg,id,{'data-sketch-node':'sn-'+n,'data-sketch-label-default':cleanLayerName('步骤 '+n+'：'+v['step'+n])});
      rect(g,id+'-box',x,y,w,h,18,t.bg,t.border,2);
      flowIcon(g,id+'-icon',i%3+1,x+22,y+17,t);
      textAt(g,id+'-number',String(n).padStart(2,'0'),x+w-26,y+53,26,600,t.ink,{font:LATIN,anchor:'end'});
      fitted(g,'flow-step'+n,v['step'+n],x+22,y+139,34,700,INK,w-48);
      line(g,id+'-rule',x+22,y+161,x+w-22,y+161,t.border,1.5);
      detail(g,'flow-detail'+n,v['detail'+n],x+22,y+205,21,w-48);
    }
    for(let i=0;i<positions.length-1;i++){
      const a=positions[i],b=positions[i+1],id='flow-link-'+(i+1)+'-'+(i+2);
      const vertical=a.y!==b.y,forward=b.x>a.x;
      const x1=vertical?a.x+w/2:forward?a.x+w:a.x, x2=vertical?b.x+w/2:forward?b.x:b.x+w;
      const y1=vertical?a.y+h:a.y+h/2, y2=vertical?b.y:b.y+h/2;
      const d=Math.hypot(x2-x1,y2-y1),ux=(x2-x1)/d,uy=(y2-y1)/d;
      const coordinates=[[0,3],[d-18,3],[d-18,8],[d,0],[d-18,-8],[d-18,-3],[0,-3]];
      make(svg,'path',{id,'data-sketch-connector':'1','data-sketch-from':'sn-'+(i+1),'data-sketch-to':'sn-'+(i+2),
        'data-sketch-label-default':'步骤 '+(i+1)+' → '+(i+2),fill:'#517985',stroke:'none',
        d:coordinates.map(([length,width],k)=>(k?'L':'M')+(x1+length*ux-width*uy)+' '+(y1+length*uy+width*ux)).join('')+'Z'});
    }
    return svg;
  }
  function growingCompare(v,count){
    const stride=428, svg=expandedFrame('compare',v.title,720+(Math.ceil(count/2)-1)*stride);
    comparePanel(svg,'left','A',64,tones[0],v.leftTitle,v.leftDetail,211);
    comparePanel(svg,'right','B',660,tones[2],v.rightTitle,v.rightDetail,211);
    for(let n=3;n<=count;n++){
      const key='group'+n,col=(n-1)%2,row=Math.floor((n-1)/2);
      comparePanel(svg,key,String.fromCharCode(64+n),col?660:64,tones[(n-1)%tones.length],v[key+'Title'],v[key+'Detail'],211+row*stride);
      svg.querySelector('#compare-'+key+'Panel').setAttribute('data-sketch-label-default',cleanLayerName('条件 '+n+'：'+v[key+'Title']));
    }
    return svg;
  }

  function render(id,values={},size) {
    const model=list.find(t=>t.id===id);
    if(!model)throw Error('不存在这个科研图模板。');
    const v=Object.create(null);
    const count=clampCount(id,size);
    for(const f of growFields(id,count)){
      const raw=values&&Object.prototype.hasOwnProperty.call(values,f.key)?values[f.key]:undefined;
      v[f.key]=cleanText(typeof raw==='string'?raw:f.value,f.maxLength);
    }
    const art=id==='flow'?(count===3?flow(v):growingFlow(v,count)):(count===2?compare(v):growingCompare(v,count));
    return new XMLSerializer().serializeToString(tagLayers(art,id,v));
  }
  globalThis.sketchTemplates=Object.freeze({list,render,growFields});
})();

