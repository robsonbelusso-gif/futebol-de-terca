const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function fixture(confirmed, originalYear='2026'){
  const fields=new Map(),stored=new Map(),prompts=[];
  let renders=0,saves=0,htmlForm='';
  const year={value:originalYear};
  const clear=()=>{fields.clear();htmlForm='';};
  const form={
    set innerHTML(markup){
      clear();htmlForm=markup;
      for (const id of ['gd','gr','gb']) {
        const match=markup.match(new RegExp('<input id="'+id+'"[^>]*value="([^"]*)"'));
        assert.ok(match,id);
        fields.set(id,{value:match[1],defaultValue:match[1],validity:{badInput:false}});
      }
    },
    get innerHTML(){return htmlForm;},
    replaceChildren:clear,scrollIntoView(){}
  };
  const ctx=vm.createContext({document:{getElementById(id){return id==='year'?year:id==='gameForm'?form:fields.get(id)||null;}},localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)},Intl,setTimeout,clearTimeout,confirm(m){prompts.push(m);return confirmed;},alert(){throw Error('unexpected alert')}});
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  ctx.onRender=()=>{renders++;clear();};ctx.onSave=()=>{saves++;};
  ctx.canEdit=()=>true;
  const run=code=>vm.runInContext(code,ctx);
  run(`db={'2026':{g:[['2026-12-08',2,1]],p:[]},'2027':{g:[['2027-01-05',3,0]],p:[]}};
    tab='Jogos';gamesMonth=4;month=7;day='${originalYear}-05-03';render=()=>onRender();save=()=>onSave();
    teamName=k=>k;gameForm(0);saveViewPreferences()`);
  return {run,year,fields,form,prompts,stored,get renders(){return renders},get saves(){return saves},
    toggleSeason(next){const control={checked:next,isConnected:true};ctx.seasonControl=control;run('setSeasonEnded('+JSON.stringify(next)+',seasonControl)');return control;},
    choose(next){year.value=next;run('selectExercise('+JSON.stringify(next)+')')}, get state(){return run('JSON.stringify(db)')}};
}
test('declining native exercise change preserves dirty score, year, date, filters, saved view and both datasets',()=>{
  const f=fixture(false),state=f.state,pref=f.stored.get('futebol-view-preferences-v1');
  f.fields.get('gr').value='5';const old=f.form.innerHTML;
  f.choose('2027');
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Trocar o exercício/);
  assert.equal(f.year.value,'2026');assert.equal(f.run('day'),'2026-05-03');assert.equal(f.run('month'),7);assert.equal(f.run('gamesMonth'),4);
  assert.equal(f.form.innerHTML,old);assert.equal(f.fields.get('gr').value,'5');assert.equal(f.stored.get('futebol-view-preferences-v1'),pref);
  assert.equal(f.renders,0);assert.equal(f.saves,0);assert.equal(f.state,state);
});
test('reverse direction: bad numeric input still counts as pending',()=>{
  const f=fixture(false,'2027');f.fields.get('gb').validity.badInput=true;
  f.choose('2026');assert.equal(f.prompts.length,1);assert.equal(f.year.value,'2027');assert.equal(f.renders,0);
});
test('confirming dirty year change discards just local form, moves year and preserves both datasets',()=>{
  const f=fixture(true),state=f.state;f.fields.get('gd').value='2026-12-09';f.choose('2027');
  assert.equal(f.prompts.length,1);assert.equal(f.year.value,'2027');assert.equal(f.form.innerHTML,'');assert.equal(f.run('day'),'2027-01-01');
  assert.equal(f.renders,1);assert.equal(f.saves,0);assert.equal(f.state,state);assert.equal(JSON.parse(f.stored.get('futebol-view-preferences-v1')).year,'2027');
});
test('untouched form may switch without confirmation',()=>{
  const f=fixture(false);f.choose('2027');assert.equal(f.prompts.length,0);assert.equal(f.year.value,'2027');assert.equal(f.renders,1);
});
test('choosing the same year never discards an edited score',()=>{
  const f=fixture(false);f.fields.get('gb').value='10';f.choose('2026');
  assert.equal(f.prompts.length,0);assert.equal(f.renders,0);assert.equal(f.fields.get('gb').value,'10');
});
test('cancelled form does not cause stale guards on switch',()=>{
  const f=fixture(false);f.run('cancelGameForm()');f.choose('2027');assert.equal(f.prompts.length,0);assert.equal(f.renders,1);
});
test('reopened new game retains original exercise and no operational changes',()=>{
  const f=fixture(false),state=f.state;f.run('gameForm(-1)');f.fields.get('gd').value='2026-05-12';
  f.choose('2027');assert.equal(f.prompts.length,1);assert.equal(f.year.value,'2026');assert.equal(f.fields.get('gd').value,'2026-05-12');assert.equal(f.state,state);
});

test('declining season closure retains draft and restores switch without saving or rendering',()=>{
  const f=fixture(false),state=f.state;f.fields.get('gr').value='9';
  const control=f.toggleSeason(true);
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/encerramento da temporada/);
  assert.equal(control.checked,false);assert.equal(f.fields.get('gr').value,'9');
  assert.equal(f.renders,0);assert.equal(f.saves,0);assert.equal(f.state,state);
});
test('declining reopening retains bad numeric input and the checked switch',()=>{
  const f=fixture(false);f.run('D().seasonEnded=true');const state=f.state;
  f.fields.get('gb').validity.badInput=true;const control=f.toggleSeason(false);
  assert.equal(f.prompts.length,1);assert.equal(control.checked,true);
  assert.equal(f.fields.get('gb').validity.badInput,true);assert.equal(f.renders,0);assert.equal(f.saves,0);assert.equal(f.state,state);
});
test('confirming season closure saves only the flag, not the draft score',()=>{
  const f=fixture(true),state=JSON.parse(f.state);f.fields.get('gr').value='9';
  const control=f.toggleSeason(true);state['2026'].seasonEnded=true;
  assert.equal(f.prompts.length,1);assert.equal(control.checked,true);
  assert.equal(f.form.innerHTML,'');assert.equal(f.renders,1);assert.equal(f.saves,1);
  assert.deepEqual(JSON.parse(f.state),state);
});
test('clean form closes season without confirmation',()=>{
  const f=fixture(false);const control=f.toggleSeason(true);
  assert.equal(f.prompts.length,0);assert.equal(control.checked,true);assert.equal(f.saves,1);assert.equal(f.renders,1);
});
test('blocked edit restores switch and leaves draft intact without asking to discard',()=>{
  const f=fixture(false),state=f.state;f.fields.get('gr').value='9';f.run('canEdit=()=>false');
  const control=f.toggleSeason(true);
  assert.equal(control.checked,false);assert.equal(f.prompts.length,0);assert.equal(f.fields.get('gr').value,'9');
  assert.equal(f.renders,0);assert.equal(f.saves,0);assert.equal(f.state,state);
});

test('canceling a dirty score and declining confirmation preserves the original form and all state',()=>{
  const f=fixture(false),state=f.state,pref=f.stored.get('futebol-view-preferences-v1');
  f.fields.get('gr').value='9';const form=f.form.innerHTML;
  f.run('gameFormTrigger={isConnected:true,focus(){throw Error("unexpected focus")}};cancelGameForm()');
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Cancelar a edição/);
  assert.equal(f.form.innerHTML,form);assert.equal(f.fields.get('gr').value,'9');
  assert.equal(f.run('gameFormYear'),'2026');assert.equal(f.state,state);assert.equal(f.stored.get('futebol-view-preferences-v1'),pref);
  assert.equal(f.saves,0);assert.equal(f.renders,0);
});
test('canceling invalid numeric input asks to discard even if the value appears unchanged',()=>{
  const f=fixture(false),state=f.state;
  f.fields.get('gb').validity.badInput=true;
  f.run('cancelGameForm()');
  assert.equal(f.prompts.length,1);assert.equal(f.fields.get('gb').validity.badInput,true);
  assert.equal(f.state,state);assert.equal(f.saves,0);assert.equal(f.renders,0);
});
test('confirming cancellation clears only the draft, restores focus and never saves',()=>{
  const f=fixture(true),state=f.state;
  f.fields.get('gd').value='2026-12-09';
  f.run('var cancelFocusCount=0;gameFormTrigger={isConnected:true,focus(o){if(o.preventScroll)cancelFocusCount++}};cancelGameForm()');
  assert.equal(f.prompts.length,1);assert.equal(f.run('cancelFocusCount'),1);
  assert.equal(f.form.innerHTML,'');assert.equal(f.run('gameFormYear'),null);assert.equal(f.run('gameFormTrigger'),null);
  assert.equal(f.state,state);assert.equal(f.saves,0);assert.equal(f.renders,0);
});
test('canceling an untouched score closes without confirmation or saves',()=>{
  const f=fixture(false),state=f.state;f.run('cancelGameForm()');
  assert.equal(f.prompts.length,0);assert.equal(f.form.innerHTML,'');
  assert.equal(f.state,state);assert.equal(f.saves,0);assert.equal(f.renders,0);
});
