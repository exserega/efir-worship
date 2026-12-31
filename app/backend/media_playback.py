"""Снимок последовательности и единые сроки смены медиа на выходах."""

from backend.media import MediaCue
from backend.stage_control import all_outputs


def start_media(output, asset, now_ms, clip, fit, pending):
    current = output.media
    if (not clip and asset.kind == "video" and current and not current.clip
            and current.asset == asset and current.fit == fit and current.pending == list(pending)
            and (not asset.options or asset.options.mode(False) == "loop")):
        return
    if clip:
        output.base_presentation_id = output.base_item_id = None
        output.base, output.base_id, output.base_next, output.overlay = None, None, None, None
    options = asset.options
    delay = round(options.delay * 1000) if options else 0
    output.media = MediaCue(asset=asset, start_ms=now_ms + delay, fit=fit, clip=clip, pending=pending)


def deadline(cue):
    if not cue or cue.paused_ms is not None or cue.finished or not cue.asset.options:
        return None
    options = cue.asset.options
    length = options.length_ms(cue.asset.kind, cue.clip)
    if not length or (not cue.pending and options.end == "hold"):
        return None
    fade = options.transition_ms if options.end.startswith("fade") else 0
    return cue.start_ms + length + fade


def deadlines(state):
    for output in [state.program, *all_outputs(state)]:
        due = deadline(output.media)
        if due is not None:
            yield due


def advance(state, now_ms):
    for output in [state.program, *all_outputs(state)]:
        cue = output.media
        due = deadline(cue)
        if due is None or now_ms < due:
            continue
        if cue.pending:
            asset = cue.pending[0]
            options = asset.options
            start_media(output, asset, now_ms, bool(options and options.foreground),
                        (options and options.fit) or "blur", cue.pending[1:])
        elif cue.asset.options.end.endswith("clear"):
            output.media = None
        else:
            cue.finished = True
