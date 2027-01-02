import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogIndex, findSongs, matchRange } from '../frontend/src/presentation/catalog/songMatches.ts'
import { findLists, normalized } from '../frontend/src/presentation/catalog/search.ts'
import { foundSlide } from '../frontend/src/presentation/find/foundSlide.ts'

const lines = [
  'Love the folded corners walking past the gate',
  "I'm not alone inside the clock museum",
  'Don’t be afraid of ticking boots',
  'You‘re the light on my enamel badge',
  'Godʼs love is wider than the painted wall',
  "I'll follow where the brass hands point",
  'It’s a new day in the pendulum shop',
  'We’re walking on a ribbon of gears',
  '10,000 lanterns on a pocket watch',
]
const slides = lines.map((text,i)=>({text,id:String(i)}))
const index = catalogIndex({local:[{id:'one',title:'Brass boots',text:lines.join('\n')}]},'local')

for (const [query,i] of [
  ['im not alone',1],["I'm not alone",1],['i m not',1],['dont be afraid',2],['don t be',2],
  ['youre the light',3],['gods love is wider',4],['god love',4],['ill follow where',5],
  ['its a new day',6],['we re walking',7],['10000 lanterns',8],['10 000 lanterns',8],['000 lanterns',8],
]) test('строка и слайд · '+query,()=>{
  const [hit] = findSongs(index,query)
  assert.ok(hit,query)
  assert.equal(hit.sample,lines[i])
  assert.equal(foundSlide(slides,{kind:'song',...hit},query),String(i))
})

// Так апостроф выглядит в текстах из интернета и после неудачной перекодировки.
for (const sign of ['`','´','′','＇','?','\ufffd','"',' ',"' "]) {
  const text = 'I don'+sign+'t fear the brass hands'
  test('апостроф в песне · '+JSON.stringify(sign),()=>{
    const found = [{text:'Copper moon',id:'0'},{text,id:'1'}]
    const data = catalogIndex({local:[
      {id:'far',title:'Harbour',text:'I don’t mind\nfear the brass hands'},
      {id:'near',title:'Evening',text:found.map(s=>s.text).join('\n')},
    ]},'local')
    for (const query of ["don't fear the brass",'don’t fear the brass']) {
      const [hit] = findSongs(data,query)
      assert.equal(hit?.song.id,'near')
      assert.equal(hit.rank,3)
      assert.equal(text.slice(...matchRange(text,query)),'don'+sign+'t fear the brass')
      assert.equal(foundSlide(found,{kind:'song',...hit},query),'1')
    }
  })
}
for (const [text,query] of [["Ім`я на воротах","ім'я на"],['Ім"я на воротах','ім’я на'],['10.000 lanterns glow','10,000 lanterns'],
  ["10'000 lanterns glow",'10 000 lanterns'],['10, 000 lanterns glow','10,000 lanterns'],["Rock 'n' roll along","rock'n'roll"]])
  test('другая запись · '+text,()=>{
    const data = catalogIndex({local:[{id:'one',title:'Brass boots',text:'Copper moon\n'+text}]},'local')
    const [hit] = findSongs(data,query)
    assert.equal(hit?.rank,3)
    assert.equal(hit.sample,text)
    assert.equal(foundSlide([{text:'Copper moon',id:'0'},{text,id:'1'}],{kind:'song',...hit},query),'1')
  })

test('название с разделителем тысяч открывается с начала',()=>{
  for (const separator of [',',' ','\u00a0','\u202f']) {
    const title = '10'+separator+'000 lanterns'
    const data = catalogIndex({local:[{id:'two',title,text:lines.join('\n')}]},'local')
    const [hit] = findSongs(data,'10000 lanterns')
    assert.equal(hit?.rank,0)
    assert.equal(hit.sample,'')
    assert.equal(foundSlide(slides,{kind:'song',...hit},'10000 lanterns'),undefined)
  }
})

test('границы совпадения в исходном тексте',()=>{
  for (const [text,query,expected] of [
    [lines[1],'im not',"I'm not"],[lines[2],"don't be",'Don’t be'],[lines[2],'don','Don'],
    [lines[2],'t be','t be'],[lines[4],'love is','love is'],[lines[7],'we re','We’re'],
    [lines[8],'1000','10,00'],[lines[8],'000 lan','000 lan'],['His 1,000,000 gears','1000000','1,000,000'],
    ['Дальний звóн\nWe’re winding','were','We’re'],['Ча́сы в тумане','в тумане','в тумане'],
  ]) {
    const range = matchRange(text,query)
    assert.ok(range,query)
    assert.equal(text.slice(...range),expected,query)
  }
})

test('поиск вне песен сохраняет разделители и даты',()=>{
  assert.equal(normalized("Clock's 10,000 / 2026-11-01"),'clock s 10 000 2026 11 01')
  const lists = [{title:"Clock's hands",events:[],items:[],archived:false}]
  assert.deepEqual(findLists(lists,'clock s hands',false,new Map()),lists)
})

test('разные языки и опечатка',()=>{
  const text = "This clock's hand\nРыжий пoезд ждёт"
  const data = catalogIndex({local:[{id:'three',title:'Карта',text}]},'local')
  assert.equal(findSongs(data,'поезд ждет')[0].rank,3)
  assert.equal(findSongs(index,'pendlum shop')[0].rank,5)
})
