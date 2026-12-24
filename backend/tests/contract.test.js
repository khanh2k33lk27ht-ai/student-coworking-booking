import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApp} from '../src/app.js';
import {operations,resolveOperation} from '../../contracts/routes.js';
import {BOOKING_STATUS,ROLE} from '../../contracts/domain.js';
import {makeRouter} from '../src/http/router.js';
import {errorHandler} from '../src/middleware/errors.js';
import {validateOperation,validateResponseExample} from '../src/http/validation.js';
import express from 'express';
const spec=JSON.parse(await readFile(new URL('../../contracts/openapi.json',import.meta.url),'utf8'));
const registry={};
for (const [path,methods] of Object.entries(spec.paths)) for(const [method,op] of Object.entries(methods)){
 assert.ok(!registry[op.operationId],'duplicate operationId');
 registry[op.operationId]={method:method.toUpperCase(),path,module:op['x-module'],owner:op['x-owner'],roles:op['x-roles'],bodyRequired:!!op.requestBody?.required,successStatus:Number(Object.keys(op.responses).find(x=>/^2/.test(x)))};
}
async function withApp(app,fn){
 const server=app.listen(0,'127.0.0.1');
 try{await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});await fn('http://127.0.0.1:'+server.address().port);}
 finally{await new Promise(resolve=>server.close(resolve));}
}
test('registry = OpenAPI, enums match',()=>{
 assert.deepEqual(operations,registry);
 assert.deepEqual(Object.values(BOOKING_STATUS),spec.components.schemas.BookingStatus.enum);
 assert.deepEqual(Object.values(ROLE),spec.components.schemas.Role.enum);
 assert.equal(new Set(Object.values(operations).filter(x=>x.module!=='system').map(x=>x.module)).size,8);
});
test('Postman covers each v1 method and path once', async () => {
 const postman = JSON.parse(await readFile(new URL('../../contracts/postman-collection.json',import.meta.url),'utf8'));
 const requests = postman.item.flatMap(group => group.item);
 assert.equal(requests.length, Object.keys(operations).length);
 assert.equal(new Set(requests.map(item => item.name)).size, requests.length);
 for (const { name, request } of requests) {
  const op = operations[name];
  assert.ok(op, name);
  assert.equal(request.method, op.method, name);
  assert.equal(request.url.split('?')[0], '{{baseUrl}}' + op.path.replace('{id}', '{{id}}'), name);
 }
});
test('operationId resolves path and query',()=>{
 assert.equal(resolveOperation('getAvailability',{id:1},{date:'2030-01-02',slotId:2}).path,'/spaces/1/availability?date=2030-01-02&slotId=2');
 assert.throws(()=>resolveOperation('getAvailability',{},{}),/Missing path parameter/);
});
test('health and unknown API on real app',()=>withApp(createApp(),async base=>{
 const r=await fetch(base+'/api/v1/health');assert.equal(r.status,200);assert.deepEqual((await r.json()).data,{status:'ok',scope:'starter'});
 const unknown=await fetch(base+'/api/v1/not-a-route');assert.equal(unknown.status,404);
}));
test('all business route factories mount correct IDs (isolated stubs; remains valid after implementation)',()=>{
 const app=express();
 for(const m of new Set(Object.values(operations).filter(x=>x.module!=='system').map(x=>x.module)))app.use('/api/v1',makeRouter(m));
 return withApp(app,async base=>{
  for(const [id,op] of Object.entries(operations)){
   if(op.module==='system')continue;
   const path=op.path.replace(/\{\w+\}/g,'1');
   const result=await fetch(base+'/api/v1'+path,{method:op.method});
   assert.equal(result.status,501,id);const body=await result.json();assert.equal(body.code,'NOT_IMPLEMENTED',id);assert.equal(body.details.operationId,id);
  }
 });
});
test('registered protected write denied without origin or session',()=>withApp(express().use('/api/v1',makeRouter('booking',{createBooking:(_req,res)=>res.status(201).json({data:{}})})),async base=>{
 const r=await fetch(base+'/api/v1/bookings',{method:'POST'});assert.equal(r.status,403);
 const goodOrigin=await fetch(base+'/api/v1/bookings',{method:'POST',headers:{Origin:process.env.APP_ORIGIN||'http://localhost:5173'}});assert.equal(goodOrigin.status, 401);
}));
test('all body and response examples valid against OpenAPI schema',()=>{
 for(const methods of Object.values(spec.paths)) for(const op of Object.values(methods)){
  const body=op.requestBody?.content?.['application/json']?.example;
  const path={},query={};
  for(const p of op.parameters||[]){
   if(p.in==='path')path[p.name]='1';
   if(p.in==='query'&&p.required)query[p.name]=p.schema.format==='date'?'2030-01-02':'1';
  }
  validateOperation(op.operationId,{path,query,body});
  for(const [status,response] of Object.entries(op.responses)){
   const example=response.content?.['application/json']?.example;
   if(example!==undefined)assert.equal(validateResponseExample(op.operationId,status,example),true);
  }
 }
});
test('request validation rejects unexpected keys, missing values, invalid dates and coerces query/path',()=>{
 const valid=validateOperation('getAvailability',{path:{id:'1'},query:{date:'2030-01-02',slotId:'2'}});
 assert.equal(valid.path.id,1);assert.equal(valid.query.slotId,2);
 const page=validateOperation('listMyBookings',{query:{}});assert.equal(page.query.page,1);assert.equal(page.query.limit,20);
 assert.throws(()=>validateOperation('getAvailability',{path:{id:'1'},query:{date:'2030-02-30',slotId:'2'}}),/Dữ liệu không hợp lệ/);
 assert.throws(()=>validateOperation('createBooking',{body:{seatId:1,slotId:1,date:'2030-01-02',userId:7}}),/Dữ liệu không hợp lệ/);
 assert.throws(()=>validateOperation('createBooking',{body:{seatId:'1',slotId:1,date:'2030-01-02'}}),/Dữ liệu không hợp lệ/);
});
test('implemented handler gets validated body, invalid input 400',()=>{
 const app=express().use(express.json()).use('/api/v1',makeRouter('accounts',{register:(req,res)=>res.status(201).json({data:{fullName:req.validated.body.fullName}})})).use(errorHandler);
 return withApp(app,async base=>{
  const headers={Origin:process.env.APP_ORIGIN||'http://localhost:5173','Content-Type':'application/json'};
  const bad=await fetch(base+'/api/v1/auth/register',{method:'POST',headers,body:'{}'});assert.equal(bad.status,400);
  const good=await fetch(base+'/api/v1/auth/register',{method:'POST',headers,body:JSON.stringify({email:'test@example.invalid',fullName:'Test',password:'Example123!'})});assert.equal(good.status,201);
 });
});
