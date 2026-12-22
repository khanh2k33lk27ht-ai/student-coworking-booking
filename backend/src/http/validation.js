import {readFileSync} from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { AppError } from './respond.js';

const spec=JSON.parse(readFileSync(new URL('../../../contracts/openapi.json',import.meta.url),'utf8'));
const schemaId='https://coworking.invalid/contract-v1';
const mapRefs=value=>{
  if (Array.isArray(value)) return value.map(mapRefs);
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==='$ref'&&typeof v==='string'&&v.startsWith('#/components/schemas/')?schemaId+'#/$defs/'+v.split('/').pop():mapRefs(v)]));
  return value;
};
const schemaDoc={$id:schemaId,$defs:mapRefs(spec.components.schemas)};
const ajvBody=new Ajv2020({strict:false,allErrors:true});
const ajvParams=new Ajv2020({strict:false,allErrors:true,useDefaults:true});
for (const ajv of [ajvBody,ajvParams]) {addFormats(ajv);ajv.addSchema(schemaDoc);}
const cache={};
function parameterValidator(op,where){
 const list=(op.parameters||[]).filter(p=>p.in===where);
 const shape={type:'object',properties:Object.fromEntries(list.map(p=>[p.name,mapRefs(p.schema)])),required:list.filter(p=>p.required).map(p=>p.name),additionalProperties:false};
 return {list,validate:ajvParams.compile(shape)};
}
function normalize(input,list){
 const result={...input};
 for(const p of list){
  const raw=result[p.name];if(raw===undefined)continue;
  const base=p.schema.$ref?spec.components.schemas[p.schema.$ref.split('/').pop()]:p.schema;
  if(base.type==='integer' && typeof raw==='string' && /^[0-9]+$/.test(raw)) result[p.name]=Number(raw);
  else if(base.type==='boolean' && raw==='true')result[p.name]=true;
  else if(base.type==='boolean' && raw==='false')result[p.name]=false;
 }
 return result;
}
const ops=Object.values(spec.paths).flatMap(methods=>Object.values(methods));
for(const op of ops){
 const bodySchema=op.requestBody?.content?.['application/json']?.schema;
 cache[op.operationId]={path:parameterValidator(op,'path'),query:parameterValidator(op,'query'),body:bodySchema?ajvBody.compile(mapRefs(bodySchema)):null};
}
const issues=(validate,scope)=>(validate.errors||[]).map(e=>({field:scope+e.instancePath+(e.params.missingProperty?'/'+e.params.missingProperty:''),message:e.message||'Không hợp lệ'}));
export function validateOperation(id,raw={}){
 const v=cache[id];if(!v)throw new Error('Unknown operation: '+id);
 const path=normalize(raw.path||{},v.path.list),query=normalize(raw.query||{},v.query.list);
 const findings=[];
 if(!v.path.validate(path))findings.push(...issues(v.path.validate,'path'));
 if(!v.query.validate(query))findings.push(...issues(v.query.validate,'query'));
 // Normalize the email before the OpenAPI format check. Passwords are never trimmed.
 const body=(id==='register'||id==='login') && typeof raw.body?.email==='string'
   ? {...raw.body,email:raw.body.email.trim().toLowerCase()} : raw.body;
 if(v.body){if(!v.body(body))findings.push(...issues(v.body,'body'));}
 else if(body!==undefined && body!==null && (typeof body!=='object' || Array.isArray(body) || Object.keys(body).length)) findings.push({field:'body',message:'Operation không nhận body'});
 if(findings.length)throw new AppError(400,'INVALID_INPUT','Dữ liệu không hợp lệ',{issues:findings});
 return {path,query,body:v.body?body:undefined};
}
export const validateRequest=id=>(req,_res,next)=>{
 try {req.validated=validateOperation(id,{path:req.params,query:req.query,body:req.body});return next();}
 catch(error){return next(error);}
};
export function validateResponseExample(id,status,payload){
 const op=ops.find(x=>x.operationId===id);
 let response=op?.responses?.[String(status)];
 if(response?.$ref)response=spec.components.responses[response.$ref.split('/').pop()];
 const schema=response?.content?.['application/json']?.schema;
 if(!schema)throw new Error('No response schema: '+id+' '+status);
 const check=ajvBody.compile(mapRefs(schema));
 if(!check(payload))throw new Error(id+': '+JSON.stringify(check.errors));
 return true;
}
