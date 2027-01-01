import { uiText } from '../i18n.ts'
import type { Command, State } from '../protocol'
import { api, json } from './http'

type Write = Extract<Command, { action: 'add' | 'edit' | 'save_deck' }>

// Если HTTP-ответ потерян, сервер мог уже записать слайд. Журнал проверяет весь пакет.
export class EditorWrite {
  private pending?: { key: string; request: RequestInit; revision: number; epoch: string }

  matches(command: Write) {
    return this.pending?.key === JSON.stringify(command)
  }

  async send(state: State, command: Write) {
    const { epoch, revision } = state
    if (this.pending && !this.matches(command)) {
      throw new Error(uiText("Предыдущая запись не подтверждена. Скопируйте правки и проверьте слайд в библиотеке."))
    }
    const attempt = this.pending ?? {
      key: JSON.stringify(command), epoch, revision,
      request: json({ ...command, id: crypto.randomUUID(), epoch, revision }),
    }
    let next: State
    try {
      next = await api<State>('/api/commands', attempt.request)
    } catch (error) {
      if (error instanceof TypeError || error instanceof SyntaxError) {
        this.pending = attempt
        throw new Error(uiText("Ответ не получен. Повторите сохранение без изменения текста или проверьте библиотеку."))
      }
      throw error
    }
    // При повторе журнал возвращает текущее состояние. Последний слайд уже может быть другим.
    if (attempt.epoch !== next.epoch || next.revision !== attempt.revision + 1) {
      this.pending = attempt
      throw new Error(uiText("Запись подтверждена, но материал уже изменился. Сверьте слайд в библиотеке."))
    }
    this.pending = undefined
    return next
  }
}
