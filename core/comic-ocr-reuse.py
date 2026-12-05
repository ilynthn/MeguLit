# SPDX-License-Identifier: GPL-3.0-or-later
"""Copy the verified files of the pinned OCR wheels and their dependencies from a v1 target."""
import base64
import hashlib
from importlib import metadata
from pathlib import Path
import shutil
import sys

from pip._vendor.packaging.requirements import Requirement
from pip._vendor.packaging.utils import canonicalize_name


def copy_wheels(source, target, pins):
    available = {canonicalize_name(name): d for d in metadata.distributions(path=[str(source)])
                 if (name := d.metadata["Name"])}
    pending = list(map(Requirement, pins))
    copied = set()
    while pending:
        requirement = pending.pop()
        if requirement.marker and not requirement.marker.evaluate({"extra": ""}):
            continue
        name = canonicalize_name(requirement.name)
        dist = available[name]
        if dist.version not in requirement.specifier:
            raise ValueError(name)
        if name in copied:
            continue
        copied.add(name)
        pending.extend(map(Requirement, dist.requires or []))
        if not dist.files:
            raise ValueError(name)
        for entry in dist.files:
            original = dist.locate_file(entry).resolve()
            if not original.is_relative_to(source) or entry.suffix == ".pyc":
                continue
            if entry.hash:
                with original.open("rb") as data:
                    digest = hashlib.file_digest(data, entry.hash.mode).digest()
                if base64.urlsafe_b64encode(digest).rstrip(b"=") != entry.hash.value.encode():
                    raise ValueError(str(entry))
            elif entry.name != "RECORD":
                raise ValueError(str(entry))
            dest = target / original.relative_to(source)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(original, dest)


if __name__ == "__main__":
    copy_wheels(Path(sys.argv[1]).resolve(), Path(sys.argv[2]), sys.argv[3:])
