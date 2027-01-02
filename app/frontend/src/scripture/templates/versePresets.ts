import { uiText } from '../../i18n.ts'
import type { Surface, TextBox, TextEffects, VerseTemplate } from '../../protocol'
import { fromLegacy } from '../../display/verseLayout'
import { frameHeight } from '../../display/audienceShape'
import { separate } from './blocks'

export const center: VerseTemplate = {
  x:5, y:10, width:90, height:80, font:'Montserrat', size:80, bold:false, align:'center', vertical:'center',
  color:'#ffffff', background:'#10151d', opacity:90, reference:'below', reference_size:44,
  reference_color:'#f5d599', show_translation:true,
}
export const presets = {
  audience: separate({...center, vertical:'top',show_translation:false}, true),
  stage: {...center, size:96, bold:true, reference:'above', background:'#000000', opacity:100},
  obs: {...center, y:58, height:36, size:56, reference_size:34, align:'left', opacity:84},
} satisfies Record<Surface, VerseTemplate>

type Region = [left:number,top:number,width:number,height:number]
type TypeStyle = Pick<TextBox,'size'|'font'> & Partial<TextBox>
type Field = [region:Region, style:TypeStyle, token?:string]

function ink(outline = 18): TextEffects {
  return {
    outline:{enabled:!!outline,color:'#101216',amount:outline || 18},
    shadow:{enabled:true,color:'#050609',amount:52,blur:56},
    background:{enabled:false,color:'#101216',amount:76},
  }
}

// Области заданы в процентах, кегль и трекинг — при ширине кадра 1920.
// Каждый элемент остаётся редактируемым полем перевода, включая составной адрес.
export function versePresets(surface:Surface):Record<string,VerseTemplate> {
  const height = frameHeight(surface)
  function field([[x,y,w,h],style]:Field, solid:boolean):TextBox {
    return {x:x*19.2,y:y*height/100,width:w*19.2,height:h*height/100,
      sizing:'wrap',color:'#ffffff',vertical:'center',align:'center',line_height:1.14,
      bold:false,caps:false,tracking:0,balanced:true,effects:solid ? undefined : ink(),...style}
  }
  function theme(body:Field,labels:Field[],background?:string):VerseTemplate {
    const primary = field(body,!!background)
    const additional = labels.map(label => ({...field(label,!!background),text:label[2] ?? '{{адрес}}'}))
    return {...center,show_translation:false,background_enabled:!!background,
      background:background ?? '#000000',opacity:100,composition:{width:1920,height,primary,additional}}
  }

  const classic = {...presets.audience,background_enabled:false,background:'#000000',opacity:100}
  const layout = fromLegacy(classic,surface)
  layout.primary = {...layout.primary,balanced:true,effects:ink()}
  layout.additional[0] = {...layout.additional[0],font:'Golos Text',size:50,tracking:4,caps:true,effects:ink()}
  return {
    [uiText("Адрес сверху")]:{...classic,composition:layout},
    [uiText("Книга")]:theme(
      [[9,7,82,61],{font:'Lora',size:92,italic:true,align:'left',vertical:'bottom',color:'#fff9eb',line_height:1.21}],
      [[[9,72,82,17],{font:'Manrope',size:45,bold:true,caps:true,tracking:6,color:'#f6ce88',align:'left'}]]),
    [uiText("Глава и стих")]:theme(
      [[34,9,60,82],{font:'Golos Text',size:78,align:'left',line_height:1.19}],
      [
        [[4,13,26,30],{font:'Oswald',size:50,caps:true,tracking:4,vertical:'bottom'},'{{книга}}'],
        [[4,44,26,40],{font:'Oswald',size:126,bold:true,color:'#96e8db',vertical:'top'},'{{глава и стих}}'],
      ]),
    [uiText("Нижняя треть")]:theme(
      [[6,59,88,33],{font:'Golos Text',size:65,bold:true,vertical:'top',align:'left',effects:ink(45)}],
      [[[6,46,88,12],{font:'Montserrat',size:42,bold:true,caps:true,tracking:3,color:'#ffe29b',align:'left',effects:ink(40)}]]),
    [uiText("Крупно")]:theme(
      [[5,6,90,69],{font:'Roboto Condensed',size:132,bold:true,caps:true,line_height:1.05,effects:ink(31)}],
      [[[7,78,86,15],{font:'PT Serif',size:56,italic:true,color:'#f8d2b7'}]]),
    [uiText("Адрес снизу")]:theme(
      [[7,6,86,62],{font:'PT Serif',size:99,vertical:'bottom',line_height:1.17}],
      [[[10,70,80,23],{font:'Caveat',size:86,bold:true,color:'#abdcff',align:'right',effects:ink(12)}]]),
    [uiText("Две колонки")]:theme(
      [[5,10,61,80],{font:'Bitter',size:86,align:'right'}],
      [[[70,10,26,80],{font:'Sofia Sans Extra Condensed',size:84,bold:true,caps:true,align:'left',color:'#ffd478'}]]),
    [uiText("По центру")]:theme(
      [[7,21,86,56],{font:'Noto Serif Display',size:94,bold:true,line_height:1.2}],
      [
        [[6,5,88,14],{font:'Manrope',size:50,bold:true,caps:true,tracking:6,color:'#d6c0ff'}],
        [[6,80,88,13],{font:'Manrope',size:35,tracking:2,color:'#ece2ff'},'{{перевод}}'],
      ]),
    [uiText("Рукопись")]:theme(
      [[8,22,84,71],{font:'Caveat',size:116,bold:true,align:'left',vertical:'top',line_height:1.12}],
      [[[8,6,84,14],{font:'Montserrat',size:47,bold:true,align:'left',color:'#f0ca89',tracking:2}]]),
    [uiText("Контур")]:theme(
      [[6,20,88,73],{font:'Onest',size:95,bold:true,align:'right',vertical:'top',effects:ink(76)}],
      [[[6,5,88,14],{font:'Oswald',size:58,caps:true,tracking:3,align:'right',color:'#fff1ad',effects:ink(72)}]]),
    [uiText("Пергамент")]:theme(
      [[10,24,80,67],{font:'PT Serif',size:90,color:'#30271e',vertical:'top',line_height:1.22}],
      [[[8,6,84,16],{font:'Lora',size:52,italic:true,bold:true,color:'#873c29'}]],'#f4ecdc'),
    [uiText("Сумерки")]:theme(
      [[8,9,84,63],{font:'Manrope',size:91,bold:true,align:'left',vertical:'bottom',color:'#f1f6ff'}],
      [[[8,74,84,18],{font:'Golos Text',size:54,tracking:3,align:'left',color:'#97caf8'}]],'#101e35'),
  }
}

export function initialTheme(surface:Surface) {
  const name = {audience:uiText("Адрес сверху"),stage:uiText("Крупно"),obs:uiText("Нижняя треть")}[surface]
  return versePresets(surface)[name]
}
