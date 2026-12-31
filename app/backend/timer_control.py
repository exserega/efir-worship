"""Управление общим отсчётом и его снимками на назначенных выходах."""

from datetime import datetime, timedelta

from backend.show_clock import wall_shift_ms
from backend.domain import AdjustTimer, RouteTimer, SaveTimer, SetTimerRemaining, State, TimerControl
from backend.show_layers import ShowTimer, TimerStyle
from backend.stage_control import InvalidCommand, all_outputs, set_timer


LATE_START = timedelta(hours=1)


def edit_timer(state: State, command: AdjustTimer | RouteTimer | SaveTimer | SetTimerRemaining | TimerControl, now_ms: int):
    action = command.action
    if action == "route_timer":
        if command.follow_audience and (command.surface != "stage" or command.timer_id):
            raise InvalidCommand("Повторять таймер зала можно только на сцене без отдельного таймера")
        timer = next((item for item in state.timers if item.id == command.timer_id), None)
        if command.timer_id and timer is None:
            raise InvalidCommand("Таймер отсутствует")
        if command.follow_audience:
            timer = state.program.layers.timers.get("audience")
        surfaces = [command.surface]
        if command.surface == "stage":
            for output in (state.program, state.outputs["stage"]):
                output.layers.follow_audience_timer = command.follow_audience
        elif command.surface == "audience" and state.program.layers.follow_audience_timer:
            surfaces.append("stage")
        if command.surface == "audience":
            for screen in state.stages:
                if screen.output.layers.follow_audience_timer:
                    set_timer(screen.output.layers, timer, True)
        for surface in surfaces:
            for output in (state.program, state.outputs[surface]):
                if timer:
                    if surface == "stage":
                        output.layers.hidden = False
                    output.layers.timers[surface] = timer.model_copy()
                else:
                    output.layers.timers.pop(surface, None)
        return
    if action == "save_timer":
        previous = next((item for item in state.timers if item.id == command.timer_id), None)
        style = command.style or (previous.style if previous else TimerStyle())
        timer = ShowTimer(id=command.timer_id, name=command.name, seconds=command.seconds,
                          remaining_ms=command.seconds * 1000, time_of_day=command.time_of_day, style=style)
        if previous is None:
            state.timers.append(timer)
        else:
            if (previous.seconds, previous.time_of_day) == (timer.seconds, timer.time_of_day):
                timer = previous.model_copy(update={"name": timer.name, "style": style})
            state.timers[state.timers.index(previous)] = timer
    else:
        timer = next((item for item in state.timers if item.id == command.timer_id), None)
        if timer is None:
            raise InvalidCommand("Таймер отсутствует")
        if action == "set_timer_remaining":
            if timer.time_of_day is not None:
                raise InvalidCommand("Измените время окончания в настройках таймера")
            remaining = command.remaining_seconds * 1000
            if timer.ends_at_ms is not None and timer.ends_at_ms > now_ms:
                timer.ends_at_ms = now_ms + remaining
            else:
                # Даже если отсчёт истёк во время перетаскивания, заново его запускает только оператор.
                timer.ends_at_ms = None
                timer.remaining_ms = remaining
                if not remaining:
                    timer.paused_deadline_ms = None
        elif action == "adjust_timer":
            if timer.ends_at_ms is None or timer.ends_at_ms <= now_ms:
                raise InvalidCommand("Для изменения времени запустите таймер")
            timer.ends_at_ms = max(now_ms, timer.ends_at_ms + command.delta_seconds * 1000)
        elif command.operation == "delete":
            state.timers.remove(timer)
        elif command.operation == "reset":
            timer.paused_deadline_ms = None
            timer.remaining_ms, timer.ends_at_ms = timer.seconds * 1000, None
        elif command.operation == "pause" and timer.ends_at_ms is not None:
            timer.paused_deadline_ms = timer.ends_at_ms
            timer.remaining_ms, timer.ends_at_ms = max(0, timer.ends_at_ms - now_ms), None
        elif command.operation == "start" and (timer.ends_at_ms is None or timer.ends_at_ms <= now_ms):
            if timer.time_of_day is not None and (timer.paused_deadline_ms or 0) > now_ms:
                timer.ends_at_ms = timer.paused_deadline_ms
            elif timer.time_of_day is not None:
                shift = wall_shift_ms()
                local = datetime.fromtimestamp((now_ms + shift) / 1000)
                deadline = local.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(seconds=timer.time_of_day)
                # Чуть опоздали с запуском — время уже вышло, а не наступит завтра.
                if deadline <= local - LATE_START:
                    deadline += timedelta(days=1)
                timer.ends_at_ms = int(deadline.timestamp() * 1000) - shift
            else:
                remaining = timer.remaining_ms if timer.ends_at_ms is None and timer.remaining_ms else timer.seconds * 1000
                timer.ends_at_ms = now_ms + remaining
            timer.paused_deadline_ms = None

    # Удержанный слой останется прежним до снятия удержания.
    for output in [state.program, *all_outputs(state)]:
        for surface, routed in list(output.layers.timers.items()):
            if routed.id != timer.id:
                continue
            if action == "timer_control" and command.operation == "delete":
                del output.layers.timers[surface]
            else:
                output.layers.timers[surface] = timer.model_copy()
