# Working on Efir

Notes for people and coding agents who change this repository. [CONTRIBUTING.md](CONTRIBUTING.md) explains the folders, the checks and how to measure speech recognition.

Efir runs during a live service. One operator, often a volunteer, works in a dark room and cannot stop to debug. Keep that person in mind in every change.

## What must stay true

- **The operator decides what the room sees.** Search, suggestions and editing prepare material. Only a show command puts it on a screen. Automatic display is off by default, and it accepts one clearly named verse or the next slide of the song that is already on screen. A quotation, a guess or two possible verses wait for the operator.
- **The service goes on without the extras.** Manual control works when the microphone, the speech models, the network or an external program fail.
- **The server owns the live state.** Commands carry an `id`, `epoch` and `revision`. A repeated command is safe, a stale one is rejected, and the state is saved together with its journal entry before the screens hear about it. A blackout wins over a freeze.
- **Changing a presentation does not change the screen.** The published slide stays as it is until the operator shows something else.
- **Sound, transcripts and the library stay on the computer.** A cloud service needs a separate, visible choice by the user.
- **The library survives updates.** A schema change needs a new numbered migration, tested on a database of the previous version. Older migrations stay.

## Code

- One module, one job. Around 250 lines is comfortable for a file. At 350, look for a part that can stand alone.
- Routes check the input and call application code. External programs and recognizers live behind adapters.
- Interface text is written in Russian inside `uiText("…")`. Its English copy is in `app/frontend/src/i18n/en.ts`, and a test fails when one is missing. Identifiers, paths and saved keys are English.
- Comments are short and say why. Russian and English are both fine.
- Dependencies are pinned in lock files. Add one only when it saves real work.

## Before a pull request

1. Work on a temporary library with real screens disconnected. `EFIR_DB_PATH`, another port and the scripts in `app/tests` give you one.
2. Run the [checks](CONTRIBUTING.md#checks) and the browser scenario of the area you changed. For a change of the desk, look at it in a wide and a narrow window.
3. Look at the list of files and at the diff. Songs, recordings, databases, keys, names and addresses never belong here. Invent the text for tests and screenshots.
4. Describe what the operator and the room see now, and what you could not check. Nobody has measured recognition in a real hall, so do not promise accuracy.

Bible editions, models and libraries keep their own licenses. Update [NOTICE.md](NOTICE.md) when you add or change one.
