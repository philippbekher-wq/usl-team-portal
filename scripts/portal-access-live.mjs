// Isolated production authorization check. Creates one temporary login, links
// an unused test team, then cleans up. Sends no emails/submissions or uploads.
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'

const url=process.env.VITE_SUPABASE_URL
if(url!=='https://hhjwscudrubwoaddzbmr.supabase.co')throw new Error('Unexpected project')
const options={auth:{persistSession:false,autoRefreshToken:false}}
const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,options)
const client=createClient(url,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,options)
const checked=async(p)=>{const {data,error}=await p;if(error)throw error;return data}
const team=await checked(admin.from('teams').select('id,name,auth_user_id').eq('name','Testing team 3').is('auth_user_id',null).single())
const email=`portal-access-${crypto.randomUUID()}@example.test`
let userId,token
async function call(name,method='GET'){
 const response=await fetch(`${url}/functions/v1/${name}`,{
  method,headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
  ...(method==='POST'?{body:'{}'}:{}),signal:AbortSignal.timeout(45000),
 })
 const body=await response.json()
 return {status:response.status,body}
}
try{
 const created=await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{compensation_overview:true,image_rights_approvals:true}})
 if(created.error)throw created.error
 userId=created.data.user.id
 const initial=await checked(admin.from('team_portal_access').select('*').eq('user_id',userId).single())
 assert.equal(initial.compensation_overview,false)
 assert.equal(initial.image_rights_approvals,false)
 assert.equal(initial.email,email)
 await checked(admin.from('teams').update({auth_user_id:userId}).eq('id',team.id).is('auth_user_id',null).select('id').single())
 const link=await admin.auth.admin.generateLink({type:'magiclink',email})
 if(link.error)throw link.error
 const verified=await client.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:'magiclink'})
 if(verified.error)throw verified.error
 token=verified.data.session.access_token

 for(const [compensation_overview,image_rights_approvals] of [[false,false],[true,false],[false,true],[true,true]]){
  await checked(admin.from('team_portal_access').update({compensation_overview,image_rights_approvals}).eq('user_id',userId))
  const own=await checked(client.from('team_portal_access').select('user_id,compensation_overview,image_rights_approvals'))
  assert.equal(own.length,1)
  assert.equal(own[0].user_id,userId)
  const escalation=await client.from('team_portal_access').update({compensation_overview:true,image_rights_approvals:true}).eq('user_id',userId)
  assert.ok(escalation.error,'A browser must not change its access switches')
  const lookups=await checked(client.from('approvals_material_types').select('code'))
  assert.equal(lookups.length>0,image_rights_approvals)
  const results=await Promise.all([
   call('team-summary'),call('compensation-histogram?metric=salary'),call('league-players'),call('approvals/submit','POST'),
  ])
  const [summary,histogram,players,approvals]=results
  assert.equal(summary.status,compensation_overview||image_rights_approvals?200:403,`Summary: ${summary.status} ${summary.body.error||''}`)
  if(image_rights_approvals&&!compensation_overview){
   assert.equal(summary.body.averageBaseCompensation,null)
   assert.equal(summary.body.averageSalary,null)
  }
  for(const result of [histogram,players]){
   if(compensation_overview)assert.ok(result.status===200||result.status===404,`Allowed compensation endpoint failed: ${result.status} ${result.body.error||''}`)
   else assert.equal(result.status,403)
  }
  assert.equal(approvals.status,image_rights_approvals?400:403)
  console.log(JSON.stringify({compensation_overview,image_rights_approvals,statuses:results.map(r=>r.status)}))
 }
 console.log('Live access checks passed: four combinations, live API authorization, redacted summary, per-account RLS, forged metadata ignored, and no self-escalation.')
}finally{
 await client.auth.signOut({scope:'local'})
 if(userId){
  await checked(admin.from('teams').update({auth_user_id:null}).eq('id',team.id).eq('auth_user_id',userId))
  await checked(admin.auth.admin.deleteUser(userId))
  const leftovers=await checked(admin.from('team_portal_access').select('user_id').eq('user_id',userId))
  assert.equal(leftovers.length,0)
 }
}
