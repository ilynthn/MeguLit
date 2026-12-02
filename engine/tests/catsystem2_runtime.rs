// SPDX-License-Identifier: GPL-3.0-or-later
#[test]
fn catsystem2_bilingual_source_events() {
    let status = std::process::Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/catsystem2-runtime.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status().expect("node for the script replay");
    assert!(status.success());
}
