import { uiText } from '../i18n.ts'
import { useEffect } from 'react'
import { KeyCap } from '../presentation/KeyCap'
import {
  chooseShowKey, keyName, keyRefusal, pickShowKey, refuseShowKey, resetShowKeys, showCommands, stopPicking, usualKeys,
  useShowKeyChoice,
} from '../presentation/showKeyChoice'
import { stageHost } from '../presentation/StageMonitors'
import { Group, Kbd, Row } from './ui'

const patience = 10_000

// Ждёт одно нажатие. Клавиши со значками в Windows-пульте передаёт само окно, см. useSystemKeys.
function useKeyPress(waiting: boolean) {
  useEffect(() => {
    if (!waiting) return
    function handle(event: KeyboardEvent) {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.repeat) return
      if (event.key === 'Escape') { stopPicking(); return }
      const refusal = keyRefusal(event)
      if (refusal) refuseShowKey(refusal)
      else if (refusal === '') chooseShowKey(event.key)
    }
    const leave = () => stopPicking()
    const timer = setTimeout(() => stopPicking(
      uiText("Нажатие не пришло. Возможно, эта клавиша без Fn ничего не сообщает Windows. Попробуйте другую.")), patience)
    window.addEventListener('keydown', handle, true)
    window.addEventListener('blur', leave)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', handle, true)
      window.removeEventListener('blur', leave)
    }
  }, [waiting])
  useEffect(() => () => stopPicking(), [])
}

export function ShowKeySettings() {
  const { keys, picking, note } = useShowKeyChoice()
  useKeyPress(!!picking)
  const usual = keys.next === usualKeys.next && keys.previous === usualKeys.previous
  const reach = stageHost ? uiText("Работает и в других программах, пока включены экраны") : uiText("Работает, пока открыта страница пульта")
  return <Group title={uiText("Клавиши показа")} aside={!usual &&
    <button type="button" className="pref-ghost pref-ghost-text pref-key-reset" onClick={resetShowKeys}>{uiText("Вернуть F9 и F8")}</button>}>
    {(['next', 'previous'] as const).map(direction => {
      const waiting = picking === direction
      const own = note?.direction === direction ? note : undefined
      return <Row key={direction} id={`keys.${direction}`} warn={own?.warn}
        detail={<span role="status">{own?.text ?? (waiting ? uiText("Нажмите нужную клавишу так, как удобно. Esc — отмена") : reach)}</span>}>
        {waiting ? <span className="pref-key-wait">{uiText("Жду нажатия…")}</span>
          : <span className="pref-key" title={keyName(keys[direction])}><Kbd><KeyCap name={keys[direction]}/></Kbd>
            {keyName(keys[direction]) !== keys[direction] && keyName(keys[direction])}</span>}
        <button type="button" aria-label={(waiting ? uiText("Отменить назначение · ") : uiText("Назначить клавишу · ")) + showCommands[direction]}
          onClick={() => waiting ? stopPicking() : pickShowKey(direction)}>{waiting ? uiText("Отмена") : uiText("Назначить")}</button>
      </Row>
    })}
  </Group>
}
