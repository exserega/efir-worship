import { preferredEdition } from '../bible/edition'
import { useFeatures } from '../transport/features'
import { serverText, uiText } from '../i18n.ts'
import { displayVerse } from '../display/verseLayout'
import { ChapterLink } from '../bible/BibleSession'
import { Bible } from '../bible/Bible'
import { ArrowRight, AudioLines, Eye, Mic, Settings2, Square, X } from 'lucide-react'
import { useState } from 'react'
import type { Material, Verse } from '../protocol'
import { PassageStart, isPassage } from './PassageStart'
import { useVoice, type VoiceMatch } from './useVoice'
import { VoiceInputFields } from './VoiceInputSettings'
import { AutoSwitch } from '../presentation/AutoSwitch'
import type { NamedVerse } from './useNamedVerse'
import { evidenceLabel } from './evidence'
import { MeaningSearch } from './MeaningSearch'
import './voice-dock.css'
import { VerseDesigner, type DesignerProps } from './templates/VerseDesigner'

type Props = {
  designer: DesignerProps
  voice: ReturnType<typeof useVoice>
  named: NamedVerse
  visible: boolean
  current: Material | null
  prepared: Material | null
  enabled: boolean
  onPreview: (verse: Verse) => void
  onShow: (verse: Verse) => Promise<boolean>
  onCancel: () => void
}

function shortName(name: string) {
  if (name === 'Синодальный перевод') return uiText("Синодальный")
  if (name === 'НРП 2023') return uiText("НРП")
  return name.match(/\((ASV|BSB|WEBP)\)$/)?.[1] ?? name
}

function Microphone({ voice, designer }: Pick<Props, 'voice' | 'designer'>) {
  const [settings, configure] = useState(false)
  const { phase, silent, translations, translation, selectTranslation, error } = voice
  const last = voice.transcript.at(-1)
  const listening = phase === 'listening'
  const idle = phase === 'idle'
  return <>
    <div className="speech-tools">
      <div className="speech-source" data-listening={listening} data-silent={silent} title={voice.source || undefined}>
        {listening ? <AudioLines size={17}/> : <Mic size={16}/>}
        <span role="status">{idle ? (voice.language === 'en' ? uiText("Микрофон выключен · EN") : uiText("Микрофон выключен"))
          : silent ? uiText("Нет сигнала") : listening ? (voice.language === 'en' ? uiText("Слушаю EN") : uiText("Слушаю"))
          : phase === 'stopping' ? uiText("Останавливаем…") : voice.startup + '…'}</span>
      </div>
      {listening && <div className="speech-heard" title={last}>
        <span><bdi>{silent ? uiText("Проверьте вход и громкость") : last || (voice.language === 'en' ? 'John chapter three verse sixteen' : uiText("Назовите книгу, главу и стих"))}</bdi></span>
        {translation && <button type="button" title={uiText("Искать во всех переводах")}
          onClick={() => selectTranslation('')}>{shortName(translation)} <X size={12}/></button>}
      </div>}
      <button type="button" className="speech-toggle" disabled={phase === 'stopping'}
        aria-label={idle ? uiText("Включить микрофон") : uiText("Остановить микрофон")}
        title={idle ? uiText("Включить общий вход песен и Писания") : uiText("Остановить общий вход до следующего запуска")}
        onClick={() => idle ? void voice.start() : voice.stop()}>
        {!idle && <Square size={10} fill="currentColor"/>}
        {idle ? uiText("Включить") : phase === 'starting' ? uiText("Отмена") : uiText("Стоп")}
      </button>
      <VerseDesigner {...designer}/>
      <button type="button" className="speech-settings-toggle" aria-expanded={settings}
        aria-label={uiText("Настройки распознавания")} title={uiText("Звуковой вход и фильтр переводов")}
        onClick={() => configure(!settings)}><Settings2 size={17}/></button>
    </div>
    {settings && <div className="speech-settings">
      <VoiceInputFields voice={voice}/>
      {translations.length > 1 && <label>{uiText("Искать в")}
        <select value={translation} onChange={event => selectTranslation(event.target.value)}>
          <option value="">{uiText("Все переводы")}</option>
          {translations.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>}
      {listening && <p>{voice.source}{voice.level !== null && ' · ' + voice.level + uiText(" дБFS")}</p>}
    </div>}
    {error && <p role="alert" className="speech-error">{error}</p>}
    {!error && voice.notice && <p role="status" className="speech-error">{serverText(voice.notice)}</p>}
  </>
}

function DraftTranslations({ verses, selected, choose }: {
  verses: Verse[]
  selected: Verse
  choose: (verse: Verse) => void
}) {
  if (verses.length === 1) return <span className="speech-version">{shortName(selected.translation)}</span>
  return <div className="speech-versions" role="group" aria-label={uiText("Перевод для предпросмотра")}>
    {verses.map(verse => <button key={verse.translation} type="button" title={verse.translation}
      aria-label={uiText("В предпросмотр · ") + verse.translation} aria-pressed={verse.translation === selected.translation}
      onClick={() => choose(verse)}>{shortName(verse.translation)}</button>)}
  </div>
}

export function VoiceDock({ visible, current, prepared, enabled, onPreview, onShow, onCancel, designer, voice, named }: Props) {
  const features = useFeatures()
  const [pinned, setPinned] = useState<VoiceMatch>()
  const [handled, setHandled] = useState<VoiceMatch[]>()
  const [manual, setManual] = useState(false)
  const matches = manual || handled === voice.matches ? [] : voice.matches
  const last = voice.transcript.at(-1)
  const pending = prepared?.translation &&
    (prepared.reference !== current?.reference || prepared.text !== current?.text ||
      prepared.translation !== current?.translation)
    ? { parallel_text:prepared.parallel_text, parallel_translation:prepared.parallel_translation, reference: prepared.reference.split(' · ')[0], translation: prepared.translation, text: prepared.text } : null
  const available = matches.filter(match => match.reference !== current?.title ||
    (match.intent === 'translation' && match.verses.some(v => v.translation !== current?.translation)))
  const candidate = pending
    ? [pinned, ...matches].find(item => item?.reference === pending.reference &&
      item.verses.some(v => v.translation === pending.translation && v.text === pending.text))
    : available.find(item => item.verses.length > 0)
  const variants = candidate?.verses ?? (pending ? [pending] : [])
  const preferred = preferredEdition(voice.translation || current?.translation,
    voice.translations.length ? voice.translations : undefined, voice.language)
  const selected = pending ?? variants.find(v => v.translation === preferred) ?? variants[0]
  const remaining = available.filter(match => match !== candidate && (match.reference !== selected?.reference ||
    (match.intent === 'translation' && match.verses[0]?.translation !== selected?.translation)))

  function preview(verse: Verse, match?: VoiceMatch) {
    setPinned(match)
    onPreview(verse)
  }

  async function take(verse: Verse) {
    if (!await onShow(verse)) return
    if (candidate && matches.includes(candidate)) setHandled(voice.matches)
    setPinned(undefined)
  }

  return <section id="output-voice" hidden={!visible} aria-label={uiText("Голосовые подсказки")}>
    <Microphone voice={voice} designer={{...designer, verse:selected ?? designer.verse}}/>
    <AutoSwitch label={uiText("Показывать названный стих")} checked={named.on} onChange={named.set}
      title={uiText("Стих выходит на экран, когда проповедник ясно назвал книгу, главу и стих. Цитаты и пересказ остаются подсказкой.")}/>
    <Bible onSearching={setManual} onConfirm={pending && enabled ? () => void take(pending) : undefined} compact canImport={false} focus={false} onSelect={verse => preview(verse)}/>
    {selected && <div className="speech-draft">
      <header>
        <strong>{selected.reference}</strong>
        <ChapterLink verse={selected}/>
        <span className="speech-evidence" data-caution={['semantic', 'single', 'similar_name'].includes(candidate?.evidence ?? '') ||
          candidate?.quote_stats?.[selected.translation]?.exact === false}>
          {candidate ? evidenceLabel(candidate, selected.translation) : uiText("В предпросмотре")}
        </span>
        <DraftTranslations verses={variants} selected={selected} choose={verse => preview(verse, candidate)}/>
        <button type="button" className="speech-close" title={uiText("Убрать из подготовки")} aria-label={uiText("Убрать из подготовки")}
          onClick={() => {
            if (pending) onCancel()
            setPinned(undefined)
            if (!pending || (candidate && matches.includes(candidate))) setHandled(voice.matches)
          }}><X size={16}/></button>
      </header>
      {isPassage(selected) && <PassageStart key={selected.reference + selected.translation}
        verse={selected} onSelect={verse => {
          if (candidate && matches.includes(candidate)) setHandled(voice.matches)
          preview(verse)
        }}/>}
      <p className="speech-verse" tabIndex={0}>{displayVerse(selected).text}</p>
      <div className="speech-actions">
        <button type="button" className="speech-preview" aria-label={uiText("Предпросмотр на мониторе")}
          title={uiText("Предпросмотр на мониторе")} onClick={() => preview(selected, candidate)}><Eye size={19}/></button>
        <button key={selected.reference + selected.translation + selected.text} type="button" className="speech-publish"
          disabled={!enabled} onClick={() => void take(selected)}>{isPassage(selected) ? uiText("Показать отрывок") : uiText("Показать стих")} <ArrowRight size={19}/></button>
      </div>
    </div>}
    {features?.meaning !== false && !manual && voice.language === 'ru' && last && <MeaningSearch key={voice.translation} last={voice.isCommand ? '' : last} translation={voice.translation}
      preferred={selected?.translation ?? preferred} onPreview={preview}/>}
    {remaining.map(match => {
      const variant = match.verses.find(v => v.translation === selected?.translation) ?? match.verses[0]
      if (!variant) return <p key={match.reference} className="speech-error">
        {match.reference}{uiText(" · Текст недоступен в выбранном переводе.")}
      </p>
      return <button className="speech-other" type="button" key={match.reference}
        onClick={() => preview(variant, match)}>
        <strong>{match.reference}</strong><span>{evidenceLabel(match, variant.translation)}</span><Eye size={16}/>
      </button>
    })}
  </section>
}
