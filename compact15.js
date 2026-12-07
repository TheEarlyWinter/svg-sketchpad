/* Compact canvas toolbar; controls retain their original handlers and IDs. */
;(()=>{
'use strict';
const cap=document.querySelector('#board > .caption'), draw=$('draw-tools'), view=document.getElementById('viewport-tools');
if(!cap||!draw||!view)return;
const E=(tag,cls,content)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(content)el.textContent=content;return el};
const first=E('div','c15-main'), second=E('div','c15-extra');
const file=E('span','c15-filename'),filename=$('filename'),group=view.querySelector('.b14-edit-nav');
if(filename)file.append(filename);
file.title='当前文件；也可把 SVG 拖到画布';
const make=(id,label,child)=>{
  const d=E('details','c15-menu'); d.id=id;
  d.append(E('summary',null,label),child);
  return d;
};
first.append(draw,view);
const menus=[], science=document.getElementById('sgeo-tools');
if(science){science.classList.add('c15-menu'); const pop=E('div','c15-science-popup'); for(const child of [...science.children])if(child.localName!=='summary')pop.append(child);science.append(pop);menus.push(science)}
const links=$('connector-tools'), layout=$('layout-tools');
if(links)menus.push(make('c15-connect','连线',links));
if(layout)menus.push(make('c15-layout','排列',layout));
if(group)menus.push(make('c15-group','分组选择',group));
second.append(...menus,file);
cap.replaceChildren(first,second);
cap.classList.add('c15-toolbar');
for(const d of menus){
  d.querySelector('summary')?.addEventListener('click',()=>{
    if(!d.open)for(const other of menus)if(other!==d)other.open=false;
  });
  d.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&d.open&&e.target===d.querySelector('summary')){
      e.preventDefault();d.open=false;
    }
  });
}
queueMicrotask(()=>{
const guide=$('beginnerTools')?.querySelector(':scope > details');
if(guide){
  const key='sketch15.beginnerGuideOpen';
  try{guide.open=localStorage.getItem(key)==='1'}catch{guide.open=false}
  guide.addEventListener('toggle',()=>{try{localStorage.setItem(key,guide.open?'1':'0')}catch{}});
}
});
})();
