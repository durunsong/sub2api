/* eslint-disable @typescript-eslint/no-var-requires */
// Local browser fixture: never calls a provider or production backend.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const base=process.env.STUDIO_TEST_URL||'http://127.0.0.1:5179'
const output=process.env.STUDIO_SCREENSHOT_DIR||'/tmp/sub2api-video-acceptance-20261126'
const video=fs.readFileSync(process.env.STUDIO_VIDEO_FIXTURE||'/tmp/sub2api-video-fixture.mp4')
const user={id:900021,email:'video@example.invalid',username:'Video',role:'admin',status:'active',balance:100,concurrency:5,allowed_groups:[7]}
const model='grok-imagine-video-1.5'
const videoModel={
 id:`7:${model}`,group_id:7,group_name:'Video Group',model,
 label:'Grok Video 1.5',protocol:'grok',
 capabilities:{
  standard:{max_resolution:1080,max_seconds:15},
  reference:{max_resolution:720,max_seconds:15},
  max_references:9,max_frames:2
 }
}
const imageModel={id:'7:gpt-image-2',group_id:7,group_name:'Images',model:'gpt-image-2',label:'GPT Image 2',protocol:'images',sizes:['1024x1024'],qualities:['auto'],max_images:1,max_references:3,supports_mask:true,pricing:{currency:'USD',mode:'image',rate_multiplier:1,image_price_1k:0.03,image_price_2k:0.06,image_price_4k:0.12}}
;(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'})
 try{
  const context=await browser.newContext({viewport:{width:1512,height:1000},locale:'zh-CN'})
  await context.addInitScript(user=>{
   if(!localStorage.getItem('theme'))localStorage.setItem('theme','light');localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: user.id }))}.fixture`);localStorage.setItem('auth_user',JSON.stringify(user));localStorage.setItem('sub2api_locale','zh')
   localStorage.setItem('admin_guide_900021_admin_v4_interactive','true')
  },user)
  let generates=0,polls=0,completed=false,failed=false,catalogMode='ready',savedConfig={enabled:true,models:[]}
  const bodies=[],writes=[],errors=[]
  await context.route('**/api/v1/**',async route=>{
   const req=route.request(),url=new URL(req.url());let data=[]
   if(req.method()!=='GET')writes.push(url.pathname)
   if(url.pathname.endsWith('/auth/me'))data=user
   else if(url.pathname.endsWith('/settings/public'))data={site_name:'Sub2API',site_logo:'',backend_mode_enabled:false,custom_menu_items:[],available_channels_enabled:true}
   else if(url.pathname.endsWith('/image-studio/videos/catalog')){if(catalogMode==='offline'&&!url.pathname.includes('/admin/')){await route.abort();return}data={enabled:catalogMode!=='disabled',models:catalogMode==='empty'?[]:[videoModel]}}
   else if(url.pathname.endsWith('/image-studio/videos/config')){if(req.method()==='PUT')savedConfig=req.postDataJSON();data=savedConfig}
   else if(url.pathname.endsWith('/image-studio/videos/generate')){generates++;bodies.push(req.postDataJSON());data={id:`task-${generates}`,status:'pending'}}
   else if(url.pathname.endsWith('/image-studio/videos/status')){polls++;data={id:url.searchParams.get('task_id'),status:failed?'failed':completed?'completed':'pending',progress:completed?100:25}}
   else if(url.pathname.endsWith('/image-studio/videos/content')){await route.fulfill({status:200,contentType:'video/mp4',body:video});return}
   else if(url.pathname.endsWith('/image-studio/catalog'))data={enabled:true,models:[imageModel]}
   else if(url.pathname.endsWith('/image-studio/config'))data={enabled:true,models:[]}
   else if(url.pathname.endsWith('/image-studio/workflow-models'))data={enabled:true,models:[]}
   else if(url.pathname.endsWith('/admin/groups/all'))data=[{id:7,name:'Video Group',platform:'grok',status:'active'}]
   else if(url.pathname.includes('/subscriptions/summary'))data={subscriptions:[],total:0}
   else if(url.pathname.includes('/version'))data={version:'test'}
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({code:0,data})})
  })
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>{errors.push(e.message);console.error('PAGEERROR',e.message)})
  const records=()=>page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('sub2api-video-studio-900021');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});try{return await new Promise((resolve,reject)=>{const r=db.transaction('records').objectStore('records').getAll();r.onsuccess=()=>resolve(r.result.map(v=>({...v,video:v.video?{size:v.video.size,type:v.video.type}:null})));r.onerror=()=>reject(r.error)})}finally{db.close()}})
  fs.mkdirSync(output,{recursive:true})
  const shots=[]
  const shot=async(name,caption)=>{await page.waitForTimeout(500);await page.screenshot({path:`${output}/${name}.png`,fullPage:true});shots.push({name,caption});console.log('SCREENSHOT',name)}
  const click=async name=>page.getByRole('button',{name,exact:true}).click()
  const close=async()=>{await page.keyboard.press('Escape');await page.waitForTimeout(180)}
  const prompt=()=>page.locator('[data-video-studio] .video-prompt')
  const studio=()=>page.locator('[data-video-studio]')
  const dialog=()=>page.getByRole('dialog').last()
  const waitRecords=async check=>{for(let i=0;i<50;i++){const rows=await records();if(check(rows))return rows;await page.waitForTimeout(100)}throw Error('Record state did not settle')}
  await page.goto(`${base}/image-studio`)
  await page.locator('#studio-prompt').fill('图片草稿保持不变：湖畔晨光')
  await shot('01-image-tab','图片创作原有页面与草稿')
  await page.getByRole('tab',{name:'视频创作',exact:true}).click()
  await prompt().waitFor()
  await shot('02-video-empty','新版视频创作空状态、预设、模型与工具栏')
  await page.getByRole('button',{name:'选择视频模型',exact:true}).click()
  await shot('03-model-picker','授权分组视频模型选择')
  await close()
  await click('生成参数')
  await click('1080p')
  assert.equal(await page.getByRole('button',{name:'1080p',exact:true}).getAttribute('aria-pressed'),'true')
  await close()
  const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,0,360);g.addColorStop(0,'#b6d4df');g.addColorStop(1,'#426f86');x.fillStyle=g;x.fillRect(0,0,640,360);x.fillStyle='#fff1c5';x.beginPath();x.arc(440,80,32,0,Math.PI*2);x.fill();x.fillStyle='#385e68';x.beginPath();x.moveTo(0,230);x.lineTo(160,80);x.lineTo(290,220);x.lineTo(380,130);x.lineTo(640,260);x.lineTo(640,360);x.lineTo(0,360);x.fill();x.fillStyle='#6098aa';x.fillRect(0,265,640,95);return c.toDataURL('image/png').split(',')[1]}),'base64')
  const imageFile={name:'山湖首帧.png',mimeType:'image/png',buffer:png}
  await studio().locator('input[type=file]').first().setInputFiles([imageFile,{...imageFile,name:'山湖尾帧.png'}])
  await page.waitForFunction(()=>document.querySelectorAll('.video-reference').length===2)
  await prompt().fill('航拍山间晨雾，镜头缓缓掠过湖面，柔和的晨光照亮远山。')
  await shot('04-frames','首尾帧上传与中文提示词')
  await prompt().press('End');await prompt().pressSequentially('@')
  await page.getByRole('listbox',{name:'参考图'}).waitFor()
  await shot('05-reference-mention','输入 @ 引用已上传的参考图')
  await page.getByRole('option',{name:/图片1/}).click()
  assert((await prompt().inputValue()).includes('图片1'))
  await click('查看参考图 1');await dialog().waitFor()
  await shot('06-reference-preview','参考图预览、缩放与下载')
  await close()
  await click('生成参数')
  assert(await page.locator('.video-settings-popover').evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+6))}),'settings top must not be clipped by workspace')
  await page.getByRole('button',{name:'16:9',exact:true}).click()
  const settings=page.locator('.video-settings-popover')
  assert.equal(await settings.getByRole('button',{name:'1080p',exact:true}).count(),0)
  assert.equal(await settings.getByRole('button',{name:'720p',exact:true}).getAttribute('aria-pressed'),'true')
  assert.equal(await settings.getByRole('spinbutton').count(),1)
  assert.equal(await settings.getByRole('spinbutton',{name:'输入秒数'}).getAttribute('max'),'15')
  await shot('07-settings','首尾双帧使用参考档，清晰度上限为 720p')
  await page.getByRole('spinbutton',{name:'输入秒数'}).fill('10');await page.getByRole('spinbutton',{name:'输入秒数'}).press('Tab')
  await click('全能参考模式')
  assert.equal(await settings.getByRole('button',{name:'720p',exact:true}).getAttribute('aria-pressed'),'true')
  assert.equal(await settings.getByRole('button',{name:'1080p',exact:true}).count(),0)
  await shot('08-reference-mode','全能参考模式与 720p / 10 秒参数')
  await click('首尾帧模式');await close()
  await click('提示词库');await dialog().waitFor();await page.getByRole('tab',{name:'我的自定义',exact:true}).click()
  await shot('09-prompts-empty','本地提示词库空状态')
  await page.getByRole('textbox',{name:'提示词名称',exact:true}).fill('山湖航拍')
  await click('使用当前提示词');await dialog().getByRole('button',{name:'保存',exact:true}).click()
  await dialog().getByRole('button',{name:/山湖航拍/}).waitFor()
  await shot('10-prompts-saved','保存并复用本地提示词')
  await dialog().getByRole('button',{name:/山湖航拍/}).click()
  assert((await prompt().inputValue()).includes('航拍'))
  await click('我的资产');await dialog().waitFor()
  await shot('11-assets-empty','本地资产库空状态与存储说明')
  await dialog().locator('input[type=file]').setInputFiles([imageFile,{name:'本地验收视频.mp4',mimeType:'video/mp4',buffer:video}])
  await page.getByRole('button',{name:'预览素材：本地验收视频.mp4'}).waitFor()
  await shot('12-assets-upload','图片和视频素材上传、预览、引用与下载')
  await click('预览素材：本地验收视频.mp4')
  await dialog().locator('video').waitFor()
  await shot('13-asset-video-preview','本地视频素材播放器')
  await close();await close()
  await page.getByRole('tab',{name:'图片创作',exact:true}).click()
  assert.equal(await page.locator('#studio-prompt').inputValue(),'图片草稿保持不变：湖畔晨光')
  await page.getByRole('tab',{name:'视频创作',exact:true}).click()
  await click('生成视频')
  await waitRecords(rows=>rows[0]?.taskID==='task-1')
  assert.equal(generates,1);assert.equal(bodies[0].model_id,videoModel.id);assert.equal(bodies[0].resolution,'720');assert.equal(bodies[0].size,'1280x720');assert.equal(bodies[0].seconds,10);assert.equal(bodies[0].references.length,2)
  await shot('14-generating','生成中进度、暂停与底部输入区')
  await page.locator('[data-video-record]').getByRole('button',{name:'暂停获取',exact:true}).click()
  await page.getByRole('button',{name:'继续获取结果',exact:true}).waitFor()
  await shot('15-paused','暂停获取后保留任务，可继续获取或确认重试')
  await click('重新生成');await dialog().waitFor()
  await shot('16-retry-confirmation','重新付费生成前的明确确认')
  await page.getByRole('button',{name:'取消',exact:true}).click()
  assert.equal(generates,1)
  completed=true
  await page.reload()
  await page.locator('[data-video-record] video').waitFor({timeout:15000})
  assert.equal(generates,1,'reload must not duplicate paid create')
  const rows=await waitRecords(r=>r[0]?.status==='success')
  assert.equal(rows[0].video.type,'video/mp4');assert.equal(rows[0].width,320);assert.equal(rows[0].height,180)
  await page.locator('[data-video-record] video').evaluate(async el=>{el.muted=true;await el.play();el.pause()})
  await page.locator('.video-feed').evaluate(el=>{el.scrollTop=el.scrollHeight})
  await shot('17-result','视频结果、实际文件信息、下载和加入资产')
  const download=page.waitForEvent('download');await click('下载');const dl=await download;assert(dl.suggestedFilename().endsWith('.mp4'));assert.equal(await dl.failure(),null)
  await page.locator('[data-video-record] video').evaluate(async el=>{el.muted=true;await el.play()})
  await page.waitForTimeout(150)
  assert(await page.locator('[data-video-record] video').evaluate(el=>el.currentTime>0))
  await click('加入资产');await click('我的资产');await dialog().waitFor()
  await shot('18-generated-asset','生成结果写入本地资产库')
  await close()
  await click('创作记录');await dialog().waitFor()
  await page.getByRole('textbox',{name:'搜索创作记录'}).fill('航拍')
  await shot('19-history','创作会话检索与管理')
  await click('删除对话');await dialog().waitFor()
  await shot('20-delete-confirmation','删除会话前确认，不取消上游任务或退费')
  await page.getByRole('button',{name:'取消',exact:true}).click();await close()
  await click('全屏工作台')
  await shot('21-fullscreen','全屏工作台，隐藏全站导航')
  await prompt().focus();await close();await page.getByRole('button',{name:'全屏工作台',exact:true}).waitFor()
  await page.getByRole('button',{name:'深色模式',exact:true}).click()
  await shot('22-dark','真实主题切换后的深色模式')
  await page.getByRole('button',{name:'浅色模式',exact:true}).click()
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(500)
  await page.locator('.video-feed').evaluate(el=>{el.scrollTop=el.scrollHeight});await shot('23-mobile','390px 手机宽度的视频结果与操作区')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await click('生成参数')
  const box=await page.locator('.video-settings-popover').boundingBox()
  assert(box.x>=0&&box.x+box.width<=390,'mobile settings must stay inside viewport')
  await shot('24-mobile-settings','手机端生成参数面板')
  await close()
  await page.setViewportSize({width:1280,height:600});await page.waitForTimeout(500)
  await click('生成参数')
  assert(await page.locator('.video-settings-popover').evaluate(el=>{const b=el.getBoundingClientRect();return b.y>=0&&b.bottom<=innerHeight&&el.contains(document.elementFromPoint(b.x+b.width/2,b.y+6))}),'short viewport settings must remain visible and interactive')
  await shot('36-short-screen-settings','600px 高度窗口中完整显示参数弹层')
  await close()
  await page.setViewportSize({width:1512,height:1000});await page.waitForTimeout(500)
  await click('新建对话');await prompt().fill('失败重试验收：森林里的微风')
  completed=false;failed=true;await click('生成视频')
  await page.getByRole('button',{name:'重新生成',exact:true}).waitFor({timeout:15000})
  await shot('25-failed','上游失败后显示重试入口')
  await click('重新生成');failed=false;completed=true
  await page.getByRole('button',{name:'确认',exact:true}).click()
  await page.locator('[data-video-record] video').waitFor({timeout:15000})
  assert.equal(generates,3,'confirmed retry creates exactly one new task')
  await shot('26-retry-success','确认后重新生成成功，保留失败历史')
  for(const [mode,name,caption] of [['offline','27-offline','目录离线时仍可查看本地结果'],['disabled','28-disabled','后台关闭视频功能后保留本地记录'],['empty','29-no-models','未授权可用视频模型时禁止生成']]){
   catalogMode=mode;await page.reload();await page.locator('[data-video-record] video').waitFor();await shot(name,caption);assert(await page.getByRole('button',{name:'生成视频',exact:true}).isDisabled())
  }
  catalogMode='ready'
  await page.goto(`${base}/admin/image-studio`)
  await page.getByRole('tab',{name:'图片创作',exact:true}).waitFor()
  await shot('30-admin-images','后台原有图片配置保持独立')
  await page.getByRole('tab',{name:'视频创作',exact:true}).click()
  await page.getByRole('heading',{name:'视频创作',exact:true}).waitFor()
  await shot('31-admin-videos','视频模型发现、分组筛选、展示控制和独立保存')
  await page.getByRole('textbox',{name:`显示名称 ${videoModel.model}`,exact:true}).fill('Grok 视频创作')
  await page.locator('#studio-panel-video').getByRole('button',{name:'保存',exact:true}).click()
  await page.waitForTimeout(250);assert.equal(savedConfig.models[0]?.label,'Grok 视频创作')
  await shot('32-admin-saved','自定义模型显示名称并保存')
  await click('添加视频模型别名');await dialog().waitFor()
  await shot('33-admin-alias','添加分组视频模型别名及协议提示')
  await dialog().locator('#video-group').click()
  await page.getByRole('option',{name:'Video Group',exact:true}).click()
  await dialog().getByRole('textbox',{name:'模型 ID',exact:true}).fill('grok-video-alias')
  await dialog().getByRole('textbox',{name:'显示名称',exact:true}).fill('视频模型别名')
  await dialog().getByRole('button',{name:'添加模型',exact:true}).click()
  await page.getByRole('textbox',{name:'搜索模型、名称或分组',exact:true}).fill('alias')
  await click('全不选当前筛选')
  await page.locator('#studio-panel-video').getByRole('button',{name:'保存',exact:true}).click()
  await page.waitForTimeout(200)
  assert.equal(savedConfig.models.find(m=>m.model==='grok-video-alias').enabled,false)
  assert.equal(savedConfig.models.find(m=>m.model===videoModel.model).enabled,true)
  await shot('35-admin-filtered','筛选后批量隐藏只作用于当前模型')
  await click('全选当前筛选')
  await page.locator('#studio-panel-video').getByRole('button',{name:'保存',exact:true}).click()
  await page.waitForTimeout(200)
  assert.equal(savedConfig.models.find(m=>m.model==='grok-video-alias').enabled,true)
  await click('恢复自动')
  await page.locator('#studio-panel-video').getByRole('button',{name:'保存',exact:true}).click()
  await page.waitForTimeout(200)
  assert(!savedConfig.models.some(m=>m.model==='grok-video-alias'))
  await page.getByRole('textbox',{name:'搜索模型、名称或分组',exact:true}).fill('')
  await page.getByRole('checkbox',{name:'启用视频工作台',exact:true}).uncheck()
  await page.locator('#studio-panel-video').getByRole('button',{name:'保存',exact:true}).click()
  await page.waitForTimeout(250);assert.equal(savedConfig.enabled,false)
  await shot('34-admin-disabled','独立启停视频工作台，不写入图片配置')
  assert(!writes.includes('/api/v1/admin/image-studio/config'))
  assert.equal(errors.length,0,errors.join('\n'))
  fs.writeFileSync(`${output}/manifest.json`,JSON.stringify({passed:true,generates,polls,shots},null,2))
  const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const cards=shots.map(s=>`<article id="${s.name}"><h2>${escape(s.name)} · ${escape(s.caption)}</h2><a href="${s.name}.png" target="_blank"><img src="${s.name}.png" alt="${escape(s.caption)}" loading="lazy"></a></article>`).join('')
  fs.writeFileSync(`${output}/index.html`,`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AI 图片/视频工作台 · 验收截图</title><style>body{margin:0;background:#f3f5f7;color:#15202b;font:15px system-ui,sans-serif}header,main{max-width:1500px;margin:auto;padding:28px}h1{font-size:30px}p{line-height:1.8}nav{display:flex;flex-wrap:wrap;gap:8px}nav a{color:#12676b;padding:5px 9px;background:white;border-radius:5px}article{margin:0 0 32px;padding:20px;background:white;border:1px solid #d9dfe4;border-radius:12px}h2{font-size:17px;margin:0 0 18px}img{max-width:100%;max-height:1050px;display:block;margin:auto}a{color:inherit}</style><header><h1>AI 图片/视频工作台 · 验收截图</h1><p>2026-11-26 · ${shots.length} 张真实浏览器截图。包含用户端、后台、移动端、深色模式及异常状态。点击截图查看原图。<br>本地隔离验收：接口为测试替身，视频为本地 MP4 测试素材；未发起真实付费生成。</p><nav>${shots.map(s=>`<a href="#${s.name}">${escape(s.name)}</a>`).join('')}</nav></header><main>${cards}</main></html>`)
  console.log(JSON.stringify({passed:true,generates,polls,screenshots:shots.length,output}))
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
