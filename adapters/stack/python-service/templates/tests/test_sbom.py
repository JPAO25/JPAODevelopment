"""SBOM guard (core/security/supply-chain.md, rule 3): the committed sbom.cdx.json is exactly what scripts/sbom.py gives.
After adding a package or a CI step: python3 scripts/sbom.py, and commit the result."""
import importlib.util
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("sbom", os.path.join(ROOT, "scripts", "sbom.py"))
sbom = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sbom)


class Sbom(unittest.TestCase):
    def test_guard_sbom_committed_sbom_is_current(self):
        p = os.path.join(ROOT, sbom.SBOM)
        self.assertTrue(os.path.exists(p), f"{sbom.SBOM} is missing: run python3 scripts/sbom.py and commit it")
        self.assertEqual(open(p).read(), sbom.render(sbom.generate()), f"{sbom.SBOM} is out of date: run python3 scripts/sbom.py and commit it")

    def test_finders(self):
        self.assertEqual([c["purl"] for c in sbom.packages({"dependencies": ["requests==2.32.3"]})], ["pkg:pypi/requests@2.32.3"])

    def test_guard_sbom_records_a_range_as_a_range_once_opted_in(self):
        r = sbom.packages({"dependencies": ["requests>=2.30", "idna==3.7"]}, ranges=True)
        self.assertEqual([(c["purl"], c["version"]) for c in r], [("pkg:pypi/requests", ">=2.30"), ("pkg:pypi/idna@3.7", "3.7")])
        steps = sbom.ci_steps("uses: actions/checkout@0123456789abcdef0123456789abcdef01234567 # v4\nrun: pip install tool==1.0")
        self.assertEqual([c["version"] for c in steps], ["v4", "1.0"])
        self.assertEqual(sbom.ci_steps("uses: actions/checkout@v4"), [])
