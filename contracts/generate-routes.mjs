import { readFile, writeFile } from 'node:fs/promises';
const spec=JSON.parse(await readFile(new URL('./openapi.json',import.meta.url),'utf8'));
const registry={};
for (const [path, methods] of Object.entries(spec.paths)) {
  for (const [method, op] of Object.entries(methods)) {
    if (registry[op.operationId]) throw new Error('Duplicate operationId '+op.operationId);
    registry[op.operationId]={method:method.toUpperCase(),path,module:op['x-module'],owner:op['x-owner'],roles:op['x-roles'],bodyRequired:!!op.requestBody?.required,successStatus:Number(Object.keys(op.responses).find(x=>/^2/.test(x)))};
  }
}
const file=new URL('./routes.js',import.meta.url);
const old=await readFile(file,'utf8');
const idx=old.indexOf('export function resolveOperation');
if(idx<0) throw new Error('resolveOperation helper not found; do not overwrite registry');
const helper=old.slice(idx);
await writeFile(file,'// Generated from openapi.json. Run npm run contract:generate after contract review.\nexport const operations = '+JSON.stringify(registry,null,2)+';\n'+helper);
