"""Uji alur UI dengan membuka index.html langsung dari disk."""
import base64
import os
from pathlib import Path
import subprocess
import unittest

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class BrowserFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner = sync_playwright().start()
        cls.addClassCleanup(runner.stop)
        cls.browser = runner.chromium.launch(
            executable_path=os.getenv("KR_CHROMIUM"), args=["--no-sandbox"]
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={"width": 1366, "height": 768}, accept_downloads=True,
            reduced_motion="reduce",
        )
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)
        self.errors = []
        self.network = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", lambda request: self.network.append(request.url)
                     if request.url.startswith(("http:", "https:")) else None)
        self.page.goto((ROOT / "index.html").as_uri())

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.network, [])

    def shot(self, name, full=False):
        folder = os.environ.get("KR_SHOTS")
        if folder:
            dest = Path(folder)
            dest.mkdir(exist_ok=True, parents=True)
            self.page.screenshot(path=dest / (name + ".png"), full_page=full)

    def example(self):
        self.page.get_by_role("button", name="Coba Contoh").click()
        expect(self.page.locator("#notice")).to_contain_text("Arsip siap")
        expect(self.page.locator("#delta")).to_contain_text("Hemat")

    def download(self, name, suffix):
        with self.page.expect_download() as dl:
            self.page.get_by_role("button", name=name, exact=True).click()
        self.assertTrue(dl.value.suggested_filename.endswith(suffix))
        return dl.value.path().read_bytes()

    def upload(self, payload):
        self.page.locator("#archive").set_input_files({
            "name": "uji.krp", "mimeType": "application/octet-stream", "buffer": payload,
        })

    def test_example_export_and_reopen(self):
        expect(self.page.locator("#compress")).to_be_disabled()
        self.shot("awal")
        self.example()
        self.shot("hasil")
        text = self.page.locator("#source").input_value()
        archive = self.download("Unduh arsip .krp", ".krp")
        self.assertTrue(archive.startswith(b"KRP1"))
        self.assertEqual(self.download("Unduh teks .txt", ".txt"), text.encode())
        if os.environ.get("KR_SHOTS"):
            (Path(os.environ["KR_SHOTS"]) / "contoh.krp").write_bytes(archive)
        self.page.locator("#source").fill("")
        expect(self.page.locator("#result")).to_be_hidden()
        self.upload(archive)
        expect(self.page.locator("#notice")).to_contain_text("CRC32 cocok")
        self.assertEqual(self.page.locator("#source").input_value(), text)
        self.shot("pulih")

    def test_unicode_custom_sort_small_input_and_stale(self):
        self.page.locator("#source").fill("🦉")
        self.page.locator("#compress").click()
        expect(self.page.locator("#delta")).to_contain_text("Bertambah")
        self.page.locator("#order").select_option("length")
        expect(self.page.locator("#symbols tr")).to_have_count(4)
        self.assertEqual(self.download("Unduh teks .txt", ".txt"), "🦉".encode())
        self.page.locator("#source").fill("baru")
        expect(self.page.locator("#result")).to_be_hidden()
        expect(self.page.locator("#save-archive")).to_be_disabled()

    def test_corrupt_archive_leaves_current_session_untouched(self):
        self.example()
        text = self.page.locator("#source").input_value()
        archive = self.download("Unduh arsip .krp", ".krp")
        corrupt = bytearray(archive)
        corrupt[12] ^= 128
        self.upload(bytes(corrupt))
        expect(self.page.locator("#notice")).to_contain_text("CRC32 tidak cocok")
        self.assertEqual(self.page.locator("#source").input_value(), text)
        self.assertEqual(self.download("Unduh arsip .krp", ".krp"), archive)
        self.shot("gagal")

    def test_import_byte_preservation_and_invalid_utf8(self):
        payloads = [bytes.fromhex("efbbbf") + "Salam, 🦉\r\n".encode(), b"\xfftest"]
        archives = []
        for raw in payloads:
            code = """import {encode} from './src/codec.mjs';
            console.log(Buffer.from(encode(Buffer.from(process.argv[1], 'base64')).archive).toString('base64'));"""
            proc = subprocess.run(["node", "--input-type=module", "-e", code, base64.b64encode(raw).decode()],
                                  cwd=ROOT, capture_output=True, text=True, check=True)
            archives.append(base64.b64decode(proc.stdout))
        self.upload(archives[0])
        expect(self.page.locator("#notice")).to_contain_text("Pemulihan selesai")
        self.assertEqual(self.download("Unduh teks .txt", ".txt"), payloads[0])
        self.upload(archives[1])
        expect(self.page.locator("#notice")).to_contain_text("bukan teks UTF-8")
        self.assertEqual(self.download("Unduh teks .txt", ".txt"), payloads[0])

    def test_keyboard_processing_and_mobile_layout(self):
        self.page.add_init_script("""
            const oldSetTimeout = window.setTimeout;
            window.setTimeout = (callback, delay, ...args) =>
              oldSetTimeout(callback, delay === 80 ? 900 : delay, ...args);
        """)
        self.page.reload()
        self.page.keyboard.press("Tab")
        expect(self.page.locator("#example")).to_be_focused()
        self.page.keyboard.press("Enter")
        expect(self.page.locator("#notice")).to_contain_text("Menghitung")
        expect(self.page.locator("#example")).to_be_disabled()
        self.shot("proses")
        expect(self.page.locator("#notice")).to_contain_text("Arsip siap")
        self.page.locator("summary").focus()
        self.page.keyboard.press("Enter")
        expect(self.page.locator("details")).to_have_attribute("open", "")
        for width in (390, 320):
            self.page.set_viewport_size({"width": width, "height": 844})
            self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"), width)
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.shot("ponsel", full=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
