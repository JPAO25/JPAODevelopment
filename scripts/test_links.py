"""The sweep's link checker (skills/consistency-sweep/scripts/links.py) finds real breaks and leaves good links alone."""
import importlib.util, os, shutil, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("links", os.path.join(ROOT, "skills/consistency-sweep/scripts/links.py"))
links = importlib.util.module_from_spec(spec); spec.loader.exec_module(links)


class Links(unittest.TestCase):
    def run_on(self, readme, **files):
        root = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, root)
        for name, body in {"README.md": readme, "docs/a b.md": "# One\n\n# Same\n\n# Same\n\n## A `code` [link](x)\n", "docs/x.md": "# X\n", **files}.items():
            p = os.path.join(root, name); os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "wb") as f: f.write(body if isinstance(body, bytes) else body.encode())
        return [(u, why) for f, u, why in links.problems(root) if f == "README.md"]

    def test_good_links_pass(self):
        self.assertEqual(self.run_on('[a](docs/x.md) [b](docs/x.md "title") [c](<docs/a b.md>) [d](docs/a%20b.md#same-1) [e](/docs/x.md#x) [f][r] [g](https://e.example/x) [h](mailto:a@b.example)\n\n[r]: docs/x.md\n\n`docs/x.md` `[no](gone.md)`\n\n```\n[code](gone.md)\n```\n\n~~~\n[code](gone.md)\n~~~\n\n<!-- [old](gone.md) -->\n'), [])

    def test_each_kind_of_break_is_found(self):
        got = self.run_on('[a](gone1.md) [b](gone2.md "title") [c](<gone 3.md>) [d](docs/x.md#nope) [e][r]\n\n[r]: gone4.md\n\n`docs/gone5.md`\n\n[f](../../etc/x.md)\n')
        self.assertEqual({u for u, _ in got}, {"gone1.md", "gone2.md", "gone 3.md", "docs/x.md#nope", "gone4.md", "docs/gone5.md", "../../etc/x.md"})

    def test_html_links_and_line_numbers(self):
        self.assertEqual(self.run_on('<a class="x" href="docs/x.md#x">a</a> <img alt="" src=\'docs/x.md\'> <a href="https://e.example">b</a> `docs/x.md:1` `docs/a b.md:9` `<a href="gone.md">`\n'), [])
        got = self.run_on('<p align="center">\n  <img src="gone.png" alt="">\n</p>\n<a href="docs/x.md#nope">a</a> `docs/x.md:7` `docs/x.md:1-9` `docs/gone.md:3`\n')
        self.assertEqual(set(got), {("gone.png", "missing file"), ("docs/x.md#nope", "missing anchor"), ("docs/x.md:7", "past the end of the file"), ("docs/x.md:9", "past the end of the file"), ("docs/gone.md", "missing path")})

    def test_html_details(self):
        self.assertEqual(self.run_on('<a title="x > y" href="docs/x.md?a=1&amp;b=2#foo">a</a> <a href="docs/x.md?plain=1#L9">b</a> <a href="docs/x.md#bare">c</a>\n\n    <a href="gone.md">code</a>\n', **{"docs/x.md": '<h2 title="a > b" id="foo">X</h2> <p id=bare>\n'}), [])
        got = self.run_on('<a title="x > y" href="gone1.md">a</a> <p>\n    <img src=gone3.png>\n</p> <a href=gone2.md>b</a> `docs/x.md:9:3` `docs/x.md#L9`\n\n- item\n\n    <a href="gone4.md">d</a>\n')
        self.assertEqual({u for u, _ in got}, {"gone1.md", "gone2.md", "gone3.png", "gone4.md", "docs/x.md:9"})

    def test_a_file_that_is_not_utf8_does_not_stop_it(self):
        self.assertEqual(self.run_on("[a](gone.md)", **{"docs/latin.md": b"caf\xe9"}), [("gone.md", "missing file")])


    def test_symlinks_nested_folders_and_underlined_headings(self):
        root = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, root)
        os.makedirs(os.path.join(root, "docs/build")); os.symlink("nowhere.md", os.path.join(root, "dead.md")); os.symlink("/etc/hostname", os.path.join(root, "out.md"))
        for n, body in (("README.md", "Title\n=====\n\n[a](#title) [b](#part-two)\n\nPart two\n---\n"), ("docs/build/x.md", "[a](gone.md)")):
            with open(os.path.join(root, n), "w") as f: f.write(body)
        self.assertEqual(links.problems(root), [("docs/build/x.md", "gone.md", "missing file")])


if __name__ == "__main__": unittest.main()
