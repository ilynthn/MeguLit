// SPDX-License-Identifier: GPL-3.0-or-later
#[test]
fn compiled_reallive_commands_reach_the_hook_index() {
    let status = std::process::Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/reallive-runtime.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status()
        .expect("node for the reader replay");
    assert!(status.success());
}
