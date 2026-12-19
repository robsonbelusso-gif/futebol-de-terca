'use strict';
const cash = () => Object.fromEntries(['Horário (Campo)', 'Extra', 'Churrasco', 'Lenha/Assador'].map(k => [k, Array(12).fill(null)]));
const sampleYear = () => ({ p:[], g:[], fine:[], s:{}, f:cash(), cashV2:true });
function fixtureState() {
  const baseline = { '2026':sampleYear(), '2027':sampleYear() };
  return {
    '2026':{...sampleYear(), g:[['2026-01-13',6,6,100,'2026-01-14'], ['2026-01-20',9,8,100,null], ['2026-12-22',null,null]],
      cash139Correction:true, closingDraft2026:{ description:'Demonstração', amount:0 }},
    '2027':{...sampleYear(), calendarSeeded:true},
    _appConfig:{ calculationBaseline:baseline }
  };
}
const account = {user:{id:'futebol-fixture-a',email:'demo@example.invalid'}};
function mockClientSource() {
  return `
    const clone = value => JSON.parse(JSON.stringify(value));
    let snapshot = ${JSON.stringify(fixtureState())}, revision = 10;
    const ok = data => ({data,error:null,status:200});
    const reset = ev => {
      if (window.__futebolFixtureReadFail) return Promise.resolve({data:null,error:{message:'indisponível'},status:503});
      return Promise.resolve(ok(ev));
    };
    function newFixtureClient() { return {
      auth:{signOut: async()=>ok(null)},
      from: table => ({select: columns => {
        if (table !== 'futebol_state' || columns !== 'revision,payload') throw Error('Leitura fora da demonstração');
        return reset([{revision,payload:clone(snapshot)}]);
      }}),
      rpc: async (name,args) => {
        if (name === 'futebol_subscription_status') return ok({registered:true,exempt:true,is_admin:false,server_now:new Date().toISOString()});
        if (name === 'futebol_save_state') {
          if (args.expected_revision !== revision) return ok(null);
          snapshot = clone(args.snapshot);
          return ok(++revision);
        }
        throw Error('Operação indisponível na demonstração');
      }
    }; }`;
}
module.exports = {account, fixtureState, mockClientSource};
