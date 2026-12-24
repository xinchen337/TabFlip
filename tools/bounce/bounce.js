const $=id=>document.getElementById(id)
const stage=$('stage'), reduced=matchMedia('(prefers-reduced-motion: reduce)')
let editing=false,layout='horizontal',dark=matchMedia('(prefers-color-scheme: dark)').matches
const fields=['enter','move'].map((prefix,i)=>[i?'选中框移动':'面板进入',
  [prefix+'Y','回弹力度',1,2,0.01,''],
  [prefix+'X','起步控制',0,1,0.01,''],
  [prefix+'End','收尾控制',0,1,0.01,'']
])
const defaults={enterY:1.35,enterX:0.2,enterEnd:0.4,moveY:1,moveX:0.2,moveEnd:0.4}
const params={...defaults,...JSON.parse(localStorage.getItem('tf-bounce')||'{}')}
const motionCSS=`
.panel{transition-timing-function:var(--enter)}
.focus{transition-timing-function:var(--move)}
@media(prefers-reduced-motion:reduce){.panel,.overlay.closing .panel,.focus{transition:none!important}}
`
const svg=s=>'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" '+s+'</svg>')
const shots={}
const items=['TabFlip','Studio Index','Field Notes','Archive','Journal'].map((title,i)=>{
  const color=['#4479be','#cf6949','#5a826f','#7666a0','#b68c40'][i]
  const ink=['#dce8fc','#ffe2d3','#daeade','#eae2fc','#fff0d4'][i]
  const id=i+1
  shots[id]=svg(`viewBox="0 0 372 244"><rect width="372" height="244" fill="${ink}"/><path d="M18 34H354" stroke="${color}"/><text x="18" y="23" font-family="sans-serif" font-size="12" fill="${color}">0${id}　 /　${title.toUpperCase()}</text><g fill="${color}">${[
    '<rect x="24" y="60" width="324" height="152" rx="12"/><text x="186" y="156" fill="white" font-family="sans-serif" font-weight="bold" font-size="52" text-anchor="middle">TabFlip</text>',
    '<circle cx="280" cy="132" r="79"/><path d="M18 212L94 54L170 212Z"/>',
    '<path d="M0 213L101 92L152 151L242 59L372 198V244H0Z"/><circle cx="55" cy="73" r="18"/>',
    Array.from({length:12},(_,n)=>'<rect y="60" width="16" height="152" x="'+(22+n*28)+'" transform="skewY(0)" opacity="'+(.2+n*.07)+'"/>').join(''),
    '<text x="17" y="166" font-size="124" font-family="serif">Aa</text><path d="M20 202H350M20 212H280" stroke="#b68c40"/>'
  ][i]}</g>`)
  return {title,id,url:'https://'+title.toLowerCase().replace(' ','')+'.example/',favIconUrl:i?svg(`viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${color}"/><circle cx="16" cy="16" r="7" fill="${ink}"/>`):'/logo.png'}
})
// Use only local samples. No tab access or extension permissions.
const chrome={runtime:{
  getURL:()=>'/logo.png',
  connect:()=>({onMessage:{addListener(){}},onDisconnect:{addListener(){}},disconnect(){}}),
  async sendMessage(m){
    if(m.type==='OPEN_SWITCHER')return {items:[...items],selectedIndex:1,layoutMode:layout,appearanceMode:dark?'dark':'light'}
    if(m.type==='GET_PREVIEWS')return {shots}
    if(m.type==='ACTIVATE_TAB'){
      const [item]=items.splice(items.findIndex(t=>t.id===m.tabId),1)
      items.unshift(item)
      $('status').textContent='已切换至 '+item.title
    }
  }
}}
const ui=new TabSwitcherUI()
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let sequence=0,loop=false,debounce
function stop(){
  sequence++
  clearTimeout(debounce)
  loop=false
  $('loop').classList.remove('active')
  $('loop').textContent='循环播放'
}
function clear(){
  ui.destroy(true)
  stage.querySelectorAll('#'+ROOT_ID).forEach(n=>n.remove())
}
async function show(hold=false){
  clear()
  ui.lastModifierKeyUpAtByKey.clear()
  await ui.openOrCycleNext({shortcut:'MacCtrl+A'})
  if(!hold && ui.session) await ui.reveal(ui.session)
}
async function play(mode='full'){
  const token=++sequence
  const valid=()=>token===sequence
  do {
    await show(mode==='delay')
    await pause((mode==='delay'?120:0)+240+120)
    if(!valid()||!ui.session)return
    if(mode==='enter'||mode==='delay')return
    if(mode!=='exit'){
      const rapid=mode==='burst'||mode==='full'
      for(let n=0;n<(rapid?3:1);n++){
        ui.moveSelection(1)
        await pause(rapid?90:180+80)
        if(!valid()||!ui.session)return
      }
      if(mode==='move'||mode==='burst')return
      await pause(Math.max(180,180)+180)
      if(!valid()||!ui.session)return
    }
    ui.cancel()
    await pause(240+360)
    if(!valid())return
  }while(loop)
  await show()
}
function run(mode){stop();void play(mode)}

let custom
const back=$('back'),ctx=back.getContext('2d')
function landscape(w,h,night){
  const sky=ctx.createLinearGradient(0,0,0,h)
  const colors=night?['#090f29','#403968','#dc8062']:['#719fc3','#c2d6de','#ffe0b3']
  colors.forEach((v,i)=>sky.addColorStop(i*.32,v))
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h)
  ctx.fillStyle=night?'#ffe9cb':'#fff6d9'
  ctx.beginPath();ctx.arc(.74*w,.21*h,.092*h,0,7);ctx.fill()
  if(night)for(let i=1;i<200;i++)ctx.fillRect((i*787.33)%w,(i*i*25.2)%(h*.45),1,1)
  const hills=night?['#564566','#3c3757','#222840','#10172d','#0a1021']:['#9baabb','#778e9c','#597583','#345566','#193747']
  for(let j=0;j<5;j++){
    ctx.beginPath();ctx.moveTo(0,h)
    for(let x=0;x<=w;x++){
      const t=x/w
      const y=.36+j*.124+.145*Math.sin(t*5+j*1.33)+.051*Math.cos(t*13+j)+.014*Math.sin(t*41+j*6)+.004*Math.sin(t*128)
      ctx.lineTo(x,h*y)
    }
    ctx.lineTo(w,h);ctx.fillStyle=hills[j];ctx.fill()
  }
}
function paint(){
  const w=back.width=stage.clientWidth,h=back.height=stage.clientHeight
  const scene=$('scene').selectedIndex
  if(scene===4&&custom){
    const s=Math.max(w/custom.width,h/custom.height)
    ctx.drawImage(custom,(w-custom.width*s)/2,(h-custom.height*s)/2,custom.width*s,custom.height*s)
  }else if(scene===1){
    ctx.fillStyle='#f6f1e6';ctx.fillRect(0,0,w,h);ctx.fillStyle='#252320'
    ctx.font='bold 15px Geist';ctx.fillText('FORM     /     DESIGN NOTES                                          VOL.  08',w*.055,44)
    ctx.fillRect(.055*w,60,.89*w,1)
    ctx.font='italic '+Math.min(w*.13,h*.34)+'px Georgia';ctx.fillText('The art of light',.045*w,h*.51)
    ctx.font='18px Georgia'
    for(let i=0;i<18;i++)ctx.fillText('Light defines the spaces between things.     A study of reflection, surface and form.      Materials & Objects.     08     Field studies.',w*.055,h*.63+i*29)
    ctx.fillStyle='#db522f';ctx.fillRect(.76*w,h*.2,w*.19,h*.73)
  }else if(scene===3){
    for(let x=0;x<w;x+=36)for(let y=0;y<h;y+=36){
      ctx.fillStyle=(x+y)%72?'#c4cddb':'#eef2fa';ctx.fillRect(x,y,36,36)
    }
    for(let i=0;i<9;i++){ctx.fillStyle='hsl('+i*38+' 70% 57%)';ctx.fillRect(w*(i+.5)/9,0,9,h)}
  }else landscape(w,h,scene===2)
}
function sync(){
  for(const k of ['enter','move']){
    stage.style.setProperty('--'+k,'cubic-bezier('+params[k+'X']+','+params[k+'Y']+','+params[k+'End']+',1)')
  }
  localStorage.setItem('tf-bounce',JSON.stringify(params))
}
$('scene').onchange=paint
$('upload').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  try{
    const picture=await createImageBitmap(file)
    custom?.close();custom=picture
    if($('scene').options.length===4)$('scene').add(new Option('本地图片'))
    $('scene').selectedIndex=4;paint()
  }catch{$('status').textContent='无法读取图片'}
}
new ResizeObserver(paint).observe(stage)
paint()

function controls(){
  $('controls').replaceChildren()
  for(const [heading,...rows] of fields){
    const block=document.createElement('article')
    block.innerHTML='<h2>'+heading+'</h2>'
    for(const [key,name,min,max,step,unit='ms'] of rows){
      const row=document.createElement('label')
      row.innerHTML='<span>'+name+'</span>'+['range','number'].map(type=>
        `<input type="${type}" min="${min}" max="${max}" step="${step}" aria-label="${heading} ${name}">`
      ).join('')+'<small>'+unit+'</small>'
      const widgets=row.querySelectorAll('input,select')
      for(const widget of widgets){
        widget.value=params[key]
        widget.oninput=()=>{
          if(widget.value===''||!widget.validity.valid)return
          params[key]=Number(widget.value)
          for(const other of widgets)if(other!==widget)other.value=params[key]
          sync()
          $('status').textContent='已调整 · 本机暂存'
          stop()
          debounce=setTimeout(()=>play(key.startsWith('enter')?'enter':'move'),150)
        }
        widget.onblur=()=>widget.value=params[key]
      }
      block.append(row)
    }
    $('controls').append(block)
  }
}
function appearance(){
  document.body.classList.toggle('dark',dark)
  document.body.classList.toggle('vertical',layout==='vertical')
  $('theme').textContent=dark?'深色':'浅色'
  $('layout').textContent=layout==='vertical'?'纵向':'横向'
  stop();void show()
}
$('layout').onclick=()=>{layout=layout==='vertical'?'horizontal':'vertical';appearance()}
$('theme').onclick=()=>{dark=!dark;appearance()}
$('reset').onclick=()=>{Object.assign(params,defaults);sync();controls();$('status').textContent='已恢复当前回弹';run()}
$('save').onclick=async()=>{
  try{
    const response=await fetch('/save',{method:'POST',body:JSON.stringify(params)})
    if(!response.ok)throw Error()
    $('status').textContent='已保存回弹 · 仅预览'
  }catch{$('status').textContent='保存失败，请重试'}
}
$('replay').onclick=()=>run()
$('burst').onclick=()=>run('burst')
$('loop').onclick=()=>{
  if(loop){stop();void show();return}
  stop();loop=true;$('loop').classList.add('active');$('loop').textContent='停止循环';void play()
}
document.addEventListener('focusin',e=>editing=e.target.matches('input,select'))
stage.addEventListener('pointerdown',stop,true)
window.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.code==='KeyA'){
    e.preventDefault();e.stopImmediatePropagation()
    stop()
    if(!e.repeat&&!ui.keyboardHold){clear();ui.keyboardHold=true;stage.focus()}
    void ui.openOrCycleNext({shortcut:'MacCtrl+A'})
  }else if(!editing && !ui.keyboardHold && ui.session && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Tab'].includes(e.key)){
    stop()
    e.preventDefault();e.stopImmediatePropagation()
    ui.moveSelection(['ArrowLeft','ArrowUp'].includes(e.key)||(e.key==='Tab'&&e.shiftKey)?-1:1)
  }else if(['Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Tab'].includes(e.key)&&!editing)stop()
},true)
window.addEventListener('keyup',e=>{if(e.key==='Control')ui.keyboardHold=false})
window.addEventListener('blur',()=>{ui.keyboardHold=false;stop()})
if(reduced.matches)$('status').textContent='系统已开启减少动态效果'
else if(JSON.stringify(params)!==JSON.stringify(defaults))$('status').textContent='已载入本机调整'
controls();sync();appearance()
