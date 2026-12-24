const $ = id => document.getElementById(id)
const stage = $('stage')
const defaults = {enter:240,exit:240,move:180,fade:120,fast:180,threshold:150,delay:120,
  startY:6,endY:6,startScale:98,endScale:98,inCurve:'snappy',outCurve:'smooth',moveCurve:'settle'}
const curves = {
  settle:['无回弹','cubic-bezier(.2,1,.4,1)'], original:['经典','cubic-bezier(.16,1,.3,1)'], smooth:['柔和','cubic-bezier(.4,0,.2,1)'],
  snappy:['轻微回弹','cubic-bezier(.2,1.35,.4,1)'], linear:['匀速','linear']
}
const params = {...defaults,...JSON.parse(localStorage.getItem('tabflip-motion-020')||'{}')}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const timingCSS = `
.panel{transform:translateY(var(--startY)) scale(var(--startScale));transition:transform var(--enter) var(--inCurve),opacity var(--enter) var(--inCurve)}
.overlay.closing .panel{transform:translateY(var(--endY)) scale(var(--endScale));transition:transform var(--exit) var(--outCurve),opacity var(--exit) var(--outCurve)}
.focus{transition:transform var(--speed,var(--move)) var(--moveCurve),opacity var(--fade) var(--moveCurve)}
@media(prefers-reduced-motion:reduce){.panel,.overlay.closing .panel,.focus{transition:none!important}}
`
function sync(){
  for(const [key,value] of Object.entries(params)){
    const css=curves[value]?.[1] ?? (key.endsWith('Scale')?value/100:value+(key.endsWith('Y')?'px':'ms'))
    stage.style.setProperty('--'+key,css)
  }
  localStorage.setItem('tabflip-motion-020',JSON.stringify(params))
}
let lastMove=0,editing=false,layout='horizontal',dark=matchMedia('(prefers-color-scheme: dark)').matches
function setSpeed(el,immediate){
  // The component positions its focus ring without a transition on first paint.
  // Allow an explicitly tuned fade without changing the original default.
  if(immediate && ui.focusVisible && params.fade!==defaults.fade && !reduced.matches && !el.dataset.faded){
    el.dataset.faded='1'
    el.animate([{opacity:0},{opacity:1}],{duration:params.fade,easing:curves[params.moveCurve][1]})
  }
  const now=performance.now()
  const rapid=!immediate && lastMove && now-lastMove<=params.threshold
  el.style.setProperty('--speed',(rapid?params.fast:params.move)+'ms')
  lastMove=immediate?0:now
}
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
    await pause((mode==='delay'?params.delay:0)+params.enter+120)
    if(!valid()||!ui.session)return
    if(mode==='enter'||mode==='delay')return
    if(mode!=='exit'){
      const rapid=mode==='burst'||mode==='full'
      for(let n=0;n<(rapid?3:1);n++){
        ui.moveSelection(1)
        await pause(rapid?90:params.move+80)
        if(!valid()||!ui.session)return
      }
      if(mode==='move'||mode==='burst')return
      await pause(Math.max(params.move,params.fast)+180)
      if(!valid()||!ui.session)return
    }
    ui.cancel()
    await pause(params.exit+360)
    if(!valid())return
  }while(loop)
  await show()
}
function run(mode){stop();void play(mode)}
const fields=[
 ['面板进入',['enter','进入时长',0,800,5],['startY','起始位移',-32,32,1,'px'],['startScale','起始缩放',80,110,.5,'%'],['inCurve','缓动曲线'],['delay','按住触发',0,400,5]],
 ['面板退出',['exit','退出时长',0,800,5],['endY','结束位移',-32,32,1,'px'],['endScale','结束缩放',80,110,.5,'%'],['outCurve','缓动曲线']],
 ['选中框',['move','移动时长',0,600,5],['fast','连按时长',0,600,5],['threshold','连按间隔',0,400,5],['fade','淡入时长',0,400,5],['moveCurve','缓动曲线']]
]
function controls(){
  $('controls').replaceChildren()
  for(const [heading,...rows] of fields){
    const block=document.createElement('article')
    block.innerHTML='<h2>'+heading+'</h2>'
    for(const [key,name,min,max,step,unit='ms'] of rows){
      const row=document.createElement('label')
      row.innerHTML='<span>'+name+'</span>'+(min===undefined?
        '<select>'+Object.entries(curves).map(([id,[label]])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select>':
        ['range','number'].map(type=>`<input type="${type}" min="${min}" max="${max}" step="${step}" aria-label="${heading} ${name}">`).join('')+'<small>'+unit+'</small>')
      const widgets=row.querySelectorAll('input,select')
      for(const widget of widgets){
        widget.value=params[key]
        widget.oninput=()=>{
          if(widget.value===''||!widget.validity.valid)return
          stop()
          params[key]=min===undefined?widget.value:Number(widget.value)
          for(const other of widgets)if(other!==widget)other.value=params[key]
          sync()
          $('status').textContent='已调整 · 本机暂存'
          const mode=key==='delay'?'delay':['fast','threshold'].includes(key)?'burst':heading==='面板退出'?'exit':heading==='选中框'&&key!=='fade'?'move':'enter'
          debounce=setTimeout(()=>play(mode),120)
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
$('reset').onclick=()=>{Object.assign(params,defaults);sync();controls();$('status').textContent='已恢复 0.2.0';run()}
$('save').onclick=async()=>{
  try{
    const response=await fetch('/save',{method:'POST',body:JSON.stringify(params)})
    if(!response.ok)throw Error()
    $('status').textContent='已保存参数 · 未打包'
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
