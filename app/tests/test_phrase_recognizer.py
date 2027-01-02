from array import array
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import tarfile
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch

from asr import models, phrase
from asr.models import MODELS, ModelFile, SpeechModel, install
from asr.phrase import OPEN, STEP, PhraseRecognizer, plain, words
from asr.utterance import PACKET_BYTES, PACKET_MS
from backend.voice_engine import model_folder


class Song:
    """A recognizer that knows when each word is sung. The samples carry their own time in milliseconds."""

    def __init__(self, sung):
        self.sung = sung
        self.longest = self.readings = 0

    def packets(self):
        seconds = self.sung[-1][1] + 1
        samples = array("h", (at * 1000 // phrase.SAMPLE_RATE for at in range(int(seconds * phrase.SAMPLE_RATE))))
        sound = samples.tobytes()
        for at in range(0, len(sound) - PACKET_BYTES, PACKET_BYTES):
            yield sound[at:at + PACKET_BYTES]

    def recognize(self, pcm):
        samples = array("h", pcm)
        start, end = samples[0] / 1000, samples[-1] / 1000
        self.longest = max(self.longest, end - start)
        self.readings += 1
        heard = [(word, at - start) for word, at in self.sung if start <= at <= end]
        return [" " + word for word, _ in heard], [at for _, at in heard]


def recognizer(song):
    with patch.dict(sys.modules, sherpa_onnx=Mock(), numpy=Mock()):
        model = PhraseRecognizer(Path.cwd())
    model.recognize = song.recognize
    return model


class PlainTextTest(TestCase):
    def test_text_becomes_bare_words(self):
        for text, expected in [
            ("27-я глава, стих 18.", "27 глава стих 18"),
            ("Иоанна, 3:16.", "иоанна 3 16"),
            ("В 10:30 придут 5–10% хора.", "в 10 30 придут 5 10 процентов хора"),
            ("Let’s read the 'good news', twenty-three.", "let's read the good news twenty three"),
            ("Читаем: Римлянам, 8-я глава, 28-й стих!", "читаем римлянам 8 глава 28 стих"),
            ("Кто-то пришёл — и ушёл…", "кто то пришёл и ушёл"),
            ("?", ""),
        ]:
            with self.subTest(text=text):
                self.assertEqual(plain(text), expected)

    def test_pieces_join_into_words_with_their_times(self):
        self.assertEqual(words([" От", "крой", "те", ",", " Ио", "анна", " ", "3", "."], [1, 1.2, 1.4, 1.4, 2, 2.2, 3, 3, 3.1]),
                         [["Откройте,", 1, 1.4], ["Иоанна", 2, 2.2], ["3.", 3, 3.1]])
        self.assertEqual(words([], []), [])


class OpenPhraseTest(TestCase):
    def test_long_singing_keeps_every_word_once(self):
        # Half a minute without a pause, words at an uneven pace.
        sung, at = [], 0.3
        for number in range(70):
            sung.append((f"слово{number}", at))
            at += 0.25 + number % 5 * 0.09
        song = Song(sung)
        model = recognizer(song)
        for packet in song.packets():
            model.feed(packet)
        self.assertGreater(sung[-1][1], 25)
        self.assertEqual(model.finish()["raw"].split(), [word for word, _ in sung])
        self.assertLess(song.longest, OPEN + STEP + 0.2)

    def test_words_arrive_while_the_phrase_is_open(self):
        song = Song([("свят", 0.5), ("господь", 1.3), ("бог", 3.0)])
        model, seen = recognizer(song), {}
        for number, packet in enumerate(song.packets(), 1):
            for word in (model.feed(packet) or {"raw": ""})["raw"].split():
                seen.setdefault(word, number * PACKET_MS / 1000)
        for word, sung in song.sung:
            self.assertLess(seen[word] - sung, 0.65, word)

    def test_slow_computer_reads_less_often(self):
        song = Song([(f"слово{number}", number * 0.5) for number in range(20)])
        for cost, readings in [(0.1, 22), (0.6, 9)]:
            clock = iter(tick for number in range(1000) for tick in (number, number + cost))
            song.readings = 0
            model = recognizer(song)
            with self.subTest(cost=cost), patch("asr.phrase.perf_counter", lambda: next(clock)):
                for packet in song.packets():
                    model.feed(packet)
                self.assertLessEqual(song.readings, readings)
                self.assertEqual(len(model.finish()["raw"].split()), 20)

    def test_silence_and_reset_leave_no_text(self):
        song = Song([("аминь", 0.2)])
        model = recognizer(song)
        self.assertIsNone(model.finish())
        for packet in song.packets():
            model.feed(packet)
        self.assertEqual(model.finish(), {"raw": "аминь"})
        model.reset()
        model.recognize = lambda pcm: ([], [])
        for _ in range(5):
            self.assertIsNone(model.feed(bytes(PACKET_BYTES)))
        self.assertIsNone(model.finish())

    def test_model_opens_from_a_folder_with_a_russian_name(self):
        opened = {}

        def from_transducer(**options):
            for name in ("tokens", "encoder", "decoder", "joiner"):
                self.assertTrue(options[name].isascii(), options[name])
                opened[name] = Path(options[name]).read_text(encoding="utf-8")
            return Mock()

        library = Mock()
        library.OfflineRecognizer.from_transducer = from_transducer
        started = Path.cwd()
        with TemporaryDirectory() as folder, patch.dict(sys.modules, sherpa_onnx=library, numpy=Mock()):
            model = Path(folder, "Модель речи")
            model.mkdir()
            for name in ("tokens.txt", "encoder.onnx", "decoder.onnx", "joiner.onnx"):
                model.joinpath(name).write_text(name, encoding="utf-8")
            PhraseRecognizer(model)
            self.assertEqual(Path.cwd(), started)
        self.assertEqual(len(opened), 4)


class ModelFolderTest(TestCase):
    def test_each_language_needs_its_own_files(self):
        with TemporaryDirectory() as folder, patch("backend.voice_engine.find_spec", return_value=True):
            env = {"EFIR_SPEECH_DIR": folder}
            for language, model in MODELS.items():
                with self.subTest(language=language):
                    with self.assertRaisesRegex(FileNotFoundError, "setup.ps1"):
                        model_folder(language, env)
                    Path(folder, model.folder).mkdir()
                    for file in model.files:
                        Path(folder, model.folder, file.name).touch()
                    self.assertEqual(model_folder(language, env), Path(folder, model.folder).resolve())
        with self.assertRaises(ValueError):
            model_folder("other")


class ModelDownloadTest(TestCase):
    def archive(self, **files):
        packed = BytesIO()
        with tarfile.open(fileobj=packed, mode="w:bz2") as bundle:
            for name, content in files.items():
                entry = tarfile.TarInfo(f"model-folder/{name}.onnx")
                entry.size = len(content)
                bundle.addfile(entry, BytesIO(content))
        return packed.getvalue()

    def test_only_named_and_verified_files_leave_the_archive(self):
        files = tuple(ModelFile(f"{name}.onnx", f"{name}.int8.onnx", sha256(name.encode()).hexdigest())
                      for name in ("encoder", "joiner"))
        good = self.archive(**{"other": b"other", "encoder.int8": b"encoder", "joiner.int8": b"joiner"})
        changed = self.archive(**{"encoder.int8": b"encoder", "joiner.int8": b"changed"})
        with TemporaryDirectory() as root, patch.dict(MODELS, test=SpeechModel("test", files, "address")):
            folder = Path(root, "test")
            with patch.object(models, "download", lambda url: BytesIO(changed)), self.assertRaisesRegex(ValueError, "joiner"):
                install("test", Path(root))
            self.assertEqual([path.name for path in folder.iterdir()], ["encoder.onnx"])
            with patch.object(models, "download", Mock(side_effect=lambda url: BytesIO(good))) as download:
                install("test", Path(root))
                install("test", Path(root))
                download.assert_called_once_with("address")
            self.assertEqual({path.name: path.read_bytes() for path in folder.iterdir()},
                             {"encoder.onnx": b"encoder", "joiner.onnx": b"joiner"})
