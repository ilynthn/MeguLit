// SPDX-License-Identifier: GPL-3.0-or-later
use std::{
    env, fs,
    hash::{DefaultHasher, Hash, Hasher},
    io,
    os::unix::fs::symlink,
    path::{Path, PathBuf},
};

// Create once. Another launch may create the same link concurrently. Refuse a
// conflicting link or regular file without changing any data already present.
fn link(source: &Path, target: &Path) -> io::Result<()> {
    match symlink(source, target) {
        Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
            if fs::read_link(target)? == source {
                Ok(())
            } else {
                Err(err)
            }
        }
        result => result,
    }
}

fn link_contents(source: &Path, target: &Path) -> io::Result<()> {
    fs::create_dir_all(target)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        link(&entry.path(), &target.join(entry.file_name()))?;
    }
    Ok(())
}

pub fn root() -> io::Result<Option<PathBuf>> {
    let executable = env::current_exe()?;
    let Some(macos) = executable.parent().filter(|p| p.ends_with("Contents/MacOS")) else {
        return Ok(None);
    };
    let payload = macos.with_file_name("Resources").join("MeguLit");
    // A broken bundle must fail here instead of trying the checkout
    // path baked into the Rust binary on the machine where it was built.
    let payload = payload.canonicalize()?;
    let profile = match env::var_os("MEGULIT_ROOT").or_else(|| env::var_os("TOME_FINAL_ROOT")) {
        Some(profile) => PathBuf::from(profile),
        None => PathBuf::from(env::var_os("HOME").ok_or(io::ErrorKind::NotFound)?)
            .join("Library/Application Support")
            .join(if cfg!(feature = "macos-release") { "MeguLit" } else { "MeguLit Dev" }),
    };
    fs::create_dir_all(&profile)?;
    let profile = profile.canonicalize()?;
    // A moved or second copy gets its own resource links. All copies keep the
    // same settings, study data and logs within their release channel.
    let mut location = DefaultHasher::new();
    payload.hash(&mut location);
    let root = profile.join("bundles").join(format!("{:016x}", location.finish()));
    fs::create_dir_all(&root)?;
    for name in ["data", "cache", "logs", "validation"] {
        let shared = profile.join(name);
        fs::create_dir_all(&shared)?;
        link(&shared, &root.join(name))?;
    }
    for entry in fs::read_dir(&payload)? {
        let entry = entry?;
        let name = entry.file_name();
        if name == "runtime" {
            // Components downloaded during an experiment need a writable runtime.
            link_contents(&entry.path(), &root.join(name))?;
        } else {
            link(&entry.path(), &root.join(name))?;
        }
    }
    Ok(Some(root))
}
