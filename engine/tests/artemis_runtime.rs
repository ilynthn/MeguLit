// SPDX-License-Identifier: GPL-3.0-or-later
#[test]
fn artemis_runtime_uses_the_instruction_and_its_language_entry() {
    let status = std::process::Command::new("node")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/artemis-runtime.cjs"))
        .env("TEST_ENGINE", env!("CARGO_BIN_EXE_megulit-engine"))
        .status()
        .expect("node for the reader replay");
    assert!(status.success());
}
