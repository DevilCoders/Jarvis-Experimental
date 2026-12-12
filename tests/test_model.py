import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import model


class SpeechDownloadTests(unittest.TestCase):
    @patch("scripts.model.urllib.request.urlopen")
    def test_limit_retries_mirror_and_rejects_bad_data(self, get):
        from io import BytesIO

        get.side_effect = [
            HTTPError(
                model.mirrors[0], 429, "Rate limited", {"Retry-After": "0"}, None
            ),
            BytesIO(b"corrupt model"),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(ValueError, "checksum"):
                model.install(Path(tmp))
            self.assertFalse((Path(tmp) / "model.aar").exists())
            self.assertEqual(get.call_args.args[0], model.mirrors[1] + model.artifact)
