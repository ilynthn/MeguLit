// SPDX-License-Identifier: GPL-3.0-or-later
#[test]
fn majiro_offline_choices() {
    let status = std::process::Command::new("node")
        .arg("--test")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/majiro-choices.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status()
        .unwrap();
    assert!(status.success());
}
