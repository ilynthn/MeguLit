// SPDX-License-Identifier: GPL-3.0-or-later
use std::process::Command;

#[test]
fn kirikiri_reader_uses_script_records() {
    let status = Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/kirikiri-runtime.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status()
        .expect("node for the reader replay");
    assert!(status.success());
}

#[test]
fn painted_kag_dialogue() {
    let status = Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/kirikiri-render.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status().expect("node for the painted reader");
    assert!(status.success());
}
