import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import ts from '../frontend/node_modules/typescript/lib/typescript.js'
import * as desk from '../frontend/src/i18n.ts'

// Load the editor without CSS. A line occupies one em in the test frame.
registerHooks({resolve(name, context, next) {
  if (name.startsWith('@fontsource')) return next('data:text/javascript,',context)
  if (name === './textFit' || name === '../editor/textFit')
    return next('data:text/javascript,export function fitText(box,text){return {...box,height:box.size*text.split("\\n").length}}',context)
  return next(name.startsWith('.') && !/\.(ts|json)$/.test(name) ? name+'.ts' : name,context)
}})
const { layoutEntries } = await import('../frontend/src/presentation/catalog/layout.ts')
const { insertAfter } = await import('../frontend/src/presentation/editor/songEdit.ts')
const check = await import('../frontend/src/presentation/editor/songCheck.ts')
const { inspect } = await import('../frontend/src/presentation/care/songCare.ts')

globalThis.window = {}
globalThis.location = {search:'?lang=en'}
const english = await import('../frontend/src/i18n.ts?english')
delete globalThis.location
delete globalThis.window

// Exercise the first render and event handlers without mounting child components.
function renderModule(path, imports = {}) {
  const source = readFileSync(new URL('../frontend/src/'+path,import.meta.url),'utf8')
  const {outputText} = ts.transpileModule(source,{fileName:path, compilerOptions:{
    target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX,
  }})
  const element = (type,props)=>({type,props})
  const modules = {
    'react/jsx-runtime':{jsx:element,jsxs:element},
    react:{useState:v=>[typeof v==='function'?v():v],useRef:current=>({current}),useEffect(){},useLayoutEffect(){},useMemo:f=>f()},
    '../i18n.ts':desk,'../../i18n.ts':desk,...imports,
  }
  const exports = {}
  new Function('exports','require',outputText)(exports,name=>modules[name]??{})
  return exports
}

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes)
  return node?.props ? [node.props,...nodes(node.props.children)] : []
}

test('a new tab cannot turn the audience back on in the same server run', async t => {
  const storage = () => {
    const values = new Map()
    return { getItem:key=>values.get(key) ?? null, setItem:(key,value)=>values.set(key,value) }
  }
  t.after(() => { delete globalThis.sessionStorage; delete globalThis.localStorage })
  globalThis.localStorage = storage()
  const commands = []
  async function openTab(epoch) {
    globalThis.sessionStorage = storage()
    const refs = []
    let index, step = 0
    const { useStartup } = renderModule('presentation/useStartup.ts', {
      react:{
        useEffect:effect=>effect(),
        useRef:current=>refs[index++] ??= {current},
        useState:()=>[step,value=>{step=value}],
      },
    })
    const state = {epoch,preferences:{startup_audience:true}}
    for (const snapshot of [null,state,state,state]) {
      index = 0
      useStartup(snapshot,true,false,undefined,{active:false},async cmd=>commands.push(cmd.surface))
      await Promise.resolve()
    }
  }
  await openTab('first')
  await openTab('first')
  assert.deepEqual(commands,['audience'])
  await openTab('second')
  assert.deepEqual(commands,['audience','audience'])
})

test('HTTP errors preserve details and distinguish server errors from bad input', async t => {
  const original = globalThis.fetch
  t.after(()=>{globalThis.fetch = original})
  const { api } = renderModule('transport/http.ts', {'../i18n.ts':english})
  for (const [status,body,message] of [
    [500,'Internal Server Error','The server could not carry out the command. Try again.'],
    [503,'{"detail":"  "}','The server could not carry out the command. Try again.'],
    [507,'{"detail":"На диске нет места. Освободите место и повторите команду."}','The disk is full. Free some space and repeat the command.'],
    [422,'{"detail":[]}','Could not process the request. Check the data you entered.'],
  ]) {
    globalThis.fetch = async ()=>new Response(body,{status})
    await assert.rejects(api('/api/commands'),{message})
  }
})

const lines = n=>Array(n).fill('Glass bells').join('\n')
test('catalog sizes the shown slides together and skipped ones separately', async t=>{
  t.after(()=>{delete globalThis.document})
  globalThis.document = {fonts:{load:async()=>[]}}
  const frames = [2,13,20,39].map((n,i)=>({text:lines(n),disabled:i>=2}))
  const [result] = await layoutEntries([{frames}])
  assert.deepEqual(result.frames.map(f=>f.primary.size),[72,72,44,24])
})

test('preview, insertion and language variants use the fitted credit', async t=>{
  const { SongDialog } = renderModule('presentation/editor/SongDialog.tsx',{
    './songBreaks':await import('../frontend/src/presentation/editor/songBreaks.ts'),
    './songTemplate':await import('../frontend/src/presentation/editor/songTemplate.ts'),
    './songCheck':check,
  })
  let added
  const restored = {input:'Verse\nBlue fog\n\nCCLI Song # 33\n'+lines(18)}
  const view = nodes(SongDialog({slides:[{text:'',kind:'song',title:''}],index:0,fresh:true,restored,apply:v=>added=v}))
  const credit = view.find(p=>p.credit).credit
  view.find(p=>p.className==='button primary').onClick()
  assert.ok(credit.style.composition.primary.height<=1080)
  assert.deepEqual(added.at(-1).style,credit.style)
  assert.equal(added.at(-1).disabled,true)
  t.after(()=>{delete globalThis.document})
  globalThis.document = {fonts:{load:async()=>[]}}
  const {rowsFrom} = await import('../frontend/src/presentation/languages/draft.ts')
  const {languageSlides} = await import('../frontend/src/presentation/languages/layout.ts')
  const phrases = rowsFrom(added).map(r=>r.phrase)
  const result = await languageSlides({phrases},'Fog',added)
  assert.ok(result.at(-1).disabled)
  assert.equal(result[0].style.composition.primary.size,76)
})

const credits = {id:'skip',kind:'song',title:'Notes',section:'Credits',disabled:true,text:lines(7)}
test('insert after skipped slides continues the nearest shown section',()=>{
  const shown = {...credits,disabled:false,id:'a',section:'Chorus'}
  const {slides} = insertAfter([shown,{...credits,id:'b'},credits],2)
  assert.ok(!slides[3].disabled)
  assert.equal(slides[3].section,'Chorus')
})
test('long slide fix leaves credits intact even when lyrics need splitting',()=>{
  const song = [{...credits,id:'long',disabled:false},credits]
  const issue = check.checkSong(song,s=>s).find(i=>i.kind==='long')
  assert.deepEqual(issue.slides,['long'])
  assert.deepEqual(issue.fix(song).filter(s=>s.disabled),[credits])
})
test('the song check says nothing about a skipped credits slide',()=>{
  const text = 'Example  Writer ,\nCCLI Song # 42.\n'+lines(7)
  const song = [{...credits,disabled:false,section:'Verse 1',text:'Glass bells'},{...credits,section:'CREDITS',text}]
  assert.deepEqual(check.checkSong(song,s=>s),[])
  assert.notDeepEqual(check.checkSong(song.map(s=>({...s,disabled:false})),s=>s),[])
})
test('skipped slides are excluded from missing translations',()=>{
  const pair = {section:'Verse',text:'Light',languages:{phrase:{original:'en',texts:{en:'Light',ru:'Свет'}}}}
  const review = inspect({numbers:[1,2,3],deck:{slides:[pair,pair,credits]}})
  let step
  do step=review.next(); while (!step.done)
  assert.ok(!step.value.findings.some(f=>f.kind==='translation'))
})

test('Hollow has its own tile, settings heading and controls',()=>{
  const {defaults} = renderModule('presentation/editor/Effects.tsx')
  const {EffectGallery} = renderModule('presentation/editor/EffectGallery.tsx',{
    '../../i18n.ts':english,'./Effects':{defaults},'../../display/effectStyle':{effectStyle:()=>({})},
  })
  const view = nodes(EffectGallery({value:{...defaults,accent:{kind:'hollow',amount:50}}}))
  assert.equal(view.filter(p=>p['aria-label']==='Outline').length,1)
  assert.equal(view.find(p=>p['data-current'])['aria-label'],'Hollow')
  assert.ok(view.some(p=>p.children==='Hollow'))
  assert.ok(view.some(p=>p.effect==='Hollow'))
})

test('Scripture Assistant translates voice notices without changing the edition name',()=>{
  const {ScriptureAssistant} = renderModule('scripture/ScriptureAssistant.tsx',{
    '../i18n.ts':english, '../bible/edition':{preferredEdition:()=>''}, './usePresenter':{usePresenter:()=>({})},
    './useVoice':{useVoice:()=>({matches:[],translations:[],transcript:[],notice:'Перевод «Янтарь» не установлен.'})},
  })
  const status = nodes(ScriptureAssistant()).find(p=>p.role==='status')
  assert.equal(status.children,'The “Янтарь” translation is not installed.')
})

test('Tab enters a segmented group even if the current option is disabled',()=>{
  const { Segmented } = renderModule('settings/ui/controls.tsx')
  const options = [{value:'a',disabled:true},{value:'b'},{value:'c'}]
  const buttons = nodes(Segmented({options,value:'a'})).filter(p=>p.role==='radio')
  assert.deepEqual(buttons.map(p=>p.tabIndex),[-1,0,-1])
})
test('a starter layout is a draft',()=>{
  const { StageStudio } = renderModule('stage/StageStudio.tsx',{
    '../presentation/serviceGuard':{useProtected:()=>false},
    './layout':{starter:name=>({name,blocks:[{}]})},'./types':{sources:{}},
  })
  const view = nodes(StageStudio({templates:[],content:{},enabled:true}))
  assert.equal(view.find(p=>p.role==='status').children,'Черновик')
})
test('deleting the last unavailable NDI source opens a phone draft',()=>{
  let next
  const draft = {kind:'ndi',id:'1',address:''}
  const editor = {draft,stored:draft,inputs:[draft],connections:new Set(),available:()=>false,
    missing:true,senders:[],change:value=>next=value,remove:done=>done()}
  const {Inputs} = renderModule('live/Inputs.tsx',{'./useInputEditor':{useInputEditor:()=>editor,blank:kind=>({kind})}})
  nodes(Inputs({})).find(p=>p['aria-label']==='Удалить источник').onClick()
  assert.equal(next.kind,'phone')
})

test('подсветка сохраняет знаки внутри слов и находит отдельные части',async()=>{
  const { Highlight } = renderModule('presentation/catalog/Highlight.tsx',{
    './songMatches':await import('../frontend/src/presentation/catalog/songMatches.ts'),
  })
  const marked = (text,query) => {
    const children = Highlight({text,query}).props.children
    return [children].flat(Infinity).filter(child=>child.type==='mark').map(child=>child.props.children)
  }
  for (const query of ['dont turn',"don't turn",'don t turn'])
    assert.deepEqual(marked('Don’t turn the copper dial',query),['Don’t turn'])
  assert.deepEqual(marked('10,000 clocks turn', '10000'),['10,000'])
  for (const spelling of ["God's",'Godʼs','God’s'])
    assert.deepEqual(marked(spelling+' love for clocks','god love'),['God','love'])
  assert.deepEqual(marked("We’re counting 10,000 gears",'10000 were'),['We’re','10,000'])
})

test('русские подписи нумерованных и следующих за припевом куплетов',async()=>{
  const {prepareEntry} = await import('../frontend/src/presentation/catalog/search.ts')
  const text = '1.\nХрупкий мостик из бумаги\nПрипев\nМелом нарисован снег\n2.\nДва бумажных берега\nПрипев\n\nМостик поднял паруса'
  const {frames} = prepareEntry({id:'',title:'Мостик',text})
  assert.deepEqual(frames.map(f=>f.section),['Куплет 1','Припев','Куплет 2','Припев','Куплет 3'])
})

for (const [lang,locale,point] of [['en',english,'.'],['ru',desk,',']]) {
  test('дробная часть размера и частоты кадров · '+lang,()=>{
    const imports = {'../i18n.ts':locale}
    const {formatBytes} = renderModule('transport/data.ts',imports)
    assert.equal(formatBytes(1536),'1'+point+'5 '+locale.uiText('КБ'))
    assert.equal(formatBytes(1024),'1'+point+'0 '+locale.uiText('КБ'))
    const {FileInfo} = renderModule('media/FileInfo.tsx',imports)
    const view = FileInfo({file:{kind:'video',size:1572864,content_type:'video/mp4'},
      options:{duration:7},details:{fps:29.97}})
    const values = nodes(view).flatMap(p=>p.children).filter(v=>typeof v==='string')
    assert.ok(values.some(v=>v.startsWith('29'+point+'97')))
    assert.ok(values.includes('1'+point+'50'))
  })
}
