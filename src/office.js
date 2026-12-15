import JSZip from 'jszip';
import {normalize,assess} from './rules.js';
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main', S='http://schemas.openxmlformats.org/spreadsheetml/2006/main', R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const all=(n,ns,k)=>Array.from(n.getElementsByTagNameNS(ns,k));
const kids=(n,ns,k)=>Array.from(n?.childNodes||[]).filter(x=>x.nodeType===1&&x.namespaceURI===ns&&x.localName===k);
const wordText=n=>all(n,W,'t').map(x=>x.textContent).join(' ');
const xml=s=>{const d=new DOMParser().parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('Invalid Office XML');return d};
const serial=d=>new XMLSerializer().serializeToString(d);
const attr=(n,ns,k)=>n.getAttributeNS(ns,k);
function tableRows(t){return kids(t,W,'tr')}
function wordCell(tables,t,r,c){return kids(tableRows(tables[t]||null)[r],W,'tc')[c]}
function resolveWord(d,f){
  const tables=all(d,W,'tbl'), p=f.locator, a=p.anchor;
  if(!a?.text) throw Error('Mapping has no verified anchor');
  const matches=(t,r)=>{const c=wordCell(tables,t,r,a.col);return c&&normalize(wordText(c))===normalize(a.text)};
  let t=p.table,r=p.row;
  if(!matches(t,r+(a.offset||0))){
    const candidates=[];
    tables.forEach((table,ti)=>tableRows(table).forEach((_,ri)=>{if(matches(ti,ri))candidates.push([ti,ri-(a.offset||0)])}));
    if(candidates.length!==1)throw Error('Anchor missing or ambiguous; mapping must be reviewed');
    [t,r]=candidates[0];
  } else {
    // Repeated labels are only safe at their exact mapped coordinates.
    const count=tables.reduce((n,table,ti)=>n+tableRows(table).filter((_,ri)=>matches(ti,ri)).length,0);
    if(count>1 && !p.allowRepeated)throw Error('Repeated label; manual review required');
  }
  const cell=wordCell(tables,t,r,p.col);
  if(!cell)throw Error('Mapped cell absent');
  if(all(cell,W,'tbl').length||all(cell,W,'drawing').length||all(cell,W,'pict').length||all(cell,W,'fldChar').length||all(cell,W,'object').length)throw Error('Contains embedded content; edit manually');
  if(all(cell,'*','checkBox').length||all(cell,'*','checkbox').length)throw Error('Checkbox control requires manual review');
  if(['ins','del','hyperlink','commentRangeStart'].some(k=>all(cell,W,k).length))throw Error('Tracked changes, links or comments require manual review');
  if(all(cell,W,'sdt').length>1)throw Error('Multiple content controls; edit manually');
  const control=all(cell,W,'sdt')[0];
  if(control && (all(control,W,'date').length||all(control,W,'lock').length))throw Error('Date or locked control requires manual review');
  return cell;
}
function writeWord(cell,value){
  const d=cell.ownerDocument, ts=all(cell,W,'t');
  const control=all(cell,W,'sdt')[0];
  const dropdown=control&&all(control,W,'dropDownList')[0];
  if(dropdown){const opts=all(dropdown,W,'listItem').map(x=>attr(x,W,'displayText')||attr(x,W,'value'));if(!opts.includes(value))throw Error('Not an allowed Word dropdown value')}
  let first=ts[0];
  if(!first){
    const target=control?all(control,W,'sdtContent')[0]:cell;
    if(!target)throw Error('Unsupported content control');
    let p=all(target,W,'p')[0];if(!p){p=d.createElementNS(W,'w:p');target.appendChild(p)}
    const run=d.createElementNS(W,'w:r');p.appendChild(run);first=d.createElementNS(W,'w:t');run.appendChild(first);
  }
  for(const x of ts)x.textContent='';
  // Preserve run and paragraph structure, styles, images elsewhere and all other package parts.
  const lines=String(value).split(/\r?\n/);
  first.textContent=lines.shift()||'';first.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
  let after=first;for(const line of lines){const br=d.createElementNS(W,'w:br'), t=d.createElementNS(W,'w:t');t.textContent=line;t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');after.parentNode.insertBefore(br,after.nextSibling);br.parentNode.insertBefore(t,br.nextSibling);after=t}
  if(control)for(const ph of all(control,W,'showingPlcHdr'))ph.parentNode.removeChild(ph);
}
function pathJoin(target){const parts=(target.startsWith('/')?target.slice(1):'xl/'+target).split('/'), out=[];for(const p of parts){if(p==='..')out.pop();else if(p&&p!=='.')out.push(p)}return out.join('/')}
async function workbook(zip){
  const book=xml(await zip.file('xl/workbook.xml').async('string')), rel=xml(await zip.file('xl/_rels/workbook.xml.rels').async('string'));
  const rels=new Map(Array.from(rel.getElementsByTagNameNS('*','Relationship')).map(x=>[x.getAttribute('Id'),pathJoin(x.getAttribute('Target'))]));
  const paths=new Map(all(book,S,'sheet').map(x=>[x.getAttribute('name'),rels.get(attr(x,R,'id'))]));
  const strings=zip.file('xl/sharedStrings.xml')?all(xml(await zip.file('xl/sharedStrings.xml').async('string')),S,'si').map(x=>all(x,S,'t').map(y=>y.textContent).join('')):[];
  return {paths,strings,docs:new Map()};
}
async function sheet(zip,b,name){const p=b.paths.get(name);if(!p||!zip.file(p))throw Error('Worksheet not found');if(!b.docs.has(p))b.docs.set(p,xml(await zip.file(p).async('string')));return {p,d:b.docs.get(p)}}
const getCell=(d,ref)=>all(d,S,'c').find(x=>x.getAttribute('r')===ref);
function readCell(c,strings){if(!c)return '';const v=kids(c,S,'v')[0]?.textContent||'';if(c.getAttribute('t')==='s')return strings[Number(v)]??'';if(c.getAttribute('t')==='inlineStr')return all(c,S,'t').map(x=>x.textContent).join('');return v}
function colNumber(ref){return (ref.match(/^[A-Z]+/)?.[0]||'').split('').reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)}
function resolveSheet(d,b,f){const p=f.locator;if(!p.anchorCell||!p.anchorText)throw Error('Mapping has no verified anchor');if(normalize(readCell(getCell(d,p.anchorCell),b.strings))!==normalize(p.anchorText))throw Error('Spreadsheet label changed; mapping requires review');
  const c=getCell(d,p.cell);if(c&&kids(c,S,'f').length)throw Error('Formula cells are read-only');return c;
}
function writeSheet(d,c,ref,value,type){
  if(!c){const rowNum=ref.match(/\d+$/)?.[0], row=all(d,S,'row').find(x=>x.getAttribute('r')===rowNum);if(!row)throw Error('Mapped worksheet row missing');c=d.createElementNS(S,'c');c.setAttribute('r',ref);const before=kids(row,S,'c').find(x=>colNumber(x.getAttribute('r'))>colNumber(ref));row.insertBefore(c,before||null)}
  for(const child of Array.from(c.childNodes))if(child.nodeType===1&&['v','is'].includes(child.localName))c.removeChild(child);
  if(type==='number'||type==='boolean'){if(type==='number'&&!Number.isFinite(Number(value)))throw Error('Invalid number');c.setAttribute('t',type==='boolean'?'b':'n');const v=d.createElementNS(S,'v');v.textContent=type==='boolean'?(String(value)==='1'?'1':'0'):String(Number(value));c.appendChild(v)}
  else{c.setAttribute('t','inlineStr');const i=d.createElementNS(S,'is'),t=d.createElementNS(S,'t');t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');t.textContent=value;i.appendChild(t);c.appendChild(i)}
}
export async function openOffice(bytes,template){
  const zip=await JSZip.loadAsync(bytes);
  const docx=template.format==='docx';let d,b;
  if(docx){const entry=zip.file('word/document.xml');if(!entry)throw Error('Not a supported DOCX package');d=xml(await entry.async('string'))}
  else if(template.format==='xlsx')b=await workbook(zip);else throw Error('Unsupported format');
  const loc=async f=>{if(docx)return {cell:resolveWord(d,f),d};const sh=await sheet(zip,b,f.locator.sheet);return {...sh,cell:resolveSheet(sh.d,b,f)}};
  const scan=async()=>{const result=[];for(const f of template.fields||[]){let value='',problem='';try{const x=await loc(f);value=docx?wordText(x.cell):readCell(x.cell,b.strings);if(!docx&&f.readOnly&&/^D\d+$/.test(f.locator.cell)&&f.locator.anchorCell?.startsWith('C')){const notes=readCell(getCell(x.d,'E'+f.locator.cell.slice(1)),b.strings);if(/\b(skip(?:ped)?|waiv(?:ed|er)|not applicable)\b/i.test(notes))problem='Checklist notes indicate a skipped or waived requirement; review evidence'}}catch(e){problem=e.message}result.push({...f,value,...assess(f,value,problem),editable:!problem&&!f.readOnly})}return result};
  const update=async changes=>{const dirty=new Set();for(const [key,value] of Object.entries(changes)){const f=template.fields.find(x=>x.key===key);if(!f||f.readOnly)throw Error('Field not writable: '+key);if(typeof value!=='string'||value.length>20000)throw Error('Invalid field value');if(f.options?.length&&!f.options.includes(value))throw Error('Invalid choice for '+f.label);const x=await loc(f);if(docx)writeWord(x.cell,value);else{writeSheet(x.d,x.cell,f.locator.cell,value,f.type);dirty.add(x.p)}}if(docx)zip.file('word/document.xml',serial(d));else for(const p of dirty)zip.file(p,serial(b.docs.get(p)));return zip.generateAsync({type:'uint8array',compression:'DEFLATE'})};
  return {scan,update};
}
export async function inspectOffice(bytes,format){
  const z=await JSZip.loadAsync(bytes);
  if(format==='docx'){const d=xml(await z.file('word/document.xml').async('string'));return all(d,W,'tbl').map((t,i)=>({table:i,rows:tableRows(t).map((r,j)=>({row:j,cells:kids(r,W,'tc').map(wordText)}))}))}
  if(format==='xlsx'){const b=await workbook(z),out=[];for(const name of b.paths.keys()){const {d}=await sheet(z,b,name);out.push({sheet:name,cells:all(d,S,'c').map(c=>({cell:c.getAttribute('r'),value:readCell(c,b.strings)})).filter(c=>c.value!=='').slice(0,500)})}return out}
  throw Error('Unsupported Office format');
}
