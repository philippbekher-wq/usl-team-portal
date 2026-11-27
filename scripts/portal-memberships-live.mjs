// Temporary accounts only: shared-team membership, per-user rights, reassignment
// and removal. No team rows, real accounts, submissions, files or emails change.
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'

const url=process.env.VITE_SUPABASE_URL
if(url!=='https://hhjwscudrubwoaddzbmr.supabase.co')throw new Error('Unexpected project')
const options={auth:{persistSession:false,autoRefreshToken:false}}
const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,options)
const checked=async(p)=>{const {data,error}=await p;if(error)throw error;return data}
const team=await checked(admin.from('teams').select('id,name').eq('name','Testing team 3').single())
const otherTeam=await checked(admin.from('teams').select('id,name').eq('name','Testing team 2').single())
const people=[]
async function identity(){
 const email=`portal-membership-${crypto.randomUUID()}@example.test`
 const created=await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{compensation_overview:true,image_rights_approvals:true,team_id:otherTeam.id}})
 if(created.error)throw created.error
 const person={id:created.data.user.id,email,client:createClient(url,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,options),deleted:false}
 people.push(person)
 const row=await checked(admin.from('team_portal_users').select('*').eq('user_id',person.id).single())
 assert.equal(row.team_id,null);assert.equal(row.compensation_overview,false);assert.equal(row.image_rights_approvals,false)
 const link=await admin.auth.admin.generateLink({type:'magiclink',email})
 if(link.error)throw link.error
 const auth=await person.client.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:'magiclink'})
 if(auth.error)throw auth.error
 person.token=auth.data.session.access_token
 return person
}
async function call(person,path,method='GET'){
 const response=await fetch(`${url}/functions/v1/${path}`,{method,
  headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${person.token}`,'Content-Type':'application/json'},
  ...(method==='POST'?{body:'{}'}:{}),signal:AbortSignal.timeout(45000)})
 return {status:response.status,body:await response.json()}
}
try{
 const a=await identity(),b=await identity()
 await checked(admin.from('team_portal_users').update({team_id:team.id,compensation_overview:true,image_rights_approvals:true}).in('user_id',[a.id,b.id]))
 for(const person of [a,b]){
  const rows=await checked(person.client.from('teams').select('id'))
  assert.deepEqual(rows,[{id:team.id}])
  const own=await checked(person.client.from('team_portal_users').select('user_id,team_id'))
  assert.deepEqual(own,[{user_id:person.id,team_id:team.id}])
  const escalation=await person.client.from('team_portal_users').update({team_id:otherTeam.id}).eq('user_id',person.id)
  assert.ok(escalation.error,'An account must not assign its own team')
  const legacy=await checked(person.client.from('team_portal_access').select('user_id'))
  assert.deepEqual(legacy,[{user_id:person.id}])
 }
 const summaries=await Promise.all([call(a,'team-summary'),call(b,'team-summary')])
 assert.ok(summaries.every(s=>s.status===200));assert.equal(summaries[0].body.name,summaries[1].body.name)
 await checked(admin.from('team_portal_users').update({compensation_overview:false}).eq('user_id',b.id))
 assert.equal((await call(b,'compensation-histogram')).status,403)
 const bSummary=await call(b,'team-summary');assert.equal(bSummary.status,200);assert.equal(bSummary.body.averageSalary,null)
 const aProfile=await checked(a.client.from('team_portal_users').select('compensation_overview').single())
 assert.equal(aProfile.compensation_overview,true,'One member changed another member permissions')

 await checked(admin.from('team_portal_users').update({team_id:otherTeam.id}).eq('user_id',a.id))
 assert.deepEqual(await checked(a.client.from('teams').select('id')),[{id:otherTeam.id}])
 assert.deepEqual(await checked(b.client.from('teams').select('id')),[{id:team.id}])
 const moved=await call(a,'team-summary');assert.equal(moved.status,200);assert.notEqual(moved.body.name,bSummary.body.name)
 await checked(admin.from('team_portal_users').update({team_id:null}).eq('user_id',a.id))
 assert.equal((await call(a,'team-summary')).status,404)
 assert.equal((await call(a,'approvals/sync-players','POST')).status,403)
 assert.equal((await call(b,'team-summary')).status,200)
 await a.client.auth.signOut({scope:'local'})
 await checked(admin.auth.admin.deleteUser(a.id));a.deleted=true
 assert.deepEqual(await checked(b.client.from('teams').select('id')),[{id:team.id}])
 console.log('Live shared-team checks passed: two simultaneous users, independent feature access, no cross-account profile reads/self-assignment, cached-client compatibility, reassignment, unassignment and deletion without detaching the other member.')
}finally{
 for(const person of people){
  if(person.deleted)continue
  await person.client.auth.signOut({scope:'local'})
  await checked(admin.auth.admin.deleteUser(person.id))
  assert.deepEqual(await checked(admin.from('team_portal_users').select('user_id').eq('user_id',person.id)),[])
 }
}
