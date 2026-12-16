// Rule-only manifest editor. Locator structure, types, options, and master IDs remain untouched.
export function reviseRules(config,templateId,changes){
  const output=structuredClone(config);
  const template=output.templates.find(t=>t.id===templateId);
  if(!template)throw Error('Template not found');
  if(template.readOnly)throw Error('Reference mapping rules require separate review');
  for(const [key,change] of Object.entries(changes)){
    const field=template.fields.find(f=>f.key===key);
    if(!field||field.readOnly)throw Error('Field is read-only or missing');
    if(typeof change.required!=='boolean'||!Array.isArray(change.placeholders)||change.placeholders.length>30||change.placeholders.some(p=>typeof p!=='string'||p.length>300))throw Error('Invalid mapping rule');
    field.required=change.required;
    field.placeholders=[...new Set(change.placeholders.map(s=>s.trim()).filter(Boolean))];
  }
  return output;
}
export function locatorLabel(f){
  const l=f.locator||{};
  if(l.sheet!==undefined)return String(l.sheet)+' / '+String(l.cell||'?')+' · anchor '+String(l.anchorCell||'?');
  if(l.table!==undefined)return 'Table '+(Number(l.table)+1)+' / row '+(Number(l.row)+1)+' / cell '+(Number(l.col)+1);
  return 'Unsupported or missing locator';
}
