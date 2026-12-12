import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


@unittest.skipUnless(sys.platform == "linux", "Linux archive signing")
class SigningTests(unittest.TestCase):
    def test_self_signed_archive_rejects_tampering(self):
        script = Path(__file__).resolve().parents[1] / "scripts/sign-linux.sh"
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "Jarvis-linux-x64.tar.gz"
            cert = root / "Jarvis-linux.pem"
            signature = root / "Jarvis-linux-x64.tar.gz.sig"
            archive.write_bytes(b"test archive")
            subprocess.run(["bash", script, root], check=True, capture_output=True)
            self.assertEqual(set(root.iterdir()), {archive, cert, signature})
            self.assertNotIn(b"PRIVATE KEY", cert.read_bytes())
            subprocess.run(
                ["openssl", "verify", "-check_ss_sig", "-CAfile", cert, cert],
                capture_output=True,
                check=True,
            )
            public = subprocess.check_output(
                ["openssl", "x509", "-in", cert, "-noout", "-pubkey"]
            )
            verify = [
                "openssl",
                "dgst",
                "-sha256",
                "-verify",
                "/dev/stdin",
                "-signature",
                signature,
                archive,
            ]
            subprocess.run(verify, input=public, check=True, capture_output=True)
            archive.write_bytes(b"modified archive")
            self.assertNotEqual(
                subprocess.run(
                    verify, input=public, capture_output=True, check=False
                ).returncode,
                0,
            )
