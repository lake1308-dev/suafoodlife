const fs=require('fs'),vm=require('vm'),assert=require('assert'),zlib=require('zlib');
const app=fs.readFileSync('app.js','utf8');
async function run(options={}){
 const nodes={},node=id=>nodes[id]||(nodes[id]={textContent:'',innerHTML:'',dataset:{},focus(){}}),calls=[];
 const ctx={URL,Response,Blob,DecompressionStream,TextDecoder,Uint8Array,DB_RECIPES:[],recipeLoadState:'loading',lang:'ko',$:node,console:{warn(){}},fetch:async url=>{
  const index=calls.length;calls.push(url);
  if(options.allFail||index===options.fail)return {ok:false,status:503};
  if(index===options.reject)throw Error('network');
  const data={recipes:[{id:'recipe-'+index,names:{ko:'메뉴 '+index,en:'Menu '+index},steps:{ko:['단계 '+index]}}]};
  if(index===options.empty)data.recipes=[];
  if(index===options.invalid)data.recipes=[null];
  const plain=Buffer.from(JSON.stringify(data)),bytes=index===2?zlib.gzipSync(plain):plain;
  return {ok:true,json:async()=>data,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
 }};
 ctx.tr=(en,ko)=>ctx.lang==='ko'?ko:en;
 vm.createContext(ctx);vm.runInContext(app.slice(app.indexOf('function updateRecipeReadiness('),app.indexOf('function bulkToIngredient(')),ctx);
 await ctx.loadRecipeDB();return {ctx,node,calls};
}
(async()=>{
 const complete=await run();assert.equal(complete.ctx.recipeLoadState,'ready');assert.equal(complete.calls.length,7);assert.deepEqual(Array.from(complete.ctx.DB_RECIPES,r=>r.id),Array.from({length:7},(_,i)=>'recipe-'+i));assert(complete.node('recipeReadiness').textContent.includes('준비 완료'));assert.equal(complete.node('recipeReadiness').dataset.state,'ready');
 for(const options of [{fail:0},{fail:1},{reject:6},{empty:3},{invalid:4}]){const result=await run(options);assert.equal(result.calls.length,7);assert.equal(result.ctx.recipeLoadState,'partial');assert.equal(result.ctx.DB_RECIPES.length,6);assert(result.node('recipeReadiness').textContent.includes('일부 레시피 자료'));}
 const failed=await run({allFail:true});assert.equal(failed.ctx.recipeLoadState,'failed');assert.equal(failed.ctx.DB_RECIPES.length,0);assert(failed.node('recipeReadiness').textContent.includes('새로고침'));
 const ctx=complete.ctx;ctx.DB_RECIPES=[];ctx.DISHES=[];ctx.normalize=s=>s;ctx.recipeSearchScore=()=>Infinity;ctx.recipeMatchScore=()=>Infinity;ctx.recipeLoadState='partial';
 vm.runInContext(app.slice(app.indexOf('function recipeSearch(q)'),app.indexOf('$("recipeSearchInput").addEventListener("compositionstart"')),ctx);ctx.recipeSearch('없는 메뉴');assert(complete.node('recipeSearchResults').innerHTML.includes('불러오지 못해'));
 ctx.recipeLoadState='ready';ctx.recipeSearch('없는 메뉴');assert(complete.node('recipeSearchResults').innerHTML.includes('일치하는 레시피가 없습니다'));
 ctx.recipeLoadState='loading';ctx.recipeSearch('없는 메뉴');assert(complete.node('recipeSearchResults').innerHTML.includes('자동으로 표시'));
 ctx.location={hash:'#recipe=recipe-1'};ctx.renderDBRecipe=r=>{ctx.opened=r.id};vm.runInContext(app.slice(app.indexOf('function openSharedRecipe('),app.indexOf('function renderDBRecipe(r,')),ctx);
 ctx.recipeLoadState='partial';ctx.openSharedRecipe();assert(complete.node('sharedRecipeStatus').textContent.includes('일부 레시피 자료'));
 ctx.DB_RECIPES=[{id:'recipe-1'}];ctx.openSharedRecipe();assert.equal(ctx.opened,'recipe-1');assert.equal(complete.node('sharedRecipeStatus').textContent,'');
 ctx.recipeLoadState='partial';ctx.lang='en';ctx.updateRecipeReadiness();assert(complete.node('recipeReadiness').textContent.includes('Some recipe data'));
 assert(!/loadRecipeDB\(\)\.then\(\(\)=>\{recipeLoadState=/.test(app),'bootstrap must retain partial state');
 console.log('PASS 7 recipe sources: preserved source order, base-file recovery, HTTP/network failures, invalid batches, gzip/plain decoding, accurate readiness and missing-result/shared-link messages.');
})().catch(error=>{console.error(error);process.exitCode=1});
