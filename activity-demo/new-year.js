
const icons = {
  chart:'M3 3v18h18M7 15l5-6 4 3 5-7', bill:'M5 3h14v18l-3-2-4 2-4-2-3 2V3zM9 8h6m-6 5h4',
  tune:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 5 8 5 5a2.5 2.5 0 0 1 5-1l2 4 2-4a2.5 2.5 0 0 1 5 1c0 3-4 3-7 3Z',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  wallet:'M20 8V6a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7m18 6h-5v3h5',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  arrow:'M4 12h16m-6-6 6 6-6 6', close:'M6 6l12 12M18 6 6 18',
  flag:'M5 21V4c5-5 9 5 15 0v10c-6 5-10-5-15 0',
  stack:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  check:'M4 12l5 5L20 6',
  right:'M9 5l7 7-7 7',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3'
}
const icon = key => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`
const logo = key => `<svg class="mark ${key}" aria-hidden="true" viewBox="0 0 ${key==='anthropic'?'16 16':'24 24'}" fill="currentColor"><path d="${marks[key]}"/></svg>`
const $ = selector => document.querySelector(selector)
const escapeText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const usd = cents => '$'+(cents/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const yuan = cents => '¥'+String(cents/100)
const parseMoney = s => /^\d{1,6}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s)*100) : 0
const rate = 5
// Existing tiers apply per successful payment. Neither kind of gift counts toward progress.
const regular = [[10,2],[20,3],[50,4],[100,5],[500,7],[1000,8]]
const groups = [
  ['gpt','OpenAI 通用','openai'],['gemini','Gemini 通用','gemini'],['claude','Claude 高速','anthropic'],
  ['grok','Grok 特价','grok'],['media','生图 / 视频','openai','媒体请求'],
  ['sub','Claude 月度套餐','anthropic','订阅'],['token','永久 Token 包','openai','订阅']
]
const defaults = {
  preheat:true, expanded:false, collapsible:true, theme:'ruby',
  awarded:'活动赠金已到账 {已赠}', partial:'已充 {已充}，再充 {还差} 可再得 {再得}', cap:'已达到最高档，累计获赠 {已赠}',
  ended:'活动已结束，剩余赠金 {剩余}', before:'活动尚未开始，开始后成功充值才计入累计。', details:'查看赠金',
  enabled:true, dashboard:true, checkout:true, name:'2027 元旦迎新礼',
  title:'累计充 {门槛} 送 {赠额}，最高送 {上限}', action:'去充值', more:'查看全部档位和使用说明',
  progress:'已充 {已充}，再充 {还差} 可再得 {再得}',
  intro:'赠金单独到账，仅限指定分组的文字请求。需保留足额普通余额，订阅、生图及视频不适用。',
  note:'仅统计活动期间成功的在线余额充值。购卡、卡密兑换和人工加款不计入累计。',
  start:'2026-12-31T00:00', end:'2027-01-03T23:59', days:30, percent:30,
  tiers:[[20,5],[60,18],[100,33],[200,68],[500,188],[1000,388]], focus:100, allowed:['gpt','gemini']
}
const storageKey='sub2api.festival.2027.v2'
let config=defaults, view='dashboard', amount='', expanded=false, method='支付宝'
let annualCompact=false
let cumulative=0, normal=0, used=0, records=[], now=0
const minute=60000, day=1440*minute
const beijing = local => Date.parse(local+':00+08:00')
const displayDate = t => new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ')
const start = () => beijing(config.start)
const finish = () => beijing(config.end)+minute
const active = () => config.enabled && now>=start() && now<finish()
const target = cents => config.tiers.filter(([min])=>cents>=min*100).at(-1)?.[1]*100 || 0
const available = () => records.reduce((sum,r)=>sum+(r.expires>now?r.left:0),0)
const nextTier = () => config.tiers.find(([min])=>min*100>cumulative)
function quote(cents) {
  const pct=regular.filter(([min])=>cents>=min*100).at(-1)?.[1]||0
  const base=cents*rate, ordinary=Math.round(base*pct/100)
  const gift=active()?(target(cumulative+cents)-target(cumulative))*rate:0
  return {base,pct,ordinary,gift,total:base+ordinary+gift}
}
function credit(cents,channel='支付宝') {
  if(!cents)return
  const q=quote(cents)
  if(active())cumulative+=cents
  normal+=q.base+q.ordinary
  records.push({...q,cents,channel,time:now,left:q.gift,expires:now+config.days*day})
}
const sceneTime = c => beijing(c.start)+Math.min(10*60*minute,Math.floor((beijing(c.end)+minute-beijing(c.start))/2))
function loadScene(s) {
  cumulative=normal=used=0; records=[]; expanded=config.expanded; amount='';method='支付宝'
  $('#wallet').close();$('#receipt').close()
  $('#scene option[value=partial]').textContent='已充 ¥'+(config.tiers.at(-2)||config.tiers[0])[0]
  $('#scene').value=s;annualCompact=s==='annual'
  now=sceneTime(config)
  if(s==='before')now=start()-minute
  if(s==='cap')credit(config.tiers.at(-1)[0]*100)
  if(s==='partial')credit((config.tiers.at(-2)||config.tiers[0])[0]*100)
  if(['end','expired'].includes(s))credit(config.tiers[Math.min(1,config.tiers.length-1)][0]*100)
  if(s==='end')now=finish()
  if(s==='expired')now=finish()+config.days*day
  render()
}
function template(str,dict) {
  return escapeText(str).replace(/\{([^{}]+)\}/g,(key,name)=>Object.hasOwn(dict,name)?`<strong>${dict[name]}</strong>`:key)
}
const reward = value => '$'+(value*rate).toLocaleString('en-US')
const allowedNames = c => groups.filter(g=>!g[3]&&c.allowed.includes(g[0])).map(g=>g[1]).join('、')
const expiry = () => records.find(r=>r.left>0&&r.expires>now)?.expires
function banner(c,page,state,showRules){
  const {paid,balance,spent,expires,phase}=state
  const home=page==='dashboard', soon=phase==='before'
  if(!(home?c.dashboard:c.checkout))return ''
  if(!c.enabled)return ''
  if(phase==='end')return home&&balance?`<section class="reminder line"><span>${template(c.ended,{剩余:usd(balance)})} · 最早于 ${displayDate(expires)} 到期（北京）</span><button class="link" data-details>${escapeText(c.details)}${icon('right')}</button></section>`:''
  if(soon&&!c.preheat)return ''
  const next=c.tiers.find(([m])=>m*100>paid),done=!next
  const earned=c.tiers.filter(([m])=>m*100<=paid).at(-1)?.[1]||0
  const focus=c.tiers.find(([m])=>m===c.focus)
  const title=earned?template(c.awarded,{已赠:reward(earned)}):template(c.title,{门槛:'¥'+c.focus,赠额:reward(focus[1]),上限:reward(c.tiers.at(-1)[1])})
  const vars={已充:yuan(paid),已赠:reward(earned),还差:next?yuan(next[0]*100-paid):'',再得:next?reward(next[1]-earned):''}
  const progress=soon?escapeText(c.before):template(done?c.cap:earned?c.partial:c.progress,vars)
  const deadline=soon?c.start:c.end
  const show=showRules||!c.collapsible
  const inlineCards=!home||done
  const cards=`<div class="steps">${c.tiers.map(([min,gift])=>{
    const hit=min*100<=paid, diff=min*100-paid
    return `<button type="button" class="${hit?'hit':next?.[0]===min?'next':''}" data-tier="${min}" ${hit||soon?'disabled':''}>
      <span>累计充 ¥${min}</span> <b>赠 ${reward(gift)}</b><small>${hit?icon('check')+'已达标':soon?'未开始':'再充 '+yuan(diff)}</small></button>`
  }).join('')}</div>`
  return `<section class="festive ${c.theme}" aria-label="节日充值活动">
    <div class="rays" aria-hidden="true"></div><div class="rings" aria-hidden="true"></div>
    <div class="flyer"><div class="occasion">${icon('gift')}<b>${escapeText(c.name)}</b><span>北京时间 ${deadline.slice(5).replace('T',' ')} ${soon?'开始':'截止'}</span></div>
    <h1>${title}</h1><p class="personal">${progress}</p>
    ${!soon&&(home||done)?`<button type="button" class="gold" ${done?'data-details':`data-tier="${next[0]}"`}>${escapeText(done?c.details:c.action)}${icon('arrow')}</button>`:''}
    ${paid?`<div class="pockets"><span>活动期累计充值<b>${yuan(paid)}</b></span><span>剩余赠金 · 独立账户<b>${usd(balance)}</b></span><span>累计已抵扣<b>${usd(spent)}</b></span><span>最早到期（北京）<b>${expires?displayDate(expires).slice(5):'—'}</b></span></div>`:''}
    ${inlineCards?cards:''}<p class="explain">${escapeText(c.intro)}</p>
    <div class="moreline">${c.collapsible?`<button type="button" class="more" aria-expanded="${show}">${show?'收起说明':escapeText(c.more)} <span aria-hidden="true">${show?'−':'＋'}</span></button>`:''}
    ${earned&&!done?`<button type="button" class="moreLink" data-details>${escapeText(c.details)}${icon('right')}</button>`:''}</div></div>
    <div class="guide" ${show?'':'hidden'}>${inlineCards?'':cards}
      <p>${c.start.replace('T',' ')} 至 ${c.end.replace('T',' ')}（北京时间）。${escapeText(c.note)}</p>
      <p>卡片为累计赠金，升档只补差额，最高 ${reward(c.tiers.at(-1)[1])}。¥1 对应 $5 站内额度，不可提现。日常单笔赠送照常计算。</p>
      <p>每笔赠金有效 ${c.days} 天，优先使用最早到期的赠金。普通余额需足够支付整笔费用，符合条件的文字请求最多抵扣 ${c.percent}%。</p>
      <p>可用分组：${allowedNames(c)}。订阅、永久 Token 包和媒体请求不参与。</p></div></section>`
}
function promotion(){
  return banner(config,view,{paid:cumulative,balance:available(),spent:used,expires:expiry(),phase:now<start()?'before':now>=finish()?'end':'live'},expanded)
}
function calculator(){
  return `<div class="columns checkout"><section class="panel calc"><div class="line"><h2>${icon('wallet')}充值金额</h2><span class="rate">¥1 = $5 额度</span></div>
    <div class="amounts">${[10,20,50,100,200,500,1000].map(n=>`<button data-amount="${n}">¥${n}</button>`).join('')}
    <label class="custom">¥<input aria-label="自定义金额" inputmode="decimal" placeholder="自定义" maxlength="9" value="${escapeText(amount)}"></label></div>
    <div class="daily">单笔充值优惠 · ${regular.map(([n,p])=>`满 ¥${n} 送 ${p}%`).join('，')}</div>
    <h3>支付方式</h3><div class="methods">${['支付宝','微信支付'].map(m=>`<button data-method="${m}" aria-pressed="${method===m}">${m}${icon('check')}</button>`).join('')}</div>
    <small>仅模拟支付，不跳转收银台或生成真实订单。</small></section>
    <section class="panel checkoutBill"><h2>${icon('bill')}订单明细</h2><div id="bill" aria-live="polite"></div>
    <div class="sum"><div>合计获得额度<strong id="total"></strong></div><button class="primary" id="pay">模拟充值${icon('arrow')}</button></div></section></div>`
}
function update(){
  const cents=parseMoney(amount), q=quote(cents)
  document.querySelectorAll('[data-amount]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.amount*100===cents)))
  document.querySelectorAll('main .steps button:not(:disabled)').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.tier*100===cumulative+cents)))
  const hint=!amount?'选择上方档位或填写充值金额，查看预计到账。':!cents?'请输入 ¥0.01 到 ¥999999.99，最多两位小数':!active()?'本次仅计算日常优惠':q.gift?'活动赠金独立到账，仅限指定分组使用。':nextTier()?`距下一档还差 ${yuan(nextTier()[0]*100-cumulative-cents)}`:'已达到最高档，日常优惠仍然有效'
  $('#bill').innerHTML=`<div class="line">支付金额 · ${method}<b>${yuan(cents)}</b></div><div class="line">充值本金<b>${usd(q.base)}</b></div>
    <div class="line green">日常阶梯赠送${q.pct?`（${q.pct}%）`:''}<b id="ordinary">+${usd(q.ordinary)}</b></div>
    <div class="line">普通余额到账<b>${usd(q.base+q.ordinary)}</b></div>
    ${active()?`<div class="line festiveGift">本次活动新增<b id="gift">+${usd(q.gift)}</b></div>`:''}<div class="help">${hint}</div>`
  $('#total').textContent=usd(q.total)
  $('#pay').disabled=!cents
}
const nav=[['dashboard','仪表盘','grid'],['purchase','购买算力/订阅','wallet'],['orders','我的订单','bill'],['usage','使用记录','chart']]
function dashboard(){
  const calls=records.filter(r=>r.debit&&displayDate(r.time).slice(0,10)===displayDate(now).slice(0,10))
  const stats=[['wallet','普通余额',usd(normal),'可用于按量计费'],['gift','活动赠金',usd(available()),'<button class="link" data-details>赠金明细'+icon('right')+'</button>'],['chart','今日请求',calls.length,'模拟请求次数'],['stack','今日费用',usd(calls.reduce((s,r)=>s+r.debit,0)),'含赠金抵扣']]
  const bannerHtml=promotion()
  const annual=$('#scene').value==='annual'
  const invitation=annual?'<div class="annual line"><b>2026 个人年度报告</b><span>年度回顾已生成</span></div>':''
  const compact=annual&&config.collapsible&&bannerHtml&&active()
  const activity=compact&&annualCompact?`<section class="compact line"><span>${icon('gift')} ${escapeText(config.name)} · ${nextTier()?`再充 ${yuan(nextTier()[0]*100-cumulative)} 可再得 ${usd((nextTier()[1]*100-target(cumulative))*rate)}`:'已达最高档'}</span><button class="link" id="compact">展开活动</button></section>`:bannerHtml+(compact?'<button class="link" id="compact">收起活动</button>':'')
  return invitation+activity+`<section class="stats">${stats.map(([key,name,num,desc])=>`<div class="panel ${key}">${icon(key)}<div>${name}<b>${num}</b>${desc}</div></div>`).join('')}</section>
    <div class="columns trends">${trend()}<section class="panel quick"><h2>快捷操作</h2>${[['purchase','余额充值','wallet'],['details','赠金与抵扣试算','gift'],['orders','查询订单','bill'],['usage','查看使用记录','chart']].map(([key,label,ic])=>`<button ${key==='details'?'data-details':`data-go="${key}"`}>${icon(ic)}${label}${icon('right')}</button>`).join('')}</section></div>
    <section class="panel recent"><div class="line"><h2>最近用量</h2><button class="link" data-go="usage">查看全部${icon('right')}</button></div>${historyRows('usage',3)}</section>`
}
function trend(){
  const counts=[106,152,128,184,132,208,186]
  const points=counts.map((n,i)=>`${34+i*90},${161-n*.62}`).join(' ')
  return `<section class="panel"><div class="line"><h2>请求趋势</h2><small>过去 7 个完整日 · 示例数据</small></div>
    <svg class="trend" role="img" aria-label="过去七日请求次数：${counts.join('、')}" viewBox="0 0 610 200">
    <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#079a86" stop-opacity=".20"/><stop offset="1" stop-color="#079a86" stop-opacity="0"/></linearGradient></defs>
    ${[0,60,120,180,240].map(n=>`<path d="M34 ${161-n*.62}h540" stroke="#e5ecef" stroke-dasharray="4 4"/><text x="0" y="${165-n*.62}">${n}</text>`).join('')}
    <polygon points="34,161 ${points} 574,161" fill="url(#shade)"/><polyline points="${points}" stroke="#078875" stroke-width="2.5" fill="none"/>
    ${counts.map((n,i)=>`<circle cx="${34+i*90}" cy="${161-n*.62}" r="4" fill="white" stroke="#078875" stroke-width="2"><title>${n} 次</title></circle><text x="${34+i*90}" y="187" text-anchor="middle">${displayDate(now-(7-i)*day).slice(5,10)}</text>`).join('')}</svg></section>`
}
function render(){
  const current=view==='sub'?'purchase':view
  $('#pageTitle').textContent=nav.find(([k])=>k===current)[1]
  $('nav').innerHTML=nav.map(([id,title,key])=>`<button data-go="${id}" ${id===current?'aria-current="page"':''}>${icon(key)}${title}</button>`).join('')
  const tabs=`<div class="switch purchase"><button data-go="purchase" aria-pressed="${view==='purchase'}">余额充值</button><button data-go="sub" aria-pressed="${view==='sub'}">订阅</button></div>`
  $('main').innerHTML=view==='dashboard'?dashboard():view==='sub'?tabs+'<section class="panel"><h2>订阅套餐</h2><p>订阅、续费及永久 Token 包不累计、不发放、不抵扣活动赠金。</p></section>':view==='purchase'?tabs+promotion()+calculator():historyPage()
  if($('#bill')){
    update()
    $('.custom input').oninput=e=>{amount=e.target.value;update()}
    $('#pay').onclick=()=>{
      const cents=parseMoney(amount)
      if(!cents)return
      credit(cents,method);amount='';render();receipt(records.at(-1))
    }
  }
}
let hide
function notify(message){
  $('#notice').textContent=message;clearTimeout(hide);hide=setTimeout(()=>$('#notice').textContent='',2200)
}
document.addEventListener('click',event=>{
  const b=event.target.closest('button')
  if(!b||b.closest('#editor'))return
  if(b.id==='compact'){annualCompact=!annualCompact;render();$('#compact').focus();return}
  if(b.dataset.receipt)receipt(records[+b.dataset.receipt])
  if(b.hasAttribute('data-details')){
    $('#receipt').close();showWallet();return
  }
  if(b.dataset.go){
    if(b.dataset.go===view)return
    view=b.dataset.go;expanded=config.expanded;amount='';render();window.scrollTo(0,0)
  }
  if(b.dataset.tier||b.dataset.amount){
    const isTier=!!b.dataset.tier
    if(isTier&&(!active()||+b.dataset.tier*100<=cumulative))return
    amount=isTier?String((+b.dataset.tier*100-cumulative)/100):b.dataset.amount
    if(view!=='purchase'){view='purchase';expanded=config.expanded;render()}
    $('.custom input').value=isTier?amount:'';update()
    if(isTier){$('.calc').scrollIntoView({block:'nearest'});$('.custom input').focus({preventScroll:true});$('.custom input').select()}
  }
  if(b.dataset.method){
    method=b.dataset.method
    document.querySelectorAll('[data-method]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));update()
  }
  if(b.matches('.more')){
    expanded=!expanded;$('.guide').hidden=!expanded;b.setAttribute('aria-expanded',String(expanded))
    b.innerHTML=`${expanded?'收起说明':escapeText(config.more)} <span aria-hidden="true">${expanded?'−':'＋'}</span>`
  }
})
$('#edit').insertAdjacentHTML('afterbegin',icon('tune'))
$('#scene').onchange=e=>loadScene(e.target.value)
$('#clear').onclick=()=>loadScene('live')
function bindSpend(){
  function calculate(){
    const g=groups.find(g=>g[0]===$('#channel').value)
    const cost=parseMoney($('#cost').value)
    const eligible=!g[3]&&config.allowed.includes(g[0])
    const reason=g[3]==='订阅'?'订阅分组只使用订阅额度，不能抵扣活动赠金。':!cost?'请填写有效费用，最多两位小数。':cost>normal?'普通余额不足，需先保留足额普通余额。':''
    const spent=eligible?Math.min(available(),Math.floor(cost*config.percent/100)):0
    $('#spend').disabled=!!reason
    $('#split').innerHTML=reason||`<div class="line">赠金抵扣<b>${usd(spent)}</b></div><div class="line">普通余额<b>${usd(cost-spent)}</b></div><small>${eligible?`文字请求最多抵扣 ${config.percent}%，不超过可用赠金。`:'此分组不参加赠金抵扣。'}</small>`
    return {name:g[1],debit:cost,spent,time:now,reason}
  }
  $('#cost').oninput=$('#channel').onchange=calculate
  calculate()
  $('#spend').onclick=()=>{
    const line=calculate()
    if(line.reason)return
    let rest=line.spent
    for(const r of records){
      if(!rest)break
      if(!r.left||r.expires<=now)continue
      const applied=Math.min(rest,r.left);r.left-=applied;rest-=applied
    }
    normal-=line.debit-line.spent;used+=line.spent;records.push(line)
    render();showWallet('本次已抵扣 '+usd(line.spent)+'，普通实扣 '+usd(line.debit-line.spent))
  }
}
const editor=$('#editor')
const tabs=['累计档位','展示与文案','适用分组','页面预览']
const themes={ruby:'元旦红金',spring:'新春朱红',indigo:'蓝紫',plain:'经典青绿'}
const switches=['enabled','dashboard','checkout','preheat','expanded','collapsible']
const copyFields=[['name','活动名称',24],['title','主标题',64],['progress','首次达标前',90],['awarded','获赠后主标题',64],['partial','升档进度',90],['cap','最高档提示',90],['before','活动预热',90],['ended','结束提醒',90],['details','明细按钮',12],['action','充值按钮',8],['more','展开按钮',24],['intro','横幅说明',100],['note','规则补充',300]]
function validate(c){
  if(typeof c.theme!=='string'||!Object.hasOwn(themes,c.theme)||switches.some(k=>typeof c[k]!=='boolean'))return [1,'请检查展示设置']
  if(![c.start,c.end].every(t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)&&Number.isFinite(beijing(t))&&displayDate(beijing(t))===t.replace('T',' ')))return [0,'请填写有效的北京时间']
  if(beijing(c.start)>beijing(c.end))return [0,'请检查活动起止时间']
  if(!Array.isArray(c.tiers)||!c.tiers.length||c.tiers.length>12||c.tiers.some((row,i)=>!Array.isArray(row)||row.length!==2||row.some((n,j)=>!Number.isInteger(n)||n<1||n>999999||(i&&n<=c.tiers[i-1][j]))))return [0,'充值门槛和累计赠额须分别递增，填写 1 至 999999 的整数']
  if(!c.tiers.some(t=>t[0]===c.focus))return [0,'请选择主推档位']
  if(!Number.isInteger(c.days)||c.days<1||c.days>365)return [0,'有效期应为 1 至 365 天的整数']
  for(const [key,label,length] of copyFields){
    if(typeof c[key]!=='string'||(!c[key]&&key!=='note')||c[key].length>length)return [1,`请检查${label}，最多 ${length} 字`]
  }
  for(const [key,tokens] of [['title',['门槛','赠额','上限']],['progress',['已充','还差','再得']],['awarded',['已赠']],['partial',['已充','还差','再得']],['cap',['已赠']],['ended',['剩余']]]){
    if(tokens.some(t=>!c[key].includes('{'+t+'}'))||/[{}]/.test(c[key].replace(/\{([^{}]+)\}/g,(s,k)=>tokens.includes(k)?'':s)))return [1,`请保留${copyFields.find(f=>f[0]===key)[1]}变量：${tokens.map(t=>'{'+t+'}').join(' ')}`]
  }
  if(!Number.isInteger(c.percent)||c.percent<1||c.percent>99)return [2,'抵扣比例应为 1 至 99 的整数']
  if(!Array.isArray(c.allowed)||!c.allowed.length||c.allowed.some(id=>!groups.some(g=>g[0]===id&&!g[3])))return [2,'请至少选择一个普通文字分组']
}
function readForm(){
  const data=new FormData($('#settings'))
  const c={allowed:data.getAll('allowed'),tiers:[]}
  for(const k of switches)c[k]=data.has(k)
  c.theme=data.get('theme')
  for(const [k] of copyFields)c[k]=data.get(k).trim()
  for(const k of ['start','end'])c[k]=data.get(k)
  for(const k of ['days','percent'])c[k]=Number(data.get(k))
  const rewards=data.getAll('reward')
  c.tiers=data.getAll('threshold').map((min,i)=>[Number(min),Number(rewards[i])])
  c.focus=c.tiers[Number(data.get('focus'))]?.[0]
  return c
}
function showTab(tab){
  editor.querySelectorAll('[data-tab]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===tab)))
  editor.querySelectorAll('fieldset').forEach((el,i)=>el.hidden=i!==tab)
  editor.classList.toggle('previewing',tab===3)
  $('.contents').scrollTop=0
}
function edit(c){
  const toggle=(key,name)=>`<label class="toggle">${name}<input type="checkbox" name="${key}" ${c[key]?'checked':''}></label>`
  editor.innerHTML=`<form id="settings" novalidate>
    <div class="line dialoghead"><h2 id="editorTitle">活动配置</h2><button type="button" id="cancel" aria-label="关闭配置">${icon('close')}</button></div>
    <div class="switch">${tabs.map((s,i)=>`<button type="button" data-tab="${i}">${s}</button>`).join('')}</div>
    <div class="contents"><div id="preview"></div>
    <fieldset>${toggle('enabled','启用活动')}<p>关闭后停止新增累计与发放，已获赠额度仍可抵扣。仅隐藏横幅请前往「展示与文案」。</p>
      <label>开始时间（北京时间）<input type="datetime-local" name="start" value="${escapeText(c.start)}"></label>
      <label>截止时间（含该分钟）<input type="datetime-local" name="end" value="${escapeText(c.end)}"></label>
      <p>每行填写累计目标，不是本档新增赠额。选中主推档位后，标题自动更新。日常单笔优惠另算。</p>
      <div class="tierRow"><span>主推</span><span>累计充 ¥</span><span>累计送 ¥</span><span>赠金 $</span></div>
      <div id="tiers"></div><button type="button" id="add" class="link">＋ 添加档位</button>
      <label>每笔赠金有效期（天）<input name="days" type="number" min="1" max="365" value="${c.days}"></label>
      <details><summary>日常单笔阶梯（只读示例）</summary><p>${regular.map(([m,p])=>`满 ¥${m} 赠 ${p}%`).join('，')}。取不超过本次充值金额的最高档，按本金计算，计入普通余额。</p></details>
    </fieldset>
    <fieldset>${toggle('dashboard','在仪表盘展示')}${toggle('checkout','在充值页展示')}
      ${toggle('preheat','展示活动预热')}${toggle('expanded','默认展开活动说明')}${toggle('collapsible','允许用户收起说明')}
      <label>活动主题<select name="theme">${Object.entries(themes).map(([k,v])=>`<option value="${k}" ${c.theme===k?'selected':''}>${v}</option>`).join('')}</select></label>
      <p>标题和进度里的变量会自动替换为 ¥ 充值门槛或 $ 赠金额度。请保留花括号和变量名。</p>
      ${copyFields.map(([key,label,len])=>`<label>${label}${len>50?`<textarea rows="2" name="${key}" maxlength="${len}">${escapeText(c[key])}</textarea>`:`<input name="${key}" maxlength="${len}" value="${escapeText(c[key])}">`}</label>`).join('')}
      <p>花括号内是金额变量，自动根据档位和个人进度生成。</p>
    </fieldset>
    <fieldset><label>每次文字请求最多抵扣（%）<input type="number" name="percent" min="1" max="99" value="${c.percent}"></label>
      <p>此处为演示比例。仅勾选的余额分组可使用赠金，需保留足额普通余额。订阅和媒体请求始终排除。</p>
      ${groups.map(([id,name,key,reason])=>`<label class="toggle ${reason?'muted':''}"><span>${logo(key)}${name}${reason?`<small>${reason}</small>`:''}</span><input type="checkbox" aria-label="${name}" name="allowed" value="${id}" ${reason?'disabled':c.allowed.includes(id)?'checked':''}></label>`).join('')}
    </fieldset>
    <fieldset class="previewPane">
      <div class="previewOptions">
        <label>预览页面<select id="previewPage"><option value="dashboard">仪表盘</option><option value="purchase">余额充值</option></select></label>
        <label>预览状态<select id="previewScene"><option value="live">未充值</option><option value="partial">已升档</option><option value="cap">已封顶</option><option value="before">预热</option><option value="end">活动结束</option><option value="expired">赠金过期</option></select></label>
        <label>设备尺寸<select id="device"><option value="desktop">桌面端</option><option value="phone">手机端</option></select></label>
      </div>
      <p>根据当前草稿预览活动栏，不保存配置或改变个人进度。窄屏可横滑查看桌面布局。</p>
      <div class="mockScroll"><div id="mock" inert></div></div>
    </fieldset></div>
    <div class="actions"><div role="alert" id="problem"></div><small>仅保存到本机。修改档位、时间或抵扣规则将重置模拟记录。</small><div class="line"><button type="button" id="reset">恢复示例</button><button class="primary">保存并预览</button></div></div>
  </form>`
  function drawRows(rows,focus){
    $('#tiers').innerHTML=rows.map(([m,r],i)=>`<div class="tierRow">
      <input type="radio" name="focus" aria-label="主推第 ${i+1} 档" value="${i}" ${m===focus?'checked':''}>
      <input type="number" name="threshold" aria-label="第 ${i+1} 档门槛" value="${m}">
      <input type="number" name="reward" aria-label="第 ${i+1} 档赠额" value="${r}">
      <output></output><button type="button" data-remove="${i}" aria-label="删除第 ${i+1} 档" ${rows.length===1?'disabled':''}>${icon('close')}</button></div>`).join('')
    $('#add').disabled=rows.length>=12
    preview()
  }
  function preview(){
    const data=readForm(),issue=validate(data)
    $('#problem').textContent=''
    editor.querySelectorAll('output').forEach((o,i)=>o.textContent=String(data.tiers[i][1]*rate))
    $('#preview').textContent=issue?issue[1]:!data.enabled?'暂停新增赠金，已发权益保留':`${data.name} · 主推 ¥${data.focus} · 最高赠 ${reward(data.tiers.at(-1)[1])}`
    const mock=$('#mock')
    mock.className=$('#device').value
    if(issue){mock.textContent=issue[1];return}
    const phase=$('#previewScene').value
    const tier=phase==='partial'?data.tiers.at(-2)||data.tiers[0]:phase==='end'?data.tiers[1]||data.tiers[0]:phase==='cap'?data.tiers.at(-1):[0,0]
    const state={paid:tier[0]*100,balance:tier[1]*100*rate,spent:0,expires:sceneTime(data)+data.days*day,phase:phase==='expired'?'end':phase}
    if(phase==='end'&&state.expires<=beijing(data.end)+minute)state.balance=0
    mock.innerHTML=banner(data,$('#previewPage').value,state,data.expanded)||'此状态下不展示活动栏。'
  }
  drawRows(c.tiers,c.focus);showTab(0)
  if(!editor.open)editor.showModal()
  $('#cancel').onclick=()=>editor.close()
  $('#reset').onclick=()=>edit(defaults)
  editor.querySelectorAll('[data-tab]').forEach((b,i)=>b.onclick=()=>showTab(i))
  $('#settings').oninput=preview
  $('#tiers').onclick=e=>{
    const remove=e.target.closest('[data-remove]')
    if(!remove)return
    const d=readForm();d.tiers.splice(Number(remove.dataset.remove),1)
    drawRows(d.tiers,d.tiers.some(t=>t[0]===d.focus)?d.focus:d.tiers[0][0])
  }
  $('#add').onclick=()=>{
    const d=readForm(),[min,reward]=d.tiers.at(-1)
    drawRows([...d.tiers,[min+100,reward+10]],d.focus)
  }
  $('#settings').onsubmit=e=>{
    e.preventDefault()
    const next=readForm(),issue=validate(next)
    if(issue){showTab(issue[0]);$('#problem').textContent=issue[1];return}
    let msg='配置已保存到本机'
    try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{msg='浏览器未允许存储，仅本次预览生效'}
    const reset=['tiers','start','end','days','allowed','percent'].some(k=>JSON.stringify(config[k])!==JSON.stringify(next[k]))
    config=next;editor.close();expanded=config.expanded
    if(reset)loadScene('live');else render()
    window.scrollTo(0,0);notify(msg)
  }
}
for(const dialog of document.querySelectorAll('dialog'))dialog.onclose=()=>{if(!dialog.open)dialog.replaceChildren()}
$('#edit').onclick=()=>edit(config)
try {
  const saved=JSON.parse(localStorage.getItem(storageKey))
  if(saved&&!validate(saved))config=saved
} catch { /* File storage may be disabled; keep the local example. */ }
function historyRows(kind,limit=Infinity){
  const orders=kind==='orders'
  const rows=records.filter(r=>orders?r.cents:r.debit).reverse().slice(0,limit)
  if(!rows.length)return `<p class="empty">${orders?'还没有充值订单，模拟充值后可查看到账记录。':'暂无调用记录，可在赠金明细中模拟一次调用。'}</p>`
  return `<div class="history">${rows.map(r=>`<div class="entry"><span>${orders?r.channel+' · 充值 '+yuan(r.cents):r.name+' · '+usd(r.debit)}<small>${displayDate(r.time)}</small></span>
    <span>${orders?'普通到账':'普通实扣'}<b>${usd(orders?r.base+r.ordinary:r.debit-r.spent)}</b></span><span>${orders?'活动新增':'赠金抵扣'}<b>${usd(orders?r.gift:r.spent)}</b></span>
    ${orders?`<button class="link" data-receipt="${records.indexOf(r)}">订单详情${icon('right')}</button>`:''}</div>`).join('')}</div>`
}
function historyPage(){
  const orders=view==='orders'
  return `<section class="panel"><div class="line"><h2>${orders?'充值订单':'请求费用'} · 北京时间</h2><button class="link" data-details>赠金明细${icon('right')}</button></div>${historyRows(view)}</section>`
}
function receipt(order){
  const dialog=$('#receipt')
  dialog.innerHTML=`<div class="content"><div class="success">${icon('check')}</div><h2 id="receiptTitle">模拟支付成功</h2>
    <p>${order.channel} · ${displayDate(order.time)}（北京）</p>
    <div class="summary">${[['支付金额',yuan(order.cents)],['充值本金',usd(order.base)],['日常赠送',usd(order.ordinary)],['普通余额到账',usd(order.base+order.ordinary)],['本单活动新增',usd(order.gift)],['合计到账',usd(order.total)]].map(([label,value])=>`<div class="line">${label}<b>${value}</b></div>`).join('')}</div>
    <p>${order.gift?`赠金独立入账，${displayDate(order.expires)} ${order.expires<=now?'已过期':'到期'}。`:'本单未新增活动赠金。'}</p>
    <div class="line"><button class="link" data-details>赠金明细${icon('right')}</button><button class="primary" id="finish">完成</button></div></div>`
  $('#finish').onclick=()=>dialog.close()
  dialog.showModal()
}
function showWallet(message=''){
  const wallet=$('#wallet')
  const batches=records.filter(r=>r.gift)
  const expired=batches.reduce((sum,r)=>sum+(r.expires<=now?r.left:0),0)
  const first=expiry()
  const due=batches.reduce((sum,r)=>sum+(r.expires===first?r.left:0),0)
  const log=records.filter(r=>r.gift||r.spent).reverse().map(r=>`<div class="line group"><span>${r.gift?'充值 '+yuan(r.cents)+' · 达档赠送':r.name+' · 赠金抵扣'}<small>${displayDate(r.time)}${r.gift?` · ${displayDate(r.expires)} ${r.expires<=now?'已过期':'到期'}`:''}</small>
    ${r.gift?`<small>${r.expires<=now?'已过期金额':'本批次剩余'} ${usd(r.left)}</small>`:''}</span><b class="${r.gift?'green':''}">${r.gift?'+':'−'}${usd(r.gift||r.spent)}</b></div>`).join('')
  wallet.innerHTML=`<div class="line dialoghead"><h2 id="walletTitle">${icon('gift')}赠金明细</h2><button aria-label="关闭明细" id="closeWallet">${icon('close')}</button></div>
    <div class="content ledger"><div class="walletBalance">可用活动赠金<strong id="available">${usd(available())}</strong>
    <small>${first?`最早到期：${displayDate(first)}（北京） · ${usd(due)}`:'暂无待到期赠金'}</small></div>
    <div class="breakdown"><span>累计获赠<b>${usd(available()+used+expired)}</b></span><span>已抵扣<b>${usd(used)}</b></span><span>已过期<b>${usd(expired)}</b></span></div>
    <p>可用分组：${allowedNames(config)}。普通余额须足够支付整笔费用，文字请求最多抵扣 ${config.percent}%。订阅、永久 Token 包和媒体请求不适用。</p>
    <h3>赠金流水 · 北京时间</h3>${log||'<p>暂无赠金流水，充值达档后会自动到账。</p>'}
    <div class="line spendTitle"><h3>分组抵扣试算</h3><small>普通余额 ${usd(normal)}</small></div>
    <div role="status" class="green">${message}</div><div class="formgrid"><label>调用分组<select id="channel">${groups.map(g=>`<option value="${g[0]}">${g[1]}</option>`).join('')}</select></label>
    <label>调用费用（USD）<input id="cost" inputmode="decimal" value="10"></label></div>
    <div id="split" aria-live="polite"></div><button class="primary wide" id="spend">模拟抵扣</button></div>`
  $('#closeWallet').onclick=()=>wallet.close()
  if(!wallet.open)wallet.showModal()
  wallet.scrollTop=0;bindSpend()
}

loadScene('live')
