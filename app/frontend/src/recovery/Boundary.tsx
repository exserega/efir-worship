import { Component, type ReactNode } from 'react'

interface Props {
  // Новое значение даёт области ещё одну попытку.
  resetKey?: string | number
  fallback: (retry: () => void) => ReactNode
  children: ReactNode
}

/** Ошибка отрисовки остаётся внутри области и не убирает соседние. */
export class Boundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  componentDidUpdate(before: Props, previous: { failed: boolean }) {
    if (this.state.failed && previous.failed && before.resetKey !== this.props.resetKey) this.retry()
  }

  retry = () => this.setState({ failed: false })

  render() { return this.state.failed ? this.props.fallback(this.retry) : this.props.children }
}
