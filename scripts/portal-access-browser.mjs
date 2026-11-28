// Synthetic accounts/data only. All Supabase requests are intercepted, so these
// checks cannot send emails, change permissions or create real submissions.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'

const base=process.env.PORTAL_TEST_BASE_URL||'http://127.0.0.1:5188'
const url=new URL(process.env.VITE_SUPABASE_URL)
const artifacts=process.env.PORTAL_TEST_SCREENSHOTS||'screenshots/portal-access'
await mkdir(artifacts,{recursive:true})
const userId='11111111-1111-4111-8111-111111111111'
const orgId='22222222-2222-4222-8222-222222222222'
const teamId='55555555-5555-4555-8555-555555555555'
const otherTeamId='66666666-6666-4666-8666-666666666666'
const otherOrgId='77777777-7777-4777-8777-777777777777'
const user={id:userId,aud:'authenticated',role:'authenticated',email:'portal-qa@example.test',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}
const session={access_token:'synthetic-access-session',refresh_token:'synthetic-refresh',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}
const browser=await chromium.launch({channel:'chrome',headless:true})
const overflow=[]
try{
 for(const width of (process.env.PORTAL_TEST_WIDTH?[Number(process.env.PORTAL_TEST_WIDTH)]:[1440,390])){
  for(const [label,compensation_overview,image_rights_approvals] of [
   ['neither',false,false],['compensation',true,false],['approvals',false,true],['both',true,true],
  ]){
   if(process.env.PORTAL_TEST_CASE&&process.env.PORTAL_TEST_CASE!==label)continue
   const context=await browser.newContext({viewport:{width,height:1000}})
   const flags={compensation_overview,image_rights_approvals,admin:false,team_id:teamId}
   await context.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`sb-${url.hostname.split('.')[0]}-auth-token`,session})
   const page=await context.newPage(),requests=[],errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.route(`${url.origin}/**`,async route=>{
    const path=new URL(route.request().url()).pathname
    requests.push(path)
    const send=(body,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(body)})
    if(path.includes('/auth/v1/'))return send(user)
    if(path.endsWith('/team_portal_users'))return send([flags])
    if(path.endsWith('/team-summary'))return send({name:flags.team_id===teamId?'Example Club':'Other Club',league:'USL Super League',logoUrl:null,averageBaseCompensation:777777.12,averageSalary:666666.34})
    if(path.endsWith('/compensation-histogram'))return send({league:'USL Super League',positions:[],bands:[{label:'$1,000–1,999',min:1000,max:1999}],counts:{__unassigned__:[1]}})
    if(path.endsWith('/league-players'))return send({players:[]})
    if(path.endsWith('/approvals/sync-players'))return send({synced:false})
    if(path.endsWith('/approvals/dashboard'))return send({submissions:[]})
    if(path.endsWith('/approvals_organizations'))return send([{id:flags.team_id===teamId?orgId:otherOrgId,name:flags.team_id===teamId?'Example Club':'Other Club',org_code:'EXCL',track:'standard',league:{name:'USL Super League'}}])
    if(path.endsWith('/approvals_material_types'))return send([{code:'other',label:'Other'}])
    if(path.endsWith('/approvals_players'))return send([{id:'33333333-3333-4333-8333-333333333333',full_name:'Example Player'}])
    if(path.endsWith('/approvals_sponsors'))return send([{id:'44444444-4444-4444-8444-444444444444',name:'Example Sponsor',status:'verified'}])
    if(path.endsWith('/approvals_affiliates')||path.endsWith('/approvals_submissions'))return send([])
    throw new Error(`Unexpected API request: ${path}`)
   })
   await page.goto(base)
   await page.waitForLoadState('networkidle')
   await page.screenshot({path:`${artifacts}/${label}-${width}.png`,fullPage:true})
   const title=compensation_overview?'Compensation overview':image_rights_approvals?'Image Rights Approvals':"Portal access isn't enabled"
   await page.getByRole('heading',{name:title,exact:true}).waitFor()
   if(compensation_overview||image_rights_approvals)await page.getByRole('navigation',{name:'Portal',exact:true}).waitFor()
   if(image_rights_approvals&&!compensation_overview)await page.getByRole('heading',{name:'Team submissions',exact:true}).waitFor()
   assert.equal(await page.getByRole('link',{name:'Compensation overview',exact:true}).count(),compensation_overview?1:0)
   assert.equal(await page.getByRole('link',{name:'Image Rights Approvals',exact:true}).count(),image_rights_approvals?1:0)
   assert.equal(await page.getByText('Average Base Compensation',{exact:true}).count(),compensation_overview?1:0)
   assert.equal(await page.getByText('Average Salary',{exact:true}).count(),compensation_overview?1:0)
   if(!compensation_overview){
    assert.ok(!requests.some(p=>/compensation-histogram|league-players/.test(p)))
    assert.doesNotMatch(await page.locator('body').innerText(),/777,777|666,666/)
   }
   if(!image_rights_approvals)assert.ok(!requests.some(p=>/\/approvals[_/]/.test(p)))
   assert.equal(await page.getByRole('link',{name:'Team portal users',exact:true}).count(),0)
   assert.equal(await page.getByRole('link',{name:'League portal users',exact:true}).count(),0)
   if(!compensation_overview&&!image_rights_approvals)assert.ok(!requests.some(p=>p.endsWith('/team-summary')))
   await page.screenshot({path:`${artifacts}/${label}-${width}.png`,fullPage:true})
   const pageWidth=await page.evaluate(()=>document.documentElement.scrollWidth)
   if(pageWidth>width)overflow.push({label,width,pageWidth})

   // Direct URLs must enforce the same switches as the visible tabs.
   await page.goto(`${base}/users`)
   await page.getByRole('heading',{name:title,exact:true}).waitFor()
   await page.goto(`${base}/league-users`)
   await page.getByRole('heading',{name:title,exact:true}).waitFor()
   assert.ok(!requests.some(p=>p.endsWith('/team-portal-admin')),'A non-admin requested the administrator directory')
   await page.goto(`${base}/approvals/new`)
   await page.getByRole('heading',{name:image_rights_approvals?'Image Rights Approvals':title,exact:true}).waitFor()
   if(compensation_overview&&image_rights_approvals&&width===1440){
    await page.getByRole('button',{name:'Submit for approval',exact:true}).waitFor()
    await page.evaluate(()=>{window.__accessFrame={aside:document.querySelector('aside'),header:document.querySelector('header')}})
    const summariesBefore=requests.filter(p=>p.endsWith('/team-summary')).length
    await page.getByRole('link',{name:'Compensation overview',exact:true}).click()
    await page.getByRole('heading',{name:'Compensation overview',exact:true}).waitFor()
    await page.getByRole('link',{name:'Image Rights Approvals',exact:true}).click()
    await page.getByRole('link',{name:'New submission',exact:true}).click()
    await page.getByRole('button',{name:'Submit for approval',exact:true}).waitFor()
    assert.ok(await page.evaluate(()=>window.__accessFrame.aside===document.querySelector('aside')&&window.__accessFrame.header===document.querySelector('header')))
    assert.equal(requests.filter(p=>p.endsWith('/team-summary')).length,summariesBefore)
    // Revocation while signed in redirects and removes the old salary UI.
    flags.compensation_overview=false
    await page.evaluate(()=>window.dispatchEvent(new Event('visibilitychange')))
    await page.getByRole('link',{name:'Compensation overview',exact:true}).waitFor({state:'detached'})
    assert.equal(await page.getByText('Average Salary',{exact:true}).count(),0)
    await page.getByPlaceholder('https://',{exact:true}).fill('https://example.test/previous-team.png')
    flags.team_id=otherTeamId
    await page.evaluate(()=>window.dispatchEvent(new Event('visibilitychange')))
    await page.locator('aside h2').filter({hasText:'Other Club'}).waitFor()
    await page.getByRole('button',{name:'Submit for approval',exact:true}).waitFor()
    assert.equal(await page.getByPlaceholder('https://',{exact:true}).inputValue(),'','The previous team draft survived reassignment')
   }
   if(image_rights_approvals&&!compensation_overview&&width===1440){
    await page.evaluate(()=>sessionStorage.setItem('approvals:returnTo','/approvals/new?revision=EXCL-2026-001'))
    await page.goto(base)
    await page.waitForURL('**/approvals/new?revision=EXCL-2026-001')
    await page.getByRole('button',{name:'Submit for approval',exact:true}).waitFor()
   }
   assert.deepEqual(errors,[])
   await context.close()
  }
 }
 assert.deepEqual(overflow,[],'Portal layout overflows the viewport')
 console.log('Access browser checks passed: four permission combinations at 1440px/390px, hidden salary data, direct URL guards, preserved frame, revocation, team reassignment/draft reset and revision links; no external changes or emails.')
}finally{await browser.close()}
