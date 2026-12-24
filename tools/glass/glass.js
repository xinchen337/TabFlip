const $=id=>document.getElementById(id)
const stage=$('stage'), reduced=matchMedia('(prefers-reduced-motion: reduce)')
let editing=false,layout='horizontal',dark=matchMedia('(prefers-color-scheme: dark)').matches
const fields=[
 ['折射',['bend','折射距离',0,48,1,'px'],['rim','边缘宽度',2,32,1,'px'],['blur','内部模糊',0,40,1,'px']],
 ['光线',['shine','高光强度',0,100,1,'%'],['angle','光源角度',0,360,1,'°'],['follow','指针跟随',0,100,1,'%']],
 ['可读性',['tint','材质浓度',0,100,1,'%'],['adapt','明暗补偿',0,100,1,'%'],['selection','选中填充',5,36,1,'%']]
]
const defaults={"bend": 6, "rim": 5, "blur": 20, "shine": 54, "angle": 260, "follow": 15, "tint": 6, "adapt": 20, "selection": 30}
const params={...defaults,...JSON.parse(localStorage.getItem('tf-glass')||'{}')}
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

const glassCSS=`
.panel.material{position:relative;background:transparent;backdrop-filter:none;-webkit-backdrop-filter:none;box-shadow:0 16px 44px #101b3229,0 2px 7px #0811271a,0 0 0 1px #0b152320}
.panel.material canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.panel:not(.material) canvas {display:none}
.material .focus{background:rgb(17 22 30 / var(--fill))}
.dark .material .focus{background:rgb(255 255 255 / var(--fill))}
.light .material{--url-color:#41444b;--title-color:#101216}
.dark .material{--url-color:#d8dce4}
@media(prefers-reduced-motion:reduce){.panel,.overlay.closing .panel,.focus{transition:none!important}}
@media(prefers-reduced-transparency:reduce),(forced-colors:active){
.panel.material canvas{display:none}.light .panel.material{background:#f4f5f6}.dark .panel.material{background:#232426}}
`
let original=false,custom,revision=0,frame=0,panel,animatingUntil=0
const back=$('back'),ctx=back.getContext('2d'),lens=document.createElement('canvas')
const soft=document.createElement('canvas'),blurCtx=soft.getContext('2d')
let pointer=[0,0]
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
  revision++;refresh()
}
const gl=lens.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true})
let program,cacheKey=''
function init(){
  program=gl.createProgram()
  function compile(type,code){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,'#version 300 es\n'+code)
    gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
  }
  compile(gl.VERTEX_SHADER,`out vec2 uv;
    void main(){vec2 pt=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    uv=vec2(pt.x,1.-pt.y);gl_Position=vec4(pt*2.-1.,0.,1.);}`)
  compile(gl.FRAGMENT_SHADER,`precision highp float;
    in vec2 uv;out vec4 frag;
    uniform sampler2D sharp,softened;
    uniform vec2 size,origin,scene,lightDir;
    uniform float bend,rim,shine,tint,adapt,night;
    void main(){
      vec2 p=(uv-.5)*size;
      vec2 q=abs(p)-size*.5+22.;
      float depth=22.-length(max(q,0.))-min(max(q.x,q.y),0.);
      vec2 n=sign(p)*(length(max(q,0.))>.001?normalize(max(q,0.)):(q.x>q.y?vec2(1,0):vec2(0,1)));
      float t=clamp(1.-depth/rim,0.,1.);
      float offset=bend*(1.-sqrt(max(0.,1.-t*t)));
      vec2 pos=(origin+uv*size-n*offset)/scene;
      vec3 base=texture(softened,pos).rgb;
      vec3 detail=texture(sharp,pos).rgb;
      float l=dot(base,vec3(.2126,.7152,.0722));
      float compensation=mix(1.-l,l,night);
      vec3 surface=mix(vec3(.99,.995,1.),vec3(.055,.065,.083),night);
      float density=tint+(1.-tint)*adapt*compensation*.94;
      vec3 c=mix(base,surface,density);
      c=mix(c,detail,smoothstep(.12,.98,t)*.86);
      float d=dot(n,lightDir);
      float reflection=.16+.84*pow(abs(d),3.);
      float spec=exp(-max(0.,depth)*1.5)*1.9+pow(t,4.)*.38;
      c=mix(c,vec3(1.),clamp(shine*reflection*spec,0.,1.));
      c+=shine*.14*pow(t,2.)*d;
      frag=vec4(c,1.);
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  for(const [i,name] of ['sharp','softened'].entries()){
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.uniform1i(gl.getUniformLocation(program,name),i)
  }
}
if(gl)init()
else $('status').textContent='WebGL 2 不可用 · 仅显示原版'
function draw(){
  frame=0
  if(!gl||!panel?.isConnected||original)return
  const rect=panel.getBoundingClientRect(),area=stage.getBoundingClientRect()
  const w=panel.offsetWidth,h=panel.offsetHeight,dpr=Math.min(2,devicePixelRatio)
  if(lens.width!==Math.round(w*dpr)||lens.height!==Math.round(h*dpr)){
    lens.width=Math.round(w*dpr);lens.height=Math.round(h*dpr)
    gl.viewport(0,0,lens.width,lens.height)
  }
  const key=revision+'-'+params.blur
  if(key!==cacheKey){
    soft.width=back.width;soft.height=back.height
    blurCtx.filter='blur('+params.blur+'px)';blurCtx.drawImage(back,0,0)
    for(const [i,src] of [back,soft].entries()){
      gl.activeTexture(gl.TEXTURE0+i)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src)
    }
    cacheKey=key
  }
  const vec=(k,x,y)=>gl.uniform2f(gl.getUniformLocation(program,k),x,y)
  vec('size',rect.width,rect.height);vec('origin',rect.x-area.x,rect.y-area.y);vec('scene',area.width,area.height)
  const angle=params.angle*Math.PI/180,follow=reduced.matches?0:params.follow/100
  const a=angle+follow*(pointer[0]*Math.sin(angle)-pointer[1]*Math.cos(angle))
  vec('lightDir',Math.cos(a),Math.sin(a))
  for(const k of ['bend','rim','shine','tint','adapt','night']){
    const value=k==='night'?Number(dark):params[k]/(['bend','rim'].includes(k)?1:100)
    gl.uniform1f(gl.getUniformLocation(program,k),value)
  }
  gl.drawArrays(gl.TRIANGLES,0,3)
  if(performance.now()<animatingUntil)refresh()
}
function refresh(){if(!frame)frame=requestAnimationFrame(draw)}
function attachGlass(el){
  panel=el
  if(!gl)return
  panel.prepend(lens)
  panel.classList.toggle('material',!original)
  const animate=()=>{animatingUntil=performance.now()+280;refresh()}
  panel.addEventListener('transitionrun',animate)
  animate()
}
function sync(){
  stage.style.setProperty('--fill',params.selection/100)
  localStorage.setItem('tf-glass',JSON.stringify(params))
  refresh()
}
function toggleOriginal(){
  if(!gl)return
  original=!original
  panel?.classList.toggle('material',!original)
  $('compare').textContent=original?'查看玻璃':'查看原版'
  if(!ui.session)void show()
  refresh()
}
$('compare').onclick=toggleOriginal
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
stage.addEventListener('pointermove',e=>{
  const r=stage.getBoundingClientRect()
  pointer=[2*(e.clientX-r.x)/r.width-1,2*(e.clientY-r.y)/r.height-1]
  if(params.follow&&!reduced.matches)refresh()
})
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
          if(original) toggleOriginal()
          if(!ui.session && !loop) void show()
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
$('reset').onclick=()=>{Object.assign(params,defaults);if(original)toggleOriginal();sync();controls();$('status').textContent='已重置材质';run()}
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
