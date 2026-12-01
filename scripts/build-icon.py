#!/usr/bin/env python3
"""Compiles the Liquid Glass app icon (AppIcon.icon) into icons/Assets.car.

Run after changing the icon, on macOS with Xcode 26 or later:
    python3 scripts/build-icon.py
The build then only has to copy the compiled file.
"""
import pathlib
import shutil
import subprocess
import sys
import tempfile

icons = pathlib.Path(__file__).resolve().parent.parent / 'apps/desktop/src-tauri/icons'

with tempfile.TemporaryDirectory() as out:
    result = subprocess.run(
        [
            'xcrun', 'actool', str(icons / 'AppIcon.icon'),
            '--compile', out,
            '--app-icon', 'AppIcon',
            '--platform', 'macosx',
            '--target-device', 'mac',
            '--minimum-deployment-target', '11.0',
            '--output-partial-info-plist', f'{out}/partial.plist',
            '--output-format', 'human-readable-text',
            '--errors', '--warnings',
        ],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
    )
    built = pathlib.Path(out) / 'Assets.car'
    if result.returncode or not built.exists():
        sys.exit(
            result.stdout + result.stderr
            + '\nIf it says "Bad file descriptor", quit the "ibtoold" helper and run this again.'
        )
    shutil.copy(built, icons / 'Assets.car')
    print(f'Wrote {icons / "Assets.car"}')
