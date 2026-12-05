import os
import subprocess

from setuptools import setup
from setuptools.command.sdist import sdist as base_sdist


class sdist(base_sdist):
    def compile_assets(self):
        try:
            npm = "npm.cmd" if os.name == "nt" else "npm"
            subprocess.check_call([npm, "run", "build"])  # noqa: S603, S607 - no untrusted input. Starting process from partial path is fine.
        except (OSError, subprocess.CalledProcessError) as e:
            print("Error compiling assets: " + str(e))  # noqa: T201
            raise SystemExit(1) from e

    def run(self):
        self.compile_assets()
        super().run()


setup(
    name="wagtail",
    cmdclass={"sdist": sdist},
)
