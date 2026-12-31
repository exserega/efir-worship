from unittest import TestCase
from unittest.mock import Mock

from backend.domain import ScriptureText
from backend.propresenter import BridgeError, MESSAGE, ProPresenter


IDENTIFIER = "942C3FC3-C4B2-44F7-A55D-4CC913BB8A5D"


class ProPresenterTest(TestCase):
    def setUp(self):
        self.bridge = ProPresenter(50001)
        self.bridge.request = Mock()
        self.template = {
            "id": {"name": MESSAGE, "uuid": IDENTIFIER},
            "message": "{Reference}{Scripture}",
            "tokens": [
                {"name": name, "text": {"text": ""}} for name in ("Reference", "Scripture")
            ],
        }
        self.bridge.request.return_value = [self.template]
        self.verse = ScriptureText(reference="Бытие 1:1", text="В начале сотворил Бог небо и землю.")

    def test_live_template_order_and_absent_separator_are_supported(self):
        self.bridge.show(self.verse)
        self.bridge.request.assert_called_with("POST", f"/v1/message/{IDENTIFIER}/trigger", [
            {"name": "Reference", "text": {"text": self.verse.reference}},
            {"name": "Scripture", "text": {"text": "\n" + self.verse.text}},
        ])

    def test_unknown_tokens_do_not_trigger_a_message(self):
        self.template["message"] = "{Reference}{Scripture}{Other}"
        with self.assertRaises(BridgeError):
            self.bridge.show(self.verse)
        self.bridge.request.assert_called_once_with("GET", "/v1/messages")

    def test_hide_clears_only_the_dedicated_message(self):
        self.bridge.hide()
        self.bridge.request.assert_called_with("GET", f"/v1/message/{IDENTIFIER}/clear")
