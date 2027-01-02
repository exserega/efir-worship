import test from 'node:test'
import assert from 'node:assert/strict'
import { songRows } from '../frontend/src/presentation/editor/songHeading.ts'

// Все строки песен здесь придуманы. Заголовки взяты из того, как их обычно пишут в текстах и программах.
const kinds = text => songRows(text).map(row => row.kind).join()
const check = (kind, lines) => assert.deepEqual(lines.trim().split('\n').filter(line => kinds(line) !== kind), [])

test('обычные заголовки разделов не попадают на экран', () => check('heading', `
(Chorus)
(Verse 1)
[Verse 1: John]
{Chorus}
*Chorus*
- Chorus -
CHORUS
Chorus 1:
Verse #1
Verse No. 1
(Chorus x2)
[Chorus] x2
(Repeat Chorus)
Repeat Chorus (x2)
Chorus 1 & 2
Verses 1 and 2
Chorus 1a
Verse 2b
Verse IV
Verse One
VERSE TWO
Second Verse
Chorus again
Last time chorus
Chorus 3 times
Chorus twice
Double Chorus
Chorus - All
Chorus — Everyone
Guitar Solo
Instrumental Break
Instrumental (4x)
Post-Chorus
Bridge/Tag
Verse 1 – 4 bars
Turnaround
Vamp
(Припев)
(Припев):
...(куплет2)...
|| ПРЕД — ПРИПЕВ ||
//// [ПРИПЕВ] х2 — все вместе ////
//////{1КУПЛЕТ}...... тихо
>> Бридж №2 <<
П.Р.И.П.Е.В — громко
— Припев —
Припев, 2 раза
Припев - 2р
Припев тихо
Припев все
Припев повторяется
Повтор припева
Последний раз припев
Куплет №1
1. Куплет
Куплет первый
Куплет 1 - Солист
Женщины: Припев
Муж. Куплет 1
Пре-припев
Запев 1
Проигрыш:
Қайырма 2 рет
Қайырмасы:
1-шумақ
2-ші шумақ
Бірінші шумақ
Другий куплет
Заспів 1
Приспів (2)
Міст`))

test('строки песни со словами «мост», «хор» и «break» остаются строками', () => check('line', `
We break the jars of glass
(We break the jars of glass)
Break the silence of the fields
Breakthrough
Daybreak over the harbour
The bridge is silver
Be a bridge across the fog
You’re the bridge between two rivers
Bridge over the quiet canal
Chorus of lanterns in the rain
Join the chorus of the sparrows
A verse of fog
Every verse a lantern lights
One more verse
Ending all the winter
A new beginning, not an ending
Refrain from thunder
Tag along with the sparrows
Solo no more
Link by link
Repeat the sound of the bells
One two three
Again and again
Lantern: break the fog
Silver — never ending
Хор фонарей поёт
Поёт весь хор
Мост над тихим каналом
Ты — мост к берегу
Это мост
Переход через поле
Открытие весны
Вступление в рассвет
Окончание дождя
Запев синиц
Эхо в горах
Первый и последний
Все вместе
Снова и снова
Строка за строкой
Каждый куплет о рассвете
Бір шумақ жыр
Міст над річкою`))

test('слова после двоеточия и тире с названием раздела остаются на экране', () => {
  const rows = (text, name, lyric) => assert.deepEqual(songRows(text), [{kind:'heading',name},{kind:'line',text:lyric}], text)
  rows('Chorus: Lanterns in the rain', 'Chorus', 'Lanterns in the rain')
  rows('Припев: Тихий фонарь, свети', 'Припев', 'Тихий фонарь, свети')
  rows('Куплет 1 - Туман над рекой', 'Куплет 1', 'Туман над рекой')
  rows('Verse 2 — Silver fog', 'Verse 2', 'Silver fog')
})
