import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDifference, transferFormat } from '../frontend/src/presentation/editor/formatDifference.ts'

const base = {
  font:'Arial', size:76, color:'#ffffff', align:'center', vertical:'top', line_height:1.15, tracking:0,
}
const slide = (id, ...blocks) => ({id, kind:'song', blocks:blocks.map(box => ({...base,...box}))})
const source = slide('verse', {italic:true})

function compare(first, other, target = 0) {
  return formatDifference(first, [first,other], target)
}

test('Курсив переносится без кегля и цвета слов', () => {
  const other = slide('chorus', {color:'#FFFFFF',bold:false,caps:false,underline:false,strike:false,opacity:100,
    runs:[{start:0,end:4,color:'#aa2233',size:66}]})
  const {first,differences} = compare(source,other)
  assert.deepEqual(differences,['italic'])
  assert.deepEqual(transferFormat(first,differences,{properties:{}}), {properties:{italic:true}})
  assert.deepEqual(transferFormat(first,[],{properties:{}}), {properties:{}})
  assert.deepEqual(transferFormat(first,differences,{properties:{italic:false}}), {properties:{italic:false}})
})

test('Выключенные эффекты не зависят от сохранённых настроек', () => {
  const off = {enabled:false,color:'#000000',amount:20}
  const first = slide('one', {effects:{outline:off,shadow:off}})
  const second = slide('two', {effects:{outline:{...off,color:'#ffffff',amount:65}}})
  assert.deepEqual(compare(first,second).differences,[])
  second.blocks[0].effects.outline.enabled = true
  const result = compare(first,second)
  assert.deepEqual(result.differences,['outline'])
  assert.deepEqual(transferFormat(result.first,result.differences,{properties:{}}),
    {properties:{},outline:{enabled:false}})
})

test('Тень сравнивается целиком, явная правка меняет только выбранное поле', () => {
  const shadow = {enabled:true,color:'#214365',amount:50,blur:45,angle:10}
  const a = slide('one', {effects:{shadow}})
  const b = slide('two', {effects:{shadow:{...shadow,angle:40}}})
  const {first,differences} = compare(a,b)
  assert.deepEqual(differences,['shadow'])
  assert.deepEqual(transferFormat(first,differences,{properties:{},shadow:{amount:70}}),
    {properties:{},shadow:{...shadow,amount:70}})
})

test('Допуск кегля и интервалов включает границу 0,01', () => {
  const a = slide('one', {})
  assert.deepEqual(compare(a,slide('two', {size:76.01,line_height:1.159})).differences,[])
  assert.deepEqual(compare(a,slide('two', {size:76.011})).differences,['size'])
})

test('Скрытый, отсутствующий и соседний блоки не участвуют в сравнении', () => {
  const first = slide('one', {}, {italic:true})
  const hidden = slide('two', {bold:true}, {hidden:true})
  const missing = slide('three', {})
  const result = formatDifference(first,[first,hidden,missing],1)
  assert.equal(result.count,1)
  assert.deepEqual(result.differences,[])
  assert.deepEqual(compare(first,hidden,-1).differences,['bold'])
})

test('Все блоки получают только общие свойства видимых блоков образца', () => {
  const a = slide('one', {italic:true}, {italic:true,size:90}, {hidden:true})
  const b = slide('two', {italic:true}, {size:56}, {bold:true})
  const {first,common,differences} = compare(a,b,-1)
  assert.deepEqual(differences,['italic'])
  assert.ok(!common.includes('size'))
  const edits = transferFormat(first,common,{properties:{font:'Lora'}})
  assert.deepEqual(edits.properties, {font:'Lora',color:'#ffffff',bold:false,italic:true,caps:false,
    underline:false,strike:false,opacity:100,line_height:1.15,tracking:0,align:'center',vertical:'top'})
  for (const key of ['outline','shadow','background']) assert.deepEqual(edits[key],{enabled:false})
})

test('Для всех блоков допуск проверяется по соответствующему номеру', () => {
  const a = slide('one', {size:76}, {size:76.009})
  const b = slide('two', {size:76}, {size:76.015})
  assert.deepEqual(compare(a,b,-1).differences,[])
  assert.deepEqual(compare(a,slide('three', {}, {size:75.993}),-1).differences,['size'])
})

test('Один слайд не даёт отличий, для плейлиста доступен весь вид', () => {
  const {count,common,differences} = formatDifference(source,[source],0)
  assert.equal(count,1)
  assert.equal(common.length,16)
  assert.deepEqual(differences,[])
})

test('Писание не меняет количество и список отличий', () => {
  const scripture = {...slide('reading', {bold:true}),kind:'scripture'}
  const result = formatDifference(source,[source,scripture,slide('chorus', {italic:true})],0)
  assert.equal(result.count,2)
  assert.deepEqual(result.differences,[])
})
