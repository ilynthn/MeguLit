// SPDX-License-Identifier: GPL-3.0-or-later
#[test]
fn bgi_commands_reach_the_reader() {
    let status = std::process::Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/bgi-runtime.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status().unwrap();
    assert!(status.success());
}
