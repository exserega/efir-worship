from scripture.resolve import SpeechContext, interpret


def references(text: str) -> tuple[str, ...]:
    return tuple(address.reference for address in interpret(text).addresses)


def candidates(text: dict[str, str]) -> tuple[str, ...]:
    return tuple(address.reference for address in SpeechContext().accept(text).addresses)
