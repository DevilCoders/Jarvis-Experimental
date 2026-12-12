import unittest

from backend.speech.commands import pronounce, vocabulary


class SpeechCommands(unittest.TestCase):
    def test_english_digits_and_initials_keep_wake_word(self):
        phrases = ["run shift 2", "show GPU load", "run shift 21"]
        _, commands = vocabulary(phrases, "en-us", lambda word: 1)
        self.assertEqual(commands["jarvis run shift two"], "jarvis run shift 2")
        self.assertEqual(commands["show g p u load"], "show gpu load")
        self.assertEqual(commands["run shift twenty one"], "run shift 21")
        self.assertEqual(pronounce("04"), "zero four")
        self.assertEqual(pronounce("123"), "one two three")
        self.assertEqual(pronounce("30"), "thirty")
        self.assertNotIn("run shift", commands)
        _, other = vocabulary(phrases, "de", lambda word: 1)
        self.assertNotIn("run shift two", other)

    def test_collision_precedence_and_no_partial_unknowns(self):
        phrases = [
            "run shift 2",
            "run shift two",
            "run 21",
            "run 20 one",
            "run unknownword",
        ]
        _, commands = vocabulary(
            phrases, "en-us", lambda w: -1 if w == "unknownword" else 1
        )
        self.assertEqual(commands["run shift two"], "run shift two")
        self.assertNotIn("run twenty one", commands)
        self.assertNotIn("run unknownword", commands)
        self.assertNotIn("run", commands)
