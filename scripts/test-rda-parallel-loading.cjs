const fs=require('fs'),vm=require('vm'),assert=require('assert'),zlib=require('zlib');
const app=fs.readFileSync('app.js','utf8');
const loader=app.slice(app.indexOf('async function loadIngredientDB()'),app.indexOf('const SEARCH_GROUPS='));
const files=[['data/rda-basic-1000.json.gz',1000],['data/rda-foods-1001-2000.json.gz',1000],...Array.from({length:10},(_,i)=>['data/rda-foods-2001-2500-p'+(i+1)+'.json.gz',50]),['data/rda-foods-remaining-811.json.gz',811]];
const json=data=>({ok:true,json:async()=>data});
async function run(options={}){
 let active=0,maxActive=0;const finished=[],warnings=[];
 const ctx={console:{warn:(...args)=>warnings.push(args)},Response,Blob,DecompressionStream,TextDecoder,Uint8Array,DB_INGREDIENTS:[],DB_ALIAS:new Map(),BASIC_INGREDIENT_NAMES:{shared:'기본 재료'},normalize:s=>s,ingredientLoadState:'loading',rebuildIngredientIndex(){},refreshPendingSearch(){},updateSearchReadiness(){},fetch:async url=>{
  const path=url.split('?')[0];
  if(path==='data/ingredients.json')return json({ingredients:[{id:'shared',names:{ko:'기본 이름'},aliases:{ko:['별칭']},nutrition_per_100g:{kcal:1}}]});
  if(path==='data/nutrition-kfind.json')return json({records:[]});
  const index=files.findIndex(([p])=>p===path);
  if(index<0)return json({ingredients:[],products:[]});
  active++;maxActive=Math.max(maxActive,active);
  await new Promise(resolve=>setTimeout(resolve,index===0?80:2));active--;finished.push(index);
  if(index===options.fail)return {ok:false,status:503};
  const count=files[index][1],ingredients=Array.from({length:count},(_,i)=>({id:'source-'+index+'-'+i,names:{ko:'Source '+index},nutrition_per_100g:{kcal:index*10+i},sources:[{source_record_id:'batch-'+index}],allergen_info:{status:'unverified',batch:index}}));
  const data={record_count:index===options.malformed?count-1:count,ingredients};
  if(index===0||index===12)data.curated_id_by_record={[ingredients[0].id]:'shared'};
  if(index===options.invalidRecord)data.ingredients[0]=null;
  if(index===options.invalidArray)data.ingredients="x".repeat(count);
  const plain=Buffer.from(JSON.stringify(data)),bytes=index===1?zlib.gzipSync(plain):plain;
  return {ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
 }};
 vm.createContext(ctx);vm.runInContext(loader,ctx);await ctx.loadIngredientDB();
 return {ctx,maxActive,finished,warnings};
}
(async()=>{
 const complete=await run();assert.equal(complete.ctx.ingredientLoadState,'ready');assert.equal(complete.maxActive,4);assert(complete.finished.indexOf(12)<complete.finished.indexOf(0),'finish order differs from source order');assert.equal(complete.ctx.DB_INGREDIENTS.length,3310);
 const shared=complete.ctx.DB_INGREDIENTS.find(x=>x.id==='shared');assert.equal(shared.nutrition_per_100g.kcal,120);assert.equal(shared.sources[0].source_record_id,'batch-12');assert.equal(shared.names.ko,'기본 이름');assert.equal(shared.aliases.ko[0],'별칭');assert.equal(shared.allergen_info.batch,12);assert.equal(complete.ctx.DB_ALIAS.get('기본 재료'),'shared');assert(complete.ctx.DB_INGREDIENTS.some(x=>x.id==='source-1-999'),'gzip batch decoded');
 const failed=await run({fail:3});assert.equal(failed.ctx.ingredientLoadState,'partial');assert.equal(failed.ctx.DB_INGREDIENTS.length,3260);assert(failed.ctx.DB_INGREDIENTS.some(x=>x.id==='source-12-810'));assert.equal(failed.warnings.length,1);
 const invalid=await run({malformed:12});assert.equal(invalid.ctx.ingredientLoadState,'partial');assert.equal(invalid.ctx.DB_INGREDIENTS.find(x=>x.id==='shared').sources[0].source_record_id,'batch-0');assert(!invalid.ctx.DB_INGREDIENTS.some(x=>x.id==='source-12-810'),'incomplete batch is not merged');assert.equal(invalid.warnings.length,1);
 for(const option of ['invalidRecord','invalidArray']){const broken=await run({[option]:2});assert.equal(broken.ctx.ingredientLoadState,'partial');assert(broken.ctx.DB_INGREDIENTS.some(x=>x.id==='source-12-810'));assert.equal(broken.warnings.length,1);}
 console.log('PASS 13 ingredient batches: four-request limit, out-of-order completion, deterministic source/nutrition/allergen merge, gzip/plain decoding, failure isolation and incomplete-batch rejection.');
})().catch(error=>{console.error(error);process.exitCode=1});
