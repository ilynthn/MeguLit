// SPDX-License-Identifier: GPL-3.0-or-later
#[test]
fn siglus_commands_reach_the_reader() {
    let run = std::process::Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/siglus-runtime.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status().unwrap();
    assert!(run.success());
}
